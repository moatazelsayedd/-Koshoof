import { FormEvent, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Upload, Search, X, Check, Calendar, BookOpen, Layers, CheckCircle2, AlertCircle } from 'lucide-react'
import { getCoursesWithAssignments } from '../api/courses'
import {
  createQuiz,
  getQuizAvailableSessions,
  getQuizzes,
  importQuizSessions,
} from '../api/quizzes'
import type { AvailableQuizSession, Course, Quiz } from '../types'
import { useLang } from '../context/LangContext'
import Select from '../components/ui/Select'
import { sounds } from '../utils/sounds'

// ── Component: ExamCreationSection ───────────────────────────────────────────
function ExamCreationSection({ form, setForm, onCreateExam, courses, creating, lang }: any) {
  return (
    <div className="card animate-slide-up"  style={{ height: '100%' , boxShadow: 'var(--shadow-sm)'}}>
      <div className="flex items-center gap-sm mb-md">
        <div className="flex-center" style={{ width: 40, height: 40, background: 'var(--accent-50)', color: 'var(--accent-600)', borderRadius: 10 }}>
          <Plus size={20} />
        </div>
        <h3 style={{ fontSize: 18, fontWeight: 700 }}>{lang === 'ar' ? 'إنشاء اختبار جديد' : 'Create New Exam'}</h3>
      </div>

      <form onSubmit={onCreateExam} className="flex-col gap-md">
        <div className="form-group">
          <label className="form-label">{lang === 'ar' ? 'اسم الاختبار' : 'Exam Name'}</label>
          <div style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
            <input
              className="form-input"
              style={{ paddingRight: 36 }}
              value={form.name}
              placeholder={lang === 'ar' ? 'مثال: الأختبار الأول' : 'e.g. Midterm Exam'}
              onChange={(e) => setForm((p: any) => ({ ...p, name: e.target.value }))}
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">{lang === 'ar' ? 'المادة الدراسية' : 'Subject'}</label>
          <Select
            className="form-input"
            value={form.course_id}
            onChange={(val) => setForm((p: any) => ({ ...p, course_id: val }))}
            options={[
              { value: '', label: lang === 'ar' ? 'اختر المادة' : 'Select subject' },
              ...courses.map((course: any) => ({ value: course.id, label: course.name }))
            ]}
          />
        </div>

        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="form-group">
            <label className="form-label">{lang === 'ar' ? 'تاريخ الاختبار' : 'Exam Date'}</label>
            <input
              className="form-input"
              type="date"
              value={form.date}
              style={{ padding: '0.4rem 0.75rem 0.6rem', display: 'flex', alignItems: 'center' }}
              onChange={(e) => setForm((p: any) => ({ ...p, date: e.target.value }))}
            />
          </div>
          <div className="form-group">
            <label className="form-label">{lang === 'ar' ? 'الدرجة النهائية' : 'Final Grade'}</label>
            <input
              className="form-input"
              type="number"
              min="0"
              step="0.5"
              value={form.max_grade}
              placeholder="100"
              onChange={(e) => setForm((p: any) => ({ ...p, max_grade: e.target.value }))}
            />
          </div>
        </div>

        <button className="btn btn-primary btn-full mt-sm" type="submit" disabled={creating} style={{ height: 48, fontSize: 16 }}>
          {creating ? (
            <div className="spinner" style={{ width: 18, height: 18, borderTopColor: '#fff' }} />
          ) : (
            <>
              <Plus size={18} />
              {lang === 'ar' ? 'إنشاء الاختبار' : 'Create Exam'}
            </>
          )}
        </button>
      </form>
    </div>
  )
}

// ── Component: ExamSelectionSection ──────────────────────────────────────────
function ExamSelectionSection({ quizzes, selectedQuizId, setSelectedQuizId, lang, onSelect }: any) {
  return (
    <div className="card animate-slide-up"  style={{ height: '100%', borderInlineStart: '4px solid var(--accent-500)' , boxShadow: 'var(--shadow-sm)'}}>
      <div className="flex items-center gap-sm mb-md">
        <div className="flex-center" style={{ width: 40, height: 40, background: 'var(--accent-50)', color: 'var(--accent-600)', borderRadius: 10 }}>
          <Layers size={20} />
        </div>
        <h3 style={{ fontSize: 18, fontWeight: 700 }}>{lang === 'ar' ? 'تحديد اختبار' : 'Select Exam'}</h3>
      </div>

      <p className="text-muted text-sm mb-md">
        {lang === 'ar'
          ? 'اختر اختباراً من القائمة لاستيراد حضور الطلاب من الجلسات المتاحة.'
          : 'Choose an exam from the list to import student attendance from available sessions.'}
      </p>

      <div className="form-group">
        <label className="form-label">{lang === 'ar' ? 'الاختبار' : 'Exam'}</label>
        <Select
          className="form-input"
          value={selectedQuizId}
          onChange={(val) => {
            setSelectedQuizId(val)
            if (val) onSelect(val)
          }}
          searchable={true}
          placeholder={lang === 'ar' ? 'ابحث عن اختبار...' : 'Search for an exam...'}
          options={[
            { value: '', label: lang === 'ar' ? 'اختر اختباراً' : 'Select exam' },
            ...quizzes.map((quiz: any) => ({
              value: quiz.id,
              label: `${quiz.name} (${quiz.participant_count} ${lang === 'ar' ? 'طالب' : 'students'})`,
            }))
          ]}
        />
      </div>

      {selectedQuizId && (
        <div className="mt-lg animate-fade-in">
          <div style={{ background: 'var(--color-surface)', padding: 16, borderRadius: 12, border: '1px dashed var(--color-border)' }}>
            <button
              className="btn btn-secondary btn-full"
              onClick={() => onSelect(selectedQuizId)}
              style={{ background: 'white' }}
            >
              <Upload size={16} />
              {lang === 'ar' ? 'فتح نافذة الاستيراد' : 'Open Import Modal'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Component: ImportAttendanceModal ─────────────────────────────────────────
function ImportAttendanceModal({ quiz, sessions, selectedSessionIds, onToggleSession, onImport, importing, onClose, lang }: any) {
  if (!quiz) return null

  const uniqueStudentsCount = useMemo(() => {
    const ids = new Set<string>()
    sessions
      .filter((s: any) => selectedSessionIds.includes(s.id))
      .forEach((s: any) => {
        s.present_student_ids?.forEach((id: string) => ids.add(id))
      })
    return ids.size
  }, [sessions, selectedSessionIds])

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-content animate-slide-up" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 650, padding: 0, overflow: 'hidden' }}>
        {/* Modal Header */}
        <div style={{ padding: '24px 24px 16px', background: 'var(--color-surface)', borderBottom: '1px solid var(--color-border)' }}>
          <div className="flex-between">
            <h2 style={{ fontSize: 22, fontWeight: 800 }}>{lang === 'ar' ? 'استيراد الحضور' : 'Import Attendance'}</h2>
            <button className="btn-icon" onClick={onClose}><X size={20} /></button>
          </div>
          <div className="mt-sm flex items-center gap-sm">
            <span className="badge badge-blue">{quiz.name}</span>
            <span className="text-muted text-xs flex items-center gap-xs" style={{ marginTop: '6px' }}>
              <Calendar size={13} />
              <span style={{ transform: 'translateY(-2.2px)' }}>{quiz.date}</span>
            </span>
          </div>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '24px', maxHeight: '60vh', overflowY: 'auto' }}>
          <h4 className="mb-md flex items-center gap-xs" style={{ fontSize: 15, fontWeight: 700 }}>
            <BookOpen size={16} color="var(--accent-600)" />
            {lang === 'ar' ? 'الجلسات المتاحة للمادة' : 'Available Sessions for Subject'}
          </h4>

          {sessions.length === 0 ? (
            <div className="empty-state" style={{ padding: '40px 0' }}>
              <AlertCircle size={40} />
              <p>{lang === 'ar' ? 'لا توجد جلسات متاحة للاستيراد' : 'No sessions available to import'}</p>
            </div>
          ) : (
            <div className="flex-col gap-sm">
              {sessions.map((session: any) => {
                const isSelected = selectedSessionIds.includes(session.id)
                return (
                  <div
                    key={session.id}
                    onClick={() => onToggleSession(session.id, !isSelected)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 16,
                      padding: 16,
                      borderRadius: 12,
                      border: `1.5px solid ${isSelected ? 'var(--accent-500)' : 'var(--color-border)'}`,
                      background: isSelected ? 'var(--accent-50)' : 'white',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div className="flex-center" style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      border: `2px solid ${isSelected ? 'var(--accent-500)' : 'var(--color-border)'}`,
                      background: isSelected ? 'var(--accent-500)' : 'transparent',
                      color: 'white',
                      flexShrink: 0
                    }}>
                      {isSelected && <Check size={14} strokeWidth={3} />}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{session.session_name}</div>
                      <div className="text-muted text-xs mt-xs">
                        {new Date(session.opened_at || '').toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                      </div>
                    </div>
                    <div style={{ textAlign: 'end' }}>
                      <div style={{ color: 'var(--color-success)', fontWeight: 800, fontSize: 15 }}>
                        {session.present_count}
                      </div>
                      <div className="text-muted" style={{ fontSize: 10, textTransform: 'uppercase' }}>
                        {lang === 'ar' ? 'حاضر' : 'Present'}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div style={{ padding: '20px 24px', background: 'var(--color-surface)', borderTop: '1px solid var(--color-border)' }}>
          <div className="flex-between gap-md">
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span className="text-muted" style={{ fontSize: 12 }}>
                {lang === 'ar' ? 'إجمالي الطلاب المختارين:' : 'Total students selected:'}
              </span>
              <span style={{ fontSize: 18, fontWeight: 800, color: 'var(--accent-700)' }}>
                {uniqueStudentsCount} {lang === 'ar' ? 'طالب حاضر' : 'unique present students'}
              </span>
            </div>
            <button
              className="btn btn-primary"
              onClick={onImport}
              disabled={importing || selectedSessionIds.length === 0}
              style={{ height: 48, paddingInline: 32, fontSize: 16 }}
            >
              {importing ? (
                <div className="spinner" style={{ width: 20, height: 20, borderTopColor: '#fff' }} />
              ) : (
                <>
                  <CheckCircle2 size={18} />
                  {lang === 'ar' ? 'استيراد الحضور' : 'Import Attendance'}
                </>
              )}
            </button>
          </div>
          <p style={{ marginTop: 12, fontSize: 11, color: 'var(--color-text-muted)', textAlign: 'center' }}>
            {lang === 'ar'
              ? 'ملاحظة: سيتم استيراد الطلاب الحاضرين فقط. سيتم تجاهل الغائبين والمؤجلين تلقائياً.'
              : 'Note: Only present students will be imported. Absent and excused students are filtered out automatically.'}
          </p>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default function ExamsPage() {
  const { lang, isRTL } = useLang()
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [selectedQuizId, setSelectedQuizId] = useState('')
  const [availableSessions, setAvailableSessions] = useState<AvailableQuizSession[]>([])
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([])
  const [showImportModal, setShowImportModal] = useState(false)

  const [form, setForm] = useState({ name: '', course_id: '', date: '', max_grade: '' })

  const selectedQuiz = useMemo(() => quizzes.find((q) => q.id === selectedQuizId) || null, [quizzes, selectedQuizId])

  const loadInitial = async () => {
    setLoading(true)
    try {
      const [quizRes, courseRes] = await Promise.all([getQuizzes(), getCoursesWithAssignments()])
      setQuizzes(quizRes.data)
      setCourses(courseRes.data)
      // if (quizRes.data.length > 0) setSelectedQuizId(quizRes.data[0].id) // Removed auto-selection for cleaner UX
    } catch (e) {
      console.error(e)
      setError(lang === 'ar' ? 'فشل تحميل بيانات الاختبارات' : 'Failed to load exams')
    } finally {
      setLoading(false)
    }
  }

  const loadAvailableSessions = async (quizId: string) => {
    if (!quizId) return
    try {
      const res = await getQuizAvailableSessions(quizId)
      setAvailableSessions(res.data)
    } catch (e) {
      console.error(e)
      setError(lang === 'ar' ? 'فشل تحميل الجلسات المتاحة' : 'Failed to load sessions')
    }
  }

  useEffect(() => {
    loadInitial()
  }, [])

  const handleOpenImport = async (quizId: string) => {
    sounds.click()
    setError('')
    await loadAvailableSessions(quizId)
    setShowImportModal(true)
  }

  const onCreateExam = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!form.name || !form.course_id || !form.date || !form.max_grade) {
      setError(lang === 'ar' ? 'يرجى استكمال بيانات الاختبار' : 'Please complete exam data')
      return
    }
    setCreating(true)
    try {
      const res = await createQuiz({
        name: form.name.trim(),
        course_id: form.course_id,
        date: form.date,
        max_grade: Number(form.max_grade),
      })
      const created = res.data
      setQuizzes((prev) => [created, ...prev])
      setSelectedQuizId(created.id)
      setForm({ name: '', course_id: '', date: '', max_grade: '' })
      sounds.success()
      setSuccessMsg(lang === 'ar' ? 'تم إنشاء الاختبار بنجاح' : 'Exam created successfully')
      setTimeout(() => setSuccessMsg(''), 3000)
    } catch (e) {
      console.error(e)
      setError(lang === 'ar' ? 'فشل إنشاء الاختبار' : 'Failed to create exam')
      sounds.error()
    } finally {
      setCreating(false)
    }
  }

  const onToggleSession = (sessionId: string, checked: boolean) => {
    sounds.click()
    setSelectedSessionIds((prev) => (checked ? [...prev, sessionId] : prev.filter((id) => id !== sessionId)))
  }

  const onImportParticipants = async () => {
    if (!selectedQuizId || selectedSessionIds.length === 0) return
    setImporting(true)
    setError('')
    try {
      await importQuizSessions(selectedQuizId, {
        sessionIds: selectedSessionIds,
        includePendingVerification: false,
        onlyImportNewStudents: false,
      })
      sounds.success()
      setSuccessMsg(lang === 'ar' ? 'تم استيراد الحضور بنجاح' : 'Attendance imported successfully')

      const quizzesRes = await getQuizzes()
      setQuizzes(quizzesRes.data)
      setShowImportModal(false)
      setSelectedSessionIds([])
      setTimeout(() => setSuccessMsg(''), 3000)
    } catch (e) {
      console.error(e)
      setError(lang === 'ar' ? 'فشل استيراد الطلاب من الجلسات' : 'Failed to import students')
      sounds.error()
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">{lang === 'ar' ? 'الاختبارات' : 'Exams'}</h1>
          <p className="page-subtitle">{lang === 'ar' ? 'إدارة الاختبارات والتقييمات الأكاديمية' : 'Manage exams and academic assessments'}</p>
        </div>
      </div>

      {error && <div className="notice-err mb-md animate-slide-up">{error}</div>}
      {successMsg && <div className="notice-success mb-md animate-slide-up">{successMsg}</div>}

      <div className="two-col" style={{ alignItems: 'stretch' }}>
        {/* Right Section: Create Exam */}
        <div style={{ order: isRTL ? 1 : 2 }}>
          <ExamCreationSection
            form={form}
            setForm={setForm}
            onCreateExam={onCreateExam}
            courses={courses}
            creating={creating}
            lang={lang}
          />
        </div>

        {/* Left Section: Select Exam */}
        <div style={{ order: isRTL ? 2 : 1 }}>
          <ExamSelectionSection
            quizzes={quizzes}
            selectedQuizId={selectedQuizId}
            setSelectedQuizId={setSelectedQuizId}
            lang={lang}
            onSelect={handleOpenImport}
          />
        </div>
      </div>

      {/* Import Modal */}
      {showImportModal && (
        <ImportAttendanceModal
          quiz={selectedQuiz}
          sessions={availableSessions}
          selectedSessionIds={selectedSessionIds}
          onToggleSession={onToggleSession}
          onImport={onImportParticipants}
          importing={importing}
          onClose={() => { sounds.click(); setShowImportModal(false); }}
          lang={lang}
        />
      )}

      {loading && (
        <div className="loading-center" style={{ position: 'fixed', inset: 0, background: 'rgba(255,255,255,0.5)', zIndex: 50 }}>
          <div className="spinner spinner-lg" />
        </div>
      )}
    </div>
  )
}
