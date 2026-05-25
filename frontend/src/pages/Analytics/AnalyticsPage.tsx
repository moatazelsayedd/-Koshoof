import { useState, useEffect } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid,
} from 'recharts'
import { TrendingUp, Users, GraduationCap } from 'lucide-react'
import { client } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { isFeatureEnabled } from '../../utils/features'

interface FinancialData {
  month: string
  total_expected: number
  total_collected: number
  total_pending: number
  collection_rate: number
  paid_students: number
  unpaid_students: number
  top_group: { name: string; revenue: number } | null
  monthly_trend: { month: string; collected: number }[]
}

interface AttendanceData {
  month: string
  total_sessions: number
  avg_attendance_rate: number
  most_absent_students: { id: string; full_name: string; absences: number }[]
  attendance_trend: { month: string; rate: number }[]
}

function formatCurrency(n: number): string {
  return n.toLocaleString('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

function formatPercent(n: number): string {
  return n.toLocaleString('ar-EG', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '٪'
}

function formatNumber(n: number): string {
  return n.toLocaleString('ar-EG')
}

function generateMonthOptions(): { value: string; label: string }[] {
  const now = new Date()
  const options: { value: string; label: string }[] = []
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const y = d.getFullYear()
    const m = d.getMonth() + 1
    const value = `${y}-${String(m).padStart(2, '0')}`
    const dateObj = new Date(y, m - 1)
    const label = dateObj.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long' })
    options.push({ value, label })
  }
  return options
}

function monthLabel(month: string): string {
  const [y, m] = month.split('-')
  const d = new Date(parseInt(y), parseInt(m) - 1)
  return d.toLocaleDateString('ar-EG', { month: 'short' })
}

const now = new Date()
const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

export default function AnalyticsPage() {
  const { features } = useAuth()
  const [selectedMonth, setSelectedMonth] = useState(currentMonth)
  const [financial, setFinancial] = useState<FinancialData | null>(null)
  const [attendance, setAttendance] = useState<AttendanceData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const monthOptions = generateMonthOptions()

  useEffect(() => {
    if (!isFeatureEnabled(features, 'fees')) return
    setLoading(true)
    setError('')
    Promise.all([
      client.get('/analytics/financial', { params: { month: selectedMonth } }),
      client.get('/analytics/attendance', { params: { month: selectedMonth } }),
    ])
      .then(([fRes, aRes]) => {
        setFinancial(fRes.data)
        setAttendance(aRes.data)
      })
      .catch((err) => {
        const msg = err?.response?.data?.detail || 'حدث خطأ في تحميل البيانات'
        setError(msg)
      })
      .finally(() => setLoading(false))
  }, [selectedMonth, features])

  if (!isFeatureEnabled(features, 'fees')) {
    return (
      <div className="empty-state">
        <TrendingUp size={48} />
        <h3>هذه الميزة غير متاحة</h3>
        <p>قم بترقية الباقة لتفعيل التحليلات والإيرادات</p>
      </div>
    )
  }

  const revenueData = financial?.monthly_trend?.map((t) => ({
    month: monthLabel(t.month),
    collected: t.collected,
  })) || []

  const attendanceData = attendance?.attendance_trend?.map((t) => ({
    month: monthLabel(t.month),
    rate: t.rate,
  })) || []

  return (
    <div className="page active animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">التحليلات والإيرادات</h1>
          <p className="page-subtitle">نظرة عامة على الأداء المالي والحضور</p>
        </div>
        <select
          className="form-input"
          style={{ width: 220 }}
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
        >
          {monthOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div
          className="card"
          style={{
            padding: '10px 16px', marginBottom: 14,
            borderColor: 'rgba(255,59,48,.3)', background: 'rgba(255,59,48,.06)',
            display: 'flex', alignItems: 'center', gap: 8,
          }}
        >
          <span style={{ color: 'var(--color-error)', fontSize: 13 }}>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="loading-center" style={{ minHeight: 300 }}>
          <div className="spinner spinner-lg" />
        </div>
      ) : !financial ? (
        <div className="empty-state">
          <TrendingUp size={48} />
          <h3>لا توجد بيانات لهذا الشهر</h3>
          <p>اختر شهراً آخر من القائمة أعلاه</p>
        </div>
      ) : (
        <>
          <div className="stat-grid" style={{ marginBottom: 'var(--gap-lg)' }}>
            <div className="stat-card">
              <div>
                <div className="stat-value">{formatCurrency(financial.total_expected)}</div>
                <div className="stat-label">إجمالي المتوقع</div>
                <div style={{ fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)' }}>جنيه</div>
              </div>
            </div>
            <div className="stat-card">
              <div>
                <div className="stat-value" style={{ color: 'var(--color-success)' }}>{formatCurrency(financial.total_collected)}</div>
                <div className="stat-label">تم التحصيل</div>
                <div style={{ fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)' }}>جنيه</div>
              </div>
            </div>
            <div className="stat-card">
              <div>
                <div className="stat-value" style={{ color: 'var(--color-warning)' }}>{formatCurrency(financial.total_pending)}</div>
                <div className="stat-label">معلق الدفع</div>
                <div style={{ fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)' }}>جنيه</div>
              </div>
            </div>
            <div className="stat-card">
              <div>
                <div className="stat-value">{formatPercent(financial.collection_rate)}</div>
                <div className="stat-label">نسبة التحصيل</div>
                <div style={{ fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)' }}>
                  {formatNumber(financial.paid_students)} طالب مدفوع / {formatNumber(financial.paid_students + financial.unpaid_students)} إجمالي
                </div>
              </div>
            </div>
          </div>

          <div className="two-col" style={{ marginBottom: 'var(--gap-lg)' }}>
            <div className="card">
              <h3 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 'var(--gap-md)' }}>
                الدخل الشهري — آخر 6 شهور
              </h3>
              {revenueData.length === 0 ? (
                <div className="empty-state" style={{ padding: 'var(--gap-lg)' }}>
                  <p>لا توجد بيانات</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={revenueData}>
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 12, fill: 'var(--color-text-muted)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }}
                      axisLine={false}
                      tickLine={false}
                      width={60}
                    />
                    <Tooltip
                      formatter={(value: number) => [formatCurrency(value) + ' جنيه', 'المتحصل']}
                      labelStyle={{ fontWeight: 600 }}
                      contentStyle={{
                        borderRadius: 8,
                        border: '1px solid var(--color-border)',
                        boxShadow: 'var(--shadow-md)',
                      }}
                    />
                    <Bar
                      dataKey="collected"
                      fill="var(--accent-500)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="card">
              <h3 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 'var(--gap-md)' }}>
                نسبة الحضور — آخر 6 شهور
              </h3>
              {attendanceData.length === 0 ? (
                <div className="empty-state" style={{ padding: 'var(--gap-lg)' }}>
                  <p>لا توجد بيانات</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={250}>
                  <LineChart data={attendanceData}>
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 12, fill: 'var(--color-text-muted)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }}
                      axisLine={false}
                      tickLine={false}
                      width={50}
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <Tooltip
                      formatter={(value: number) => [formatPercent(value), 'نسبة الحضور']}
                      labelStyle={{ fontWeight: 600 }}
                      contentStyle={{
                        borderRadius: 8,
                        border: '1px solid var(--color-border)',
                        boxShadow: 'var(--shadow-md)',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="rate"
                      stroke="var(--accent-500)"
                      strokeWidth={3}
                      dot={{ fill: 'var(--accent-500)', r: 5 }}
                      activeDot={{ r: 7 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="two-col">
            <div className="card">
              <h3 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 'var(--gap-md)' }}>
                <GraduationCap size={18} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 8 }} />
                أكثر المجموعات دخلاً
              </h3>
              {financial.top_group ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'var(--gap-md)', background: 'var(--accent-50)', borderRadius: 'var(--radius-md)' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 'var(--font-base)', color: 'var(--accent-700)' }}>
                      {financial.top_group.name}
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 'var(--font-xl)', color: 'var(--accent-600)' }}>
                    {formatCurrency(financial.top_group.revenue)} <span style={{ fontSize: 'var(--font-sm)' }}>جنيه</span>
                  </div>
                </div>
              ) : (
                <div className="empty-state" style={{ padding: 'var(--gap-lg)' }}>
                  <p style={{ color: 'var(--color-text-muted)' }}>لا توجد بيانات كافية</p>
                </div>
              )}
            </div>

            <div className="card">
              <h3 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 'var(--gap-md)' }}>
                <Users size={18} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 8 }} />
                أكثر الطلاب غياباً
              </h3>
              {attendance && attendance.most_absent_students.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gap-xs)' }}>
                  {attendance.most_absent_students.slice(0, 5).map((s, i) => (
                    <div
                      key={s.id}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '10px 12px', borderRadius: 'var(--radius-md)',
                        background: i % 2 === 0 ? 'var(--color-surface)' : 'transparent',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{
                          width: 24, height: 24, borderRadius: '50%',
                          background: 'var(--color-error)', color: '#fff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 12, fontWeight: 700,
                        }}>
                          {i + 1}
                        </span>
                        <span style={{ fontWeight: 500, fontSize: 'var(--font-sm)' }}>{s.full_name}</span>
                      </div>
                      <span style={{
                        fontSize: 'var(--font-sm)', fontWeight: 700, color: 'var(--color-error)',
                        background: 'rgba(239,68,68,0.1)', padding: '2px 10px',
                        borderRadius: 20,
                      }}>
                        {formatNumber(s.absences)} غيابات
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-state" style={{ padding: 'var(--gap-lg)' }}>
                  <p style={{ color: 'var(--color-text-muted)' }}>لا يوجد طلاب غائبون هذا الشهر</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
