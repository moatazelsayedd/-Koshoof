from collections import defaultdict
from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import case, func
from sqlalchemy.orm import Session as DBSession

from app.models.attendance import Attendance, AttendanceStatus
from app.models.quiz import Quiz, QuizImportSession, QuizParticipant, QuizParticipantStatus
from app.models.session import Session
from app.models.student import Student


def import_quiz_participants(
    db: DBSession,
    quiz: Quiz,
    session_ids: list[UUID],
    include_pending_verification: bool,
    only_import_new_students: bool,
) -> dict:
    statuses = [AttendanceStatus.present]
    if include_pending_verification:
        statuses.append(AttendanceStatus.pending_verification)

    str_session_ids = [str(sid) for sid in session_ids]
    valid_sessions_count = (
        db.query(Session.id).filter(Session.id.in_(str_session_ids)).count()
    )
    if valid_sessions_count != len(str_session_ids):
        raise HTTPException(status_code=404, detail="One or more sessions were not found")

    attendance_rows = (
        db.query(Attendance.student_id, Attendance.status, Attendance.session_id)
        .filter(
            Attendance.session_id.in_(str_session_ids),
            Attendance.status.in_(statuses),
        )
        .all()
    )

    by_student: dict[UUID, dict] = {}
    for row in attendance_rows:
        if row.student_id not in by_student:
            by_student[row.student_id] = {
                "student_id": row.student_id,
                "imported_attendance_status": row.status.value if hasattr(row.status, "value") else str(row.status),
            }

    discovered_students = list(by_student.values())
    discovered_ids = [item["student_id"] for item in discovered_students]
    if not discovered_ids:
        return {
            "imported_sessions_count": len(session_ids),
            "discovered_students_count": 0,
            "inserted_count": 0,
            "skipped_existing_count": 0,
        }

    existing_ids = {
        row.student_id
        for row in db.query(QuizParticipant.student_id).filter(
            QuizParticipant.quiz_id == str(quiz.id),
            QuizParticipant.student_id.in_([str(s) for s in discovered_ids]),
        )
    }

    to_insert = []
    skipped_existing_count = 0
    for item in discovered_students:
        student_id = item["student_id"]
        if student_id in existing_ids:
            skipped_existing_count += 1
            continue
        to_insert.append(
            {
                "quiz_id": quiz.id,
                "student_id": student_id,
                "status": QuizParticipantStatus.pending.value,
                "imported_attendance_status": item["imported_attendance_status"],
            }
        )

    with db.begin_nested():
        for session_id in session_ids:
            s_id = str(session_id)
            q_id = str(quiz.id)
            existing_import = db.query(QuizImportSession).filter_by(
                quiz_id=q_id, session_id=s_id
              ).first()
            if not existing_import:
                db.add(QuizImportSession(quiz_id=q_id, session_id=s_id))

        inserted_count = 0
        if to_insert:
            for item in to_insert:
                q_id = str(item["quiz_id"])
                st_id = str(item["student_id"])
                existing_participant = db.query(QuizParticipant).filter_by(
                    quiz_id=q_id, student_id=st_id
                ).first()
                if not existing_participant:
                    db.add(QuizParticipant(
                        quiz_id=q_id,
                        student_id=st_id,
                        status=item["status"],
                        imported_attendance_status=item["imported_attendance_status"]
                    ))
                    inserted_count += 1
        else:
            inserted_count = 0

    # Flag kept for compatibility with caller contract
    _ = only_import_new_students

    return {
        "imported_sessions_count": len(session_ids),
        "discovered_students_count": len(discovered_students),
        "inserted_count": inserted_count,
        "skipped_existing_count": skipped_existing_count,
    }


def batch_update_quiz_grades(
    db: DBSession,
    quiz: Quiz,
    updates: list[dict],
) -> dict:
    participant_by_student = {
        participant.student_id: participant
        for participant in db.query(QuizParticipant).filter(QuizParticipant.quiz_id == str(quiz.id)).all()
    }

    now = datetime.now(timezone.utc)
    updated_count = 0
    missing_students: list[str] = []
    notifiable_updates = []
    for item in updates:
        student_id_key = str(item["studentId"])
        participant = participant_by_student.get(student_id_key)
        if not participant:
            missing_students.append(student_id_key)
            continue

        status = item.get("status", QuizParticipantStatus.pending)
        grade = item.get("grade")

        # Logic: if not excused, determine status based on grade presence
        if status != QuizParticipantStatus.excused:
            status = QuizParticipantStatus.graded if grade is not None else QuizParticipantStatus.pending

        max_g = float(quiz.max_grade)
        if grade is not None and (grade < 0 or grade > max_g):
            raise HTTPException(
                status_code=400,
                detail=f"Grade {grade} for student {item['studentId']} must be between 0 and {max_g}",
            )

        # Track if this is a new grade or an update to an existing grade to notify
        is_new_or_updated = False
        if status == QuizParticipantStatus.graded:
            if participant.status != QuizParticipantStatus.graded or participant.grade != grade:
                is_new_or_updated = True
            participant.graded_at = now
        else:
            # For pending, absent, or excused without grade, ensure grade is null
            grade = None
            participant.graded_at = None

        participant.status = status
        participant.grade = grade
        updated_count += 1
        
        if is_new_or_updated:
            notifiable_updates.append({
                "student_id": participant.student_id,
                "grade": float(grade)
            })

    return {
        "updated_count": updated_count, 
        "missing_students": missing_students,
        "notifiable_updates": notifiable_updates
    }


def get_quiz_participants_with_sources(db: DBSession, quiz_id: UUID):
    participants = (
        db.query(QuizParticipant, Student)
        .join(Student, Student.id == QuizParticipant.student_id)
        .filter(QuizParticipant.quiz_id == str(quiz_id))
        .order_by(Student.full_name.asc())
        .all()
    )

    source_rows = (
        db.query(Student.id, Session.session_name)
        .select_from(Attendance)
        .join(Student, Student.id == Attendance.student_id)
        .join(QuizImportSession, QuizImportSession.session_id == Attendance.session_id)
        .join(Session, Session.id == Attendance.session_id)
        .filter(QuizImportSession.quiz_id == str(quiz_id))
        .all()
    )
    sources_by_student: dict[UUID, list[str]] = defaultdict(list)
    for student_id, session_name in source_rows:
        if session_name not in sources_by_student[student_id]:
            sources_by_student[student_id].append(session_name)

    return participants, sources_by_student


def get_available_sessions_for_quiz(db: DBSession, quiz: Quiz):
    present_case = func.sum(
        case((Attendance.status == AttendanceStatus.present, 1), else_=0)
    ).label("present_count")
    pending_case = func.sum(
        case((Attendance.status == AttendanceStatus.pending_verification, 1), else_=0)
    ).label("pending_verification_count")

    rows = (
        db.query(
            Session.id,
            Session.session_name,
            Session.opened_at,
            present_case,
            pending_case,
        )
        .outerjoin(Attendance, Attendance.session_id == Session.id)
        .filter(Session.course_id == str(quiz.course_id) if quiz.course_id else False)
        .group_by(Session.id)
        .order_by(Session.opened_at.desc())
        .all()
    )

    # Build present_student_ids per session using Python-side aggregation
    result = []
    for row in rows:
        present_students = (
            db.query(Attendance.student_id)
            .filter(
                Attendance.session_id == row.id,
                Attendance.status == AttendanceStatus.present,
            )
            .all()
        )
        present_student_ids = [str(r[0]) for r in present_students if r[0] is not None]
        result.append({
            "id": row.id,
            "session_name": row.session_name,
            "opened_at": row.opened_at,
            "present_count": row.present_count,
            "pending_verification_count": row.pending_verification_count,
            "present_student_ids": present_student_ids
        })

    return result
