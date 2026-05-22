import { client } from './client'
import type { AvailableQuizSession, Quiz, QuizParticipant, QuizParticipantStatus } from '../types'

export const createQuiz = (data: {
  name: string
  course_id: string
  date: string
  max_grade: number
}) => client.post<Quiz>('/quizzes', data)

export const getQuizzes = () => client.get<Quiz[]>('/quizzes')

export const getQuiz = (id: string) => client.get<Quiz>(`/quizzes/${id}`)

export const getQuizParticipants = (id: string) =>
  client.get<QuizParticipant[]>(`/quizzes/${id}/participants`)

export const getQuizAvailableSessions = (id: string) =>
  client.get<AvailableQuizSession[]>(`/quizzes/${id}/available-sessions`)

export const importQuizSessions = (
  id: string,
  data: {
    sessionIds: string[]
    includePendingVerification: boolean
    onlyImportNewStudents: boolean
  }
) => client.post(`/quizzes/${id}/import-sessions`, data)

export const batchUpdateQuizGrades = (
  id: string,
  data: Array<{ studentId: string; grade?: number | null; status: QuizParticipantStatus }>
) => client.patch(`/quizzes/${id}/grades`, data)

export const getMyQuizzes = () => client.get<QuizParticipant[]>('/quizzes/my')
