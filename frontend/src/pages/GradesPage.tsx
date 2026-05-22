import { useEffect, useMemo, useRef, useState } from 'react'
import { Save, BarChart2 } from 'lucide-react'
import Select from '../components/ui/Select'
import {
  batchUpdateQuizGrades,
  getMyQuizzes,
  getQuizParticipants,
  getQuizzes,
} from '../api/quizzes'
import type { Quiz, QuizParticipant, QuizParticipantStatus } from '../types'
import { useLang } from '../context/LangContext'
import { useAuth } from '../context/AuthContext'
import { useLocation } from 'react-router-dom'
import { getStudentProfile } from '../api/students'
import { formatNumber } from '../utils/format'
import { sounds } from '../utils/sounds'

type GradeDraft = Record<string, { grade: string; status: QuizParticipantStatus }>

export default function GradesPage() {
  const { user } = useAuth()
  const { lang } = useLang()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [selectedQuizId, setSelectedQuizId] = useState<string>('')
  const [participants, setParticipants] = useState<QuizParticipant[]>([])
  const [drafts, setDrafts] = useState<GradeDraft>({})
  const [error, setError] = useState('')
  const gradeInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  const [studentQuizzes, setStudentQuizzes] = useState<any[]>([])
  const [targetStudent, setTargetStudent] = useState<any>(null)
  const location = useLocation()
  const studentIdParam = new URLSearchParams(location.search).get('studentId')

  const isStudent = user?.role === 'student'

  const selectedQuiz = useMemo(
    () => quizzes.find((q) => q.id === selectedQuizId) || null,
    [quizzes, selectedQuizId]
  )

  const loadInitial = async () => {
    setLoading(true)
    try {
      if (studentIdParam && !isStudent) {
        const res = await getStudentProfile(studentIdParam)
        setTargetStudent(res.data)
        setStudentQuizzes(res.data.quiz_history)
      } else if (isStudent) {
        const res = await getMyQuizzes()
        setStudentQuizzes(res.data)
      } else {
        const quizRes = await getQuizzes()
        setQuizzes(quizRes.data)
        if (quizRes.data.length > 0) {
          setSelectedQuizId(quizRes.data[0].id)
        }
      }
    } catch (e) {
      console.error(e)
      setError(lang === 'ar' ? 'فشل تحميل البيانات' : 'Failed to load data')
    } finally {
      setLoading(false)
    }
  }

  const loadQuizData = async (quizId: string) => {
    if (!quizId || isStudent) return
    const participantsRes = await getQuizParticipants(quizId)
    setParticipants(participantsRes.data)

    const nextDrafts: GradeDraft = {}
    participantsRes.data.forEach((participant) => {
      nextDrafts[participant.student_id] = {
        grade: participant.grade?.toString() ?? '',
        status: participant.status,
      }
    })
    setDrafts(nextDrafts)
  }

  useEffect(() => {
    loadInitial()
  }, [isStudent])

  useEffect(() => {
    if (!selectedQuizId || isStudent || studentIdParam) return
    loadQuizData(selectedQuizId).catch((e) => {
      console.error(e)
      setError(lang === 'ar' ? 'فشل تحميل المشاركين' : 'Failed to load participants')
    })
  }, [selectedQuizId, lang, isStudent, studentIdParam])

  const updateDraft = (studentId: string, patch: Partial<{ grade: string; status: QuizParticipantStatus }>) => {
    setDrafts((prev) => {
      const current = prev[studentId] ?? { grade: '', status: 'pending' as QuizParticipantStatus }
      // If switching to excused, clear the grade automatically
      const merged = { ...current, ...patch }
      if (merged.status === 'excused') merged.grade = ''
      return { ...prev, [studentId]: merged }
    })
  }

  const focusNext = (currentStudentId: string) => {
    const idx = participants.findIndex((p) => p.student_id === currentStudentId)
    if (idx !== -1 && idx < participants.length - 1) {
      const nextId = participants[idx + 1].student_id
      gradeInputRefs.current[nextId]?.focus()
    }
  }

  const onSaveBatch = async () => {
    if (!selectedQuiz || !selectedQuizId) return
    setSaving(true)
    try {
      const payload = participants.map((participant) => {
        const draft = drafts[participant.student_id]
        let status = draft?.status || 'pending'
        const gradeStr = draft?.grade || ''

        // Logic: determine status based on grade presence
        if (status !== 'excused') {
          status = (gradeStr !== '') ? 'graded' : 'pending'
        }

        return {
          studentId: participant.student_id,
          status,
          grade: status === 'graded' ? Number(gradeStr) : null,
        }
      })
      await batchUpdateQuizGrades(selectedQuizId, payload)
      setError('')
      try {
        await loadQuizData(selectedQuizId)
      } catch (loadErr) {
        console.error('Reload failed:', loadErr)
        setError(lang === 'ar' ? 'تم الحفظ بنجاح ولكن فشل تحديث القائمة تلقائياً' : 'Saved successfully but failed to refresh list')
      }
      sounds.success()
    } catch (e: any) {
      console.error(e)
      let detail = e.response?.data?.detail
      if (typeof detail === 'object' && detail !== null) {
        detail = JSON.stringify(detail)
      }
      setError(
        detail || (lang === 'ar'
          ? `فشل حفظ الدرجات. تأكد أن الدرجة بين 0 و ${selectedQuiz.max_grade}`
          : `Failed to save grades. Grade must be between 0 and ${selectedQuiz.max_grade}`)
      )
    } finally {
      setSaving(false)
    }
  }


  return (
    <div className="page active">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {isStudent
              ? (lang === 'ar' ? 'درجاتي' : 'My Grades')
              : studentIdParam
                ? (lang === 'ar' ? `سجل درجات: ${targetStudent?.full_name || ''}` : `Grade Record: ${targetStudent?.full_name || ''}`)
                : (lang === 'ar' ? 'رصد الدرجات' : 'Grades Management')}
          </h1>
          <p className="page-subtitle">
            {isStudent
              ? (lang === 'ar' ? 'نتائج الاختبارات والتقييمات الخاصة بك' : 'Your exam results and evaluations')
              : studentIdParam
                ? (lang === 'ar' ? 'عرض تاريخ الاختبارات والنتائج للطالب' : 'Viewing exam history and results for the student')
                : (lang === 'ar' ? 'إدخال درجات الطلاب وإدارة نتائج الاختبارات' : 'Enter student grades and manage exam results')}
          </p>
        </div>
      </div>

      {error && <div className="notice-err mb-md">{error}</div>}

      {isStudent || studentIdParam ? (
        loading ? (
          <div className="loading-center"><div className="spinner" /></div>
        ) : studentQuizzes.length === 0 ? (
          <div className="empty-state">
            <BarChart2 size={48} />
            <h3>{lang === 'ar' ? 'لا يوجد درجات مسجلة' : 'No grades recorded'}</h3>
          </div>
        ) : (
          <div className="card">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{lang === 'ar' ? 'الاختبار' : 'Exam'}</th>
                  <th>{lang === 'ar' ? 'المادة' : 'Subject'}</th>
                  <th>{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                  <th>{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  <th>{lang === 'ar' ? 'الدرجة' : 'Grade'}</th>
                </tr>
              </thead>
              <tbody>
                {studentQuizzes.map((q, idx) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 600 }}>{q.quiz_name}</td>
                    <td>{q.course_name || '—'}</td>
                    <td>{q.quiz_date ? new Date(q.quiz_date).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US') : '—'}</td>
                    <td>
                      <span className={`badge badge-${q.status === 'graded' ? 'green' : q.status === 'excused' ? 'yellow' : q.status === 'absent' ? 'red' : 'gray'}`}>
                        {lang === 'ar'
                          ? q.status === 'graded' ? 'تم التقييم'
                            : q.status === 'excused' ? 'بعذر'
                              : q.status === 'absent' ? 'غائب'
                                : 'لم يتم التقييم'
                          : q.status}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--accent-600)', fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif" }}>
                      {q.grade !== null ? `${formatNumber(Number(q.grade), lang)} / ${formatNumber(Number(q.max_grade), lang)}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="grid gap-md items-start"  style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
          {/* RIGHT SECTION: Exam Selection & Details (1/3 width on desktop) */}
          {/* In RTL, the first child appears on the right side of the screen */}
          <div className="flex flex-col gap-md">
            {/* Exam Selector */}
            <div className="card"  style={{boxShadow: 'var(--shadow-sm)'}}>
              <h3 className="font-black text-foreground mb-md border-b border-border"  style={{fontSize: 20, letterSpacing: '-0.025em', paddingBottom: 'var(--gap-sm)'}}>
                {lang === 'ar' ? 'اختيار الاختبار' : 'Select Exam'}
              </h3>
              <Select
                className="form-input" 
                value={selectedQuizId}
                style={{height: 44}} onChange={(val) => setSelectedQuizId(val)}
                options={[
                  { value: '', label: lang === 'ar' ? 'اختر اختباراً من القائمة...' : 'Choose an exam...' },
                  ...quizzes.map((quiz) => ({
                    value: quiz.id,
                    label: `${quiz.name} (${quiz.participant_count})`,
                  }))
                ]}
              />
              <p className="text-muted mt-sm opacity-70"  style={{fontSize: 11, lineHeight: 1.625}}>
                {lang === 'ar'
                  ? 'اختر الاختبار الذي ترغب في رصد درجات طلابه. سيتم تحميل قائمة الطلاب تلقائياً.'
                  : 'Select the exam you want to grade. The student list will load automatically.'}
              </p>
            </div>

            {/* Exam Details Card */}
            <div className="card border-accent-100"  style={{boxShadow: 'var(--shadow-sm)'}}>
              <h3 className="font-black text-foreground mb-md border-b border-border"  style={{fontSize: 20, letterSpacing: '-0.025em', paddingBottom: 'var(--gap-sm)'}}>
                {lang === 'ar' ? 'تفاصيل الاختبار' : 'Exam Details'}
              </h3>

              {!selectedQuiz ? (
                <div className="flex flex-col gap-md opacity-40">
                  <div className=""   style={{height: 16, backgroundColor: 'var(--color-border)', borderRadius: 4, width: '75%', animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite'}}/>
                  <div className=""   style={{height: 16, backgroundColor: 'var(--color-border)', borderRadius: 4, width: '50%', animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite'}}/>
                  <div className=""   style={{height: 16, backgroundColor: 'var(--color-border)', borderRadius: 4, width: '66.666%', animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite'}}/>
                  <div className="mt-md pt-md border-t border-border">
                    <div className="w-full"   style={{height: 32, backgroundColor: 'var(--color-border)', borderRadius: 4, animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite'}}/>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-md">
                  <div className="flex flex-col"  style={{gap: 4}}>
                    <span className="text-muted font-bold"  style={{fontSize: 10, textTransform: 'uppercase', letterSpacing: '-0.025em'}}>{lang === 'ar' ? 'اسم الاختبار' : 'EXAM NAME'}</span>
                    <span className="font-bold"  style={{fontSize: 16, lineHeight: 1.25}}>{selectedQuiz.name}</span>
                  </div>

                  <div className="grid gap-md"  style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
                    <div className="flex flex-col"  style={{gap: 4}}>
                      <span className="text-muted font-bold"  style={{fontSize: 10, textTransform: 'uppercase', letterSpacing: '-0.025em'}}>{lang === 'ar' ? 'المادة' : 'SUBJECT'}</span>
                      <span className="font-semibold text-sm truncate">{selectedQuiz.course_name || (lang === 'ar' ? '—' : 'N/A')}</span>
                    </div>
                    <div className="flex flex-col"  style={{gap: 4}}>
                      <span className="text-muted font-bold"  style={{fontSize: 10, textTransform: 'uppercase', letterSpacing: '-0.025em'}}>{lang === 'ar' ? 'التاريخ' : 'DATE'}</span>
                      <span className="text-sm"  style={{fontWeight: 500}}>{selectedQuiz.date}</span>
                    </div>
                  </div>

                  <div className="mt-sm pt-md border-t border-border flex justify-between items-center">
                    <span className="text-muted font-bold text-xs">{lang === 'ar' ? 'الدرجة النهائية:' : 'Final Grade:'}</span>
                    <span className="text-2xl font-black text-accent-600">
                      {formatNumber(selectedQuiz.max_grade, lang)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* LEFT SECTION: Students & Grading (2/3 width on desktop) */}
          <div className="flex flex-col gap-md"  style={{gridColumn: 'span 2 / span 2'}}>
            <div className="card h-full flex flex-col"  style={{minHeight: 500, boxShadow: 'var(--shadow-md)'}}>
              <div className="flex items-center border-b border-border"  style={{marginBottom: 'var(--gap-lg)', paddingBottom: 'var(--gap-md)'}}>
                <h3 className="font-black text-foreground"  style={{fontSize: 30, letterSpacing: '-0.025em'}}>{lang === 'ar' ? 'الطلاب' : 'Students'}</h3>
                <div className="flex-1" />
                {selectedQuiz && (
                  <div className="text-muted font-bold opacity-80"  style={{fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em'}}>
                    {lang === 'ar' ? 'إجمالي:' : 'Total:'} {formatNumber(participants.length, lang)}
                  </div>
                )}
              </div>

              {loading ? (
                <div className="loading-center flex-1"><div className="spinner" /></div>
              ) : !selectedQuiz ? (
                <div className="empty-state flex-1 flex flex-col items-center justify-center py-xl opacity-60">
                  <div className="bg-surface-2 flex items-center justify-center mb-md border border-border"  style={{width: 64, height: 64, borderRadius: 9999}}>
                    <BarChart2 size={32} className="text-muted" />
                  </div>
                  <p className="text-muted"  style={{textAlign: 'center', fontWeight: 500, maxWidth: 280}}>
                    {lang === 'ar'
                      ? 'يرجى اختيار اختبار من القائمة الجانبية للبدء في رصد الدرجات'
                      : 'Please select an exam from the sidebar to start grading'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Students Table */}
                  <div className="table-wrapper flex-1 scrollbar-thin"  style={{ maxHeight: 'calc(100vh - 380px)' , overflow: 'auto', border: 'none'}}>
                    <table className="w-full"  style={{borderCollapse: 'collapse'}}>
                      <thead>
                        <tr className="text-muted font-bold border-b border-border"  style={{fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em'}}>
                          <th className=""  style={{ width: '45%' , paddingBottom: 'var(--gap-sm)', textAlign: 'start'}}>{lang === 'ar' ? 'الطالب' : 'Student'}</th>
                          <th className=""  style={{ width: '20%' , paddingBottom: 'var(--gap-sm)', textAlign: 'center'}}>{lang === 'ar' ? 'الدرجة' : 'Grade'}</th>
                          <th className=""  style={{ width: '35%' , paddingBottom: 'var(--gap-sm)', textAlign: 'center'}}>{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                        </tr>
                      </thead>
                      <tbody className="">
                        {participants.map((participant) => {
                          const draft = drafts[participant.student_id] || { grade: '', status: 'pending' as QuizParticipantStatus }
                          const isExcused = draft.status === 'excused'
                          const isModified = participant.status !== draft.status || (draft.status === 'graded' && participant.grade?.toString() !== draft.grade)

                          return (
                            <tr key={participant.student_id} className={`${isModified ? 'bg-accent-50/20' : 'hover:bg-surface'}`}  style={{transition: 'all 0.2s'}}>
                              <td className=""  style={{paddingTop: 'var(--gap-md)', paddingBottom: 'var(--gap-md)', paddingRight: 'var(--gap-md)'}}>
                                <div className="font-bold text-sm text-foreground truncate"  title={participant.student_name} style={{marginBottom: 2}}>{participant.student_name}</div>
                                <div className="font-mono text-muted"  style={{fontSize: 10, letterSpacing: '0.05em'}}>{participant.student_code}</div>
                              </td>
                              <td className=""  style={{paddingTop: 'var(--gap-md)', paddingBottom: 'var(--gap-md)'}}>
                                <div className="flex justify-center items-center">
                                  {isExcused ? (
                                    <div className="flex items-center justify-center text-muted text-xs font-bold opacity-40 bg-surface-2 border border-border dashed"  style={{height: 40, width: 112, borderRadius: 8}}>
                                      {lang === 'ar' ? 'عذر' : 'Excused'}
                                    </div>
                                  ) : (
                                    <input
                                      ref={(el) => { gradeInputRefs.current[participant.student_id] = el }}
                                      className="form-input font-black focus:ring-2 focus:ring-accent-500/20" /*INJECT_STYLE:textAlign: 'center', height: 40, width: 112, fontSize: 16, boxShadow: 'var(--shadow-sm)', transition: 'all 0.2s'*/
                                      type="number"
                                      min="0"
                                      max={selectedQuiz.max_grade}
                                      step="0.5"
                                      value={draft.grade}
                                      onChange={(e) => updateDraft(participant.student_id, { grade: e.target.value })}
                                      placeholder="0.0"
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault()
                                          focusNext(participant.student_id)
                                        }
                                      }}
                                    />
                                  )}
                                </div>
                              </td>
                              <td className=""  style={{paddingTop: 'var(--gap-md)', paddingBottom: 'var(--gap-md)', paddingLeft: 'var(--gap-md)'}}>
                                <div className="flex justify-center items-center">
                                  <div className="w-full"  style={{maxWidth: 160}}>
                                    <Select
                                      className="form-input text-xs font-bold" 
                                      style={{ textAlign: 'center' , height: 40}}
                                      value={draft.status}
                                      onChange={(val) => updateDraft(participant.student_id, { status: val as QuizParticipantStatus })}
                                      options={[
                                        { value: 'pending', label: lang === 'ar' ? 'لم يتم التقييم' : 'Not Evaluated' },
                                        { value: 'graded', label: lang === 'ar' ? 'تم التقييم' : 'Evaluated' },
                                        { value: 'excused', label: lang === 'ar' ? 'عذر' : 'Excused' },
                                      ]}
                                    />
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Bulk Save Footer */}
                  <div className="border-t border-border flex justify-center"  style={{marginTop: 'auto', paddingTop: 'var(--gap-lg)'}}>
                    <button
                      className="btn btn-primary btn-lg w-full font-bold" 
                      onClick={onSaveBatch}
                      disabled={saving}
                     style={{maxWidth: 384, height: 48, boxShadow: 'var(--shadow-lg)', transition: 'all 0.2s'}}>
                      {saving ? (
                        <div className="flex items-center gap-sm">
                          <div className="spinner-white" style={{ width: 16, height: 16 }} />
                          {lang === 'ar' ? 'جارٍ الحفظ...' : 'Saving...'}
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-md w-full">
                          <Save size={20} />
                          <span className=""  style={{letterSpacing: '0.025em'}}>{lang === 'ar' ? 'حفظ جميع الدرجات' : 'Save All Grades'}</span>
                        </div>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
