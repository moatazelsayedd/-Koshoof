import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import {
  getAppeals,
  getMyAppeals,
  submitAppeal,
  respondToAppeal,
  getEligibleSessionsForAppeal,
  Appeal,
  EligibleSession,
} from '../../api/appeals'
import { getCourses } from '../../api/courses'
import { useAuth } from '../../context/AuthContext'
import { useLang } from '../../context/LangContext'
import { sounds } from '../../utils/sounds'
import type { Course } from '../../types'
import Select from '../../components/ui/Select'

// ── Attendance status badge labels ────────────────────────────────────────────

const ATTENDANCE_LABEL: Record<string, { ar: string; cls: string }> = {
  present: { ar: 'حاضر', cls: 'badge badge-green' },
  absent: { ar: 'غائب', cls: 'badge badge-red' },
  pending_verification: { ar: 'قيد المراجعة', cls: 'badge badge-yellow' },
}

function AttendanceBadge({ status }: { status: string | null }) {
  if (!status) return null
  const meta = ATTENDANCE_LABEL[status]
  if (!meta) return <span className="badge">{status}</span>
  return <span className={meta.cls}>{meta.ar}</span>
}

// ── Session option helpers ────────────────────────────────────────────────────

function sessionOptionLabel(s: EligibleSession): string {
  if (!s.is_eligible) {
    return `${s.session_name}  —  ${s.ineligible_reason ?? 'غير مؤهلة'}`
  }
  const statusLabel = s.attendance_status ? ` (${ATTENDANCE_LABEL[s.attendance_status]?.ar ?? s.attendance_status})` : ''
  return `${s.session_name}${statusLabel}`
}

// ─────────────────────────────────────────────────────────────────────────────

export default function AppealsPage() {
  const { user } = useAuth()
  const { t, lang, isRTL } = useLang()

  const [appeals, setAppeals] = useState<Appeal[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [eligibleSessions, setEligibleSessions] = useState<EligibleSession[]>([])
  const [loadingSessions, setLoadingSessions] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Student submit form
  const [showSubmitModal, setShowSubmitModal] = useState(false)
  const [submitForm, setSubmitForm] = useState({
    course_id: '',
    session_id: '',
    appeal_type: 'absence' as 'absence' | 'other',
    reason: '',
    proof_url: '',
  })
  // Eligibility warning shown inline when selected session is blocked
  const [sessionEligibilityWarning, setSessionEligibilityWarning] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Instructor review
  const [reviewAppeal, setReviewAppeal] = useState<Appeal | null>(null)
  const [reviewReason, setReviewReason] = useState('')
  const [reviewFilter, setReviewFilter] = useState('')

  const isStudent = user?.role === 'student'

  // ── Auto-dismiss success toast ──────────────────────────────────────────────
  useEffect(() => {
    if (!success) return
    const t = setTimeout(() => setSuccess(''), 4000)
    return () => clearTimeout(t)
  }, [success])

  // ── Load appeals + courses ──────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [appealsRes, crsRes] = await Promise.all([
        isStudent ? getMyAppeals() : getAppeals(reviewFilter || undefined),
        getCourses(),
      ])
      setAppeals(appealsRes.data)
      setCourses(crsRes.data)
    } catch {
      setError(isRTL ? 'تعذّر تحميل البيانات.' : 'Failed to load appeals')
    } finally {
      setLoading(false)
    }
  }, [isStudent, reviewFilter, isRTL])

  useEffect(() => { loadData() }, [loadData])

  // ── When course changes, fetch eligible sessions from backend ───────────────
  const handleCourseChange = async (course_id: string) => {
    setSubmitForm(f => ({ ...f, course_id, session_id: '' }))
    setEligibleSessions([])
    setSessionEligibilityWarning('')
    if (!course_id) return

    setLoadingSessions(true)
    try {
      const res = await getEligibleSessionsForAppeal(course_id)
      setEligibleSessions(res.data)
    } catch {
      // Silently ignore — session dropdown will be empty
    } finally {
      setLoadingSessions(false)
    }
  }

  // ── When session changes, check eligibility immediately ────────────────────
  const handleSessionChange = (session_id: string) => {
    setSubmitForm(f => ({ ...f, session_id }))
    setSessionEligibilityWarning('')
    if (!session_id) return

    const found = eligibleSessions.find(s => s.session_id === session_id)
    if (!found) return

    if (!found.is_eligible) {
      setSessionEligibilityWarning(found.ineligible_reason ?? 'هذه الجلسة غير مؤهلة لتقديم التظلم.')
    }
  }

  // ── Student submit ──────────────────────────────────────────────────────────
  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSuccess(''); setSubmitting(true)

    // Frontend guard: session is required
    if (!submitForm.session_id) {
      setError(isRTL ? 'يجب اختيار الجلسة التي تريد التظلم عنها.' : 'Please select the session for this grievance.')
      setSubmitting(false); return
    }

    // Frontend guard: block ineligible sessions
    const chosen = eligibleSessions.find(s => s.session_id === submitForm.session_id)
    if (chosen && !chosen.is_eligible) {
      setError(chosen.ineligible_reason ?? 'هذه الجلسة غير مؤهلة لتقديم التظلم.')
      setSubmitting(false); return
    }

    if (!submitForm.reason || submitForm.reason.trim().length < 3) {
      setError(isRTL ? 'الرجاء كتابة سبب التظلم (3 أحرف على الأقل).' : 'Please enter a reason (at least 3 characters).')
      setSubmitting(false); return
    }

    try {
      await submitAppeal({
        course_id: submitForm.course_id,
        session_id: submitForm.session_id,
        appeal_type: submitForm.appeal_type,
        reason: submitForm.reason,
        proof_url: submitForm.proof_url || undefined,
      })
      sounds.success()
      setSuccess(isRTL ? 'تم تقديم التظلم بنجاح.' : 'Appeal submitted successfully.')
      setShowSubmitModal(false)
      setSubmitForm({ course_id: '', session_id: '', appeal_type: 'absence', reason: '', proof_url: '' })
      setEligibleSessions([])
      loadData()
    } catch (err: any) {
      const detail = err?.response?.data?.detail
      if (Array.isArray(detail)) {
        setError(detail.map((d: any) => d.msg).join(' | '))
      } else {
        setError(detail || (isRTL ? 'فشل تقديم التظلم.' : 'Failed to submit appeal.'))
      }
      sounds.error()
    } finally {
      setSubmitting(false)
    }
  }

  // ── Instructor respond ──────────────────────────────────────────────────────
  const handleInstructorRespond = async (appealStatus: 'approved' | 'rejected') => {
    if (!reviewAppeal) return
    if (!reviewReason.trim()) {
      setError(isRTL ? 'يجب كتابة سبب القرار.' : 'A response reason is required.'); return
    }
    setSubmitting(true); setError(''); setSuccess('')
    try {
      await respondToAppeal(reviewAppeal.id, { status: appealStatus, instructor_reason: reviewReason })
      sounds.success()
      setSuccess(
        appealStatus === 'approved'
          ? (isRTL ? 'تم قبول التظلم وتحديث سجل الحضور تلقائياً.' : 'Appeal approved. Attendance updated automatically.')
          : (isRTL ? 'تم رفض التظلم.' : 'Appeal rejected.')
      )
      setReviewAppeal(null)
      setReviewReason('')
      loadData()   // refresh list so attendance_status reflects the change
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to review appeal'); sounds.error()
    } finally {
      setSubmitting(false)
    }
  }

  // ── Render helpers ──────────────────────────────────────────────────────────
  const renderStatus = (s: string) => {
    if (s === 'approved') return <span className="badge badge-green">{t('appeal_approve' as any)}</span>
    if (s === 'rejected') return <span className="badge badge-red">{t('appeal_reject' as any)}</span>
    return <span className="badge badge-yellow">{t('pending_verification' as any)}</span>
  }

  const renderType = (t_str: string) => {
    if (t_str === 'absence') return t('type_absence' as any)
    return t('type_other' as any)
  }

  // ── Eligible-session select options (with disabled flags) ───────────────────
  const sessionOptions = [
    {
      value: '',
      label: loadingSessions
        ? (isRTL ? 'جاري التحميل...' : 'Loading...')
        : (isRTL ? '-- اختر الجلسة --' : '-- Select session --'),
    },
    ...eligibleSessions.map(s => ({
      value: s.session_id,
      label: sessionOptionLabel(s),
      disabled: !s.is_eligible,
    })),
  ]

  const chosenSession = eligibleSessions.find(s => s.session_id === submitForm.session_id)

  // ── JSX ─────────────────────────────────────────────────────────────────────
  return (
    <div className="page active">
      <div className="page-header">
        <h1 className="page-title">{isStudent ? t('appeals_my' as any) : t('appeals_title' as any)}</h1>
        <div className="sub-actions">
          {!isStudent && (
            <Select
              className="form-input"
              style={{ width: 140 }}
              value={reviewFilter}
              onChange={setReviewFilter}
              options={[
                { value: '', label: t('filter_all') || 'الكل' },
                { value: 'pending', label: t('pending_verification' as any) },
                { value: 'approved', label: t('appeal_approve' as any) },
                { value: 'rejected', label: t('appeal_reject' as any) },
              ]}
            />
          )}
          {isStudent && (
            <button className="btn btn-primary" onClick={() => { sounds.click(); setShowSubmitModal(true) }}>
              {t('appeals_submit' as any)}
            </button>
          )}
        </div>
      </div>

      {error && <div className="notice-err" style={{ marginBottom: 16 }}>{error}</div>}
      {success && <div className="notice-success" style={{ marginBottom: 16 }}>{success}</div>}

      <div className="card"  style={{ padding: 0 , boxShadow: 'var(--shadow-sm)'}}>
        {loading ? (
          <div className="loading-center"><div className="spinner" /></div>
        ) : appeals.length === 0 ? (
          <div className="empty-state">{t('no_appeals' as any)}</div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead><tr>
                {!isStudent && <th>{t('student_name' as any) || 'Student'}</th>}
                <th style={{ padding: '12px 16px' }}>{t('course')}</th>
                <th style={{ padding: '12px 16px' }}>{t('session_name' as any)}</th>
                <th style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>{t('appeal_type' as any)}</th>
                <th style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>{t('appeal_status' as any)}</th>
                {!isStudent && (
                  <th style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                    {isRTL ? 'حالة الحضور' : 'Attendance'}
                  </th>
                )}
                <th style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>{t('date')}</th>
                <th style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>{t('review_status' as any)}</th>
              </tr></thead>
              <tbody>
                {appeals.map(ap => (
                  <tr key={ap.id}>
                    {!isStudent && (
                      <td style={{ fontWeight: 600, padding: '12px 16px' }}>
                        {ap.student_name}<br /><small className="text-muted">{ap.student_code}</small>
                      </td>
                    )}
                    <td style={{ fontWeight: 500, padding: '12px 16px' }}>{ap.course_name}</td>
                    <td style={{ padding: '12px 16px' }}>{ap.session_name || (isRTL ? '-- لا يوجد --' : '-- N/A --')}</td>
                    <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>{renderType(ap.appeal_type)}</td>
                    <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>{renderStatus(ap.status)}</td>
                    {!isStudent && (
                      <td style={{ padding: '12px 16px' }}>
                        <AttendanceBadge status={ap.attendance_status} />
                      </td>
                    )}
                    <td style={{ color: 'var(--color-text-muted)', fontSize: 13, padding: '12px 16px', whiteSpace: 'nowrap' }}>
                      {new Date(ap.created_at).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                    </td>
                    <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                      {!isStudent && ap.status === 'pending' ? (
                        <button className="btn btn-secondary btn-sm" onClick={() => { sounds.click(); setReviewAppeal(ap); setReviewReason('') }}>
                          {t('review_appeal' as any)}
                        </button>
                      ) : (
                        <button
                          className="btn btn-ghost btn-sm"
                          style={{ opacity: 0.8, paddingInline: 0, cursor: 'pointer' }}
                          onClick={() => { sounds.click(); setReviewAppeal(ap); setReviewReason(ap.instructor_reason || '') }}
                        >
                          {ap.status !== 'pending' ? t('reviewed' as any) : t('pending_verification' as any)}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Student Submit Modal ── */}
      {showSubmitModal && createPortal(
        <div className="modal-backdrop" onClick={() => { sounds.click(); setShowSubmitModal(false) }}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 800, width: '94vw', padding: 'var(--gap-lg)' }}>
            <h2 style={{ fontSize: 20, marginBottom: 20 }}>{t('appeals_submit' as any)}</h2>

            {error && <div className="notice-err" style={{ marginBottom: 16 }}>{error}</div>}

            <form onSubmit={handleStudentSubmit}>
              {/* Course */}
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label className="form-label">{t('course')}</label>
                <Select
                  className="form-input"
                  value={submitForm.course_id}
                  onChange={(val: string) => handleCourseChange(val)}
                  options={[
                    { value: '', label: t('select_course') },
                    ...courses.map(c => ({ value: c.id, label: c.name })),
                  ]}
                  required
                />
              </div>

              {/* Session — required, with eligibility labels */}
              <div className="form-group" style={{ marginBottom: 4 }}>
                <label className="form-label">
                  {isRTL ? 'الجلسة' : 'Session'}
                  <span style={{ color: 'var(--c-red)', marginInlineStart: 4 }}>*</span>
                </label>
                <Select
                  className="form-input"
                  value={submitForm.session_id}
                  onChange={handleSessionChange}
                  options={sessionOptions}
                  required
                />
              </div>

              {/* Inline eligibility warning */}
              {sessionEligibilityWarning && (
                <div className="notice-err" style={{ marginBottom: 12, padding: '8px 12px', fontSize: 13 }}>
                  ⚠ {sessionEligibilityWarning}
                </div>
              )}

              {/* Eligible badge if session is OK */}
              {chosenSession?.is_eligible && (
                <div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--c-green)' }}>
                  <span>✓</span>
                  <span>{isRTL ? 'هذه الجلسة مؤهلة لتقديم التظلم.' : 'This session is eligible for a grievance.'}</span>
                  <AttendanceBadge status={chosenSession.attendance_status} />
                </div>
              )}

              {/* Appeal type */}
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label className="form-label">{t('appeal_type' as any)}</label>
                <Select
                  className="form-input"
                  value={submitForm.appeal_type}
                  onChange={(val: string) => setSubmitForm({ ...submitForm, appeal_type: val as any })}
                  options={[
                    { value: 'absence', label: t('type_absence' as any) },
                    { value: 'other', label: t('type_other' as any) },
                  ]}
                  required
                />
              </div>

              {/* Reason */}
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label className="form-label">{t('appeal_reason' as any)}</label>
                <textarea
                  className="form-input"
                  rows={4}
                  value={submitForm.reason}
                  onChange={e => setSubmitForm({ ...submitForm, reason: e.target.value })}
                  style={{ resize: 'none' }}
                  required
                />
              </div>

              {/* Proof */}
              <div className="form-group" style={{ marginBottom: 32 }}>
                <label className="form-label">{t('appeal_proof' as any)}</label>
                <input
                  type="url"
                  className="form-input"
                  placeholder="e.g. Google Drive link to medical note"
                  value={submitForm.proof_url}
                  onChange={e => setSubmitForm({ ...submitForm, proof_url: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost" onClick={() => { setShowSubmitModal(false); setError('') }}>
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting || !!sessionEligibilityWarning || !submitForm.session_id}
                >
                  {submitting ? t('loading') : t('submit_appeal' as any)}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── Appeal Details / Review Modal ── */}
      {reviewAppeal && createPortal(
        <div className="modal-backdrop" onClick={() => { sounds.click(); setReviewAppeal(null) }}>
          <div className="modal-content animate-slide-up" onClick={e => e.stopPropagation()} style={{ maxWidth: 1000, width: '94vw', padding: 'var(--gap-xl)' }}>
            <h2 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 20 }}>
              {reviewAppeal.status === 'pending' ? t('review_appeal' as any) : t('view_appeal_details' as any)}
            </h2>

            {error && <div className="notice-err" style={{ marginBottom: 16 }}>{error}</div>}

            <div className="detail-grid" style={{
              background: 'var(--color-surface)',
              padding: 24,
              borderRadius: 16,
              marginBottom: 24,
              border: '1px solid var(--color-border)',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '20px',
            }}>
              {!isStudent && (
                <div className="detail-item">
                  <span className="detail-label">{isRTL ? 'الطالب: ' : 'Student'}</span>
                  <span className="detail-value">
                    {reviewAppeal.student_name}{' '}
                    {reviewAppeal.student_code && <small className="text-muted">{reviewAppeal.student_code}</small>}
                  </span>
                </div>
              )}
              <div className="detail-item">
                <span className="detail-label">{isRTL ? ' المقرر: ' : 'Course'}</span>
                <span className="detail-value">{reviewAppeal.course_name}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">{isRTL ? 'المحاضرة: ' : 'Lecture'}</span>
                <span className="detail-value">{reviewAppeal.session_name || (isRTL ? '-- لا يوجد --' : '-- N/A --')}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">{isRTL ? 'النوع: ' : 'Type'}</span>
                <span className="detail-value">{renderType(reviewAppeal.appeal_type)}</span>
              </div>

              {/* Attendance status — important context for instructor */}
              {!isStudent && (
                <div className="detail-item">
                  <span className="detail-label">{isRTL ? 'حالة الحضور الحالية: ' : 'Attendance Status'}</span>
                  <span className="detail-value">
                    <AttendanceBadge status={reviewAppeal.attendance_status} />
                    {!reviewAppeal.attendance_status && <span className="text-muted">—</span>}
                  </span>
                </div>
              )}

              <div className="detail-item" style={{ gridColumn: '1 / -1' }}>
                <span className="detail-label">{isRTL ? 'السبب: ' : 'Reason'}</span>
                <span className="detail-value" style={{ fontSize: 15, lineHeight: 1.6 }}>{reviewAppeal.reason}</span>
              </div>
              {reviewAppeal.proof_url && (
                <div className="detail-item" style={{ gridColumn: '1 / -1' }}>
                  <span className="detail-label">{isRTL ? 'الإثبات: ' : 'Proof'}</span>
                  <span className="detail-value">
                    <a href={reviewAppeal.proof_url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm" style={{ marginTop: 4 }}>
                      {isRTL ? 'عرض الرابط' : 'View Link'}
                    </a>
                  </span>
                </div>
              )}
            </div>

            {/* Approval note: what happens on approve */}
            {reviewAppeal.status === 'pending' && !isStudent && (
              <div style={{
                background: 'rgba(0,166,0,0.07)',
                border: '1px solid rgba(0,166,0,0.2)',
                borderRadius: 10,
                padding: '10px 16px',
                marginBottom: 16,
                fontSize: 13,
                color: 'var(--c-green)',
              }}>
                {isRTL
                  ? '✓ عند القبول: سيتم تحديث سجل الحضور إلى "حاضر" تلقائياً في نفس العملية.'
                  : '✓ On approval: Attendance will be automatically updated to "Present" atomically.'}
              </div>
            )}

            <div className="form-group" style={{ marginBottom: 32 }}>
              <label className="form-label" style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>
                {t('appeal_instructor_reason' as any)}
              </label>
              <textarea
                className="form-input"
                rows={4}
                value={reviewReason}
                onChange={e => setReviewReason(e.target.value)}
                placeholder={t('provide_reason' as any) || ''}
                style={{
                  resize: 'none',
                  padding: 16,
                  fontSize: 15,
                  background: (reviewAppeal.status !== 'pending') ? 'var(--accent-50)' : undefined,
                  borderColor: (reviewAppeal.status !== 'pending') ? 'var(--accent-200)' : undefined,
                }}
                disabled={reviewAppeal.status !== 'pending' || isStudent}
              />
              {reviewAppeal.status === 'pending' && !isStudent && (
                <p className="form-hint" style={{ marginTop: 8 }}>
                  {isRTL ? 'إلزامي. سيتم إرسال هذا الرد للطالب.' : 'Required. This will be sent as feedback to the student.'}
                </p>
              )}
            </div>

            <div style={{ display: 'flex', gap: 12, justifyContent: 'space-between' }}>
              <button type="button" className="btn btn-ghost" onClick={() => { setReviewAppeal(null); setError('') }}>
                {t('cancel')}
              </button>
              {reviewAppeal.status === 'pending' && !isStudent && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--c-red)', border: '1px solid rgba(239,68,68,0.3)' }}
                    onClick={() => handleInstructorRespond('rejected')}
                    disabled={submitting}
                  >
                    {submitting ? '...' : t('appeal_reject' as any)}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ background: 'rgba(0,166,0,0.1)', color: 'var(--c-green)', border: '1px solid rgba(0,166,0,0.3)' }}
                    onClick={() => handleInstructorRespond('approved')}
                    disabled={submitting}
                  >
                    {submitting ? '...' : t('appeal_approve' as any)}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
