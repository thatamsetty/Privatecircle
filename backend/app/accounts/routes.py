from secrets import choice, compare_digest

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from ..clock import utc_now
from ..config import settings
from ..database import get_db
from ..invitations.schemas import InvitationToken
from ..invitations.tokens import claim_invitation, invalid_invitation, invited_email
from .models import User
from .schemas import Login, Signup, profile
from .security import current_user, make_token, passwords

router = APIRouter(prefix="/api/auth", tags=["accounts"])
COLORS = ["#845bdb", "#db7549", "#cf5b98", "#348e82", "#537cbc"]


@router.get("/config")
def auth_config():
    return {"invite_required": bool(settings.circle_invite_code)}


@router.post("/signup", status_code=201)
def signup(data: Signup, db=Depends(get_db)):
    token = data.invitation_token
    if token:
        if invited_email(db, token) != data.email:
            raise invalid_invitation()
    elif settings.circle_invite_code and not compare_digest(
        data.invite_code.encode(), settings.circle_invite_code.encode()
    ):
        raise HTTPException(403, "That Circle Code is incorrect")
    user = User(
        display_name=data.display_name, email=data.email,
        password_hash=passwords.hash(data.password), avatar_color=choice(COLORS),
    )
    if token:
        claim_invitation(db, token, data.email)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account already uses that email")
    return {"access_token": make_token(user.id), "user": profile(user)}


@router.post("/invitation")
def check_invitation(data: InvitationToken, db=Depends(get_db)):
    email = invited_email(db, data.token)
    if email is None:
        raise invalid_invitation()
    return {"email": email}


@router.post("/login")
def login(data: Login, db=Depends(get_db)):
    user = db.scalar(select(User).where(User.email == data.email))
    if user is None:
        passwords.dummy_verify()
    if user is None or not passwords.verify(data.password, user.password_hash):
        raise HTTPException(401, "Email or password is incorrect")
    user.last_seen = utc_now()
    db.commit()
    return {"access_token": make_token(user.id), "user": profile(user)}


@router.get("/me")
def me(user=Depends(current_user)):
    return profile(user)
