import { useEffect, useState } from 'react'
import { User, Save } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { client } from '../api/client'
import { uploadPhoto, deletePhoto } from '../api/auth'

export default function ProfilePage() {
  const { user, refreshUser } = useAuth()
  const [fullName, setFullName] = useState(user?.full_name ?? '')
  const [bio, setBio]           = useState(user?.bio ?? '')
  const [saving, setSaving]     = useState(false)
  const [uploading, setUploading] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [msg, setMsg]           = useState('')

  useEffect(() => {
    setFullName(user?.full_name ?? '')
    setBio(user?.bio ?? '')
  }, [user])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMsg('')
    try {
      await client.put('/users/me', { full_name: fullName, bio: bio || null })
      await refreshUser()
      setMsg('✅ تم تحديث الملف الشخصي')
    } catch {
      setMsg('❌ حدث خطأ أثناء الحفظ')
    } finally { setSaving(false) }
  }

  const onSelectPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setPreviewUrl(URL.createObjectURL(file))
    setUploading(true)
    uploadPhoto(file)
      .then(async () => {
        await refreshUser()
        setMsg('✅ تم تحديث الصورة الشخصية')
      })
      .catch(() => setMsg('❌ فشل رفع الصورة'))
      .finally(() => {
        setUploading(false)
        e.target.value = ''
      })
  }

  const roleLabel: Record<string, string> = {
    teacher: 'دكتور', ta: 'مساعد مدرس', student: 'طالب',
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">حسابي</h1>
          <p className="page-subtitle">إدارة بياناتك الشخصية</p>
        </div>
      </div>

      <div style={{ maxWidth: 560 }}>
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--gap-md)', marginBottom: 'var(--gap-lg)' }}>
            <div style={{
              width: 64, height: 64, borderRadius: '50%',
              background: 'var(--accent-100)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--accent-600)', flexShrink: 0,
              overflow: 'hidden',
            }}>
              {(previewUrl || user?.photo_url) ? (
                <img src={previewUrl || user?.photo_url || ''} alt={user?.full_name || 'profile'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : <User size={28} />}
            </div>
            <div>
              <p style={{ fontWeight: 700, fontSize: 'var(--font-lg)' }}>{user?.full_name}</p>
              <p className="text-sm text-muted">{user?.email}</p>
              <span className="badge badge-green" style={{ marginTop: 4 }}>
                {roleLabel[user?.role ?? ''] ?? user?.role}
              </span>
            </div>
          </div>

          <form onSubmit={save} className="form-grid">
            <div className="form-group">
              <label className="form-label">الاسم الكامل</label>
              <input className="form-input" value={fullName}
                onChange={e => setFullName(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">البريد الإلكتروني</label>
              <input className="form-input" value={user?.email ?? ''} disabled
                style={{ background: 'var(--color-surface)', color: 'var(--color-text-muted)' }} />
              <span className="form-hint">لا يمكن تغيير البريد الإلكتروني</span>
            </div>
            <div className="form-group">
              <label className="form-label">نبذة (اختياري)</label>
              <textarea className="form-input" rows={3} value={bio}
                onChange={e => setBio(e.target.value)}
                placeholder="اكتب نبذة مختصرة عن نفسك…"
                style={{ resize: 'vertical' }} />
            </div>
            <div className="form-group">
                <label className="form-label">الصورة الشخصية</label>
                <input type="file" className="form-input" accept="image/*" onChange={onSelectPhoto} disabled={uploading} />
                {user?.photo_url && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={async () => { await deletePhoto(); await refreshUser(); setPreviewUrl(null) }}
                    style={{ marginTop: 8, width: 'fit-content' }}
                  >
                    حذف الصورة
                  </button>
                )}
            </div>

            {msg && (
              <p style={{ color: msg.startsWith('✅') ? 'var(--color-success)' : 'var(--color-error)', fontSize: 'var(--font-sm)' }}>
                {msg}
              </p>
            )}
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ width: 'fit-content' }}>
              <Save size={16} /> {saving ? 'جارٍ الحفظ…' : 'حفظ التغييرات'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
