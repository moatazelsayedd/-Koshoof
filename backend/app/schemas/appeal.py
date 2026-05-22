from uuid import UUID
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field
from app.models.appeal import AppealStatus, AppealType


class AppealCreate(BaseModel):
    """Student submits a grievance (تظلم) for an absence session.
    session_id is REQUIRED — grievances must target a specific session.
    """
    session_id:  UUID           # REQUIRED: must target a specific session
    course_id:   UUID
    appeal_type: AppealType
    reason:      str = Field(..., min_length=3, max_length=2000)
    proof_url:   Optional[str] = None


class AppealRespond(BaseModel):
    """Teacher responds to an appeal — reason is REQUIRED."""
    status:              AppealStatus  # approved or rejected
    instructor_reason:   str = Field(..., min_length=5, max_length=2000)


class AppealOut(BaseModel):
    id:                  UUID
    student_id:          UUID
    session_id:          Optional[UUID] = None
    course_id:           UUID
    appeal_type:         AppealType
    reason:              str
    proof_url:           Optional[str] = None
    status:              AppealStatus
    instructor_reason:   Optional[str] = None
    responded_at:        Optional[datetime] = None
    created_at:          datetime

    # Joined fields for display
    student_name:        Optional[str] = None
    session_name:        Optional[str] = None
    course_name:         Optional[str] = None
    # Attendance status at time of appeal (for teacher context)
    attendance_status:   Optional[str] = None

    model_config = {"from_attributes": True}


class EligibleSessionOut(BaseModel):
    """A session with its eligibility status for grievance submission.

    Returned by GET /appeals/eligible-sessions/{course_id}.
    The frontend uses is_eligible to enable/disable the session option,
    and ineligible_reason to show a helpful Arabic tooltip.
    """
    session_id:          UUID
    session_name:        str
    opened_at:           Optional[datetime] = None
    attendance_status:   Optional[str] = None   # present / absent / pending_verification / None
    is_eligible:         bool
    ineligible_reason:   Optional[str] = None   # Arabic explanation shown in UI
    has_pending_appeal:  bool = False

    model_config = {"from_attributes": True}

