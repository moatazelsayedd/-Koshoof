import uuid
import enum
from sqlalchemy import Column, String, DateTime, Enum as SAEnum, Text, Boolean, ForeignKey, BigInteger

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class StudentYear(str, enum.Enum):
    first  = "first"
    second = "second"
    third  = "third"
    fourth = "fourth"


class Student(Base):
    __tablename__ = "students"

    id           = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    full_name    = Column(String, nullable=False)
    student_code = Column(String, unique=True, nullable=False, index=True)

    # contact
    email              = Column(String, unique=True, nullable=True, index=True)
    notification_email = Column(String, nullable=True)

    # year
    year = Column(SAEnum(StudentYear, native_enum=False), nullable=True)

    # Profile
    bio       = Column(String, nullable=True)
    photo_url = Column(Text, nullable=True)

    # Phone numbers (normalized to 20XXXXXXXXXX format)
    student_phone = Column(String(20), nullable=True, unique=True, index=True)
    parent_phone  = Column(String(20), nullable=True, index=True)

    # Account activation (students activate their own account via POST /auth/activate)
    password_hash        = Column(String(255), nullable=True)
    is_account_activated = Column(Boolean, default=False, nullable=False)

    # Telegram linking (set when student/parent completes the /start flow)
    student_telegram_chat_id = Column(String, nullable=True)   # legacy String chat_id
    parent_telegram_chat_id  = Column(String, nullable=True)   # legacy String chat_id
    telegram_student_id      = Column(BigInteger, nullable=True, unique=True)  # new phone-verified BIGINT
    telegram_parent_id       = Column(BigInteger, nullable=True, index=True)  # parent can link multiple siblings

    # Soft delete
    is_deleted = Column(Boolean, default=False, nullable=False)

    # Audit
    registered_at = Column(DateTime(timezone=True), server_default=func.now())
    created_at    = Column(DateTime(timezone=True), server_default=func.now())
    updated_at    = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    attendance_records = relationship("Attendance",    back_populates="student", passive_deletes=True)
    course_enrollments = relationship("StudentCourse", back_populates="student", passive_deletes=True)
    telegram_links     = relationship("TelegramLink",  back_populates="student")
    grades             = relationship("Grade",         back_populates="student")
    fees               = relationship("Fee",           back_populates="student")