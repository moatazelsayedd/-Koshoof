import uuid
from sqlalchemy import Column, String, Boolean, DateTime, ForeignKey

from sqlalchemy.sql import func
from app.database import Base


class PasswordResetToken(Base):
    """Stores password reset tokens with 1-hour expiry."""
    __tablename__ = "password_reset_tokens"

    id         = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id    = Column(String(36), ForeignKey("users.id"), nullable=False)
    token      = Column(String, unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used       = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
