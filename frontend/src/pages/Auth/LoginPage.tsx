import { useState, type FormEvent } from 'react'
import { useNavigate, Link, Navigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useLang } from '../../context/LangContext'
import { client } from '../../api/client'

export default function LoginPage() {
  const { login, isAuthenticated, isStaff } = useAuth()
  const { lang } = useLang()
  const navigate = useNavigate()
  const isAr = lang === 'ar'

  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw]     = useState(false)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState('')

  if (isAuthenticated) {
    return <Navigate to={isStaff ? '/dashboard' : '/student-portal'} replace />
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const { data } = await client.post('/auth/login', {
        email,
        password
      })
      login(data.access_token, data.refresh_token, data.user)
      navigate(data.user.role === 'student' ? '/student-portal' : '/dashboard', { replace: true })
    } catch (err: any) {
      setError(err.response?.data?.detail || (isAr ? 'بيانات الدخول غير صحيحة' : 'Invalid credentials'))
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

        <h2>{isAr ? 'تسجيل الدخول' : 'Sign In'}</h2>
        <p className="auth-sub">
          {isAr ? 'أدخل بيانات حسابك للمتابعة' : 'Enter your credentials to continue'}
        </p>

        <form onSubmit={submit}>
          <div className="form-group">
            <label className="form-label" htmlFor="email">
              {isAr ? 'البريد أو الهاتف' : 'Email or Phone'}
            </label>
            <input
              id="email"
              className="form-input"
              type="text"
              autoComplete="username"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder={isAr ? 'البريد الإلكتروني أو رقم الهاتف' : 'email@example.com or 010...'}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="password">
              {isAr ? 'كلمة المرور' : 'Password'}
            </label>
            <div style={{ position: 'relative', direction: 'rtl' }}>
              <input
                id="password"
                className="form-input"
                type={showPw ? 'text' : 'password'}
                autoComplete="current-password"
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

          <div style={{ textAlign: 'end', marginTop: '-0.5rem', marginBottom: 'var(--gap-md)' }}>
            <Link to="/forgot-password" className="text-primary text-sm" style={{ textDecoration: 'none', fontWeight: 500 }}>
              {isAr ? 'هل نسيت كلمة المرور؟' : 'Forgot password?'}
            </Link>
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
            {loading ? (
              <><div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> {isAr ? 'جارٍ الدخول…' : 'Signing in...'}</>
            ) : (isAr ? 'دخول' : 'Sign In')}
          </button>

          <div className="auth-divider" />

          <div style={{ textAlign: 'center' }}>
            <Link to="/activate" className="text-primary text-sm" style={{ textDecoration: 'none', fontWeight: 500 }}>
              {isAr ? 'أول مرة؟ نشط حسابك من هنا' : 'First time? Activate here'}
            </Link>
          </div>

          <div style={{ textAlign: 'center' }}>
            <Link to="/" className="auth-back">
              ← {isAr ? 'العودة للرئيسية' : 'Back to home'}
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
