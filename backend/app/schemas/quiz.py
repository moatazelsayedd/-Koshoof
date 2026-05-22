from datetime import date, datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.models.quiz import QuizParticipantStatus


class QuizCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    course_id: UUID
    date: date
    max_grade: float = Field(..., gt=0)

    @field_validator("date", mode="before")
    @classmethod
    def validate_date(cls, v):
        if isinstance(v, str):
            date_part = v.split("T")[0]
            try:
                return date.fromisoformat(date_part)
            except ValueError:
                raise ValueError("Invalid date format. Use YYYY-MM-DD.")
        return v



class QuizOut(BaseModel):
    id: UUID
    name: str
    course_id: UUID
    course_name: Optional[str] = None
    date: date
    max_grade: float
    created_by: UUID
    created_at: datetime
    participant_count: int = 0

    model_config = {"from_attributes": True}


class ImportSessionsRequest(BaseModel):
    sessionIds: list[UUID] = Field(default_factory=list)
    includePendingVerification: bool = False
    onlyImportNewStudents: bool = True

    @field_validator("sessionIds")
    @classmethod
    def validate_sessions(cls, value: list[UUID]) -> list[UUID]:
        unique_ids = list(dict.fromkeys(value))
        if not unique_ids:
            raise ValueError("sessionIds is required")
        return unique_ids


class ImportSessionsResult(BaseModel):
    imported_sessions_count: int
    discovered_students_count: int
    inserted_count: int
    skipped_existing_count: int


class QuizParticipantOut(BaseModel):
    student_id: UUID
    student_name: str
    student_code: str
    status: QuizParticipantStatus
    grade: float | None = None
    imported_attendance_status: str | None = None
    imported_sessions: list[str] = Field(default_factory=list)
    # Student view extensions
    quiz_name: str | None = None
    max_grade: float | None = None
    quiz_date: date | None = None
    course_name: str | None = None


class BatchGradeUpdateItem(BaseModel):
    studentId: UUID
    grade: float | None = None
    status: QuizParticipantStatus = QuizParticipantStatus.graded


class AvailableSessionOut(BaseModel):
    id: UUID
    session_name: str
    course_name: str
    opened_at: datetime | None = None
    present_count: int
    pending_verification_count: int
    present_student_ids: list[UUID] = Field(default_factory=list)
