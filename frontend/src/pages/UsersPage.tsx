import { useEffect, useState } from 'react'
import { UserPlus, Users, Trash2, KeyRound, RefreshCw } from 'lucide-react'
import { client } from '../api/client'
import type { User, UserRole } from '../types'
import { useLang } from '../context/LangContext'
import { useAuth } from '../context/AuthContext'
import Select from '../components/ui/Select'

export default function UsersPage() {
  const { user: currentUser } = useAuth()
  const [users, setUsers]       = useState<User[]>([])
  const [loading, setLoading]   = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({
    full_name: '', email: '', password: '', role: 'ta' as UserRole,
  })
  const { te } = useLang()
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const [resetId, setResetId]     = useState<string | null>(null)
  const [resetPw, setResetPw]     = useState('')
  const [resetting, setResetting] = useState(false)

  const load = () => {
    setLoading(true)
    client.get('/auth/users').then(r => setUsers(r.data)).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true); setError('')
    try {
      await client.post('/auth/register', form)
      setForm({ full_name: '', email: '', password: '', role: 'ta' })
      setShowForm(false)
      load()
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
    } finally { setSaving(false) }
  }

  const deactivate = async (id: string) => {
    if (!confirm('تعطيل هذا المستخدم؟')) return
    await client.put(`/auth/users/${id}/deactivate`)
    setUsers(u => u.map(x => x.id === id ? { ...x, is_active: false } : x))
  }

  const activate = async (id: string) => {
    if (!confirm('إعادة تفعيل هذا المستخدم؟')) return
    await client.put(`/auth/users/${id}/activate`)
    setUsers(u => u.map(x => x.id === id ? { ...x, is_active: true } : x))
  }

  const resetPassword = async () => {
    if (!resetId || !resetPw) return
    setResetting(true)
    try {
      await client.put(`/auth/users/${resetId}/password`, { new_password: resetPw })
      setResetId(null)
      setResetPw('')
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
    } finally {
      setResetting(false)
    }
  }

  const roleLabel: Record<string, string> = {
    teacher: 'معلم', ta: 'مساعد تدريس', student: 'طالب',
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">إدارة المستخدمين</h1>
          <p className="page-subtitle">إضافة مساعدين وإدارة الحسابات</p>
        </div>
        {currentUser?.role !== 'ta' && (
          <button className="btn btn-primary" onClick={() => setShowForm(s => !s)}>
            <UserPlus size={16} /> إضافة مستخدم
          </button>
        )}
      </div>

      {showForm && (
        <div className="card mb-md">
          <h2 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 'var(--gap-md)' }}>
            مستخدم جديد
          </h2>
          <form onSubmit={submit} className="form-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
            <div className="form-group">
              <label className="form-label">الاسم الكامل</label>
              <input className="form-input" required value={form.full_name}
                onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">البريد الإلكتروني</label>
              <input className="form-input" type="email" required value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">كلمة المرور</label>
              <input className="form-input" type="password" required minLength={8} value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))} />
              <p style={{ fontSize: 10, color: 'var(--c-text-3)', marginTop: 4 }}>
                يجب أن تحتوي على 8 أحرف على الأقل (حرف كبير، حرف صغير، ورقم)
              </p>
            </div>
            <div className="form-group">
              <label className="form-label">الدور</label>
              <Select
                className="form-input"
                value={form.role}
                onChange={(val: string) => setForm(f => ({ ...f, role: val as UserRole }))}
                options={[
                  { value: 'ta', label: 'مساعد تدريس' },
                  { value: 'teacher', label: 'معلم' }
                ]}
              />
            </div>
            {error && <p className="form-error" style={{ gridColumn: '1/-1' }}>{error}</p>}
            <div className="flex gap-sm" style={{ gridColumn: '1/-1' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'جارٍ الإنشاء…' : 'إنشاء الحساب'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>إلغاء</button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="loading-center"><div className="spinner" /></div>
      ) : users.length === 0 ? (
        <div className="empty-state"><Users size={48} /><h3>لا يوجد مستخدمون</h3></div>
      ) : (
        <div className="table-wrapper">
          <table>
            <thead>
              <tr><th>الاسم</th><th>البريد</th><th>الدور</th><th>الحالة</th><th></th></tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id}>
                  <td style={{ fontWeight: 600 }}>{u.full_name}</td>
                  <td className="text-sm">{u.email}</td>
                  <td>
                    <span className={`badge ${u.role === 'teacher' ? 'badge-blue' : 'badge-green'}`}>
                      {roleLabel[u.role] ?? u.role}
                    </span>
                  </td>
                  <td>
                    <span className={`badge ${u.is_active ? 'badge-green' : 'badge-red'}`}>
                      {u.is_active ? 'نشط' : 'معطّل'}
                    </span>
                  </td>
                  <td>
                    <div className="flex gap-sm" style={{ justifyContent: 'flex-start' }}>
                      {currentUser?.role !== 'ta' && (currentUser?.role === 'admin' || u.role !== 'admin') && (
                        <>
                          <button className="btn-icon" onClick={() => setResetId(u.id)} title="تغيير كلمة المرور">
                            <KeyRound size={15} />
                          </button>
                          {u.is_active && u.id !== currentUser?.id ? (
                            <button className="btn-icon" onClick={() => deactivate(u.id)} title="تعطيل">
                              <Trash2 size={15} />
                            </button>
                          ) : !u.is_active ? (
                            <button className="btn-icon" onClick={() => activate(u.id)} title="إعادة تفعيل">
                              <RefreshCw size={15} />
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {resetId && (
        <div
          onClick={() => { setResetId(null); setResetPw(''); setError('') }}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999
          }}
        >
          <div onClick={e => e.stopPropagation()} className="card" style={{ width: 360, padding: 24 }}>
            <h3 style={{ marginBottom: 16 }}>تغيير كلمة المرور</h3>
            <div className="form-group">
              <label className="form-label">كلمة المرور الجديدة</label>
              <input
                className="form-input" type="password" autoFocus
                minLength={8} value={resetPw}
                onChange={e => setResetPw(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') resetPassword() }}
              />
              <p style={{ fontSize: 10, color: 'var(--c-text-3)', marginTop: 4 }}>
                يجب أن تحتوي على 8 أحرف على الأقل
              </p>
            </div>
            {error && <p className="form-error">{error}</p>}
            <div className="flex gap-sm" style={{ marginTop: 16 }}>
              <button className="btn btn-primary" onClick={resetPassword} disabled={resetting || resetPw.length < 8}>
                {resetting ? 'جارٍ الحفظ…' : 'حفظ'}
              </button>
              <button className="btn btn-ghost" onClick={() => { setResetId(null); setResetPw(''); setError('') }}>
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
