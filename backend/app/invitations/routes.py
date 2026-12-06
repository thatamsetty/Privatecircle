import logging
import re
from datetime import timedelta
from secrets import token_urlsafe

import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select

from ..accounts.models import User
from ..accounts.schemas import EmailAddress
from ..accounts.security import current_user
from ..clock import utc_now
from ..config import settings
from ..database import get_db
from .delivery import email_invitation
from .models import Invitation
from .tokens import digest_token

router = APIRouter(prefix="/api/invitations", tags=["invitations"])
logger = logging.getLogger(__name__)
INVITE_DAYS = 7


@router.post("", status_code=201)
def invite(data: EmailAddress, sender=Depends(current_user), db=Depends(get_db)):
    origin = settings.invitation_origin
    if not origin:
        raise HTTPException(503, "Set PUBLIC_APP_URL to the app’s HTTPS address in backend/.env.")
    if not settings.brevo_api_key or not settings.brevo_sender_email:
        raise HTTPException(503, "Set BREVO_API_KEY and BREVO_SENDER_EMAIL in backend/.env.")
    if db.scalar(select(User.id).where(User.email == data.email)) is not None:
        raise HTTPException(409, "An account already uses that email. Look for them in Conversations.")

    token = token_urlsafe(32)
    invitation = Invitation(
        sender_id=sender.id, email=data.email, token_digest=digest_token(token),
        expires_at=utc_now() + timedelta(days=INVITE_DAYS),
    )
    db.add(invitation)
    db.commit()

    name = " ".join(sender.display_name.split())
    link = f"{origin}/#invite={token}"
    message = (
        f"{name} invited you to chat on Private Circle.\n\n"
        f"Open this link to create your account:\n{link}\n\n"
        f"This link is for {data.email}, can be used once, and expires in {INVITE_DAYS} days. "
        "If you weren’t expecting this invitation, you can ignore this email."
    )
    try:
        response = email_invitation(data.email, message)
    except httpx.RequestError:
        raise HTTPException(502, "Email delivery could not be confirmed. Check with the recipient before retrying.") from None
    if response.is_client_error:
        try:
            payload = response.json()
        except (ValueError, RecursionError):
            payload = None
        code = payload.get("code") if isinstance(payload, dict) else None
        if not isinstance(code, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{0,31}", code):
            code = "unknown"
        logger.warning("Brevo rejected invitation email: status=%s code=%s", response.status_code, code)
        db.delete(invitation)
        db.commit()
        raise HTTPException(502, "Brevo rejected the email. Check your API key, verified sender, and sending limit.")
    if response.status_code != 201:
        raise HTTPException(502, "Email delivery could not be confirmed. Check with the recipient before retrying.")
    return {"email": data.email}
