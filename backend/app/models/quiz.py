import enum
import uuid

from sqlalchemy import Column, Date, DateTime, Enum as SAEnum, ForeignKey, Numeric, String, UniqueConstraint

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class QuizParticipantStatus(str, enum.Enum):
    pending = "pending"
    graded = "graded"
    absent = "absent"
    excused = "excused"


class Quiz(Base):
    __tablename__ = "quizzes"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String(255), nullable=False)
    course_id = Column(String(36), ForeignKey("courses.id"), nullable=False, index=True)
    date = Column(Date, nullable=False)
    max_grade = Column(Numeric(precision=5, scale=2), nullable=False)
    created_by = Column(String(36), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    course = relationship("Course")
    creator = relationship("User")
    import_sessions = relationship("QuizImportSession", back_populates="quiz", cascade="all, delete-orphan")
    participants = relationship("QuizParticipant", back_populates="quiz", cascade="all, delete-orphan")


class QuizImportSession(Base):
    __tablename__ = "quiz_import_sessions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    quiz_id = Column(String(36), ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = Column(String(36), ForeignKey("sessions.id"), nullable=False, index=True)
    imported_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        UniqueConstraint("quiz_id", "session_id", name="uq_quiz_import_session"),
    )

    quiz = relationship("Quiz", back_populates="import_sessions")
    session = relationship("Session")


class QuizParticipant(Base):
    __tablename__ = "quiz_participants"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    quiz_id = Column(String(36), ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(String(36), ForeignKey("students.id", ondelete="RESTRICT"), nullable=False, index=True)
    grade = Column(Numeric(precision=5, scale=2), nullable=True)
    status = Column(
        SAEnum(QuizParticipantStatus, native_enum=False),
        nullable=False,
        default=QuizParticipantStatus.pending,
        server_default=QuizParticipantStatus.pending.value,
    )
    graded_at = Column(DateTime(timezone=True), nullable=True)
    imported_attendance_status = Column(String(50), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        UniqueConstraint("quiz_id", "student_id", name="uq_quiz_participant"),
    )

    quiz = relationship("Quiz", back_populates="participants")
    student = relationship("Student")
