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
    <div className="auth-shell" dir="rtl">
      <div className="auth-card">
        <div className="auth-logo">
          <div className="auth-logo-dot" />
          <span className="auth-logo-text">كُشُوف || Koshoof</span>
        </div>

        <h2>{isAr ? 'استعادة كلمة المرور' : 'Reset Password'}</h2>
        <p className="auth-sub">
          {isAr ? 'سيتم إرسال رابط التعيين عبر تيليجرام' : 'A reset link will be sent via Telegram'}
        </p>

        {success ? (
          <div className="auth-success">
            <p>{isAr ? 'تم إرسال الرابط بنجاح!' : 'Reset link sent successfully!'}</p>
            <p>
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
          <form onSubmit={submit}>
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
              {loading ? <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : (isAr ? 'إرسال' : 'Send')}
            </button>

            <div style={{ textAlign: 'center', marginTop: 'var(--gap-md)' }}>
              <Link to="/login" className="text-primary text-sm" style={{ textDecoration: 'none', fontWeight: 500 }}>
                {isAr ? 'العودة لتسجيل الدخول' : 'Back to login'}
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
