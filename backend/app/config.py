from pathlib import Path
from secrets import token_urlsafe
from urllib.parse import urlsplit

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND / ".env", extra="ignore")

    database_url: str = f"sqlite:///{(BACKEND / 'chat.db').as_posix()}"
    jwt_secret: str = ""
    circle_invite_code: str = ""
    cloudinary_cloud_name: str = ""
    cloudinary_api_key: str = ""
    cloudinary_api_secret: str = ""
    frontend_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    public_app_url: str = ""
    brevo_api_key: str = ""
    brevo_sender_email: str = ""
    brevo_sender_name: str = "Private Circle"

    @property
    def invitation_origin(self):
        value = self.public_app_url.strip().rstrip("/")
        try:
            url = urlsplit(value)
            local = url.hostname in {"localhost", "127.0.0.1", "::1"}
            if url.hostname and not (url.username or url.password or url.path or url.query or url.fragment):
                if url.scheme == "https" or (local and url.scheme == "http"):
                    port = url.port
                    default_port = 443 if url.scheme == "https" else 80
                    host = f"[{url.hostname}]" if ":" in url.hostname else url.hostname
                    suffix = f":{port}" if port is not None and port != default_port else ""
                    return f"{url.scheme}://{host}{suffix}"
        except ValueError:
            pass
        return None

    @property
    def origins(self):
        origins = [origin.strip() for origin in self.frontend_origins.split(",") if origin.strip()]
        invitation_origin = self.invitation_origin
        if invitation_origin and invitation_origin not in origins:
            origins.append(invitation_origin)
        return origins


settings = Settings()
jwt_secret = settings.jwt_secret or token_urlsafe(48)
