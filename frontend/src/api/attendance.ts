// src/api/attendance.ts
/**
 * ATTENDANCE API SERVICE
 * 
 * Handles all attendance-related interactions, including:
 * 1. QR-based student self-check-in.
 * 2. Manual attendance records by admins.
 * 3. History retrieval for students.
 * 4. Attendance verification/approval of flagged records.
 */

import { client } from './client'
import type { AttendanceHistoryItem, QRTokenResponse, CheckInResponse } from '../types'

// ── QR-Based Functions ────────────────────────────────────────────────────────

/**
 * QR Check-In:
 * Public endpoint for students to register attendance via a scanned QR code.
 * Includes optional GPS coordinates and Device Fingerprinting for trust evaluation.
 */
export const checkIn = (data: { 
  student_code: string; 
  qr_token: string; 
  latitude?: number | null; 
  longitude?: number | null;
  location_accuracy_meters?: number | null;
  device_fingerprint?: string 
}) =>
  client.post<CheckInResponse>('/attendance/checkin', data)

/**
 * Fetch QR Token:
 * Used by the instructor's display to obtain a fresh, ephemeral QR token from the database.
 */
export const getSessionQR = (sessionId: string) =>
  client.get<QRTokenResponse>(`/sessions/${sessionId}/qr`)

// ── Data Retrieval ───────────────────────────────────────────────────────────

/**
 * Student Attendance History:
 * Returns the complete history of present/absent records for a specific student.
 */
export const getStudentAttendance = (studentId: string) =>
  client.get<AttendanceHistoryItem[]>(`/attendance/student/${studentId}`)

/**
 * Session Attendance List:
 * Retrieves all student records for a single lecture session (Admin/Instructor only).
 */
export const getSessionAttendance = (sessionId: string) =>
  client.get(`/sessions/${sessionId}/attendance`)

// ── Admin / Verification ─────────────────────────────────────────────────────

/**
 * Delete Attendance:
 * Removes a record permanently (Admin only).
 */
export const deleteAttendance = (studentId: string, sessionId: string) =>
  client.delete(`/attendance/${studentId}/${sessionId}`)

/**
 * Verify Flags:
 * Manually approve or reject a record that was flagged by the backend trust engine.
 */
export const verifyAttendance = (attendanceId: string, data: { action: 'approve' | 'reject'; reason: string }) =>
  client.put(`/attendance/${attendanceId}/verify`, data)