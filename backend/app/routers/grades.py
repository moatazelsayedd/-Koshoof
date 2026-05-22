from uuid import UUID
from datetime import date, datetime
from typing import List, Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from sqlalchemy.orm import Session as DBSession, joinedload

from app.database import get_db
from app.dependencies import get_current_user, RoleChecker, require_grades_feature
from app.models.user    import User
from app.models.student import Student
from app.models.course  import Course
from app.models.grade   import Grade, GradeType

router = APIRouter(prefix="/grades", tags=["Grades"], dependencies=[Depends(require_grades_feature)])

require_staff = RoleChecker(["admin", "teacher", "ta"])


# ── Schemas ────────────────────────────────────────────────────

class GradeCreate(BaseModel):
    student_id: UUID
    course_id:  UUID
    type:       GradeType
    title:      str
    score:      float
    max_score:  float


class GradeUpdate(BaseModel):
    type:      Optional[GradeType] = None
    title:     Optional[str]       = None
    score:     Optional[float]     = None
    max_score: Optional[float]     = None


class GradeOut(BaseModel):
    id:         UUID
    student_id: Optional[UUID]
    course_id:  UUID
    type:       GradeType
    title:      str
    score:      float
    max_score:  float
    is_deleted: bool
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    created_by: Optional[UUID] = None
    created_by_name: Optional[str] = None

    model_config = {"from_attributes": True}



# ── Endpoints ─────────────────────────────────────────────────

@router.get("/", response_model=List[GradeOut], dependencies=[Depends(require_staff)])
def list_grades(
    course_id: Optional[UUID] = None,
    student_id: Optional[UUID] = None,
    student_name: Optional[str] = None,
    db: DBSession = Depends(get_db),
):
    """List all grades (teacher/TA). Filterable by course, student ID, or student name."""
    q = db.query(Grade).filter(Grade.is_deleted == False).options(
        joinedload(Grade.created_by_user),
        joinedload(Grade.student)
    )
    if course_id:
        q = q.filter(Grade.course_id == course_id)
    if student_id:
        q = q.filter(Grade.student_id == student_id)
    if student_name:
        q = q.join(Student).filter(Student.full_name.like(f"%{student_name}%"))
    
    records = q.order_by(Grade.created_at.desc()).all()
    for r in records:
        r.created_by_name = r.created_by_user.full_name if r.created_by_user else "نظام"
    return records


@router.get("/student/{student_id}", response_model=List[GradeOut])
def get_student_grades(
    student_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Student can only view their own grades. Teacher/TA can view any."""
    from app.models.user import UserRole
    if current_user.role == UserRole.student:
        # Map logged-in user to student record via student_code == user email pattern
        student = db.query(Student).filter(Student.email == current_user.email).first()
        if not student or str(student.id) != str(student_id):
            raise HTTPException(status_code=403, detail="غير مسموح لك بالوصول لهذه البيانات")

    grades = (
        db.query(Grade)
        .filter(Grade.student_id == student_id, Grade.is_deleted == False)
        .options(joinedload(Grade.created_by_user))
        .order_by(Grade.created_at.desc())
        .all()
    )
    for g in grades:
        g.created_by_name = g.created_by_user.full_name if g.created_by_user else "نظام"
    return grades


@router.post("/", response_model=GradeOut, status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(require_staff)])
async def create_grade(
    payload: GradeCreate,
    background_tasks: BackgroundTasks,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # ── Resolve Student ───────────────────────────────────────
    student = db.query(Student).filter(Student.id == payload.student_id, Student.is_deleted == False).first()
    if not student:
        # Try resolving by student_code as fallback (UX improvement)
        student = db.query(Student).filter(Student.student_code == str(payload.student_id), Student.is_deleted == False).first()
        if not student:
            raise HTTPException(status_code=404, detail="الطالب غير موجود")

    # ── Resolve Course ────────────────────────────────────────
    course = db.query(Course).filter(Course.id == payload.course_id, Course.is_deleted == False).first()
    if not course:
        # Try resolving by course code as fallback
        course = db.query(Course).filter(Course.code == str(payload.course_id), Course.is_deleted == False).first()
        if not course:
            raise HTTPException(status_code=404, detail="المادة غير موجودة")

    grade = Grade(
        student_id=student.id,
        course_id=course.id,
        type=payload.type,
        title=payload.title,
        score=payload.score,
        max_score=payload.max_score,
        created_by=current_user.id,
        updated_by=current_user.id,
    )
    db.add(grade)
    db.commit()
    db.refresh(grade)

    # Telegram notification
    if payload.score is not None:
        from app.services.telegram_service import notify_grade_added
        background_tasks.add_task(
            notify_grade_added, 
            db, 
            student, 
            course.name, 
            payload.title, 
            payload.score, 
            payload.max_score
        )

    return grade


@router.put("/{grade_id}", response_model=GradeOut, dependencies=[Depends(require_staff)])
def update_grade(
    grade_id: UUID,
    payload: GradeUpdate,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    grade = db.query(Grade).filter(Grade.id == grade_id, Grade.is_deleted == False).first()
    if not grade:
        raise HTTPException(status_code=404, detail="الدرجة غير موجودة")

    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(grade, field, value)
    grade.updated_by = current_user.id
    db.commit()
    db.refresh(grade)
    return grade


@router.delete("/{grade_id}", status_code=status.HTTP_204_NO_CONTENT,
               dependencies=[Depends(require_staff)])
def delete_grade(
    grade_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Soft delete only — never hard delete."""
    grade = db.query(Grade).filter(Grade.id == grade_id, Grade.is_deleted == False).first()
    if not grade:
        raise HTTPException(status_code=404, detail="الدرجة غير موجودة")

    grade.is_deleted = True
    grade.updated_by = current_user.id
    db.commit()
