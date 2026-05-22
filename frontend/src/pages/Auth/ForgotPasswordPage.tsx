import { useState, type FormEvent } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { client } from '../../api/client'
import { useLang } from '../../context/LangContext'

export default function ForgotPasswordPage() {
  const navigate = useNavigate()
  const { lang } = useLang()
  const isAr = lang === 'ar'

  const [identifier, setIdentifier] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      await client.post('/auth/forgot-password', {
        identifier
      })
      setSuccess(true)
    } catch (err: any) {
      const detail = err?.response?.data?.detail
      const message =
        typeof detail === 'string'
          ? detail
          : detail?.message || (isAr ? 'حدث خطأ. تأكد من البريد الإلكتروني ثم حاول مرة أخرى.' : 'Failed. Please check the email and try again.')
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
            🔒
          </div>
          <h1 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', fontWeight: 700, marginBottom: '0.75rem' }}>
            {isAr ? 'استعادة كلمة المرور' : 'Reset Password'}
          </h1>
          <p style={{ fontSize: 'var(--font-sm)', opacity: 0.85, lineHeight: 1.7 }}>
            {isAr ? 'سيتم إرسال رابط التعيين عبر تيليجرام' : 'A reset link will be sent via Telegram'}
          </p>
        </div>
      </div>

      <div className="login-panel-right">
        <div className="login-form-card">
          <h2 style={{ fontSize: 'var(--font-2xl)', fontWeight: 700, marginBottom: '0.5rem' }}>
            {isAr ? 'استعادة كلمة المرور' : 'Reset Password'}
          </h2>
          <p className="text-muted text-sm" style={{ marginBottom: 'var(--gap-lg)' }}>
            {isAr ? 'أدخل رقم الهاتف المربوط بتيليجرام (أو بريدك الإلكتروني)' : 'Enter your Telegram-linked phone number (or email)'}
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
              <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>✅</div>
              <p style={{ fontSize: '1.1rem', fontWeight: 500 }}>
                {isAr
                  ? 'تم إرسال الرابط بنجاح!'
                  : 'Reset link sent successfully!'}
              </p>
              <p style={{ marginTop: '0.5rem', opacity: 0.8 }}>
                {isAr
                  ? 'تفقد حسابك على تيليجرام الآن ستجد رسالة تحتوي على رابط تعيين كلمة المرور الجديدة.'
                  : 'Check your Telegram messages for the link to reset your password.'}
              </p>
              <button
                onClick={() => navigate('/login')}
                className="btn btn-primary btn-full"
                style={{ marginTop: '1.5rem' }}
              >
                {isAr ? 'العودة لتسجيل الدخول' : 'Back to login'}
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="form-grid">
              <div className="form-group">
                <label className="form-label">{isAr ? 'رقم الهاتف المربوط بتيليجرام' : 'Telegram Linked Number'}</label>
                <input
                  type="text"
                  className="form-input"
                  required
                  value={identifier}
                  onChange={e => setIdentifier(e.target.value)}
                  placeholder={isAr ? '010XXXXXXXX أو البريد الإلكتروني' : '010XXXXXXXX or Email'}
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
                {loading ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : (isAr ? 'إرسال' : 'Send')}
              </button>

              <div style={{ textAlign: 'center', marginTop: '1rem' }}>
                <Link to="/login" className="text-primary text-sm" style={{ textDecoration: 'none' }}>
                  {isAr ? 'العودة لتسجيل الدخول' : 'Back to login'}
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
