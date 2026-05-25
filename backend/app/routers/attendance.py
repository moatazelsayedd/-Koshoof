# ─────────────────────────────────────────────────────────────
# routes/attendance.py
# Attendance API endpoints:
#   POST /attendance/check-in         → record a student as present/absent
#   GET  /attendance/student/{id}     → full attendance history for one student
#
# Place at: backend/app/routers/attendance.py
# ─────────────────────────────────────────────────────────────

import logging
from uuid import UUID
from typing import List, Optional, Any
from fastapi import APIRouter, Depends, HTTPException, status, Body, BackgroundTasks
from sqlalchemy.orm import Session, joinedload

logger = logging.getLogger(__name__)

# Your existing database dependency
from app.database import get_db

# Your existing models
from app.models.attendance import Attendance, AttendanceStatus, CheckInMethod
from app.models.student    import Student
from app.models.session    import Session as SessionModel, SessionStatus
from app.models.course     import Course
from app.models.qr_token   import QRToken
from app.models.group      import Group, StudentGroupEnrollment

# Your existing auth dependency
from app.dependencies import get_current_user
from app.models.user import User, UserRole
from app.models.course_assignment import StudentCourse

# Schemas — your existing ones + new schemas.py
from app.schemas.attendance import AttendanceOut
from app.schemas.schemas    import AttendanceWithSessionInfo
from app.services.telegram_service import notify_attendance
from app.features import is_feature_enabled

router = APIRouter(prefix="/attendance", tags=["Attendance"])


@router.get("/", response_model=List[AttendanceWithSessionInfo])
def list_attendance(
    student_name: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Attendance).options(
        joinedload(Attendance.session).joinedload(SessionModel.course),
        joinedload(Attendance.student)
    )

    if current_user.role == UserRole.student:
         # Find the student record for this user
         student_record = db.query(Student).filter(Student.email.like(current_user.email)).first()
         if not student_record:
             raise HTTPException(status_code=404, detail="No student record linked to this user email")
         q = q.filter(Attendance.student_id == student_record.id)
    elif student_name:
         q = q.join(Student).filter(Student.full_name.like(f"%{student_name}%"))
        
    records = q.order_by(Attendance.recorded_at.desc()).all()
    
    return [
        AttendanceWithSessionInfo(
            session_id=r.session_id,
            session_name=r.session.session_name,
            course_name=r.session.course.name,
            student_name=r.student.full_name if r.student else "غير معروف",
            status=r.status,
            check_in_method=r.check_in_method if r.check_in_method else "qr",
            recorded_at=r.recorded_at,
            verification_reason=r.verification_reason,
        )
        for r in records
    ]


# ══════════════════════════════════════════════════════════════
#  POST /attendance/check-in
# ══════════════════════════════════════════════════════════════

from pydantic import BaseModel as PydanticBase

class ManualCheckInRequest(PydanticBase):
    student_id: UUID
    session_id: UUID
    attendance_status: AttendanceStatus = AttendanceStatus.present
    latitude:     Optional[float] = None
    longitude:    Optional[float] = None

@router.post(
    "/check-in",
    response_model=AttendanceOut,
    status_code=status.HTTP_201_CREATED,
    summary="Record student attendance for a session",
)
def check_in(
    payload: ManualCheckInRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Record a student's attendance for a specific session.

    JSON body:
        student_id        → the student's UUID
        session_id        → the session's UUID
        attendance_status → "present" (default) or "absent"

    Validations:
        - Student must exist
        - Session must exist
        - Session must be open (not closed)
        - Cannot record the same student twice in the same session
    """

    # ── Validation 1: student must exist ─────────────────────
    student = db.query(Student).filter(Student.id == payload.student_id).first()
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="الطالب غير موجود",
        )

    # ── Validation 2: session must exist ─────────────────────
    session = db.query(SessionModel).filter(SessionModel.id == payload.session_id).first()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="الجلسة غير موجودة",
        )

    # ── Validation 3: session must be open ───────────────────
    # We don't want to record attendance for a closed lecture
    if session.status == SessionStatus.closed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="لا يمكن تسجيل الحضور — الجلسة مغلقة",
        )

    # ── Validation 4: no duplicate attendance ────────────────
    # The DB has a unique constraint on (student_id, session_id)
    # but we check here first to return a clear error message
    existing = (
        db.query(Attendance)
        .filter(
            Attendance.student_id == payload.student_id,
            Attendance.session_id == payload.session_id,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"تم تسجيل الحضور مسبقاً لهذا الطالب في نفس الجلسة "
                f"(الحالة: {existing.status.value if hasattr(existing.status, 'value') else str(existing.status)})"
            ),
        )

    # ── Validation 5: GPS location check ──────────────────────
    if is_feature_enabled("gps_validation"):
        if session.expected_latitude and session.expected_longitude:
            if payload.latitude is None or payload.longitude is None:
                raise HTTPException(
                    status_code=400,
                    detail="يجب إرسال موقع GPS لتسجيل الحضور في هذه الجلسة",
                )
            from app.utils.location import haversine_distance
            distance = haversine_distance(
                session.expected_latitude,
                session.expected_longitude,
                payload.latitude,
                payload.longitude,
            )
            logger.info(
                f"[GPS] student={student.full_name} | "
                f"session={session.session_name} | "
                f"distance={round(distance, 1)}m | "
                f"allowed={session.location_radius_meters}m | "
                f"result={'BLOCKED' if distance > session.location_radius_meters else 'ALLOWED'}"
            )
            if distance > session.location_radius_meters:
                raise HTTPException(
                    status_code=403,
                    detail={
                        "message": f"الطالب خارج النطاق الجغرافي المسموح به ({round(distance, 1)} متر، الحد المسموح {session.location_radius_meters} متر)",
                        "distance_meters": round(distance, 1),
                        "allowed_radius_meters": session.location_radius_meters,
                    },
                )
        else:
            logger.info(
                f"[GPS] student={student.full_name} | "
                f"session={session.session_name} | "
                f"no location set on session — skip GPS check"
            )
    else:
        logger.info("[GPS] gps_validation feature is disabled — skip GPS check")

    # ── Save attendance record ────────────────────────────────
    record = Attendance(
        student_id=payload.student_id,
        session_id=payload.session_id,
        status=payload.attendance_status,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    # ── Telegram Notification ────────────────────────────────
    if record.status in [AttendanceStatus.present, AttendanceStatus.absent]:
        background_tasks.add_task(
            notify_attendance, 
            db, 
            student, 
            session.course.name, 
            record.status.value if hasattr(record.status, "value") else str(record.status)
        )

    return record


# ══════════════════════════════════════════════════════════════
#  GET /attendance/student/{id}
# ══════════════════════════════════════════════════════════════

@router.get(
    "/student/{student_id}",
    response_model=List[AttendanceWithSessionInfo],
    summary="Get full attendance history for one student",
)
def get_student_attendance(
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Return the complete attendance history for a student.

    Each item includes:
        - session_id
        - session_name  (the lecture title)
        - course_name   (which course the session belongs to)
        - status        ("present" or "absent")
        - recorded_at   (timestamp)

    Results are ordered newest first.
    """

    # ── Validation: student must exist ───────────────────────
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Student with id '{student_id}' not found",
        )

    # ── Fetch all attendance records ──────────────────────────
    # joinedload fetches session + course in the same query
    # This prevents the N+1 problem (one extra query per record)
    records = (
        db.query(Attendance)
        .filter(Attendance.student_id == student_id)
        .options(
            joinedload(Attendance.session).joinedload(SessionModel.course)
        )
        .order_by(Attendance.recorded_at.desc())
        .all()
    )

    # ── Shape records into the response format ────────────────
    return [
        AttendanceWithSessionInfo(
            session_id=r.session_id,
            session_name=r.session.session_name,  # from Session model
            course_name=r.session.course.name,     # from Course via Session
            status=r.status,
            check_in_method=r.check_in_method if r.check_in_method else "qr",
            recorded_at=r.recorded_at,
            verification_reason=r.verification_reason,
        )
        for r in records
    ]

# ══════════════════════════════════════════════════════════════
#  POST /attendance/checkin  — QR-based check-in
# ══════════════════════════════════════════════════════════════

class QRCheckInRequest(PydanticBase):
    student_code: str
    qr_token:     str
    latitude:     Optional[float] = None
    longitude:    Optional[float] = None
    location_accuracy_meters: Optional[float] = None
    device_fingerprint: Optional[str] = None

class QRCheckInResponse(PydanticBase):
    result:      str
    message:     str
    recorded_at: str | None = None
    trust_score: int | None = None
    status:      str | None = None
    flags:       list[dict[str, Any]] | None = None


@router.post(
    "/checkin",
    response_model=QRCheckInResponse,
    summary="QR-based student check-in",
)
def qr_checkin(
    background_tasks: BackgroundTasks,
    payload: QRCheckInRequest = Body(...),
    db: Session = Depends(get_db),
):
    from app.utils.datetime_utils import utc_now, as_utc_aware, isoformat_utc

    if not is_feature_enabled("qr_checkin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="QR check-in is not enabled",
        )

    # 1. Find student by code
    student = db.query(Student).filter(
        Student.student_code == payload.student_code
    ).first()
    if not student:
        raise HTTPException(
            status_code=404,
            detail=f"كود الطالب '{payload.student_code}' غير موجود"
        )

    # 2. Validate the QR token exists in the database
    # [Expert Refactor] Moving from in-memory dict to the qr_tokens table.
    # Added with_for_update() to prevent race conditions during concurrent check-ins.
    token_record = db.query(QRToken).filter(QRToken.token == payload.qr_token).with_for_update().first()

    if not token_record:
        raise HTTPException(
            status_code=400,
            detail="رمز QR غير صالح أو منتهي الصلاحية، يرجى طلب رمز جديد"
        )

    # 3. Check token expiry (SQLite may return naive datetimes)
    now = utc_now()
    expires_at = as_utc_aware(token_record.expires_at)
    if expires_at and now > expires_at:
        raise HTTPException(
            status_code=400,
            detail="رمز QR غير صالح أو منتهي الصلاحية، يرجى طلب رمز جديد"
        )

    # 4. Look up the session linked to the token
    session = db.query(SessionModel).filter(
        SessionModel.id == token_record.session_id
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="الجلسة غير موجودة")

    # 5. Session must be open
    if session.status == SessionStatus.closed:
        raise HTTPException(
            status_code=400,
            detail="لا يمكن تسجيل الحضور — الجلسة مغلقة"
        )

    # 5b. Smart check-in logic for group-based sessions
    group_check_result = None  # None = proceed normally, else = smart check-in result
    if session.group_id:
        enrolled_in_group = db.query(StudentGroupEnrollment).filter(
            StudentGroupEnrollment.student_id == student.id,
            StudentGroupEnrollment.group_id == session.group_id,
        ).first()
        if not enrolled_in_group:
            # Student is NOT enrolled in this session's group
            logger.info(f"[SMART-CHECKIN] Student {student.student_code} not in group {session.group_id} for session {session.id}")

            # Check if student is enrolled in this subject at all
            from app.models.course_assignment import StudentCourse
            enrolled_in_subject = db.query(StudentCourse).filter(
                StudentCourse.student_id == student.id,
                StudentCourse.course_id == session.course_id,
            ).first()
            if not enrolled_in_subject:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="غير مسجل في هذه المادة"
                )

            # Check if student is enrolled in a DIFFERENT group for the same subject
            other_enrollment = db.query(StudentGroupEnrollment).filter(
                StudentGroupEnrollment.student_id == student.id,
                StudentGroupEnrollment.subject_id == session.course_id,
                StudentGroupEnrollment.group_id != session.group_id,
            ).first()

            if other_enrollment:
                # Student is in a different group — check for unexcused absence this week
                from datetime import timedelta, timezone
                from app.models.attendance import Attendance as AttModel
                week_ago = utc_now() - timedelta(days=7)

                # Find closed sessions in the student's original group this week
                absent_this_week = db.query(AttModel).join(
                    SessionModel, AttModel.session_id == SessionModel.id
                ).filter(
                    AttModel.student_id == student.id,
                    SessionModel.group_id == other_enrollment.group_id,
                    SessionModel.status == SessionStatus.closed,
                    SessionModel.closed_at >= week_ago,
                    AttModel.status == AttendanceStatus.absent,
                ).first()

                group_check_result = {
                    "type": "makeup" if absent_this_week else "extra",
                    "original_group_id": other_enrollment.group_id,
                }
                logger.info(
                    f"[SMART-CHECKIN] Student {student.student_code} → "
                    f"{group_check_result['type']} (original_group={other_enrollment.group_id})"
                )
            else:
                # Student enrolled in subject but no group — should not happen normally
                logger.info(f"[SMART-CHECKIN] Student {student.student_code} has no group enrollment for subject {session.course_id}")

    # 6. Check device fingerprint
    if payload.device_fingerprint:
        existing = db.query(Attendance).filter(
            Attendance.session_id == session.id,
            Attendance.device_fingerprint == payload.device_fingerprint,
            Attendance.device_fingerprint != None
        ).first()
        if existing:
            raise HTTPException(
                status_code=400,
                detail="لا يمكن تسجيل الحضور من نفس الجهاز مرة أخرى"
            )

    # 7. Check duplicate attendance
    existing = db.query(Attendance).filter(
        Attendance.student_id == student.id,
        Attendance.session_id == session.id,
    ).with_for_update().first()
    if existing:
        return QRCheckInResponse(
            result="duplicate",
            message="تم تسجيل حضورك مسبقاً في هذه الجلسة",
            recorded_at=isoformat_utc(existing.recorded_at),
        )

    # 8. GPS location check (hard block before creating record)
    if is_feature_enabled("gps_validation"):
        if session.expected_latitude and session.expected_longitude:
            if payload.latitude is None or payload.longitude is None:
                raise HTTPException(
                    status_code=400,
                    detail="يجب إرسال موقع GPS لتسجيل الحضور في هذه الجلسة",
                )
            from app.utils.location import haversine_distance
            distance = haversine_distance(
                session.expected_latitude,
                session.expected_longitude,
                payload.latitude,
                payload.longitude,
            )
            logger.info(
                f"[GPS] student={student.full_name} | "
                f"session={session.session_name} | "
                f"distance={round(distance, 1)}m | "
                f"allowed={session.location_radius_meters}m | "
                f"result={'BLOCKED' if distance > session.location_radius_meters else 'ALLOWED'}"
            )
            if distance > session.location_radius_meters:
                att_type = group_check_result["type"] if group_check_result else "present"
                orig_group = group_check_result["original_group_id"] if group_check_result else None
                record = Attendance(
                    student_id=student.id,
                    session_id=session.id,
                    status=AttendanceStatus.absent,
                    check_in_method=CheckInMethod.qr,
                    latitude=payload.latitude,
                    longitude=payload.longitude,
                    checkin_accuracy_meters=payload.location_accuracy_meters,
                    device_fingerprint=payload.device_fingerprint,
                    verification_reason="خارج النطاق الجغرافي المسموح به",
                    attendance_type=att_type,
                    original_group_id=orig_group,
                )
                db.add(record)
                db.commit()
                db.refresh(record)
                return QRCheckInResponse(
                    result="absent_gps",
                    message=f"تم تسجيلك غائباً — أنت خارج النطاق المسموح به ({round(distance, 1)} متر، الحد المسموح {session.location_radius_meters} متر)",
                    recorded_at=isoformat_utc(record.recorded_at),
                    status="absent",
                )
        else:
            logger.info(
                f"[GPS] student={student.full_name} | "
                f"session={session.session_name} | "
                f"no location set on session — skip GPS check"
            )
    else:
        logger.info("[GPS] gps_validation feature is disabled — skip GPS check")

    # 10. Record attendance (initially as present — trust engine may downgrade)
    record = Attendance(
        student_id=student.id,
        session_id=session.id,
        status=AttendanceStatus.present,
        check_in_method=CheckInMethod.qr,
        latitude=payload.latitude,
        longitude=payload.longitude,
        checkin_accuracy_meters=payload.location_accuracy_meters,
        device_fingerprint=payload.device_fingerprint,
    )

    # Apply smart check-in result if present
    if group_check_result:
        record.attendance_type = group_check_result["type"]
        record.original_group_id = group_check_result["original_group_id"]

    db.add(record)
    db.flush()

    # If smart check-in, skip trust engine and return immediately
    if group_check_result:
        db.commit()
        db.refresh(record)
        if group_check_result["type"] == "makeup":
            msg = "تم تسجيل حضورك كتعويض ✓"
        else:
            msg = "تم تسجيل حضورك كحصة إضافية ✓"
        return QRCheckInResponse(
            result="valid",
            message=msg,
            recorded_at=isoformat_utc(record.recorded_at),
            status="present",
        )

    # 11. Run trust engine on the QR check-in
    from app.services.trust_engine import evaluate_trust
    trust_score, flags = evaluate_trust(
        db=db,
        attendance=record,
        session=session,
        latitude=payload.latitude,
        longitude=payload.longitude,
        student_accuracy=payload.location_accuracy_meters,
    )

    # 12. Update attendance record with trust results
    record.trust_score = trust_score

    # If location verification failed, mark as absent instead of present
    has_location_failure = any(f.rule_id in ["GPS_OUT_OF_RANGE", "NO_GPS_PROVIDED"] for f in flags)

    if has_location_failure:
        record.status = AttendanceStatus.absent
    elif trust_score < 70:
        record.status = AttendanceStatus.pending_verification

    # 13. Save attendance + flags in one commit (avoids partial records on flag insert errors)
    for flag in flags:
        db.add(flag)
    db.commit()
    db.refresh(record)

    # ── Telegram Notification ────────────────────────────────
    if record.status in [AttendanceStatus.present, AttendanceStatus.absent]:
        background_tasks.add_task(
            notify_attendance, 
            db, 
            student, 
            session.course.name, 
            record.status.value if hasattr(record.status, "value") else str(record.status)
        )

    # 14. Token is multi-use ephemeral (valid until expires_at), 
    # so we no longer invalidate it here.

    # 15. Build flag summaries for response
    flag_summaries = [
        {
            "rule_id": f.rule_id,
            "confidence": f.confidence,
            "evidence": f.evidence_json,
        }
        for f in flags
    ]

    if record.status == AttendanceStatus.pending_verification:
        return QRCheckInResponse(
            result="pending",
            message="تم استلام طلب الحضور وهو قيد المراجعة من قِبل المدرس",
            recorded_at=isoformat_utc(record.recorded_at),
            trust_score=trust_score,
            status=record.status.value if hasattr(record.status, "value") else str(record.status),
            flags=flag_summaries if flag_summaries else None,
        )

    return QRCheckInResponse(
        result="valid",
        message=f"تم تسجيل حضورك بنجاح، أهلاً {student.full_name}!",
        recorded_at=isoformat_utc(record.recorded_at),
        trust_score=trust_score,
        status=record.status.value if hasattr(record.status, "value") else str(record.status),
        flags=flag_summaries if flag_summaries else None,
    )


@router.delete("/{student_id}/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_attendance(
    student_id: UUID,
    session_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Remove an attendance record. Only staff (teachers or TAs) can do this.
    """
    from app.models.user import UserRole
    if current_user.role not in [UserRole.admin, UserRole.teacher, UserRole.ta]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only staff (admins, teachers, or TAs) can perform this action",
        )
    
    record = db.query(Attendance).filter(
        Attendance.student_id == student_id,
        Attendance.session_id == session_id
    ).first()
    
    if not record:
        raise HTTPException(status_code=404, detail="سجل الحضور غير موجود")
    
    db.delete(record)
    db.commit()
    return None


# ══════════════════════════════════════════════════════════════
#  PUT /attendance/{attendance_id}/verify
# ══════════════════════════════════════════════════════════════

class VerifyAttendanceRequest(PydanticBase):
    action: str  # "approve" or "reject"
    reason: str

@router.put("/{attendance_id}/verify", summary="Approve or reject a flagged attendance record")
def verify_attendance(
    attendance_id: UUID,
    payload: VerifyAttendanceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Teacher/Admin endpoint to manually approve or reject a check-in that 
    was flagged by the trust engine (status = pending_verification).
    """
    from app.models.user import UserRole
    if current_user.role not in [UserRole.admin, UserRole.teacher, UserRole.ta]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="غير مصرح لك بهذه العملية"
        )

    record = db.query(Attendance).filter(Attendance.id == attendance_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="سجل الحضور غير موجود")

    if payload.action not in ["approve", "reject"]:
        raise HTTPException(status_code=400, detail="إجراء غير صالح، استخدم 'approve' أو 'reject'")

    # Only update status if it was pending or we want to override it anyway. 
    # Usually teachers just override it.
    if payload.action == "approve":
        record.status = AttendanceStatus.present
    else:
        record.status = AttendanceStatus.absent

    # Add audit info directly to the record
    record.verified_by = current_user.id
    record.verification_reason = payload.reason
    
    # We could also log into an audit or event table here if requested
    db.commit()
    db.refresh(record)

    return {
        "id": str(record.id),
        "status": record.status.value if hasattr(record.status, "value") else str(record.status),
        "verified_by": str(record.verified_by),
        "verification_reason": record.verification_reason
    }


# ══════════════════════════════════════════════════════════════
#  POST /attendance/manual  — manual check-in by doctor/TA
# ══════════════════════════════════════════════════════════════

class ManualAttendanceRequest(PydanticBase):
    student_id: UUID
    session_id: UUID
    note: Optional[str] = None


@router.post(
    "/manual",
    response_model=AttendanceOut,
    status_code=status.HTTP_201_CREATED,
    summary="Manually record attendance by doctor/TA",
)
def manual_checkin(
    payload: ManualAttendanceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.features import is_feature_enabled

    if not is_feature_enabled("manual_checkin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="الميزة غير مفعلة في خطتك الحالية",
        )

    if current_user.role not in (UserRole.admin, UserRole.teacher, UserRole.ta):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="غير مصرح لك بهذه العملية",
        )

    session = db.query(SessionModel).filter(SessionModel.id == str(payload.session_id)).first()
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="الجلسة غير موجودة",
        )

    student = db.query(Student).filter(Student.id == str(payload.student_id)).first()
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="الطالب غير موجود",
        )

    enrolled = db.query(StudentCourse).filter(
        StudentCourse.student_id == str(payload.student_id),
        StudentCourse.course_id == session.course_id,
    ).first()
    if not enrolled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="الطالب غير مسجل في هذا الكورس",
        )

    existing = db.query(Attendance).filter(
        Attendance.student_id == str(payload.student_id),
        Attendance.session_id == str(payload.session_id),
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="الطالب مسجل حضوره بالفعل",
        )

    record = Attendance(
        student_id=str(payload.student_id),
        session_id=str(payload.session_id),
        status=AttendanceStatus.present,
        check_in_method=CheckInMethod.manual_by_doctor,
        created_by=current_user.id,
        verification_reason=payload.note,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return record