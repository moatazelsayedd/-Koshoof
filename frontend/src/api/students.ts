// src/api/students.ts
import { client } from './client'
import type { Student, StudentProfile, ImportResult } from '../types'

export const getStudents = (search?: string) =>
  client.get<Student[]>('/students', { params: search ? { search } : {} })

export const getStudentProfile = (id: string) =>
  client.get<StudentProfile>(`/students/${id}`)

export const getStudentMe = () =>
  client.get<StudentProfile>('/students/me')

export const createStudent = (data: {
  full_name:    string
  student_code: string
  email?:       string
  student_phone?: string
  parent_phone?: string
  year?:        string

}) => client.post<Student>('/students', data)

export const updateStudent = (id: string, data: Partial<Student>) =>
  client.put<Student>(`/students/${id}`, data)

export const updateStudentMe = (data: Partial<Student>) =>
  client.put<Student>('/students/me', data)

export const uploadStudentPhoto = (id: string, file: File) => {
  const form = new FormData()
  form.append('file', file)
  return client.post<{ message: string; photo_url: string }>(`/students/${id}/upload-photo`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

export const uploadStudentPhotoMe = (file: File) => {
  const form = new FormData()
  form.append('file', file)
  return client.post<{ message: string; photo_url: string }>('/students/me/upload-photo', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

// Import students from Excel file
export const importStudents = (file: File) => {
  const form = new FormData()
  form.append('file', file)
  return client.post<ImportResult>('/students/import', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

// Download all students as Excel — returns a blob
export const exportStudents = () =>
  client.get('/students/export', { responseType: 'blob' })

export const deleteStudent = (id: string) =>
  client.delete(`/students/${id}`)

export const deleteAllStudents = () =>
  client.delete<{ deleted: number }>('/students/all')

export const bulkDeleteStudents = (ids: string[]) =>
  client.delete<{ deleted: number }>('/students/bulk', { data: { ids } })

export const deleteStudentPhoto = (id: string) =>
  client.delete<{ message: string }>(`/students/${id}/photo`)