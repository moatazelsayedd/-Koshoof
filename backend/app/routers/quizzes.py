from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from sqlalchemy import func
from sqlalchemy.orm import Session as DBSession, selectinload, joinedload

from app.database import get_db
from app.dependencies import RoleChecker, get_current_user, require_quizzes_feature
from app.models.course import Course
from app.models.quiz import Quiz, QuizParticipant, QuizParticipantStatus
from app.models.user import User
from app.schemas.quiz import (
    AvailableSessionOut,
    BatchGradeUpdateItem,
    ImportSessionsRequest,
    ImportSessionsResult,
    QuizCreate,
    QuizOut,
    QuizParticipantOut,
)
from app.services.quiz_service import (
    batch_update_quiz_grades,
    get_available_sessions_for_quiz,
    get_quiz_participants_with_sources,
    import_quiz_participants,
)

router = APIRouter(prefix="/quizzes", tags=["Quizzes"], dependencies=[Depends(require_quizzes_feature)])
require_staff = RoleChecker(["admin", "teacher", "ta"])


@router.get("/my", response_model=list[QuizParticipantOut])
def get_my_quizzes(
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Student gets all quizzes they are participating in."""
    from app.models.student import Student
    from app.models.user import UserRole
    
    if current_user.role != UserRole.student:
        raise HTTPException(status_code=403, detail="Only students can use /quizzes/my")

    student = db.query(Student).filter(Student.email == current_user.email).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student record not found")

    participants = (
        db.query(QuizParticipant, Quiz)
        .join(Quiz, QuizParticipant.quiz_id == Quiz.id)
        .filter(QuizParticipant.student_id == str(student.id))
        .all()
    )

    return [
        QuizParticipantOut(
            student_id=student.id,
            student_name=student.full_name,
            student_code=student.student_code,
            quiz_name=quiz.name,
            status=p.status,
            grade=float(p.grade) if p.grade is not None else None,
            max_grade=quiz.max_grade,
            quiz_date=quiz.date,
            course_name=db.query(Course.name).filter(Course.id == str(quiz.course_id)).scalar() if quiz.course_id else None
        )
        for p, quiz in participants
    ]


@router.post("", response_model=QuizOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_staff)])
def create_quiz(
    payload: QuizCreate,
    db: DBSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    course = db.query(Course).filter(Course.id == str(payload.course_id), Course.is_deleted == False).first()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    quiz = Quiz(
        name=payload.name.strip(),
        course_id=str(payload.course_id),
        date=payload.date,
        max_grade=payload.max_grade,
        created_by=current_user.id,
    )
    db.add(quiz)
    db.commit()
    db.refresh(quiz)
    out = QuizOut.model_validate(quiz)
    out.course_name = course.name
    out.participant_count = 0
    return out


@router.get("", response_model=list[QuizOut], dependencies=[Depends(require_staff)])
def list_quizzes(db: DBSession = Depends(get_db)):
    rows = (
        db.query(Quiz, func.count(QuizParticipant.id).label("participant_count"))
        .options(selectinload(Quiz.course))
        .outerjoin(QuizParticipant, QuizParticipant.quiz_id == Quiz.id)
        .group_by(Quiz.id)
        .order_by(Quiz.date.desc(), Quiz.created_at.desc())
        .all()
    )
    result = []
    for quiz, participant_count in rows:
        out = QuizOut.model_validate(quiz)
        out.course_name = quiz.course.name if quiz.course else None
        out.participant_count = participant_count or 0
        result.append(out)
    return result


@router.get("/{quiz_id}", response_model=QuizOut, dependencies=[Depends(require_staff)])
def get_quiz(quiz_id: UUID, db: DBSession = Depends(get_db)):
    row = (
        db.query(Quiz, func.count(QuizParticipant.id).label("participant_count"))
        .options(selectinload(Quiz.course))
        .outerjoin(QuizParticipant, QuizParticipant.quiz_id == Quiz.id)
        .filter(Quiz.id == str(quiz_id))
        .group_by(Quiz.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Quiz not found")
    quiz, participant_count = row
    out = QuizOut.model_validate(quiz)
    out.course_name = quiz.course.name if quiz.course else None
    out.participant_count = participant_count or 0
    return out


@router.post("/{quiz_id}/import-sessions", response_model=ImportSessionsResult, dependencies=[Depends(require_staff)])
def import_sessions(
    quiz_id: UUID,
    payload: ImportSessionsRequest,
    db: DBSession = Depends(get_db),
):
    quiz = db.query(Quiz).filter(Quiz.id == str(quiz_id)).first()
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found")

    result = import_quiz_participants(
        db=db,
        quiz=quiz,
        session_ids=payload.sessionIds,
        include_pending_verification=payload.includePendingVerification,
        only_import_new_students=payload.onlyImportNewStudents,
    )
    db.commit()
    return result


@router.get("/{quiz_id}/participants", response_model=list[QuizParticipantOut], dependencies=[Depends(require_staff)])
def get_quiz_participants(quiz_id: UUID, db: DBSession = Depends(get_db)):
    quiz = db.query(Quiz).filter(Quiz.id == str(quiz_id)).first()
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found")

    participants, sources_by_student = get_quiz_participants_with_sources(db, quiz_id)
    results = []
    for participant, student in participants:
        effective_status = participant.status
        if effective_status == QuizParticipantStatus.graded and participant.grade is None:
            effective_status = QuizParticipantStatus.pending

        results.append(QuizParticipantOut(
            student_id=student.id,
            student_name=student.full_name,
            student_code=student.student_code,
            status=effective_status,
            grade=float(participant.grade) if participant.grade is not None else None,
            imported_attendance_status=participant.imported_attendance_status,
            imported_sessions=sources_by_student.get(student.id, []),
        ))
    return results


@router.patch("/{quiz_id}/grades", dependencies=[Depends(require_staff)])
def batch_update_grades(
    quiz_id: UUID,
    payload: list[BatchGradeUpdateItem],
    background_tasks: BackgroundTasks,
    db: DBSession = Depends(get_db),
):
    quiz = db.query(Quiz).filter(Quiz.id == str(quiz_id)).first()
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found")

    updates = [item.model_dump() for item in payload]
    result = batch_update_quiz_grades(db, quiz, updates)
    db.commit()

    # Telegram notifications in background
    notifiable = result.get("notifiable_updates", [])
    if notifiable:
        from app.services.telegram_service import notify_grade_added
        from app.models.student import Student
        from app.models.course import Course
        
        course_name = db.query(Course.name).filter(Course.id == str(quiz.course_id)).scalar() or "الاختبار"
        
        # Load students in bulk for better performance if many notifications
        student_ids = [u["student_id"] for u in notifiable]
        students_map = {s.id: s for s in db.query(Student).filter(Student.id.in_(student_ids)).all()}
        
        for up in notifiable:
            if up.get("grade") is not None:
                student = students_map.get(up["student_id"])
                if student:
                    background_tasks.add_task(
                        notify_grade_added,
                        db,
                        student,
                        course_name,
                        f"درجة اختبار: {quiz.name}",
                        up["grade"],
                        float(quiz.max_grade)
                    )

    return result


@router.get("/{quiz_id}/available-sessions", response_model=list[AvailableSessionOut], dependencies=[Depends(require_staff)])
def get_available_sessions(quiz_id: UUID, db: DBSession = Depends(get_db)):
    quiz = db.query(Quiz).options(joinedload(Quiz.course)).filter(Quiz.id == str(quiz_id)).first()
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found")

    rows = get_available_sessions_for_quiz(db, quiz)
    return [
        AvailableSessionOut(
            id=row["id"],
            session_name=row["session_name"],
            course_name=quiz.course.name if quiz.course else None,
            opened_at=row["opened_at"],
            present_count=int(row["present_count"] or 0),
            pending_verification_count=int(row["pending_verification_count"] or 0),
            present_student_ids=row["present_student_ids"] or [],
        )
        for row in rows
    ]
