import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, QrCode, Users, X, CalendarCheck, RotateCcw, Trash2 } from 'lucide-react'
import { client } from '../../api/client'
import { useAuth } from '../../context/AuthContext'
import { isFeatureEnabled } from '../../utils/features'
import { useLang } from '../../context/LangContext'
import type { Session, Course } from '../../types'
import Select from '../../components/ui/Select'
import { captureBestPosition, isLikelyDesktop } from '../../utils/geolocation'

export default function SessionsPage() {
  const { isTeacher, isTA, features } = useAuth()
  const canQr = isFeatureEnabled(features, 'qr_checkin')
  const { t, lang, te } = useLang()
  const [sessions, setSessions]   = useState<Session[]>([])
  const [courses, setCourses]     = useState<Course[]>([])
  const [loading, setLoading]     = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ session_name: '', course_id: '', location_radius_meters: 50 })
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const [gpsStatus, setGpsStatus] = useState<'idle'|'loading'|'success'|'error'>('idle')
  const [gpsData, setGpsData] = useState<{lat: number|null, lng: number|null, accuracy: number|null}>({lat: null, lng: null, accuracy: null})

  const handleOpenCreate = () => {
    const nextState = !showCreate;
    setShowCreate(nextState)
    if (nextState) {
      setGpsStatus('idle')
      setGpsData({ lat: null, lng: null, accuracy: null })
      setError('')
    }
  }

  const handleGetLocation = async () => {
    setGpsStatus('loading')
    try {
      const pos = await captureBestPosition({
        targetAccuracyMeters: isLikelyDesktop() ? 50 : 30,
        maxWaitMs: isLikelyDesktop() ? 28_000 : 22_000,
      })
      setGpsData({ lat: pos.latitude, lng: pos.longitude, accuracy: pos.accuracy })
      setGpsStatus('success')
    } catch (err) {
      console.error('GPS Error:', err)
      setGpsStatus('error')
    }
  }

  const radiusM = typeof form.location_radius_meters === 'number' ? form.location_radius_meters : 50
  const anchorAccuracy = gpsData.accuracy
  const anchorPoor =
    anchorAccuracy != null &&
    (anchorAccuracy > radiusM || anchorAccuracy > 80)

  const handleLatChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setGpsData(prev => ({ ...prev, lat: val ? parseFloat(val) : null, accuracy: null }))
  }

  const handleLngChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setGpsData(prev => ({ ...prev, lng: val ? parseFloat(val) : null, accuracy: null }))
  }

  const load = async () => {
    setLoading(true)
    try {
      const [s, c] = await Promise.all([
        client.get('/sessions'),
        client.get('/courses'),
      ])
      setSessions(s.data)
      setCourses(c.data)
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
    } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (gpsData.lat == null || gpsData.lng == null) {
      setError(lang === 'ar' ? 'حدد موقع الجلسة أولاً' : 'Set session location first')
      return
    }
    if (anchorPoor) {
      const msg = lang === 'ar'
        ? `دقة موقع اللابتوب ضعيفة (±${Math.round(anchorAccuracy!)}م) وأكبر من نطاق الحضور (${radiusM}م). يُفضّل تحديد الموقع من موبايل المحاضر داخل القاعة، أو زيادة النطاق.`
        : `Laptop location accuracy (±${Math.round(anchorAccuracy!)}m) exceeds the attendance radius (${radiusM}m). Set location from the instructor phone inside the room, or increase the radius.`
      if (!window.confirm(msg + (lang === 'ar' ? '\n\nمتابعة على أي حال؟' : '\n\nContinue anyway?'))) {
        return
      }
    }
    setSaving(true); setError('')
    try {
      await client.post('/sessions', {
        ...form,
        expected_latitude: gpsData.lat,
        expected_longitude: gpsData.lng,
        location_anchor_accuracy_meters: gpsData.accuracy ?? undefined,
      })
      setShowCreate(false)
      setForm({ session_name: '', course_id: '', location_radius_meters: 50 })
      load()
    } catch (err: any) {
      if (err.response?.status === 409 && err.response?.data?.detail?.error_code === 'err_session_already_open') {
        setError(`يوجد جلسة مفتوحة بالفعل لهذه المادة: ${err.response.data.detail.open_session_name}`)
      } else {
        setError(te(err.response?.data?.detail))
      }
    } finally { setSaving(false) }
  }

  const closeSession = async (id: string) => {
    try {
      await client.put(`/sessions/${id}/close`)
      setSessions(s => s.map(x => x.id === id ? { ...x, status: 'closed' } : x))
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
    }
  }

  const reopenSession = async (id: string) => {
    try {
      await client.put(`/sessions/${id}/reopen`)
      setSessions(s => s.map(x => x.id === id ? { ...x, status: 'open' } : x))
    } catch (err: any) {
      if (err.response?.status === 409 && err.response?.data?.detail?.error_code === 'err_session_already_open') {
        setError(`يوجد جلسة مفتوحة بالفعل لهذه المادة: ${err.response.data.detail.open_session_name}`)
      } else {
        setError(te(err.response?.data?.detail))
      }
    }
  }

  const deleteSession = async (id: string) => {
    if (!window.confirm(t('confirm_delete_session'))) return
    try {
      await client.delete(`/sessions/${id}`)
      setSessions(s => s.filter(x => x.id !== id))
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
    }
  }

  const canManage = isTeacher || isTA

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('sessions_title')}</h1>
          <p className="page-subtitle">{lang === 'ar' ? 'إنشاء وإدارة جلسات الحضور' : 'Manage and track session attendance'}</p>
        </div>
        {canManage && (
          <button className="btn btn-primary" onClick={handleOpenCreate}>
            <Plus size={16} /> {t('new_session_btn')}
          </button>
        )}
      </div>

      {error && !showCreate && (
        <div className="card " style={{ padding: '10px 16px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderColor: 'rgba(255,59,48,.3)', background: 'rgba(255,59,48,.06)' }}>
          <span style={{ fontSize: 13, color: 'var(--c-red)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>⚠</span>
            <span>{error}</span>
          </span>
          <button onClick={() => setError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--c-text-3)', fontSize: 16, padding: 0 }}>×</button>
        </div>
      )}

      {showCreate && (
        <div className="card mb-md">
          <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--gap-md)' }}>
            <h2 style={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>{t('create_session')}</h2>
          </div>
          <form onSubmit={create} className="form-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
            <div className="form-group">
              <label className="form-label">{t('session_name')}</label>
              <input className="form-input" required value={form.session_name}
                onChange={e => setForm(f => ({ ...f, session_name: e.target.value }))}
                placeholder={lang === 'ar' ? 'محاضرة 1' : 'Lecture 1'} />
            </div>
            <div className="form-group">
              <label className="form-label">{t('course')}</label>
              <Select
                className="form-input"
                value={form.course_id}
                onChange={(val: string) => setForm(f => ({ ...f, course_id: val }))}
                options={[
                  { value: '', label: t('select_course') },
                  ...courses.map(c => ({ value: c.id, label: `${c.name} (${c.code})` }))
                ]}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{lang === 'ar' ? 'نطاق الحضور (بالأمتار)' : 'Allowed Radius (meters)'}</label>
              <input 
                type="number" 
                className="form-input" 
                min={40} 
                max={200} 
                value={form.location_radius_meters}
                onChange={e => {
                  const next = e.target.value === '' ? '' : Number.parseInt(e.target.value, 10)
                  setForm(f => ({ ...f, location_radius_meters: next === '' || Number.isNaN(next) ? 50 : next }))
                }}
                placeholder="50" 
              />
              <span style={{ fontSize: 11, color: 'var(--c-text-3)' }}>
                {lang === 'ar' ? 'أقصى مسافة مسموحة للطلاب (40 - 200 متر)' : 'Max distance for students (40 - 200m)'}
              </span>
            </div>
            
            <div style={{ gridColumn: '1/-1' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                <label className="form-label" style={{ margin: 0 }}>{lang === 'ar' ? 'موقع الجلسة (إجباري)' : 'Session Location (Required)'}</label>
                <button type="button" className="btn btn-secondary" style={{ padding: '4px 12px', fontSize: 12 }} onClick={handleGetLocation}>
                  {lang === 'ar' ? 'استخدم موقعي الحالي' : 'Use My Location'}
                </button>
                {gpsStatus === 'loading' && <span style={{ color: 'var(--c-amber)', fontSize: 12 }}>{t('loading')}</span>}
                {gpsStatus === 'success' && <span style={{ color: 'var(--c-green)', fontSize: 12 }}>{lang === 'ar' ? 'تم تحديد الموقع بنجاح' : 'Location selected successfully'}</span>}
                {gpsStatus === 'error' && <span style={{ color: 'var(--c-red)', fontSize: 12 }}>{lang === 'ar' ? 'تعذر تحديد الموقع' : 'Failed to get location'}</span>}
              </div>
              {isLikelyDesktop() && (
                <p style={{ fontSize: 11, color: 'var(--c-amber)', marginBottom: 8, lineHeight: 1.5 }}>
                  {lang === 'ar'
                    ? 'تنبيه: موقع اللابتوب غالباً أقل دقة (Wi‑Fi) وقد يبعد مئات الأمتار عن القاعة. الأفضل فتح النظام من موبايل المحاضر داخل القاعة عند «استخدم موقعي الحالي».'
                    : 'Note: Laptop GPS/Wi‑Fi location is often inaccurate (sometimes 100m+ off). For best results, set location from the instructor phone inside the classroom.'}
                </p>
              )}
              {anchorAccuracy != null && gpsStatus === 'success' && (
                <p style={{
                  fontSize: 11,
                  marginBottom: 8,
                  color: anchorPoor ? 'var(--c-red)' : 'var(--c-text-3)',
                }}>
                  {lang === 'ar'
                    ? `دقة نقطة الجلسة: ±${Math.round(anchorAccuracy)} متر${anchorPoor ? ' — ضعيفة بالنسبة للنطاق' : ''}`
                    : `Session anchor accuracy: ±${Math.round(anchorAccuracy)} m${anchorPoor ? ' — poor for this radius' : ''}`}
                </p>
              )}
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: 11, color: 'var(--c-text-2)' }}>{lang === 'ar' ? 'خط العرض' : 'Latitude'}</label>
                  <input type="number" step="any" required className="form-input" style={{ color: 'var(--c-cyan)' }} value={gpsData.lat ?? ''} onChange={handleLatChange} />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ fontSize: 11, color: 'var(--c-text-2)' }}>{lang === 'ar' ? 'خط الطول' : 'Longitude'}</label>
                  <input type="number" step="any" required className="form-input" style={{ color: 'var(--c-cyan)' }} value={gpsData.lng ?? ''} onChange={handleLngChange} />
                </div>
              </div>
            </div>
            {error && <p className="form-error" style={{ gridColumn: '1/-1' }}>{error}</p>}
            <div className="flex gap-sm" style={{ gridColumn: '1/-1' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? t('creating') : t('add')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowCreate(false)}>{t('cancel')}</button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="loading-center"><div className="spinner" /></div>
      ) : sessions.length === 0 ? (
        <div className="empty-state">
          <CalendarCheck size={48} />
          <h3>{t('no_sessions')}</h3>
          <p>{lang === 'ar' ? 'أنشئ جلستك الأولى الآن' : 'Create your first session now'}</p>
        </div>
      ) : (
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>{t('session_name')}</th><th>{t('course')}</th><th>{lang === 'ar' ? 'النطاق' : 'Radius'}</th><th>{t('status')}</th>
                <th>{t('date')}</th><th>{t('actions')}</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map(s => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 600 }}>
                    <Link to={`/sessions/${s.id}`} style={{ color: 'var(--c-cyan)', textDecoration: 'none' }}>
                      {s.session_name}
                    </Link>
                  </td>
                  <td className="text-sm">{s.course?.name ?? s.course_id.slice(0,8) + '…'}</td>
                  <td style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{s.location_radius_meters}m</td>
                  <td>
                    <span className={`badge ${s.status === 'open' ? 'badge-green' : 'badge-gray'}`}>
                      {s.status === 'open' ? t('open') : t('closed')}
                    </span>
                  </td>
                  <td style={{ fontSize: 13 }}>
                    {new Date(s.opened_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                  </td>
                  <td>
                    <div className="flex gap-xs">
                      {canQr && (s.status === 'open' ? (
                        <Link to={`/sessions/${s.id}/qr`}
                          className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: 'var(--font-xs)' }}>
                          <QrCode size={13} /> {t('qr_code')}
                        </Link>
                      ) : (
                        <button 
                          className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: 'var(--font-xs)' }}
                          onClick={() => alert('يجب فتح الجلسة أولاً لتوليد الرمز.')}
                        >
                          <QrCode size={13} /> {t('qr_code')}
                        </button>
                      ))}
                      {canManage && (
                        <Link to={`/sessions/${s.id}`}
                          className="btn btn-ghost" style={{ padding: '0.3rem 0.6rem', fontSize: 'var(--font-xs)' }}>
                          <Users size={13} /> {t('attendance')}
                        </Link>
                      )}
                      {canManage && s.status === 'open' && (
                        <button className="btn btn-danger" style={{ padding: '0.3rem 0.6rem', fontSize: 'var(--font-xs)' }}
                          onClick={() => closeSession(s.id)}>
                          <X size={13} /> {t('close_session')}
                        </button>
                      )}
                      {canManage && s.status === 'closed' && (
                        <button className="btn btn-primary" style={{ padding: '0.3rem 0.6rem', fontSize: 'var(--font-xs)' }}
                          onClick={() => reopenSession(s.id)}>
                          <RotateCcw size={13} /> {t('reopen_session')}
                        </button>
                      )}
                      {canManage && (
                        <button className="btn btn-ghost" style={{ padding: '0.3rem 0.6rem', fontSize: 'var(--font-xs)', color: 'var(--c-red)' }}
                          onClick={() => deleteSession(s.id)}>
                          <Trash2 size={13} /> {t('delete')}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
