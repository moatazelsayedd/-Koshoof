import { useEffect, useState } from 'react'
import { Users, Plus, X, Trash2, ChevronDown, ChevronUp } from 'lucide-react'
import { client } from '../../api/client'
import { getGroups, getGroupStudents, createGroup, enrollStudent, removeStudentFromGroup } from '../../api/groups'
import { useLang } from '../../context/LangContext'
import { useAuth } from '../../context/AuthContext'
import type { Group, GroupStudent, Course } from '../../types'
import Select from '../../components/ui/Select'

export default function GroupsPage() {
  const { t, te, lang } = useLang()
  const { isTeacher } = useAuth()
  const canManage = isTeacher

  const [groups, setGroups] = useState<Group[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null)
  const [groupStudents, setGroupStudents] = useState<GroupStudent[]>([])
  const [students, setStudents] = useState<any[]>([])
  const [loadingStudents, setLoadingStudents] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ name: '', subject_id: '', schedule: '', max_students: 0 })
  const [saving, setSaving] = useState(false)
  const [showEnrollForm, setShowEnrollForm] = useState(false)
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [enrolling, setEnrolling] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const [g, c, s] = await Promise.all([
        getGroups(),
        client.get('/courses'),
        client.get('/students?limit=1000'),
      ])
      setGroups(g.data)
      setCourses(c.data)
      setStudents(s.data)
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
      
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await createGroup({
        name: form.name.trim(),
        subject_id: form.subject_id,
        schedule: form.schedule.trim() || undefined,
        max_students: form.max_students,
      })
      setShowCreate(false)
      setForm({ name: '', subject_id: '', schedule: '', max_students: 0 })
      
      load()
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
      
    } finally {
      setSaving(false)
    }
  }

  const selectGroup = async (group: Group) => {
    
    setSelectedGroup(group)
    setShowEnrollForm(false)
    setSelectedStudentId('')
    setLoadingStudents(true)
    try {
      const res = await getGroupStudents(group.id)
      setGroupStudents(res.data)
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
    } finally {
      setLoadingStudents(false)
    }
  }

  const closeGroupDetail = () => {
    setSelectedGroup(null)
    setGroupStudents([])
  }

  const handleEnroll = async () => {
    if (!selectedGroup || !selectedStudentId) return
    setEnrolling(true)
    try {
      await enrollStudent(selectedGroup.id, selectedStudentId)
      
      setSelectedStudentId('')
      setShowEnrollForm(false)
      const res = await getGroupStudents(selectedGroup.id)
      setGroupStudents(res.data)
      load()
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
      
    } finally {
      setEnrolling(false)
    }
  }

  const handleRemove = async (studentId: string, studentName: string) => {
    if (!selectedGroup) return
    if (!window.confirm(`هل أنت متأكد من حذف "${studentName}" من المجموعة؟`)) return
    try {
      await removeStudentFromGroup(selectedGroup.id, studentId)
      
      setGroupStudents(prev => prev.filter(s => s.id !== studentId))
      load()
    } catch (err: any) {
      setError(te(err.response?.data?.detail))
      
    }
  }

  const enrolledStudentIds = new Set(groupStudents.map(s => s.id))
  const availableStudents = students.filter(s => !enrolledStudentIds.has(s.id))

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">المجموعات</h1>
          <p className="page-subtitle">{groups.length} مجموعة</p>
        </div>
        {canManage && (
          <button className="btn btn-primary" onClick={() => { setShowCreate(v => !v); setError('') }}>
            <Plus size={16} /> إضافة مجموعة
          </button>
        )}
      </div>

      {error && (
        <div className="card" style={{ padding: '10px 16px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderColor: 'rgba(255,59,48,.3)', background: 'rgba(255,59,48,.06)' }}>
          <span style={{ fontSize: 13, color: 'var(--c-red)' }}>{error}</span>
          <button onClick={() => setError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--c-text-3)', fontSize: 16, padding: 0 }}>×</button>
        </div>
      )}

      {showCreate && (
        <div className="card mb-md">
          <h2 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 16 }}>إضافة مجموعة جديدة</h2>
          <form onSubmit={handleCreateGroup} className="form-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
            <div className="form-group">
              <label className="form-label">اسم المجموعة</label>
              <input className="form-input" required value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="مثال: الفرقة الأولى" />
            </div>
            <div className="form-group">
              <label className="form-label">المادة</label>
              <Select
                className="form-input"
                value={form.subject_id}
                onChange={(val: string) => setForm(f => ({ ...f, subject_id: val }))}
                options={[
                  { value: '', label: 'اختر المادة...' },
                  ...courses.map(c => ({ value: c.id, label: `${c.name} (${c.code})` }))
                ]}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">الموعد</label>
              <input className="form-input" value={form.schedule}
                onChange={e => setForm(f => ({ ...f, schedule: e.target.value }))}
                placeholder="مثال: الأحد والثلاثاء 5م" />
            </div>
            <div className="form-group">
              <label className="form-label">الحد الأقصى للطلاب (0 = غير محدود)</label>
              <input className="form-input" type="number" min={0} value={form.max_students}
                onChange={e => setForm(f => ({ ...f, max_students: parseInt(e.target.value) || 0 }))} />
            </div>
            <div className="flex gap-sm" style={{ gridColumn: '1/-1' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'جاري الحفظ...' : 'إضافة'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowCreate(false)}>إلغاء</button>
            </div>
          </form>
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: selectedGroup ? '1fr 1fr' : '1fr', gap: 16, alignItems: 'start' }}>
        <div>
          {loading ? (
            <div className="loading-center"><div className="spinner" /></div>
          ) : groups.length === 0 ? (
            <div className="empty-state">
              <Users size={48} />
              <h3>لا توجد مجموعات</h3>
              <p>قم بإنشاء مجموعات الطلاب لإدارة الحضور</p>
            </div>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>اسم المجموعة</th>
                    <th>المادة</th>
                    <th>الموعد</th>
                    <th>عدد الطلاب</th>
                    <th>الحد الأقصى</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map(g => (
                    <tr key={g.id} onClick={() => selectGroup(g)}
                      style={{ cursor: 'pointer', background: selectedGroup?.id === g.id ? 'var(--accent-50)' : undefined }}>
                      <td style={{ fontWeight: 600 }}>{g.name}</td>
                      <td style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{g.subject_name || g.subject_id.slice(0, 8)}</td>
                      <td style={{ fontSize: 13 }}>{g.schedule || '—'}</td>
                      <td style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif" }}>{g.student_count}</td>
                      <td style={{ fontSize: 13 }}>{g.max_students > 0 ? g.max_students : 'غير محدود'}</td>
                      <td>
                        {selectedGroup?.id === g.id ? (
                          <ChevronUp size={16} style={{ color: 'var(--accent-500)' }} />
                        ) : (
                          <ChevronDown size={16} style={{ color: 'var(--c-text-3)' }} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {selectedGroup && (
          <div className="card">
            <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ fontSize: 'var(--font-lg)', fontWeight: 600 }}>{selectedGroup.name}</h2>
              <button className="btn btn-ghost" onClick={closeGroupDetail}>
                <X size={16} /> إغلاق
              </button>
            </div>

            <div style={{ marginBottom: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-blue">{selectedGroup.subject_name}</span>
              {selectedGroup.schedule && <span className="badge badge-gray">{selectedGroup.schedule}</span>}
              <span className="badge badge-green">{groupStudents.length} طالب</span>
            </div>

            <div style={{ marginBottom: 16, display: 'flex', gap: 8 }}>
              {canManage && (
                <button className="btn btn-secondary" style={{ fontSize: 13 }}
                  onClick={() => { setShowEnrollForm(v => !v); setSelectedStudentId('') }}>
                  <Plus size={14} /> إضافة طالب
                </button>
              )}
            </div>

            {showEnrollForm && (
              <div className="card" style={{ padding: 16, marginBottom: 16, background: 'var(--color-surface)' }}>
                <div className="form-group" style={{ marginBottom: 12 }}>
                  <label className="form-label">اختر طالباً</label>
                  <Select
                    className="form-input"
                    value={selectedStudentId}
                    onChange={(val: string) => setSelectedStudentId(val)}
                    options={[
                      { value: '', label: 'اختر طالباً...' },
                      ...availableStudents.map(s => ({ value: s.id, label: `${s.full_name} (${s.student_code})` }))
                    ]}
                  />
                </div>
                <div className="flex gap-sm">
                  <button className="btn btn-primary" disabled={!selectedStudentId || enrolling} onClick={handleEnroll}>
                    {enrolling ? 'جاري التسجيل...' : 'تسجيل في المجموعة'}
                  </button>
                  <button className="btn btn-ghost" onClick={() => setShowEnrollForm(false)}>إلغاء</button>
                </div>
              </div>
            )}

            <div className="tbl-wrap">
              {loadingStudents ? (
                <div className="loading-center"><div className="spinner" /></div>
              ) : groupStudents.length === 0 ? (
                <div className="tbl-empty">لا يوجد طلاب في هذه المجموعة</div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>الاسم</th>
                      <th>كود الطالب</th>
                      <th>تاريخ التسجيل</th>
                      {canManage && <th></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {groupStudents.map((s, i) => (
                      <tr key={s.id}>
                        <td style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 11, color: 'var(--c-text-3)' }}>{i + 1}</td>
                        <td style={{ fontWeight: 500 }}>{s.full_name}</td>
                        <td style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 12, color: 'var(--c-cyan)' }}>{s.student_code}</td>
                        <td style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 11 }}>
                          {s.enrolled_at ? new Date(s.enrolled_at).toLocaleDateString('ar-EG') : '—'}
                        </td>
                        {canManage && (
                          <td>
                            <button className="btn-icon" onClick={() => handleRemove(s.id, s.full_name)}
                              style={{ color: 'var(--c-red)', opacity: 0.6 }}
                              onMouseEnter={e => (e.currentTarget.style.opacity = '1')}
                              onMouseLeave={e => (e.currentTarget.style.opacity = '0.6')}>
                              <Trash2 size={14} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
