import uuid
from sqlalchemy import Column, String, Integer, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class Group(Base):
    __tablename__ = "groups"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String, nullable=False)
    subject_id = Column(String(36), ForeignKey("courses.id"), nullable=False)
    schedule = Column(String, nullable=True)
    max_students = Column(Integer, nullable=False, default=0)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    course = relationship("Course", backref="groups")
    enrollments = relationship("StudentGroupEnrollment", back_populates="group", cascade="all, delete-orphan")


class StudentGroupEnrollment(Base):
    __tablename__ = "student_group_enrollments"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String(36), ForeignKey("students.id", ondelete="RESTRICT"), nullable=False)
    group_id = Column(String(36), ForeignKey("groups.id"), nullable=False)
    subject_id = Column(String(36), ForeignKey("courses.id"), nullable=False)
    enrolled_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("student_id", "subject_id", name="uq_student_subject_group"),
    )

    student = relationship("Student", backref="group_enrollments")
    group = relationship("Group", back_populates="enrollments")
    course = relationship("Course", backref="group_enrollments")
