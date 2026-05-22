from uuid import UUID
import uuid as _uuid
from urllib.parse import quote
from typing import List, Optional
from datetime import datetime, timezone, timedelta
from io import BytesIO

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session as DBSession, joinedload

from app.database     import get_db
from app.dependencies import get_current_user
from app.models.user       import User, UserRole
from app.models.student    import Student
from app.models.session    import Session, SessionStatus
from app.models.course     import Course
from app.models.course_assignment import CourseAssignment
from app.models.course_assignment import StudentCourse
from app.models.attendance import Attendance, AttendanceStatus

from app.config import settings
from app.models.attendance_flag import AttendanceFlag
from app.models.qr_token       import QRToken
from app.schemas.session   import SessionCreate, SessionOut, SessionWithCourse
from app.features import check_feature_limit, is_feature_enabled
from app.utils.roles import get_role_value, user_has_role, user_can_manage_courses
from app.utils.datetime_utils import isoformat_utc

router = APIRouter(prefix="/sessions", tags=["Sessions"])


def _require_admin(current_user: User):
    if not user_has_role(current_user, UserRole.admin.value, UserRole.teacher.value, UserRole.ta.value):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff (admins, teachers, or TAs) can perform this action",
        )


def _check_session_manage_permission(session, current_user: User, db: DBSession):
    """
    Allow managing (closing/reopening) a session if the user is:
    1. An Admin.
    2. The original creator of the session.
    3. A doctor/TA assigned to the course linked to this session.
    Uses a direct DB query to avoid N+1 issues.
    """
    is_admin = user_has_role(current_user, UserRole.admin.value, UserRole.teacher.value, UserRole.ta.value)
    is_creator = session.created_by == current_user.id
    is_assigned = (
        db.query(CourseAssignment)
        .filter(
            CourseAssignment.course_id == session.course_id,
            CourseAssignment.user_id == current_user.id,
        )
        .first()
        is not None
    )
    if not (is_admin or is_creator or is_assigned):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "message": "Permission denied",
                "error_code": "err_session_permission",
            },
        )


# ══════════════════════════════════════════════════════════════
#  POST /sessions
# ══════════════════════════════════════════════════════════════

@router.post(
    "",
    response_model=SessionOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new session",
)
def create_session(
    payload: SessionCreate,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course = db.query(Course).filter(Course.id == str(payload.course_id)).first()
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Course with id '{payload.course_id}' not found",
        )



    if not user_can_manage_courses(current_user):
        assignment = (
            db.query(CourseAssignment)
            .filter(
                CourseAssignment.course_id == str(payload.course_id),
                CourseAssignment.user_id == str(current_user.id),
            )
            .first()
        )
        if not assignment:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only create sessions for courses you are assigned to.",
            )

    from datetime import date
    from sqlalchemy import func

    today_count = (
        db.query(Session)
        .filter(func.date(Session.created_at) == date.today())
        .count()
    )

    if not check_feature_limit("max_sessions_per_day", today_count):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Daily session limit reached.",
        )

    # Block concurrent open sessions for the same course
    existing_open = (
        db.query(Session)
        .filter(
            Session.course_id == str(payload.course_id),
            Session.status == SessionStatus.open,
        )
        .first()
    )
    if existing_open:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "A session for this course is already open.",
                "error_code": "err_session_already_open",
                "open_session_id": str(existing_open.id),
                "open_session_name": existing_open.session_name,
            },
        )

    session = Session(
        course_id=str(payload.course_id),
        session_name=payload.session_name,
        created_by=str(current_user.id),
        expected_latitude=payload.expected_latitude,
        expected_longitude=payload.expected_longitude,
        location_anchor_accuracy_meters=payload.location_anchor_accuracy_meters,
        location_radius_meters=payload.location_radius_meters,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


# ══════════════════════════════════════════════════════════════
#  GET /sessions
# ══════════════════════════════════════════════════════════════

@router.get(
    "",
    response_model=List[SessionWithCourse],
    summary="Get all sessions with course info",
)
def list_sessions(
    course_id: Optional[UUID] = None,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Session).options(joinedload(Session.course))

    if user_can_manage_courses(current_user):
        pass
    elif user_has_role(current_user, UserRole.ta.value):
        # TAs see sessions for their assigned courses
        query = query.join(
            CourseAssignment, CourseAssignment.course_id == Session.course_id
        ).filter(CourseAssignment.user_id == current_user.id)
    else:
        # Students see sessions for courses they are enrolled in
        from app.models.student import Student as StudentModel
        student = db.query(StudentModel).filter(
            StudentModel.email == current_user.email
        ).first()
        if not student:
            return []
        enrolled_course_ids = [
            sc.course_id for sc in
            db.query(StudentCourse).filter(StudentCourse.student_id == student.id).all()
        ]
        if not enrolled_course_ids:
            return []
        query = query.filter(Session.course_id.in_(enrolled_course_ids))

    # Optional filter by course
    if course_id:
        query = query.filter(Session.course_id == str(course_id))

    return query.order_by(Session.opened_at.desc()).all()


# ══════════════════════════════════════════════════════════════
#  PUT /sessions/{id}/close
# ══════════════════════════════════════════════════════════════

@router.put(
    "/{session_id}/close",
    response_model=SessionOut,
    summary="Close an open session",
)
def close_session(
    session_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.query(Session).filter(Session.id == str(session_id)).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if session.status == SessionStatus.closed:
        raise HTTPException(status_code=400, detail="Session is already closed")

    _check_session_manage_permission(session, current_user, db)

    session.status    = SessionStatus.closed
    session.closed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(session)
    return session

# ══════════════════════════════════════════════════════════════
#  PUT /sessions/{id}/reopen
# ══════════════════════════════════════════════════════════════

@router.put(
    "/{session_id}/reopen",
    response_model=SessionOut,
    summary="Reopen a closed session",
)
def reopen_session(
    session_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.query(Session).filter(Session.id == str(session_id)).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if session.status == SessionStatus.open:
        raise HTTPException(status_code=400, detail="Session is already open")

    _check_session_manage_permission(session, current_user, db)

    # Block reopen if another session for the same course is already open
    conflicting = (
        db.query(Session)
        .filter(
            Session.course_id == session.course_id,
            Session.status == SessionStatus.open,
            Session.id != session_id,
        )
        .first()
    )
    if conflicting:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "Another session for this course is already open.",
                "error_code": "err_session_already_open",
                "open_session_id": str(conflicting.id),
                "open_session_name": conflicting.session_name,
            },
        )

    session.status    = SessionStatus.open
    session.closed_at = None
    db.commit()
    db.refresh(session)
    return session


# ══════════════════════════════════════════════════════════════
#  GET /sessions/{id}/export  — download attendance as Excel
# ══════════════════════════════════════════════════════════════

@router.get(
    "/{session_id}/export",
    summary="Export session attendance to Excel",
)
def export_session_attendance(
    session_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Download a .xlsx file with the full attendance list for one session.

    Each row contains:
        Full Name | Student Code | Email | Status | Recorded At
    """
    session = db.query(Session).filter(Session.id == str(session_id)).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    records = (
        db.query(Attendance)
        .filter(Attendance.session_id == str(session_id))
        .outerjoin(Student, Attendance.student_id == Student.id)
        .order_by(Student.full_name.nulls_last())
        .all()
    )

    rows = [
        {
            "Full Name":    r.student.full_name if r.student else "[Deleted Student]",
            "Student Code": r.student.student_code if r.student else "—",
            "Email":        (r.student.email or "") if r.student else "",
            "Status":       r.status.value if hasattr(r.status, "value") else str(r.status),
            "Recorded At":  r.recorded_at.strftime("%Y-%m-%d %H:%M:%S") if r.recorded_at else "",
        }
        for r in records
    ]

    df = pd.DataFrame(rows) if rows else pd.DataFrame(
        columns=["Full Name", "Student Code", "Email", "Status", "Recorded At"]
    )

    output = BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        df.to_excel(writer, index=False, sheet_name="Attendance")
        worksheet = writer.sheets["Attendance"]
        for col in worksheet.columns:
            max_len = max(len(str(cell.value or "")) for cell in col) + 4
            worksheet.column_dimensions[col[0].column_letter].width = max_len

    output.seek(0)
    # RFC 5987: encode non-ASCII filename so browsers handle it correctly
    safe_name = f"attendance_{session.session_name}.xlsx"
    encoded_name = quote(safe_name, safe="")  # percent-encode all non-ASCII

    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": (
                f"attachment; filename=\"attendance.xlsx\"; "
                f"filename*=UTF-8''{encoded_name}"
            )
        },
    )

# ══════════════════════════════════════════════════════════════
#  GET /sessions/{id}  — get single session
# ══════════════════════════════════════════════════════════════

@router.get(
    "/{session_id}",
    response_model=SessionWithCourse,
    summary="Get a single session by ID",
)
def get_session(
    session_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = (
        db.query(Session)
        .options(joinedload(Session.course))
        .filter(Session.id == str(session_id))
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


# ══════════════════════════════════════════════════════════════
#  GET /sessions/{id}/attendance  — get attendance for session
# ══════════════════════════════════════════════════════════════

@router.get(
    "/{session_id}/attendance",
    summary="Get attendance records for a session",
)
def get_session_attendance(
    session_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.query(Session).filter(Session.id == str(session_id)).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    from app.models.attendance_flag import AttendanceFlag

    records = (
        db.query(Attendance)
        .filter(Attendance.session_id == str(session_id))
        .outerjoin(Student, Attendance.student_id == Student.id)
        .order_by(Student.full_name.nulls_last())
        .all()
    )

    result = []
    for r in records:
        flags_data = (
            db.query(AttendanceFlag)
            .filter(AttendanceFlag.attendance_id == r.id)
            .all()
        )
        result.append({
            "id":              str(r.id),
            "student_id":      str(r.student_id) if r.student_id else None,
            "full_name":       r.student.full_name if r.student else "[Deleted Student]",
            "student_code":    r.student.student_code if r.student else "—",
            "email":           (r.student.email or "") if r.student else "",
            "status":          r.status.value if hasattr(r.status, "value") else str(r.status),
            "check_in_method": r.check_in_method.value if hasattr(r.check_in_method, "value") and r.check_in_method else "qr",
            "recorded_at":     isoformat_utc(r.recorded_at),
            "trust_score":     r.trust_score,
            "location_verified": r.location_verified,
            "verified_by":     str(r.verified_by) if r.verified_by else None,
            "verification_reason": r.verification_reason,
            "flags": [
                {
                    "rule_id":    f.rule_id,
                    "confidence": f.confidence,
                    "evidence":   f.evidence_json,
                }
                for f in flags_data
            ],
        })

    return result


# ══════════════════════════════════════════════════════════════
#  GET /sessions/{id}/qr  — generate ephemeral QR token (5m–15m)
# ══════════════════════════════════════════════════════════════

@router.get(
    "/{session_id}/qr",
    summary="Get QR code data for an open session",
)
def get_session_qr(
    session_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not is_feature_enabled("qr_checkin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="QR check-in is not enabled",
        )

    session = db.query(Session).filter(Session.id == str(session_id)).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if session.status == SessionStatus.closed:
        raise HTTPException(status_code=400, detail="Session is closed")

    # [Expert Refactor] Move from in-memory dict to database for multi-worker support.
    # 1. Invalidate/Delete any previous tokens for this session to ensure 
    #    only ONE active QR code exists at a time (security + DB hygiene).
    db.query(QRToken).filter(QRToken.session_id == session.id).delete()

    # 2. Generate a new ephemeral token
    token_str = str(_uuid.uuid4())
    now = datetime.now(timezone.utc)
    expiry = now + timedelta(seconds=settings.qr_expiry_seconds)

    new_token = QRToken(
        session_id=session.id,
        token=token_str,
        expires_at=expiry,
        is_used=False
    )
    db.add(new_token)
    db.commit()

    return {
        "session_id":   str(session.id),
        "session_name": session.session_name,
        "status":       session.status.value if hasattr(session.status, "value") else str(session.status),
        "opened_at":    session.opened_at.isoformat(),
        "qr_token":     token_str,
        "expires_in":   settings.qr_expiry_seconds,
        "generated_at": now.isoformat(),
    }

# ══════════════════════════════════════════════════════════════
#  DELETE /sessions/{id}
# ══════════════════════════════════════════════════════════════

@router.delete(
    "/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a session (admin only)",
)
def delete_session(
    session_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(current_user)

    session = db.query(Session).filter(Session.id == str(session_id)).first()
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")

    if session.status == SessionStatus.open:
        raise HTTPException(status_code=400, detail="Cannot delete an open session. Close it first.")

    attendance_count = (
        db.query(Attendance).filter(Attendance.session_id == str(session_id)).count()
    )
    if attendance_count > 0:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot delete session — {attendance_count} attendance record(s) exist. "
                "Delete attendance records first."
            ),
        )

    # Clean up associated tokens and anonymous scan events to prevent FK errors
    from app.models.qr_token import QRToken
    
    db.query(QRToken).filter(QRToken.session_id == str(session_id)).delete()

    db.delete(session)
    db.commit()