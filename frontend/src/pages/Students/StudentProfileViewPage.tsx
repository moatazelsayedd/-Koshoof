import { useEffect, useState, useRef } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { getStudentMe } from '../../api/students'
import { useLang } from '../../context/LangContext'
import { formatNumber, formatPercent } from '../../utils/format'
import { sounds } from '../../utils/sounds'
import { resolveImageUrl } from '../../utils/imageUrl'
import { initCardTilts } from '../../utils/glass-effects'
import type { StudentProfile } from '../../types'

export default function StudentProfileViewPage() {
  const navigate = useNavigate()
  const { t, lang, isRTL } = useLang()
  const pageRef = useRef<HTMLDivElement>(null)

  const [student, setStudent] = useState<StudentProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    getStudentMe()
      .then((res) => setStudent(res.data))
      .catch(() => { setError(t('failed_load_profile') || 'Failed to load profile'); sounds.error() })
      .finally(() => setLoading(false))
  }, [t])

  useEffect(() => {
    if (!loading && !error) {
      const cleanup = initCardTilts(pageRef.current)
      return cleanup
    }
  }, [loading, error])

  if (loading) return <div className="page active"><div className="tbl-empty">{t('loading')}</div></div>
  if (error && !student) return <div className="page active"><div className="notice-err">{error}</div></div>
  if (!student) return <div className="page active"><div className="tbl-empty">{t('no_data')}</div></div>

  const totalAtt = student.stats.present_count + student.stats.absent_count
  const pct = totalAtt > 0 ? Math.round((student.stats.present_count / totalAtt) * 100) : 0
  const attColor = pct >= 75 ? 'var(--c-green)' : pct >= 50 ? 'var(--c-amber)' : 'var(--c-red)'

  return (
    <div className="page active student-profile-redesign" ref={pageRef}>
      {/* Page Header */}
      <div className="profile-actions" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>{isRTL ? 'الصفحة الشخصية' : 'My Profile'}</h1>
          <p className="page-sub" style={{ color: 'var(--c-text-3)', fontSize: 13 }}>
            {isRTL ? 'نظرة عامة على حسابك الأكاديمي' : 'Overview of your academic account'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link
            to="/student/settings"
            className="btn btn-primary"
            onClick={() => sounds.navigate()}
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            {isRTL ? 'إعدادات الحساب' : 'Account Settings'}
          </Link>
          <button className="btn btn-secondary" onClick={() => { sounds.click(); navigate(-1) }}>
            {t('back')}
          </button>
        </div>
      </div>

      {/* Hero Section */}
      <div className="profile-hero" style={{ marginBottom: '2rem' }}>
        <div className="profile-photo">
          {student.photo_url ? (
            <img src={resolveImageUrl(student.photo_url)} alt={student.full_name} />
          ) : (
            <div className="profile-photo-placeholder">
              {student.full_name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        <div className="profile-info">
          <div className="title-row">
            <h1 className="page-title" style={{ marginBottom: 0 }}>{student.full_name}</h1>
            <span className={`badge ${student.is_account_activated ? 'badge-green' : 'badge-red'}`}>
              {student.is_account_activated
                ? (isRTL ? 'تسجيل الدخول مفعل' : 'Login Enabled')
                : (isRTL ? 'تسجيل الدخول غير مفعل' : 'Login Disabled')}
            </span>
          </div>
          <p className="page-sub" style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: 'var(--color-info)', fontWeight: 600 }}>{student.student_code || '—'}</span>
            <span style={{ opacity: 0.4 }}>•</span>
            <span>{t(`year_${student.year?.toLowerCase()}` as any) || student.year}</span>
          </p>

          <div className="stats-grid" style={{ marginTop: '0.5rem' }}>
            <div className="metric-card-simple">
              <span className="val" style={{ color: attColor }}>{formatPercent(pct, lang)}</span>
              <span className="lbl">{isRTL ? 'نسبة الحضور' : 'Attendance'}</span>
            </div>
            <div className="metric-card-simple">
              <span className="val" style={{ color: 'var(--color-success)' }}>{formatNumber(student.stats.present_count, lang)}</span>
              <span className="lbl">{t('present')}</span>
            </div>
            <div className="metric-card-simple">
              <span className="val" style={{ color: 'var(--color-error)' }}>{formatNumber(student.stats.absent_count, lang)}</span>
              <span className="lbl">{t('absent')}</span>
            </div>
            <div className="metric-card-simple">
              <span className="val" style={{ color: 'var(--color-info)' }}>{formatNumber(student.courses.length, lang)}</span>
              <span className="lbl">{isRTL ? 'المواد' : 'Courses'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Personal Details Card */}
      <div className="profile-card" style={{ marginBottom: '2rem' }}>
        <h3 className="card-title">{isRTL ? 'تفاصيل الحساب' : 'Account Details'}</h3>
        <div className="detail-grid">
          <div className="detail-item">
            <span className="detail-label">{isRTL ? 'البريد الإلكتروني' : 'Email'}</span>
            <span className="detail-value">{student.email || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-label">{isRTL ? 'السنة الدراسية' : 'Academic Year'}</span>
            <span className="detail-value">{t(`year_${student.year?.toLowerCase()}` as any) || student.year}</span>
          </div>
          <div className="detail-item">
            <span className="detail-label">{isRTL ? 'هاتف الطالب' : 'Student Phone'}</span>
            <span className="detail-value">{student.student_phone || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-label">{isRTL ? 'هاتف ولي الأمر' : 'Parent Phone'}</span>
            <span className="detail-value">{student.parent_phone || '—'}</span>
          </div>
          <div className="detail-item">
            <span className="detail-label">{isRTL ? 'تيليجرام الطالب' : 'Telegram'}</span>
            <span className="detail-value">
              {student.telegram_student_id
                ? <span style={{ color: 'var(--color-success)' }}>{isRTL ? 'مرتبط ✓' : 'Linked ✓'}</span>
                : <span style={{ opacity: 0.6 }}>{isRTL ? 'غير مرتبط' : 'Not Linked'}</span>}
            </span>
          </div>
          <div className="detail-item">
            <span className="detail-label">{isRTL ? ' تيليجرام ولي الأمر' : 'Parent Telegram Link'}</span>
            <span className="detail-value">
              {student.student_code && (student.student_code.startsWith('@') || !/^\d+$/.test(student.student_code)) ? (
                <a
                  href={`https://t.me/${student.student_code.replace('@', '')}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--color-info)', fontWeight: 600, textDecoration: 'none' }}
                >
                  {student.student_code}
                </a>
              ) : (
                <span style={{ opacity: 0.5 }}>{isRTL ? 'غير مرتبط' : 'Not Linked'}</span>
              )}
            </span>
          </div>
        </div>
        {student.bio && (
          <div style={{ marginTop: 20, paddingTop: 20, borderTop: '1px solid var(--color-border)' }}>
            <span className="detail-label" style={{ display: 'block', marginBottom: 8 }}>
              {isRTL ? 'النبذة الشخصية' : 'Bio'}
            </span>
            <p className="detail-value" style={{ lineHeight: 1.7, color: 'var(--c-text-2)' }}>{student.bio}</p>
          </div>
        )}
      </div>

      {/* Content Grid */}
      <div className="profile-grid" style={{ marginBottom: '2rem' }}>
        {/* Grades Card */}
        <div className="profile-card">
          <div className="card-title">
            <span>{isRTL ? 'سجل الدرجات' : 'Grades History'}</span>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => { sounds.click(); navigate(`/grades?studentId=${student.id}`) }}
              style={{ color: 'var(--accent-400)', fontSize: 13, padding: '4px 8px' }}
            >
              {isRTL ? 'عرض الكل' : 'View All'}
            </button>
          </div>
          {student.quiz_history.length === 0 ? (
            <p className="text-muted">{isRTL ? 'لا توجد درجات مسجلة.' : 'No grades recorded yet.'}</p>
          ) : (
            <div className="table-wrapper" style={{ border: 'none' }}>
              <table style={{ fontSize: 13 }}>
                <thead>
                  <tr>
                    <th>{isRTL ? 'الاختبار' : 'Quiz'}</th>
                    <th>{isRTL ? 'الحالة' : 'Status'}</th>
                    <th>{isRTL ? 'الدرجة' : 'Grade'}</th>
                  </tr>
                </thead>
                <tbody>
                  {student.quiz_history.slice(0, 6).map((q, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 600 }}>{q.quiz_name}</td>
                      <td>
                        <span className={`badge badge-${q.status === 'graded' ? 'green' : q.status === 'excused' ? 'yellow' : q.status === 'absent' ? 'red' : 'gray'}`}>
                          {isRTL
                            ? (q.status === 'graded' ? 'تم التقييم' : q.status === 'excused' ? 'بعذر' : q.status === 'absent' ? 'غائب' : 'لم يقيم')
                            : q.status}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700, color: 'var(--accent-600)' }}>
                        {q.grade !== null ? `${formatNumber(Number(q.grade), lang)} / ${formatNumber(Number(q.max_grade || 0), lang)}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Courses Card */}
          <div className="profile-card" style={{ padding: '1.5rem' }}>
            <h3 className="card-title" style={{ fontSize: 16, marginBottom: '1rem' }}>
              {isRTL ? 'المواد المسجلة' : 'Enrolled Courses'}
            </h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {student.courses.length === 0
                ? <p className="text-muted">{isRTL ? 'لا يوجد مواد مسجلة.' : 'No courses enrolled.'}</p>
                : student.courses.map((c, i) => (
                  <div key={i} className="course-tag-redesign" style={{ padding: '8px 12px', fontSize: 13 }}>
                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent-500)' }} />
                    {c}
                  </div>
                ))}
            </div>
          </div>

          {/* Attendance Summary */}
          <div className="profile-card" style={{ padding: '1.5rem' }}>
            <h3 className="card-title" style={{ fontSize: 13, fontWeight: 600, color: 'var(--c-text-3)', textTransform: 'uppercase', marginBottom: 20, letterSpacing: '.1em' }}>
              {t('attendance_summary')}
            </h3>
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <div style={{ fontSize: 36, fontWeight: 700, color: attColor, marginBottom: 4 }}>
                {formatPercent(pct, lang)}
              </div>
              <div style={{ fontSize: 12, color: 'var(--c-text-3)', fontWeight: 500 }}>
                {t('overall_attendance_rate')}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: 'rgba(0,166,0,0.05)', borderRadius: 8, border: '1px solid rgba(0,166,0,0.1)' }}>
                <span style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{t('presence')}</span>
                <span style={{ fontWeight: 600, color: 'var(--c-green)' }}>{formatNumber(student.stats.present_count, lang)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: 'rgba(239,68,68,0.05)', borderRadius: 8, border: '1px solid rgba(239,68,68,0.1)' }}>
                <span style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{t('absence')}</span>
                <span style={{ fontWeight: 600, color: 'var(--c-red)' }}>{formatNumber(student.stats.absent_count, lang)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: 'rgba(255,255,255,0.03)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
                <span style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{t('total_sessions')}</span>
                <span style={{ fontWeight: 600 }}>{formatNumber(student.stats.total_sessions, lang)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Attendance History Card */}
      <div className="profile-card">
        <div className="card-title">
          <span>{t('full_attendance_history')}</span>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => { sounds.click(); navigate('/attendance') }}
            style={{ color: 'var(--accent-400)', fontSize: 13, padding: '4px 8px' }}
          >
            {isRTL ? 'عرض الكل' : 'View All'}
          </button>
        </div>
        {student.attendance_history.length === 0 ? (
          <p className="text-muted">{t('no_history_records')}</p>
        ) : (
          <div className="table-wrapper" style={{ border: 'none' }}>
            <table>
              <thead>
                <tr>
                  <th>{t('course')}</th>
                  <th>{t('session_name')}</th>
                  <th>{t('status')}</th>
                  <th>{t('recorded_at')}</th>
                </tr>
              </thead>
              <tbody>
                {student.attendance_history.slice(0, 10).map((rec, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: 600 }}>{rec.course_name}</td>
                    <td>{rec.session_name}</td>
                    <td>
                      <span className={`badge badge-${rec.status}`}>
                        <span className="badge-dot" style={{ backgroundColor: rec.status === 'present' ? 'var(--c-green)' : 'var(--c-red)' }} />
                        {rec.status === 'present'
                          ? ((rec as any).verification_reason && ((rec as any).verification_reason.includes('تظلم') || (rec as any).verification_reason.toLowerCase().includes('appeal'))
                            ? (isRTL ? 'حاضر (بالتظلم)' : 'Present (Appeal)')
                            : t('present'))
                          : t(rec.status as any)}
                      </span>
                    </td>
                    <td style={{ color: 'var(--c-cyan)', fontSize: 12 }}>
                      {new Date(rec.recorded_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
