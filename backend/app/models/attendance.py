import uuid
import enum
from sqlalchemy import Column, ForeignKey, DateTime, Enum as SAEnum, UniqueConstraint, Float, Integer, Boolean, String

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class AttendanceStatus(str, enum.Enum):
    present              = "present"
    absent               = "absent"
    pending_verification = "pending_verification"


class CheckInMethod(str, enum.Enum):
    qr               = "qr"
    manual           = "manual"
    manual_by_doctor = "manual_by_doctor"
    auto             = "auto"


class Attendance(Base):
    __tablename__ = "attendance"

    id         = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String(36), ForeignKey("students.id", ondelete="RESTRICT"), nullable=False)
    session_id = Column(String(36), ForeignKey("sessions.id"), nullable=False)

    status          = Column(SAEnum(AttendanceStatus, native_enum=False), nullable=False, default=AttendanceStatus.present)
    check_in_method = Column(SAEnum(CheckInMethod, native_enum=False), nullable=False, default=CheckInMethod.qr, server_default="qr")

    recorded_at = Column(DateTime(timezone=True), server_default=func.now())

    # GPS anti-fraud fields
    latitude          = Column(Float, nullable=True)
    longitude         = Column(Float, nullable=True)
    checkin_accuracy_meters = Column(Float, nullable=True)
    trust_score       = Column(Integer, nullable=False, default=100, server_default="100")
    location_verified = Column(Boolean, nullable=False, default=False, server_default="false")

    # Attendance type for smart check-in logic
    attendance_type    = Column(String, nullable=False, default="present", server_default="present")
    original_group_id  = Column(String(36), ForeignKey("groups.id"), nullable=True)

    # Teacher/TA verification
    verified_by         = Column(String(36), ForeignKey("users.id"), nullable=True)
    verification_reason = Column(String, nullable=True)

    # Device tracking
    device_fingerprint  = Column(String, nullable=True)

    # Audit
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    updated_by = Column(String(36), ForeignKey("users.id"), nullable=True)

    # One attendance record per student per session
    __table_args__ = (
        UniqueConstraint("student_id", "session_id", name="uq_student_session"),
    )

    # Relationships
    student          = relationship("Student", back_populates="attendance_records")
    session          = relationship("Session", back_populates="attendance_records")
    flags            = relationship("AttendanceFlag", back_populates="attendance", cascade="all, delete-orphan")
    verified_user    = relationship("User", foreign_keys=[verified_by])
    original_group   = relationship("Group", foreign_keys=[original_group_id])