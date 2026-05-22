import uuid
from sqlalchemy import Column, String, ForeignKey, DateTime, Integer, JSON
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class AttendanceFlag(Base):
    __tablename__ = "attendance_flags"

    id            = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    attendance_id = Column(String(36), ForeignKey("attendance.id", ondelete="CASCADE"), nullable=False)

    rule_id       = Column(String, nullable=False)          # e.g. "GPS_OUT_OF_RANGE"
    confidence    = Column(Integer, nullable=False)          # 0–100
    evidence_json = Column(JSON, nullable=True)              # details of what triggered the flag
    flagged_at    = Column(DateTime(timezone=True), server_default=func.now())

    # Relationships
    attendance = relationship("Attendance", back_populates="flags")
