// src/types/index.ts — updated for private teacher system rebuild

export type UserRole = 'teacher' | 'ta' | 'student' | 'admin'
export type GradeType = 'quiz' | 'exam'
export type QuizParticipantStatus = 'pending' | 'graded' | 'absent' | 'excused'
export type AppealStatus = 'pending' | 'approved' | 'rejected'
export type SessionStatus = 'open' | 'closed'
export type AttendanceStatus = 'present' | 'absent' | 'pending_verification'
export type AttendanceType = 'present' | 'makeup' | 'extra' | 'auto_absent'
export type CheckInMethod = 'qr' | 'manual' | 'manual_by_doctor' | 'auto'
export type TelegramLinkRole = 'student' | 'parent'

// ── User ─────────────────────────────────────────────────────────────────────

export interface User {
  id:         string
  full_name:  string
  email:      string
  role:       UserRole
  is_active:  boolean
  created_at: string
  photo_url:  string | null
  bio?:       string | null
}

// ── Student ───────────────────────────────────────────────────────────────────

export interface Student {
  id:                       string
  full_name:                string
  student_code:             string
  email:                    string | null
  student_phone?:           string | null
  parent_phone?:            string | null
  year:                     string | null
  bio?:                     string | null
  photo_url?:               string | null
  student_telegram_chat_id: string | null
  parent_telegram_chat_id:  string | null
  telegram_student_id?:     number | null
  telegram_parent_id?:      number | null
  is_account_activated:     boolean
  is_deleted:               boolean
  registered_at:            string
}

// ── Course ────────────────────────────────────────────────────────────────────

export interface Course {
  id:         string
  name:       string
  code:       string
  semester:   string
  year:       number
  is_deleted: boolean
}

// ── Session ───────────────────────────────────────────────────────────────────

export interface Session {
  id:                      string
  session_name:            string
  course_id:               string
  created_by:              string
  status:                  SessionStatus
  opened_at:               string
  closed_at:               string | null
  course?:                 Course
  expected_latitude?:      number | null
  expected_longitude?:     number | null
  location_anchor_accuracy_meters?: number | null
  location_radius_meters?: number
}

// ── Attendance ────────────────────────────────────────────────────────────────

export interface AttendanceFlag {
  rule_id:    string
  confidence: number
  evidence:   any
}

export interface Attendance {
  id:                   string
  student_id:           string
  session_id:           string
  status:               AttendanceStatus
  check_in_method:      CheckInMethod
  recorded_at:          string
  student?:             Student
  trust_score?:         number
  location_verified?:   boolean
  verified_by?:         string | null
  verification_reason?: string | null
  flags?:               AttendanceFlag[]
}

export interface AttendanceHistoryItem {
  session_id:      string
  session_name:    string
  course_name:     string
  student_name?:   string
  status:          AttendanceStatus
  check_in_method: CheckInMethod
  recorded_at:     string
  verification_reason?: string | null
}

// ── Student Profile ───────────────────────────────────────────────────────────

export interface StudentStats {
  total_sessions:     number
  present_count:      number
  absent_count:       number
  attendance_percent: number
  risk_level:         'good' | 'warning' | 'danger'
}

export interface StudentProfile {
  id:                       string
  full_name:                string
  student_code:             string
  email:                    string | null
  student_phone?:           string | null
  parent_phone?:            string | null
  year:                     string | null
  bio?:                     string | null
  photo_url?:               string | null
  student_telegram_chat_id: string | null
  parent_telegram_chat_id:  string | null
  telegram_student_id?:     number | null
  telegram_parent_id?:      number | null
  is_account_activated:     boolean
  courses:                  string[]
  attendance_history:       AttendanceHistoryItem[]
  quiz_history:             QuizParticipant[]
  stats:                    StudentStats
}

// ── Grade ─────────────────────────────────────────────────────────────────────

export interface Grade {
  id:         string
  student_id: string | null
  course_id:  string
  type:       GradeType
  title:      string
  score:      number
  max_score:  number
  is_deleted: boolean
  created_at: string | null
  created_by_name?: string
}

export interface Quiz {
  id: string
  name: string
  course_id: string
  course_name?: string
  date: string
  max_grade: number
  created_by: string
  created_at: string
  participant_count: number
}

export interface QuizParticipant {
  student_id: string
  student_name: string
  student_code: string
  status: QuizParticipantStatus
  grade: number | null
  imported_attendance_status: string | null
  imported_sessions: string[]
  quiz_name?: string
  max_grade?: number
  quiz_date?: string | null
  course_name?: string | null
}

export interface AvailableQuizSession {
  id: string
  session_name: string
  course_name: string
  opened_at: string | null
  present_count: number
  pending_verification_count: number
  present_student_ids: string[]
}

// ── Fee ───────────────────────────────────────────────────────────────────────

export interface Fee {
  id:         string
  student_id: string | null
  course_id:  string | null
  due_date:   string
  amount:     number
  label:      string | null
  is_paid:    boolean
  paid_at:    string | null
  confirmed_at: string | null
  is_deleted: boolean
  created_at: string | null
  created_by_name?: string
  confirmed_by_name?: string | null
}

// ── Appeal ────────────────────────────────────────────────────────────────────

export interface Appeal {
  id:                string
  student_id:        string
  session_id:        string
  course_id:         string
  appeal_type:       'absence' | 'other'
  reason:            string
  proof_url?:        string | null
  status:            AppealStatus
  instructor_reason: string | null
  responded_at:      string | null
  is_deleted:        boolean
  created_at:        string
  student?:          Student
}

// ── Telegram ──────────────────────────────────────────────────────────────────

export interface TelegramLinkResponse {
  student_code: string
  parent_code:  string
}

export interface TelegramConfig {
  bot_username: string | null
  is_active:    boolean
  token_masked: string
}

// ── Teacher Dashboard ─────────────────────────────────────────────────────────

export interface SessionSummary {
  session_id:   string
  session_name: string
  status:       string
}

export interface CourseSummary {
  course_id:      string
  course_name:    string
  course_code:    string
  total_sessions: number
  open_sessions:  number
  total_students: number
  present_count:  number
  absent_count:   number
  sessions:       SessionSummary[]
}

export interface TeacherDashboard {
  teacher_name:   string
  email:          string
  role:           string
  photo_url?:     string
  bio?:           string
  total_courses:  number
  total_sessions: number
  total_students: number
  total_students_system: number
  courses:        CourseSummary[]
}

// ── QR / Check-in ─────────────────────────────────────────────────────────────

export interface QRTokenResponse {
  session_id:   string
  qr_token:     string
  qr_url:       string
  session_name: string
  status:       string
  opened_at:    string
}

export interface CheckInResponse {
  result:       'valid' | 'duplicate' | 'error'
  message:      string
  recorded_at:  string | null
  status?:      AttendanceStatus
  trust_score?: number
  flags?:       AttendanceFlag[]
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export interface TokenResponse {
  access_token:  string
  refresh_token: string
  token_type:    string
  user:          User
}

export interface ImportResult {
  message:        string
  inserted_count: number
  skipped_count:  number
  warning_count:  number
  inserted:       string[]
  skipped:        { row: number; student_code?: string; reason: string }[]
  warnings:       { row: number; student_code?: string; message: string }[]
}

// ── Group ───────────────────────────────────────────────────────

export interface Group {
  id: string
  name: string
  subject_id: string
  schedule: string | null
  max_students: number
  student_count: number
  subject_name: string | null
}

export interface GroupStudent {
  id: string
  full_name: string
  student_code: string
  email: string | null
  enrolled_at: string | null
}

export interface AttendanceSummary {
  total_enrolled: number
  present: number
  makeup: number
  extra: number
  auto_absent: number
  counted_present: number
  absent_students: {
    id: string
    full_name: string
    student_code: string
    telegram_id: string | null
  }[]
}