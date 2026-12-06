import httpx

from ..config import settings


def email_invitation(email, message):
    return httpx.post(
        "https://api.brevo.com/v3/smtp/email",
        headers={"api-key": settings.brevo_api_key},
        json={
            "sender": {"email": settings.brevo_sender_email, "name": settings.brevo_sender_name},
            "to": [{"email": email}],
            "subject": "You’re invited to Private Circle",
            "textContent": message,
        },
        timeout=10,
    )
