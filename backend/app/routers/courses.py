from uuid import UUID
from typing import List, Optional
from pydantic import BaseModel

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.course            import Course
from app.models.student           import Student
from app.models.course_assignment import CourseAssignment, StudentCourse
from app.models.user import User, UserRole
from app.schemas.course import CourseCreate, CourseUpdate, CourseOut
from app.schemas.student import StudentOut
from app.features import check_feature_limit
from app.utils.roles import get_role_value, user_has_role, user_can_manage_courses, user_is_ta

router = APIRouter(prefix="/courses", tags=["courses"])


# ── Request schemas ──────────────────────────────────────────

class EnrollRequest(BaseModel):
    student_id: UUID
    course_id:  UUID

class BulkEnrollRequest(BaseModel):
    course_id: UUID
    student_ids: List[UUID]


class AssignRequest(BaseModel):
    user_id: UUID


# ══════════════════════════════════════════════════════════════
#  POST /courses
# ══════════════════════════════════════════════════════════════

@router.post("", response_model=CourseOut, status_code=status.HTTP_201_CREATED)
def create_course(
    payload: CourseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not user_can_manage_courses(current_user):
        raise HTTPException(status_code=403, detail="Only admins can create courses here")

    current_count = db.query(Course).filter(Course.is_deleted == False).count()
    if not check_feature_limit("max_classes", current_count):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Course limit reached. Upgrade your plan.",
        )

    existing = db.query(Course).filter(Course.code == payload.code).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Course code already exists",
        )

    course = Course(**payload.model_dump())
    db.add(course)
    db.commit()
    db.refresh(course)
    return course


# ══════════════════════════════════════════════════════════════
#  GET /courses/with-assignments
# ══════════════════════════════════════════════════════════════

@router.get("/with-assignments")
def get_courses_with_assignments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Admin endpoint to get all courses with their assigned doctors."""
    if not user_has_role(current_user, UserRole.admin.value, UserRole.teacher.value, UserRole.ta.value):
        raise HTTPException(status_code=403, detail="Access denied")
    
    courses = db.query(Course).all()
    course_ids = [c.id for c in courses]
    
    assignments_data = (
        db.query(CourseAssignment, User)
        .join(User, CourseAssignment.user_id == User.id)
        .filter(CourseAssignment.course_id.in_(course_ids))
        .all()
    )
    
    from collections import defaultdict
    course_doctors = defaultdict(list)
    for assignment, user in assignments_data:
        course_doctors[assignment.course_id].append({
            "user_id": str(user.id),
            "full_name": user.full_name,
            "email": user.email,
            "role": get_role_value(user)
        })

    result = []
    for c in courses:
        c_dict = {
            "id": str(c.id),
            "name": c.name,
            "code": c.code,
            "semester": c.semester,
            "year": c.year,
            "assigned_doctors": course_doctors[c.id]
        }
        result.append(c_dict)
    
    return result

# ══════════════════════════════════════════════════════════════
#  GET /courses
# ══════════════════════════════════════════════════════════════

@router.get("", response_model=List[CourseOut])
def list_courses(
    search: Optional[str] = Query(None, description="Search by name or code"),
    semester: Optional[str] = Query(None),
    year: Optional[int] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Course)

    if search:
        term = f"%{search}%"
        query = query.filter(
            Course.name.like(term) | Course.code.like(term)
        )
    if semester:
        query = query.filter(Course.semester == semester)
    if year:
        query = query.filter(Course.year == year)

    return query.order_by(Course.name).offset(skip).limit(limit).all()


# ══════════════════════════════════════════════════════════════
#  GET /courses/{id}
# ══════════════════════════════════════════════════════════════

@router.get("/{course_id}", response_model=CourseOut)
def get_course(
    course_id: UUID, 
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course = db.query(Course).filter(Course.id == str(course_id)).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    return course


# ══════════════════════════════════════════════════════════════
#  GET /courses/{id}/students
# ══════════════════════════════════════════════════════════════

@router.get("/{course_id}/students", response_model=List[StudentOut])
def get_course_students(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Teachers and TAs can see students
    # Students can only see if they are in that course (optional security check)
    enrollments = db.query(StudentCourse).filter(
        StudentCourse.course_id == str(course_id)
    ).all()
    students = [e.student for e in enrollments 
                if e.student and not e.student.is_deleted]
    return students


# ══════════════════════════════════════════════════════════════
#  PUT /courses/{id}
# ══════════════════════════════════════════════════════════════

@router.put("/{course_id}", response_model=CourseOut)
def update_course(
    course_id: UUID,
    payload: CourseUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not user_can_manage_courses(current_user):
        raise HTTPException(status_code=403, detail="Only admins can update courses")

    course = db.query(Course).filter(Course.id == str(course_id)).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    updates = payload.model_dump(exclude_unset=True)

    if "code" in updates:
        conflict = (
            db.query(Course)
            .filter(Course.code == updates["code"], Course.id != str(course_id))
            .first()
        )
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Course code already exists",
            )

    for field, value in updates.items():
        setattr(course, field, value)

    db.commit()
    db.refresh(course)
    return course


# ══════════════════════════════════════════════════════════════
#  POST /courses/{course_id}/assignment  — assign a doctor
# ══════════════════════════════════════════════════════════════

@router.post("/{course_id}/assignment", status_code=status.HTTP_201_CREATED)
def assign_doctor(
    course_id: UUID,
    payload: AssignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Assign a teacher or TA to a course. Admin only."""
    if not user_can_manage_courses(current_user):
        raise HTTPException(status_code=403, detail="Admin access required")

    course = db.query(Course).filter(Course.id == str(course_id)).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    user = db.query(User).filter(User.id == str(payload.user_id)).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if not user_has_role(user, UserRole.teacher.value, UserRole.ta.value):
        raise HTTPException(status_code=400, detail="User must be a teacher or TA")

    existing = db.query(CourseAssignment).filter(
        CourseAssignment.course_id == str(course_id),
        CourseAssignment.user_id == str(payload.user_id),
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="User is already assigned to this course")

    assignment = CourseAssignment(user_id=str(payload.user_id), course_id=str(course_id))
    db.add(assignment)
    db.commit()

    return {
        "message": f"'{user.full_name}' assigned to '{course.name}'",
        "user_id": str(payload.user_id),
        "course_id": str(course_id),
    }


# ══════════════════════════════════════════════════════════════
#  DELETE /courses/{course_id}/assignment/{user_id}
# ══════════════════════════════════════════════════════════════

@router.delete("/{course_id}/assignment/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def unassign_doctor(
    course_id: UUID,
    user_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(status_code=403, detail="Admin access required")
    
    assignment = db.query(CourseAssignment).filter(
        CourseAssignment.course_id == str(course_id),
        CourseAssignment.user_id == str(user_id)
    ).first()
    
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
        
    db.delete(assignment)
    db.commit()


# ══════════════════════════════════════════════════════════════
#  DELETE /courses/{id}
# ══════════════════════════════════════════════════════════════

@router.delete("/{course_id}")
def delete_course(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(status_code=403, detail="Only admins can delete courses")

    course = db.query(Course).filter(Course.id == str(course_id)).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    # 1. Check for linked sessions
    from app.models.session import Session as SessionModel
    session_count = db.query(SessionModel).filter(SessionModel.course_id == str(course_id)).count()
    if session_count > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot delete course: found {session_count} linked attendance sessions. Remove them first."
        )

    # 2. Check for enrolled students
    enrollment_count = db.query(StudentCourse).filter(StudentCourse.course_id == str(course_id)).count()
    if enrollment_count > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot delete course: {enrollment_count} students are still enrolled. Unenroll them first."
        )

    # 3. Check for doctor assignments
    assignment_count = db.query(CourseAssignment).filter(CourseAssignment.course_id == str(course_id)).count()
    if assignment_count > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot delete course: {assignment_count} doctors are still assigned. Remove assignments first."
        )

    # 4. Final attempt
    try:
        db.delete(course)
        db.commit()
        return {"message": "Course deleted"}
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Database error during deletion: {str(e)}"
        )


# ══════════════════════════════════════════════════════════════
#  POST /courses/enroll  — enroll a student in a course
# ══════════════════════════════════════════════════════════════

@router.post(
    "/enroll",
    status_code=status.HTTP_201_CREATED,
    summary="Enroll a student in a course",
)
def enroll_student(
    payload: EnrollRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Enroll a student in a course.
    Admin, teachers, and assigned TAs can do this.
    """

    # ── Role Check ────────────────────────────────────────────
    if current_user.role == UserRole.ta:
        assigned = db.query(CourseAssignment).filter(
            CourseAssignment.course_id == payload.course_id,
            CourseAssignment.user_id == current_user.id,
        ).first()
        if not assigned:
            raise HTTPException(status_code=403, detail="You are not assigned to this course")
    elif current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(status_code=403, detail="Not permitted")

    # ── Validate student exists ───────────────────────────────
    student = db.query(Student).filter(Student.id == str(payload.student_id)).first()
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="الطالب غير موجود",
        )

    # ── Validate course exists ────────────────────────────────
    course = db.query(Course).filter(Course.id == str(payload.course_id)).first()
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="المادة غير موجودة",
        )

    # ── Check not already enrolled ────────────────────────────
    existing = (
        db.query(StudentCourse)
        .filter(
            StudentCourse.student_id == str(payload.student_id),
            StudentCourse.course_id  == str(payload.course_id),
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"الطالب '{student.full_name}' مسجل بالفعل في مادة '{course.name}'",
        )

    # ── Enroll ────────────────────────────────────────────────
    enrollment = StudentCourse(
        student_id=str(payload.student_id),
        course_id=str(payload.course_id),
    )
    db.add(enrollment)
    db.commit()

    return {
        "message": f"'{student.full_name}' successfully enrolled in '{course.name}'",
        "student_id": str(payload.student_id),
        "course_id":  str(payload.course_id),
    }


@router.post(
    "/enroll/bulk",
    status_code=status.HTTP_201_CREATED,
    summary="Bulk enroll students in a course",
)
def bulk_enroll_students(
    payload: BulkEnrollRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in [UserRole.admin, UserRole.teacher, UserRole.ta]:
        raise HTTPException(status_code=403, detail="Not permitted")

    course_id_str = str(payload.course_id)
    course = db.query(Course).filter(Course.id == course_id_str).first()
    if not course:
        raise HTTPException(status_code=404, detail="المادة غير موجودة")

    if current_user.role == UserRole.ta:
        assigned = db.query(CourseAssignment).filter(
            CourseAssignment.course_id == course_id_str,
            CourseAssignment.user_id == current_user.id,
        ).first()
        if not assigned:
            raise HTTPException(status_code=403, detail="You are not assigned to this course")

    unique_ids = list(dict.fromkeys(str(sid) for sid in payload.student_ids))
    if not unique_ids:
        raise HTTPException(status_code=400, detail="No students selected")

    students = db.query(Student).filter(
        Student.id.in_(unique_ids),
        Student.is_deleted == False
    ).all()
    existing_ids = {s.id for s in students}
    missing_count = len(unique_ids) - len(existing_ids)

    already_enrolled = db.query(StudentCourse).filter(
        StudentCourse.course_id == course_id_str,
        StudentCourse.student_id.in_(existing_ids),
    ).all()
    already_enrolled_ids = {e.student_id for e in already_enrolled}

    to_insert = [
        StudentCourse(student_id=sid, course_id=course_id_str)
        for sid in existing_ids
        if sid not in already_enrolled_ids
    ]
    for row in to_insert:
        db.add(row)
    db.commit()

    return {
        "course_id": str(payload.course_id),
        "requested": len(unique_ids),
        "enrolled": len(to_insert),
        "already_enrolled": len(already_enrolled_ids),
        "missing": missing_count,
    }


# ══════════════════════════════════════════════════════════════
#  DELETE /courses/{course_id}/students/{student_id}
# ══════════════════════════════════════════════════════════════

@router.delete("/{course_id}/students/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_student_from_course(
    course_id: UUID,
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == UserRole.ta:
        assigned = db.query(CourseAssignment).filter(
            CourseAssignment.course_id == course_id,
            CourseAssignment.user_id == current_user.id,
        ).first()
        if not assigned:
            raise HTTPException(status_code=403, detail="You are not assigned to this course")
    elif current_user.role not in (UserRole.admin, UserRole.teacher):
        raise HTTPException(status_code=403, detail="Admin access required")

    enrollment = db.query(StudentCourse).filter(
        StudentCourse.course_id == str(course_id),
        StudentCourse.student_id == str(student_id)
    ).first()

    if not enrollment:
        raise HTTPException(status_code=404, detail="Student is not enrolled in this course")

    db.delete(enrollment)
    db.commit()