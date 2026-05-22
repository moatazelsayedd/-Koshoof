# ─────────────────────────────────────────────────────────────
# routers/students.py
# ─────────────────────────────────────────────────────────────

from uuid import UUID
from typing import List, Optional
import os
import base64
import logging
logger = logging.getLogger(__name__)
from io import BytesIO
from PIL import Image as PILImage
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from pydantic import BaseModel as _BaseModel, EmailStr

from app.utils.phone import normalize_phone
from app.services.phone_validation import (
    ensure_parent_phone_limit,
    ensure_student_phone_is_globally_available,
)

from app.database import get_db
from app.models.student           import Student, StudentYear
from app.models.attendance        import Attendance, AttendanceStatus
from app.models.session           import Session as SessionModel
from app.models.course            import Course
from app.models.course_assignment import StudentCourse
from app.models.quiz              import Quiz, QuizParticipant

from app.dependencies import get_current_user
from app.models.user import User, UserRole
from app.schemas.student import StudentCreate, StudentOut, StudentUpdate
from app.schemas.schemas import (
    StudentProfileResponse,
    AttendanceWithSessionInfo,
    StudentStats,
)
from app.core.image import validate_image
from app.features import is_feature_enabled, check_feature_limit

router = APIRouter(prefix="/students", tags=["Students"])


# ══════════════════════════════════════════════════════════════
#  HELPER: calculate attendance stats
# ══════════════════════════════════════════════════════════════

def _calculate_stats(records: list) -> StudentStats:
    total   = len(records)
    present = sum(1 for r in records if r.status == AttendanceStatus.present)
    absent  = total - present
    percent = round((present / total * 100), 2) if total > 0 else 0.0

    if percent >= 75:
        risk = "good"
    elif percent >= 50:
        risk = "warning"
    else:
        risk = "danger"

    return StudentStats(
        total_sessions=total,
        present_count=present,
        absent_count=absent,
        attendance_percent=percent,
        risk_level=risk,
    )


# ══════════════════════════════════════════════════════════════
#  POST /students  — create one student
# ══════════════════════════════════════════════════════════════

@router.post(
    "",
    response_model=StudentOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add a new student",
)
def create_student(
    payload: StudentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    import traceback as _tb

    if current_user.role not in (UserRole.admin, UserRole.teacher):
        logger.warning("[ADD STUDENT] Forbidden: user %s (%s) tried to create a student",
                       current_user.id, current_user.role)
        raise HTTPException(status_code=403, detail="Only admins can create students here")

    current_count = db.query(Student).filter(Student.is_deleted == False).count()
    if not check_feature_limit("max_students", current_count):
        logger.warning("[ADD STUDENT] Limit reached: current=%d, max_students=%s",
                       current_count,
                       __import__('app.core.features', fromlist=['get_feature_limit']).get_feature_limit("max_students"))
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student limit reached. Upgrade your plan to add more students.",
        )

    existing_code = (
        db.query(Student).filter(Student.student_code == payload.student_code).first()
    )
    if existing_code:
        logger.warning("[ADD STUDENT] Duplicate code: %s", payload.student_code)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Student code '{payload.student_code}' is already registered",
        )

    if payload.email:
        existing_email = db.query(Student).filter(Student.email == payload.email).first()
        if existing_email:
            logger.warning("[ADD STUDENT] Duplicate email: %s", payload.email)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Email '{payload.email}' is already registered",
            )

    try:
        student = Student(
            full_name=payload.full_name,
            student_code=payload.student_code,
            email=payload.email,
            year=payload.year,
            student_phone=payload.student_phone,
            parent_phone=payload.parent_phone,
        )
        db.add(student)
        db.commit()
        db.refresh(student)
        logger.info("[ADD STUDENT] Created student: %s (code=%s)", student.id, student.student_code)
        return student
    except Exception:
        db.rollback()
        logger.error("[ADD STUDENT] Unexpected error creating student (full_name=%s, code=%s):\n%s",
                     payload.full_name, payload.student_code, _tb.format_exc())
        raise


# ══════════════════════════════════════════════════════════════
#  GET /students  — list all students
#  FIXED: now accepts an optional ?search= query parameter
#  so the frontend can search by name or student code on the
#  server side instead of loading all students first.
# ══════════════════════════════════════════════════════════════

@router.get(
    "",
    response_model=List[StudentOut],
    summary="Get all students (supports ?search= filter)",
)
def list_students(
    search: Optional[str] = Query(None, description="Search by name or student code"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Student)

    if search:
        term = f"%{search}%"
        query = query.filter(
            Student.full_name.like(term) |
            Student.student_code.like(term)
        )

    # ── Role-based Filtering ───────────────────────────────────
    if current_user.role == UserRole.student:
        # Students see only their peers in the same courses
        from app.models.course_assignment import CourseAssignment
        assignments = db.query(CourseAssignment).filter(
            CourseAssignment.user_id == current_user.id
        ).all()
        assigned_course_ids = [a.course_id for a in assignments]
        query = query.join(StudentCourse).filter(
            StudentCourse.course_id.in_(assigned_course_ids)
        ).distinct()
    
    # Teachers and TAs see all students by default
    # (No extra join or distinct needed for staff unless filtering by course)

    # Only non-deleted students
    query = query.filter(Student.is_deleted == False)

    results = query.order_by(Student.full_name).all()
    return results


# ══════════════════════════════════════════════════════════════
#  GET /students/export  — download all students as Excel
# ══════════════════════════════════════════════════════════════

@router.get(
    "/export",
    summary="Export all students with attendance stats to Excel",
)
def export_students(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    students = db.query(Student).order_by(Student.full_name).all()

    all_attendances = db.query(Attendance).all()
    from collections import defaultdict
    student_records = defaultdict(list)
    for r in all_attendances:
        student_records[r.student_id].append(r)

    rows = []
    for student in students:
        records = student_records[student.id]
        stats = _calculate_stats(records)

        rows.append({
            "Full Name":      student.full_name,
            "Student Code":   student.student_code,
            "Email":          student.email or "",
            "Student Phone":  student.student_phone or "",
            "Parent Phone":   student.parent_phone or "",
            "Year":           student.year.value if hasattr(student.year, "value") and student.year else str(student.year) if student.year else "",
            "Activated":      "Yes" if student.is_account_activated else "No",
            "Total Sessions": stats.total_sessions,
            "Present":        stats.present_count,
            "Absent":         stats.absent_count,
            "Attendance %":   stats.attendance_percent,
            "Risk Level":     stats.risk_level,
        })

    df     = pd.DataFrame(rows)
    output = BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        df.to_excel(writer, index=False, sheet_name="Students")
        worksheet = writer.sheets["Students"]
        for col in worksheet.columns:
            max_len = max(len(str(cell.value or "")) for cell in col) + 4
            worksheet.column_dimensions[col[0].column_letter].width = max_len

    output.seek(0)
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=students_report.xlsx"},
    )


# ══════════════════════════════════════════════════════════════
#  POST /students/import  — bulk import from Excel
# ══════════════════════════════════════════════════════════════

# ── Column name aliases (lowercase) ──────────────────────────
_COLUMN_MAP = {
    # full_name aliases
    "full_name": "full_name", "full name": "full_name",
    "name": "full_name", "student name": "full_name",
    # student_code aliases
    "student_code": "student_code", "student code": "student_code",
    "code": "student_code", "student id": "student_code", "id": "student_code",
    # email aliases
    "email": "email", "e-mail": "email", "student email": "email",
    # year aliases
    "year": "year", "level": "year", "student year": "year",
    # phone aliases
    "student_phone": "student_phone", "student phone": "student_phone",
    "phone": "student_phone", "mobile": "student_phone",
    "parent_phone": "parent_phone", "parent phone": "parent_phone",
    "guardian phone": "parent_phone", "guardian_phone": "parent_phone",
}


def _normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Map common column name variants to canonical names."""
    new_cols = []
    for col in df.columns:
        key = str(col).strip().lower()
        new_cols.append(_COLUMN_MAP.get(key, key))
    df.columns = new_cols
    return df


@router.post(
    "/import",
    status_code=status.HTTP_200_OK,
    summary="Bulk import students from an Excel file",
)
def import_students(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not file.filename.endswith(".xlsx"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .xlsx files are accepted",
        )

    try:
        contents = file.file.read()
        df = pd.read_excel(BytesIO(contents))
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not read the Excel file. Make sure it is a valid .xlsx file.",
        )

    # ── Normalize column names ────────────────────────────────
    df = _normalize_columns(df)

    required_columns = {"full_name", "student_code", "year"}
    present_columns = set(df.columns.tolist())
    missing = required_columns - present_columns
    if missing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Missing required columns: {', '.join(sorted(missing))}. "
                   f"Required: full_name, student_code, year. Optional: email, student_phone, parent_phone. "
                   f"Accepted column name variants: Full Name, Student Code, Code, Year, Level, Email, Phone, etc.",
        )

    inserted    = []
    skipped     = []  # kept for backward-compat
    failed_rows = []  # structured per-row failure log
    warnings    = []
    valid_years = {y.value for y in StudentYear}

    for index, row in df.iterrows():
        row_num      = index + 2  # Excel row (1-indexed header + 1)
        full_name    = str(row.get("full_name",    "")).strip()
        student_code = str(row.get("student_code", "")).strip()
        email        = str(row.get("email", "")).strip() if "email" in df.columns and pd.notna(row.get("email")) else None
        year_raw     = str(row.get("year",  "")).strip() if pd.notna(row.get("year")) else None

        # ── Read optional phone columns ───────────────────────
        raw_student_phone = (
            str(row.get("student_phone", "")).strip()
            if "student_phone" in df.columns and pd.notna(row.get("student_phone"))
            else ""
        )
        raw_parent_phone = (
            str(row.get("parent_phone", "")).strip()
            if "parent_phone" in df.columns and pd.notna(row.get("parent_phone"))
            else ""
        )

        # Remove trailing ".0" from numeric values read as float
        if student_code.endswith(".0"):
            student_code = student_code[:-2]
        if year_raw and year_raw.endswith(".0"):
            year_raw = year_raw[:-2]
        if raw_student_phone.endswith(".0"):
            raw_student_phone = raw_student_phone[:-2]
        if raw_parent_phone.endswith(".0"):
            raw_parent_phone = raw_parent_phone[:-2]

        # ── Required field checks ────────────────────────────
        if not full_name or not student_code:
            reason = "الاسم بالكامل أو كود الطالب مفقود"
            skipped.append({"row": row_num, "reason": reason})
            failed_rows.append({"row": row_num, "student_code": student_code or None, "reason": reason})
            continue

        if not year_raw:
            reason = "السنة الدراسية مفقودة (حقل مطلوب)"
            skipped.append({"row": row_num, "student_code": student_code, "reason": reason})
            failed_rows.append({"row": row_num, "student_code": student_code, "reason": reason})
            continue

        # ── Year validation — accept only valid enum values ───────────
        year_value = None
        year_cand = year_raw.lower() if year_raw else ""

        if year_cand in valid_years:
            year_value = year_cand
        else:
            reason = f"سنة دراسية غير صالحة '{year_raw}'. يجب أن تكون إحدى: {', '.join(valid_years)}"
            skipped.append({"row": row_num, "student_code": student_code, "reason": reason})
            failed_rows.append({"row": row_num, "student_code": student_code, "reason": reason})
            continue

        # ── Phone normalization ───────────────────────────────
        student_phone: Optional[str] = None
        parent_phone:  Optional[str] = None

        if raw_student_phone:
            try:
                student_phone = normalize_phone(raw_student_phone)
            except ValueError as exc:
                reason = f"رقم هاتف الطالب غير صالح: {exc}"
                skipped.append({"row": row_num, "student_code": student_code, "reason": reason})
                failed_rows.append({"row": row_num, "student_code": student_code, "reason": reason})
                continue

        if raw_parent_phone:
            try:
                parent_phone = normalize_phone(raw_parent_phone)
            except ValueError as exc:
                reason = f"رقم هاتف ولي الأمر غير صالح: {exc}"
                skipped.append({"row": row_num, "student_code": student_code, "reason": reason})
                failed_rows.append({"row": row_num, "student_code": student_code, "reason": reason})
                continue

        # ── Unique field collision checks ─────────────────────
        if db.query(Student).filter(Student.student_code == student_code).first():
            reason = f"كود الطالب '{student_code}' مسجل بالفعل"
            skipped.append({"row": row_num, "student_code": student_code, "reason": reason})
            failed_rows.append({"row": row_num, "student_code": student_code, "reason": reason})
            continue

        if email and db.query(Student).filter(Student.email == email).first():
            reason = f"البريد الإلكتروني '{email}' مسجل بالفعل"
            skipped.append({"row": row_num, "student_code": student_code, "reason": reason})
            failed_rows.append({"row": row_num, "student_code": student_code, "reason": reason})
            continue

        # ── student_phone global uniqueness ─────────────────────────
        if student_phone:
            try:
                ensure_student_phone_is_globally_available(db, student_phone)
            except ValueError as exc:
                reason = str(exc)
                skipped.append({"row": row_num, "student_code": student_code, "reason": reason})
                failed_rows.append({"row": row_num, "student_code": student_code, "reason": reason})
                continue

        # ── parent_phone: max 4 students per parent_phone ────────────
        if parent_phone:
            try:
                ensure_parent_phone_limit(db, parent_phone, max_students=4)
            except ValueError as exc:
                reason = str(exc)
                skipped.append({"row": row_num, "student_code": student_code, "reason": reason})
                failed_rows.append({"row": row_num, "student_code": student_code, "reason": reason})
                continue

        # ── Same-name warning (insert anyway) ─────────────────
        name_exists = db.query(Student).filter(Student.full_name == full_name).first()
        if name_exists:
            warnings.append({
                "row": row_num, "student_code": student_code,
                "message": f"الاسم '{full_name}' مسجل بالفعل (كود طالب مختلف — تم إدراجه على أي حال)",
            })

        current_student_count = (
            db.query(Student).filter(Student.is_deleted == False).count() + len(inserted)
        )
        if not check_feature_limit("max_students", current_student_count):
            reason = "Student limit reached. Upgrade your plan to add more students."
            skipped.append({"row": row_num, "student_code": student_code, "reason": reason})
            failed_rows.append({"row": row_num, "student_code": student_code, "reason": reason})
            continue

        student = Student(
            full_name=full_name,
            student_code=student_code,
            email=email if email else None,
            year=year_value,
            student_phone=student_phone,
            parent_phone=parent_phone,
        )
        db.add(student)
        inserted.append(student_code)

    db.commit()

    return {
        "success_count":  len(inserted),
        "message":        f"Import complete. {len(inserted)} inserted, {len(skipped)} skipped, {len(warnings)} warnings.",
        "inserted_count": len(inserted),
        "skipped_count":  len(skipped),
        "warning_count":  len(warnings),
        "inserted":       inserted,
        "skipped":        skipped,
        "failed_rows":    failed_rows,
        "warnings":       warnings,
    }


# ══════════════════════════════════════════════════════════════
#  GET /students/me  — get currently logged-in student profile
# ══════════════════════════════════════════════════════════════

@router.get(
    "/me",
    response_model=StudentProfileResponse,
    summary="Get the student profile for the currently logged-in user",
)
def get_my_student_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns the full student profile (including attendance stats)
    for the student whose email matches current_user.email.
    """
    if current_user.role != UserRole.student:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only users with 'student' role can access /students/me"
        )

    from sqlalchemy import func
    user_email = (current_user.email or "").lower()
    student = db.query(Student).filter(func.lower(Student.email) == user_email).first()
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="No student record found matching your user email"
        )

    # Re-use the existing profile logic by calling the main profile function
    return get_student_profile(student.id, db, current_user)




@router.get(
    "/{student_id}/profile",
    response_model=StudentProfileResponse,
    summary="Get full student profile with attendance analytics",
)
def get_student_profile(
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    student = db.query(Student).filter(Student.id == str(student_id)).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

    # ── Permission Check ─────────────────────────────────────
    # Allow: 
    # 1. Admins
    # 2. The student themselves (linked by email)
    # 3. Teachers/TAs if the student is in their assigned courses
    
    email_to_match = current_user.email.lower() if current_user.email else ""
    is_self = student.email and email_to_match == student.email.lower()
    if current_user.role not in (UserRole.admin, UserRole.teacher, UserRole.ta) and not is_self:
        assigned_course_ids = [a.course_id for a in current_user.course_assignments]
        # Check if student is enrolled in ANY of the teacher's courses
        enrolled = db.query(StudentCourse).filter(
            StudentCourse.student_id == student_id,
            StudentCourse.course_id.in_(assigned_course_ids)
        ).first()

        if not enrolled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to view this student profile"
            )

    enrollments = (
        db.query(StudentCourse)
        .filter(StudentCourse.student_id == student_id)
        .join(Course, StudentCourse.course_id == Course.id)
        .all()
    )
    course_names = [e.course.name for e in enrollments]

    records = (
        db.query(Attendance)
        .filter(Attendance.student_id == student_id)
        .options(joinedload(Attendance.session).joinedload(SessionModel.course))
        .order_by(Attendance.recorded_at.desc())
        .all()
    )

    attendance_history = [
        AttendanceWithSessionInfo(
            session_id=r.session_id,
            session_name=r.session.session_name,
            course_name=r.session.course.name,
            status=r.status,
            check_in_method=r.check_in_method if r.check_in_method else "qr",
            recorded_at=r.recorded_at,
            verification_reason=r.verification_reason,
        )
        for r in records
    ]

    stats = _calculate_stats(records)

    # ── Quiz History ──────────────────────────────────────────
    quiz_records = (
        db.query(QuizParticipant, Quiz)
        .join(Quiz, QuizParticipant.quiz_id == Quiz.id)
        .filter(QuizParticipant.student_id == student_id)
        .order_by(Quiz.date.desc())
        .all()
    )
    
    quiz_history = []
    for p, quiz in quiz_records:
        course = db.query(Course).filter(Course.id == quiz.course_id).first()
        quiz_history.append({
            "student_id": student.id,
            "student_name": student.full_name,
            "student_code": student.student_code,
            "quiz_name": quiz.name,
            "status": p.status,
            "grade": float(p.grade) if p.grade is not None else None,
            "max_grade": quiz.max_grade,
            "quiz_date": quiz.date.isoformat() if quiz.date else None,
            "course_name": course.name if course else None
        })

    return StudentProfileResponse(
        id=student.id,
        full_name=student.full_name,
        student_code=student.student_code,
        email=student.email,
        notification_email=student.notification_email,
        year=student.year,
        bio=student.bio,
        photo_url=student.photo_url,
        student_phone=student.student_phone,
        parent_phone=student.parent_phone,
        is_account_activated=student.is_account_activated,
        student_telegram_chat_id=student.student_telegram_chat_id,
        parent_telegram_chat_id=student.parent_telegram_chat_id,
        telegram_student_id=student.telegram_student_id,
        telegram_parent_id=student.telegram_parent_id,
        courses=course_names,
        attendance_history=attendance_history,
        quiz_history=quiz_history,
        stats=stats,
    )


# ══════════════════════════════════════════════════════════════
#  PUT /students/me  — edit logged-in student profile
# ══════════════════════════════════════════════════════════════

@router.put(
    "/me",
    response_model=StudentOut,
    summary="Update the currently logged-in student's info",
)
def update_my_student_profile(
    payload: StudentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != UserRole.student:
        raise HTTPException(status_code=403, detail="Only students can use /me")
    from sqlalchemy import func
    student = db.query(Student).filter(func.lower(Student.email) == current_user.email.lower()).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student record not found")
    
    return update_student(student.id, payload, db, current_user)


# ══════════════════════════════════════════════════════════════
#  PUT /students/{id}  — edit student profile data
# ══════════════════════════════════════════════════════════════

@router.put(
    "/{student_id}",
    response_model=StudentOut,
    summary="Update a student's basic information and profile",
)
def update_student(
    student_id: UUID,
    payload: StudentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    student = db.query(Student).filter(Student.id == str(student_id)).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

    # ── Permission Check ─────────────────────────────────────
    # Admins and Teachers can edit any student in their courses
    # Students can ONLY edit their own bio and photo_url (handled via schema/logic)
    is_self = current_user.role == UserRole.student and student.email and current_user.email.lower() == student.email.lower()
    
    if current_user.role not in [UserRole.admin, UserRole.teacher, UserRole.ta] and not is_self:
        raise HTTPException(status_code=403, detail="Not permitted to update this student")

    # Update allowed fields if they are provided (not None)
    # Exclude unset fields from the payload update dict
    update_data = payload.model_dump(exclude_unset=True)
    
    # Check for unique constraint conflicts if necessary
    if "student_code" in update_data and update_data["student_code"] != student.student_code:
        if db.query(Student).filter(Student.student_code == update_data["student_code"]).first():
            raise HTTPException(status_code=400, detail="Student code already in use")
    
    if "email" in update_data and update_data["email"] != student.email:
        if db.query(Student).filter(Student.email == update_data["email"]).first():
            raise HTTPException(status_code=400, detail="Email already in use")

    if "student_phone" in update_data:
        raw_phone = update_data["student_phone"]
        if raw_phone:
            try:
                normalized_student_phone = normalize_phone(raw_phone)
                ensure_student_phone_is_globally_available(
                    db,
                    normalized_student_phone,
                    exclude_student_id=student.id,
                )
                update_data["student_phone"] = normalized_student_phone
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={"error": "invalid_student_phone", "message": str(exc)},
                )
        else:
            update_data["student_phone"] = None

    if "parent_phone" in update_data:
        raw_parent_phone = update_data["parent_phone"]
        if raw_parent_phone:
            try:
                normalized_parent_phone = normalize_phone(raw_parent_phone)
                ensure_parent_phone_limit(
                    db,
                    normalized_parent_phone,
                    exclude_student_id=student.id,
                    max_students=4,
                )
                update_data["parent_phone"] = normalized_parent_phone
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={"error": "invalid_parent_phone", "message": str(exc)},
                )
        else:
            update_data["parent_phone"] = None

    for key, value in update_data.items():
        setattr(student, key, value)

    # ── Sync with User record ────────────────────────────────
    user = db.query(User).filter(User.email == student.email).first()
    if user:
        if "full_name" in update_data: user.full_name = update_data["full_name"]
        if "bio" in update_data:       user.bio       = update_data["bio"]
        if "photo_url" in update_data: user.photo_url = update_data["photo_url"]
        if "email" in update_data:     user.email     = update_data["email"]

    db.commit()
    db.refresh(student)
    return student


@router.patch(
    "/{student_id}",
    response_model=StudentOut,
    summary="Partially update a student's information (alias for PUT)",
)
def patch_student(
    student_id: UUID,
    payload: StudentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return update_student(student_id, payload, db, current_user)


# ══════════════════════════════════════════════════════════════
#  POST /students/me/upload-photo — upload logged-in student picture
# ══════════════════════════════════════════════════════════════

@router.post(
    "/me/upload-photo",
    summary="Upload the currently logged-in student's profile photo",
)
def upload_my_student_photo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != UserRole.student:
        raise HTTPException(status_code=403, detail="Only students can use /me")
    from sqlalchemy import func
    student = db.query(Student).filter(func.lower(Student.email) == current_user.email.lower()).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student record not found")
    
    return upload_student_photo(student.id, file, db, current_user)


# ══════════════════════════════════════════════════════════════
#  POST /students/{id}/upload-photo  — upload student picture
# ══════════════════════════════════════════════════════════════

@router.post(
    "/{student_id}/upload-photo",
    summary="Upload a student's profile photo",
)
def upload_student_photo(
    student_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    student = db.query(Student).filter(Student.id == str(student_id)).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    # ── Permission Check ─────────────────────────────────────
    # Admins and teachers can upload for anyone
    # Students can upload for themselves
    is_self = current_user.role == UserRole.student and student.email and current_user.email.lower() == student.email.lower()

    if current_user.role not in [UserRole.admin, UserRole.teacher, UserRole.ta] and not is_self:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not permitted to upload student photos",
        )

    # ── Security Hardening: Validate image content & size ─────
    validate_image(file)

    try:
        # Read file bytes
        file.file.seek(0)
        image_bytes = file.file.read()

        # Open with Pillow, resize to max 400x400
        img = PILImage.open(BytesIO(image_bytes))
        img = img.convert("RGB")
        img.thumbnail((400, 400), PILImage.LANCZOS)

        # Convert to JPEG base64
        buffer = BytesIO()
        img.save(buffer, format="JPEG", quality=85)
        b64_str = base64.b64encode(buffer.getvalue()).decode("utf-8")
        photo_url = f"data:image/jpeg;base64,{b64_str}"

        # Save to DB
        student.photo_url = photo_url

        # ── Sync with User record ────────────────────────────────
        user = db.query(User).filter(User.email == student.email).first()
        if user:
            user.photo_url = photo_url

        db.commit()
        return {
            "message": "Photo uploaded successfully",
            "photo_url": photo_url,
        }
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"UPLOAD_FAILED: {str(e)}"
        )


# ══════════════════════════════════════════════════════════════
#  GET /students/me  — get currently logged-in student profile
# ══════════════════════════════════════════════════════════════



# ══════════════════════════════════════════════════════════════
#  DELETE /students  — delete ALL students (admin only)
# ══════════════════════════════════════════════════════════════

class _BulkDeleteRequest(_BaseModel):
    ids: List[str]


@router.delete(
    "/all",
    status_code=status.HTTP_200_OK,
    summary="Delete ALL students (alias)",
    include_in_schema=True,
)
def delete_all_students_route(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return delete_all_students(db, current_user)


@router.delete(
    "",
    status_code=status.HTTP_200_OK,
    summary="Delete ALL students (admin only) - prevented if data exists",
)
def delete_all_students(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Deletes every student record. Prevented if any student has linked data."""
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admin users can delete all students",
        )

    # ── Check for linked data before deleting ─────────────────────────────────
    from app.models.appeal import Appeal
    from app.models.fee import Fee
    from app.models.grade import Grade
    
    attendance_count = db.query(Attendance).count()
    enrollment_count = db.query(StudentCourse).count()
    appeal_count     = db.query(Appeal).count()
    fee_count        = db.query(Fee).count()
    grade_count      = db.query(Grade).count()
    quiz_count       = db.query(QuizParticipant).count()
    reasons = []
    if attendance_count > 0: reasons.append(f"سجلات حضور ({attendance_count})")
    if enrollment_count > 0: reasons.append(f"تسجيل في مواد ({enrollment_count})")
    if appeal_count > 0:     reasons.append(f"تظلمات ({appeal_count})")
    if fee_count > 0:        reasons.append(f"فواتير مصاريف ({fee_count})")
    if grade_count > 0:      reasons.append(f"درجات مسجلة ({grade_count})")
    if quiz_count > 0:       reasons.append(f"اختبارات ({quiz_count})")

    if reasons:
        detail_msg = "لا يمكن حذف الطلاب لوجود بيانات مرتبطة بالنظام: " + ", ".join(reasons)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=detail_msg
        )

    # Delete all student records
    deleted = db.query(Student).delete(synchronize_session=False)
    db.commit()

    return {"deleted": deleted}


# ══════════════════════════════════════════════════════════════
#  DELETE /students/bulk  — delete selected students (admin only)
# ══════════════════════════════════════════════════════════════

@router.delete(
    "/bulk",
    status_code=status.HTTP_200_OK,
    summary="Delete a list of students by ID (admin only) - prevented if data exists",
)
def bulk_delete_students(
    payload: _BulkDeleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Deletes the given student IDs. Prevented if any have linked data."""
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admin users can bulk-delete students",
        )

    try:
        uuids = [UUID(i) for i in payload.ids]
    except ValueError:
        raise HTTPException(status_code=400, detail="One or more IDs are invalid UUIDs")

    students = db.query(Student).filter(Student.id.in_(uuids)).all()
    if not students:
        return {"deleted": 0}

    found_ids = [s.id for s in students]

    # ── Check for linked data before deleting ─────────────────────────────────
    from app.models.appeal import Appeal
    from app.models.fee import Fee
    from app.models.grade import Grade
    
    attendance_count = db.query(Attendance).filter(Attendance.student_id.in_(found_ids)).count()
    enrollment_count = db.query(StudentCourse).filter(StudentCourse.student_id.in_(found_ids)).count()
    appeal_count     = db.query(Appeal).filter(Appeal.student_id.in_(found_ids)).count()
    fee_count        = db.query(Fee).filter(Fee.student_id.in_(found_ids)).count()
    grade_count      = db.query(Grade).filter(Grade.student_id.in_(found_ids)).count()
    quiz_count       = db.query(QuizParticipant).filter(QuizParticipant.student_id.in_(found_ids)).count()

    reasons = []
    if attendance_count > 0: reasons.append(f"سجلات حضور ({attendance_count})")
    if enrollment_count > 0: reasons.append(f"تسجيل في مواد ({enrollment_count})")
    if appeal_count > 0:     reasons.append(f"تظلمات ({appeal_count})")
    if fee_count > 0:        reasons.append(f"فواتير مصاريف ({fee_count})")
    if grade_count > 0:      reasons.append(f"درجات مسجلة ({grade_count})")
    if quiz_count > 0:       reasons.append(f"اختبارات ({quiz_count})")

    if reasons:
        detail_msg = "لا يمكن حذف الطلاب المحددين لوجود بيانات مرتبطة بهم: " + ", ".join(reasons)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=detail_msg
        )

    # Delete linked user accounts
    emails = [s.email for s in students if s.email]
    if emails:
        db.query(User).filter(
            User.email.in_(emails), User.role == UserRole.student
        ).delete(synchronize_session=False)

    # Delete the student records
    deleted = db.query(Student).filter(Student.id.in_(found_ids)).delete(synchronize_session=False)
    db.commit()

    return {"deleted": deleted}


# ══════════════════════════════════════════════════════════════
#  DELETE /students/{id}  — delete a student, preserve attendance
# ══════════════════════════════════════════════════════════════

@router.delete(
    "/{student_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a student (admin only) - prevented if data exists",
)
def delete_student(
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Delete a student from the system.
    Will be rejected if the student has attendance records, enrollments, appeals, fees, or grades.
    """
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admin users can delete students",
        )

    student = db.query(Student).filter(Student.id == str(student_id)).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    # ── Check for linked data before deleting ─────────────────────────────────
    from app.models.appeal import Appeal
    from app.models.fee import Fee
    from app.models.grade import Grade

    attendance_count = db.query(Attendance).filter(Attendance.student_id == student_id).count()
    enrollment_count = db.query(StudentCourse).filter(StudentCourse.student_id == student_id).count()
    appeal_count     = db.query(Appeal).filter(Appeal.student_id == student_id).count()
    fee_count        = db.query(Fee).filter(Fee.student_id == student_id).count()
    grade_count      = db.query(Grade).filter(Grade.student_id == student_id).count()
    quiz_count       = db.query(QuizParticipant).filter(QuizParticipant.student_id == student_id).count()
    
    reasons = []
    if attendance_count > 0: reasons.append(f"سجلات حضور ({attendance_count})")
    if enrollment_count > 0: reasons.append(f"تسجيل في مواد ({enrollment_count})")
    if appeal_count > 0:     reasons.append(f"تظلمات ({appeal_count})")
    if fee_count > 0:        reasons.append(f"فواتير مصاريف ({fee_count})")
    if grade_count > 0:      reasons.append(f"درجات مسجلة ({grade_count})")
    if quiz_count > 0:       reasons.append(f"اختبارات ({quiz_count})")
        
    if reasons:
        detail_msg = "لا يمكن حذف الطالب لوجود بيانات مرتبطة به: " + ", ".join(reasons)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=detail_msg
        )

    # ── Delete linked User Account if it is a student account ────────────────
    if student.email:
        user = db.query(User).filter(User.email == student.email).first()
        if user and user.role == UserRole.student:
            db.delete(user)

    # ── Delete the Student record ─────────────────────────────────────────────
    db.delete(student)
    db.commit()

    return None


@router.delete("/{student_id}/photo", status_code=status.HTTP_200_OK)
def delete_student_photo(
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Clears the student's profile photo reference.
    Admin/Teachers can delete any student photo.
    """
    student = db.query(Student).filter(Student.id == str(student_id)).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
        
    if current_user.role not in [UserRole.admin, UserRole.teacher, UserRole.ta]:
        raise HTTPException(status_code=403, detail="Unauthorized to delete this student's photo")
        
    if student.photo_url:
        # Since we use base64 in DB, we just clear the record.
        # No physical disk deletion needed.
        student.photo_url = None

        # Sync with User record if applicable
        user = db.query(User).filter(User.email == student.email).first()
        if user:
            user.photo_url = None

        db.commit()

    return {"message": "Photo deleted"}


# ══════════════════════════════════════════════════════════════
#  GET /students/{id}/notification-email  — get notification email
# ══════════════════════════════════════════════════════════════

@router.get(
    "/{student_id}/notification-email",
    summary="Get a student's notification email",
)
def get_notification_email(
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    student = db.query(Student).filter(Student.id == str(student_id)).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    # Permission: student can view own; admin can view any
    is_self = current_user.role == UserRole.student and student.email and current_user.email.lower() == student.email.lower()
    if current_user.role not in (UserRole.admin, UserRole.teacher) and not is_self:
        raise HTTPException(status_code=403, detail="Not permitted")

    return {
        "student_id": str(student.id),
        "notification_email": student.notification_email,
        "university_email": student.email,
    }


# ══════════════════════════════════════════════════════════════
#  PUT /students/{id}/notification-email  — update notification email
# ══════════════════════════════════════════════════════════════

class _NotificationEmailUpdate(_BaseModel):
    notification_email: Optional[EmailStr] = None


@router.put(
    "/{student_id}/notification-email",
    summary="Update a student's notification email",
)
def update_notification_email(
    student_id: UUID,
    payload: _NotificationEmailUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    student = db.query(Student).filter(Student.id == str(student_id)).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    # Permission: student can update own; admin can update any
    is_self = current_user.role == UserRole.student and student.email and current_user.email.lower() == student.email.lower()
    if current_user.role not in (UserRole.admin, UserRole.teacher) and not is_self:
        raise HTTPException(status_code=403, detail="Not permitted")

    student.notification_email = payload.notification_email
    db.commit()

    return {
        "message": "Notification email updated",
        "notification_email": student.notification_email,
    }


@router.get(
    "/{student_id}",
    response_model=StudentProfileResponse,
    summary="Get full student profile",
)
def get_student_profile_alias(
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_student_profile(student_id, db, current_user)