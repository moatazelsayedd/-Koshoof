import secrets

from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    # ── Database (optional — EXE uses app/database.py AppData SQLite path) ───
    database_url: str | None = None

    # ── Security ──────────────────────────────────────────────────────────────
    secret_key: str = ""
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 480   # 8 hours
    refresh_token_expire_days: int = 30      # 30 days

    @property
    def resolved_secret_key(self) -> str:
        if self.secret_key:
            return self.secret_key
        if not hasattr(self, '_resolved_secret_key'):
            object.__setattr__(self, '_resolved_secret_key', secrets.token_hex(64))
        return self._resolved_secret_key

    # ── CORS ──────────────────────────────────────────────────────────────────
    cors_origins: str = ""

    @property
    def cors_origins_list(self) -> list[str]:
        if not self.cors_origins:
            return []
        return [origin.strip() for origin in self.cors_origins.split(",")]

    # ── QR Code ───────────────────────────────────────────────────────────────
    qr_expiry_seconds: int = 300  # 5 minutes

    # ── App metadata ──────────────────────────────────────────────────────────
    app_title: str = "Private Teacher Attendance System"
    app_version: str = "2.0.0"
    debug: bool = False
    port: int = 8000

    # ── Frontend URL (for Telegram deep links) ────────────────────────────────
    frontend_url: str = ""
    telegram_bot_token: str = ""

    @property
    def FRONTEND_URL(self) -> str:
        url = self.frontend_url
        if not url:
            url = "https://localhost:5173"
            
        # Resolve localhost/127.0.0.1 dynamically to the machine's local IP address
        if "localhost" in url or "127.0.0.1" in url:
            import socket
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                s.connect(("8.8.8.8", 80))
                local_ip = s.getsockname()[0]
                s.close()
                url = url.replace("localhost", local_ip).replace("127.0.0.1", local_ip)
            except Exception:
                pass
        return url

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        case_sensitive = False


@lru_cache
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
