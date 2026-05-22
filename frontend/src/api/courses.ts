// src/api/courses.ts
import { client } from './client'
import type { Course } from '../types'

export const getCourses = (params?: { search?: string; semester?: string; year?: number }) =>
  client.get<Course[]>('/courses', { params })

export const getCourse = (id: string) =>
  client.get<Course>(`/courses/${id}`)

export const createCourse = (data: Omit<Course, 'id'>) =>
  client.post<Course>('/courses', data)

export const updateCourse = (id: string, data: Partial<Omit<Course, 'id'>>) =>
  client.put<Course>(`/courses/${id}`, data)

export const deleteCourse = (id: string) =>
  client.delete(`/courses/${id}`)

export const getCoursesWithAssignments = () =>
  client.get<any[]>('/courses/with-assignments')

export const unassignDoctor = (courseId: string, userId: string) =>
  client.delete(`/courses/${courseId}/assignment/${userId}`)

// Enroll a student in a course
export const enrollStudent = (studentId: string, courseId: string) =>
  client.post('/courses/enroll', { student_id: studentId, course_id: courseId })

export const bulkEnrollStudents = (courseId: string, studentIds: string[]) =>
  client.post('/courses/enroll/bulk', { course_id: courseId, student_ids: studentIds })

// Remove a student from a course
export const removeStudentFromCourse = (courseId: string, studentId: string) =>
  client.delete(`/courses/${courseId}/students/${studentId}`)

// Assign a doctor (instructor/TA) to a course
export const assignDoctor = (courseId: string, userId: string) =>
  client.post(`/courses/${courseId}/assignment`, { user_id: userId })