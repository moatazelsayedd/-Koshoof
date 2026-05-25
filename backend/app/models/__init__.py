from sqlalchemy import String
import uuid
# models/__init__.py
# Import all models so Alembic and SQLAlchemy can discover them.
# Order matters: tables with FKs must come after the tables they reference.

from app.models.user              import User, UserRole
from app.models.student           import Student, StudentYear
from app.models.course            import Course
from app.models.course_assignment import CourseAssignment, StudentCourse
from app.models.session           import Session, SessionStatus
from app.models.attendance        import Attendance, AttendanceStatus, CheckInMethod
from app.models.attendance_flag   import AttendanceFlag
from app.models.password_reset    import PasswordResetToken
from app.models.appeal            import Appeal, AppealStatus
from app.models.qr_token          import QRToken
from app.models.refresh_token     import RefreshToken

# Group enrollment
from app.models.group             import Group, StudentGroupEnrollment

# New models added in this rebuild
from app.models.grade             import Grade, GradeType
from app.models.quiz              import Quiz, QuizImportSession, QuizParticipant, QuizParticipantStatus
from app.models.fee               import Fee
from app.models.telegram_config   import TelegramConfig
from app.models.telegram_link     import TelegramLink, TelegramLinkRole

# Seed tracking
from app.models.seed_version      import SeedVersion