import uuid
import enum
from sqlalchemy import Column, String, Text, Boolean, DateTime, ForeignKey, Enum as SAEnum

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class AppealStatus(str, enum.Enum):
    pending  = "pending"
    approved = "approved"
    rejected = "rejected"


class AppealType(str, enum.Enum):
    absence = "absence"
    other   = "other"


class Appeal(Base):
    """Student appeal for an attendance absence record.

    Flow:
      1. Student submits appeal (status=pending)
      2. Teacher/TA responds with reason (approved/rejected)
      3. Telegram notification sent to student on status change
    """
    __tablename__ = "appeals"

    id         = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String(36), ForeignKey("students.id"), nullable=False)
    session_id = Column(String(36), ForeignKey("sessions.id"), nullable=True)
    course_id  = Column(String(36), ForeignKey("courses.id"),  nullable=False)

    # Student's appeal
    appeal_type = Column(SAEnum(AppealType, native_enum=False), nullable=False, default=AppealType.absence)
    reason      = Column(Text, nullable=False)
    proof_url   = Column(String, nullable=True)

    # Status and teacher response
    status            = Column(SAEnum(AppealStatus, native_enum=False), nullable=False, default=AppealStatus.pending)
    instructor_reason = Column(Text, nullable=True)
    responded_at      = Column(DateTime(timezone=True), nullable=True)
    responded_by      = Column(String(36), ForeignKey("users.id"), nullable=True)

    # Soft delete
    is_deleted = Column(Boolean, default=False, nullable=False)

    # Audit
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    student      = relationship("Student", backref="appeals")
    session      = relationship("Session", backref="appeals")
    course       = relationship("Course",  backref="appeals")
    responded_by_user = relationship("User", foreign_keys=[responded_by])
