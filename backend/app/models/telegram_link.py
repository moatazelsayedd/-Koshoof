import uuid
from sqlalchemy import Column, String, Boolean, ForeignKey, DateTime, Enum as SAEnum
import enum

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class TelegramLinkRole(str, enum.Enum):
    student = "student"
    parent  = "parent"


class TelegramLink(Base):
    """One-time linking codes for students/parents to connect their Telegram chat."""
    __tablename__ = "telegram_links"

    id          = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id  = Column(String(36), ForeignKey("students.id"), nullable=False)
    linked_role = Column(SAEnum(TelegramLinkRole, native_enum=False), nullable=False)

    # The unique code sent to the student/parent (e.g. TG-STUDENT-XXXX)
    link_code = Column(String, unique=True, nullable=False, index=True)

    # Filled in when the student/parent sends /start <code> to the bot
    chat_id   = Column(String, nullable=True)

    # Lifecycle
    linked_at = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # Relationship
    student = relationship("Student", back_populates="telegram_links")
