import { useEffect, useState, useCallback, useRef } from 'react'
import { useParams, Link, useSearchParams, useLocation } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { getSession, exportSessionAttendance } from '../../api/sessions'
import { getSessionAttendance, deleteAttendance, verifyAttendance, getSessionQR } from '../../api/attendance'
import { getAttendanceSummary } from '../../api/groups'
// halls removed
import { useAuth } from '../../context/AuthContext'
import { isFeatureEnabled } from '../../utils/features'
import { X } from 'lucide-react'
import { useLang } from '../../context/LangContext'
import { formatNumber, formatDate } from '../../utils/format'
import type { Session, AttendanceSummary } from '../../types'
import Select from '../../components/ui/Select'

const getCheckinUrl = async (token: string): Promise<string> => {
  if ((window as any).electronAPI?.getCheckinBaseUrl) {
    const base = await (window as any).electronAPI.getCheckinBaseUrl();
    return `${base}/checkin?token=${encodeURIComponent(token)}`;
  }
  return `${window.location.origin}/checkin?token=${encodeURIComponent(token)}`;
};

type Tab = 'attendance' | 'qr'

export default function SessionDetailsPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  const { user, features } = useAuth()
  const canQr = isFeatureEnabled(features, 'qr_checkin')
  const { t, lang, isRTL } = useLang()
  const tr = (en: string, ar: string) => isRTL ? ar : en

  const [session, setSession] = useState<Session | null>(null)
  // halls state removed
  const [records, setRecords] = useState<any[]>([])
  const [qrToken, setQrToken] = useState('')
  const [checkinUrl, setCheckinUrl] = useState('')
  const [attSummary, setAttSummary] = useState<AttendanceSummary | null>(null)
  const [showAbsentList, setShowAbsentList] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (qrToken) {
      getCheckinUrl(qrToken).then(setCheckinUrl);
    }
  }, [qrToken]);
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'all' | 'flagged'>('all')
  const [searchParams, setSearchParams] = useSearchParams()
  const pathTab: Tab = location.pathname.endsWith('/qr') ? 'qr' : 'attendance'
  const [activeTab, setActiveTab] = useState<Tab>(
    (searchParams.get('tab') === 'qr' || searchParams.get('tab') === 'attendance')
      ? (searchParams.get('tab') as Tab)
      : pathTab
  )

  useEffect(() => {
    if (searchParams.get('tab') !== activeTab) {
      setSearchParams({ tab: activeTab }, { replace: true })
    }
  }, [activeTab, searchParams, setSearchParams])
  useEffect(() => {
    if (activeTab !== pathTab) setActiveTab(pathTab)
  }, [pathTab])

  useEffect(() => {
    if (!canQr && activeTab === 'qr') setActiveTab('attendance')
  }, [canQr, activeTab])
  const [copied, setCopied] = useState(false)

  // Verification Modal State
  const [selectedRecord, setSelectedRecord] = useState<any>(null)
  const [verifyAction, setVerifyAction] = useState<'approve' | 'reject' | null>(null)
  const [verifyReason, setVerifyReason] = useState('')
  const [verifying, setVerifying] = useState(false)

  // baseUrl dynamically fetched

  const fetchAll = async () => {
    if (!id) return
    setLoading(true)
    try {
      const [sessRes, attRes, summaryRes] = await Promise.all([
        getSession(id),
        getSessionAttendance(id),
        getAttendanceSummary(id).catch(() => null),
      ])
      setSession(sessRes.data)
      setRecords(attRes.data)
      if (summaryRes) setAttSummary(summaryRes.data)
      if (sessRes.data.status === 'open') {
        const qrRes = await getSessionQR(id).catch(() => null)
        if (qrRes) {
          setQrToken(qrRes.data.qr_token)
        }
      }
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load session details')
      
    } finally {
      setLoading(false)
    }
  }

  const fetchSilent = useCallback(async () => {
    if (!id || activeTab !== 'attendance') return
    try {
      const attRes = await getSessionAttendance(id)
      setRecords(attRes.data)
      return true
    } catch {
      return false
    }
  }, [id, activeTab])

  const refreshQR = async () => {
    if (!id) return
    
    try {
      const qrRes = await getSessionQR(id)
      setQrToken(qrRes.data.qr_token)
      
    } catch (err) {
      
    }
  }

  useEffect(() => { fetchAll() }, [id])

  const _failCount = useRef(0)

  useEffect(() => {
    if (session?.status !== 'open') return
    _failCount.current = 0
    const interval = setInterval(async () => {
      const ok = await fetchSilent()
      if (ok === false) {
        _failCount.current++
        if (_failCount.current >= 3) {
          clearInterval(interval)
        }
      } else {
        _failCount.current = 0
      }
    }, 5000)
    return () => clearInterval(interval)
  }, [session?.status, activeTab, fetchSilent])

  const handleExport = async () => {
    if (!id || !session) return
    
    try {
      const res = await exportSessionAttendance(id)
      const url = window.URL.createObjectURL(new Blob([res.data]))
      const a = document.createElement('a'); a.href = url; a.download = `attendance_${session.session_name.replace(/\s+/g, '_')}.xlsx`; a.click()
      window.URL.revokeObjectURL(url)
    } catch { alert('Export failed') }
  }

  const handleDelete = async (studentId: string, sessionId: string) => {
    if (!confirm(tr('Delete this attendance record?', 'هل أنت متأكد من حذف سجل الحضور هذا؟'))) return
    try { await deleteAttendance(studentId, sessionId); fetchAll() }
    catch (err: any) { alert(err?.response?.data?.detail || 'Delete failed') }
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedRecord || !verifyAction || !verifyReason.trim()) return
    setVerifying(true)
    
    try {
      await verifyAttendance(selectedRecord.id, { action: verifyAction, reason: verifyReason })
      setRecords(prev => prev.map((r) => (
        r.id === selectedRecord.id
          ? { ...r, status: verifyAction === 'approve' ? 'present' : 'absent', verification_reason: verifyReason }
          : r
      )))
      
      setSelectedRecord(null)
      setVerifyAction(null)
      setVerifyReason('')
    } catch (err: any) {
      alert(err?.response?.data?.detail || 'Verification failed')
      
    } finally {
      setVerifying(false)
    }
  }

  const handleCopy = () => {
    
    navigator.clipboard.writeText(checkinUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) })
  }

  // getHallName removed

  if (loading) return <div className="page active"><div className="tbl-empty">{t('loading')}</div></div>
  if (error) return <div className="page active"><div className="notice-err">{error}</div></div>

  const isAdmin = user?.role === 'teacher' || user?.role === 'ta'
  const presentCount = records.filter(r => r.status === 'present').length
  const absentCount = records.filter(r => r.status === 'absent').length
  const pendingCount = records.filter(r => r.status === 'pending_verification').length

  const visibleRecords = records.filter(r => {
    if (filter === 'all') return true
    return r.status === 'pending_verification' || (r.trust_score !== undefined && r.trust_score < 70)
  })

  return (
    <div className="page active">
      <div className="breadcrumb">
        <Link to="/sessions">الجلسات</Link>
        <span>›</span>
        <span style={{ color: 'var(--c-text-1)' }}>{session?.session_name || 'تفاصيل الجلسة'}</span>
      </div>

      <div className="page-header" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">{session?.session_name}</h1>
          <p className="page-sub" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className={`badge badge-${session?.status === 'open' ? 'open' : 'closed'}`}>
              {session?.status === 'open' && <span className="badge-dot" />}
              {session ? t(session.status as any) : ''}
            </span>
            <span style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 13, color: 'var(--c-text-2)' }}>
              {session?.course?.code || ''} — {session?.course?.name || ''}
            </span>
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button className="btn btn-primary" onClick={handleExport}>تصدير الكشف</button>
          <Link to="/sessions" className="btn btn-secondary">رجوع</Link>
        </div>
      </div>

      {/* Session Metadata Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>

        <div className="card " style={{ padding: 16, borderLeft: '3px solid var(--c-cyan)', animationDelay: '0.05s' }}>
          <p style={{ fontSize: 11, color: 'var(--c-text-3)', marginBottom: 4 }}>تاريخ الفتح</p>
          <p style={{ fontSize: 14, fontWeight: 500, fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif" }}>
            {session?.opened_at ? formatDate(session.opened_at, lang, true) : '—'}
          </p>
        </div>
        {session?.closed_at && (
          <div className="card " style={{ padding: 16, borderLeft: '3px solid var(--c-red)', animationDelay: '0.1s' }}>
            <p style={{ fontSize: 11, color: 'var(--c-text-3)', marginBottom: 4 }}>{tr('Closed At', 'تاريخ الإغلاق')}</p>
            <p style={{ fontSize: 14, fontWeight: 500, fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif" }}>
              {formatDate(session.closed_at, lang, true)}
            </p>
          </div>
        )}
        <div className="card " style={{ padding: 16, borderLeft: '3px solid var(--c-cyan)', animationDelay: '0.15s' }}>
          <p style={{ fontSize: 11, color: 'var(--c-text-3)', marginBottom: 4 }}>موقع الجلسة (GPS)</p>
          <p style={{ fontSize: 13, fontWeight: 500, fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif" }}>
            {session?.expected_latitude ? (
              <>
                {session.expected_latitude}, {session.expected_longitude}
                {session.location_radius_meters != null && (
                  <span style={{ display: 'block', fontSize: 10, color: 'var(--c-text-3)', marginTop: 4 }}>
                    {tr('Radius', 'النطاق')}: {session.location_radius_meters}m
                    {session.location_anchor_accuracy_meters != null && (
                      <> · {tr('Anchor accuracy', 'دقة نقطة الجلسة')}: ±{Math.round(session.location_anchor_accuracy_meters)}m</>
                    )}
                  </span>
                )}
              </>
            ) : '—'}
          </p>
        </div>
      </div>

      {/* TABS */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--color-border)', marginBottom: 24, padding: '0 4px' }}>
        <button
          onClick={() => { setActiveTab('attendance') }}
          style={{
            background: activeTab === 'attendance' ? 'var(--color-surface-2)' : 'transparent',
            border: 'none',
            color: activeTab === 'attendance' ? 'var(--color-info)' : 'var(--color-text-muted)',
            fontSize: 14,
            fontWeight: 600,
            padding: '10px 20px',
            cursor: 'pointer',
            borderRadius: '8px 8px 0 0',
            borderBottom: activeTab === 'attendance' ? '2px solid var(--color-info)' : '2px solid transparent',
            transition: 'all 0.2s ease'
          }}
        >
          كشف الحضور
        </button>
        {canQr && (
          <button
            onClick={() => { setActiveTab('qr') }}
            style={{
              background: activeTab === 'qr' ? 'var(--color-surface-2)' : 'transparent',
              border: 'none',
              color: activeTab === 'qr' ? 'var(--color-warning)' : 'var(--color-text-muted)',
              fontSize: 14,
              fontWeight: 600,
              padding: '10px 20px',
              cursor: 'pointer',
              borderRadius: '8px 8px 0 0',
              borderBottom: activeTab === 'qr' ? '2px solid var(--color-warning)' : '2px solid transparent',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            رمز الـ QR
            {session?.status === 'open' && <span className="badge badge-present" style={{ padding: '2px 8px', fontSize: 10 }}>نشط</span>}
          </button>
        )}
      </div>

      {/* QR TAB CONTENT */}
      {activeTab === 'qr' && (
        session?.status === 'open' ? (
          <div className="dashboard-two-col " style={{ gridTemplateColumns: '1fr 1fr', maxWidth: 800, margin: '0 auto' }}>
            <div className="card" style={{ padding: 32, textAlign: 'center' }}>
              <div style={{
                background: '#fff', borderRadius: 16, padding: 24,
                display: 'inline-block', margin: '0 auto 16px',
                boxShadow: '0 4px 24px rgba(0,0,0,0.5), 0 0 40px rgba(41,173,213,0.1)',
              }}>
                {checkinUrl ? <QRCodeSVG value={checkinUrl} size={200} bgColor="#ffffff" fgColor="#0a1120" level="M" /> : <p style={{ color: 'var(--c-text-3)' }}>Loading QR...</p>}
              </div>
              <p style={{ fontSize: 13, color: 'var(--c-text-3)', marginBottom: 8 }}>{tr('Validity: 5m', 'الصلاحية: ٥ دقائق')}</p>
              <p style={{ fontSize: 12, color: 'var(--c-text-muted)', maxWidth: 250, margin: '0 auto 16px', lineHeight: 1.5 }}>
                إذا ظهر تحذير أمان على الموبايل، اضغط 'متابعة' أو 'Advanced &gt; Proceed'
              </p>
              <button className="btn btn-secondary" onClick={refreshQR}>{tr('Refresh QR', 'تحديث الرمز')}</button>
            </div>

            <div className="card" style={{ padding: 32, animationDelay: '0.1s' }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 20, color: '#fff' }}>{tr('Share URL', 'مشاركة الرابط')}</h3>
              <div className="form-group" style={{ marginBottom: 20 }}>
                <label className="form-label">{t('checkin_url' as any) || tr('Check-in URL', 'رابط التسجيل')}</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="form-input" readOnly value={checkinUrl} style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 11, color: 'var(--c-cyan)' }} />
                  <button className="btn btn-secondary" onClick={handleCopy} style={{ flexShrink: 0, fontSize: 12 }}>
                    {copied ? tr('Copied!', 'تم النسخ!') : tr('Copy', 'نسخ')}
                  </button>
                </div>
              </div>
              <p style={{ fontSize: 13, color: 'var(--c-text-3)', lineHeight: 1.6 }}>
                {tr('Share this link or display the QR code for students to check in.', 'شارك هذا الرابط أو اعرض رمز الاستجابة السريعة للطلاب لتسجيل الحضور.')}
              </p>
            </div>
          </div>
        ) : (
          <div className="card" style={{
            padding: 48,
            textAlign: 'center',
            maxWidth: 600,
            margin: '40px auto',
            background: 'var(--c-surface-2)',
            border: '1px solid rgba(255,255,255,0.05)',
            boxShadow: '0 20px 40px rgba(0,0,0,0.3)'
          }}>
            <div style={{
              margin: '0 auto 24px',
              width: 80,
              height: 80,
              background: 'rgba(255,59,48,0.1)',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid rgba(255,59,48,0.2)'
            }}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--c-red)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
              </svg>
            </div>
            <h3 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, color: 'var(--c-text-1)' }}>
              {tr('Session Closed', 'الجلسة مغلقة')}
            </h3>
            <p style={{ color: 'var(--c-text-2)', marginBottom: 32, fontSize: 15, lineHeight: 1.6 }}>
              {tr('You must open the session first to generate a new QR code.', 'يجب فتح الجلسة أولاً لتوليد رمز استجابة سريعة (QR) جديد.')}
            </p>
            <button className="btn btn-primary" style={{ padding: '12px 32px' }} onClick={() => alert(tr('Please open the session first.', 'يجب فتح الجلسة أولاً لتوليد الرمز.'))}>
              {tr('Generate Code', 'توليد الرمز')}
            </button>
          </div>
        )
      )}

      {/* ATTENDANCE TAB CONTENT */}
      {activeTab === 'attendance' && (
        <div className="">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="badge badge-present" style={{ padding: '6px 16px', fontSize: 14 }}>
                حاضر: <span className="display-number">{formatNumber(attSummary?.present ?? presentCount, lang)}</span>
              </span>
              {attSummary && attSummary.makeup > 0 && (
                <span className="badge badge-blue" style={{ padding: '6px 16px', fontSize: 14 }}>
                  تعويض: <span className="display-number">{formatNumber(attSummary.makeup, lang)}</span>
                </span>
              )}
              {attSummary && attSummary.extra > 0 && (
                <span className="badge" style={{
                  padding: '6px 16px', fontSize: 14,
                  background: 'rgba(147,51,234,0.1)', color: '#7C3AED',
                  border: '1px solid rgba(147,51,234,0.2)'
                }}>
                  إضافي: <span className="display-number">{formatNumber(attSummary.extra, lang)}</span>
                </span>
              )}
              <span
                className="badge badge-absent"
                style={{ padding: '6px 16px', fontSize: 14, cursor: 'pointer' }}
                onClick={() => { if (attSummary?.absent_students?.length) { setShowAbsentList(true) } }}
              >
                غائب: <span className="display-number">{formatNumber(attSummary?.auto_absent ?? absentCount, lang)}</span>
              </span>
              {pendingCount > 0 && (
                <span className="badge badge-pending" style={{ padding: '6px 16px', fontSize: 14 }}>
                  مراجعة: <span className="display-number">{formatNumber(pendingCount, lang)}</span>
                </span>
              )}
              <span className="badge" style={{
                padding: '6px 16px',
                fontSize: 14,
                background: 'var(--c-surface)',
                color: 'var(--c-text-2)',
                border: '1px solid rgba(255,255,255,0.05)'
              }}>
                {tr('Total', 'الإجمالي')}: <span className="display-number">{formatNumber(records.length, lang)}</span>
              </span>
            </div>

            <div style={{ display: 'flex', gap: 4, background: 'var(--c-surface)', borderRadius: 12, padding: 4, border: '1px solid rgba(255,255,255,0.05)' }}>
              <button
                className={`btn ${filter === 'all' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '8px 16px', fontSize: '13px', borderRadius: 6, minWidth: '60px' }}
                onClick={() => { setFilter('all') }}
              >
                الكل
              </button>
              <button
                className={`btn ${filter === 'flagged' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '8px 16px', fontSize: '13px', borderRadius: 6 }}
                onClick={() => { setFilter('flagged') }}
              >
                المشبوهة فقط
              </button>
            </div>
          </div>

          <div className="tbl-wrap">
            {records.length === 0 ? <div className="tbl-empty">لا يوجد سجلات حضور لهذه الجلسة حتى الآن</div>
              : (
                <table >
                  <thead><tr>
                    <th >#</th>
                    <th >الاسم بالكامل</th>
                    <th >كود الطالب</th>
                    <th >الحالة</th>
                    <th >طريقة التحقق</th>
                    <th style={{ textAlign: 'center' }}>الموقع</th>
                    <th >تاريخ التسجيل</th>
                    {isAdmin && <th ></th>}
                  </tr></thead>
                  <tbody>
                    {visibleRecords.map((rec, i) => (
                      <tr key={`${rec.student_id}-${i}`} style={{ background: rec.status === 'pending_verification' ? 'rgba(234,179,8,0.04)' : undefined }}>
                        <td style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 11, color: 'var(--c-text-3)', width: 40 }}>{formatNumber(i + 1, lang)}</td>
                        <td style={{ fontWeight: 500 }}>{rec.full_name || '—'}</td>
                        <td style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 12, color: 'var(--c-cyan)' }}>{rec.student_code || '—'}</td>
                        <td >
                          {(() => {
                            const attType = rec.attendance_type || rec.status
                            if (attType === 'makeup') {
                              return (
                                <span className="badge badge-blue" style={{ whiteSpace: 'nowrap' }}>
                                  تعويض{rec.original_group_name ? ` (${rec.original_group_name})` : ''}
                                </span>
                              )
                            }
                            if (attType === 'extra') {
                              return (
                                <span className="badge" style={{ whiteSpace: 'nowrap', background: 'rgba(147,51,234,0.1)', color: '#7C3AED', border: '1px solid rgba(147,51,234,0.2)' }}>
                                  حصة إضافية
                                </span>
                              )
                            }
                            if (attType === 'auto_absent') {
                              return (
                                <span className="badge badge-red" style={{ whiteSpace: 'nowrap' }}>
                                  غائب تلقائي
                                </span>
                              )
                            }
                            return (
                              <span className={`badge badge-${rec.status === 'present' ? 'present' : rec.status}`} style={{ whiteSpace: 'nowrap' }}>
                                <span className="badge-dot" style={{ backgroundColor: rec.status === 'present' ? 'var(--c-green)' : rec.status === 'pending_verification' ? 'var(--c-gold)' : 'var(--c-red)' }} />
                                {rec.status === 'present' ? (
                                  rec.verification_reason && (rec.verification_reason.includes('تظلم') || rec.verification_reason.toLowerCase().includes('appeal'))
                                    ? 'حاضر (بالتظلم)'
                                    : 'حاضر'
                                ) : rec.status === 'absent' ? 'غائب' : 'قيد المراجعة'}
                              </span>
                            )
                          })()}
                        </td>
                        <td >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{
                              fontSize: 10,
                              padding: '2px 8px',
                              borderRadius: 6,
                              background: rec.check_in_method === 'qr' ? 'rgba(34,197,94,0.12)' : 'rgba(107,114,128,0.1)',
                              border: `1px solid ${rec.check_in_method === 'qr' ? 'rgba(34,197,94,0.3)' : 'rgba(107,114,128,0.2)'}`,
                              color: rec.check_in_method === 'qr' ? 'var(--accent-600)' : 'var(--text-secondary)',
                              fontWeight: 600,
                              letterSpacing: '0.5px'
                            }}>
                              {rec.check_in_method === 'qr' ? 'QR' : 'Manual'}
                            </span>
                            {rec.check_in_method === 'qr' && rec.trust_score !== undefined && (
                              rec.trust_score >= 70 ? (
                                <span className="badge badge-green" style={{ whiteSpace: 'nowrap' }}>متحقق</span>
                              ) : (
                                <button className="badge badge-red" onClick={() => { setSelectedRecord(rec); }} style={{ whiteSpace: 'nowrap', cursor: 'pointer', outline: 'none' }}>
                                  مشتبه
                                </button>
                              )
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {rec.location_verified === true ? (
                            <span className="badge badge-green">متحقق</span>
                          ) : rec.location_verified === false ? (
                            <span className="badge badge-red">غير متوفر</span>
                          ) : (
                            <span style={{ color: 'var(--c-text-3)', fontSize: 12 }}>—</span>
                          )}
                        </td>
                        <td style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 11, color: 'var(--c-cyan)' }}>
                          {rec.recorded_at ? formatDate(rec.recorded_at, lang, true) : '—'}
                        </td>
                        {isAdmin && (
                          <td >
                            <button className="btn-icon" onClick={() => handleDelete(rec.student_id!, id!)} style={{ color: 'var(--c-red)', opacity: 0.5 }} onMouseEnter={e => (e.currentTarget.style.opacity = '1')} onMouseLeave={e => (e.currentTarget.style.opacity = '0.5')} title={t('delete')}>
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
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

      {/* Verification Modal */}
      {selectedRecord && (
        <div className="modal-backdrop">
          <div className="card" style={{
            width: 440,
            padding: 32,
            background: 'var(--color-surface)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-sm)'
          }}>
            <h3 style={{ margin: 0, color: 'var(--c-text-1)', fontSize: 20, fontWeight: 700 }}>
              {lang === 'ar' ? 'مراجعة الحضور المُبلَّغ عنه' : 'Review Flagged Check-in'}
            </h3>
            <div style={{
              marginTop: 16,
              marginBottom: 20,
              background: 'rgba(234,179,8,0.1)',
              border: '1px solid rgba(234,179,8,0.2)',
              borderRadius: 12,
              padding: '12px 16px'
            }}>
              <p style={{ fontSize: 14, color: 'var(--c-gold)', margin: 0, fontWeight: 600 }}>
                {lang === 'ar' ? 'الحالة: يحتاج مراجعة' : 'Status: Pending review'}
              </p>
            </div>
            <p style={{ fontSize: 13, color: 'var(--c-text-2)', marginTop: 8 }}>{lang === 'ar' ? 'الطالب' : 'Student'}: <strong>{selectedRecord.full_name}</strong></p>
            <p style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{lang === 'ar' ? 'وقت التسجيل' : 'Recorded At'}: <strong>{selectedRecord.recorded_at ? formatDate(selectedRecord.recorded_at, lang, true) : '—'}</strong></p>
            <p style={{ fontSize: 13, color: 'var(--c-text-2)' }}>{lang === 'ar' ? 'مؤشر الثقة' : 'Trust Score'}: <strong style={{ color: 'var(--c-red)' }}>{selectedRecord.trust_score} / 100</strong></p>

            {selectedRecord.flags && selectedRecord.flags.length > 0 && (
              <div style={{ marginTop: 12, padding: 12, background: 'rgba(255,255,255,0.05)', borderRadius: 8, fontSize: 12 }}>
                <strong style={{ color: 'var(--c-gold)' }}>{lang === 'ar' ? 'المخالفات المكتشفة:' : 'Detected Anomalies:'}</strong>
                <ul style={{ margin: 0, paddingLeft: lang === 'ar' ? 0 : 16, paddingRight: lang === 'ar' ? 16 : 0, marginTop: 4, color: 'var(--c-text-2)' }}>
                  {selectedRecord.flags.map((f: any, i: number) => {
                    const flagTranslations: Record<string, string> = { "GPS_OUT_OF_RANGE": "خارج نطاق GPS", "NO_GPS_PROVIDED": "لم يُرسل موقع", "OUTSIDE_SESSION_TIME": "خارج وقت الجلسة", "NO_LOCATION_DATA": "لا توجد بيانات موقع", "IMPOSSIBLE_VELOCITY": "سرعة مستحيلة", "LATE_SCAN": "مسح متأخر" };
                    const dist = f.evidence?.distance_meters
                    const allowed = f.evidence?.allowed_radius_meters
                    return (
                      <li key={i} style={{ marginBottom: 4 }}>
                        {lang === 'ar' ? (flagTranslations[f.rule_id] || f.rule_id) : f.rule_id}
                        {dist != null && (
                          <span style={{ opacity: 0.75 }}>
                            {' '}— {lang === 'ar' ? 'المسافة' : 'Distance'}: {formatNumber(Math.round(dist), lang)}m
                            {allowed != null && ` / ${formatNumber(Math.round(allowed), lang)}m`}
                          </span>
                        )}
                        <span style={{ opacity: 0.6 }}> ({lang === 'ar' ? 'الثقة' : 'Confidence'}: {formatNumber(f.confidence, lang)}%)</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <form onSubmit={handleVerify} style={{ marginTop: 20 }}>
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label className="form-label">{lang === 'ar' ? 'الإجراء' : 'Action'}</label>
                <Select
                  className="form-input"
                  value={verifyAction || ''}
                  onChange={(val: string) => setVerifyAction(val as any)}
                  options={[
                    { value: '', label: lang === 'ar' ? 'حدد الإجراء...' : 'Select Action...' },
                    { value: 'approve', label: lang === 'ar' ? 'قبول (تسجيل كحاضر)' : 'Approve (Mark Present)' },
                    { value: 'reject', label: lang === 'ar' ? 'رفض (تسجيل كغائب)' : 'Reject (Mark Absent)' }
                  ]}
                  required
                />
              </div>
              <div className="form-group" style={{ marginBottom: 20 }}>
                <label className="form-label">{lang === 'ar' ? 'السبب / التعليق' : 'Reason / Comment'}</label>
                <textarea className="form-input" value={verifyReason} onChange={(e) => setVerifyReason(e.target.value)} required rows={3} placeholder={lang === 'ar' ? 'قدم سبباً لسجل المراجعة...' : 'Provide a reason for the audit log...'} style={{ resize: 'none' }} />
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={() => { setSelectedRecord(null); setVerifyAction(null); setVerifyReason(''); }}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</button>
                <button type="submit" className="btn btn-primary" disabled={verifying || !verifyAction || !verifyReason.trim()}>{verifying ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : (lang === 'ar' ? 'تأكيد الإجراء' : 'Confirm Action')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Absent Students Modal */}
      {showAbsentList && attSummary && (
        <div className="modal-backdrop" onClick={() => setShowAbsentList(false)}>
          <div className="card" style={{
            width: 520, maxHeight: '80vh', overflow: 'auto', padding: 24,
            background: 'var(--color-surface)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border)',
          }} onClick={e => e.stopPropagation()}>
            <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 18, fontWeight: 700 }}>قائمة الغائبين ({attSummary.absent_students.length})</h3>
              <button className="btn btn-ghost" onClick={() => setShowAbsentList(false)}><X size={16} /></button>
            </div>
            {attSummary.absent_students.length === 0 ? (
              <p style={{ color: 'var(--c-text-2)', textAlign: 'center', padding: 24 }}>لا يوجد غائبون</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>الاسم</th>
                    <th>كود الطالب</th>
                    <th>تيليجرام</th>
                  </tr>
                </thead>
                <tbody>
                  {attSummary.absent_students.map((s, i) => (
                    <tr key={s.id}>
                      <td style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 11, color: 'var(--c-text-3)' }}>{i + 1}</td>
                      <td style={{ fontWeight: 500 }}>{s.full_name}</td>
                      <td style={{ fontFamily: "'IBM Plex Sans Arabic', 'IBM Plex Sans', sans-serif", fontSize: 12, color: 'var(--c-cyan)' }}>{s.student_code}</td>
                      <td>{s.telegram_id ? <span className="badge badge-green">مرتبط</span> : <span className="badge badge-gray">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
