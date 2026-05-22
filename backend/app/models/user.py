import uuid
import enum
from sqlalchemy import Column, String, Boolean, DateTime, Text, Integer, ForeignKey

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class UserRole(str, enum.Enum):
    admin   = "admin"
    teacher = "teacher"
    ta      = "ta"
    student = "student"


class User(Base):
    __tablename__ = "users"

    id              = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    full_name       = Column(String, nullable=False)
    email           = Column(String, unique=True, nullable=False, index=True)
    hashed_password = Column(String, nullable=False)
    role            = Column(String(50), nullable=False, default=UserRole.teacher.value)
    is_active       = Column(Boolean, default=True, nullable=False)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())
    updated_at      = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Profile
    photo_url       = Column(Text, nullable=True)
    bio             = Column(String, nullable=True)

    # Relationships
    course_assignments = relationship("CourseAssignment", back_populates="user")
    sessions           = relationship("Session", back_populates="created_by_user", foreign_keys="[Session.created_by]")