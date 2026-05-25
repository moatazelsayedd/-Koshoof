import uuid
import enum
from sqlalchemy import Column, String, ForeignKey, DateTime, Enum as SAEnum, Float, Integer, Boolean

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class SessionStatus(str, enum.Enum):
    open   = "open"
    closed = "closed"


class Session(Base):
    __tablename__ = "sessions"

    id           = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    course_id    = Column(String(36), ForeignKey("courses.id"),  nullable=False)
    group_id     = Column(String(36), ForeignKey("groups.id"),   nullable=True)
    created_by   = Column(String(36), ForeignKey("users.id"),    nullable=False)
    updated_by   = Column(String(36), ForeignKey("users.id"),    nullable=True)

    session_name = Column("session_name", String, nullable=False)

    status    = Column(SAEnum(SessionStatus, native_enum=False), nullable=False, default=SessionStatus.open)
    opened_at = Column(DateTime(timezone=True), server_default=func.now())
    closed_at = Column(DateTime(timezone=True), nullable=True)

    # GPS location for QR anti-fraud Haversine check
    expected_latitude      = Column(Float, nullable=True)
    expected_longitude     = Column(Float, nullable=True)
    # Horizontal accuracy (m) when the anchor was captured; used to widen the allowed radius.
    location_anchor_accuracy_meters = Column(Float, nullable=True)
    location_radius_meters = Column(Integer, nullable=False, default=200, server_default="200")

    # Audit
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    course             = relationship("Course",     back_populates="sessions")
    group              = relationship("Group",      backref="sessions", foreign_keys=[group_id])
    created_by_user    = relationship("User",       back_populates="sessions", foreign_keys=[created_by])
    attendance_records = relationship("Attendance", back_populates="session")