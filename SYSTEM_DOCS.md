# AttendAI — نظام حضور وتقارير المدرس الخصوصي
## System Documentation v1.0

---

### 1. SYSTEM OVERVIEW

AttendAI is a **desktop application** for private teachers and small educational institutions to manage student attendance, grades, fees, quizzes, appeals, and communication via Telegram. It runs entirely locally on Windows with no cloud backend.

**Target Users:**
| Role | Description |
|------|-------------|
| **Admin** | Full system control — manages users, courses, students, teachers, TAs |
| **Teacher** (Doctor) | Creates sessions, marks attendance, manages courses, views analytics |
| **TA** (Teaching Assistant) | Helps with check-in, views assigned courses; limited write access |
| **Student** | Views own attendance history, grades, fees, submits appeals, checks in via QR |

**Tech Stack:**
| Layer | Technology |
|-------|-----------|
| Desktop Shell | Electron 31.x |
| Frontend | React 18 + TypeScript + Vite 5 |
| Backend | Python 3 + FastAPI |
| Database | SQLite (via SQLAlchemy) |
| Authentication | JWT (access + refresh tokens) |
| Licensing | Custom server on HuggingFace Spaces |
| QR Check-in | Ephemeral tokens + GPS Haversine validation |
| Notifications | Telegram Bot API |
| Build (Backend) | PyInstaller (single .exe) |
| Build (Desktop) | electron-builder (NSIS installer) |

**Key Differentiators:**
- **Fully offline-capable** (48h grace period after last heartbeat)
- **QR + GPS anti-fraud** — students check in via QR code with location verification
- **Trust engine** — flags suspicious check-ins for teacher review
- **Smart check-in** — students in different groups can attend as makeup/extra
- **Telegram integration** — attendance, grades, fees, password reset notifications
- **RTL-first** — Arabic interface designed for Egyptian educational context
- **Licensing-gated features** — scales from free trial to full plan

---

### 2. ARCHITECTURE

```
 ┌─────────────────────────────────────────────────────┐
 │                   Electron Window                    │
 │  ┌─────────────────────────────────────────────────┐ │
 │  │              React Frontend (SPA)                │ │
 │  │  file:// frontend/dist/index.html               │ │
 │  └──────────────┬──────────────────────┬──────────┘ │
 │                 │ HTTP (fetch)         │ HTTPS :5000 │
 │                 ▼                      ▼             │
 │  ┌────────────────────────┐  ┌──────────────────┐   │
 │  │  FastAPI Backend       │  │  Mobile Check-in  │   │
 │  │  127.0.0.1:{dynamic}  │  │  HTTPS Gateway    │   │
 │  │  (PyInstaller EXE)    │  │  Proxy /api → BE  │   │
 │  └──────────┬─────────────┘  └──────────────────┘   │
 │             │ SQLite                                │
 │             ▼                                       │
 │  ┌──────────────────────┐                           │
 │  │  SQLite Database     │                           │
 │  │  %APPDATA%\AttendAI\ │                           │
 │  │  attendai.db         │                           │
 │  └──────────────────────┘                           │
 └─────────────────────────────────────────────────────┘
          │
          │ HTTPS (licensing heartbeat)
          ▼
 ┌──────────────────────────┐
 │  Licensing Server (HF)   │
 │  hf.space (Python Flask) │
 └──────────────────────────┘
```

**Port Allocation:**
| Service | Port | Note |
|---------|------|------|
| Frontend HTTPS | 5000 (dynamic) | Serves SPA + proxies `/api` to backend |
| Backend HTTP | 8700+ (dynamic) | `findFreePort` scans upward from 8700 |
| Vite Dev Server | 5173 | Development only |

**Data Flow — QR Check-in:**
1. Teacher opens session → frontend calls `GET /sessions/{id}/qr`
2. Backend generates ephemeral QR token (5-min expiry), stores in `qr_tokens`
3. Frontend renders QR code with embedded token
4. Student scans QR → opens `https://{local-ip}:5000/checkin?token=...`
5. CheckInPage reads token from URL, shows student code input
6. Student enters code → `POST /attendance/checkin` with `{student_code, qr_token, gps}`
7. Backend validates token, runs GPS Haversine check + trust engine
8. Attendance record created; Telegram notification sent
9. Student sees result (valid/duplicate/pending/absent_gps)

**Data Flow — Manual Check-in:**
1. Teacher opens session → marks attendance from ManualCheckin page
2. Teacher selects students → `POST /attendance/manual` for each
3. Backend validates session is open, student enrolled, no duplicate
4. Records attendance as `manual_by_doctor` with high trust
5. Session close → `PUT /sessions/{id}/close` marks all unmarked students as auto-absent
6. Auto-absence sends Telegram notifications

---

### 3. STARTUP SEQUENCE

```
Electron starts
  │
  ├─ 1. app.whenReady()
  │      ├─ initLogger() — creates launch.log in userData
  │      ├─ checkForMandatoryUpdate() — fetches version.json from GitHub
  │      │     └─ if newer → force download (app quits)
  │      ├─ CSP interceptor registered
  │      └─ Permission handlers (geolocation auto-grant)
  │
  ├─ 2. checkLicense()
  │      ├─ No token → showActivationWindow() (wait for user input)
  │      ├─ Token expired/tampered → attemptRefresh()
  │      │     ├─ Success → continue
  │      │     └─ Fail → offline_blocked / activate
  │      ├─ Valid token → send heartbeat to licensing server
  │      │     ├─ Heartbeat OK → writeFeaturesFile() with server features
  │      │     ├─ Network error, grace available → continue with warning
  │      │     └─ Network error, no grace → offline_blocked / activate
  │      └─ Returns: ok | grace | activate | offline_blocked | suspended
  │
  ├─ 3. (Grace only) Show offline warning dialog
  │
  ├─ 4. launchBackend()
  │      ├─ findFreePort(8700) → dynamic port
  │      ├─ getOrCreateSecretKey() → persistent 512-bit key
  │      ├─ DEV mode → spawn("python", "run.py", --port)
  │      ├─ PROD mode → spawn("attendai_backend.exe", --port)
  │      ├─ env: PORT, SECRET_KEY, ATTENDAI_FEATURES_PATH, UPLOAD_PROFILES_DIR
  │      └─ waitForBackend() → polls /health every 1s (max 60 attempts)
  │
  ├─ 5. startFrontendHttpsServer()
  │      ├─ Loads cert.pem + key.pem from electron/certs/
  │      ├─ findFreePort(5000) → HTTPS port
  │      ├─ Serves frontend/dist as static files
  │      └─ Proxies /api/* → http://127.0.0.1:{backendPort}
  │
  ├─ 6. createWindow()
  │      ├─ BrowserWindow 1280x800, title "AttendAI — نظام حضور الطلاب"
  │      ├─ loadFile(frontend/dist/index.html)
  │      └─ ready-to-show → window.show()
  │
  └─ 7. startHeartbeat() — every 6 hours
```

---

### 4. DATABASE SCHEMA

Database: SQLite at `%APPDATA%\AttendAI\attendai.db`

#### users
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| full_name | String | NOT NULL |
| email | String | UNIQUE, indexed, NOT NULL |
| hashed_password | String | NOT NULL (bcrypt) |
| role | String(50) | `admin`, `teacher`, `ta`, `student` |
| is_active | Boolean | Default TRUE |
| photo_url | Text | Base64 JPEG, nullable |
| bio | String | Nullable |
| created_at | DateTime | Server default now() |
| updated_at | DateTime | On update now() |

#### students
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| full_name | String | NOT NULL |
| student_code | String | UNIQUE, indexed, NOT NULL |
| email | String | UNIQUE, nullable, indexed |
| notification_email | String | Nullable |
| year | Enum | `first`, `second`, `third`, `fourth` |
| bio | String | Nullable |
| photo_url | Text | Base64 JPEG, nullable |
| student_phone | String(20) | UNIQUE, indexed, normalized `20XXXXXXXXXX` |
| parent_phone | String(20) | Indexed, nullable |
| password_hash | String(255) | Nullable (bcrypt, set on activation) |
| is_account_activated | Boolean | Default FALSE |
| student_telegram_chat_id | String | Nullable |
| parent_telegram_chat_id | String | Nullable |
| telegram_student_id | BigInteger | UNIQUE, nullable |
| telegram_parent_id | BigInteger | Indexed, nullable |
| is_deleted | Boolean | Default FALSE (soft delete) |
| registered_at | DateTime | Server default now() |
| created_at | DateTime | Server default now() |
| updated_at | DateTime | On update now() |

#### courses
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| name | String | NOT NULL |
| code | String | UNIQUE, indexed, NOT NULL |
| semester | String | NOT NULL |
| year | Integer | NOT NULL |
| is_deleted | Boolean | Default FALSE |
| created_by | String(36) | FK → users.id |
| updated_by | String(36) | FK → users.id |
| created_at | DateTime | Server default now() |
| updated_at | DateTime | On update now() |

#### course_assignments
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| user_id | String(36) | FK → users.id, NOT NULL |
| course_id | String(36) | FK → courses.id, NOT NULL |
| UNIQUE | (user_id, course_id) | One assignment per doctor per course |

#### student_courses
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| student_id | String(36) | FK → students.id (RESTRICT on delete) |
| course_id | String(36) | FK → courses.id |
| UNIQUE | (student_id, course_id) | One enrollment per student per course |

#### sessions
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| course_id | String(36) | FK → courses.id, NOT NULL |
| group_id | String(36) | FK → groups.id, nullable |
| created_by | String(36) | FK → users.id, NOT NULL |
| updated_by | String(36) | FK → users.id, nullable |
| session_name | String | NOT NULL |
| status | Enum | `open`, `closed` (default: open) |
| opened_at | DateTime | Server default now() |
| closed_at | DateTime | Nullable |
| expected_latitude | Float | GPS check-in anchor, nullable |
| expected_longitude | Float | GPS check-in anchor, nullable |
| location_anchor_accuracy_meters | Float | Nullable |
| location_radius_meters | Integer | Default 200m |
| created_at | DateTime | Server default now() |
| updated_at | DateTime | On update now() |

#### attendance
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| student_id | String(36) | FK → students.id (RESTRICT on delete) |
| session_id | String(36) | FK → sessions.id |
| status | Enum | `present`, `absent`, `pending_verification` |
| check_in_method | Enum | `qr`, `manual`, `manual_by_doctor`, `auto` |
| recorded_at | DateTime | Server default now() |
| latitude | Float | GPS, nullable |
| longitude | Float | GPS, nullable |
| checkin_accuracy_meters | Float | Nullable |
| trust_score | Integer | Default 100 (0-100) |
| location_verified | Boolean | Default FALSE |
| attendance_type | String | `present`, `makeup`, `extra`, `auto_absent` |
| original_group_id | String(36) | FK → groups.id, nullable |
| verified_by | String(36) | FK → users.id, nullable |
| verification_reason | String | Nullable |
| device_fingerprint | String | Nullable |
| created_by | String(36) | FK → users.id, nullable |
| updated_by | String(36) | FK → users.id, nullable |
| UNIQUE | (student_id, session_id) | One record per student per session |

#### attendance_flags
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| attendance_id | String(36) | FK → attendance.id (CASCADE delete) |
| rule_id | String | e.g. `GPS_OUT_OF_RANGE`, `NO_GPS_PROVIDED` |
| confidence | Integer | 0-100 |
| evidence_json | JSON | Details of what triggered the flag |
| flagged_at | DateTime | Server default now() |

#### appeals
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| student_id | String(36) | FK → students.id |
| session_id | String(36) | FK → sessions.id |
| course_id | String(36) | FK → courses.id |
| appeal_type | Enum | `absence`, `other` |
| reason | Text | NOT NULL |
| proof_url | String | Nullable |
| status | Enum | `pending`, `approved`, `rejected` |
| instructor_reason | Text | Nullable |
| responded_at | DateTime | Nullable |
| responded_by | String(36) | FK → users.id, nullable |
| is_deleted | Boolean | Default FALSE |
| created_at | DateTime | Server default now() |
| updated_at | DateTime | On update now() |

#### grades
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| student_id | String(36) | FK → students.id (SET NULL on delete) |
| course_id | String(36) | FK → courses.id |
| type | Enum | `quiz`, `exam` |
| title | String | NOT NULL |
| score | Numeric(10,2) | NOT NULL |
| max_score | Numeric(10,2) | NOT NULL |
| is_deleted | Boolean | Default FALSE (soft delete) |
| created_by | String(36) | FK → users.id |
| updated_by | String(36) | FK → users.id |
| created_at | DateTime | Server default now() |
| updated_at | DateTime | On update now() |

#### quizzes
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| name | String(255) | NOT NULL |
| course_id | String(36) | FK → courses.id, indexed |
| date | Date | NOT NULL |
| max_grade | Numeric(5,2) | NOT NULL |
| created_by | String(36) | FK → users.id |
| created_at | DateTime | Server default now() |

#### quiz_import_sessions
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| quiz_id | String(36) | FK → quizzes.id (CASCADE) |
| session_id | String(36) | FK → sessions.id |
| imported_at | DateTime | Server default now() |
| UNIQUE | (quiz_id, session_id) | |

#### quiz_participants
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| quiz_id | String(36) | FK → quizzes.id (CASCADE) |
| student_id | String(36) | FK → students.id (RESTRICT) |
| grade | Numeric(5,2) | Nullable |
| status | Enum | `pending`, `graded`, `absent`, `excused` |
| graded_at | DateTime | Nullable |
| imported_attendance_status | String(50) | Nullable |
| created_at | DateTime | Server default now() |
| UNIQUE | (quiz_id, student_id) | |

#### fees
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| student_id | String(36) | FK → students.id (SET NULL) |
| course_id | String(36) | FK → courses.id, nullable |
| due_date | Date | NOT NULL |
| amount | Numeric(12,2) | NOT NULL |
| label | String | e.g. "April 2026 Tuition", nullable |
| is_paid | Boolean | Default FALSE |
| paid_at | DateTime | Nullable |
| confirmed_at | DateTime | Nullable |
| confirmed_by | String(36) | FK → users.id |
| registered_by | String(36) | FK → users.id (legacy) |
| is_deleted | Boolean | Default FALSE |
| created_by | String(36) | FK → users.id |
| updated_by | String(36) | FK → users.id |
| created_at | DateTime | Server default now() |
| updated_at | DateTime | On update now() |

#### groups
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| name | String | NOT NULL |
| subject_id | String(36) | FK → courses.id |
| schedule | String | Nullable |
| max_students | Integer | Default 0 (unlimited) |
| created_at | DateTime | Server default now() |
| updated_at | DateTime | On update now() |

#### student_group_enrollments
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| student_id | String(36) | FK → students.id (RESTRICT) |
| group_id | String(36) | FK → groups.id |
| subject_id | String(36) | FK → courses.id |
| enrolled_at | DateTime | Server default now() |
| UNIQUE | (student_id, subject_id) | One group per subject per student |

#### qr_tokens
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| session_id | String(36) | FK → sessions.id, indexed |
| token | String | UNIQUE, indexed, NOT NULL |
| created_at | DateTime | Server default now() |
| expires_at | DateTime | NOT NULL (5 min default) |
| is_used | Boolean | Default FALSE |

#### refresh_tokens
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key, indexed |
| user_id | String(36) | FK → users.id (CASCADE) |
| token_hash | String | UNIQUE, indexed, SHA-256 hash |
| expires_at | DateTime | NOT NULL (30 days) |
| is_revoked | Boolean | Default FALSE |
| created_at | DateTime | Default now() |

#### password_reset_tokens
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| user_id | String(36) | FK → users.id |
| token | String | UNIQUE, indexed |
| expires_at | DateTime | NOT NULL (1 hour) |
| used | Boolean | Default FALSE |
| created_at | DateTime | Server default now() |

#### telegram_config
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| bot_token | String | NOT NULL (stored plaintext) |
| bot_username | String | Nullable |
| is_active | Boolean | Default TRUE |
| created_at | DateTime | Server default now() |
| updated_at | DateTime | On update now() |

#### telegram_links
| Field | Type | Notes |
|-------|------|-------|
| id | String(36) | UUID primary key |
| student_id | String(36) | FK → students.id |
| linked_role | Enum | `student`, `parent` |
| link_code | String | UNIQUE, indexed (e.g. `TG-STUDENT-XXXX`) |
| chat_id | String | Filled on /start, nullable |
| linked_at | DateTime | Nullable |
| is_active | Boolean | Default TRUE |
| created_at | DateTime | Server default now() |

#### seed_versions
| Field | Type | Notes |
|-------|------|-------|
| id | Integer | Auto-increment primary key |
| step | String(100) | UNIQUE, NOT NULL |
| seeded_at | DateTime | Server default now() |

---

### 5. API ENDPOINTS

All endpoints are served under `http://127.0.0.1:{port}`. The Electron HTTPS gateway on `:5000` proxies `/api/*` → backend stripping the `/api` prefix.

#### /health
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /health | No | - | Health check + version |

#### /features
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /features | No | - | Return active license features |

#### /auth
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| POST | /auth/login | No | - | Login by email/phone + password |
| POST | /auth/token | No | - | Form login (Swagger OAuth2) |
| POST | /auth/refresh | No | - | Silent refresh access token |
| POST | /auth/logout | Bearer | All | Revoke refresh token |
| POST | /auth/activate | No | - | Student first-time account activation |
| POST | /auth/register | Bearer | admin,teacher | Create new user (admin/teacher/TA) |
| POST | /auth/upload-photo | Bearer | All | Upload profile photo (base64 in DB) |
| GET | /auth/me | Bearer | All | Get current user profile |
| PUT | /auth/me | Bearer | All | Update current user profile |
| DELETE | /auth/photo | Bearer | All | Delete profile photo |
| GET | /auth/admin/stats | Bearer | admin,teacher | System-wide statistics |
| GET | /auth/users | Bearer | admin,teacher | List all users |
| GET | /auth/instructors | Bearer | admin,teacher,ta | List teachers + TAs |
| PUT | /auth/users/{id}/deactivate | Bearer | admin,teacher | Deactivate user account |
| DELETE | /auth/users/{id} | Bearer | admin,teacher | Delete user account |
| PUT | /auth/users/{id}/password | Bearer | admin,teacher | Admin password reset |
| POST | /auth/forgot-password | No | - | Request password reset via Telegram |
| POST | /auth/reset-password | No | - | Validate token + set new password |

#### /students
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| POST | /students | Bearer | admin,teacher | Add a new student |
| GET | /students | Bearer | All | List students (?search= filter) |
| GET | /students/search | Bearer | admin,teacher,ta | Search students by name |
| GET | /students/export | Bearer | All | Export students to Excel |
| POST | /students/import | Bearer | admin,teacher | Bulk import from Excel |
| GET | /students/me | Bearer | student | Get own student profile |
| PUT | /students/me | Bearer | student | Update own profile |
| POST | /students/me/upload-photo | Bearer | student | Upload own photo |
| GET | /students/{id}/profile | Bearer | All | Get student full profile + analytics |
| PUT | /students/{id} | Bearer | admin,teacher,ta | Update student |
| PATCH | /students/{id} | Bearer | admin,teacher,ta | Partial update (alias) |
| POST | /students/{id}/upload-photo | Bearer | admin,teacher,ta | Upload student photo |
| DELETE | /students/{id}/photo | Bearer | admin,teacher,ta | Delete student photo |
| DELETE | /students/all | Bearer | admin,teacher | Delete ALL students |
| DELETE | /students/bulk | Bearer | admin,teacher | Bulk delete students by ID |
| DELETE | /students/{id} | Bearer | admin,teacher | Delete student |

#### /courses
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| POST | /courses | Bearer | admin,teacher | Create course |
| GET | /courses | Bearer | All | List courses (?search,?semester,?year) |
| GET | /courses/with-assignments | Bearer | admin,teacher,ta | Courses with assigned doctors |
| GET | /courses/{id} | Bearer | All | Get single course |
| PUT | /courses/{id} | Bearer | admin,teacher | Update course |
| DELETE | /courses/{id} | Bearer | admin,teacher | Delete course |
| GET | /courses/{id}/students | Bearer | All | List students in course |
| POST | /courses/{id}/assignment | Bearer | admin,teacher | Assign doctor to course |
| DELETE | /courses/{id}/assignment/{user_id} | Bearer | admin,teacher | Unassign doctor |
| POST | /courses/enroll | Bearer | admin,teacher,ta | Enroll student in course |
| POST | /courses/enroll/bulk | Bearer | admin,teacher,ta | Bulk enroll students |
| DELETE | /courses/{id}/students/{student_id} | Bearer | admin,teacher,ta | Remove student from course |

#### /sessions
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| POST | /sessions | Bearer | admin,teacher,ta | Create session |
| GET | /sessions | Bearer | All | List sessions (?course_id=) |
| GET | /sessions/{id} | Bearer | All | Get session |
| PUT | /sessions/{id}/close | Bearer | All | Close session (auto-absence) |
| PUT | /sessions/{id}/reopen | Bearer | All | Reopen closed session |
| GET | /sessions/{id}/qr | Bearer | All | Generate QR code token |
| GET | /sessions/{id}/attendance | Bearer | All | Get session attendance records |
| GET | /sessions/{id}/attendance-summary | Bearer | All | Attendance summary stats |
| GET | /sessions/{id}/export | Bearer | All | Export attendance to Excel |
| DELETE | /sessions/{id} | Bearer | admin,teacher,ta | Delete session |

#### /attendance
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /attendance | Bearer | All | List attendance records |
| POST | /attendance/check-in | Bearer | All | Record attendance (manual) |
| POST | /attendance/checkin | No | - | QR-based student check-in (public) |
| POST | /attendance/manual | Bearer | admin,teacher,ta | Manual check-in by doctor |
| PUT | /attendance/{id}/verify | Bearer | admin,teacher,ta | Approve/reject flagged attendance |
| DELETE | /attendance/{student_id}/{session_id} | Bearer | admin,teacher,ta | Remove attendance record |

#### /teacher
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /teacher/dashboard | Bearer | admin,teacher,ta | Teacher dashboard with stats |
| GET | /teacher/tas | Bearer | admin,teacher,ta | List all TAs |
| GET | /teacher/courses/{id}/students | Bearer | admin,teacher,ta | Course students list |
| POST | /teacher/courses | Bearer | admin,teacher,ta | Create course (auto-assign) |
| POST | /teacher/courses/{id}/enroll | Bearer | admin,teacher,ta | Enroll student |
| POST | /teacher/courses/{id}/assign-ta | Bearer | admin,teacher,ta | Assign TA to course |
| DELETE | /teacher/courses/{id}/assignments/{user_id} | Bearer | admin,teacher,ta | Remove assignment |

#### /appeals
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| POST | /appeals | Bearer | student | Submit absence appeal |
| GET | /appeals | Bearer | admin,teacher,ta | List appeals (?status,?course_id) |
| GET | /appeals/my | Bearer | student | Get own appeals |
| GET | /appeals/all | Bearer | admin,teacher | All appeals (admin) |
| GET | /appeals/eligible-sessions/{course_id} | Bearer | student | Sessions eligible for appeal |
| PUT | /appeals/{id}/respond | Bearer | admin,teacher,ta | Respond to appeal |

#### /grades
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /grades | Bearer | admin,teacher,ta | List grades (?course_id,?student_id,?student_name) |
| GET | /grades/student/{student_id} | Bearer | All | Get student's grades |
| POST | /grades | Bearer | admin,teacher,ta | Create grade |
| PUT | /grades/{id} | Bearer | admin,teacher,ta | Update grade |
| DELETE | /grades/{id} | Bearer | admin,teacher,ta | Soft-delete grade |

#### /quizzes
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /quizzes/my | Bearer | student | Get own quizzes |
| POST | /quizzes | Bearer | admin,teacher,ta | Create quiz |
| GET | /quizzes | Bearer | admin,teacher,ta | List quizzes |
| GET | /quizzes/{id} | Bearer | admin,teacher,ta | Get quiz |
| POST | /quizzes/{id}/import-sessions | Bearer | admin,teacher,ta | Import attendance sessions |
| GET | /quizzes/{id}/participants | Bearer | admin,teacher,ta | Get quiz participants |
| PATCH | /quizzes/{id}/grades | Bearer | admin,teacher,ta | Batch update quiz grades |
| GET | /quizzes/{id}/available-sessions | Bearer | admin,teacher,ta | Available sessions for import |

#### /fees
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /fees | Bearer | All | List fees |
| GET | /fees/student/{student_id} | Bearer | All | Get student's fees |
| POST | /fees | Bearer | admin,teacher,ta | Create fee |
| PUT | /fees/{id} | Bearer | admin,teacher,ta | Update fee |
| PUT | /fees/{id}/pay | Bearer | admin,teacher,ta | Mark fee as paid |
| POST | /fees/generate-monthly | Bearer | admin,teacher,ta | Generate monthly fees for all |
| POST | /fees/{id}/remind | Bearer | admin,teacher,ta | Send fee reminder via Telegram |
| DELETE | /fees/{id} | Bearer | admin,teacher,ta | Soft-delete fee |

#### /telegram
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /telegram/config | Bearer | teacher | Get bot config |
| POST | /telegram/config | Bearer | teacher | Save/update bot token |
| POST | /telegram/test | Bearer | teacher | Send test message |
| POST | /telegram/students/{id}/generate-link | Bearer | All | Generate linking codes |
| POST | /telegram/link | No | - | Bot webhook: link chat to student |
| POST | /telegram/unlink | Bearer | All | Unlink Telegram from student |
| POST | /telegram/unlink-chat | Bearer | teacher | Unlink chat_id from all records |

#### /analytics
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /analytics/financial | Bearer | admin,teacher,ta | Financial analytics (?month=) |
| GET | /analytics/attendance | Bearer | admin,teacher,ta | Attendance analytics (?month=) |

#### /groups
| Method | Path | Auth | Roles | Description |
|--------|------|------|-------|-------------|
| GET | /groups | Bearer | admin,teacher,ta | List groups (?subject_id=) |
| POST | /groups | Bearer | admin,teacher | Create group |
| GET | /groups/{id}/students | Bearer | admin,teacher,ta | List students in group |
| POST | /groups/{id}/enroll | Bearer | admin,teacher | Enroll student in group |
| DELETE | /groups/{id}/students/{student_id} | Bearer | admin,teacher | Remove student from group |

---

### 6. FRONTEND PAGES & ROUTES

| Route | Component | Roles | Description |
|-------|-----------|-------|-------------|
| `/` | LandingPage | Public | Marketing/landing page |
| `/login` | LoginPage | Public | Authentication form |
| `/activate` | ActivatePage | Public | Student account activation |
| `/forgot-password` | ForgotPasswordPage | Public | Request password reset |
| `/reset-password` | ResetPasswordPage | Public | Reset password with token |
| `/dashboard` | DashboardPage | admin,teacher,ta | Main dashboard with teacher stats |
| `/students` | StudentsPage | admin,teacher,ta | Student list + CRUD |
| `/students/:id` | StudentProfilePage | admin,teacher,ta | Student detail + attendance history |
| `/groups` | GroupsPage | admin,teacher,ta | Group management |
| `/courses` | CoursesPage | admin,teacher,ta | Course management |
| `/sessions` | SessionsPage | admin,teacher,ta | Session list |
| `/sessions/:id` | SessionDetailsPage | admin,teacher,ta | Session detail + QR + attendance |
| `/sessions/:id/qr` | SessionDetailsPage | admin,teacher,ta | QR code display for session |
| `/exams` | ExamsPage | admin,teacher,ta | Quiz management (feature: quizzes) |
| `/analytics` | AnalyticsPage | admin,teacher,ta | Financial + attendance analytics |
| `/users` | UsersPage | teacher | User management (teacher-only) |
| `/telegram` | TelegramPage | teacher | Telegram bot config (feature: telegram_bot) |
| `/manual-checkin` | ManualCheckinPage | admin,teacher,ta | Manual attendance check-in (feature: manual_checkin) |
| `/attendance` | AttendancePage | All | Attendance records view |
| `/appeals` | AppealsPage | All | Appeals management (feature: appeals) |
| `/grades` | GradesPage | All | Grade entry/view (feature: grades) |
| `/fees` | FeesPage | All | Fee management (feature: fees) |
| `/profile` | ProfilePage | admin,teacher,ta | User profile settings |
| `/student-portal` | StudentDashboardPage | student | Student dashboard |
| `/student/profile` | StudentProfileView | student | Student public profile view |
| `/student/me` | StudentSelfProfile | student | Self profile editor |
| `/student/settings` | StudentSettings | student | Account settings |
| `/checkin` | CheckInPage | Public | QR code check-in page |

---

### 7. FEATURE FLAGS

Features are loaded from `attendai_features.json` (written by Electron after license heartbeat) or fallback to defaults. Controlled by the licensing server.

| Feature Key | Description | Default | Dev |
|-------------|-------------|---------|-----|
| `mobile_checkin` | Phone/QR mobile check-in | True | True |
| `qr_checkin` | QR code attendance scanning | True | True |
| `manual_checkin` | Manual roll call by doctor | False | True |
| `offline_mode` | Allow offline operation beyond grace | False | True |
| `reports_export` | Excel/PDF export of reports | False | True |
| `advanced_analytics` | Detailed analytics dashboard | False | True |
| `custom_branding` | Custom logo/branding | False | True |
| `api_access` | External API access | False | True |
| `whatsapp_notifications` | WhatsApp notification channel | False | True |
| `multiple_locations` | Multi-location support | False | True |
| `face_registration_app` | Face registration app | False | True |
| `smart_scheduler` | AI-assisted scheduling | False | True |
| `telegram_notifications` | Telegram notification channel | False | True |
| `appeals` | Student absence appeals system | False | True |
| `grades` | Grade entry and management | False | True |
| `quizzes` | Quiz creation and grading | False | True |
| `fees` | Fee/tuition management | False | True |
| `telegram_bot` | Telegram bot integration | False | True |
| `gps_validation` | GPS location check for check-in | True | True |
| `trust_engine` | Trust score evaluation for check-ins | True | True |

**Integer Limits:**
| Limit Key | Description | Default | Dev |
|-----------|-------------|---------|-----|
| `max_students` | Maximum students allowed | 50 | 999999 |
| `max_teachers` | Maximum teachers allowed | 5 | 999999 |
| `max_devices` | Maximum registered devices | 1 | 999999 |
| `max_classes` | Maximum courses allowed | 5 | 999999 |
| `max_sessions_per_day` | Max sessions per day | 50 | 999999 |

---

### 8. ROLES & PERMISSIONS

| Action | admin | teacher | ta | student |
|--------|-------|---------|----|---------|
| View dashboard | ✅ | ✅ | ✅ | ✅ |
| View own attendance | ✅ | ✅ | ✅ | ✅ |
| Add student | ✅ | ✅ | ❌ | ❌ |
| Edit student | ✅ | ✅ | ✅ | ❌ |
| Delete student | ✅ | ✅ | ❌ | ❌ |
| Import students (Excel) | ✅ | ✅ | ❌ | ❌ |
| Export students (Excel) | ✅ | ✅ | ✅ | ❌ |
| Create course | ✅ | ✅ | ❌ | ❌ |
| Edit course | ✅ | ✅ | ❌ | ❌ |
| Delete course | ✅ | ✅ | ❌ | ❌ |
| Assign doctor to course | ✅ | ✅ | ❌ | ❌ |
| Enroll student in course | ✅ | ✅ | ✅* | ❌ |
| Create session | ✅ | ✅ | ✅* | ❌ |
| Close/reopen session | ✅ | ✅ | ✅* | ❌ |
| Manual check-in | ✅ | ✅ | ✅ | ❌ |
| QR check-in (as student) | ❌ | ❌ | ❌ | ✅ |
| Verify flagged attendance | ✅ | ✅ | ✅ | ❌ |
| Create/edit grade | ✅ | ✅ | ✅ | ❌ |
| View grades | ✅ | ✅ | ✅ | ✅(own) |
| Create/edit quiz | ✅ | ✅ | ✅ | ❌ |
| Create fee | ✅ | ✅ | ✅ | ❌ |
| Mark fee as paid | ✅ | ✅ | ✅ | ❌ |
| View fees | ✅ | ✅ | ✅ | ✅(own) |
| Manage Telegram bot | ❌ | ✅ | ❌ | ❌ |
| Manage users | ✅ | ✅ | ❌ | ❌ |
| Submit appeal | ❌ | ❌ | ❌ | ✅ |
| Respond to appeal | ✅ | ✅ | ✅* | ❌ |
| View analytics | ✅ | ✅ | ✅ | ❌ |
| Create group | ✅ | ✅ | ❌ | ❌ |
| Enroll in group | ✅ | ✅ | ❌ | ❌ |
| Delete own profile photo | ✅ | ✅ | ✅ | ✅ |
| Reset other's password | ✅ | ✅ | ❌ | ❌ |
| Deactivate user | ✅ | ✅ | ❌ | ❌ |

✅* = Only for courses they are assigned to.

Role hierarchy: `admin` > `teacher` > `ta` > `student`

---

### 9. FILE STRUCTURE

```
Attend_Ai_EXE/
├── electron/                      # Electron main process + build config
│   ├── main.js                    # App lifecycle, backend spawn, licensing
│   ├── updater.js                 # Mandatory auto-updater (GitHub version.json)
│   ├── preload.js                 # Electron preload script
│   ├── activation.html            # License activation window UI
│   ├── activation-preload.js      # Activation window preload
│   ├── package.json               # Electron deps + electron-builder config
│   ├── assets/                    # Icons, images
│   └── certs/                     # HTTPS cert.pem + key.pem (self-signed)
│
├── backend/                       # FastAPI Python backend
│   ├── attendai_backend.spec      # PyInstaller spec file
│   ├── run.py                     # Backend entry point (argparse --port)
│   ├── requirements.txt           # Python dependencies
│   ├── alembic/                   # DB migration files
│   ├── alembic.ini                # Alembic config
│   └── app/
│       ├── __init__.py
│       ├── main.py                # FastAPI app, lifespan, middleware, routers
│       ├── config.py              # Pydantic BaseSettings
│       ├── database.py            # SQLAlchemy engine + session, AppData SQLite path
│       ├── db_schema.py           # SQLite column sync utilities
│       ├── storage.py             # Profile photo storage path resolution
│       ├── dependencies.py        # Auth deps, role checkers, feature guards
│       ├── features.py            # Feature flag loader (core/features.py alias)
│       ├── models/                # SQLAlchemy ORM models
│       │   ├── __init__.py        # Model imports (order matters for FKs)
│       │   ├── user.py            # User + UserRole enum
│       │   ├── student.py         # Student + StudentYear enum
│       │   ├── course.py          # Course
│       │   ├── course_assignment.py # CourseAssignment + StudentCourse (join tables)
│       │   ├── session.py         # Session + SessionStatus enum
│       │   ├── attendance.py      # Attendance + AttendanceStatus + CheckInMethod
│       │   ├── attendance_flag.py # AttendanceFlag (trust engine flags)
│       │   ├── appeal.py          # Appeal + AppealStatus + AppealType
│       │   ├── grade.py           # Grade + GradeType enum
│       │   ├── quiz.py            # Quiz + QuizImportSession + QuizParticipant
│       │   ├── fee.py             # Fee
│       │   ├── group.py           # Group + StudentGroupEnrollment
│       │   ├── qr_token.py        # QRToken (ephemeral QR codes)
│       │   ├── refresh_token.py   # RefreshToken
│       │   ├── password_reset.py  # PasswordResetToken
│       │   ├── telegram_config.py # TelegramConfig
│       │   ├── telegram_link.py   # TelegramLink + TelegramLinkRole
│       │   └── seed_version.py    # SeedVersion (seed tracking)
│       ├── routers/               # API route handlers (16 files)
│       │   ├── health.py          # GET /health
│       │   ├── features.py        # GET /features
│       │   ├── auth.py            # /auth endpoints (login, register, profile, etc.)
│       │   ├── students.py        # /students CRUD + import/export
│       │   ├── courses.py         # /courses CRUD + enrollment
│       │   ├── sessions.py        # /sessions CRUD + QR + auto-absence
│       │   ├── attendance.py      # /attendance check-in + verify + QR checkin
│       │   ├── teacher.py         # /teacher dashboard + TA management
│       │   ├── appeals.py         # /appeals submission + response
│       │   ├── grades.py          # /grades CRUD
│       │   ├── quizzes.py         # /quizzes CRUD + import + batch grading
│       │   ├── fees.py            # /fees CRUD + payments + reminders
│       │   ├── telegram.py        # /telegram bot config + linking
│       │   ├── analytics.py       # /analytics financial + attendance
│       │   └── groups.py          # /groups CRUD + enrollment
│       ├── schemas/               # Pydantic request/response schemas
│       ├── core/                  # Core utilities
│       │   ├── __init__.py
│       │   ├── features.py        # Feature flag loading, normalization, limits
│       │   ├── security.py        # JWT creation, password hashing (bcrypt)
│       │   ├── limiter.py         # Rate limiter (slowapi)
│       │   └── image.py           # Image validation + resize
│       ├── services/              # Business logic services
│       │   ├── telegram_service.py # Telegram notification dispatcher
│       │   ├── trust_engine.py    # Check-in trust evaluation
│       │   ├── quiz_service.py    # Quiz participant import + batch grading
│       │   ├── phone_validation.py # Phone normalization + availability checks
│       │   └── message_templates.py # Telegram message formatting
│       └── utils/                 # Utility functions
│           ├── roles.py           # Role permission helpers
│           ├── phone.py           # Phone number normalization
│           ├── location.py        # Haversine GPS distance
│           └── datetime_utils.py  # Timezone-aware datetime helpers
│
├── frontend/                      # React + TypeScript frontend
│   ├── package.json               # React, axios, react-router-dom, recharts, etc.
│   ├── vite.config.ts             # Vite config + dev proxy /api → backend
│   ├── tsconfig.json              # TypeScript config
│   └── src/
│       ├── main.tsx               # React entry point
│       ├── App.tsx                # Routes, guards (RequireAuth, RequireStaff, RequireFeature, RequireTeacher)
│       ├── index.css              # Design system (1672 lines), CSS variables, RTL layout
│       ├── api/                   # API client modules
│       │   ├── client.ts          # Axios instance + JWT interceptor + base URL resolution
│       │   ├── auth.ts            # Login, logout, getMe API calls
│       │   ├── students.ts        # Student CRUD API calls
│       │   ├── courses.ts         # Course CRUD API calls
│       │   ├── sessions.ts        # Session CRUD API calls
│       │   ├── attendance.ts      # Check-in API calls
│       │   ├── groups.ts          # Group CRUD API calls
│       │   ├── appeals.ts         # Appeal API calls
│       │   └── quizzes.ts         # Quiz API calls
│       ├── components/            # Shared components
│       │   ├── Layout.tsx         # Sidebar + navigation + RTL shell
│       │   ├── FeatureDisabled.tsx # Feature-gated fallback
│       │   ├── DefaultAvatar.tsx  # Default avatar component
│       │   └── ui/               # Small UI primitives
│       ├── context/               # React contexts
│       │   ├── AuthContext.tsx     # Authentication state, features, user
│       │   └── LangContext.tsx     # Language (Arabic only), RTL, translations
│       ├── pages/                 # Page components (18 entries)
│       │   ├── Landing/           # Marketing / landing page
│       │   ├── Auth/              # Login, Activate, ForgotPassword, ResetPassword
│       │   ├── Dashboard/         # Teacher dashboard, Student dashboard
│       │   ├── Students/          # Student list, profile, self-profile, settings
│       │   ├── Courses/           # Course management
│       │   ├── Sessions/          # Session list + details
│       │   ├── Groups/            # Group management
│       │   ├── CheckIn/           # QR check-in page
│       │   ├── ManualCheckin/     # Manual check-in page
│       │   ├── Appeals/           # Appeals management
│       │   ├── Analytics/         # Financial + attendance analytics
│       │   ├── AttendancePage.tsx # Attendance records view
│       │   ├── ExamsPage.tsx      # Quiz management
│       │   ├── GradesPage.tsx     # Grade entry
│       │   ├── FeesPage.tsx       # Fee management
│       │   ├── TelegramPage.tsx   # Telegram config
│       │   ├── UsersPage.tsx      # User management
│       │   └── ProfilePage.tsx    # User profile
│       ├── types/                 # TypeScript type definitions
│       │   └── index.ts           # All interfaces (User, Student, Course, Session, etc.)
│       ├── utils/                 # Frontend utilities
│       │   ├── features.ts        # Feature flag check + limit helpers
│       │   ├── errors.ts          # Backend error mapping
│       │   ├── format.ts          # Date/number formatting
│       │   ├── geolocation.ts     # Browser GPS API
│       │   ├── imageUrl.ts        # Image URL resolution
│       │   ├── glass-effects.ts   # Glass morphism CSS helpers
│       │   └── sounds.ts          # Notification sounds
│       └── i18n/                  # Internationalization
│           └── index.ts           # Arabic string keys (402 entries)
│
├── .env.example                   # Template for backend.env
├── .gitignore
├── .gitattributes
├── requirements.txt               # Python dependencies
├── version.json                   # Version info for auto-updater
├── DESIGN.md                      # Design system documentation
├── PRODUCT.md                     # Product information
├── README.md                      # Project readme
├── RELEASE_NOTES.md               # Release notes
├── SETUP_GUIDE.md                 # Setup guide
├── install_dependencies.bat       # Dependency install script
├── start_project.bat              # Project start script
├── reset_activation.bat           # License reset script
└── scripts/                       # Build/helper scripts
```

---

### 10. DEFAULT CREDENTIALS (FRESH INSTALL)

Created by the auto-seed process in `backend/app/main.py` during first startup.

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@admin.com | admin123 |
| Teacher (Dr. Mohamed Ahmed) | teacher@teacher.com | admin123 |
| TA (TA Ali) | ta@fci.tanta.edu.eg | admin123 |

Default admin password can be overridden with env var `DEFAULT_ADMIN_PASSWORD`.

---

### 11. BUILD & RELEASE PROCESS

**Prerequisites:**
- Node.js 18+
- Python 3.10+
- PyInstaller (`pip install pyinstaller`)
- Electron 31+

**Step 1: Build Frontend**
```bash
cd frontend
npm install
npm run build
# Output: frontend/dist/
```

**Step 2: Build Backend EXE**
```bash
cd backend
pip install -r requirements.txt
pyinstaller attendai_backend.spec
# Output: backend/dist/attendai_backend.exe
```

**Step 3: Build Electron Installer**
```bash
cd electron
npm install
npx electron-builder build --win
# Output: electron/dist/AttendAI Setup X.X.X.exe
```

**Step 4: Tag and Release**
```bash
git add .
git commit -m "release: vX.X.X"
git tag vX.X.X
git push origin main --tags
gh release create vX.X.X "electron/dist/AttendAI Setup X.X.X.exe" --title "AttendAI vX.X.X" --notes "..."
```

**Environment Variables:**
| Variable | Where | Purpose |
|----------|-------|---------|
| `PORT` | Backend env | Dynamic backend port (set by Electron) |
| `SECRET_KEY` | Backend env | JWT signing key (set by Electron) |
| `ATTENDAI_FEATURES_PATH` | Backend env | Path to features JSON (set by Electron) |
| `UPLOAD_PROFILES_DIR` | Backend env | Profile upload directory (set by Electron) |
| `TELEGRAM_BOT_TOKEN` | Backend .env | Telegram bot token for notifications |
| `VITE_API_URL` | Frontend .env | API base URL (dev fallback) |

---

### 12. KNOWN ISSUES & LIMITATIONS

1. **Double launch guard (`isLaunched` flag)**: A `_backendLaunched` boolean flag prevents `launchBackend()` from running twice. However, there is no mutex or inter-process lock beyond Electron's `requestSingleInstanceLock()`.

2. **Temp uploads path (`_MEI` issue)**: PyInstaller extracts to a temp `_MEI*` directory. The storage system tries `./uploads/profiles` which resolves to this temp dir in production. It falls back to `%APPDATA%\AttendAI\uploads\profiles` and system temp dir, which are writable.

3. **Photo storage in DB**: Profile photos are stored as base64 strings directly in the database (both `users.photo_url` and `students.photo_url` columns). This avoids ephemeral disk issues but increases database size.

4. **QR token rotation**: `GET /sessions/{id}/qr` deletes ALL previous tokens for a session before generating a new one. This means only one active QR code exists per session at any time.

5. **Telegram bot token stored in plaintext**: The `telegram_config.bot_token` column stores the bot token without encryption.

6. **Grace period check**: Uses `lastHeartbeat` timestamp to calculate remaining grace time. If system clock is changed between heartbeats, the calculation may be inaccurate (though time tamper detection exists).

7. **Single-device licensing**: The `max_devices` feature limit defaults to 1. The licensing server tracks device IDs for enforcement.

8. **`FRONTEND_URL` uses local IP**: The `config.py` `FRONTEND_URL` property resolves `localhost/127.0.0.1` to the machine's local network IP. This is needed for Telegram deep links to work on students' phones but won't work across different networks.

9. **No built-in migration system beyond Alembic**: Alembic is included in the spec but no migration scripts were found in the repo beyond the initial schema. The `ensure_sqlite_columns()` function handles column additions at startup.

10. **Password reset requires Telegram**: The `POST /auth/forgot-password` endpoint requires a linked Telegram account to deliver the reset token. No email-based fallback.

11. **CORS allow-all**: In production, `cors_origins` defaults to empty, which causes the middleware to use `allow_origin_regex=".*"`, effectively allowing all origins.

---

### 13. AGENT CONTEXT (for AI agents)

**IMPORTANT: This is a desktop Electron app.**

- **The app runs LOCALLY** — no cloud backend. Everything is installed on the teacher's Windows machine.
- **Frontend is served from Electron**, not a web server. In production, `loadFile()` loads `index.html` from disk. The Node.js HTTPS server on `:5000` is only for mobile QR check-in access.
- **Backend is a compiled .exe** (PyInstaller). Edit Python source in `backend/app/`, NOT the `.exe`. Rebuild with `pyinstaller attendai_backend.spec`.
- **Database is SQLite** at `%APPDATA%\AttendAI\attendai.db`. Clear this file to reset all data.
- **To test changes**: rebuild frontend (`cd frontend && npm run build`), then run `cd electron && npm start -- --dev` (uses live Python backend, no EXE rebuild needed).
- **There is NO RFID** in this system.
- **Attendance methods**: QR code scan (student's phone) and manual check-in (doctor/TA marks via UI) only.
- **Primary language**: Arabic (RTL). All UI strings are in Arabic. The `LangContext` hardcodes `lang='ar'` and `isRTL=true`.
- **Primary color**: Green (`#16a34a` / `--accent-600`).
- **Licensing**: The app requires an activation code from the licensing server at `hf.space`. Without activation, the activation window blocks all usage.
- **Features are gated** by the licensing server's response. During development (`ATTENDAI_FEATURES_PATH` not set), `DEV_FEATURES` enables everything.
- **The frontend uses HashRouter** inside Electron (`file://` protocol) and BrowserRouter in dev (`http://localhost:5173`).
- **API base URL resolution** happens in `frontend/src/api/client.ts`: Electron → `electronAPI.getBackendPort()`, HTTPS → `/api` proxy, fallback → `port.json` or env var.

**Common debugging commands:**
```bash
# Dev mode (live Python backend, no EXE needed)
cd electron && npm start -- --dev

# Build frontend only
cd frontend && npm run build

# Build backend EXE
cd backend && pyinstaller attendai_backend.spec

# View launch logs (after app runs once)
type "%APPDATA%\attendai-desktop\launch.log"

# Reset license / force activation
del "%APPDATA%\attendai-desktop\attendai-license.json"

# Reset database completely
del "%APPDATA%\AttendAI\attendai.db"
```

---

### 14. LICENSING SERVER

**Server URL:**
  https://moataz-el-sayedd-attendai-licensing-server.hf.space

**Platform:** HuggingFace Spaces (Python, always-on)

**Purpose:**
Controls which features are active per client installation.
Every Electron instance must register and heartbeat to this server.

**Endpoints used by Electron:**
| Method | Path | Description |
|--------|------|-------------|
| POST | /api/v1/license/heartbeat | Every 6h — validates license, returns features |
| POST | /api/v1/license/activate | First-time device activation with license key |
| POST | /api/v1/license/refresh | Refresh expired license token |

**Heartbeat Request Body:**
```json
{
  "device_id": "uuid",
  "client_time": "ISO datetime",
  "version": "1.0.0"
}
```

**Heartbeat Response:**
```json
{
  "valid": true,
  "suspended": false,
  "server_time": "ISO datetime",
  "time_tamper_detected": false,
  "features": {
    "fees": true,
    "grades": true,
    "appeals": true,
    "quizzes": true,
    "qr_checkin": true,
    "max_courses": 5,
    "max_devices": 1,
    "max_students": 50,
    "telegram_bot": true,
    "trust_engine": true,
    "gps_validation": true
  }
}
```

**License States:**
| State | Description | App Behavior |
|-------|-------------|--------------|
| `ok` | Valid, heartbeat successful | Normal operation |
| `grace` | Network error, within grace period (48h) | Warning dialog shown, app continues |
| `activate` | No token or token invalid | Activation window blocks app |
| `offline_blocked` | Grace expired + no network, or token expired/tampered | Error dialog, app quits |
| `suspended` | License suspended by admin (TENANT_SUSPENDED) | Error dialog, app quits, data wiped |

**Device ID:**
- Generated once on first install as random UUID
- Stored in encrypted electron-store (`attendai-license.json`)
- Sent with every heartbeat to identify the device
- Licensing server tracks `max_devices` per license
- Electron stores it at: `%APPDATA%\attendai-desktop\attendai-license.json`

**Features File:**
After successful heartbeat, Electron writes active features to:
```
%APPDATA%\attendai-desktop\attendai_features.json
```
This file is passed to the backend via env var `ATTENDAI_FEATURES_PATH`.
The backend reads it on startup via `app.core.features.load_features()` to gate API endpoints.

**Grace Period:**
- 48 hours from last successful heartbeat
- Stored as `lastHeartbeat` timestamp in electron-store
- Checked on every startup: if `(now - lastHeartbeat) < GRACE_PERIOD_MS (48h)` → grace
- If network unavailable within grace → app continues with warning dialog
- If grace expires → app blocks until connectivity restored

**Time Tamper Detection:**
- Client compares `trustedServerTime` (from heartbeat) vs local `Date.now()`
- If local time < trusted - 5 minutes → `timeTampered = true`
- Logged in `launch.log`; triggers forced refresh attempt
- Currently does not block the app on its own — network error required

**Licensing Admin Panel:**
  https://moataz-el-sayedd-attendai-licensing-server.hf.space/admin

Used by the developer to:
- Create and manage license keys
- Enable/disable features per client
- Set usage limits (max_students, max_devices, max_courses, etc.)
- Suspend licenses
- View heartbeat logs per device

**Token Refresh Flow:**
1. Electron detects expired JWT (via local `exp` claim check)
2. Calls `POST /api/v1/license/refresh` with `refresh_token` + `device_id`
3. Server returns new `access_token` + `refresh_token` + `server_time`
4. On 401/403/REVOKED/DEVICE_REVOKED/DEVICE_NOT_FOUND/LICENSE_INACTIVE/LICENSE_EXPIRED → Electron wipes all license data
5. On TENANT_SUSPENDED → data wiped + error dialog + app quits

**Activation Flow:**
1. User enters activation code in `activation.html` window
2. Electron posts `{ activation_code, device_id, device_name, platform, version }`
3. Server validates code, returns `{ access_token, refresh_token, plan, expires_at, server_time }`
4. Tokens stored in encrypted electron-store
5. Initial heartbeat runs immediately
6. Backend launched, main window created
