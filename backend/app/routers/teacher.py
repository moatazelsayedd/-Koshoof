from uuid import UUID
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session as DBSession, joinedload
from pydantic import BaseModel

from app.database import get_db
from app.dependencies import get_current_user, RoleChecker
from app.models.user              import User, UserRole
from app.utils.roles import get_role_value, user_is_teacher, user_is_ta, user_can_manage_courses
from app.models.course            import Course
from app.models.course_assignment import CourseAssignment, StudentCourse
from app.models.session           import Session as SessionModel, SessionStatus
from app.models.attendance        import Attendance, AttendanceStatus
from app.models.student           import Student
from app.schemas.student          import StudentOut
from app.schemas.course           import CourseCreate, CourseOut
from app.schemas.user             import UserOut

router = APIRouter(
    prefix="/teacher",
    tags=["Teacher"],
    dependencies=[Depends(RoleChecker(["admin", "teacher", "ta"]))]
)


class SessionSummary(BaseModel):
    session_id:   UUID
    session_name: str
    status:       str


class EnrollRequest(BaseModel):
    student_id: UUID


class TAAssignmentRequest(BaseModel):
    ta_id: UUID


class CourseSummary(BaseModel):
    course_id:      UUID
    course_name:    str
    course_code:    str
    total_sessions: int
    open_sessions:  int
    total_students: int
    present_count:  int
    absent_count:   int
    sessions:       List[SessionSummary]


class TeacherDashboard(BaseModel):
    teacher_name:   str
    email:          str
    role:           str
    photo_url:      Optional[str] = None
    bio:            Optional[str] = None
    total_courses:  int
    total_sessions: int
    total_students: int
    total_students_system: int
    courses:        List[CourseSummary]


def _get_teacher_stats(user: User, db: DBSession) -> TeacherDashboard:
    total_students_system = db.query(Student).filter(Student.is_deleted == False).count()
    # Admin and teacher see all courses; TA sees only assigned courses
    if user_can_manage_courses(user):
        courses = db.query(Course).filter(Course.is_deleted == False).all()
    else:
        assignments = (
            db.query(CourseAssignment)
            .filter(CourseAssignment.user_id == str(user.id))
            .options(joinedload(CourseAssignment.course))
            .all()
        )
        courses = [a.course for a in assignments if a.course and not a.course.is_deleted]

    if not courses:
        return TeacherDashboard(
            teacher_name=user.full_name,
            email=user.email,
            role=get_role_value(user),
            photo_url=user.photo_url,
            bio=user.bio,
            total_courses=0,
            total_sessions=0,
            total_students=0,
            total_students_system=total_students_system,
            courses=[],
        )

    course_summaries: List[CourseSummary] = []
    all_student_ids = set()
    total_sessions  = 0

    for course in courses:

        sessions = (
            db.query(SessionModel)
            .filter(SessionModel.course_id == course.id)
            .order_by(SessionModel.opened_at.desc())
            .all()
        )

        session_ids   = [s.id for s in sessions]
        open_sessions = sum(1 for s in sessions if s.status == SessionStatus.open)

        enrollments  = db.query(StudentCourse).filter(StudentCourse.course_id == course.id).all()
        enrolled_ids = {e.student_id for e in enrollments}
        all_student_ids.update(enrolled_ids)

        present_count = 0
        absent_count  = 0
        if session_ids:
            present_count = db.query(Attendance).filter(
                Attendance.session_id.in_(session_ids),
                Attendance.status == AttendanceStatus.present,
            ).count()
            absent_count = db.query(Attendance).filter(
                Attendance.session_id.in_(session_ids),
                Attendance.status == AttendanceStatus.absent,
            ).count()

        course_summaries.append(CourseSummary(
            course_id=course.id,
            course_name=course.name,
            course_code=course.code,
            total_sessions=len(sessions),
            open_sessions=open_sessions,
            total_students=len(enrolled_ids),
            present_count=present_count,
            absent_count=absent_count,
            sessions=[
                SessionSummary(
                    session_id=s.id,
                    session_name=s.session_name,
                    status=s.status.value if hasattr(s.status, "value") else str(s.status),
                )
                for s in sessions
            ],
        ))
        total_sessions += len(sessions)

    return TeacherDashboard(
        teacher_name=user.full_name,
        email=user.email,
        role=get_role_value(user),
        photo_url=user.photo_url,
        bio=user.bio,
        total_courses=len(course_summaries),
        total_sessions=total_sessions,
        total_students=len(all_student_ids),
        total_students_system=total_students_system,
        courses=course_summaries,
    )


@router.get("/dashboard", response_model=TeacherDashboard)
def get_my_dashboard(
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return _get_teacher_stats(current_user, db)


@router.get("/tas", response_model=List[UserOut])
def get_all_tas(
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(User).filter(User.role == UserRole.ta.value, User.is_active == True).all()


@router.get("/courses/{course_id}/students", response_model=List[StudentOut])
def get_course_students(
    course_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course = db.query(Course).filter(Course.id == course_id, Course.is_deleted == False).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    if not user_is_teacher(current_user):
        assignment = db.query(CourseAssignment).filter(
            CourseAssignment.course_id == course_id,
            CourseAssignment.user_id == current_user.id,
        ).first()
        if not assignment:
            raise HTTPException(status_code=403, detail="Not permitted to view this course")

    enrollments = db.query(StudentCourse).filter(StudentCourse.course_id == course_id).all()
    student_ids = [e.student_id for e in enrollments]
    return db.query(Student).filter(Student.id.in_(student_ids), Student.is_deleted == False).all()


@router.post("/courses", response_model=CourseOut, status_code=status.HTTP_201_CREATED)
def create_course(
    payload: CourseCreate,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = db.query(Course).filter(Course.code == payload.code).first()
    if existing:
        raise HTTPException(status_code=400, detail="Course code already exists")

    course = Course(**payload.model_dump(), created_by=current_user.id, updated_by=current_user.id)
    db.add(course)
    db.flush()

    assignment = CourseAssignment(user_id=current_user.id, course_id=course.id)
    db.add(assignment)
    db.commit()
    db.refresh(course)
    return course


@router.post("/courses/{course_id}/enroll", status_code=status.HTTP_201_CREATED)
def enroll_student(
    course_id: UUID,
    payload: EnrollRequest,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role == UserRole.ta:
        assignment = db.query(CourseAssignment).filter(
            CourseAssignment.course_id == course_id,
            CourseAssignment.user_id == current_user.id
        ).first()
        if not assignment:
            raise HTTPException(status_code=403, detail="You are not assigned to this course")

    student = db.query(Student).filter(Student.id == payload.student_id, Student.is_deleted == False).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    existing = db.query(StudentCourse).filter(
        StudentCourse.course_id == course_id,
        StudentCourse.student_id == payload.student_id
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="Student already enrolled in this course")

    enrollment = StudentCourse(student_id=payload.student_id, course_id=course_id)
    db.add(enrollment)
    db.commit()
    return {"message": f"Successfully enrolled {student.full_name}"}


@router.post("/courses/{course_id}/assign-ta", status_code=status.HTTP_201_CREATED)
def assign_ta_to_course(
    course_id: UUID,
    payload: TAAssignmentRequest,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ta = db.query(User).filter(User.id == str(payload.ta_id), User.role == UserRole.ta.value).first()
    if not ta:
        raise HTTPException(status_code=404, detail="TA not found or user is not a TA")

    existing = db.query(CourseAssignment).filter(
        CourseAssignment.course_id == course_id,
        CourseAssignment.user_id == payload.ta_id
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="TA already assigned to this course")

    assignment = CourseAssignment(user_id=payload.ta_id, course_id=course_id)
    db.add(assignment)
    db.commit()
    return {"message": f"Successfully assigned {ta.full_name} to course"}


@router.delete("/courses/{course_id}/assignments/{user_id}")
def remove_user_from_course(
    course_id: UUID,
    user_id: UUID,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    target = db.query(CourseAssignment).filter(
        CourseAssignment.course_id == course_id,
        CourseAssignment.user_id == user_id
    ).first()
    if not target:
        raise HTTPException(status_code=404, detail="Assignment not found")

    db.delete(target)
    db.commit()
    return {"message": "Assignment removed"}
