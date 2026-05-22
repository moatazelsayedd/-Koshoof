from __future__ import annotations

from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.student import Student
from app.models.user import User, UserRole


def ensure_student_phone_is_globally_available(
    db: Session,
    normalized_phone: str,
    exclude_student_id: Optional[object] = None,
) -> None:
    """Validate that a student phone can be assigned safely."""
    student_query = db.query(Student).filter(Student.student_phone == normalized_phone)
    if exclude_student_id is not None:
        student_query = student_query.filter(Student.id != exclude_student_id)
    if student_query.first():
        raise ValueError(f"رقم هاتف الطالب '{normalized_phone}' مسجل بالفعل.")

    # This project has role-based users in one users table (no separate teachers/admins table).
    staff_conflict = (
        db.query(User)
        .filter(
            func.lower(User.email) == normalized_phone.lower(),
            User.role.in_([UserRole.teacher, UserRole.ta]),
        )
        .first()
    )
    if staff_conflict:
        raise ValueError(
            f"رقم هاتف الطالب '{normalized_phone}' يتعارض مع حساب موظف/مسؤول موجود."
        )


def ensure_parent_phone_limit(
    db: Session,
    normalized_phone: str,
    *,
    exclude_student_id: Optional[object] = None,
    max_students: int = 4,
) -> None:
    """Allow at most `max_students` active students per parent phone."""
    query = db.query(Student).filter(
        Student.parent_phone == normalized_phone,
        Student.is_deleted.is_(False),
    )
    if exclude_student_id is not None:
        query = query.filter(Student.id != exclude_student_id)
    count = query.count()
    if count >= max_students:
        raise ValueError(
            f"رقم هاتف ولي الأمر '{normalized_phone}' مرتبط بالفعل بـ {max_students} طلاب كحد أقصى."
        )
