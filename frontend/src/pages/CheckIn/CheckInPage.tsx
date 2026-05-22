import { useEffect, useState, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { checkIn } from '../../api/attendance'
import { useLang } from '../../context/LangContext'
import { sounds } from '../../utils/sounds'
import { captureBestPosition } from '../../utils/geolocation'

type Status = 'idle' | 'success' | 'duplicate' | 'error' | 'warning'
type LocStatus = 'pending' | 'success' | 'denied' | 'unsupported'

export default function CheckInPage() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const { t, te, lang, isRTL } = useLang()
  const tr = (en: string, ar: string) => isRTL ? ar : en;
  const [code, setCode] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [timestamp, setTimestamp] = useState('')
  const [locStatus, setLocStatus] = useState<LocStatus>('pending')
  const [coords, setCoords] = useState<{ lat: number, lng: number, accuracy: number } | null>(null)
  const [locationError, setLocationError] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const [retrying, setRetrying] = useState(false)

  // ── Security: Private browsing detection ──────────────────────────
  const detectPrivateBrowsing = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if ('storage' in navigator && 'estimate' in (navigator as any).storage) {
        (navigator as any).storage.estimate().then(({ quota }: { quota: number }) => {
          // Private mode quota is typically < 120MB
          resolve((quota || 0) < 120 * 1024 * 1024)
        }).catch(() => resolve(false))
      } else {
        resolve(false)
      }
    })
  }

  // ── Security: Device fingerprint calculator ──────────────────────
  const getDeviceFingerprint = (): string => {
    const stored = localStorage.getItem('device_fp')
    if (stored) return stored
    const fp = crypto.randomUUID()
    localStorage.setItem('device_fp', fp)
    return fp
  }

  // Location is only considered granted when we have actual coordinates
  const locationGranted = locStatus === 'success' && coords !== null

  const requestLocation = useCallback(() => {
    setLocStatus('pending')
    setLocationError('')
    setRetrying(true)

    if (!('geolocation' in navigator)) {
      setLocStatus('unsupported')
      setLocationError(tr(
        'Geolocation is not supported by this browser. Please use a modern browser like Chrome or Safari.',
        'المتصفح الذي تستخدمه لا يدعم تحديد الموقع الجغرافي. يرجى استخدام متصفح حديث مثل Chrome أو Safari.'
      ))
      setRetrying(false)
      return
    }

    captureBestPosition({ targetAccuracyMeters: 25, maxWaitMs: 20_000 })
      .then((pos) => {
        setCoords({ lat: pos.latitude, lng: pos.longitude, accuracy: pos.accuracy })
        setLocStatus('success')
        setRetrying(false)
      })
      .catch((err: GeolocationPositionError | Error) => {
        setLocStatus('denied')
        setRetrying(false)
        const geoErr = err as GeolocationPositionError
        if ('code' in geoErr && geoErr.code === geoErr.PERMISSION_DENIED) {
          setLocationError(tr(
            'Location permission was denied. Tap "Request Location Again" to re-trigger the browser permission prompt. If the prompt doesn\'t appear, you may need to reset location permissions in your browser settings.',
            'تم رفض إذن الموقع. اضغط على "طلب الموقع مرة أخرى" لإعادة طلب الإذن من المتصفح. إذا لم يظهر الطلب، قد تحتاج لإعادة تعيين أذونات الموقع في إعدادات المتصفح.'
          ))
        } else if ('code' in geoErr && geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          setLocationError(tr(
            'Location information is unavailable. Please make sure GPS/Location Services are turned on in your phone settings, then tap "Request Location Again".',
            'معلومات الموقع غير متوفرة. يرجى التأكد من تفعيل خدمات الموقع (GPS) في إعدادات هاتفك، ثم اضغط على "طلب الموقع مرة أخرى".'
          ))
        } else if ('code' in geoErr && geoErr.code === geoErr.TIMEOUT) {
          setLocationError(tr(
            'Location request timed out. Please make sure you have a clear GPS signal and try again.',
            'انتهت مهلة طلب الموقع. يرجى التأكد من وجود إشارة GPS واضحة والمحاولة مرة أخرى.'
          ))
        } else {
          setLocationError(err instanceof Error ? err.message : String(err))
        }
      })
  }, [isRTL])

  // Request location immediately on page load
  useEffect(() => {
    requestLocation()
  }, [requestLocation])

  const handleRetryLocation = () => {
    setRetryCount(prev => prev + 1)
    requestLocation()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Double-check: block submission if location not granted
    if (!locationGranted) {
      sounds.error()
      return
    }

    sounds.click()
    setLoading(true)
    try {
      // Security: Check for private/incognito mode
      const isPrivate = await detectPrivateBrowsing()
      if (isPrivate) {
        setStatus('error')
        setMessage(tr(
          'Check-in is not allowed in private/incognito mode. Please use a normal browser window.',
          'لا يمكن تسجيل الحضور في وضع التصفح الخفي. يرجى استخدام المتصفح العادي.'
        ))
        sounds.error()
        setLoading(false)
        return
      }

      // Security: Calculate device fingerprint
      const deviceFingerprint = getDeviceFingerprint()

      const res = await checkIn({
        student_code: code,
        qr_token: token,
        latitude: coords!.lat,
        longitude: coords!.lng,
        location_accuracy_meters: coords!.accuracy,
        device_fingerprint: deviceFingerprint
      })

      if (res.data.status === 'absent') {
        setStatus('error'); setMessage(tr(
          'Attendance could not be recorded due to location verification failure. Please ensure you are physically present in the classroom.',
          'لم يتم تسجيل الحضور بسبب فشل التحقق من الموقع. يرجى التأكد من تواجدك الفعلي داخل قاعة الدراسة.'
        )); sounds.error()
      } else if (res.data.status === 'pending_verification') {
        setStatus('warning'); setMessage(tr('Your attendance is pending instructor verification due to location concerns.', 'حضورك قيد المراجعة من قبل المحاضر بسبب مخاوف تتعلق بالموقع.')); sounds.error()
      } else if (res.data.result === 'duplicate') {
        setStatus('duplicate'); setMessage(tr('Your attendance has already been recorded.', 'تم تسجيل حضورك مسبقًا')); sounds.error()
      } else {
        setStatus('success'); setMessage(tr('Attendance recorded successfully.', 'تم تسجيل الحضور بنجاح')); sounds.success()
      }
      if (res.data.recorded_at) setTimestamp(new Date(res.data.recorded_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US'))
    } catch (err: any) {
      const detail = err?.response?.data?.detail
      let finalMsg = te(detail)

      // If we got a generic error but have a specific detail string, show it
      if (finalMsg === t('err_generic') && typeof detail === 'string') {
        finalMsg = detail
      } else if (finalMsg === t('err_generic')) {
        finalMsg = tr('Check-in failed. Please ensure you scanned a valid QR code.', 'فشل التسجيل. يرجى التأكد من مسح كود QR صالح.')
      }

      if (detail === 'هذا الجهاز سجّل حضوراً بالفعل في هذه الجلسة') finalMsg = 'لا يمكن تسجيل الحضور من نفس الجهاز مرة أخرى'
      setStatus('error'); setMessage(finalMsg); sounds.error()
    } finally { setLoading(false) }
  }

  const reset = () => { sounds.click(); setStatus('idle'); setCode(''); setMessage(''); setTimestamp('') }

  const statusConfig = {
    success: { icon: '✓', color: 'var(--c-green)', glow: 'rgba(0,166,0,0.12)', borderGlow: 'rgba(0,166,0,0.25)' },
    duplicate: { icon: '◎', color: 'var(--c-purple)', glow: 'rgba(139,92,246,0.12)', borderGlow: 'rgba(139,92,246,0.25)' },
    error: { icon: '✕', color: 'var(--c-red)', glow: 'rgba(239,68,68,0.12)', borderGlow: 'rgba(239,68,68,0.25)' },
    warning: { icon: '⚠️', color: 'var(--c-gold)', glow: 'rgba(234,179,8,0.12)', borderGlow: 'rgba(234,179,8,0.25)' },
    idle: { icon: '', color: '', glow: '', borderGlow: '' },
  }

  // --- Blocked states: pending or denied ---
  const showLocationBlocker = locStatus === 'pending' || locStatus === 'denied' || locStatus === 'unsupported'

  return (
    <div className="page active" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' }}>
      <div className="dot-overlay-hero" />

      <div style={{ position: 'relative', zIndex: 1, textAlign: 'center', padding: '24px 16px', width: '100%', maxWidth: 500 }}>
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-text)' }}>نظام الحضور</div>
        </div>

        {/* ===== LOCATION PENDING: Acquiring GPS ===== */}
        {locStatus === 'pending' ? (
          <div className="auth-card" style={{
            padding: '48px 32px',
            width: '100%',
            margin: '0 auto',
            borderRadius: '24px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.05)',
            background: 'white',
            border: '1px solid var(--color-border)'
          }}>
            <div style={{
              width: 64, height: 64, borderRadius: '50%', margin: '0 auto 24px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 32, background: 'rgba(41,173,213,0.1)',
              border: '2px solid rgba(41,173,213,0.3)',
              animation: 'pulse 2s ease-in-out infinite',
            }}>📍</div>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: 'var(--color-text)', marginBottom: 12 }}>
              {tr('Acquiring Location...', 'جاري تحديد الموقع...')}
            </h2>
            <p style={{ fontSize: 14, color: 'var(--c-text-2)', lineHeight: 1.7, marginBottom: 8 }}>
              {tr(
                'Please allow location access when your browser asks. This is required to verify your attendance.',
                'يرجى السماح بالوصول للموقع عندما يطلب المتصفح ذلك. هذا مطلوب للتحقق من حضورك.'
              )}
            </p>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              fontSize: 13, color: 'var(--c-text-3)', marginTop: 16,
            }}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: 'var(--c-cyan)', animation: 'pulse 1.5s ease-in-out infinite' }} />
              {tr('Waiting for browser permission...', 'في انتظار إذن المتصفح...')}
            </div>

            <style>{`
              @keyframes pulse {
                0%, 100% { opacity: 1; transform: scale(1); }
                50% { opacity: 0.6; transform: scale(1.05); }
              }
            `}</style>
          </div>

          /* ===== LOCATION DENIED/UNSUPPORTED: Blocking warning card ===== */
        ) : (locStatus === 'denied' || locStatus === 'unsupported') ? (
          <div className="auth-card " style={{ padding: '36px 24px', width: '100%', margin: '0 auto', background: 'rgba(239,68,68,0.05)', borderColor: 'rgba(239,68,68,0.2)' }}>
            <div style={{
              width: 64, height: 64, borderRadius: '50%', margin: '0 auto 20px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 30, color: 'var(--c-red)', background: 'rgba(239,68,68,0.1)',
              border: '2px solid rgba(239,68,68,0.2)',
            }}>🚫</div>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: 'var(--color-error)', marginBottom: 12 }}>
              {tr('Location Access Required', 'الوصول للموقع مطلوب')}
            </h2>
            <p style={{ fontSize: 14, color: 'var(--c-text-2)', marginBottom: 20, lineHeight: 1.7 }}>
              {tr(
                'You cannot submit attendance without granting location permission. Your location is used to verify you are physically present.',
                'لا يمكنك تسجيل الحضور دون السماح بالوصول للموقع. يُستخدم موقعك للتحقق من تواجدك الفعلي.'
              )}
            </p>

            {/* Error details */}
            {locationError && (
              <div style={{
                fontSize: 13, color: 'var(--c-gold)', marginBottom: 20, padding: '14px 16px',
                background: 'rgba(234,179,8,0.08)', borderRadius: 10,
                textAlign: isRTL ? 'right' : 'left', border: '1px solid rgba(234,179,8,0.15)',
              }}>
                <strong style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>
                  {tr('What happened:', 'ما حدث:')}
                </strong>
                <span style={{ lineHeight: 1.6 }}>{locationError}</span>

                {window.location.protocol === 'http:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1' && (
                  <div style={{
                    marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(234,179,8,0.15)',
                    fontSize: 12, opacity: 0.9,
                  }}>
                    <strong>⚠️ {tr('HTTPS Required:', 'مطلوب HTTPS:')}</strong>{' '}
                    {tr(
                      'Mobile browsers block GPS over insecure (HTTP) connections. This page must be served over HTTPS for location to work.',
                      'المتصفحات المحمولة تمنع GPS عبر اتصالات HTTP غير الآمنة. يجب تقديم هذه الصفحة عبر HTTPS حتى يعمل الموقع.'
                    )}
                  </div>
                )}
              </div>
            )}

            {/* How-to-fix steps (mobile-friendly) */}
            {retryCount >= 2 && (
              <div style={{
                fontSize: 13, color: 'var(--c-text-2)', marginBottom: 20, padding: '14px 16px',
                background: 'rgba(41,173,213,0.06)', borderRadius: 10,
                textAlign: isRTL ? 'right' : 'left', border: '1px solid rgba(41,173,213,0.12)',
                lineHeight: 1.8,
              }}>
                <strong style={{ display: 'block', marginBottom: 8, color: 'var(--c-cyan)' }}>
                  {tr('💡 If the popup doesn\'t appear:', '💡 إذا لم يظهر الطلب:')}
                </strong>
                <div>{tr('1. Open your phone Settings → Privacy → Location Services → ensure ON', '1. افتح إعدادات هاتفك ← الخصوصية ← خدمات الموقع ← تأكد أنها مفعلة')}</div>
                <div>{tr('2. In your browser, tap the 🔒 icon in the address bar', '2. في المتصفح، اضغط على أيقونة 🔒 في شريط العناوين')}</div>
                <div>{tr('3. Find "Location" and set it to "Allow"', '3. ابحث عن "الموقع" واضبطه على "سماح"')}</div>
                <div>{tr('4. Refresh this page and try again', '4. أعد تحميل هذه الصفحة وحاول مرة أخرى')}</div>
              </div>
            )}

            {/* Retry button */}
            <button
              id="btn-request-location"
              className="btn btn-primary"
              style={{
                width: '100%', padding: '14px 0', fontSize: 15, fontWeight: 600,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}
              onClick={handleRetryLocation}
              disabled={retrying}
            >
              {retrying ? (
                <>
                  <span style={{ display: 'inline-block', width: 16, height: 16, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                  {tr('Requesting...', 'جاري الطلب...')}
                </>
              ) : (
                <>📍 {tr('Request Location Again', 'طلب الموقع مرة أخرى')}</>
              )}
            </button>

            {retryCount > 0 && (
              <p style={{ fontSize: 12, color: 'var(--c-text-3)', marginTop: 12 }}>
                {tr(`Attempt ${retryCount + 1}`, `المحاولة ${retryCount + 1}`)}
              </p>
            )}

            <style>{`
              @keyframes spin {
                to { transform: rotate(360deg); }
              }
            `}</style>
          </div>

          /* ===== LOCATION GRANTED + IDLE: Show the check-in form ===== */
        ) : status === 'idle' ? (
          <div className="auth-card" style={{
            padding: '40px 32px',
            width: '100%',
            margin: '0 auto',
            borderRadius: '24px',
            boxShadow: '0 10px 40px rgba(0,0,0,0.08)',
            background: 'white',
            border: '1px solid var(--color-border)'
          }}>
            {/* Location success badge */}
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '6px 14px', borderRadius: 20, marginBottom: 24,
              fontSize: 12, fontWeight: 500, color: 'var(--c-green)',
              background: 'rgba(0,166,0,0.08)', border: '1px solid rgba(0,166,0,0.15)',
            }}>
              {tr('✓ Location Verified', '✓ تم التحقق من الموقع')}
            </div>

            <h2 style={{ fontSize: 20, fontWeight: 600, color: 'var(--color-text)', marginBottom: 28, textAlign: 'center' }}>
              {tr('Enter your student code to record attendance', 'أدخل كود الطالب لتسجيل حضورك')}
            </h2>
            <form onSubmit={handleSubmit}>
              <input
                id="input-student-code"
                className="form-input"
                type="text"
                placeholder=""
                value={code}
                onChange={e => setCode(e.target.value)}
                required
                autoFocus
                inputMode="numeric"
                pattern="[0-9]*"
                style={{
                  textAlign: 'center',
                  fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif",
                  fontSize: '1.2rem',
                  padding: '12px 16px',
                  letterSpacing: '.08em',
                  color: 'var(--accent-600)',
                  borderRadius: '12px',
                  border: '2px solid var(--accent-100)',
                  background: 'white',
                  width: '100%',
                  marginBottom: '20px'
                }}
              />
              <button
                id="btn-submit-attendance"
                type="submit"
                className="btn btn-primary"
                disabled={loading || !locationGranted}
                style={{
                  width: '100%',
                  marginTop: 8,
                  height: '56px',
                  fontSize: '1.1rem',
                  fontWeight: 700,
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  lineHeight: '1.2',
                  boxShadow: '0 4px 12px rgba(34, 197, 94, 0.2)',
                  transition: 'all 0.2s ease',
                  cursor: 'pointer',
                  border: 'none',
                  outline: 'none'
                }}
                onMouseOver={(e) => {
                  e.currentTarget.style.transform = 'translateY(-2px)';
                  e.currentTarget.style.boxShadow = '0 6px 20px rgba(34, 197, 94, 0.3)';
                }}
                onMouseOut={(e) => {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(34, 197, 94, 0.2)';
                }}
              >
                {loading ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div className="spinner" style={{ width: '18px', height: '18px', borderTopColor: '#fff' }} />
                    <span>{tr('Submitting...', 'جاري التسجيل...')}</span>
                  </div>
                ) : tr('Record Attendance', 'تسجيل الحضور')}
              </button>
            </form>
          </div>

          /* ===== RESULT STATE: success / duplicate / error / warning ===== */
        ) : (
          <div className="auth-card" style={{
            padding: '40px 32px',
            width: '100%',
            margin: '0 auto',
            borderRadius: '24px',
            background: 'white',
            border: status === 'error' ? '2px solid var(--color-error)' : `2px solid ${statusConfig[status].borderGlow}`,
            boxShadow: status === 'error' ? '0 10px 30px rgba(239, 68, 68, 0.15)' : `0 10px 30px ${statusConfig[status].glow}`,
            textAlign: 'center'
          }}>
            <div style={{
              width: 72, height: 72, borderRadius: '50%', margin: '0 auto 24px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 32, fontWeight: 700, color: statusConfig[status].color,
              background: statusConfig[status].glow, border: `2px solid ${statusConfig[status].borderGlow}`,
            }}>{statusConfig[status].icon}</div>
            <h2 style={{ fontSize: 28, fontWeight: 700, color: status === 'error' ? 'var(--color-error)' : 'var(--color-text)', marginBottom: 16, textAlign: 'center' }}>
              {status === 'success' ? tr('Success!', 'نجاح!') : status === 'warning' ? tr('Pending', 'قيد الانتظار') : status === 'duplicate' ? tr('Already Recorded', 'تم التسجيل مسبقاً') : tr('Error', 'خطأ')}
            </h2>
            <p style={{ fontSize: 18, fontWeight: 500, color: 'var(--color-text-muted)', marginBottom: 32, textAlign: 'center', lineHeight: 1.6, width: '100%' }}>{message}</p>
            {timestamp && <p style={{ fontSize: 14, color: 'var(--accent-600)', fontFamily: "'IBM Plex Sans Arabic', sans-serif", textAlign: 'center', marginBottom: 12 }}>{timestamp}</p>}
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', width: '100%', marginTop: 8 }}>
              <button className="btn btn-primary" onClick={reset} style={{
                width: '100%', maxWidth: '280px', height: '56px', fontSize: '18px', fontWeight: 600,
                display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center'
              }}>
                {tr('Try Again', 'إعادة المحاولة')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

