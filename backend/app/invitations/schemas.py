from pydantic import BaseModel, Field


class InvitationToken(BaseModel):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
