import uuid
from sqlalchemy import String, Column, ForeignKey, UniqueConstraint

from sqlalchemy.orm import relationship
from app.database import Base


class CourseAssignment(Base):
    """Doctor (user) assigned to a course."""
    __tablename__ = "course_assignments"

    id        = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id   = Column(String(36), ForeignKey("users.id"),   nullable=False)
    course_id = Column(String(36), ForeignKey("courses.id"), nullable=False)

    __table_args__ = (
        UniqueConstraint("user_id", "course_id", name="uq_user_course"),
    )

    user   = relationship("User",   back_populates="course_assignments")
    course = relationship("Course", back_populates="course_assignments")


class StudentCourse(Base):
    """Student enrolled in a course (many-to-many join table)."""
    __tablename__ = "student_courses"

    id         = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String(36), ForeignKey("students.id", ondelete="RESTRICT"), nullable=False)
    course_id  = Column(String(36), ForeignKey("courses.id"),  nullable=False)

    # Prevent enrolling the same student in the same course twice
    __table_args__ = (
        UniqueConstraint("student_id", "course_id", name="uq_student_course_enrollment"),
    )

    student = relationship("Student", back_populates="course_enrollments")
    course  = relationship("Course",  back_populates="student_enrollments")