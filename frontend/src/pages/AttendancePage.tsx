import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ClipboardList, Search } from 'lucide-react'
import { client } from '../api/client'
import type { AttendanceHistoryItem } from '../types'
import { formatDate } from '../utils/format'
import { useLang } from '../context/LangContext'
import { useAuth } from '../context/AuthContext'

export default function AttendancePage() {
  const { user } = useAuth()
  const { lang } = useLang()
  const location = useLocation()
  const studentIdParam = new URLSearchParams(location.search).get('studentId')
  const [records, setRecords]   = useState<AttendanceHistoryItem[]>([])
  const [loading, setLoading]   = useState(true)
  const [studentName, setStudentName] = useState('')
  const [targetStudent, setTargetStudent] = useState<any>(null)

  const isStudent = user?.role === 'student'

  const load = async () => {
    setLoading(true)
    try {
      if (studentIdParam && !isStudent) {
        // Load specific student's attendance history and profile
        const [attRes, profileRes] = await Promise.all([
          client.get(`/attendance/student/${studentIdParam}`),
          client.get(`/students/${studentIdParam}`)
        ])
        setRecords(attRes.data)
        setTargetStudent(profileRes.data)
      } else {
        const params: Record<string, string> = {}
        if (studentName && !isStudent) {
          params.student_name = studentName
        }
        const { data } = await client.get('/attendance/', { params })
        setRecords(data)
        setTargetStudent(null)
      }
    } finally { setLoading(false) }
  }

  useEffect(() => { 
    const delayDebounceFn = setTimeout(() => {
      load()
    }, 500)
    return () => clearTimeout(delayDebounceFn)
  }, [studentName, studentIdParam, isStudent])

  const statusLabel: Record<string, { label: string; cls: string }> = {
    present:             { label: 'حاضر',  cls: 'badge-green' },
    absent:              { label: 'غائب',  cls: 'badge-red' },
    pending_verification:{ label: 'قيد المراجعة', cls: 'badge-yellow' },
  }

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {isStudent 
              ? (lang === 'ar' ? 'سجل حضوري' : 'My Attendance') 
              : targetStudent 
                ? (lang === 'ar' ? `سجل حضور: ${targetStudent.full_name}` : `Attendance: ${targetStudent.full_name}`)
                : (lang === 'ar' ? 'سجل الحضور' : 'Attendance Log')}
          </h1>
          <p className="page-subtitle">
            {isStudent 
              ? (lang === 'ar' ? 'عرض سجل حضورك في المحاضرات والدروس' : 'View your attendance history') 
              : targetStudent
                ? (lang === 'ar' ? 'عرض السجل الكامل لحضور وغياب الطالب' : 'View full attendance history for this student')
                : (lang === 'ar' ? 'عرض وإدارة سجلات حضور الطلاب' : 'View and manage student attendance records')}
          </p>
        </div>
      </div>

      {!isStudent && !studentIdParam && (
        <div className="card"  style={{ marginBottom: 'var(--gap-md)' , boxShadow: 'var(--shadow-sm)'}}>
          <div className="flex gap-sm">
            <input
              className="form-input"
              placeholder={lang === 'ar' ? 'البحث باسم الطالب...' : 'Search by student name...'}
              value={studentName}
              onChange={e => setStudentName(e.target.value)}
              style={{ maxWidth: 400 }}
            />
            <button className="btn btn-secondary" onClick={load}>
              <Search size={16} /> {lang === 'ar' ? 'بحث وتحديث' : 'Search & Update'}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="loading-center"><div className="spinner" /></div>
      ) : records.length === 0 ? (
        <div className="empty-state">
          <ClipboardList size={48} />
          <h3>{lang === 'ar' ? 'لا توجد سجلات' : 'No records found'}</h3>
          <p>{isStudent 
            ? (lang === 'ar' ? 'لم يتم تسجيل حضور لك حتى الآن' : 'No attendance recorded for you yet') 
            : (lang === 'ar' ? 'لا توجد سجلات حضور مسجلة حالياً.' : 'No attendance records currently registered.')}
          </p>
        </div>
      ) : (
        <div className="table-wrapper card">
          <table>
            <thead>
              <tr>
                {!isStudent && !targetStudent && <th>{lang === 'ar' ? 'الطالب' : 'Student'}</th>}
                <th>{lang === 'ar' ? 'الجلسة / المادة' : 'Session / Course'}</th>
                <th className=""  style={{textAlign: 'center'}}>{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                <th className=""  style={{textAlign: 'center'}}>{lang === 'ar' ? 'الوسيلة' : 'Method'}</th>
                <th>{lang === 'ar' ? 'الوقت' : 'Time'}</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r, idx) => {
                const s = statusLabel[r.status] ?? { 
                  label: lang === 'ar' ? r.status : r.status, 
                  cls: 'badge-gray' 
                }
                const localizedLabel = lang === 'ar' ? s.label : (
                  r.status === 'present' ? 'Present' : 
                  r.status === 'absent' ? 'Absent' : r.status
                )
                return (
                  <tr key={`${r.session_id}-${idx}`}>
                    {!isStudent && !targetStudent && <td style={{ fontWeight: 600 }}>{r.student_name || '—'}</td>}
                    <td>
                      <div className="flex flex-col">
                        <span style={{ fontWeight: 500 }}>{r.session_name}</span>
                        <span className="opacity-60" style={{ fontSize: 13 }}>{r.course_name}</span>
                      </div>
                    </td>
                    <td className=""  style={{textAlign: 'center'}}>
                      <span className={`badge ${s.cls}`}>
                        {r.status === 'present' ? (
                          r.verification_reason && (r.verification_reason.includes('تظلم') || r.verification_reason.toLowerCase().includes('appeal'))
                            ? (lang === 'ar' ? 'حاضر (بالتظلم)' : 'Present (Appeal)')
                            : localizedLabel
                        ) : localizedLabel}
                      </span>
                    </td>
                    <td className=""  style={{textAlign: 'center'}}>
                      <span className={`badge ${r.check_in_method === 'qr' ? 'badge-blue' : 'badge-gray'}`}>
                        {r.check_in_method === 'qr' ? (lang === 'ar' ? 'كود QR' : 'QR Code') : (lang === 'ar' ? 'يدوي' : 'Manual')}
                      </span>
                    </td>
                    <td style={{ fontSize: 13 }}>
                      {formatDate(r.recorded_at, lang, true)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
