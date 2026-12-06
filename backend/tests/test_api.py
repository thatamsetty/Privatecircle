import base64
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from jose import jwt
from starlette.websockets import WebSocketDisconnect

from app import database, main
from app.accounts import security
from app.clock import utc_now
from app.conversations import realtime
from app.invitations import delivery
from app.invitations.models import Invitation
from app.invitations.tokens import digest_token
from app.media import routes as routes_media
from app.config import settings


@pytest.fixture
def client(tmp_path, monkeypatch):
    sessions = database.make_sessions(f"sqlite:///{(tmp_path / 'test.db').as_posix()}")
    for module in (database, main, realtime):
        monkeypatch.setattr(module, "SessionLocal", sessions)
    monkeypatch.setattr(settings, "circle_invite_code", "")
    monkeypatch.setattr(settings, "public_app_url", "")
    monkeypatch.setattr(settings, "brevo_api_key", "")
    monkeypatch.setattr(settings, "brevo_sender_email", "")
    with TestClient(main.app) as test_client:
        yield test_client
    sessions.kw["bind"].dispose()


def signup(client, name, **extra):
    result = client.post("/api/auth/signup", json={
        "display_name": name, "email": f"{name}@example.com", "password": "test-password", **extra,
    })
    assert result.status_code == 201, result.text
    data = result.json()
    return data["user"]["id"], data["access_token"]


def headers(token):
    return {"Authorization": f"Bearer {token}"}


def test_auth_and_invite(client, monkeypatch):
    _, alice = signup(client, "Alice")
    assert client.get("/api/auth/me", headers=headers(alice)).json()["email"] == "alice@example.com"
    assert client.get("/api/auth/me").status_code == 401
    login = {"email": "ALICE@example.com", "password": "test-password"}
    assert client.post("/api/auth/login", json=login).status_code == 200
    assert client.post("/api/auth/login", json={**login, "password": "bad"}).status_code == 401
    monkeypatch.setattr(settings, "circle_invite_code", "private")
    assert client.get("/api/auth/config").json() == {"invite_required": True}
    assert client.post("/api/auth/signup", json={**login, "display_name": "Alice"}).status_code == 403
    signup(client, "Bob", invite_code="private")
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws?token=invalid"):
            pass


def test_websocket_handshake_matches_http_auth(client, monkeypatch, caplog):
    origin = "https://chat.example.test"
    monkeypatch.setattr(settings, "frontend_origins", f" http://localhost:5173, {origin} ")
    user_id, token = signup(client, "Alice")
    assert client.get("/api/auth/me", headers=headers(token)).status_code == 200
    with client.websocket_connect(f"/ws?token={token}", headers={"Origin": origin}) as socket:
        assert socket.receive_json() == {"type": "ready"}

    expired = jwt.encode({
        "sub": str(user_id),
        "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
    }, security.jwt_secret, algorithm="HS256")
    cases = [
        (token, "https://other.example.test", 200, "ws_rejected_disallowed_origin"),
        ("invalid", origin, 401, "ws_rejected_invalid_or_expired_token"),
        (expired, origin, 401, "ws_rejected_invalid_or_expired_token"),
        (security.make_token(user_id + 1), origin, 401, "ws_rejected_missing_user"),
    ]
    for candidate, candidate_origin, http_status, reason in cases:
        assert client.get("/api/auth/me", headers=headers(candidate)).status_code == http_status
        caplog.clear()
        with pytest.raises(WebSocketDisconnect) as rejected:
            with client.websocket_connect(f"/ws?token={candidate}", headers={"Origin": candidate_origin}):
                pytest.fail("WebSocket handshake unexpectedly succeeded")
        assert rejected.value.code == 1008
        assert [record.getMessage() for record in caplog.records if record.name == realtime.__name__] == [reason]


def test_live_history_presence_and_clear_isolation(client):
    alice_id, alice = signup(client, "Alice")
    bob_id, bob = signup(client, "Bob")
    _, third = signup(client, "Charlie")
    first = base64.b64encode(b"A" * 24).decode()
    event = {
        "type": "message", "to_user_id": bob_id, "ciphertext": first,
        "iv": base64.b64encode(b"B" * 12).decode(), "client_id": str(uuid4()),
    }
    with client.websocket_connect(f"/ws?token={alice}") as sender:
        assert sender.receive_json()["type"] == "ready"
        with client.websocket_connect(f"/ws?token={bob}") as receiver:
            assert receiver.receive_json()["type"] == "ready"
            assert sender.receive_json()["is_online"] is True
            contacts = client.get("/api/users", headers=headers(alice)).json()
            assert [(item["id"], item["is_online"]) for item in contacts] == [(bob_id, True), (3, False)]
            sender.send_json({"type": "typing", "to_user_id": bob_id, "is_typing": True})
            assert receiver.receive_json() == {"type": "typing", "user_id": alice_id, "is_typing": True}
            sender.send_json(event)
            ack = sender.receive_json()
            delivered = receiver.receive_json()["message"]
            assert ack == {"type": "ack", "message": delivered}
            assert delivered["ciphertext"] == first and delivered["iv"] == event["iv"]
            assert client.get(f"/api/messages/{bob_id}", headers=headers(alice)).json() == [delivered]
            assert client.get(f"/api/messages/{bob_id}", headers=headers(third)).json() == []
            assert client.get("/api/users", headers=headers(alice)).json()[0]["last_message"] == delivered
            clear = client.post(f"/api/conversations/{bob_id}/clear", headers=headers(alice)).json()
            assert sender.receive_json()["through_message_id"] == clear["through_message_id"] == delivered["id"]
            assert client.get(f"/api/messages/{bob_id}", headers=headers(alice)).json() == []
            assert client.get("/api/users", headers=headers(alice)).json()[0]["last_message"] is None
            assert client.get(f"/api/messages/{alice_id}", headers=headers(bob)).json() == [delivered]
            sender.send_json(event)
            assert sender.receive_json()["hidden"]
            sender.send_json({**event, "client_id": str(uuid4())})
            second = receiver.receive_json()["message"]
            assert sender.receive_json()["message"] == second
            assert client.get(f"/api/messages/{bob_id}", headers=headers(alice)).json() == [second]
        assert sender.receive_json()["is_online"] is False


def test_media_validation_and_upload(client, monkeypatch):
    _, token = signup(client, "Alice")
    for key in ("cloudinary_cloud_name", "cloudinary_api_key", "cloudinary_api_secret"):
        monkeypatch.setattr(settings, key, "test")
    monkeypatch.setattr(routes_media, "MAX_BYTES", 10)

    def mock_upload(file, **options):
        assert file.read() == b"hello"
        assert options["resource_type"] == "auto"
        return {"secure_url": "https://res.cloudinary.com/demo/raw/upload/file.txt",
                "public_id": "file.txt", "resource_type": "raw"}

    monkeypatch.setattr(routes_media.cloudinary.uploader, "upload", mock_upload)

    def upload(name, content, mime):
        return client.post("/api/media/upload", headers=headers(token), files={"file": (name, content, mime)})

    assert upload("bad.html", b"hello", "text/html").status_code == 415
    assert upload("file.txt", b"x" * 11, "text/plain").status_code == 413
    assert upload("file.txt", b"", "text/plain").status_code == 400
    result = upload("file.txt", b"hello", "text/plain")
    assert result.status_code == 200
    assert result.json()["original_filename"] == "file.txt"


@pytest.fixture
def brevo(monkeypatch):
    monkeypatch.setattr(settings, "public_app_url", "https://circle.example.com/")
    monkeypatch.setattr(settings, "brevo_api_key", "fake-key")
    monkeypatch.setattr(settings, "brevo_sender_email", "sender@example.com")


def test_email_invitation_and_signup(client, monkeypatch, brevo):
    _, alice = signup(client, "Alice")
    monkeypatch.setattr(settings, "circle_invite_code", "private")
    request = {"email": " Bob@example.com "}
    assert client.post("/api/invitations", json=request).status_code == 401
    outbound = []

    def send_mail(url, **options):
        assert url == "https://api.brevo.com/v3/smtp/email"
        assert options["headers"] == {"api-key": "fake-key"}
        outbound.append(options["json"])
        return httpx.Response(201, json={"messageId": "mock-id"})

    monkeypatch.setattr(delivery.httpx, "post", send_mail)
    result = client.post("/api/invitations", headers=headers(alice), json=request)
    assert result.status_code == 201
    assert result.json() == {"email": "bob@example.com"}
    mail = outbound[0]
    assert mail["sender"]["email"] == "sender@example.com"
    assert mail["to"] == [{"email": "bob@example.com"}]
    assert "Alice invited you" in mail["textContent"]
    link = next(line for line in mail["textContent"].splitlines() if line.startswith("https://"))
    url = urlsplit(link)
    assert url.netloc == "circle.example.com"
    token = parse_qs(url.fragment)["invite"][0]
    with database.SessionLocal() as db:
        stored = db.query(Invitation).one()
        assert stored.token_digest == digest_token(token) != token

    details = {"display_name": "Bob", "email": "bob@example.com", "password": "test-password"}
    assert client.post("/api/auth/signup", json=details).status_code == 403
    assert client.post("/api/auth/invitation", json={"token": token}).json() == {"email": details["email"]}
    wrong_email = {**details, "email": "charlie@example.com", "invitation_token": token}
    assert client.post("/api/auth/signup", json=wrong_email).status_code == 400
    details["invitation_token"] = token
    accepted = client.post("/api/auth/signup", json=details)
    assert accepted.status_code == 201, accepted.text
    assert client.post("/api/auth/signup", json=details).status_code == 400
    assert client.post("/api/auth/invitation", json={"token": token}).status_code == 400
    assert client.post("/api/invitations", headers=headers(alice), json=request).status_code == 409
    assert client.post("/api/auth/login", json=details).status_code == 200
    assert client.get("/api/users", headers=headers(alice)).json()[0]["display_name"] == "Bob"


def test_expired_invitation_and_brevo_rejection(client, monkeypatch, brevo):
    alice_id, alice = signup(client, "Alice")
    expired = "x" * 43
    with database.SessionLocal() as db:
        db.add(Invitation(
            sender_id=alice_id, email="expired@example.com",
            token_digest=digest_token(expired), expires_at=utc_now(),
        ))
        db.commit()
    assert client.post("/api/auth/invitation", json={"token": expired}).status_code == 400
    assert client.post("/api/auth/signup", json={
        "display_name": "Expired", "email": "expired@example.com",
        "password": "test-password", "invitation_token": expired,
    }).status_code == 400

    monkeypatch.setattr(delivery.httpx, "post", lambda *args, **kwargs: httpx.Response(401))
    result = client.post("/api/invitations", headers=headers(alice), json={"email": "bob@example.com"})
    assert result.status_code == 502
    with database.SessionLocal() as db:
        assert db.query(Invitation).count() == 1
