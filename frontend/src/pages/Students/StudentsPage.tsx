import { useEffect, useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  getStudents, createStudent, importStudents, exportStudents,
  deleteStudent, deleteAllStudents, bulkDeleteStudents, updateStudent,
} from '../../api/students'
import { useLang } from '../../context/LangContext'
import { useAuth } from '../../context/AuthContext'
import { getFeatureLimit } from '../../utils/features'
import { formatNumber } from '../../utils/format'
import { sounds } from '../../utils/sounds'
import type { Student, ImportResult } from '../../types'
import Select from '../../components/ui/Select'

const YEARS = ['first', 'second', 'third', 'fourth'] as const

export default function StudentsPage() {
  const { t, te, lang } = useLang()
  const { user, features } = useAuth()
  const isAdmin = user?.role === 'teacher' || user?.role === 'admin'
  const maxStudentsLimit = getFeatureLimit(features, 'max_students')

  const [students,     setStudents]     = useState<Student[]>([])
  const [search,       setSearch]       = useState('')
  const [loading,      setLoading]      = useState(true)
  const [showForm,     setShowForm]     = useState(false)
  const [form,         setForm]         = useState({ full_name: '', student_code: '', email: '', student_phone: '', parent_phone: '', year: '' })
  const [saving,       setSaving]       = useState(false)
  const [error,        setError]        = useState('')
  const [importing,    setImporting]    = useState(false)
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const [showImportDetails, setShowImportDetails] = useState(false)
  const [exporting,    setExporting]    = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // ── Multi-select state ────────────────────────────────────────────────────
  const [selectedIds,   setSelectedIds]   = useState<Set<string>>(new Set())
  const [bulkDeleting,  setBulkDeleting]  = useState(false)
  const [allDeleting,   setAllDeleting]   = useState(false)
  const [actionMsg,     setActionMsg]     = useState('')
  const [editStudent,   setEditStudent]   = useState<Student | null>(null)
  const [editForm,      setEditForm]      = useState({
    full_name: '', email: '', student_phone: '', parent_phone: '',
    year: '', notification_email: '',
  })
  const [editSaving,    setEditSaving]    = useState(false)
  const [editFeedback,  setEditFeedback]  = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const fetchStudents = (q?: string) => {
    setLoading(true)
    getStudents(q)
      .then(r => setStudents(r.data))
      .catch(() => { setError(te('error_loading_data')); sounds.error() })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    const timer = setTimeout(() => { fetchStudents(search) }, 400)
    return () => clearTimeout(timer)
  }, [search])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSaving(true)
    const name = form.full_name.trim()
    const code = form.student_code.trim()
    if (!name || /^\d+$/.test(name)) { setError(t('full_name') + ': must not be empty or all numbers'); setSaving(false); sounds.error(); return }
    if (!code) { setError(t('parent_telegram') + ': required'); setSaving(false); sounds.error(); return }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setError(t('student_email') + ': invalid format'); setSaving(false); sounds.error(); return }
    if (!form.year) { setError(t('student_year') + ': required'); setSaving(false); sounds.error(); return }
    try {
      await createStudent({
        full_name: name,
        student_code: code,
        email: form.email || undefined,
        student_phone: form.student_phone || undefined,
        parent_phone: form.parent_phone || undefined,
        year: form.year,
      })
      setForm({ full_name: '', student_code: '', email: '', student_phone: '', parent_phone: '', year: '' })
      setShowForm(false)
      sounds.success()
      fetchStudents()
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: any } } })?.response?.data?.detail
      setError(te(detail)); sounds.error()
    } finally { setSaving(false) }
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImporting(true); setImportResult(null)
    try {
      const res = await importStudents(file)
      setImportResult(res.data)
      sounds.success()
      fetchStudents()
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: any } } })?.response?.data?.detail
      alert(te(detail) || 'فشل الاستيراد')
      sounds.error()
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const openEditModal = (s: Student) => {
    sounds.click()
    setEditStudent(s)
    setEditForm({
      full_name: s.full_name,
      email: s.email || '',
      student_phone: s.student_phone || '',
      parent_phone: s.parent_phone || '',
      year: s.year || '',
      notification_email: s.notification_email || '',
    })
    setEditFeedback(null)
  }

  const closeEditModal = () => {
    setEditStudent(null)
    setEditFeedback(null)
  }

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editStudent) return
    setEditSaving(true)
    setEditFeedback(null)
    try {
      await updateStudent(editStudent.id, {
        full_name: editForm.full_name.trim(),
        email: editForm.email.trim() || undefined,
        student_phone: editForm.student_phone.trim() || undefined,
        parent_phone: editForm.parent_phone.trim() || undefined,
        year: editForm.year || undefined,
        notification_email: editForm.notification_email.trim() || undefined,
      })
      setEditFeedback({ type: 'ok', text: 'تم حفظ بيانات الطالب بنجاح' })
      sounds.success()
      fetchStudents(search)
      setTimeout(closeEditModal, 800)
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
      setEditFeedback({ type: 'err', text: te(detail) || 'فشل حفظ البيانات' })
      sounds.error()
    } finally {
      setEditSaving(false)
    }
  }

  const handleExport = async () => {
    sounds.click(); setExporting(true)
    try {
      const res = await exportStudents()
      const url = window.URL.createObjectURL(new Blob([res.data]))
      const a   = document.createElement('a')
      a.href = url; a.download = 'students_report.xlsx'; a.click()
      window.URL.revokeObjectURL(url)
      sounds.success()
    } catch { alert('فشل التصدير'); sounds.error() }
    finally { setExporting(false) }
  }

  // ── Single delete ─────────────────────────────────────────────────────────
  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`هل أنت متأكد من حذف الطالب "${name}"؟`)) return
    sounds.click()
    try {
      await deleteStudent(id)
      setSelectedIds(prev => { const n = new Set(prev); n.delete(id); return n })
      sounds.success()
      fetchStudents(search)
    } catch (err: any) {
      setError(te(err?.response?.data?.detail || ''))
      sounds.error()
    }
  }

  // ── Bulk delete (selected) ────────────────────────────────────────────────
  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return
    if (!window.confirm(`هل أنت متأكد من حذف ${formatNumber(selectedIds.size, 'ar')} من الطلاب؟`)) return
    sounds.click(); setBulkDeleting(true); setActionMsg('')
    try {
      const res = await bulkDeleteStudents(Array.from(selectedIds))
      setActionMsg(`تم حذف ${formatNumber(res.data.deleted, 'ar')} طالب بنجاح.`)
      setSelectedIds(new Set())
      sounds.success()
      fetchStudents(search)
    } catch (err: any) {
      setError(te(err?.response?.data?.detail || ''))
      sounds.error()
    } finally { setBulkDeleting(false) }
  }

  // ── Delete all ────────────────────────────────────────────────────────────
  const handleDeleteAll = async () => {
    if (!window.confirm("هل أنت متأكد من حذف جميع الطلاب؟ لا يمكن التراجع عن هذه العملية.")) return
    sounds.click(); setAllDeleting(true); setActionMsg('')
    try {
      const res = await deleteAllStudents()
      setActionMsg(`تم حذف جميع الطلاب بنجاح (${formatNumber(res.data.deleted, 'ar')}).`)
      setSelectedIds(new Set())
      sounds.success()
      fetchStudents(search)
    } catch (err: any) {
      setError(te(err?.response?.data?.detail || ''))
      sounds.error()
    } finally { setAllDeleting(false) }
  }

  // ── Checkbox helpers ──────────────────────────────────────────────────────
  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const n = new Set(prev)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })
  }

  const toggleSelectAll = () => {
    setSelectedIds(prev =>
      prev.size === students.length && students.length > 0
        ? new Set()
        : new Set(students.map(s => s.id))
    )
  }

  const yearLabel = (y: string) => {
    const map: Record<string, string> = {
      first: 'الفرقة الأولى', second: 'الفرقة الثانية',
      third: 'الفرقة الثالثة', fourth: 'الفرقة الرابعة',
    }
    return map[y] || y
  }

  return (
    <div className="page active">
      <div className="page-header">
        <div>
          <h1 className="page-title">الطلاب</h1>
          <p className="page-sub">
            {formatNumber(students.length, lang)} طلاب مسجلين
            {maxStudentsLimit > 0 && (
              <span style={{ marginInlineStart: 8, color: students.length >= maxStudentsLimit ? 'var(--c-red)' : 'var(--c-text-3)' }}>
                ({formatNumber(students.length, lang)} / {formatNumber(maxStudentsLimit, lang)})
              </span>
            )}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input ref={fileRef} type="file" accept=".xlsx" style={{ display: 'none' }} onChange={handleImport} />
          {isAdmin && (
            <>
              <button className="btn btn-secondary" style={{ fontSize: 13 }} onClick={() => { sounds.click(); fileRef.current?.click() }} disabled={importing}>
                {importing ? 'جاري التحميل...' : 'استيراد إكسيل ↑'}
              </button>
              <button className="btn btn-secondary" style={{ fontSize: 13 }} onClick={handleExport} disabled={exporting}>
                {exporting ? 'جاري التحميل...' : 'تصدير إكسيل ↓'}
              </button>
              <button
                className="btn btn-secondary"
                style={{ fontSize: 13, color: 'var(--c-red)', borderColor: 'rgba(255,59,48,0.3)' }}
                onClick={handleDeleteAll}
                disabled={allDeleting || students.length === 0}
              >
                {allDeleting ? 'جاري الحذف...' : 'حذف جميع الطلاب'}
              </button>
            </>
          )}
          {!isAdmin && (
            <>
              <button className="btn btn-secondary" style={{ fontSize: 13 }} onClick={() => { sounds.click(); fileRef.current?.click() }} disabled={importing}>
                {importing ? t('loading') : t('import_excel')}
              </button>
              <button className="btn btn-secondary" style={{ fontSize: 13 }} onClick={handleExport} disabled={exporting}>
                {exporting ? t('loading') : t('export_excel')}
              </button>
            </>
          )}
          <button className="btn btn-primary" onClick={() => { sounds.click(); setShowForm(v => !v); setError('') }}>
            {showForm ? 'إلغاء' : 'إضافة طالب +'}
          </button>
        </div>
      </div>

      <div className="search-bar-wrap" style={{ marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-start' }}>
        <input className="form-input" style={{ maxWidth: 320 }} placeholder={lang === 'ar' ? "بحث بالاسم أو تيليجرام ولي الأمر..." : "Search by name or parent telegram..."} value={search} onChange={e => setSearch(e.target.value)} />
        {search && (<button className="btn btn-ghost" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => { sounds.click(); setSearch('') }}>إلغاء البحث</button>)}
      </div>

      {/* ── Error Message ─────────────────────────────────────────────────── */}
      {maxStudentsLimit > 0 && students.length >= maxStudentsLimit && (
        <div className="card" style={{
          padding: '10px 16px', marginBottom: 14,
          borderColor: 'rgba(255,59,48,.3)', background: 'rgba(255,59,48,.06)',
        }}>
          <span style={{ fontSize: 13, color: 'var(--c-red)' }}>
            وصلت إلى الحد الأقصى للطلاب في باقتك ({formatNumber(maxStudentsLimit, lang)}). قم بترقية الخطة لإضافة المزيد.
          </span>
        </div>
      )}

      {error && (
        <div className="card " style={{ padding: '10px 16px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderColor: 'rgba(255,59,48,.3)', background: 'rgba(255,59,48,.06)' }}>
          <span style={{ fontSize: 13, color: 'var(--c-red)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>⚠</span>
            <span>{error}</span>
          </span>
          <button onClick={() => setError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--c-text-3)', fontSize: 16, padding: 0 }}>×</button>
        </div>
      )}

      {/* ── Action Message (bulk/all delete result) ─────────────────────────── */}
      {actionMsg && (
        <div className="card " style={{ padding: '10px 16px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderColor: 'rgba(52,199,89,.3)', background: 'rgba(52,199,89,.06)' }}>
          <span style={{ fontSize: 13, color: 'var(--c-green)' }}>✓ {actionMsg}</span>
          <button onClick={() => setActionMsg('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--c-text-3)', fontSize: 16, padding: 0 }}>×</button>
        </div>
      )}

      {importResult && (
        <div className="card " style={{
          padding: '14px 16px', marginBottom: 14,
          borderColor: importResult.skipped_count > 0 ? 'rgba(220,162,71,.3)' : 'rgba(0,166,0,.3)',
          background: importResult.skipped_count > 0 ? 'rgba(220,162,71,.06)' : 'rgba(0,166,0,.06)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <p style={{ fontSize: 13, color: 'var(--c-green)' }}>
              ✓ تم الاستيراد بنجاح — <strong>{formatNumber(importResult.inserted_count, lang)}</strong> تم الإدخال
              {importResult.skipped_count > 0 && (
                <span style={{ color: 'var(--c-red)' }}>، <strong>{formatNumber(importResult.skipped_count, lang)}</strong> تم التخطى</span>
              )}
              {importResult.warning_count > 0 && (
                <span style={{ color: 'var(--c-amber)' }}>، <strong>{importResult.warning_count}</strong> تحذير</span>
              )}
            </p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {(importResult.skipped_count > 0 || importResult.warning_count > 0) && (
                <button onClick={() => { sounds.click(); setShowImportDetails(v => !v) }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--c-cyan)', fontSize: 12, padding: 0 }}>
                  {showImportDetails ? 'إخفاء التفاصيل' : 'عرض التفاصيل'}
                </button>
              )}
              <button onClick={() => { setImportResult(null); setShowImportDetails(false) }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--c-text-3)', fontSize: 16 }}>×</button>
            </div>
          </div>
          {showImportDetails && (
            <div style={{ marginTop: 10, fontSize: 12, lineHeight: 1.6 }}>
              {importResult.skipped.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <p style={{ fontWeight: 600, color: 'var(--c-red)', marginBottom: 4 }}>الصفوف المتخطاة:</p>
                  {importResult.skipped.map((s, i) => (
                    <p key={i} style={{ color: 'var(--color-text-muted)', paddingLeft: 8 }}>
                      صف {s.row}{s.student_code ? ` (${s.student_code})` : ''}: {s.reason}
                    </p>
                  ))}
                </div>
              )}
              {importResult.warnings.length > 0 && (
                <div>
                  <p style={{ fontWeight: 600, color: 'var(--color-warning)', marginBottom: 4 }}>تحذيرات:</p>
                  {importResult.warnings.map((w, i) => (
                    <p key={i} style={{ color: 'var(--color-text-muted)', paddingLeft: 8 }}>
                      صف {w.row}{w.student_code ? ` (${w.student_code})` : ''}: {w.message}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showForm && (
        <div className="card " style={{ padding: 24, marginBottom: 20 }}>
          <p style={{ fontWeight: 600, fontSize: 14, color: 'var(--color-text)', marginBottom: 16 }}>إضافة طالب جديد</p>
          <form onSubmit={handleCreate}>
            <div className="grid-2" style={{ marginBottom: 14 }}>
              <div className="form-group">
                <label className="form-label">الاسم بالكامل</label>
                <input className="form-input" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })}
                  pattern=".*\S.*" title="يجب أن يحتوي على حرف واحد مرئي على الأقل." required />
              </div>
              <div className="form-group">
                <label className="form-label">{t('parent_telegram')}</label>
                <input className="form-input" style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", color: 'var(--c-cyan)' }} placeholder="@parent_username"
                  value={form.student_code} onChange={e => setForm({ ...form, student_code: e.target.value })}
                  title="Telegram username" required />
              </div>
              <div className="form-group">
                <label className="form-label">البريد الإلكتروني</label>
                <input className="form-input" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">رقم الطالب</label>
                <input className="form-input" type="tel" name="student_phone" value={form.student_phone} onChange={e => setForm({ ...form, student_phone: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">رقم ولي الأمر</label>
                <input className="form-input" type="tel" name="parent_phone" value={form.parent_phone} onChange={e => setForm({ ...form, parent_phone: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">السنة الدراسية</label>
                <Select
                  className="form-input"
                  value={form.year}
                  onChange={(val: string) => setForm({ ...form, year: val })}
                  options={[
                    { value: '', label: '—' },
                    ...YEARS.map(y => ({ value: y, label: yearLabel(y) }))
                  ]}
                  required
                />
              </div>
            </div>
            {/* The global error display above handles all error messages now */}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'جاري الحفظ...' : 'إضافة طالب'}</button>
              <button type="button" className="btn btn-secondary" onClick={() => { sounds.click(); setShowForm(false) }}>إلغاء</button>
            </div>
          </form>
        </div>
      )}



      {/* ── Bulk action bar — only visible when rows are selected ───────────── */}
      {isAdmin && selectedIds.size > 0 && (
        <div className="card " style={{
          padding: '11px 16px', marginBottom: 12, display: 'flex', gap: 12,
          alignItems: 'center', flexWrap: 'wrap',
          borderColor: 'rgba(255,59,48,0.25)', background: 'rgba(255,59,48,0.06)',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--c-red)' }}>
              {lang === 'ar' ? `تم تحديد ${formatNumber(selectedIds.size, 'ar')}` : `${selectedIds.size} selected`}
            </span>
            <button
              className="btn btn-ghost"
              style={{ fontSize: 13, padding: '4px 8px' }}
              onClick={() => setSelectedIds(new Set())}
            >
              {t('deselect_all')}
            </button>
          </div>
          <button
            className="btn btn-secondary"
            style={{ fontSize: 13, color: 'var(--c-red)', borderColor: 'rgba(255,59,48,0.3)' }}
            disabled={bulkDeleting}
            onClick={handleBulkDelete}
          >
            {bulkDeleting ? 'جاري الحذف...' : 'حذف المحددين'}
          </button>
        </div>
      )}

      <div className="tbl-wrap ">
        {loading ? (
          <div className="tbl-empty">{t('loading')}</div>
        ) : students.length === 0 ? (
          search ? (
            <div className="tbl-empty">
              {/^\d+$/.test(search) ? t('no_student_with_code') : t('no_student_with_name')}
            </div>
          ) : null
        ) : (
          <table >
            <thead>
              <tr>
                {/* Select-all checkbox — admin only */}
                {isAdmin && (
                  <th  style={{ width: 36 }}>
                    <input
                      type="checkbox"
                      title={t('select_all_students')}
                      checked={selectedIds.size === students.length && students.length > 0}
                      onChange={toggleSelectAll}
                      style={{ cursor: 'pointer' }}
                    />
                  </th>
                )}
                <th >#</th>
                <th >الاسم بالكامل</th>
                <th >تيليجرام ولي الأمر</th>
                <th >الهاتف</th>
                <th >السنة</th>
                <th>تيليجرام</th>
                <th>الحساب</th>
                <th >تاريخ التسجيل</th>
                <th >الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s, i) => (
                <tr key={s.id}  style={{ opacity: selectedIds.has(s.id) ? 1 : undefined, background: selectedIds.has(s.id) ? 'rgba(255,59,48,0.05)' : undefined }}>
                  {/* Row checkbox — admin only */}
                  {isAdmin && (
                    <td >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(s.id)}
                        onChange={() => toggleSelect(s.id)}
                        style={{ cursor: 'pointer' }}
                      />
                    </td>
                  )}
                  <td  style={{ color: 'var(--c-text-3)', fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 11, width: 40 }}>
                    {formatNumber(i + 1, lang)}
                  </td>
                  <td  style={{ fontWeight: 500 }}>
                    <Link to={`/students/${s.id}`} style={{ color: 'var(--c-cyan)', textDecoration: 'none' }} onClick={() => sounds.navigate()}>
                      {s.full_name}
                    </Link>
                  </td>
                  <td  style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 12, color: 'var(--c-cyan)' }}>{s.student_code}</td>
                  <td  style={{ fontSize: 11, color: 'var(--c-text-2)' }}>
                    {s.student_phone || <span style={{ color: 'var(--c-text-3)' }}>—</span>}
                  </td>
                  <td >
                    {s.year ? (
                      <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 999,
                        background: 'rgba(41,173,213,.1)', border: '1px solid rgba(41,173,213,.2)', color: 'var(--c-cyan)' }}>
                        {yearLabel(s.year)}
                      </span>
                    ) : <span style={{ color: 'var(--c-text-3)' }}>—</span>}
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className={`badge ${s.telegram_student_id ? 'badge-green' : 'badge-gray'}`} style={{ fontSize: 9, padding: '1px 4px' }}>
                        طالب: {s.telegram_student_id ? '✓' : '—'}
                      </span>
                      <span className={`badge ${s.telegram_parent_id ? 'badge-green' : 'badge-gray'}`} style={{ fontSize: 9, padding: '1px 4px' }}>
                        ولي أمر: {s.telegram_parent_id ? '✓' : '—'}
                      </span>
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${s.is_account_activated ? 'badge-green' : 'badge-red'}`} style={{ fontSize: 10 }}>
                      {s.is_account_activated ? 'تسجيل الدخول مفعل' : 'تسجيل الدخول غير مفعل'}
                    </span>
                  </td>
                  <td  style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 11, color: 'var(--c-cyan)' }}>
                    {new Date(s.registered_at).toLocaleDateString('ar-EG')}
                  </td>
                  <td className="tbl-td action-buttons">
                    <button type="button" className="btn-icon"
                      style={{ color: 'var(--c-cyan)', opacity: 0.6, background: 'none', border: 'none', cursor: 'pointer' }}
                      onMouseEnter={e => (e.currentTarget.style.opacity = '1')}
                      onMouseLeave={e => (e.currentTarget.style.opacity = '0.6')}
                      title={t('edit')} onClick={() => openEditModal(s)}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                      </svg>
                    </button>
                    {isAdmin && (
                      <button onClick={() => handleDelete(s.id, s.full_name)} className="btn-icon"
                        style={{ color: 'var(--c-red)', opacity: 0.6 }}
                        onMouseEnter={e => (e.currentTarget.style.opacity = '1')}
                        onMouseLeave={e => (e.currentTarget.style.opacity = '0.6')}
                        title={t('delete')}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                          <line x1="10" y1="11" x2="10" y2="17"></line>
                          <line x1="14" y1="11" x2="14" y2="17"></line>
                        </svg>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editStudent && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed', inset: 0, zIndex: 1000,
            background: 'rgba(0,0,0,0.45)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
          onClick={closeEditModal}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: 520, padding: 24, maxHeight: '90vh', overflow: 'auto' }}
            onClick={e => e.stopPropagation()}
          >
            <p style={{ fontWeight: 600, fontSize: 15, marginBottom: 16 }}>
              تعديل بيانات الطالب — {editStudent.full_name}
            </p>
            <form onSubmit={handleEditSave}>
              <div className="grid-2" style={{ marginBottom: 14 }}>
                <div className="form-group">
                  <label className="form-label">الاسم بالكامل</label>
                  <input className="form-input" value={editForm.full_name}
                    onChange={e => setEditForm({ ...editForm, full_name: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label className="form-label">البريد الإلكتروني</label>
                  <input className="form-input" type="email" value={editForm.email}
                    onChange={e => setEditForm({ ...editForm, email: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">بريد الإشعارات</label>
                  <input className="form-input" type="email" value={editForm.notification_email}
                    onChange={e => setEditForm({ ...editForm, notification_email: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">رقم الطالب</label>
                  <input className="form-input" type="tel" value={editForm.student_phone}
                    onChange={e => setEditForm({ ...editForm, student_phone: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">رقم ولي الأمر</label>
                  <input className="form-input" type="tel" value={editForm.parent_phone}
                    onChange={e => setEditForm({ ...editForm, parent_phone: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">السنة الدراسية</label>
                  <Select
                    className="form-input"
                    value={editForm.year}
                    onChange={(val: string) => setEditForm({ ...editForm, year: val })}
                    options={[
                      { value: '', label: '—' },
                      ...YEARS.map(y => ({ value: y, label: yearLabel(y) })),
                    ]}
                  />
                </div>
              </div>
              {editFeedback && (
                <p style={{
                  fontSize: 13, marginBottom: 12,
                  color: editFeedback.type === 'ok' ? 'var(--c-green)' : 'var(--c-red)',
                }}>
                  {editFeedback.type === 'ok' ? '✓ ' : '⚠ '}{editFeedback.text}
                </p>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn btn-primary" disabled={editSaving}>
                  {editSaving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={closeEditModal}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
