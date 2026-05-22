// src/api/auth.ts
import { client } from './client'
import type { TokenResponse, User } from '../types'

export const login = (email: string, password: string) =>
  client.post<TokenResponse>('/auth/login', { email, password })

export const registerUser = (data: {
  full_name: string
  email: string
  password: string
  role: 'admin' | 'teacher' | 'ta'
}) => client.post<User>('/auth/register', data)

// Public student self-registration — no JWT required
export const studentRegister = (data: {
  student_code: string
  email: string
  password: string
  confirm_password: string
}) => client.post<TokenResponse>('/auth/student-register', data)

export const getMe = () =>
  client.get<User>('/auth/me')

export const updateMe = (data: Partial<User> & { password?: string; current_password?: string }) =>
  client.put<User>('/auth/me', data)

export const uploadPhoto = (file: File) => {
  const form = new FormData()
  form.append('file', file)
  return client.post<{ message: string; photo_url: string }>('/auth/upload-photo', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

export const getAdminStats = () =>
  client.get<{
    total_students: number
    total_courses: number
    total_sessions: number
    total_users: number
  }>('/auth/admin/stats')

export const deletePhoto = () =>
  client.delete<{ message: string }>('/auth/photo')

// Returns all teacher and TA users (for course assignment UI)
export const getTeachers = () =>
  client.get<User[]>('/auth/instructors')

export const deleteUser = (userId: string) =>
  client.delete<{ message: string }>(`/auth/users/${userId}`)

export const adminResetUserPassword = (userId: string, new_password: string) =>
  client.put<{ message: string }>(`/auth/users/${userId}/password`, { new_password })

// ── Password Reset Flow ──────────────────────────────────────
export const forgotPassword = (email: string) =>
  client.post<{ message: string }>('/auth/forgot-password', { email })

export const resetPassword = (token: string, new_password: string) =>
  client.post<{ message: string }>('/auth/reset-password', { token, new_password })

// ── Token lifecycle ───────────────────────────────────────────
export const refreshTokenAPI = (refresh_token: string) =>
  client.post<TokenResponse>('/auth/refresh', { refresh_token })

export const logoutUser = (refresh_token: string) =>
  client.post<{ message: string }>('/auth/logout', { refresh_token })