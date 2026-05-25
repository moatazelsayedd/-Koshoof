# كُشُوف || Koshoof — Backend

**Version**: 1.0.0 | **Framework**: FastAPI 0.111.0 | **ORM**: SQLAlchemy 2.0.31 | **Database**: PostgreSQL / SQLite

The backend is a RESTful API service that runs as a subprocess launched by Electron. It handles authentication, attendance tracking, course management, student records, grades, fees, quizzes, appeals, and Telegram integration.

---

## Quick Start

```bash
cd backend
pip install -r requirements.txt
cp ../.env.example ../.env   # Edit with your settings
alembic upgrade head
python run.py                # Starts on 127.0.0.1:8700
```

---

## Project Structure

```
backend/
├── app/
│   ├── core/
│   │   ├── security.py      # JWT, bcrypt/PBKDF2 password hashing
│   │   ├── features.py      # HMAC-signed feature flag loading
│   │   ├── limiter.py       # Rate limiting (slowapi)
│   │   └── image.py         # Image upload processing
│   ├── models/              # 18 SQLAlchemy ORM models
│   ├── routers/             # 15 API route files
│   ├── services/            # 5 service modules
│   ├── main.py              # FastAPI app factory
│   ├── config.py            # Pydantic settings
│   ├── dependencies.py      # Auth, role, feature dependencies
│   └── db_schema.py         # Database table definitions
├── alembic/                 # Database migrations
├── requirements.txt
├── run.py                   # Entry point
└── koshoof_backend.spec    # PyInstaller spec
```

---

## Models (18 tables)

| Model | Table | Key Fields |
|-------|-------|------------|
| User | `users` | id, full_name, email, hashed_password, role (admin/teacher/ta/student) |
| Student | `students` | id, full_name, student_code, email, phone, telegram IDs, soft-delete |
| Course | `courses` | id, name, code, semester, year, soft-delete |
| Session | `sessions` | id, session_name, course_id, status (open/closed), GPS fields |
| Attendance | `attendances` | id, student_id, session_id, status, check_in_method, GPS, trust_score |
| AttendanceFlag | `attendance_flags` | id, attendance_id, rule_id, confidence, evidence JSON |
| QRToken | `qr_tokens` | id, session_id, token, expires_at |
| Grade | `grades` | id, student_id, course_id, type (quiz/exam), score, max_score |
| Quiz | `quizzes` | id, name, course_id, date, max_grade |
| QuizParticipant | `quiz_participants` | student_id, quiz_id, status, grade |
| Fee | `fees` | id, student_id, course_id, amount, due_date, is_paid |
| Appeal | `appeals` | id, student_id, session_id, reason, status (pending/approved/rejected) |
| RefreshToken | `refresh_tokens` | id, user_id, token_hash, expires_at, revoked |
| CourseAssignment | `course_assignments` | course_id, user_id, role (doctor/ta) |
| StudentCourse | `student_courses` | student_id, course_id |
| TelegramLink | `telegram_links` | student_id, telegram_code, chat_id, role (student/parent) |
| DoctorInfo | `doctor_infos` | user_id, bio, photo_url |
| ActivityLog | `activity_logs` | id, user_id, action, details JSON, created_at |

---

## Routers (15 files)

| Router | Prefix | Feature Gate | Description |
|--------|--------|-------------|-------------|
| `auth.py` | `/auth` | — | Login, register, refresh, profile |
| `students.py` | `/students` | — | Student CRUD, import/export Excel |
| `courses.py` | `/courses` | — | Course CRUD, enrollment, assignment |
| `sessions.py` | `/sessions` | — | Session CRUD, QR tokens |
| `attendance.py` | `/attendance` | — | Check-in, verify, history |
| `grades.py` | `/grades` | `grades` | Grade CRUD |
| `quizzes.py` | `/quizzes` | `quizzes` | Quiz CRUD, participant management |
| `fees.py` | `/fees` | `fees` | Fee CRUD, payment confirmation |
| `appeals.py` | `/appeals` | `appeals` | Appeal submit, review |
| `telegram.py` | `/telegram` | `telegram_bot` | Bot config, link codes |
| `teacher.py` | `/teacher` | — | Teacher dashboard, at-risk students |
| `groups.py` | `/groups` | — | Student groups management |
| `analytics.py` | `/analytics` | — | Attendance analytics |
| `features.py` | `/features` | — | Get current feature flags |
| `health.py` | `/health` | — | Health check |

---

## Services (5 files)

| Service | Description |
|---------|-------------|
| `trust_engine.py` | Rule-based check-in evaluation (GPS range, session time, velocity) |
| `telegram_service.py` | Telegram bot integration via `python-telegram-bot` |
| `excel_service.py` | Student import/export via Excel |
| `attendance_service.py` | Attendance query and aggregation logic |
| `notification_service.py` | Warning and notification dispatch |

---

## Key Security Features

- **Password hashing**: bcrypt primary, PBKDF2-SHA256 fallback for legacy migration
- **JWT**: HS256 with configurable expiry (30 min access, 7 day refresh)
- **Refresh token rotation**: Old token invalidated on each use
- **Role-based access**: `RoleChecker` dependency enforces per-endpoint roles
- **Feature gating**: `require_feature` dependency checks HMAC-signed feature flags
- **Rate limiting**: `slowapi` on auth endpoints
- **Soft delete**: Critical data preserved via `is_deleted` flags
- **CORS**: Configurable via `BACKEND_CORS_ORIGINS`

---

## Configuration

See `config.py` — all settings loaded from environment variables via Pydantic:

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `sqlite:///./koshoof.db` | Database connection string |
| `JWT_SECRET_KEY` | (required) | HS256 signing key |
| `JWT_REFRESH_SECRET_KEY` | (required) | Refresh token signing key |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | 30 | Access token lifetime |
| `JWT_REFRESH_TOKEN_EXPIRE_DAYS` | 7 | Refresh token lifetime |
| `BACKEND_CORS_ORIGINS` | `["*"]` | Allowed CORS origins (JSON array) |
| `ENVIRONMENT` | `development` | `development` or `production` |
| `ADMIN_ACTIVATION_CODE` | — | Code to bootstrap first admin user |
