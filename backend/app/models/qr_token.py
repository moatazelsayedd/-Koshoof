import uuid
from sqlalchemy import Column, String, ForeignKey, DateTime, Boolean

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base

class QRToken(Base):
    __tablename__ = "qr_tokens"

    id         = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id = Column(String(36), ForeignKey("sessions.id"), nullable=False, index=True)
    token      = Column(String, unique=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    is_used    = Column(Boolean, default=False, nullable=False)

    # Relationship
    session = relationship("Session")
