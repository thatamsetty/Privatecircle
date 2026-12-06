from base64 import b64decode
from binascii import Error
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from ..clock import iso_utc


class IncomingMessage(BaseModel):
    to_user_id: int = Field(gt=0, strict=True)
    ciphertext: str = Field(max_length=65536)
    iv: str = Field(max_length=64)
    client_id: UUID | None = None

    @field_validator("ciphertext", "iv")
    @classmethod
    def validate_base64(cls, value, info):
        try:
            decoded = b64decode(value, validate=True)
        except (Error, ValueError):
            raise ValueError("Expected Base64")
        if info.field_name == "iv" and len(decoded) != 12:
            raise ValueError("Expected a 12-byte IV")
        if info.field_name == "ciphertext" and len(decoded) < 16:
            raise ValueError("Expected AES-GCM ciphertext")
        return value


class Typing(BaseModel):
    type: Literal["typing"]
    to_user_id: int = Field(gt=0, strict=True)
    is_typing: bool = Field(strict=True)


def encrypted_message(message):
    return {
        "id": message.id, "sender_id": message.sender_id, "receiver_id": message.receiver_id,
        "ciphertext": message.ciphertext, "iv": message.iv,
        "created_at": iso_utc(message.created_at), "client_id": message.client_id,
    }
