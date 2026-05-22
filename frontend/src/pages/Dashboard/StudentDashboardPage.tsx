import { useEffect, useState, useRef } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { getStudentMe } from '../../api/students'
import { useLang } from '../../context/LangContext'
import { useAuth } from '../../context/AuthContext'
import { isFeatureEnabled } from '../../utils/features'
import { formatNumber, formatPercent, formatDate } from '../../utils/format'
import { sounds } from '../../utils/sounds'
import { initCardTilts } from '../../utils/glass-effects'
import type { StudentProfile } from '../../types'

export default function StudentDashboardPage() {
  const { t, lang } = useLang()
  const { user } = useAuth()
  const pageRef = useRef<HTMLDivElement>(null)
  const features = useOutletContext<Record<string, any>>() || {}

  const [student, setStudent] = useState<StudentProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    getStudentMe()
      .then(r => setStudent(r.data))
      .catch(() => { setError(t('failed_load_profile')); sounds.error() })
      .finally(() => setLoading(false))
  }, [t])

  useEffect(() => {
    if (!loading && !error) {
      const cleanup = initCardTilts(pageRef.current)
      return cleanup
    }
  }, [loading, error])

  if (loading) return <div className="page-wrap"><div className="tbl-empty">{t('loading')}</div></div>
  if (error) return (
    <div className="page-wrap">
      <div className="notice-err" style={{ marginBottom: 12 }}>{error}</div>
      <button className="btn btn-secondary" onClick={() => { sounds.click(); window.location.reload() }}>{t('retry')}</button>
    </div>
  )
  if (!student) return null

  const firstName = (student.full_name || 'طالب').split(' ')[0]
  const presentCount = student.stats?.present_count || 0
  const absentCount = student.stats?.absent_count || 0
  const totalAtt = presentCount + absentCount
  const pct = totalAtt > 0 ? Math.round((presentCount / totalAtt) * 100) : 0
  const stats = [
    { label: t('attendance_percentage'), value: formatPercent(pct, lang), color: pct >= 75 ? 'var(--accent-500)' : pct >= 50 ? 'var(--color-warning)' : 'var(--color-error)' },
    { label: t('present'), value: formatNumber(presentCount, lang), color: 'var(--accent-500)' },
    { label: t('absent'), value: formatNumber(absentCount, lang), color: 'var(--color-error)' },
    { label: t('enrolled_courses'), value: formatNumber(student.courses?.length || 0, lang), color: 'var(--color-info)' },
  ]

  return (
    <div className="page-wrap" ref={pageRef}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('welcome_back')}, {firstName}!</h1>
          <p className="page-subtitle">{user?.email}</p>
        </div>
        <Link to="/student/profile" className="btn btn-primary" onClick={() => sounds.navigate()}>
          {t('view_profile')}
        </Link>
      </div>

      <div className="stat-grid" style={{ marginBottom: 'var(--gap-lg)' }}>
        {stats.map((s) => (
          <div key={s.label} className="stat-card">
            <div className="stat-value" style={{ color: s.color }}>
              {s.value}
            </div>
            <div className="stat-label">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="two-col">
        {/* Recent Attendance */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>{t('recent_attendance')}</h3>
            <Link to="/attendance" className="btn btn-ghost btn-sm" style={{ fontSize: 12 }} onClick={() => sounds.navigate()}>
              {t('view_all')}
            </Link>
          </div>
          {(!student.attendance_history || student.attendance_history.length === 0) ? (
            <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{t('no_history_records')}</p>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>{t('course')}</th>
                    <th>{t('status')}</th>
                    <th>{t('date')}</th>
                  </tr>
                </thead>
                <tbody>
                  {student.attendance_history.slice(0, 5).map((rec, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 600 }}>{rec.course_name}</td>
                      <td>
                        <span className={`badge ${rec.status === 'present' ? 'badge-green' : 'badge-red'}`}>
                          {rec.status === 'present' ? (
                            (rec as any).verification_reason && ((rec as any).verification_reason.includes('تظلم') || (rec as any).verification_reason.toLowerCase().includes('appeal'))
                              ? (lang === 'ar' ? 'حاضر (بالتظلم)' : 'Present (Appeal)')
                              : t('present')
                          ) : t(rec.status as any)}
                        </span>
                      </td>
                      <td style={{ color: 'var(--accent-600)', fontSize: 13 }}>
                        {formatDate(rec.recorded_at, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Quick Guide */}
        <div className="card">
          <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 16 }}>{lang === 'ar' ? 'وصول سريع' : 'Quick Access'}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13, color: 'var(--color-text-muted)', lineHeight: 1.6 }}>
            {isFeatureEnabled(features, 'grades') && (
              <Link to="/grades" className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => sounds.navigate()}>
                {lang === 'ar' ? 'عرض درجات الاختبارات' : 'View Exam Grades'}
              </Link>
            )}
            {isFeatureEnabled(features, 'fees') && (
              <Link to="/fees" className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => sounds.navigate()}>
                {lang === 'ar' ? 'متابعة الرسوم والمدفوعات' : 'Track Fees & Payments'}
              </Link>
            )}
            {isFeatureEnabled(features, 'appeals') && (
              <Link to="/appeals" className="btn btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => sounds.navigate()}>
                {lang === 'ar' ? 'تقديم طلب تظلم' : 'Submit an Appeal'}
              </Link>
            )}
          </div>
          <Link to="/student/settings" className="btn btn-primary" style={{ marginTop: 20, width: '100%', justifyContent: 'center' }} onClick={() => sounds.navigate()}>
            {t('account_settings')}
          </Link>
        </div>
      </div>
    </div>
  )
}
