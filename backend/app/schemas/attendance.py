from uuid import UUID
from datetime import datetime
from typing import Optional
from pydantic import BaseModel
from app.models.attendance import AttendanceStatus, CheckInMethod
from app.schemas.student import StudentOut


class AttendanceOut(BaseModel):
    id:              UUID
    student_id:      UUID
    session_id:      UUID
    status:          AttendanceStatus   # Added — was missing
    check_in_method: CheckInMethod = CheckInMethod.qr   # RFID: "qr" or "rfid"
    recorded_at:     datetime

    model_config = {"from_attributes": True}


class AttendanceWithStudent(AttendanceOut):
    student: StudentOut

    model_config = {"from_attributes": True}


class QRTokenResponse(BaseModel):
    session_id: UUID
    qr_token:   str
    qr_url:     str


class CheckInRequest(BaseModel):
    student_code: str
    qr_token:     str


class CheckInResponse(BaseModel):
    result:      str
    message:     str
    student_id:  Optional[UUID] = None
    session_id:  Optional[UUID] = None
    recorded_at: Optional[datetime] = None