import uuid
from sqlalchemy import Column, String, Numeric, Boolean, ForeignKey, DateTime, Date

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class Fee(Base):
    """Fee record for a student (e.g., monthly tuition)."""
    __tablename__ = "fees"

    id         = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String(36), ForeignKey("students.id", ondelete="SET NULL"), nullable=True)
    course_id  = Column(String(36), ForeignKey("courses.id"), nullable=True)

    due_date = Column(Date, nullable=False)
    amount   = Column(Numeric(precision=12, scale=2), nullable=False)
    label    = Column(String, nullable=True)  # e.g. "April 2026 Tuition"

    # Payment status
    is_paid       = Column(Boolean, default=False, nullable=False)
    paid_at       = Column(DateTime(timezone=True), nullable=True)
    confirmed_at  = Column(DateTime(timezone=True), nullable=True)
    confirmed_by  = Column(String(36), ForeignKey("users.id"), nullable=True)
    registered_by = Column(String(36), ForeignKey("users.id"), nullable=True)  # legacy compatibility

    # Soft delete
    is_deleted = Column(Boolean, default=False, nullable=False)

    # Audit trail
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    updated_by = Column(String(36), ForeignKey("users.id"), nullable=True)

    # Relationships
    student           = relationship("Student", back_populates="fees")
    course            = relationship("Course",  back_populates="fees")
    registered_by_user = relationship("User", foreign_keys=[registered_by])
    confirmed_by_user  = relationship("User", foreign_keys=[confirmed_by])
    created_by_user    = relationship("User", foreign_keys=[created_by])
    updated_by_user    = relationship("User", foreign_keys=[updated_by])
