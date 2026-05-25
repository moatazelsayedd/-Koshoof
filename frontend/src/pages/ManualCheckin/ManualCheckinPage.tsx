import { useEffect, useState, useRef } from 'react'
import { Search, UserCheck, CheckCircle, XCircle } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { client } from '../../api/client'
import Select from '../../components/ui/Select'

interface SessionOption {
  id: string
  session_name: string
  course_name: string
}

interface SearchResult {
  id: string
  full_name: string
  student_code: string
  is_present: boolean
  attendance_method: string | null
}

const methodLabel: Record<string, string> = {
  qr: 'QR',
  manual: 'يدوي',
  manual_by_doctor: 'التسجيل اليدوي',
}

export default function ManualCheckinPage() {
  const { features, user } = useAuth()
  const isStaff = user?.role === 'admin' || user?.role === 'teacher' || user?.role === 'ta'

  const [sessions, setSessions] = useState<SessionOption[]>([])
  const [selectedSessionId, setSelectedSessionId] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loadingSessions, setLoadingSessions] = useState(true)
  const [searching, setSearching] = useState(false)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const debounceRef = useRef<ReturnType<typeof setTimeout>>()

  if (!features.manual_checkin || !isStaff) return null

  useEffect(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayStr = today.toISOString()

    setLoadingSessions(true)
    client.get('/sessions', { params: { status: 'open' } })
      .then(res => {
        const all: SessionOption[] = (res.data || [])
          .filter((s: any) => {
            const opened = s.opened_at ? new Date(s.opened_at) : null
            return opened && opened >= today
          })
          .map((s: any) => ({
            id: s.id,
            session_name: s.session_name,
            course_name: s.course?.name || '',
          }))
        setSessions(all)
      })
      .catch(() => setError('فشل تحميل الجلسات'))
      .finally(() => setLoadingSessions(false))
  }, [])

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (query.trim().length < 2 || !selectedSessionId) {
      setResults([])
      return
    }
    debounceRef.current = setTimeout(() => {
      setSearching(true)
      setError('')
      client.get('/students/search', {
        params: { name: query.trim(), session_id: selectedSessionId },
      })
        .then(res => setResults(res.data || []))
        .catch(err => {
          const detail = err?.response?.data?.detail
          setError(detail || 'فشل البحث')
        })
        .finally(() => setSearching(false))
    }, 400)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [query, selectedSessionId])

  const handleMark = async (studentId: string) => {
    setSavingId(studentId)
    setError('')
    try {
      await client.post('/attendance/manual', {
        student_id: studentId,
        session_id: selectedSessionId,
      })
      setResults(prev =>
        prev.map(r =>
          r.id === studentId
            ? { ...r, is_present: true, attendance_method: 'manual_by_doctor' }
            : r
        )
      )
    } catch (err: any) {
      const detail = err?.response?.data?.detail
      setError(detail || 'فشل تسجيل الحضور')
    } finally {
      setSavingId(null)
    }
  }

  const sessionOptions = sessions.map(s => ({
    value: s.id,
    label: `${s.session_name} — ${s.course_name}`,
  }))

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">التسجيل اليدوي للحضور</h1>
          <p className="page-subtitle">تسجيل حضور الطلاب يدوياً بواسطة المدرس</p>
        </div>
      </div>

      {error && (
        <div className="card" style={{
          padding: '10px 16px', marginBottom: 14,
          borderColor: 'rgba(255,59,48,.3)', background: 'rgba(255,59,48,.06)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <span style={{ fontSize: 13, color: 'var(--color-error)' }}>{error}</span>
          <button onClick={() => setError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--c-text-3)', fontSize: 16, padding: 0 }}>×</button>
        </div>
      )}

      <div className="card" style={{ marginBottom: 'var(--gap-md)' }}>
        <div className="form-group" style={{ marginBottom: 'var(--gap-md)' }}>
          <label className="form-label">اختر الجلسة</label>
          {loadingSessions ? (
            <div className="loading-center" style={{ minHeight: 40 }}>
              <div className="spinner" />
            </div>
          ) : (
            <Select
              placeholder="-- اختر جلسة --"
              options={sessionOptions}
              value={selectedSessionId}
              onChange={setSelectedSessionId}
            />
          )}
        </div>

        <div className="form-group">
          <label className="form-label">بحث باسم الطالب</label>
          <div style={{ position: 'relative' }}>
            <Search size={16} style={{
              position: 'absolute', insetInlineStart: 10, top: '50%',
              transform: 'translateY(-50%)', color: 'var(--color-text-muted)',
              pointerEvents: 'none',
            }} />
            <input
              className="form-input"
              style={{ paddingInlineStart: 32 }}
              placeholder="ابحث باسم الطالب..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              disabled={!selectedSessionId}
            />
          </div>
          {query.trim().length > 0 && query.trim().length < 2 && (
            <p className="form-hint">اكتب حرفين على الأقل للبحث</p>
          )}
        </div>
      </div>

      {searching ? (
        <div className="loading-center"><div className="spinner" /></div>
      ) : results.length === 0 && query.trim().length >= 2 ? (
        <div className="empty-state">
          <UserCheck size={48} />
          <h3>لا توجد نتائج</h3>
          <p>لم يتم العثور على طلاب بهذا الاسم في هذه الجلسة</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gap-sm)' }}>
          {results.map(student => (
            <div key={student.id} className="card" style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: 'var(--gap-md)',
              opacity: student.is_present ? 0.7 : 1,
            }}>
              <div>
                <p style={{ fontWeight: 600, fontSize: 'var(--font-base)' }}>
                  {student.full_name}
                </p>
                <p style={{
                  fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)',
                  fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif",
                }}>
                  {student.student_code}
                </p>
                {student.is_present ? (
                  <p style={{
                    fontSize: 'var(--font-xs)', color: 'var(--color-success)', marginTop: 4,
                    display: 'flex', alignItems: 'center', gap: 4,
                  }}>
                    <CheckCircle size={12} />
                    حاضر عن طريق{' '}
                    {methodLabel[student.attendance_method || ''] || student.attendance_method || 'يدوي'}
                  </p>
                ) : (
                  <p style={{
                    fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)', marginTop: 4,
                    display: 'flex', alignItems: 'center', gap: 4,
                  }}>
                    <XCircle size={12} />
                    لم يسجل بعد
                  </p>
                )}
              </div>
              <button
                className="btn btn-primary"
                style={{ fontSize: 13, whiteSpace: 'nowrap' }}
                disabled={student.is_present || savingId === student.id}
                onClick={() => handleMark(student.id)}
              >
                {savingId === student.id ? 'جاري الحفظ...' : 'تسجيل حضور'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
