import uuid
import enum
from sqlalchemy import Column, String, Numeric, Boolean, ForeignKey, DateTime, Enum as SAEnum

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class GradeType(str, enum.Enum):
    quiz = "quiz"
    exam = "exam"


class Grade(Base):
    """Grade record for a student in a course (quiz or exam)."""
    __tablename__ = "grades"

    id         = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String(36), ForeignKey("students.id", ondelete="SET NULL"), nullable=True)
    course_id  = Column(String(36), ForeignKey("courses.id"), nullable=False)

    type      = Column(SAEnum(GradeType, native_enum=False), nullable=False)
    title     = Column(String, nullable=False)
    score     = Column(Numeric(precision=10, scale=2), nullable=False)
    max_score = Column(Numeric(precision=10, scale=2), nullable=False)

    # Soft delete
    is_deleted = Column(Boolean, default=False, nullable=False)

    # Audit trail (mandatory on all business-critical tables)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    updated_by = Column(String(36), ForeignKey("users.id"), nullable=True)

    # Relationships
    student       = relationship("Student", back_populates="grades")
    course        = relationship("Course",  back_populates="grades")
    created_by_user = relationship("User", foreign_keys=[created_by])
    updated_by_user = relationship("User", foreign_keys=[updated_by])
