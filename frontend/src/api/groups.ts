import { client } from './client'
import type { Group, GroupStudent, AttendanceSummary } from '../types'

export const getGroups = (subject_id?: string) =>
  client.get<Group[]>('/groups', { params: subject_id ? { subject_id } : {} })

export const getGroupStudents = (groupId: string) =>
  client.get<GroupStudent[]>(`/groups/${groupId}/students`)

export const createGroup = (data: { name: string; subject_id: string; schedule?: string; max_students?: number }) =>
  client.post<Group>('/groups', data)

export const enrollStudent = (groupId: string, studentId: string) =>
  client.post(`/groups/${groupId}/enroll`, { student_id: studentId })

export const removeStudentFromGroup = (groupId: string, studentId: string) =>
  client.delete(`/groups/${groupId}/students/${studentId}`)

export const getAttendanceSummary = (sessionId: string) =>
  client.get<AttendanceSummary>(`/sessions/${sessionId}/attendance-summary`)
