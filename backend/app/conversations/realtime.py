import asyncio
import json
import logging
import time
from collections import defaultdict

from anyio import CancelScope
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from ..accounts.models import User
from ..accounts.security import read_claims
from ..clock import iso_utc, utc_now
from ..config import settings
from ..database import SessionLocal
from .schemas import IncomingMessage, Typing
from .store import record_message, set_clear_state

router = APIRouter()
logger = logging.getLogger(__name__)


class Hub:
    def __init__(self):
        self.connections = defaultdict(dict)
        self.lock = asyncio.Lock()

    def is_online(self, user_id):
        return bool(self.connections.get(user_id))

    async def send(self, socket, event):
        try:
            await asyncio.wait_for(socket.send_json(event), timeout=2)
        except (RuntimeError, OSError, TimeoutError, WebSocketDisconnect):
            pass

    async def notify(self, user_id, event):
        await asyncio.gather(*(self.send(socket, event) for socket in self.connections.get(user_id, ())))

    async def presence(self, user_id, online, last_seen):
        event = {"type": "presence", "user_id": user_id, "is_online": online, "last_seen": iso_utc(last_seen)}
        await asyncio.gather(*(self.notify(other, event) for other in list(self.connections) if other != user_id))

    async def connect(self, socket, user_id, last_seen):
        async with self.lock:
            await socket.accept()
            first = not self.is_online(user_id)
            self.connections[user_id][socket] = set()
            await self.send(socket, {"type": "ready"})
            if first:
                await self.presence(user_id, True, last_seen)

    async def disconnect(self, socket, user_id):
        async with self.lock:
            group = self.connections[user_id]
            peers = group.pop(socket)
            for peer in peers:
                if not any(peer in active for active in group.values()):
                    await self.notify(peer, {"type": "typing", "user_id": user_id, "is_typing": False})
            if not group:
                del self.connections[user_id]
                now = utc_now()
                with SessionLocal() as db:
                    user = db.get(User, user_id)
                    if user:
                        user.last_seen = now
                        db.commit()
                await self.presence(user_id, False, now)

    async def clear(self, db, user_id, peer_id):
        async with self.lock:
            cutoff = set_clear_state(db, user_id, peer_id)
            await self.notify(user_id, {"type": "cleared", "peer_id": peer_id, **cutoff})
            return cutoff

    async def handle(self, socket, user_id, event):
        async with self.lock:
            try:
                if event.get("type") == "typing":
                    data = Typing.model_validate(event)
                    if data.to_user_id == user_id:
                        return
                    group = self.connections[user_id]
                    peers = group[socket]
                    if data.is_typing:
                        peers.add(data.to_user_id)
                    else:
                        peers.discard(data.to_user_id)
                    await self.notify(data.to_user_id, {
                        "type": "typing", "user_id": user_id,
                        "is_typing": any(data.to_user_id in active for active in group.values()),
                    })
                    return
                if event.get("type") != "message":
                    raise ValueError
                data = IncomingMessage.model_validate(event)
                with SessionLocal() as db:
                    if user_id == data.to_user_id or db.get(User, data.to_user_id) is None:
                        raise ValueError
                    payload, fresh, hidden = record_message(db, user_id, data)
                if fresh:
                    await self.notify(user_id, {"type": "ack", "message": payload})
                    await self.notify(data.to_user_id, {"type": "message", "message": payload})
                else:
                    await self.send(socket, {"type": "ack", "message": payload, "hidden": hidden})
            except (ValidationError, ValueError, AttributeError):
                client_id = event.get("client_id") if isinstance(event, dict) else None
                await self.send(socket, {"type": "error", "detail": "Could not send this message", "client_id": client_id})


@router.websocket("/ws")
async def live_chat(socket: WebSocket):
    origin = socket.headers.get("origin")
    token = socket.query_params.get("token")
    # Uvicorn logs the WebSocket request path when accepting or rejecting a connection.
    socket.scope["query_string"] = b""
    claims = read_claims(token)
    if claims is None:
        logger.warning("ws_rejected_invalid_or_expired_token")
        await socket.close(code=1008)
        return
    if origin and origin not in settings.origins:
        logger.warning("ws_rejected_disallowed_origin")
        await socket.close(code=1008)
        return
    user_id, expires = claims
    with SessionLocal() as db:
        user = db.get(User, user_id)
    if user is None:
        logger.warning("ws_rejected_missing_user")
        await socket.close(code=1008)
        return
    hub = socket.app.state.hub
    await hub.connect(socket, user_id, user.last_seen)
    try:
        while True:
            data = await asyncio.wait_for(socket.receive_text(), timeout=max(0, expires + 1 - time.time()))
            if len(data) > 70000:
                await socket.close(code=1009)
                break
            try:
                event = json.loads(data)
            except ValueError:
                event = None
            await hub.handle(socket, user_id, event)
    except WebSocketDisconnect:
        pass
    except TimeoutError:
        await socket.close(code=1008)
    finally:
        with CancelScope(shield=True):
            await hub.disconnect(socket, user_id)
