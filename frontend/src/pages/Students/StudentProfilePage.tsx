import { useEffect, useState } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { getStudentProfile, updateStudent, uploadStudentPhoto, deleteStudentPhoto } from '../../api/students'
import { useLang } from '../../context/LangContext'
import { useAuth } from '../../context/AuthContext'
import { formatNumber, formatPercent } from '../../utils/format'
import { sounds } from '../../utils/sounds'
import { resolveImageUrl } from '../../utils/imageUrl'
import type { StudentProfile } from '../../types'
import Select from '../../components/ui/Select'

export default function StudentProfilePage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const { t, lang, isRTL } = useLang()
  const { user } = useAuth()

  const [student, setStudent] = useState<StudentProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [success, setSuccess] = useState('')
  const [form, setForm] = useState({ full_name: '', student_code: '', email: '', student_phone: '', parent_phone: '', year: '', bio: '', photo_url: '', notification_email: '' })

  const [tgCodes, setTgCodes] = useState<{ student_code: string, parent_code: string } | null>(null)

  useEffect(() => {
    if (!id) return
    setLoading(true)
    getStudentProfile(id)
      .then((res) => {
        setStudent(res.data)
        setForm({
          full_name: res.data.full_name,
          student_code: res.data.student_code,
          email: res.data.email || '',
          student_phone: res.data.student_phone || '',
          parent_phone: res.data.parent_phone || '',
          year: res.data.year || 'first',
          bio: res.data.bio || '',
          photo_url: res.data.photo_url || '',
          notification_email: res.data.notification_email || '',
        })
      })
      .catch(() => { setError(t('failed_load_profile') || 'Failed to load profile'); sounds.error() })
      .finally(() => setLoading(false))
  }, [id, t])

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (params.get('edit') === 'true') setIsEditing(true)
  }, [location])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id) return
    setSaving(true); setError('')
    try {
      await updateStudent(id, {
        full_name: form.full_name,
        student_code: form.student_code,
        email: form.email || null,
        student_phone: form.student_phone || null,
        parent_phone: form.parent_phone || null,
        year: form.year,
        bio: form.bio || null,
        photo_url: form.photo_url || null,
        notification_email: form.notification_email || null,
      } as any)
      const res = await getStudentProfile(id)
      setStudent(res.data)
      setShowEditModal(false)
      setSuccess('تم تحديث بيانات الطالب بنجاح'); sounds.success()
      setTimeout(() => setSuccess(''), 3000)
    } catch (err: unknown) {
      setError('حدث خطأ أثناء التحديث')
      sounds.error()
    } finally { setSaving(false) }
  }

  const handleRemovePhoto = async () => {
    if (!id) return
    sounds.click(); setSuccess(''); setError('')
    try {
      await deleteStudentPhoto(id)
      const res = await getStudentProfile(id)
      setStudent(res.data)
      setForm(prev => ({ ...prev, photo_url: res.data.photo_url || '' }))
      setSuccess('photo_done'); sounds.success()
      setTimeout(() => setSuccess(''), 2000)
    } catch (err: any) { setError(err?.response?.data?.detail || 'Removal failed'); sounds.error() }
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !id) return
    setUploading(true); setError(''); setSuccess('')
    try {
      const res = await uploadStudentPhoto(id, file)
      setForm(prev => ({ ...prev, photo_url: res.data.photo_url }))
      if (student) setStudent({ ...student, photo_url: res.data.photo_url })
      setSuccess('photo_done'); sounds.success()
      setTimeout(() => setSuccess(''), 2000)
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Photo upload failed'); sounds.error()
    } finally { setUploading(false); e.target.value = '' }
  }



  if (loading) return <div className="page active"><div className="tbl-empty">{t('loading')}</div></div>
  if (error && !student) return <div className="page active"><div className="notice-err">{error}</div></div>
  if (!student) return <div className="page active"><div className="tbl-empty">{t('no_data') || 'No data'}</div></div>

  const canEdit = user?.role === 'admin' || user?.role === 'teacher' || user?.role === 'student'

  return (
    <div className="page active student-profile-redesign">
      <div className="profile-actions">
        {canEdit && (
          <button className="btn btn-primary" style={{ background: 'var(--color-success)', borderColor: 'var(--color-success)' }} onClick={() => { sounds.click(); setShowEditModal(true) }}>تعديل البيانات</button>
        )}
        <button className="btn btn-secondary" onClick={() => { sounds.click(); navigate(-1) }}>رجوع</button>
      </div>

      {showEditModal && (
        <div className="modal-backdrop" onClick={() => setShowEditModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 600, width: '100%', padding: 32 }}>
            <h3 style={{ marginBottom: 20, fontSize: 20 }}>تعديل بيانات الطالب</h3>
            {error && <div className="notice-err" style={{ marginBottom: 16 }}>{error}</div>}
            <form onSubmit={handleSave}>
              <div className="grid-2" style={{ marginBottom: 24 }}>
                <div className="form-group">
                  <label className="form-label">الاسم بالكامل</label>
                  <input className="form-input" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label className="form-label">البريد الإلكتروني</label>
                  <input type="email" className="form-input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">هاتف الطالب</label>
                  <input type="tel" className="form-input" value={form.student_phone} onChange={e => setForm({ ...form, student_phone: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">هاتف ولي الأمر</label>
                  <input type="tel" className="form-input" value={form.parent_phone} onChange={e => setForm({ ...form, parent_phone: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">السنة الدراسية</label>
                  <Select
                    className="form-input"
                    value={form.year}
                    onChange={(val: string) => setForm({ ...form, year: val })}
                    options={[
                      { value: 'first', label: 'الفرقة الأولى' },
                      { value: 'second', label: 'الفرقة الثانية' },
                      { value: 'third', label: 'الفرقة الثالثة' },
                      { value: 'fourth', label: 'الفرقة الرابعة' }
                    ]}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">بريد الإشعارات</label>
                  <input type="email" className="form-input" value={form.notification_email} onChange={e => setForm({ ...form, notification_email: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowEditModal(false)}>إلغاء</button>
                <button type="submit" className="btn btn-primary" disabled={saving} style={{ background: 'var(--color-success)', borderColor: 'var(--color-success)' }}>
                  {saving ? 'جاري الحفظ...' : 'حفظ التغييرات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {success && <div className="notice-success" style={{ marginBottom: 16 }}>{success}</div>}

      {/* Profile Hero Section */}
          <div className="profile-hero" style={{ marginBottom: '2rem' }}>
            <div className="profile-photo">
              {student.photo_url ? (
                <img src={resolveImageUrl(student.photo_url)} alt={student.full_name} />
              ) : (
                <div className="profile-photo-placeholder">
                  {student.full_name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <div className="profile-info">
              <div className="title-row">
                <h1 className="page-title" style={{ marginBottom: 0 }}>{student.full_name}</h1>
                <span className={`badge ${student.is_account_activated ? 'badge-green' : 'badge-red'}`}>
                  {student.is_account_activated ? (isRTL ? 'تسجيل الدخول مفعل' : 'Login Enabled') : (isRTL ? 'تسجيل الدخول غير مفعل' : 'Login Disabled')}
                </span>
              </div>
              <p className="page-sub" style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ color: 'var(--color-info)', fontWeight: 600 }}>{student.student_code || '—'}</span>
                <span style={{ opacity: 0.4 }}>•</span>
                <span>{t(`year_${student.year?.toLowerCase()}` as any) || student.year}</span>
              </p>

              <div className="stats-grid" style={{ marginTop: '0.5rem' }}>
                <div className="metric-card-simple">
                  <span className="val" style={{ color: student.stats.attendance_percent >= 75 ? 'var(--color-success)' : 'var(--color-warning)' }}>
                    {formatPercent(student.stats.attendance_percent, lang)}
                  </span>
                  <span className="lbl">نسبة الحضور</span>
                </div>
                <div className="metric-card-simple">
                  <span className="val" style={{ color: 'var(--color-success)' }}>{formatNumber(student.stats.present_count, lang)}</span>
                  <span className="lbl">حاضر</span>
                </div>
                <div className="metric-card-simple">
                  <span className="val" style={{ color: 'var(--color-error)' }}>{formatNumber(student.stats.absent_count, lang)}</span>
                  <span className="lbl">غائب</span>
                </div>
                <div className="metric-card-simple">
                  <span className="val" style={{ color: 'var(--color-info)' }}>{formatNumber(student.courses.length, lang)}</span>
                  <span className="lbl">المواد</span>
                </div>
              </div>
            </div>
          </div>

          <div className="profile-card" style={{ marginBottom: '2rem' }}>
            <h3 className="card-title">تفاصيل الطالب</h3>
            <div className="detail-grid">
              <div className="detail-item">
                <span className="detail-label">البريد الإلكتروني</span>
                <span className="detail-value">{student.email || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">{isRTL ? 'كود الطالب' : 'Student Code'}</span>
                <span className="detail-value" style={{ color: 'var(--color-info)', fontWeight: 600 }}>{student.student_code || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">{isRTL ? 'هاتف الطالب' : 'Student Phone'}</span>
                <span className="detail-value">{student.student_phone || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">{isRTL ? 'هاتف ولي الأمر' : 'Parent Phone'}</span>
                <span className="detail-value">{student.parent_phone || '—'}</span>
              </div>
              <div className="detail-item">
                <span className="detail-label">{isRTL ? 'تيليجرام الطالب' : 'Student Telegram'}</span>
                <span className="detail-value">
                  {student.telegram_student_id ? (
                    <span style={{ color: 'var(--color-success)' }}>{isRTL ? 'موثق ✓' : 'Verified ✓'}</span>
                  ) : student.student_telegram_chat_id ? (
                    <span style={{ color: 'var(--color-info)' }}>{isRTL ? 'مرتبط (قديم)' : 'Linked (Legacy)'}</span>
                  ) : (isRTL ? 'غير مرتبط' : 'Not Linked')}
                </span>
              </div>
              <div className="detail-item">
                <span className="detail-label">{isRTL ? 'تيليجرام ولي الأمر' : 'Parent Telegram'}</span>
                <span className="detail-value">
                  {student.telegram_parent_id ? (
                    <span style={{ color: 'var(--color-success)' }}>{isRTL ? 'موثق ✓' : 'Verified ✓'}</span>
                  ) : student.parent_telegram_chat_id ? (
                    <span style={{ color: 'var(--color-info)' }}>{isRTL ? 'مرتبط (قديم)' : 'Linked (Legacy)'}</span>
                  ) : (isRTL ? 'غير مرتبط' : 'Not Linked')}
                </span>
              </div>
            </div>
            {student.bio && (
              <div style={{ marginTop: 20, paddingTop: 20, borderTop: '1px solid var(--color-border)' }}>
                <span className="detail-label" style={{ display: 'block' }}>النبذة الشخصية</span>
                <p className="detail-value" style={{ lineHeight: 1.6 }}>{student.bio}</p>
              </div>
            )}
          </div>

          <div className="profile-grid" style={{ marginBottom: '2rem' }}>
            {/* New Grades Card */}
            <div className="profile-card">
              <div className="card-title">
                <span>درجات الطالب</span>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => { sounds.click(); navigate(`/grades?studentId=${id}`) }}
                  style={{ color: 'var(--accent-400)', fontSize: 13, padding: '4px 8px' }}
                >
                  عرض الكل
                </button>
              </div>
              {student.quiz_history.length === 0 ? (
                <p className="text-muted">لا توجد درجات مسجلة.</p>
              ) : (
                <div className="table-wrapper" style={{ border: 'none' }}>
                  <table style={{ fontSize: 13 }}>
                    <thead>
                      <tr>
                        <th>الاختبار</th>
                        <th>الحالة</th>
                        <th>الدرجة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {student.quiz_history.map((q, i) => (
                        <tr key={i}>
                          <td style={{ fontWeight: 600 }}>{q.quiz_name}</td>
                          <td>
                            <span className={`badge badge-${q.status === 'graded' ? 'green' : q.status === 'excused' ? 'yellow' : q.status === 'absent' ? 'red' : 'gray'}`}>
                              {isRTL
                                ? (q.status === 'graded' ? 'تم التقييم' : q.status === 'excused' ? 'بعذر' : q.status === 'absent' ? 'غائب' : 'لم يقيم')
                                : q.status}
                            </span>
                          </td>
                          <td style={{ fontWeight: 700, color: 'var(--accent-600)' }}>
                            {q.grade !== null ? `${formatNumber(Number(q.grade), lang)} / ${formatNumber(Number(q.max_grade || 0), lang)}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {/* Courses Card */}
              <div className="profile-card" style={{ padding: '1.5rem' }}>
                <h3 className="card-title" style={{ fontSize: 18, marginBottom: '1rem' }}>المواد المسجلة</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {student.courses.map((c, i) => (
                    <div key={i} className="course-tag-redesign" style={{ padding: '8px 12px', fontSize: 13 }}>
                      <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent-500)' }} />
                      {c}
                    </div>
                  ))}
                  {student.courses.length === 0 && <p className="text-muted">لا يوجد مواد مسجلة.</p>}
                </div>
              </div>

              {/* Telegram Management Card */}
              {(user?.role === 'teacher' || user?.role === 'ta') && (
                <div className="profile-card" style={{ padding: '1.5rem' }}>
                  <h3 className="card-title" style={{ fontSize: 18, marginBottom: '1rem' }}>إدارة التيليجرام</h3>
                  {!tgCodes && !student.student_telegram_chat_id && (
                    <button className="btn btn-primary btn-sm" onClick={async () => {
                      const { client } = await import('../../api/client');
                      const res = await client.post(`/telegram/students/${student.id}/generate-link`);
                      setTgCodes(res.data);
                    }}>توليد روابط الربط</button>
                  )}
                  {tgCodes && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="tg-code-box" style={{ padding: '8px 12px', fontSize: 13 }}>
                        <span>كود الطالب:</span>
                        <code>{tgCodes.student_code}</code>
                      </div>
                      <div className="tg-code-box" style={{ padding: '8px 12px', fontSize: 13 }}>
                        <span>كود ولي الأمر:</span>
                        <code>{tgCodes.parent_code}</code>
                      </div>
                    </div>
                  )}
                  {(student.student_telegram_chat_id || student.telegram_student_id) && (
                    <p className="text-success" style={{ fontSize: 13, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span style={{ fontSize: 16 }}></span> تيليجرام مرتبط بنجاح
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Activity History Card */}
          <div className="profile-card">
            <div className="card-title">
              <span>سجل الحضور الأخير</span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => { sounds.click(); navigate(`/attendance?studentId=${id}`) }}
                style={{ color: 'var(--accent-400)', fontSize: 13, padding: '4px 8px' }}
              >
                عرض الكل
              </button>
            </div>
            {student.attendance_history.length === 0 ? (
              <p className="text-muted">لا يوجد سجل نشاط متاح.</p>
            ) : (
              <div className="table-wrapper" style={{ border: 'none' }}>
                <table>
                  <thead>
                    <tr>
                      <th>المادة</th>
                      <th>الجلسة</th>
                      <th>الحالة</th>
                      <th>الوقت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {student.attendance_history.slice(0, 10).map((h, i) => (
                      <tr key={i}>
                        <td style={{ fontWeight: 600 }}>{h.course_name}</td>
                        <td>{h.session_name}</td>
                        <td>
                          <span className={`badge badge-${h.status}`}>
                            {h.status === 'present' ? (
                              (h as any).verification_reason && ((h as any).verification_reason.includes('تظلم') || (h as any).verification_reason.toLowerCase().includes('appeal'))
                                ? (isRTL ? 'حاضر (بالتظلم)' : 'Present (Appeal)')
                                : t('present')
                            ) : t(h.status as any)}
                          </span>
                        </td>
                        <td style={{ fontSize: 12, opacity: 0.7 }}>
                          {new Date(h.recorded_at).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
    </div>
  )
}
