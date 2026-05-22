import React, { useEffect, useState } from 'react'
import { getCoursesWithAssignments, createCourse, updateCourse, deleteCourse, enrollStudent, bulkEnrollStudents, unassignDoctor, removeStudentFromCourse, assignDoctor } from '../../api/courses'
import { getTeachers } from '../../api/auth'
import { client } from '../../api/client'
import { getStudents } from '../../api/students'
import { useLang } from '../../context/LangContext'
import { formatNumber } from '../../utils/format'
import { sounds } from '../../utils/sounds'
import Select from '../../components/ui/Select'
import { useAuth } from '../../context/AuthContext'
import type { Course, Student, User } from '../../types'

type CourseWithAssignment = Course & { assigned_doctors?: { user_id: string; full_name: string; role: string }[] }

type CourseForm = { name: string; code: string; semester: string; year: number }

export default function CoursesPage() {
  const { t, te, lang } = useLang()
  const { isTeacher } = useAuth()
  const [courses, setCourses] = useState<CourseWithAssignment[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<CourseForm>({ name: '', code: '', semester: '', year: new Date().getFullYear() })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<CourseForm>({ name: '', code: '', semester: '', year: new Date().getFullYear() })
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [unassigning, setUnassigning] = useState<string | null>(null)
  const [enrollCourseId, setEnrollCourseId] = useState<string | null>(null)
  const [enrollStudentId, setEnrollStudentId] = useState('')
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([])
  const [enrollSaving, setEnrollSaving] = useState(false)
  const [enrollError, setEnrollError] = useState('')
  const [enrollSuccess, setEnrollSuccess] = useState('')

  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null)
  const [courseStudents, setCourseStudents] = useState<Student[]>([])
  const [loadingStudents, setLoadingStudents] = useState(false)

  // Assign Doctor State
  const [teachers, setTeachers] = useState<User[]>([])
  const [assignCourseId, setAssignCourseId] = useState<string | null>(null)
  const [assignUserId, setAssignUserId] = useState('')
  const [assignSaving, setAssignSaving] = useState(false)
  const [assignError, setAssignError] = useState('')
  const [assignSuccess, setAssignSuccess] = useState('')

  const refresh = () => getCoursesWithAssignments().then(r => setCourses(r.data))
  useEffect(() => {
    setLoading(true)
    Promise.all([getCoursesWithAssignments(), getStudents(), getTeachers()])
      .then(([c, s, t]) => { setCourses(c.data); setStudents(s.data); setTeachers(t.data) })
      .catch((err) => { 
        console.error("Failed to load data", err); 
        setDeleteError(te((err as any)?.response?.data?.detail || 'error_occurred')) 
      })
      .finally(() => setLoading(false))
  }, [])

  const filtered = search.trim() ? courses.filter(c => c.name.toLowerCase().includes(search.toLowerCase()) || c.code.toLowerCase().includes(search.toLowerCase())) : courses

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSaving(true)
    try { await createCourse(form as any); setForm({ name: '', code: '', semester: '', year: new Date().getFullYear() }); setShowForm(false); sounds.success(); refresh() }
    catch (err: unknown) { setError(te((err as any)?.response?.data?.detail || '')); sounds.error() }
    finally { setSaving(false) }
  }

  const openEdit = (c: CourseWithAssignment) => { setEditId(c.id); setEditForm({ name: c.name, code: c.code, semester: c.semester, year: c.year }); setEditError(''); setEnrollCourseId(null); setAssignCourseId(null); setExpandedCourseId(null); }

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault(); if (!editId) return; setEditError(''); setEditSaving(true)
    try { await updateCourse(editId, editForm as any); setEditId(null); sounds.success(); refresh() }
    catch (err: unknown) { setEditError(te((err as any)?.response?.data?.detail || '')); sounds.error() }
    finally { setEditSaving(false) }
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete "${name}"?`)) return; sounds.click(); setDeleteError('')
    try { await deleteCourse(id); sounds.success(); refresh() }
    catch (err: unknown) { setDeleteError(te((err as any)?.response?.data?.detail || '')); sounds.error() }
  }

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault(); if (!enrollCourseId || !enrollStudentId) return
    setEnrollError(''); setEnrollSuccess(''); setEnrollSaving(true)
    try {
      const res = await enrollStudent(enrollStudentId, enrollCourseId)
      setEnrollSuccess((res.data as any)?.message || (lang === 'ar' ? 'تم التسجيل بنجاح' : 'Enrolled successfully')); setEnrollStudentId(''); sounds.success()
      refresh()
    } catch (err: any) { 
      const detail = err?.response?.data?.detail
      if (typeof detail === 'string') setEnrollError(detail)
      else if (Array.isArray(detail)) setEnrollError(detail[0]?.msg || te('error_occurred'))
      else setEnrollError(te('error_occurred'))
      sounds.error() 
    }
    finally { setEnrollSaving(false) }
  }

  const handleBulkEnroll = async () => {
    if (!enrollCourseId || bulkSelectedIds.length === 0) return
    setEnrollError(''); setEnrollSuccess(''); setEnrollSaving(true)
    try {
      const res = await bulkEnrollStudents(enrollCourseId, bulkSelectedIds)
      const stats = res.data
      setEnrollSuccess(
        lang === 'ar'
          ? `تم إسناد ${stats.enrolled} طالب للمادة`
          : `${stats.enrolled} students assigned to course`
      )
      setBulkSelectedIds([])
      sounds.success()
      refresh()
    } catch (err: any) {
      setEnrollError(te(err?.response?.data?.detail || 'error_occurred'))
      sounds.error()
    } finally { setEnrollSaving(false) }
  }

  const handleUnassign = async (courseId: string, userId: string) => {
    if (!confirm(t('unassign_confirm'))) return;
    sounds.click(); setUnassigning(courseId); setDeleteError('')
    try {
      await unassignDoctor(courseId, userId)
      sounds.success()
      refresh()
    } catch (err: unknown) {
      setDeleteError(te((err as any)?.response?.data?.detail || 'error_occurred'))
      sounds.error()
    } finally {
      setUnassigning(null)
    }
  }

  const toggleStudents = async (courseId: string) => {
    sounds.click()
    if (expandedCourseId === courseId) {
      setExpandedCourseId(null)
      return
    }
    setExpandedCourseId(courseId)
    setEnrollCourseId(null)
    setAssignCourseId(null)
    setEditId(null)
    setLoadingStudents(true)
    try {
      const res = await client.get(`/courses/${courseId}/students`)
      setCourseStudents(res.data)
    } catch {
      setDeleteError(te('error_loading_students'))
    } finally {
      setLoadingStudents(false)
    }
  }

  const handleRemoveStudent = async (courseId: string, studentId: string) => {
    sounds.click(); setDeleteError('')
    try {
      await removeStudentFromCourse(courseId, studentId)
      sounds.success()
      setCourseStudents(prev => prev.filter(s => s.id !== studentId))
      setEnrollSuccess(lang === 'ar' ? 'تم إزالة الطالب بنجاح' : 'Student removed successfully'); setTimeout(() => setEnrollSuccess(''), 2000)
    } catch (err: any) {
      setDeleteError(te(err?.response?.data?.detail || 'error_occurred'))
      sounds.error()
    }
  }

  const handleAssignDoctor = async (e: React.FormEvent) => {
    e.preventDefault(); if (!assignCourseId || !assignUserId) return
    setAssignError(''); setAssignSuccess(''); setAssignSaving(true)
    try {
      const res = await assignDoctor(assignCourseId, assignUserId)
      setAssignSuccess((res.data as any)?.message || (lang === 'ar' ? 'تم التعيين بنجاح' : 'Assigned successfully')); setAssignUserId(''); sounds.success()
      refresh()
    } catch (err: unknown) { setAssignError(te((err as any)?.response?.data?.detail || 'error_occurred')); sounds.error() }
    finally { setAssignSaving(false) }
  }

  return (
    <div className="page active">
      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <h1 className="page-title">المواد</h1>
          <p className="page-sub">{formatNumber(courses.length, lang)} مادة مسجلة</p>
          
          <div className="search-bar-wrap" style={{ marginTop: 12 }}>
            <input 
              className="form-input" 
              style={{ maxWidth: 300, height: 40 }} 
              placeholder={`بحث في المواد...`} 
              value={search} 
              onChange={e => setSearch(e.target.value)} 
            />
            {search && <button className="btn btn-ghost" onClick={() => { sounds.click(); setSearch('') }}>{t('clear')}</button>}
          </div>
        </div>

        {isTeacher && (
          <button className="btn btn-primary" onClick={() => { sounds.click(); setShowForm(v => !v); setError('') }}>
            {showForm ? 'إلغاء' : 'إضافة مادة +'}
          </button>
        )}
      </div>

      {showForm && (
        <div className="card " style={{ padding: 24, marginBottom: 20 }}>
          <p style={{ fontWeight: 600, fontSize: 14, color: 'var(--color-text)', marginBottom: 16 }}>إضافة مادة جديدة</p>
          <form onSubmit={handleCreate}>
            <div className="grid-2" style={{ marginBottom: 14 }}>
              <div className="form-group"><label className="form-label">اسم المادة</label><input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} pattern=".*\S.*" title="Required" required /></div>
              <div className="form-group"><label className="form-label">كود المادة</label><input className="form-input" style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", color: 'var(--color-info)' }} value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} pattern="[A-Za-z0-9\-]+" title="Alphanumeric" required /></div>
              <div className="form-group"><label className="form-label">الفصل الدراسي</label><input className="form-input" value={form.semester} onChange={e => setForm({ ...form, semester: e.target.value })} pattern=".*\S.*" title="Required" required /></div>
              <div className="form-group"><label className="form-label">السنة</label><input className="form-input" type="number" style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", color: 'var(--color-info)' }} value={form.year} onChange={e => setForm({ ...form, year: parseInt(e.target.value) })} min={2000} max={2100} required /></div>
            </div>
            {error && <p style={{ color: 'var(--color-error)', fontSize: 12, marginBottom: 10 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'جاري الحفظ...' : 'إضافة'}</button>
              <button type="button" className="btn btn-secondary" onClick={() => { sounds.click(); setShowForm(false) }}>إلغاء</button>
            </div>
          </form>
        </div>
      )}

      {enrollCourseId && (
        <div className="card " style={{ padding: 20, marginBottom: 14, borderColor: 'rgba(41,173,213,.3)' }}>
          <p style={{ fontWeight: 600, fontSize: 13, marginBottom: 12, color: 'var(--color-text)' }}>تسجيل طالب — {courses.find(c => c.id === enrollCourseId)?.name}</p>
          <form onSubmit={handleEnroll} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label className="form-label">الطلاب المسجلون</label>
              <Select
                className="form-input"
                value={enrollStudentId}
                onChange={(val: string) => setEnrollStudentId(val)}
                options={[
                  { value: '', label: '—' },
                  ...students.map(s => ({ value: s.id, label: `${s.full_name} (${s.student_code})` }))
                ]}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={enrollSaving} style={{ flexShrink: 0 }}>{enrollSaving ? 'جاري الحفظ...' : 'تسجيل'}</button>
            <button type="button" className="btn btn-secondary" onClick={() => { sounds.click(); setEnrollCourseId(null); setEnrollSuccess(''); setEnrollError('') }} style={{ flexShrink: 0 }}>إلغاء</button>
          </form>
          <div style={{ marginTop: 12, borderTop: '1px solid var(--color-border)', paddingTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <p style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>إسناد مجموعة طلاب</p>
              <label style={{ fontSize: 12, color: 'var(--color-cyan)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                <input 
                  type="checkbox" 
                  checked={students.length > 0 && bulkSelectedIds.length === students.length}
                  onChange={(e) => {
                    if (e.target.checked) setBulkSelectedIds(students.map(s => s.id));
                    else setBulkSelectedIds([]);
                  }}
                />
                تحديد الكل
              </label>
            </div>
            <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid var(--color-border)', borderRadius: 8, padding: 8 }}>
              {students.map((s) => (
                <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 2px' }}>
                  <input
                    type="checkbox"
                    checked={bulkSelectedIds.includes(s.id)}
                    onChange={(e) => {
                      setBulkSelectedIds((prev) => e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id))
                    }}
                  />
                  <span style={{ fontSize: 13 }}>{s.full_name}</span>
                </label>
              ))}
            </div>
            <button type="button" className="btn btn-primary" onClick={handleBulkEnroll} disabled={enrollSaving || bulkSelectedIds.length === 0} style={{ marginTop: 10 }}>
              إسناد للمادة
            </button>
          </div>
          {enrollError && <p style={{ color: 'var(--color-error)', fontSize: 12, marginTop: 8 }}>{enrollError}</p>}
          {enrollSuccess && <p style={{ color: 'var(--color-success)', fontSize: 12, marginTop: 8 }}>✓ {enrollSuccess}</p>}
        </div>
      )}

      {assignCourseId && (
        <div className="card " style={{ padding: 20, marginBottom: 14, borderColor: 'rgba(220,162,71,.3)' }}>
          <p style={{ fontWeight: 600, fontSize: 13, marginBottom: 12, color: 'var(--color-text)' }}>تعيين مدرس — {courses.find(c => c.id === assignCourseId)?.name}</p>
          <form onSubmit={handleAssignDoctor} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label className="form-label">المدرس المسؤول</label>
              <Select
                className="form-input"
                value={assignUserId}
                onChange={(val: string) => setAssignUserId(val)}
                options={[
                  { value: '', label: `— اختر مدرساً —` },
                  ...teachers.map(i => ({ value: i.id, label: `${i.full_name} (${i.email})` }))
                ]}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={assignSaving} style={{ flexShrink: 0 }}>{assignSaving ? 'جاري الحفظ...' : 'تعيين'}</button>
            <button type="button" className="btn btn-secondary" onClick={() => { sounds.click(); setAssignCourseId(null); setAssignSuccess(''); setAssignError('') }} style={{ flexShrink: 0 }}>إلغاء</button>
          </form>
          {assignError && <p style={{ color: 'var(--color-error)', fontSize: 12, marginTop: 8 }}>{assignError}</p>}
          {assignSuccess && <p style={{ color: 'var(--color-success)', fontSize: 12, marginTop: 8 }}>✓ {assignSuccess}</p>}
        </div>
      )}


      {deleteError && (
        <div className="notice-err" style={{ marginBottom: 14 }}>
          <span style={{ flex: 1 }}>{deleteError}</span>
          <button onClick={() => setDeleteError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontSize: 16, padding: 0 }}>×</button>
        </div>
      )}

      <div className="tbl-wrap ">
        {loading ? <div className="tbl-empty">{t('loading')}</div>
          : filtered.length === 0 ? <div className="tbl-empty">{t('no_courses')}</div>
            : (
              <table >
                <thead><tr>
                  <th >اسم المادة</th>
                  {isTeacher && <th >طاقم التدريس</th>}
                  <th >كود المادة</th>
                  <th >الفصل الدراسي</th>
                  <th >السنة</th>
                  <th >الإجراءات</th>
                </tr></thead>
                <tbody>
                  {filtered.map(c => (
                    <React.Fragment key={c.id}>
                      <tr >
                        <td  style={{ fontWeight: 500 }}>{c.name}</td>
                        {isTeacher && (
                          <td style={{ minWidth: 150 }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              {c.assigned_doctors?.some(d => d.role === 'teacher') && (
                                <div>
                                  <p style={{ fontSize: 9, color: 'var(--accent-500)', marginBottom: 2, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{lang === 'ar' ? 'المدرس المسؤول' : 'Head Teacher'}</p>
                                  {c.assigned_doctors.filter(d => d.role === 'teacher').map(doc => (
                                    <div key={doc.user_id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <span style={{ color: 'var(--accent-500)', fontWeight: 600, fontSize: 13 }}>{doc.full_name}</span>
                                      {isTeacher && (
                                        <button type="button" disabled={unassigning === c.id} onClick={() => handleUnassign(c.id, doc.user_id)}
                                          style={{ background: 'none', border: 'none', color: 'var(--color-error)', fontSize: 11, cursor: 'pointer', padding: '2px 6px', borderRadius: 4, backgroundColor: 'rgba(255,59,48,0.1)' }}>{t('unassign')}</button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {c.assigned_doctors?.some(d => d.role === 'ta') && (
                                <div>
                                  <p style={{ fontSize: 9, color: 'var(--color-text-muted)', marginBottom: 2, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{lang === 'ar' ? 'المساعدون' : 'Assistants'}</p>
                                  {c.assigned_doctors.filter(d => d.role === 'ta').map(doc => (
                                    <div key={doc.user_id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <span style={{ color: 'var(--color-text)', fontSize: 13 }}>{doc.full_name}</span>
                                      {isTeacher && (
                                        <button type="button" disabled={unassigning === c.id} onClick={() => handleUnassign(c.id, doc.user_id)}
                                          style={{ background: 'none', border: 'none', color: 'var(--color-error)', fontSize: 11, cursor: 'pointer', padding: '2px 6px', borderRadius: 4, backgroundColor: 'rgba(255,59,48,0.1)' }}>{t('unassign')}</button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {(!c.assigned_doctors || c.assigned_doctors.length === 0) && (
                                <span style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>{lang === 'ar' ? 'لا يوجد مدرس' : 'No staff assigned'}</span>
                              )}
                            </div>
                          </td>
                        )}
                        <td  style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 12, color: 'var(--color-info)' }}>{formatNumber(c.code, lang)}</td>
                        <td  style={{ color: 'var(--color-text-muted)' }}>{c.semester}</td>
                        <td  style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 12, color: 'var(--color-info)' }}>{formatNumber(c.year, lang)}</td>
                        <td >
                          <div className="action-buttons" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-warning)', fontSize: 13, padding: 0 }}
                              onClick={() => toggleStudents(c.id)}>{expandedCourseId === c.id ? 'إغلاق' : 'الطلاب'}</button>
                            <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-info)', fontSize: 13, padding: 0 }}
                              onClick={() => { sounds.click(); setEnrollCourseId(c.id); setAssignCourseId(null); setEditId(null); setExpandedCourseId(null); setEnrollError(''); setEnrollSuccess('') }}>تسجيل طالب</button>
                            
                            {isTeacher && (
                              <>
                                <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-warning)', fontSize: 13, padding: 0 }}
                                  onClick={() => { sounds.click(); setAssignCourseId(c.id); setEnrollCourseId(null); setEditId(null); setExpandedCourseId(null); setAssignError(''); setAssignSuccess('') }}>تعيين مدرس</button>
                                <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', fontSize: 13, padding: 0 }}
                                  onClick={() => { sounds.click(); editId === c.id ? setEditId(null) : openEdit(c) }}>{editId === c.id ? 'إلغاء' : 'تعديل'}</button>
                                <button style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', fontSize: 13, padding: 0, transition: 'color .2s' }}
                                  onClick={() => handleDelete(c.id, c.name)}
                                  onMouseEnter={e => (e.currentTarget.style.color = 'var(--color-error)')}
                                  onMouseLeave={e => (e.currentTarget.style.color = 'var(--color-text-muted)')}>حذف</button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                      {expandedCourseId === c.id && (
                        <tr style={{ backgroundColor: 'var(--color-surface-2)' }}>
                          <td colSpan={6} style={{ padding: '16px 24px' }}>
                            <h4 style={{ fontSize: 14, marginBottom: 12, color: 'var(--color-text)' }}>الطلاب المسجلون</h4>
                            {loadingStudents ? <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{t('loading')}</div> : courseStudents.length === 0 ? <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>لا يوجد طلاب مسجلون</div> : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto', paddingRight: 8 }}>
                                {courseStudents.map(student => (
                                  <div key={student.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--color-surface-2)', padding: '6px 12px', borderRadius: 4 }}>
                                    <div style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
                                      <span style={{ color: 'var(--color-text)', fontSize: 13 }}>
                                        {student.full_name} ({formatNumber(student.student_code, lang)})
                                      </span>
                                    </div>
                                    <button onClick={() => handleRemoveStudent(c.id, student.id)} style={{ background: 'none', border: 'none', color: 'var(--color-error)', fontSize: 12, cursor: 'pointer', padding: '4px 8px', borderRadius: 4, backgroundColor: 'rgba(239,68,68,0.1)' }}>إزالة</button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                      {editId === c.id && (
                        <tr style={{ backgroundColor: 'var(--color-surface-2)' }}>
                          <td colSpan={6} style={{ padding: '14px 16px' }}>
                            <form onSubmit={handleUpdate}>
                              <div className="grid-2" style={{ marginBottom: 10 }}>
                                <div className="form-group"><label className="form-label">اسم المادة</label><input className="form-input" value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} required /></div>
                                <div className="form-group"><label className="form-label">كود المادة</label><input className="form-input" value={editForm.code} style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", color: 'var(--color-info)' }} onChange={e => setEditForm({ ...editForm, code: e.target.value })} required /></div>
                                <div className="form-group"><label className="form-label">الفصل الدراسي</label><input className="form-input" value={editForm.semester} onChange={e => setEditForm({ ...editForm, semester: e.target.value })} required /></div>
                                <div className="form-group"><label className="form-label">السنة</label><input className="form-input" type="number" value={editForm.year} style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", color: 'var(--color-info)' }} onChange={e => setEditForm({ ...editForm, year: parseInt(e.target.value) })} required /></div>
                              </div>
                              {editError && <p style={{ color: 'var(--color-error)', fontSize: 12, marginBottom: 8 }}>{editError}</p>}
                              <div style={{ display: 'flex', gap: 8 }}>
                                <button type="submit" className="btn btn-primary" style={{ fontSize: 13 }} disabled={editSaving}>{editSaving ? 'جاري الحفظ...' : 'تعديل'}</button>
                                <button type="button" className="btn btn-secondary" style={{ fontSize: 13 }} onClick={() => { sounds.click(); setEditId(null) }}>إلغاء</button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            )}
      </div>
    </div>
  )
}
