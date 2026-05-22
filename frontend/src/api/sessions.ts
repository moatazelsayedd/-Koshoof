// src/api/sessions.ts
import { client } from './client'
import type { Session } from '../types'

export const getSessions = (params?: { course_id?: string; status?: string }) =>
  client.get<Session[]>('/sessions', { params })

export const getSessionsByCourse = (course_id: string) =>
  client.get<Session[]>('/sessions', { params: { course_id } })

export const getSession = (id: string) =>
  client.get<Session>(`/sessions/${id}`)

export const getSessionAttendance = (id: string) =>
  client.get<any[]>(`/sessions/${id}/attendance`)

export const createSession = (data: {
  session_name: string
  course_id: string
  hall_id: string
  expected_latitude?: number | null
  expected_longitude?: number | null
  location_radius_meters?: number
}) =>
  client.post<Session>('/sessions', data)

export const closeSession = (id: string) =>
  client.put<Session>(`/sessions/${id}/close`)

// ADDED: reopenSession was missing. The backend has PUT /sessions/{id}/reopen
// and it works correctly — this frontend function was just never created.
export const reopenSession = (id: string) =>
  client.put<Session>(`/sessions/${id}/reopen`)

export const deleteSession = (id: string) =>
  client.delete(`/sessions/${id}`)

// Download session attendance as Excel — returns a blob
export const exportSessionAttendance = (id: string) =>
  client.get(`/sessions/${id}/export`, { responseType: 'blob' })