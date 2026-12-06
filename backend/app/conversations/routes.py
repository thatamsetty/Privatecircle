from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select

from ..accounts.models import User
from ..accounts.schemas import profile
from ..accounts.security import current_user
from ..database import get_db
from .models import Message
from .schemas import encrypted_message
from .store import visible_messages

router = APIRouter(prefix="/api", tags=["conversations"])


def require_peer(db, user_id, peer_id):
    if user_id == peer_id or db.get(User, peer_id) is None:
        raise HTTPException(404, "Conversation unavailable")


@router.get("/users")
def contacts(request: Request, user=Depends(current_user), db=Depends(get_db)):
    result = []
    for peer in db.scalars(select(User).where(User.id != user.id).order_by(User.display_name, User.id)):
        latest = db.scalar(visible_messages(db, user.id, peer.id).order_by(Message.id.desc()).limit(1))
        contact = profile(peer)
        del contact["email"]
        result.append({
            **contact, "is_online": request.app.state.hub.is_online(peer.id),
            "last_message": encrypted_message(latest) if latest else None,
        })
    return result


@router.get("/messages/{peer_id}")
def history(peer_id: int, user=Depends(current_user), db=Depends(get_db)):
    require_peer(db, user.id, peer_id)
    return [encrypted_message(message) for message in db.scalars(
        visible_messages(db, user.id, peer_id).order_by(Message.id)
    )]


@router.post("/conversations/{peer_id}/clear")
async def clear_history(peer_id: int, request: Request, user=Depends(current_user), db=Depends(get_db)):
    require_peer(db, user.id, peer_id)
    cutoff = await request.app.state.hub.clear(db, user.id, peer_id)
    return {"ok": True, **cutoff}
