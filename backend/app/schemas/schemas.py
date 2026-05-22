# ─────────────────────────────────────────────────────────────
# schemas/schemas.py
#
# This file contains schemas that do NOT belong in any single
# model-specific schema file because they combine data from
# multiple models (student + session + course + attendance).
#
# What lives here:
#   - AttendanceWithSessionInfo  → used in student attendance history
#   - StudentStats               → calculated stats for one student
#   - StudentProfileResponse     → full student profile response
#
# What was REMOVED from here (duplicates — use the originals):
#   - StudentCreate    → use app.schemas.student.StudentCreate
#   - StudentResponse  → use app.schemas.student.StudentOut
#   - AttendanceResponse → use app.schemas.attendance.AttendanceOut
# ─────────────────────────────────────────────────────────────

from uuid import UUID
from datetime import datetime
from typing import Optional, List

from pydantic import BaseModel

from app.models.student    import StudentYear
from app.models.attendance import AttendanceStatus, CheckInMethod


# ══════════════════════════════════════════════════════════════
#  ATTENDANCE WITH SESSION INFO
#  Used inside StudentProfileResponse to show full history.
#  Combines data from: attendance + session + course tables.
# ══════════════════════════════════════════════════════════════

class AttendanceWithSessionInfo(BaseModel):
    session_id:      UUID
    session_name:    str              # name of the lecture/session
    course_name:     str              # which course it belongs to
    student_name:    Optional[str] = None # Added for general listing
    status:          AttendanceStatus # "present" or "absent"
    check_in_method: CheckInMethod = CheckInMethod.qr  # "qr" or "rfid"
    recorded_at:     datetime         # when attendance was recorded
    verification_reason: Optional[str] = None # Why status was changed (e.g. appeal)


# ══════════════════════════════════════════════════════════════
#  STUDENT STATS
#  Calculated in the route — not stored in the database.
#  Used inside StudentProfileResponse.
# ══════════════════════════════════════════════════════════════

class StudentStats(BaseModel):
    total_sessions:     int    # total sessions for enrolled courses
    present_count:      int    # sessions the student attended
    absent_count:       int    # sessions the student missed
    attendance_percent: float  # present / total * 100
    risk_level:         str    # "good" (>=75%) | "warning" (50-74%) | "danger" (<50%)


# ══════════════════════════════════════════════════════════════
#  STUDENT PROFILE RESPONSE
#  Returned by GET /students/{id}/profile
#  Combines: basic info + enrolled courses + attendance history + stats
# ══════════════════════════════════════════════════════════════

class StudentProfileResponse(BaseModel):
    # Basic info
    id:           UUID
    full_name:    str
    student_code: str
    email:        Optional[str] = None
    notification_email: Optional[str] = None
    year:         Optional[StudentYear] = None
    bio:          Optional[str] = None
    photo_url:    Optional[str] = None

    # Phone fields (normalized to 20XXXXXXXXXX)
    student_phone: Optional[str] = None
    parent_phone:  Optional[str] = None

    # Account activation
    is_account_activated: bool = False

    # Telegram — legacy String chat IDs
    student_telegram_chat_id: Optional[str] = None
    parent_telegram_chat_id:  Optional[str] = None

    # Telegram — new phone-verified BIGINT user IDs
    telegram_student_id: Optional[int] = None
    telegram_parent_id:  Optional[int] = None

    # Enrolled course names
    courses: List[str] = []

    # Full attendance history — newest first
    attendance_history: List[AttendanceWithSessionInfo] = []

    # Quiz history
    quiz_history: List[dict] = []  # Use dict to avoid circular imports, will be populated with QuizParticipantOut data

    # Calculated stats
    stats: StudentStats