import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Plus, CheckCircle, Bell, Trash2, CreditCard } from 'lucide-react'
import { client } from '../api/client'
import type { Fee, Student } from '../types'
import Select from '../components/ui/Select'
import { useLang } from '../context/LangContext'
import { useAuth } from '../context/AuthContext'

export default function FeesPage() {
  const { user } = useAuth()
  const { lang, t } = useLang()
  const [fees, setFees]         = useState<Fee[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading]   = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [filterPaid, setFilterPaid] = useState<'all' | 'paid' | 'unpaid'>('all')

  const isStudent = user?.role === 'student'

  const [form, setForm] = useState({
    student_id: '', due_date: '', amount: '', label: '', course_id: '',
  })
  const [studentSearchTerm, setStudentSearchTerm] = useState('')
  const [studentSearchVisible, setStudentSearchVisible] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const [genForm, setGenForm] = useState({ description: '', amount: '', due_date: '' })
  const [showGenModal, setShowGenModal] = useState(false)
  const [generating, setGenerating] = useState(false)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const params: Record<string, any> = {}
      if (filterPaid === 'paid')   params.is_paid = true
      if (filterPaid === 'unpaid') params.is_paid = false
      if (searchTerm && !isStudent) params.student_name = searchTerm
      
      // Load fees
      try {
        const fRes = await client.get('/fees', { params })
        setFees(fRes.data)
      } catch (err: any) {
        console.error("Failed to load fees:", err)
        setError(lang === 'ar' ? 'فشل تحميل الرسوم' : 'Failed to load fees')
      }

      // Load students independently (only for staff)
      if (!isStudent) {
        try {
          const sRes = await client.get('/students')
          setStudents(sRes.data)
        } catch (err: any) {
          console.error("Failed to load students:", err)
          if (!error) setError(lang === 'ar' ? 'فشل تحميل قائمة الطلاب' : 'Failed to load students')
        }
      }

    } finally { setLoading(false) }
  }

  useEffect(() => { 
    const delayDebounceFn = setTimeout(() => {
      load()
    }, 500)
    return () => clearTimeout(delayDebounceFn)
  }, [filterPaid, searchTerm, isStudent])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      await client.post('/fees', {
        ...form,
        amount: parseFloat(form.amount),
        course_id: form.course_id || null,
      })
      setShowForm(false)
      setForm({ student_id: '', due_date: '', amount: '', label: '', course_id: '' })
      load()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'حدث خطأ')
    } finally { setSaving(false) }
  }

  const markPaid = async (id: string) => {
    try {
      await client.put(`/fees/${id}/pay`)
      setFees(f => f.map(x => x.id === id ? { ...x, is_paid: true } : x))
    } catch (err: any) {
      alert(err.response?.data?.detail || 'فشل تسجيل الدفع')
    }
  }

  const sendReminder = async (id: string) => {
    try {
      const res = await client.post(`/fees/${id}/remind`)
      const sent = res?.data?.sent_count
      alert(sent ? `تم إرسال التذكير عبر تيليجرام ✓ (${sent})` : 'تم إرسال التذكير عبر تيليجرام ✓')
    } catch (err: any) {
      alert(err.response?.data?.detail || 'فشل إرسال التذكير')
    }
  }

  const softDelete = async (id: string) => {
    if (!confirm('حذف هذا الرسم؟')) return
    try {
      await client.delete(`/fees/${id}`)
      setFees(f => f.filter(x => x.id !== id))
    } catch (err: any) {
      alert(err.response?.data?.detail || 'فشل الحذف')
    }
  }

  const generateMonthly = async (e: React.FormEvent) => {
    e.preventDefault()
    setGenerating(true)
    try {
      await client.post('/fees/generate-monthly', {
        ...genForm,
        amount: parseFloat(genForm.amount)
      })
      setShowGenModal(false)
      setGenForm({ description: '', amount: '', due_date: '' })
      load()
      alert('تم إنشاء الرسوم الشهرية بنجاح')
    } catch (err: any) {
      console.error(err)
      const msg = err.response?.data?.detail || err.message || 'فشل إنشاء الرسوم'
      alert(typeof msg === 'object' ? JSON.stringify(msg) : msg)
    } finally { setGenerating(false) }
  }

  const isOverdue = (fee: Fee) =>
    !fee.is_paid && new Date(fee.due_date) < new Date()

  const getStudentName = (id: string) => {
    const s = students.find(x => x.id === id)
    return s ? s.full_name : '—'
  }

  const filteredStudents = studentSearchTerm.trim() === '' 
    ? [] 
    : students.filter(s => s.full_name.toLowerCase().includes(studentSearchTerm.toLowerCase()))

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{isStudent ? (lang === 'ar' ? 'رسومي' : 'My Fees') : (lang === 'ar' ? 'الرسوم' : 'Fees')}</h1>
          <p className="page-subtitle">
            {isStudent ? (lang === 'ar' ? 'متابعة الرسوم والمدفوعات الخاصة بك' : 'Track your fees and payments') : (lang === 'ar' ? 'متابعة رسوم الطلاب والمدفوعات' : 'Track student fees and payments')}
            {!isStudent && students.length > 0 && (
              <span style={{ marginRight: 12, fontSize: 11, color: 'var(--c-green)', background: 'rgba(0,166,0,0.1)', padding: '2px 8px', borderRadius: 10 }}>
                {students.length} {lang === 'ar' ? 'طالب' : 'Students'}
              </span>
            )}
          </p>
        </div>
        <div className="flex gap-sm">
          {!isStudent && (
            <div className="search-wrapper" style={{ position: 'relative' }}>
              <input
              className="form-input"
              placeholder={lang === 'ar' ? 'البحث باسم الطالب...' : 'Search by student name...'}
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              style={{ width: '300px' }}
            />
            </div>
          )}
          <Select
            className="form-input"
            style={{ width: '120px' }}
            value={filterPaid}
            onChange={(val: string) => setFilterPaid(val as any)}
            options={[
              { value: 'all', label: lang === 'ar' ? 'الكل' : 'All' },
              { value: 'unpaid', label: lang === 'ar' ? 'غير مدفوع' : 'Unpaid' },
              { value: 'paid', label: lang === 'ar' ? 'تم الدفع' : 'Paid' }
            ]}
          />
          {!isStudent && (
            <>
              <button className="btn btn-secondary" onClick={() => setShowGenModal(true)}>
                {lang === 'ar' ? 'توليد رسوم شهرية' : 'Generate Monthly'}
              </button>
              <button className="btn btn-primary" onClick={() => setShowForm(s => !s)}>
                <Plus size={16} /> {lang === 'ar' ? 'إضافة رسم' : 'Add Fee'}
              </button>
            </>
          )}
        </div>
      </div>

      {showForm && (
        <div className="card mb-md animate-fade-in">
          <h2 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 'var(--gap-md)' }}>
            إضافة رسم جديد
          </h2>
          <form onSubmit={submit} className="form-grid">
            <div className="form-group" style={{ position: 'relative' }}>
              <label className="form-label">الطالب</label>
              <input
                className="form-input"
                placeholder="ابحث عن الطالب بالاسم..."
                value={studentSearchTerm}
                onChange={e => {
                  setStudentSearchTerm(e.target.value)
                  setStudentSearchVisible(true)
                }}
                onFocus={() => setStudentSearchVisible(true)}
              />
              {studentSearchVisible && filteredStudents.length > 0 && (
                <div className="card"  style={{ 
                  position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100, 
                  maxHeight: 200, overflowY: 'auto', padding: 4, marginTop: 4,
                  background: 'white', border: '1px solid var(--color-border)',
                  boxShadow: 'var(--shadow-lg)'}}>
                  {filteredStudents.map(s => (
                    <div 
                      key={s.id} 
                      className="btn btn-ghost" 
                      style={{ 
                        width: '100%', textAlign: 'right', justifyContent: 'flex-start', padding: '10px 14px',
                        color: 'var(--color-text)', borderBottom: '1px solid var(--color-surface)'
                      }}
                      onClick={() => {
                        setForm(f => ({ ...f, student_id: s.id }))
                        setStudentSearchTerm(s.full_name)
                        setStudentSearchVisible(false)
                      }}
                    >
                      {s.full_name}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="form-group">
              <label className="form-label">تاريخ الاستحقاق</label>
              <input className="form-input" type="date" required value={form.due_date}
                onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">المبلغ</label>
              <input className="form-input" type="number" step="0.01" required value={form.amount}
                onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="0.00" />
            </div>
            <div className="form-group">
              <label className="form-label">البيان</label>
              <input className="form-input" required value={form.label}
                onChange={e => setForm(f => ({ ...f, label: e.target.value }))}
                placeholder="رسوم شهر مايو 2026" />
            </div>
            {error && <p className="form-error" style={{ gridColumn: '1/-1' }}>{error}</p>}
            <div className="flex gap-sm" style={{ gridColumn: '1/-1', marginTop: 'var(--gap-sm)' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'جارٍ الحفظ…' : 'حفظ'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>إلغاء</button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="loading-center"><div className="spinner" /></div>
      ) : fees.length === 0 ? (
        <div className="empty-state">
          <CreditCard size={48} />
          <h3>لا توجد رسوم</h3>
          <p>ابدأ بإضافة رسوم للطلاب لمتابعة المدفوعات</p>
        </div>
      ) : (
        <div className="table-wrapper animate-fade-in">
          <table>
            <thead>
              <tr>
                {!isStudent && <th>{lang === 'ar' ? 'الطالب' : 'Student'}</th>}
                <th>{lang === 'ar' ? 'البيان' : 'Label'}</th>
                <th>{lang === 'ar' ? 'المبلغ' : 'Amount'}</th>
                <th>{lang === 'ar' ? 'تاريخ الإنشاء' : 'Created At'}</th>
                <th>{lang === 'ar' ? 'موعد الدفع' : 'Due Date'}</th>
                <th>{lang === 'ar' ? 'تاريخ الدفع' : 'Paid At'}</th>
                <th>{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th>{lang === 'ar' ? 'تم التأكيد بواسطة' : 'Confirmed By'}</th>
                {!isStudent && <th>{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>}
              </tr>
            </thead>
            <tbody>
              {fees.map(f => (
                <tr key={f.id}>
                  {!isStudent && <td style={{ fontWeight: 500 }}>{getStudentName(f.student_id || '')}</td>}
                  <td>{f.label || '—'}</td>
                  <td style={{ fontWeight: 600, color: 'var(--color-primary)' }}>{f.amount.toLocaleString()} {lang === 'ar' ? 'ج.م' : 'EGP'}</td>
                  <td className="opacity-60" style={{ fontSize: 13 }}>
                    {f.created_at ? new Date(f.created_at).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US') : '—'}
                  </td>
                  <td>
                    <span style={{ color: isOverdue(f) ? 'var(--color-error)' : 'inherit' }}>
                      {new Date(f.due_date).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                    </span>
                  </td>
                  <td className="opacity-60" style={{ fontSize: 13 }}>
                    {f.confirmed_at ? new Date(f.confirmed_at).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US') : (f.paid_at ? new Date(f.paid_at).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US') : '—')}
                  </td>
                  <td>
                    {f.is_paid ? (
                      <span className="badge badge-green">{lang === 'ar' ? 'تم الدفع ✓' : 'Paid ✓'}</span>
                    ) : isOverdue(f) ? (
                      <span className="badge badge-red">{lang === 'ar' ? 'متأخر' : 'Overdue'}</span>
                    ) : (
                      <span className="badge badge-yellow">{lang === 'ar' ? 'غير مدفوع' : 'Unpaid'}</span>
                    )}
                  </td>
                  <td>
                    <div className="flex flex-col">
                        <span style={{ fontSize: 13, fontWeight: 500 }}>{f.confirmed_by_name || '—'}</span>
                    </div>
                  </td>
                  {!isStudent && (
                    <td>
                      <div className="flex gap-xs">
                        {!f.is_paid && (
                          <>
                            <button className="btn-icon" title="تأكيد الدفع" onClick={() => markPaid(f.id)}>
                              <CheckCircle size={15} />
                            </button>
                            <button className="btn-icon" title="إرسال تذكير" onClick={() => sendReminder(f.id)}>
                              <Bell size={15} />
                            </button>
                          </>
                        )}
                        <button className="btn-icon text-error" title="حذف" onClick={() => softDelete(f.id)}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showGenModal && createPortal(
        <div className="modal-backdrop">
          <div className="modal-content card" style={{ maxWidth: 400 }}>
            <h2 style={{ marginBottom: 20 }}>توليد رسوم شهرية لكل الطلاب</h2>
            <form onSubmit={generateMonthly} className="flex flex-col gap-md">
              <div className="form-group">
                <label className="form-label">البيان (الوصف)</label>
                <input className="form-input" required placeholder="مثال: رسوم شهر مايو 2026"
                  value={genForm.description} onChange={e => setGenForm({...genForm, description: e.target.value})} />
              </div>
              <div className="form-group">
                <label className="form-label">المبلغ</label>
                <input className="form-input" type="number" required placeholder="0.00"
                  value={genForm.amount} onChange={e => setGenForm({...genForm, amount: e.target.value})} />
              </div>
              <div className="form-group">
                <label className="form-label">موعد الدفع (تاريخ الاستحقاق)</label>
                <input className="form-input" type="date" required
                  value={genForm.due_date} onChange={e => setGenForm({...genForm, due_date: e.target.value})} />
              </div>
              <div className="flex gap-sm mt-md">
                <button type="submit" className="btn btn-primary flex-1" disabled={generating}>
                  {generating ? 'جاري التوليد...' : 'توليد الرسوم الآن'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setShowGenModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
