import { useState, type FormEvent } from 'react'
import { useNavigate, Link, Navigate } from 'react-router-dom'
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
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState('')

  // Already logged in → redirect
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
      setError(err.response?.data?.detail || 'بيانات الدخول غير صحيحة')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-shell" dir="rtl">
      {/* Left branding panel */}
      <div className="login-panel-left">
        <div style={{ position: 'relative', textAlign: 'center' }}>
          <div style={{
            width: 64, height: 64, borderRadius: '50%',
            background: 'rgba(255,255,255,0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            margin: '0 auto 1.5rem',
            fontSize: '2rem',
          }}>
            📋
          </div>
          <h1 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', fontWeight: 700, marginBottom: '0.75rem' }}>
            نظام الحضور
          </h1>
          <p style={{ fontSize: 'var(--font-sm)', opacity: 0.85, lineHeight: 1.7 }}>
            نظام إدارة حضور الطلاب<br />للمعلم الخاص
          </p>

          <div style={{ marginTop: '3rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {['📊 تتبع الحضور لحظةً بلحظة', '💳 إدارة الرسوم والدرجات', '📱 إشعارات تيليجرام فورية'].map(f => (
              <div key={f} style={{
                background: 'rgba(255,255,255,0.12)',
                borderRadius: 'var(--radius-md)',
                padding: '0.6rem 1rem',
                fontSize: 'var(--font-sm)',
                textAlign: 'start',
              }}>
                {f}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right login form */}
      <div className="login-panel-right">
        <div className="login-form-card">
          <h2 style={{ fontSize: 'var(--font-2xl)', fontWeight: 700, marginBottom: '0.5rem' }}>
            تسجيل الدخول
          </h2>
          <p className="text-muted text-sm" style={{ marginBottom: 'var(--gap-lg)' }}>
            أدخل بيانات حسابك للمتابعة
          </p>

          <form onSubmit={submit} className="form-grid">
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                <label className="form-label" htmlFor="password" style={{ marginBottom: 0 }}>
                  {isAr ? 'كلمة المرور' : 'Password'}
                </label>
                <Link to="/forgot-password" tabIndex={-1} className="text-primary text-sm" style={{ textDecoration: 'none', fontWeight: 500 }}>
                  {isAr ? 'هل نسيت كلمة المرور؟' : 'Forgot password?'}
                </Link>
              </div>
              <input
                id="password"
                className="form-input"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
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
              {loading ? (
                <><div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> {isAr ? 'جارٍ الدخول…' : 'Signing in...'}</>
              ) : (isAr ? 'دخول' : 'Sign In')}
            </button>

            <div style={{ textAlign: 'center', marginTop: 'var(--gap-md)' }}>
              <Link to="/activate" className="text-primary text-sm" style={{ textDecoration: 'none', fontWeight: 500 }}>
                {isAr ? 'أول مرة؟ نشط حسابك من هنا' : 'First time? Activate here'}
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

