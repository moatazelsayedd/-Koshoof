import { useState, type FormEvent } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { client } from '../../api/client'

export default function ActivatePage() {
  const navigate = useNavigate()

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [showConfirmPw, setShowConfirmPw] = useState(false)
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
    <div className="auth-shell" dir="rtl">
      <div className="auth-card">
        <div className="auth-logo">
          <div className="auth-logo-dot" />
          <span className="auth-logo-text">كُشُوف || Koshoof</span>
        </div>

        <h2>تنشيط الحساب</h2>
        <p className="auth-sub">
          سجّل بياناتك لأول مرة وابدأ في استخدام النظام
        </p>

        {success ? (
          <div className="auth-success">
            <p>تم تنشيط حسابك بنجاح</p>
            <p>جارٍ تحويلك لصفحة الدخول...</p>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="form-group">
              <label className="form-label">الهاتف أو البريد الإلكتروني</label>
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
              <div style={{ position: 'relative', direction: 'rtl' }}>
                <input
                  className="form-input"
                  type={showPw ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  style={{
                    width: '100%',
                    paddingRight: '16px',
                    paddingLeft: '44px',
                    textAlign: 'right',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(p => !p)}
                  tabIndex={-1}
                  aria-label={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    padding: 0,
                    color: '#9ca3af',
                  }}
                >
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">تأكيد كلمة المرور</label>
              <div style={{ position: 'relative', direction: 'rtl' }}>
                <input
                  className="form-input"
                  type={showConfirmPw ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  style={{
                    width: '100%',
                    paddingRight: '16px',
                    paddingLeft: '44px',
                    textAlign: 'right',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPw(p => !p)}
                  tabIndex={-1}
                  aria-label={showConfirmPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    padding: 0,
                    color: '#9ca3af',
                  }}
                >
                  {showConfirmPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="form-error" style={{ marginBottom: 'var(--gap-sm)', textAlign: 'start' }}>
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

            <div style={{ textAlign: 'center', marginTop: 'var(--gap-md)' }}>
              <Link to="/login" className="text-primary text-sm" style={{ textDecoration: 'none', fontWeight: 500 }}>
                العودة لتسجيل الدخول
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
