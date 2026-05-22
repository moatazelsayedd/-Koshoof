import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getStudentMe, updateStudentMe, uploadStudentPhotoMe, deleteStudentPhoto } from '../../api/students'
import { useLang } from '../../context/LangContext'
import { useAuth } from '../../context/AuthContext'
import { formatNumber, formatPercent } from '../../utils/format'
import { sounds } from '../../utils/sounds'
import { resolveImageUrl } from '../../utils/imageUrl'
import type { StudentProfile } from '../../types'

export default function StudentSelfProfilePage() {
  const navigate = useNavigate()
  const { t, lang, isRTL } = useLang()
  const { setUser } = useAuth()

  const [student, setStudent] = useState<StudentProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [success, setSuccess] = useState('')
  const [form, setForm] = useState({ bio: '', photo_url: '', notification_email: '' })

  useEffect(() => {
    setLoading(true)
    getStudentMe()
      .then((res) => { 
        setStudent(res.data); 
        setForm({ 
          bio: res.data.bio || '', 
          photo_url: res.data.photo_url || '',
          notification_email: res.data.notification_email || '' 
        }) 
      })
      .catch(() => { setError(t('failed_load_profile') || 'Failed to load profile'); sounds.error() })
      .finally(() => setLoading(false))
  }, [t])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError('')
    try {
      await updateStudentMe({ 
        bio: form.bio || null, 
        notification_email: form.notification_email || null 
      } as any)
      const res = await getStudentMe()
      setStudent(res.data); setIsEditing(false)
      setSuccess('save_done') // mark for button animation
      sounds.success()
      setTimeout(() => setSuccess(''), 2000)
    } catch (err: unknown) {
      setError((err as any)?.response?.data?.detail || t('save_failed') || 'Save failed'); sounds.error()
    } finally { setSaving(false) }
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true); setError(''); setSuccess('')
    try {
      const res = await uploadStudentPhotoMe(file)
      setForm(prev => ({ ...prev, photo_url: res.data.photo_url }))
      if (student) setStudent({ ...student, photo_url: res.data.photo_url })
      setUser(prev => prev ? { ...prev, photo_url: res.data.photo_url } : null)
      setSuccess(t('photo_upload_success') || 'Photo uploaded successfully'); sounds.success()
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Photo upload failed'); sounds.error()
    } finally { setUploading(false); e.target.value = '' }
  }

  const handleRemovePhoto = async () => {
    if (!student) return
    sounds.click(); setSuccess(''); setError('')
    try {
      await deleteStudentPhoto(student.id)
      setStudent(prev => prev ? { ...prev, photo_url: null } : null)
      setForm(prev => ({ ...prev, photo_url: '' }))
      setUser(prev => prev ? { ...prev, photo_url: null as any } : null)
      setSuccess('photo_done'); sounds.success()
      setTimeout(() => setSuccess(''), 2000)
    } catch (err: any) { setError(err?.response?.data?.detail || 'Removal failed'); sounds.error() }
  }

  if (loading) return <div className="page active"><div className="tbl-empty">{t('loading')}</div></div>
  if (error && !student) return <div className="page active"><div className="notice-err">{error}</div></div>
  if (!student) return <div className="page active"><div className="tbl-empty">{t('no_data')}</div></div>

  return (
    <div className="page active">
      <div className="page-header profile-header-row">
        <div>
          <h1 className="page-title">{t('my_profile')}</h1>
          <p className="page-sub" style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", color: 'var(--c-cyan)' }}>{formatNumber(student.student_code, lang)}</p>
        </div>
        <div className="profile-header-group">
          <div className="profile-header-buttons">
            {!isEditing && (<button className="btn btn-secondary" onClick={() => { sounds.click(); setIsEditing(true) }}>{t('edit_profile')}</button>)}
            <button className="btn btn-secondary" style={{ marginLeft: 8 }} onClick={() => { sounds.click(); navigate(-1) }}>{t('back')}</button>
          </div>
        </div>
      </div>

      {error && <div className="notice-err" style={{ marginBottom: 16 }}>{error}</div>}
      {success === 'photo_done' && <div className="notice-success" style={{ marginBottom: 16 }}>{t('photo_upload_success')}</div>}

      <div className="form-grid-responsive" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gap: 24, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div className="card" style={{ padding: 24 }}>
            <div className="profile-hero-flex" style={{ position: 'relative', zIndex: 2 }}>
              <div className="spring-enter stagger-1" style={{ flexShrink: 0, textAlign: 'center', alignSelf: 'center' }}>
                <div style={{ position: 'relative', marginBottom: 16 }}>
                  {student.photo_url ? (
                    <img src={resolveImageUrl(student.photo_url)} alt={student.full_name}
                      style={{ width: 140, height: 140, borderRadius: 12, objectFit: 'cover', border: '2px solid rgba(255,255,255,0.08)' }} />
                  ) : (
                    <div style={{ width: 140, height: 140, borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '2px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--c-text-3)', fontSize: 48 }}>
                      {student.full_name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  {isEditing && (
                    <label style={{
                      position: 'absolute', bottom: -10, right: -10,
                      width: 36, height: 36, borderRadius: '50%',
                      background: 'linear-gradient(135deg, #16A34A, #22C55E)', color: '#fff',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      cursor: 'pointer', border: '3px solid var(--c-bg)',
                      boxShadow: '0 4px 16px rgba(33,77,152,0.4)'
                    }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                        <circle cx="12" cy="13" r="4"></circle>
                      </svg>
                      <input type="file" style={{ display: 'none' }} accept="image/*" onChange={handlePhotoUpload} disabled={uploading} />
                    </label>
                  )}
                </div>
                {uploading && <p style={{ fontSize: 11, color: 'var(--c-gold)', marginTop: 4 }}>{t('uploading')}</p>}
                {isEditing && (
                  <button type="button" className="lnk" onClick={handleRemovePhoto} disabled={saving} style={{ cursor: 'pointer', background: 'none', border: 'none', display: 'block', margin: '12px auto 0', fontSize: 13, color: 'var(--c-text-2)' }}>
                    {t('remove') || 'Remove'}
                  </button>
                )}
              </div>

              <div style={{ flexGrow: 1 }}>
                <h2 className="spring-enter stagger-2" style={{ fontSize: 26, fontWeight: 700, color: '#fff', marginBottom: 6 }}>{student.full_name}</h2>
                <div className="spring-enter stagger-3" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
                  <span className="badge" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', color: 'var(--c-text-2)' }}>
                    {t('id')}: {formatNumber(student.student_code, lang)}
                  </span>
                  <span className="badge" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', color: 'var(--c-text-2)' }}>
                    {student.student_phone || '—'}
                  </span>
                  <span className={`badge ${student.is_account_activated ? 'badge-green' : 'badge-red'}`}>
                    {student.is_account_activated ? (isRTL ? 'تسجيل الدخول مفعل' : 'Login Enabled') : (isRTL ? 'تسجيل الدخول غير مفعل' : 'Login Disabled')}
                  </span>
                  <span className={`badge ${student.telegram_student_id ? 'badge-green' : 'badge-gray'}`} style={{ color: student.telegram_student_id ? 'var(--c-green)' : 'inherit' }}>
                    {isRTL ? 'تيليجرام' : 'Telegram'}: {student.telegram_student_id ? '✓' : '—'}
                  </span>
                  <span className="badge" style={{ background: 'rgba(41,173,213,.15)', color: '#fff', border: '1px solid rgba(41,173,213,.3)' }}>
                    {t(`year_${student.year?.toLowerCase()}` as any)}
                  </span>
                </div>

                {isEditing ? (
                  <form onSubmit={handleSave} className="spring-enter stagger-4">
                    <div className="form-group" style={{ marginBottom: 16 }}>
                      <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--c-gold)" strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                        {isRTL ? 'إيميل الإشعارات (اختياري)' : 'Notification Email (Optional)'}
                      </label>
                      <input className="form-input" type="email" value={form.notification_email} onChange={e => setForm({ ...form, notification_email: e.target.value })}
                        placeholder={isRTL ? 'لاستلام إنذارات الغياب' : 'To receive absence warnings'} />
                      <p style={{ fontSize: 11, color: 'var(--c-text-3)', marginTop: 4 }}>
                        {isRTL ? 'سيتم إرسال تنبيهات الحضور والغياب إلى هذا البريد' : 'Absence warnings and alerts will be sent here'}
                      </p>
                    </div>
                    <div className="form-group" style={{ marginBottom: 16 }}>
                      <label className="form-label">{t('bio')}</label>
                      <textarea className="form-input" rows={4} value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })}
                        placeholder={t('tell_us_about_yourself')} style={{ resize: 'none' }} />
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="submit" className={`btn btn-primary ${success === 'save_done' ? 'btn-success' : ''}`} disabled={saving}>
                        {success === 'save_done' ? (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                        ) : saving ? t('saving') : t('save_bio')}
                      </button>
                      <button type="button" className="btn btn-ghost" onClick={() => { sounds.click(); setIsEditing(false) }}>{t('cancel')}</button>
                    </div>
                  </form>
                ) : (
                  <div className="spring-enter stagger-4" style={{ background: 'rgba(255,255,255,0.03)', padding: 18, borderRadius: 10, fontSize: 14, color: 'var(--c-text-2)', lineHeight: 1.6, border: '1px solid rgba(255,255,255,0.06)' }}>
                    {student.bio || <span style={{ fontStyle: 'italic', opacity: 0.6 }}>{t('no_bio_yet')}</span>}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="card spring-enter stagger-5" style={{ padding: 24 }}>
            <div className="card-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <h3 style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>{isRTL ? 'سجل الدرجات' : 'Grades History'}</h3>
              <button 
                className="lnk" 
                onClick={() => { sounds.click(); navigate(`/grades?studentId=${student.id}`) }}
                style={{ fontSize: 13, color: 'var(--c-cyan)', cursor: 'pointer', background: 'none', border: 'none' }}
              >
                {isRTL ? 'عرض الكل' : 'View All'}
              </button>
            </div>
            {student.quiz_history.length === 0 ? (
              <div className="tbl-empty" style={{ padding: '40px 0' }}>{isRTL ? 'لا توجد درجات مسجلة.' : 'No grades recorded yet.'}</div>
            ) : (
              <div className="tbl-wrap" style={{ boxShadow: 'none', border: 'none', background: 'transparent', backdropFilter: 'none' }}>
                <table>
                  <thead>
                    <tr>
                      <th>{isRTL ? 'الاختبار' : 'Quiz'}</th>
                      <th>{isRTL ? 'الحالة' : 'Status'}</th>
                      <th>{isRTL ? 'الدرجة' : 'Grade'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {student.quiz_history.map((q, i) => (
                      <tr key={i} className="tbl-tr spring-enter" style={{ animationDelay: `${0.2 + i * 0.04}s` }}>
                        <td style={{ fontWeight: 600 }}>{q.quiz_name}</td>
                        <td>
                          <span className={`badge badge-${q.status === 'graded' ? 'present' : q.status === 'excused' ? 'warning' : q.status === 'absent' ? 'absent' : 'gray'}`}>
                            {isRTL 
                              ? (q.status === 'graded' ? 'تم التقييم' : q.status === 'excused' ? 'بعذر' : q.status === 'absent' ? 'غائب' : 'لم يقيم')
                              : q.status}
                          </span>
                        </td>
                        <td style={{ fontWeight: 700, color: 'var(--c-cyan)', fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif" }}>
                          {q.grade !== null ? `${formatNumber(Number(q.grade), lang)} / ${formatNumber(Number(q.max_grade || 0), lang)}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card spring-enter stagger-5" style={{ padding: 24, marginTop: 24 }}>
            <div className="card-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <h3 style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>{t('full_attendance_history')}</h3>
              <button 
                className="lnk" 
                onClick={() => { sounds.click(); navigate('/attendance') }}
                style={{ fontSize: 13, color: 'var(--c-cyan)', cursor: 'pointer', background: 'none', border: 'none' }}
              >
                {isRTL ? 'عرض الكل' : 'View All'}
              </button>
            </div>
            {student.attendance_history.length === 0 ? (
              <div className="tbl-empty" style={{ padding: '40px 0' }}>{t('no_history_records')}</div>
            ) : (
              <div className="tbl-wrap" style={{ boxShadow: 'none', border: 'none', background: 'transparent', backdropFilter: 'none' }}>
                <table >
                  <thead><tr>
                    <th >{t('course')}</th>
                    <th >{t('session_name')}</th>
                    <th >{t('status')}</th>
                    <th >{t('recorded_at')}</th>
                  </tr></thead>
                  <tbody>
                    {student.attendance_history.map((rec, i) => (
                      <tr key={i} className="tbl-tr spring-enter" style={{ animationDelay: `${0.2 + i * 0.04}s` }}>
                        <td  style={{ fontWeight: 600 }}>{rec.course_name}</td>
                        <td >{rec.session_name}</td>
                        <td >
                          <span className={`badge badge-${rec.status}`}>
                            <span className="badge-dot" style={{ backgroundColor: rec.status === 'present' ? 'var(--c-green)' : 'var(--c-red)' }} />
                            {rec.status === 'present' ? (
                              (rec as any).verification_reason && ((rec as any).verification_reason.includes('تظلم') || (rec as any).verification_reason.toLowerCase().includes('appeal'))
                                ? (isRTL ? 'حاضر (بالتظلم)' : 'Present (Appeal)')
                                : t('present')
                            ) : t(rec.status as any)}
                          </span>
                        </td>
                        <td  style={{ color: 'var(--c-cyan)', fontSize: 12, fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif" }}>
                          {new Date(rec.recorded_at).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div className="card spring-enter stagger-6" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--c-text-3)', textTransform: 'uppercase', marginBottom: 20, letterSpacing: '.1em' }}>{t('attendance_summary')}</h3>
            {(() => {
              const totalAtt = student.stats.present_count + student.stats.absent_count;
              const pct = (totalAtt > 0 && student.stats.present_count != null) ? Math.round((student.stats.present_count / totalAtt) * 100) : 0;
              const riskColor = totalAtt === 0 ? 'var(--c-text-3)' : pct >= 75 ? 'var(--c-green)' : pct >= 50 ? 'var(--c-amber)' : 'var(--c-red)';
              const riskGlow = totalAtt === 0 ? 'transparent' : pct >= 75 ? 'rgba(0,166,0,0.4)' : pct >= 50 ? 'rgba(220,162,71,0.4)' : 'rgba(239,68,68,0.4)';
              return (
                <div style={{ textAlign: 'center', marginBottom: 24 }}>
                  <div className="display-number" style={{
                    fontSize: 36, fontWeight: 700,
                    color: riskColor,
                    fontFamily: "'IBM Plex Sans',serif", marginBottom: 4,
                  }}>{formatPercent(pct, lang)}</div>
                  <div style={{ fontSize: 12, color: 'var(--c-text-3)', fontWeight: 500 }}>{t('overall_attendance_rate')}</div>
                </div>
              );
            })()}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: 'rgba(0,166,0,0.05)', borderRadius: 8, border: '1px solid rgba(0,166,0,0.1)' }}>
                <span style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{t('presence')}</span>
                <span style={{ fontWeight: 600, color: 'var(--c-green)' }}>{formatNumber(student.stats.present_count, lang)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: 'rgba(239,68,68,0.05)', borderRadius: 8, border: '1px solid rgba(239,68,68,0.1)' }}>
                <span style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{t('absence')}</span>
                <span style={{ fontWeight: 600, color: 'var(--c-red)' }}>{formatNumber(student.stats.absent_count, lang)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: 'rgba(255,255,255,0.03)', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)' }}>
                <span style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{t('total_sessions')}</span>
                <span style={{ fontWeight: 600 }}>{formatNumber(student.stats.total_sessions, lang)}</span>
              </div>
            </div>
          </div>

          <div className="card spring-enter stagger-7" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--c-text-3)', textTransform: 'uppercase', marginBottom: 16, letterSpacing: '.1em' }}>{t('enrolled_courses')}</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {student.courses.map((c, i) => (
                <div key={i} style={{
                  padding: '10px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: 8,
                  fontSize: 13, border: '1px solid rgba(255,255,255,0.06)', color: 'var(--c-text-1)',
                  display: 'flex', alignItems: 'center', gap: 10
                }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: 'var(--c-cyan)' }} />
                  {c}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
