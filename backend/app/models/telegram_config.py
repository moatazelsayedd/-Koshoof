import uuid
from sqlalchemy import Column, String, Boolean, DateTime

from sqlalchemy.sql import func
from app.database import Base


class TelegramConfig(Base):
    """Stores the teacher's Telegram bot token. One active config per deployment."""
    __tablename__ = "telegram_config"

    id           = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    bot_token    = Column(String, nullable=False)   # stored encrypted in production
    bot_username = Column(String, nullable=True)
    is_active    = Column(Boolean, default=True, nullable=False)
    created_at   = Column(DateTime(timezone=True), server_default=func.now())
    updated_at   = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
