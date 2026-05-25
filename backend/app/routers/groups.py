import logging
import traceback
from uuid import UUID
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session as DBSession, joinedload

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User, UserRole
from app.models.student import Student
from app.models.group import Group, StudentGroupEnrollment
from app.models.course import Course

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/groups", tags=["Groups"])


def _require_staff(current_user: User):
    if current_user.role not in [UserRole.admin, UserRole.teacher, UserRole.ta]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="غير مصرح لك بهذه العملية",
        )


def _require_admin_or_teacher(current_user: User):
    if current_user.role not in [UserRole.admin, UserRole.teacher]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="غير مصرح لك بهذه العملية",
        )


# ── Schemas ─────────────────────────────────────────────────────

class GroupCreate(BaseModel):
    name: str
    subject_id: UUID
    schedule: Optional[str] = None
    max_students: int = 0


class GroupOut(BaseModel):
    id: str
    name: str
    subject_id: str
    schedule: Optional[str] = None
    max_students: int
    student_count: int = 0
    subject_name: Optional[str] = None

    model_config = {"from_attributes": True}


class EnrollRequest(BaseModel):
    student_id: UUID


# ══════════════════════════════════════════════════════════════
#  GET /groups
# ══════════════════════════════════════════════════════════════

@router.get("", response_model=List[GroupOut])
def list_groups(
    subject_id: Optional[UUID] = None,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_staff(current_user)
    try:
        q = db.query(Group).options(joinedload(Group.course)).order_by(Group.name)
        if subject_id:
            q = q.filter(Group.subject_id == str(subject_id))

        groups = q.all()
        result = []
        for g in groups:
            count = db.query(StudentGroupEnrollment).filter(
                StudentGroupEnrollment.group_id == g.id
            ).count()
            result.append(GroupOut(
                id=str(g.id),
                name=g.name,
                subject_id=str(g.subject_id),
                schedule=g.schedule,
                max_students=g.max_students,
                student_count=count,
                subject_name=g.course.name if g.course else None,
            ))
        return result
    except Exception as e:
        logger.error(f"[GROUPS] Error listing groups: {e}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  POST /groups
# ══════════════════════════════════════════════════════════════

@router.post("", response_model=GroupOut, status_code=201)
def create_group(
    payload: GroupCreate,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_teacher(current_user)
    try:
        course = db.query(Course).filter(Course.id == str(payload.subject_id)).first()
        if not course:
            raise HTTPException(status_code=404, detail="المادة غير موجودة")

        group = Group(
            name=payload.name,
            subject_id=str(payload.subject_id),
            schedule=payload.schedule,
            max_students=payload.max_students,
        )
        db.add(group)
        db.commit()
        db.refresh(group)

        logger.info(f"[GROUPS] Created group '{group.name}' for subject {payload.subject_id}")
        return GroupOut(
            id=str(group.id),
            name=group.name,
            subject_id=str(group.subject_id),
            schedule=group.schedule,
            max_students=group.max_students,
            student_count=0,
            subject_name=course.name,
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[GROUPS] Error creating group: {e}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  GET /groups/{group_id}/students
# ══════════════════════════════════════════════════════════════

@router.get("/{group_id}/students")
def list_group_students(
    group_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_staff(current_user)
    try:
        group = db.query(Group).filter(Group.id == str(group_id)).first()
        if not group:
            raise HTTPException(status_code=404, detail="المجموعة غير موجودة")

        enrollments = (
            db.query(StudentGroupEnrollment)
            .filter(StudentGroupEnrollment.group_id == str(group_id))
            .options(joinedload(StudentGroupEnrollment.student))
            .all()
        )

        return [
            {
                "id": e.student.id,
                "full_name": e.student.full_name,
                "student_code": e.student.student_code,
                "email": e.student.email,
                "enrolled_at": e.enrolled_at.isoformat() if e.enrolled_at else None,
            }
            for e in enrollments
        ]
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[GROUPS] Error listing students: {e}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  POST /groups/{group_id}/enroll
# ══════════════════════════════════════════════════════════════

@router.post("/{group_id}/enroll", status_code=201)
def enroll_student(
    group_id: UUID,
    payload: EnrollRequest,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_teacher(current_user)
    try:
        group = db.query(Group).filter(Group.id == str(group_id)).first()
        if not group:
            raise HTTPException(status_code=404, detail="المجموعة غير موجودة")

        student = db.query(Student).filter(Student.id == str(payload.student_id)).first()
        if not student:
            raise HTTPException(status_code=404, detail="الطالب غير موجود")

        # Check if student already enrolled in another group for the same subject
        existing = db.query(StudentGroupEnrollment).filter(
            StudentGroupEnrollment.student_id == str(payload.student_id),
            StudentGroupEnrollment.subject_id == group.subject_id,
        ).first()
        if existing:
            raise HTTPException(
                status_code=400,
                detail="الطالب مسجل بالفعل في مجموعة لهذه المادة",
            )

        # Check max_students limit
        if group.max_students > 0:
            current_count = db.query(StudentGroupEnrollment).filter(
                StudentGroupEnrollment.group_id == str(group_id)
            ).count()
            if current_count >= group.max_students:
                raise HTTPException(
                    status_code=400,
                    detail="المجموعة ممتلئة، تم الوصول للحد الأقصى",
                )

        enrollment = StudentGroupEnrollment(
            student_id=str(payload.student_id),
            group_id=str(group_id),
            subject_id=group.subject_id,
        )
        db.add(enrollment)
        db.commit()

        logger.info(f"[GROUPS] Enrolled student {student.student_code} in group '{group.name}'")
        return {"detail": "تم تسجيل الطالب في المجموعة بنجاح"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[GROUPS] Error enrolling student: {e}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# ══════════════════════════════════════════════════════════════
#  DELETE /groups/{group_id}/students/{student_id}
# ══════════════════════════════════════════════════════════════

@router.delete("/{group_id}/students/{student_id}", status_code=204)
def remove_student_from_group(
    group_id: UUID,
    student_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin_or_teacher(current_user)
    try:
        enrollment = db.query(StudentGroupEnrollment).filter(
            StudentGroupEnrollment.group_id == str(group_id),
            StudentGroupEnrollment.student_id == str(student_id),
        ).first()
        if not enrollment:
            raise HTTPException(status_code=404, detail="الطالب غير مسجل في هذه المجموعة")

        db.delete(enrollment)
        db.commit()
        logger.info(f"[GROUPS] Removed student {student_id} from group {group_id}")
        return None
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[GROUPS] Error removing student: {e}\n{traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))
