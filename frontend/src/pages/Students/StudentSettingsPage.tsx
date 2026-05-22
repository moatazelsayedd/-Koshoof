import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { getStudentMe, updateStudentMe, uploadStudentPhotoMe, deleteStudentPhoto } from '../../api/students'
import { updateMe } from '../../api/auth'
import { useLang } from '../../context/LangContext'
import { useAuth } from '../../context/AuthContext'
import { sounds } from '../../utils/sounds'
import { resolveImageUrl } from '../../utils/imageUrl'
import type { StudentProfile } from '../../types'

export default function StudentSettingsPage() {
  const navigate = useNavigate()
  const { t, isRTL } = useLang()
  const { setUser } = useAuth()

  const [student, setStudent] = useState<StudentProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Profile form
  const [bio, setBio] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')

  // Photo
  const [uploading, setUploading] = useState(false)
  const [photoMsg, setPhotoMsg] = useState('')

  // Password
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' })
  const [pwSaving, setPwSaving] = useState(false)
  const [pwMsg, setPwMsg] = useState('')

  useEffect(() => {
    getStudentMe()
      .then((res) => {
        setStudent(res.data)
        setBio(res.data.bio || '')
      })
      .catch(() => { setError(t('failed_load_profile') || 'Failed to load'); sounds.error() })
      .finally(() => setLoading(false))
  }, [t])

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setSaveMsg(''); setError('')
    try {
      await updateStudentMe({ bio: bio || null } as any)
      const res = await getStudentMe(); setStudent(res.data)
      setSaveMsg('ok'); sounds.success(); setTimeout(() => setSaveMsg(''), 3000)
    } catch (err: any) {
      setError(err?.response?.data?.detail || t('save_failed') || 'Save failed'); sounds.error()
    } finally { setSaving(false) }
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setUploading(true); setPhotoMsg(''); setError('')
    try {
      const res = await uploadStudentPhotoMe(file)
      if (student) setStudent({ ...student, photo_url: res.data.photo_url })
      setUser(prev => prev ? { ...prev, photo_url: res.data.photo_url } : null)
      setPhotoMsg('ok'); sounds.success(); setTimeout(() => setPhotoMsg(''), 3000)
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Photo upload failed'); sounds.error()
    } finally { setUploading(false); e.target.value = '' }
  }

  const handleRemovePhoto = async () => {
    if (!student) return; sounds.click(); setPhotoMsg(''); setError('')
    try {
      await deleteStudentPhoto(student.id)
      setStudent(prev => prev ? { ...prev, photo_url: null } : null)
      setUser(prev => prev ? { ...prev, photo_url: null as any } : null)
      setPhotoMsg('removed'); sounds.success(); setTimeout(() => setPhotoMsg(''), 3000)
    } catch (err: any) { setError(err?.response?.data?.detail || 'Removal failed'); sounds.error() }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault(); setError('')
    if (pwForm.next !== pwForm.confirm) {
      setPwMsg('mismatch'); sounds.error(); return
    }
    if (pwForm.next.length < 8) {
      setPwMsg('short'); sounds.error(); return
    }
    setPwSaving(true); setPwMsg('')
    try {
      await updateMe({ current_password: pwForm.current, password: pwForm.next })
      setPwForm({ current: '', next: '', confirm: '' })
      setPwMsg('ok'); sounds.success(); setTimeout(() => setPwMsg(''), 3000)
    } catch (err: any) {
      setPwMsg('err:' + (err?.response?.data?.detail || 'Failed')); sounds.error()
    } finally { setPwSaving(false) }
  }

  if (loading) return <div className="page active"><div className="tbl-empty">{t('loading')}</div></div>
  if (error && !student) return <div className="page active"><div className="notice-err">{error}</div></div>
  if (!student) return null

  return (
    <div className="page active" style={{ maxWidth: 760, margin: '0 auto' }}>
      {/* Header */}
      <div className="page-header" style={{ marginBottom: 28 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 4 }}>{isRTL ? 'إعدادات الحساب' : 'Account Settings'}</h1>
          <p className="page-sub" style={{ color: 'var(--c-text-3)', fontSize: 13 }}>
            {isRTL ? 'إدارة بياناتك الشخصية وأمان حسابك' : 'Manage your personal info and account security'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link to="/student/profile" className="btn btn-ghost" onClick={() => sounds.navigate()}>
            {isRTL ? 'عرض الملف الشخصي' : 'View Profile'}
          </Link>
          <button className="btn btn-secondary" onClick={() => { sounds.click(); navigate(-1) }}>{t('back')}</button>
        </div>
      </div>

      {error && <div className="notice-err" style={{ marginBottom: 16 }}>{error}</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

        {/* ── Photo Card ── */}
        <div className="card" style={{ padding: 24 }}>
          <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-500)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            {isRTL ? 'الصورة الشخصية' : 'Profile Photo'}
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <div style={{ flexShrink: 0 }}>
              {student.photo_url ? (
                <img src={resolveImageUrl(student.photo_url)} alt={student.full_name}
                  style={{ width: 80, height: 80, borderRadius: 12, objectFit: 'cover', border: '2px solid rgba(255,255,255,0.1)' }} />
              ) : (
                <div style={{ width: 80, height: 80, borderRadius: 12, background: 'rgba(255,255,255,0.06)', border: '2px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, color: 'var(--c-text-3)' }}>
                  {student.full_name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>
            <div style={{ flexGrow: 1 }}>
              <p style={{ fontSize: 13, color: 'var(--c-text-3)', marginBottom: 12 }}>
                {isRTL ? 'ارفع صورة شخصية واضحة (JPG/PNG، أقل من 5MB)' : 'Upload a clear photo (JPG/PNG, under 5MB)'}
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                  {uploading ? (isRTL ? 'جارٍ الرفع…' : 'Uploading…') : (isRTL ? 'رفع صورة' : 'Upload Photo')}
                  <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handlePhotoUpload} disabled={uploading} />
                </label>
                {student.photo_url && (
                  <button className="btn btn-ghost" onClick={handleRemovePhoto} style={{ color: 'var(--color-error)' }}>
                    {isRTL ? 'حذف الصورة' : 'Remove Photo'}
                  </button>
                )}
              </div>
              {photoMsg === 'ok' && <p style={{ marginTop: 8, fontSize: 13, color: 'var(--c-green)' }}>✓ {isRTL ? 'تم رفع الصورة بنجاح' : 'Photo uploaded successfully'}</p>}
              {photoMsg === 'removed' && <p style={{ marginTop: 8, fontSize: 13, color: 'var(--c-text-3)' }}>✓ {isRTL ? 'تم حذف الصورة' : 'Photo removed'}</p>}
            </div>
          </div>
        </div>

        {/* ── Personal Info Card ── */}
        <div className="card" style={{ padding: 24 }}>
          <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-500)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
            </svg>
            {isRTL ? 'المعلومات الشخصية' : 'Personal Information'}
          </h3>

          {/* Read-only info */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20, padding: 16, background: 'rgba(255,255,255,0.02)', borderRadius: 10, border: '1px solid rgba(255,255,255,0.06)' }}>
            <div>
              <p style={{ fontSize: 11, color: 'var(--c-text-3)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.06em' }}>{isRTL ? 'الاسم الكامل' : 'Full Name'}</p>
              <p style={{ fontWeight: 600, fontSize: 14 }}>{student.full_name}</p>
            </div>
            <div>
              <p style={{ fontSize: 11, color: 'var(--c-text-3)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.06em' }}>{isRTL ? 'الكود' : 'Student Code'}</p>
              <p style={{ fontWeight: 600, fontSize: 14, color: 'var(--color-info)' }}>{student.student_code}</p>
            </div>
            <div>
              <p style={{ fontSize: 11, color: 'var(--c-text-3)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.06em' }}>{isRTL ? 'البريد الإلكتروني' : 'Email'}</p>
              <p style={{ fontSize: 14, color: 'var(--c-text-2)' }}>{student.email || '—'}</p>
            </div>
            <div>
              <p style={{ fontSize: 11, color: 'var(--c-text-3)', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.06em' }}>{isRTL ? 'السنة الدراسية' : 'Year'}</p>
              <p style={{ fontSize: 14, color: 'var(--c-text-2)' }}>{student.year || '—'}</p>
            </div>
          </div>
          <p style={{ fontSize: 12, color: 'var(--c-text-3)', marginBottom: 20 }}>
            {isRTL ? '* الاسم  والكود تُعدّل من قِبل الإدارة فقط.' : '* Name and code are managed by administration only.'}
          </p>

          <form onSubmit={handleSaveProfile}>
            <div className="form-group" style={{ marginBottom: 20 }}>
              <label className="form-label">{t('bio')}</label>
              <textarea className="form-input" rows={4} value={bio}
                onChange={e => setBio(e.target.value)}
                placeholder={t('tell_us_about_yourself')}
                style={{ resize: 'none' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? t('saving') : (isRTL ? 'حفظ التغييرات' : 'Save Changes')}
              </button>
              {saveMsg === 'ok' && <span style={{ fontSize: 13, color: 'var(--c-green)' }}>✓ {isRTL ? 'تم الحفظ' : 'Saved!'}</span>}
            </div>
          </form>
        </div>

        {/* ── Password Card ── */}
        <div className="card" style={{ padding: 24 }}>
          <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-500)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            {isRTL ? 'تغيير كلمة المرور' : 'Change Password'}
          </h3>
          <p style={{ fontSize: 13, color: 'var(--c-text-3)', marginBottom: 20 }}>
            {isRTL ? 'اختر كلمة مرور قوية لا يعرفها أحد (8 أحرف على الأقل)' : 'Choose a strong, unique password (min 8 characters)'}
          </p>
          <form onSubmit={handleChangePassword}>
            <div className="form-group" style={{ marginBottom: 14 }}>
              <label className="form-label">{isRTL ? 'كلمة المرور الحالية' : 'Current Password'}</label>
              <input className="form-input" type="password" value={pwForm.current}
                onChange={e => setPwForm(p => ({ ...p, current: e.target.value }))} required />
            </div>
            <div className="form-group" style={{ marginBottom: 14 }}>
              <label className="form-label">{isRTL ? 'كلمة المرور الجديدة' : 'New Password'}</label>
              <input className="form-input" type="password" value={pwForm.next}
                onChange={e => setPwForm(p => ({ ...p, next: e.target.value }))} required minLength={8} />
            </div>
            <div className="form-group" style={{ marginBottom: 20 }}>
              <label className="form-label">{isRTL ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}</label>
              <input className="form-input" type="password" value={pwForm.confirm}
                onChange={e => setPwForm(p => ({ ...p, confirm: e.target.value }))} required />
            </div>
            {pwMsg === 'mismatch' && <p style={{ color: 'var(--color-error)', fontSize: 13, marginBottom: 12 }}>❌ {isRTL ? 'كلمتا المرور غير متطابقتين' : 'Passwords do not match'}</p>}
            {pwMsg === 'short' && <p style={{ color: 'var(--color-error)', fontSize: 13, marginBottom: 12 }}>❌ {isRTL ? 'كلمة المرور قصيرة جداً (8 أحرف على الأقل)' : 'Password too short (min 8 chars)'}</p>}
            {pwMsg === 'ok' && <p style={{ color: 'var(--c-green)', fontSize: 13, marginBottom: 12 }}>✓ {isRTL ? 'تم تغيير كلمة المرور بنجاح' : 'Password changed successfully'}</p>}
            {pwMsg.startsWith('err:') && <p style={{ color: 'var(--color-error)', fontSize: 13, marginBottom: 12 }}>❌ {pwMsg.replace('err:', '')}</p>}
            <button type="submit" className="btn btn-primary" disabled={pwSaving}>
              {pwSaving ? (isRTL ? 'جارٍ التغيير…' : 'Changing…') : (isRTL ? 'تغيير كلمة المرور' : 'Change Password')}
            </button>
          </form>
        </div>

        {/* ── Account Info (read-only) ── */}
        <div className="card" style={{ padding: 24, border: '1px solid rgba(255,255,255,0.05)' }}>
          <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--c-text-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            {isRTL ? 'معلومات الحساب' : 'Account Information'}
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              { label: isRTL ? 'حالة الحساب' : 'Account Status', value: student.is_account_activated ? (isRTL ? 'مفعّل' : 'Active') : (isRTL ? 'غير مفعّل' : 'Inactive'), color: student.is_account_activated ? 'var(--c-green)' : 'var(--c-red)' },
              { label: isRTL ? 'ربط تيليجرام' : 'Telegram Link', value: student.telegram_student_id ? (isRTL ? 'مرتبط ✓' : 'Linked ✓') : (isRTL ? 'غير مرتبط' : 'Not Linked'), color: student.telegram_student_id ? 'var(--c-green)' : 'var(--c-text-3)' },
              { label: isRTL ? 'رقم الهاتف' : 'Phone Number', value: student.student_phone || '—' },
            ].map((row, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'rgba(255,255,255,0.02)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.05)' }}>
                <span style={{ fontSize: 13, color: 'var(--c-text-3)' }}>{row.label}</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: row.color || 'var(--c-text-1)' }}>{row.value}</span>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
