# ─────────────────────────────────────────────────────────────
# routers/appeals.py
#
# Full transparent appeals system (Phase 4.6).
# Students can appeal absences; teachers must respond with
# a written reason. Escalation after 48 hours.
#
# Strict grievance validation rules:
#   - session_id is REQUIRED
#   - student must have an attendance record for that session
#   - attendance status must be 'absent' or 'pending_verification'
#   - 'present' students CANNOT submit a grievance
#   - no duplicate pending grievances for the same student/session
#   - approval is atomic: attendance + grievance in one transaction
# ─────────────────────────────────────────────────────────────

from uuid import UUID
from typing import List, Optional
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user, require_appeals_feature
from app.models.user import User, UserRole
from app.models.student import Student
from app.models.course import Course
from app.models.course_assignment import StudentCourse, CourseAssignment
from app.models.session import Session as SessionModel
from app.models.attendance import Attendance, AttendanceStatus
from app.models.appeal import Appeal, AppealStatus
from app.schemas.appeal import AppealCreate, AppealRespond, AppealOut, EligibleSessionOut
from app.services.telegram_service import notify_appeal_response

# Statuses that are eligible for grievance submission
ELIGIBLE_STATUSES = {AttendanceStatus.absent, AttendanceStatus.pending_verification}

router = APIRouter(prefix="/appeals", tags=["Appeals"], dependencies=[Depends(require_appeals_feature)])


# ══════════════════════════════════════════════════════════════
#  POST /appeals/  — student submits an appeal
# ══════════════════════════════════════════════════════════════

@router.post(
    "",
    response_model=AppealOut,
    status_code=status.HTTP_201_CREATED,
    summary="Submit an absence appeal",
)
def create_appeal(
    payload: AppealCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Student submits a grievance (تظلم) for a specific session.

    Strict validation rules (backend-enforced):
    1. session_id is REQUIRED.
    2. Student must have an attendance record for that session.
    3. Attendance status must be 'absent' or 'pending_verification'.
    4. 'present' students are blocked — they are already counted as attended.
    5. No duplicate pending grievances for the same student/session.
    """
    # ── Find student record ──────────────────────────────────
    student = db.query(Student).filter(Student.email == current_user.email).first()
    if not student:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="لا يوجد سجل طالب مرتبط بحسابك",
        )

    # ── session_id is REQUIRED for grievance submission ──────
    if not payload.session_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="يجب تحديد الجلسة لتقديم التظلم",
        )

    # ── Verify the session exists ────────────────────────────
    session = db.query(SessionModel).filter(SessionModel.id == payload.session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="الجلسة غير موجودة")

    # ── Verify the course exists ─────────────────────────────
    course = db.query(Course).filter(Course.id == payload.course_id).first()
    if not course:
        raise HTTPException(status_code=404, detail="المادة غير موجودة")

    # ── Verify student is enrolled in the course ─────────────
    enrollment = (
        db.query(StudentCourse)
        .filter(
            StudentCourse.student_id == student.id,
            StudentCourse.course_id == payload.course_id,
        )
        .first()
    )
    if not enrollment:
        raise HTTPException(status_code=403, detail="أنت غير مسجل في هذه المادة")

    # ── CRITICAL: Verify attendance record exists for session ─
    attendance = (
        db.query(Attendance)
        .filter(
            Attendance.student_id == student.id,
            Attendance.session_id == payload.session_id,
        )
        .first()
    )
    if not attendance:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="لا يوجد سجل حضور للطالب في هذه الجلسة. لا يمكن تقديم تظلم.",
        )

    # ── CRITICAL: Block 'present' students from appealing ────
    if attendance.status == AttendanceStatus.present:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="الطالب حاضر بالفعل في هذه الجلسة. لا يمكن تقديم تظلم لطالب تم تسجيله كحاضر.",
        )

    # ── CRITICAL: Only absent/pending_verification eligible ──
    if attendance.status not in ELIGIBLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"لا يمكن تقديم تظلم. حالة الحضور الحالية '{attendance.status.value if hasattr(attendance.status, 'value') else str(attendance.status)}' غير مؤهلة للتظلم.",
        )

    # ── Block duplicate active grievances ────────────────────
    existing = (
        db.query(Appeal)
        .filter(
            Appeal.student_id == student.id,
            Appeal.session_id == payload.session_id,
            Appeal.status == AppealStatus.pending,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="لديك تظلم معلق بالفعل على هذه الجلسة. لا يمكن تقديم تظلم آخر.",
        )

    # ── Create appeal ────────────────────────────────────────
    appeal = Appeal(
        student_id=student.id,
        session_id=payload.session_id,
        course_id=payload.course_id,
        appeal_type=payload.appeal_type,
        reason=payload.reason,
        proof_url=payload.proof_url,
    )
    db.add(appeal)
    db.commit()
    db.refresh(appeal)

    return _to_appeal_out(appeal, db)


# ══════════════════════════════════════════════════════════════
#  GET /appeals/eligible-sessions/{course_id}
#  Student fetches sessions eligible for grievance submission
# ══════════════════════════════════════════════════════════════

@router.get(
    "/eligible-sessions/{course_id}",
    response_model=List[EligibleSessionOut],
    summary="Get sessions eligible for grievance submission (student only)",
)
def get_eligible_sessions(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns sessions for a course where the student:
    - HAS an attendance record
    - Status is 'absent' OR 'pending_verification'
    - Does NOT already have a pending/approved grievance

    Sessions where student is 'present' are returned with ineligible=True
    so the frontend can display the reason.
    """
    student = db.query(Student).filter(Student.email == current_user.email).first()
    if not student:
        raise HTTPException(status_code=403, detail="لا يوجد سجل طالب مرتبط بحسابك")

    # Get all sessions for this course
    sessions = (
        db.query(SessionModel)
        .filter(SessionModel.course_id == course_id)
        .order_by(SessionModel.opened_at.desc())
        .all()
    )

    result: List[EligibleSessionOut] = []
    for sess in sessions:
        attendance = (
            db.query(Attendance)
            .filter(
                Attendance.student_id == student.id,
                Attendance.session_id == sess.id,
            )
            .first()
        )

        # No attendance record → completely excluded
        if not attendance:
            result.append(EligibleSessionOut(
                session_id=sess.id,
                session_name=sess.session_name,
                opened_at=sess.opened_at,
                attendance_status=None,
                is_eligible=False,
                ineligible_reason="لا يوجد سجل حضور للطالب في هذه الجلسة",
                has_pending_appeal=False,
            ))
            continue

        # Check for existing pending/approved appeal
        existing_appeal = (
            db.query(Appeal)
            .filter(
                Appeal.student_id == student.id,
                Appeal.session_id == sess.id,
                Appeal.status.in_([AppealStatus.pending, AppealStatus.approved]),
            )
            .first()
        )
        has_pending = existing_appeal is not None

        # Present → not eligible
        status_str = attendance.status.value if hasattr(attendance.status, "value") else str(attendance.status)

        if attendance.status == AttendanceStatus.present:
            result.append(EligibleSessionOut(
                session_id=sess.id,
                session_name=sess.session_name,
                opened_at=sess.opened_at,
                attendance_status=status_str,
                is_eligible=False,
                ineligible_reason="الطالب حاضر بالفعل في هذه الجلسة",
                has_pending_appeal=has_pending,
            ))
            continue

        # Already has an active grievance → not eligible for new submission
        if has_pending:
            result.append(EligibleSessionOut(
                session_id=sess.id,
                session_name=sess.session_name,
                opened_at=sess.opened_at,
                attendance_status=status_str,
                is_eligible=False,
                ineligible_reason="يوجد تظلم نشط بالفعل لهذه الجلسة",
                has_pending_appeal=True,
            ))
            continue

        # Eligible: absent or pending_verification
        if attendance.status in ELIGIBLE_STATUSES:
            result.append(EligibleSessionOut(
                session_id=sess.id,
                session_name=sess.session_name,
                opened_at=sess.opened_at,
                attendance_status=status_str,
                is_eligible=True,
                ineligible_reason=None,
                has_pending_appeal=False,
            ))
        else:
            result.append(EligibleSessionOut(
                session_id=sess.id,
                session_name=sess.session_name,
                opened_at=sess.opened_at,
                attendance_status=status_str,
                is_eligible=False,
                ineligible_reason="حالة الحضور غير مؤهلة للتظلم",
                has_pending_appeal=False,
            ))

    return result


# ══════════════════════════════════════════════════════════════
#  GET /appeals/  — teacher/admin sees appeals with filters
# ══════════════════════════════════════════════════════════════

@router.get(
    "",
    response_model=List[AppealOut],
    summary="Get appeals for the teacher's courses with optional filters",
)
def get_appeals_filtered(
    status: Optional[AppealStatus] = None,
    course_id: Optional[UUID] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Teacher/admin sees appeals for their assigned courses.
    Supports filtering by status (pending, approved, rejected) and course.
    Admin sees all appeals system-wide.
    """
    query = db.query(Appeal)

    if status:
        query = query.filter(Appeal.status == status)

    if course_id:
        query = query.filter(Appeal.course_id == course_id)

    if current_user.role not in (UserRole.admin, UserRole.teacher):
        # Only show appeals for courses assigned to this teacher/TA
        assigned_course_ids = [a.course_id for a in current_user.course_assignments]
        if not assigned_course_ids:
            return []
        query = query.filter(Appeal.course_id.in_(assigned_course_ids))

    appeals = query.order_by(Appeal.created_at.desc()).all()
    return [_to_appeal_out(a, db) for a in appeals]


# ══════════════════════════════════════════════════════════════
#  GET /appeals/my  — student sees their own appeals
# ══════════════════════════════════════════════════════════════

@router.get(
    "/my",
    response_model=List[AppealOut],
    summary="Get the student's own appeals",
)
def get_my_appeals(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Student sees all their own appeals (pending, approved, rejected)."""
    student = db.query(Student).filter(Student.email == current_user.email).first()
    if not student:
        return []

    appeals = (
        db.query(Appeal)
        .filter(Appeal.student_id == student.id)
        .order_by(Appeal.created_at.desc())
        .all()
    )
    return [_to_appeal_out(a, db) for a in appeals]


# ══════════════════════════════════════════════════════════════
#  GET /appeals/all  — admin sees all appeals with analytics
# ══════════════════════════════════════════════════════════════

@router.get(
    "/all",
    response_model=List[AppealOut],
    summary="Get all appeals (admin only)",
)
def get_all_appeals(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin sees all appeals system-wide for analytics."""
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(status_code=403, detail="Admin or Teacher access required")

    appeals = db.query(Appeal).order_by(Appeal.created_at.desc()).all()
    return [_to_appeal_out(a, db) for a in appeals]


# ══════════════════════════════════════════════════════════════
#  PUT /appeals/{id}/respond  — teacher responds to appeal
# ══════════════════════════════════════════════════════════════

@router.put(
    "/{appeal_id}/respond",
    response_model=AppealOut,
    summary="Respond to a student appeal (reason REQUIRED)",
)
def respond_to_appeal(
    appeal_id: UUID,
    payload: AppealRespond,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Teacher approves or rejects an appeal.
    An instructor_response (reason) is REQUIRED.
    """
    appeal = db.query(Appeal).filter(Appeal.id == appeal_id).first()
    if not appeal:
        raise HTTPException(status_code=404, detail="التظلم غير موجود")

    if appeal.status != AppealStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="تم الرد على هذا التظلم مسبقاً",
        )

    # ── Permission: must be assigned to the course or admin ──
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        assignment = (
            db.query(CourseAssignment)
            .filter(
                CourseAssignment.user_id == current_user.id,
                CourseAssignment.course_id == appeal.course_id,
            )
            .first()
        )
        if not assignment:
            raise HTTPException(status_code=403, detail="غير مخصص لهذه المادة")

    # ── Reject can't be "approved" and vice versa ────────────
    if payload.status == AppealStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="الحالة يجب أن تكون 'موافقة' أو 'رفض' فقط",
        )

    # ── Update appeal ────────────────────────────────────────
    appeal.status = payload.status
    appeal.instructor_reason = payload.instructor_reason
    appeal.responded_at = datetime.now(timezone.utc)
    appeal.responded_by = current_user.id

    # ── ATOMIC: If approved, update attendance in the SAME transaction ──
    # Both writes are committed together — prevents race conditions.
    if payload.status == AppealStatus.approved:
        attendance = (
            db.query(Attendance)
            .filter(
                Attendance.student_id == appeal.student_id,
                Attendance.session_id == appeal.session_id,
            )
            .with_for_update()   # row-level lock: prevents concurrent approval races
            .first()
        )
        if attendance:
            attendance.status = AttendanceStatus.present
            attendance.verified_by = current_user.id
            attendance.verification_reason = f"تم القبول بناءً على التظلم: {payload.instructor_reason}"
        else:
            # Attendance record was deleted in the meantime — rollback and reject
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="لم يتم العثور على سجل الحضور. تعذّر تحديث الحضور تلقائياً.",
            )

    # Single atomic commit — both appeal + attendance change together
    db.commit()
    db.refresh(appeal)

    # ── Send Telegram notification to student ────────────────────
    student = db.query(Student).filter(Student.id == appeal.student_id).first()
    
    if student:
        background_tasks.add_task(
            notify_appeal_response,
            db=db,
            student=student,
            status=payload.status.value,
            reason=payload.instructor_reason
        )

    return _to_appeal_out(appeal, db)


# ══════════════════════════════════════════════════════════════
#  HELPER: convert Appeal model to AppealOut with joined names
# ══════════════════════════════════════════════════════════════

def _to_appeal_out(appeal: Appeal, db: Session) -> AppealOut:
    """Enrich appeal with readable student/session/course names and current attendance status."""
    student = db.query(Student).filter(Student.id == appeal.student_id).first()
    session = db.query(SessionModel).filter(SessionModel.id == appeal.session_id).first()
    course = db.query(Course).filter(Course.id == appeal.course_id).first()

    # Fetch the attendance record to expose current status in the response
    attendance = None
    if appeal.session_id:
        attendance = (
            db.query(Attendance)
            .filter(
                Attendance.student_id == appeal.student_id,
                Attendance.session_id == appeal.session_id,
            )
            .first()
        )

    return AppealOut(
        id=appeal.id,
        student_id=appeal.student_id,
        session_id=appeal.session_id,
        course_id=appeal.course_id,
        appeal_type=appeal.appeal_type,
        reason=appeal.reason,
        proof_url=appeal.proof_url,
        status=appeal.status,
        instructor_reason=appeal.instructor_reason,
        responded_at=appeal.responded_at,
        created_at=appeal.created_at,
        student_name=student.full_name if student else None,
        session_name=session.session_name if session else None,
        course_name=course.name if course else None,
        attendance_status=attendance.status.value if hasattr(attendance.status, "value") and attendance else str(attendance.status) if attendance else None,
    )

