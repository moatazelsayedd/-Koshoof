import { useState, type FormEvent } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { client } from '../../api/client'

export default function ActivatePage() {
  const navigate = useNavigate()
  
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    
    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين')
      return
    }

    if (password.length < 8) {
      setError('يجب أن تكون كلمة المرور 8 أحرف على الأقل')
      return
    }

    setLoading(true)
    try {
      await client.post('/auth/activate', {
        identifier,
        password
      })
      setSuccess(true)
      setTimeout(() => {
        navigate('/login')
      }, 3000)
    } catch (err: any) {
      const detail = err?.response?.data?.detail
      const message =
        typeof detail === 'string'
          ? detail
          : detail?.message || 'فشل تنشيط الحساب. تأكد من البيانات ثم حاول مرة أخرى.'
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-shell" dir="rtl">
      <div className="login-panel-left">
        <div style={{ position: 'relative', textAlign: 'center' }}>
          <div style={{
            width: 64, height: 64, borderRadius: '50%',
            background: 'rgba(255,255,255,0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            margin: '0 auto 1.5rem',
            fontSize: '2rem',
          }}>
            🚀
          </div>
          <h1 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', fontWeight: 700, marginBottom: '0.75rem' }}>
            تنشيط الحساب
          </h1>
          <p style={{ fontSize: 'var(--font-sm)', opacity: 0.85, lineHeight: 1.7 }}>
            قم بتعيين كلمة المرور للبدء في استخدام النظام
          </p>
        </div>
      </div>

      <div className="login-panel-right">
        <div className="login-form-card">
          <h2 style={{ fontSize: 'var(--font-2xl)', fontWeight: 700, marginBottom: '0.5rem' }}>
            تنشيط الحساب
          </h2>
          <p className="text-muted text-sm" style={{ marginBottom: 'var(--gap-lg)' }}>
            أدخل رقم هاتفك أو بريدك الإلكتروني المسجل
          </p>

          {success ? (
            <div style={{
              background: '#ECFDF5',
              border: '1px solid #A7F3D0',
              borderRadius: 'var(--radius-md)',
              padding: '1.5rem',
              color: '#065F46',
              textAlign: 'center'
            }}>
              <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>✅</div>
              <p>تم تنشيط حسابك بنجاح! جارٍ تحويلك لصفحة الدخول...</p>
            </div>
          ) : (
            <form onSubmit={submit} className="form-grid">
              <div className="form-group">
                <label className="form-label">الهاتف أو البريد</label>
                <input
                  className="form-input"
                  required
                  value={identifier}
                  onChange={e => setIdentifier(e.target.value)}
                  placeholder="010XXXXXXXX أو بريد إلكتروني"
                />
              </div>

              <div className="form-group">
                <label className="form-label">كلمة المرور الجديدة</label>
                <input
                  className="form-input"
                  type="password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              <div className="form-group">
                <label className="form-label">تأكيد كلمة المرور</label>
                <input
                  className="form-input"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <div style={{
                  background: '#FEF2F2',
                  border: '1px solid #FECACA',
                  borderRadius: 'var(--radius-md)',
                  padding: '0.75rem',
                  color: 'var(--color-error)',
                  fontSize: 'var(--font-sm)',
                }}>
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={loading}
                style={{ padding: '0.75rem' }}
              >
                {loading ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : 'تنشيط'}
              </button>

              <div style={{ textAlign: 'center', marginTop: '1rem' }}>
                <Link to="/login" className="text-primary text-sm" style={{ textDecoration: 'none' }}>
                  العودة لتسجيل الدخول
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
