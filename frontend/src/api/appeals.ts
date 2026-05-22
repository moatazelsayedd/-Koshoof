import { client } from './client'

export interface Appeal {
  id: string
  student_id: string
  course_id: string
  session_id: string | null
  appeal_type: 'absence' | 'other'
  reason: string
  proof_url: string | null
  status: 'pending' | 'approved' | 'rejected'
  instructor_reason: string | null
  attendance_status: string | null   // live attendance status from backend
  created_at: string
  updated_at?: string
  // Included nested data when returning from API:
  student_name?: string
  student_code?: string
  course_name?: string
  session_name?: string
}

/** Per-session eligibility data returned from GET /appeals/eligible-sessions/{course_id} */
export interface EligibleSession {
  session_id: string
  session_name: string
  opened_at: string | null
  attendance_status: string | null   // 'present' | 'absent' | 'pending_verification' | null
  is_eligible: boolean
  ineligible_reason: string | null   // Arabic label explaining why submission is blocked
  has_pending_appeal: boolean
}

/** session_id is REQUIRED per backend strict validation */
export const submitAppeal = (data: {
  course_id: string
  session_id: string          // required — must target a specific session
  appeal_type: 'absence' | 'other'
  reason: string
  proof_url?: string
}) => client.post<Appeal>('/appeals', data)

export const getMyAppeals = () =>
  client.get<Appeal[]>('/appeals/my')

export const getAppeals = (status?: string, course_id?: string) =>
  client.get<Appeal[]>('/appeals', { params: { status, course_id } })

export const respondToAppeal = (appeal_id: string, data: { status: 'approved' | 'rejected'; instructor_reason: string }) =>
  client.put<Appeal>(`/appeals/${appeal_id}/respond`, data)

/**
 * Fetch sessions eligible for grievance submission for a given course.
 * Returns ALL sessions (with is_eligible flag) so the UI can show
 * disabled options with explanatory labels.
 */
export const getEligibleSessionsForAppeal = (course_id: string) =>
  client.get<EligibleSession[]>(`/appeals/eligible-sessions/${course_id}`)

