import re

from pydantic import BaseModel, Field, field_validator

from ..clock import iso_utc


class EmailAddress(BaseModel):
    email: str = Field(max_length=255)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        email = value.strip().casefold()
        if not re.fullmatch(r"[^@\s\x00-\x1f\x7f]+@[^@\s\x00-\x1f\x7f]+\.[^@\s\x00-\x1f\x7f]+", email):
            raise ValueError("Enter a valid email address")
        return email


class Login(EmailAddress):
    password: str = Field(min_length=1, max_length=72)

    @field_validator("password")
    @classmethod
    def password_bytes(cls, value):
        if len(value.encode()) > 72 or "\x00" in value:
            raise ValueError("Invalid password length or characters")
        return value


class Signup(Login):
    display_name: str = Field(max_length=80)
    password: str = Field(min_length=8, max_length=72)
    invite_code: str = Field(default="", max_length=256)
    invitation_token: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{43}$")

    @field_validator("display_name")
    @classmethod
    def strip_name(cls, value):
        if not value.strip():
            raise ValueError("Enter a display name")
        return value.strip()


def profile(user):
    return {
        "id": user.id, "display_name": user.display_name, "email": user.email,
        "avatar_color": user.avatar_color, "last_seen": iso_utc(user.last_seen),
    }
