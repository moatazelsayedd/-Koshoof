import uuid
from sqlalchemy import Column, String, Integer, Boolean, DateTime, ForeignKey

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class Course(Base):
    __tablename__ = "courses"

    id         = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name       = Column(String, nullable=False)
    code       = Column(String, unique=True, nullable=False, index=True)
    semester   = Column(String, nullable=False)
    year       = Column(Integer, nullable=False)

    # Soft delete
    is_deleted = Column(Boolean, default=False, nullable=False)

    # Audit
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    updated_by = Column(String(36), ForeignKey("users.id"), nullable=True)

    # Relationships
    course_assignments  = relationship("CourseAssignment", back_populates="course")
    sessions            = relationship("Session",          back_populates="course")
    student_enrollments = relationship("StudentCourse",    back_populates="course")
    grades              = relationship("Grade",            back_populates="course")
    fees                = relationship("Fee",              back_populates="course")