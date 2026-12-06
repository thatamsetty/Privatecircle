from hashlib import sha256

from fastapi import HTTPException
from sqlalchemy import select, update

from ..accounts.models import User
from ..clock import utc_now
from .models import Invitation


def digest_token(token):
    return sha256(token.encode()).hexdigest()


def active_invitation(token, now):
    return (
        Invitation.token_digest == digest_token(token),
        Invitation.used_at.is_(None),
        Invitation.expires_at > now,
    )


def invalid_invitation():
    return HTTPException(400, "This invitation has expired, has already been used, or is invalid.")


def invited_email(db, token):
    return db.scalar(select(Invitation.email).where(
        *active_invitation(token, utc_now()),
        ~select(User.id).where(User.email == Invitation.email).exists(),
    ))


def claim_invitation(db, token, email):
    now = utc_now()
    updated = db.execute(update(Invitation).where(
        *active_invitation(token, now), Invitation.email == email,
    ).values(used_at=now))
    if updated.rowcount != 1:
        raise invalid_invitation()
