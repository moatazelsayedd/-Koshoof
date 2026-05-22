# Backend — Student Attendance System

> FastAPI backend with PostgreSQL, JWT authentication, and role-based access control.

---

## Quick Start

```bash
cd backend

# Create virtual environment
python -m venv .venv
.venv\Scripts\activate        # Windows
# source .venv/bin/activate   # macOS/Linux

# Install dependencies
pip install -r requirements.txt

# Configure environment
copy ..\.env.example .env
# Edit .env with your DATABASE_URL, SECRET_KEY, etc.

# Run migrations
alembic upgrade head

# Seed database
python seed.py

# Start server
uvicorn app.main:app --reload --port 8000
```

Server runs at `http://127.0.0.1:8000`. API docs at `/docs` (Swagger) and `/redoc`.

---

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Γ£à | — | PostgreSQL connection string (Supabase/Railway) |
| `SECRET_KEY` | Γ£à | — | JWT signing key |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `480` | JWT token lifetime (8 hours) |
| `CORS_ORIGINS` | No | `http://localhost:5174` | Comma-separated allowed origins |
| `RESEND_API_KEY` | Γ£à | — | Resend.com API key for emails |
| `EMAIL_SENDER` | No | `onboarding@resend.dev` | From address for emails |
| `FRONTEND_URL` | No | `http://localhost:5174` | Frontend URL for email links |

---

## Project Structure

```
backend/
├── app/
│   ├── main.py                # FastAPI app initialization
│   ├── config.py              # Pydantic Settings (env loading)
│   ├── database.py            # SQLAlchemy engine + SessionLocal
│   ├── dependencies.py        # get_current_user, RoleChecker
│   ├── core/
│   │   ├── security.py        # JWT create/decode, password hash/verify
│   │   └── image.py           # Secure image validator & Base64 processor
│   ├── models/                # 15 SQLAlchemy ORM models
│   ├── routers/               # 12 API routers
│   ├── schemas/               # Pydantic request/response schemas
│   └── services/              # Business logic
│       ├── email_service.py   # Resend.com email (5 templates)
│       ├── scheduler.py       # APScheduler nightly job
│       └── trust_engine.py    # GPS anti-fraud engine
├── alembic/                   # Database migrations
├── tests/
│   └── test_full_system.py    # 29 test cases
├── requirements.txt
└── .env
```

---

## Database Models

### `users`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| full_name | String | NOT NULL |
| email | String | UNIQUE, NOT NULL |
| hashed_password | String | NOT NULL |
| role | Enum(admin, instructor, ta, student) | NOT NULL |
| is_active | Boolean | DEFAULT true |
| photo_url | Text | Base64 encoded string |
| created_at | DateTime | server_default now() |

### `students`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| full_name | String | NOT NULL |
| student_code | String | UNIQUE, NOT NULL |
| card_uid | String | UNIQUE, nullable |
| email | String | UNIQUE, nullable |
| notification_email | String | nullable |
| year | Enum(First, Second, Third, Fourth) | nullable |
| bio | String | nullable |
| photo_url | Text | Base64 encoded string |
| registered_at | DateTime | server_default now() |
| created_at | DateTime | server_default now() |

### `courses`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| name | String | NOT NULL |
| code | String | UNIQUE, NOT NULL |
| semester | String | NOT NULL |
| year | Integer | NOT NULL |

### `course_assignments` (Doctor → Course)
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| user_id | UUID FK → users | NOT NULL |
| course_id | UUID FK → courses | NOT NULL |
| — | — | UNIQUE(user_id, course_id) |

### `student_courses` (Student → Course)
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| student_id | UUID FK → students | NOT NULL |
| course_id | UUID FK → courses | NOT NULL |
| — | — | UNIQUE(student_id, course_id) |

### `sessions`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| course_id | UUID FK → courses | NOT NULL |
| created_by | UUID FK → users | NOT NULL |
| hall_id | UUID FK → halls | nullable |
| session_name | String | NOT NULL |
| status | Enum(open, closed) | NOT NULL |
| opened_at | DateTime | server_default now() |
| closed_at | DateTime | nullable |
| expected_latitude | Float | nullable |
| expected_longitude | Float | nullable |
| location_radius_meters | Integer | DEFAULT 200 |

### `halls`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| name | String | NOT NULL |
| building | String | nullable |
| capacity | Integer | nullable |
| created_at | DateTime | server_default now() |

### `devices`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| device_id | String | UNIQUE, NOT NULL |
| hall_id | UUID FK → halls | NOT NULL |
| override_hall_id | UUID FK → halls | nullable |
| label | String | NOT NULL |
| device_secret_hash | String | NOT NULL |
| is_active | Boolean | DEFAULT true |
| registered_at | DateTime | server_default now() |
| last_seen_at | DateTime | nullable |

### `qr_tokens` (Persistent Dynamic QR)
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| session_id | UUID FK → sessions | NOT NULL |
| token | String | UNIQUE, NOT NULL, INDEXED |
| expires_at | DateTime | NOT NULL |
| created_at | DateTime | server_default now() |

### `attendance`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| student_id | UUID FK → students | NOT NULL |
| session_id | UUID FK → sessions | NOT NULL |
| status | Enum(present, absent, pending_verification) | NOT NULL |
| check_in_method | Enum(qr, rfid) | DEFAULT qr |
| recorded_at | DateTime | server_default now() |
| latitude | Float | nullable |
| longitude | Float | nullable |
| trust_score | Integer | DEFAULT 100 |
| location_verified | Boolean | DEFAULT false |
| verified_by | UUID FK → users | nullable |
| verification_reason | String | nullable |
| — | — | UNIQUE(student_id, session_id) |

### `attendance_flags`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| attendance_id | UUID FK → attendance | NOT NULL, CASCADE |
| rule_id | String | NOT NULL |
| confidence | Integer (0–100) | NOT NULL |
| evidence_json | JSON | nullable |
| flagged_at | DateTime | server_default now() |

### `scan_events`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| card_uid | String | NOT NULL |
| student_id | UUID FK → students | nullable |
| session_id | UUID FK → sessions | nullable |
| scanned_at | DateTime | server_default now() |
| result | Enum(valid, duplicate, unknown, no_session) | NOT NULL |

### `password_reset_tokens`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| user_id | UUID FK → users | NOT NULL |
| token | String | UNIQUE, NOT NULL |
| expires_at | DateTime | NOT NULL |
| used | Boolean | DEFAULT false |
| created_at | DateTime | server_default now() |

### `at_risk_alerts`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| student_id | UUID FK → students | NOT NULL |
| course_id | UUID FK → courses | NOT NULL |
| current_absences | Integer | NOT NULL |
| total_sessions | Integer | NOT NULL |
| projected_absences | Float | NOT NULL |
| absence_rate | Float | NOT NULL |
| alert_type | String | DEFAULT "predictive" |
| email_sent | Boolean | DEFAULT false |
| created_at | DateTime | server_default now() |

### `appeals`
| Column | Type | Constraints |
|--------|------|------------|
| id | UUID | PK |
| student_id | UUID FK → students | NOT NULL |
| session_id | UUID FK → sessions | NOT NULL |
| course_id | UUID FK → courses | NOT NULL |
| reason | Text | NOT NULL |
| document_url | String | nullable |
| status | Enum(pending, approved, rejected) | DEFAULT pending |
| instructor_response | Text | nullable |
| responded_at | DateTime | nullable |
| escalated_to_head | Boolean | DEFAULT false |
| escalated_at | DateTime | nullable |
| created_at | DateTime | server_default now() |

---

## API Endpoints Reference

### Auth (`/auth`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/auth/login` | None | JSON login → JWT token |
| `POST` | `/auth/token` | None | Form-data login (Swagger UI) |
| `POST` | `/auth/register` | Admin | Create user (admin/instructor/ta) |
| `POST` | `/auth/student-register` | None | Student self-registration |
| `GET` | `/auth/me` | JWT | Current user profile |
| `PUT` | `/auth/me` | JWT | Update current user |
| `POST` | `/auth/upload-photo` | JWT | Upload profile photo |
| `DELETE` | `/auth/photo` | JWT | Delete own photo |
| `GET` | `/auth/admin/stats` | Admin | System stats (students, courses, sessions, users) |
| `GET` | `/auth/instructors` | Admin | List all instructors/TAs |
| `DELETE` | `/auth/users/{user_id}` | Admin | Delete user (cannot delete admins) |
| `PUT` | `/auth/users/{user_id}/password` | Admin | Reset user password |
| `POST` | `/auth/forgot-password` | None | Request password reset email |
| `POST` | `/auth/reset-password` | None | Reset password with token |

### Students (`/students`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/students` | JWT | Create student |
| `GET` | `/students` | JWT | List students (`?search=` supported) |
| `GET` | `/students/me` | Student | Own profile with attendance stats |
| `PUT` | `/students/me` | Student | Update own info |
| `POST` | `/students/me/upload-photo` | Student | Upload own photo |
| `GET` | `/students/export` | JWT | Export to Excel with stats |
| `POST` | `/students/import` | JWT | Bulk import from .xlsx |
| `GET` | `/students/{id}/profile` | JWT | Full profile with analytics |
| `PUT` | `/students/{id}` | JWT | Update student |
| `DELETE` | `/students/{id}` | Admin | Delete student + all records |
| `POST` | `/students/{id}/upload-photo` | JWT | Upload student photo |
| `DELETE` | `/students/{id}/photo` | JWT | Delete student photo |
| `GET` | `/students/{id}/notification-email` | JWT | Get notification email |
| `PUT` | `/students/{id}/notification-email` | JWT | Update notification email |

### Courses (`/courses`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/courses` | Admin | Create course |
| `GET` | `/courses` | None | List courses (`?search=`, `?semester=`, `?year=`) |
| `GET` | `/courses/with-assignments` | Admin | Courses with assigned doctors |
| `GET` | `/courses/{id}` | None | Get single course |
| `PUT` | `/courses/{id}` | JWT | Update course |
| `DELETE` | `/courses/{id}` | JWT | Delete course |
| `POST` | `/courses/{id}/assignment` | Admin | Assign doctor |
| `DELETE` | `/courses/{id}/assignment/{user_id}` | Admin | Unassign doctor |
| `POST` | `/courses/enroll` | JWT | Enroll student |
| `DELETE` | `/courses/{id}/students/{student_id}` | Admin | Remove enrollment |

### Sessions (`/sessions`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/sessions` | JWT | Create session (with optional GPS coords) |
| `GET` | `/sessions` | JWT | List sessions (role-filtered) |
| `GET` | `/sessions/{id}` | JWT | Get session with course info |
| `PUT` | `/sessions/{id}/close` | JWT | Close session |
| `PUT` | `/sessions/{id}/reopen` | JWT | Reopen session |
| `GET` | `/sessions/{id}/qr` | JWT | Generate QR token |
| `GET` | `/sessions/{id}/attendance` | JWT | Attendance with flags + trust scores |
| `GET` | `/sessions/{id}/export` | JWT | Export attendance to Excel |
| `DELETE` | `/sessions/{id}` | Admin | Delete closed session |

### Attendance (`/attendance`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/attendance/check-in` | JWT | Manual check-in |
| `POST` | `/attendance/checkin` | None | QR-based check-in (public) |
| `GET` | `/attendance/student/{id}` | JWT | Student attendance history |
| `PUT` | `/attendance/{id}/verify` | Instructor+ | Approve/reject flagged record |
| `DELETE` | `/attendance/{sid}/{session_id}` | Admin | Delete record |

### Doctor (`/doctor`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/doctor/dashboard` | Instructor+ | Current doctor stats |
| `GET` | `/doctor/{id}` | Admin | Doctor profile by ID |
| `GET` | `/doctor/courses/{course_id}/students` | Instructor+ | Enrolled students |
| `POST` | `/doctor/courses` | Instructor | Create course (auto-assign) |
| `POST` | `/doctor/courses/{course_id}/enroll` | Instructor | Enroll student in own course |

### RFID

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/rfid/checkin` | Device Secret | ESP32 RFID check-in |
| `GET` | `/rfid/active-session` | None | Current open session |
| `POST` | `/admin/students/{id}/assign-rfid` | Admin | Assign RFID card |
| `DELETE` | `/admin/students/{id}/rfid` | Admin | Remove RFID card |
| `GET` | `/admin/students/unassigned-rfid` | Admin | Students without RFID |

### Halls (`/halls`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/halls` | JWT | List all halls |
| `POST` | `/halls` | Admin | Create a new hall |
| `PATCH` | `/halls/{id}` | Admin | Update a hall |
| `DELETE` | `/halls/{id}` | Admin | Delete a hall |

### Devices (`/devices`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/devices` | Admin | List all devices |
| `POST` | `/devices` | Admin | Register a new device |
| `PATCH` | `/devices/{id}` | Admin | Update a device |
| `PATCH` | `/devices/{id}/override-hall` | Admin | Temporarily override device hall |
| `DELETE` | `/devices/{id}` | Admin | Delete a device |

### Notifications (`/notifications`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/notifications/at-risk/{course_id}` | Instructor+ | At-risk students list |
| `POST` | `/notifications/absence-warning/{student_id}` | Instructor+ | Send individual warning |
| `POST` | `/notifications/absence-warning/bulk/{course_id}` | Instructor+ | Bulk warnings |

### Appeals (`/appeals`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/appeals/` | Student | Submit appeal |
| `GET` | `/appeals` | Instructor+ | Appeals for assigned courses |
| `GET` | `/appeals/my` | Student | Own appeals |
| `GET` | `/appeals/all` | Admin | All appeals |
| `PUT` | `/appeals/{id}/respond` | Instructor+ | Respond to appeal |

### Health

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/health` | None | `{ status: "ok", version: "1.0.0" }` |

---

## Services

### Email Service (`services/email_service.py`)
Sends branded Arabic RTL HTML emails via Resend.com SDK:
1. **Password reset** — tokenized link (1-hour expiry)
2. **Absence warning** — statistics table with remaining-before-limit
3. **Appeal status update** — approved/rejected with reason
4. **Predictive absence alert** — projected absences vs 25% limit
5. **Appeal escalation** — auto-sent to department head after 48h

### Scheduler (`services/scheduler.py`)
APScheduler cron job running at **23:00 Cairo time** daily:
- Iterates all student-course enrollments
- Calculates 4-week rolling absence rate
- Projects future absences for remaining sessions
- Sends predictive alerts when projected > 25% threshold
- 7-day deduplication (no repeat alerts)

### Trust Engine (`services/trust_engine.py`)
Rule-based anti-fraud scoring for QR check-ins:

| Rule | Penalty | Trigger |
|------|---------|---------|
| `GPS_OUT_OF_RANGE` | −30 pts | GPS > session radius (Haversine) |
| `NO_GPS_PROVIDED` | −20 pts | No GPS sent with check-in |
| `OUTSIDE_SESSION_TIME` | −15 pts | Check-in >15 min after open |
| `IMPOSSIBLE_VELOCITY` | −40 pts | 2 sessions within 10 min |

Score < 70 → `pending_verification`. Location failure → `absent`.

---

## Migrations

```bash
# Generate a new migration
alembic revision --autogenerate -m "describe change"

# Apply migrations
alembic upgrade head

# Rollback one step
alembic downgrade -1
```

---

## Testing

```bash
# Expected: 29/29 passing core tests.

---

## Concurrency & Scaling
The backend is designed for high-concurrency environments:
- **Persistent QR**: Tokens are stored in a dedicated table, allowing multiple workers (Gunicorn/Uvicorn) to share state safely.
- **Pessimistic Locking**: The check-in process utilizes `SELECT FOR UPDATE` on the QR token record to prevent race conditions during sub-second simultaneous requests.
- **Security Hardened Uploads**: Implemented 2MB file size limits and mandatory **Deep Content Inspection** via `Pillow`. The backend verifies the magic-byte signatures of all uploads to prevent "Unrestricted File Upload" attacks.
- **Stress Tested**: Verified with `backend/tests/stress_test_qr.py` firing 100+ concurrent requests.
```

Requires a `TEST_DATABASE_URL` in `.env` pointing to a separate test database.

---

© 2026 Faculty of Computers and Information, Tanta University.
