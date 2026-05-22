import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LayoutDashboard, Users, BookOpen, CalendarCheck, TrendingUp } from 'lucide-react'
import { client } from '../../api/client'
import type { TeacherDashboard } from '../../types'

export default function DashboardPage() {
  const [data, setData]       = useState<TeacherDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState('')

  useEffect(() => {
    const token = localStorage.getItem('access_token')
    if (!token) {
      setError('يرجى تسجيل الدخول أولاً')
      setLoading(false)
      window.location.href = window.location.protocol === 'file:' ? '#/login' : '/login'
      return
    }
    client.get('/teacher/dashboard')
      .then(r => setData(r.data))
      .catch(() => setError('تعذّر تحميل بيانات لوحة التحكم'))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <div className="loading-center"><div className="spinner spinner-lg" /></div>
  if (error || !data) return (
    <div className="empty-state">
      <LayoutDashboard size={48} />
      <h3>{error || 'لا توجد بيانات'}</h3>
    </div>
  )

  const stats = [
    { label: 'المواد',   value: data.total_courses,  icon: <BookOpen size={22} /> },
    { label: 'الجلسات', value: data.total_sessions, icon: <CalendarCheck size={22} /> },
    { label: 'كل الطلاب',  value: data.total_students_system, icon: <Users size={22} /> },
    { label: 'طلاب موادي',  value: data.total_students, icon: <Users size={22} /> },
  ]

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">أهلاً، {data.teacher_name}</h1>
          <p className="page-subtitle">نظرة عامة على الحضور والمواد</p>
        </div>
        <Link to="/sessions" className="btn btn-primary">
          <CalendarCheck size={16} /> إدارة الجلسات
        </Link>
      </div>

      {/* Stat cards */}
      <div className="stat-grid" style={{ marginBottom: 'var(--gap-lg)' }}>
        {stats.map(s => (
          <div key={s.label} className="stat-card">
            <div className="stat-card-icon">{s.icon}</div>
            <div className="stat-value">{s.value}</div>
            <div className="stat-label">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Courses summary table */}
      <div className="card">
        <h2 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 'var(--gap-md)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <TrendingUp size={18} /> ملخص المواد والحضور
        </h2>
        {data.courses.length === 0 ? (
          <div className="empty-state" style={{ padding: 'var(--gap-lg)' }}>
            <p>لا توجد مواد — <Link to="/courses" style={{ color: 'var(--accent-600)' }}>أضف مادة الآن</Link></p>
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>المادة</th><th>الكود</th><th>الطلاب</th>
                  <th>الجلسات</th><th>الحاضرون</th><th>نسبة الحضور</th>
                </tr>
              </thead>
              <tbody>
                {data.courses.map(c => {
                  const pct   = c.total_students > 0 ? Math.round((c.present_count / c.total_students) * 100) : 0
                  const color = pct >= 75 ? 'var(--accent-500)' : pct >= 50 ? 'var(--color-warning)' : 'var(--color-error)'
                  return (
                    <tr key={c.course_id}>
                      <td style={{ fontWeight: 600 }}>{c.course_name}</td>
                      <td style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{c.course_code}</td>
                      <td>{c.total_students}</td>
                      <td>{c.total_sessions}</td>
                      <td>{c.present_count}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ flex: 1, height: 6, background: 'var(--color-surface-2)', borderRadius: 3, overflow: 'hidden', minWidth: 60 }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.5s ease' }} />
                          </div>
                          <span className="text-sm" style={{ fontWeight: 600, minWidth: 36, color }}>{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}