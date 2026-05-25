import { useState } from 'react'
import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { isFeatureEnabled } from '../utils/features'
import {
  LayoutDashboard, Users, BookOpen, CalendarCheck,
  ClipboardList, MessageSquare, BarChart2, FileQuestion, CreditCard,
  Send, User, Settings, LogOut, Menu, X, ChevronLeft,
  PenTool, TrendingUp,
} from 'lucide-react'

interface NavItem {
  to: string
  label: string
  icon: React.ReactNode
  teacherOnly?: boolean
  featureKey?: string
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'لوحة التحكم', icon: <LayoutDashboard size={18} /> },
  { to: '/students', label: 'الطلاب', icon: <Users size={18} /> },
  { to: '/groups', label: 'المجموعات', icon: <Users size={18} /> },
  { to: '/courses', label: 'المواد', icon: <BookOpen size={18} /> },
  { to: '/sessions', label: 'الجلسات', icon: <CalendarCheck size={18} /> },
  { to: '/attendance', label: 'الحضور', icon: <ClipboardList size={18} /> },
  { to: '/appeals', label: 'التظلمات', icon: <MessageSquare size={18} />, featureKey: 'appeals' },
  { to: '/exams', label: 'الاختبارات', icon: <FileQuestion size={18} />, featureKey: 'quizzes' },
  { to: '/grades', label: 'إدخال الدرجات', icon: <BarChart2 size={18} />, featureKey: 'grades' },
  { to: '/fees', label: 'الرسوم', icon: <CreditCard size={18} />, featureKey: 'fees' },
  { to: '/analytics', label: 'التحليلات', icon: <TrendingUp size={18} />, featureKey: 'fees' },
  { to: '/users', label: 'المستخدمون', icon: <Settings size={18} />, teacherOnly: true },
  { to: '/telegram', label: 'تيليجرام', icon: <Send size={18} />, teacherOnly: true, featureKey: 'telegram_bot' },
  { to: '/manual-checkin', label: 'التسجيل اليدوي', icon: <PenTool size={18} />, featureKey: 'manual_checkin' },
]

const STUDENT_NAV_ITEMS: NavItem[] = [
  { to: '/student-portal', label: 'لوحة التحكم', icon: <LayoutDashboard size={18} /> },
  { to: '/attendance', label: 'حضوري', icon: <ClipboardList size={18} /> },
  { to: '/appeals', label: 'التظلمات', icon: <MessageSquare size={18} />, featureKey: 'appeals' },
  { to: '/grades', label: 'درجاتي', icon: <BarChart2 size={18} />, featureKey: 'grades' },
  { to: '/fees', label: 'رسومي', icon: <CreditCard size={18} />, featureKey: 'fees' },
  { to: '/student/profile', label: 'الصفحة الشخصية', icon: <User size={18} /> },
  { to: '/student/settings', label: 'إعدادات الحساب', icon: <Settings size={18} /> },
]

export default function Layout() {
  const { user, logout, isTeacher, features } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const items = user?.role === 'student' ? STUDENT_NAV_ITEMS : NAV_ITEMS
  const visibleItems = items.filter(item => {
    if (item.teacherOnly && !isTeacher) return false
    if (item.featureKey && !isFeatureEnabled(features, item.featureKey)) return false
    return true
  })

  const sidebarContent = (
    <>
      {/* Logo */}
      <div className="sidebar-logo" style={{
        justifyContent: collapsed ? 'center' : 'flex-start',
        gap: collapsed ? '8px' : 'var(--gap-sm)',
        padding: collapsed ? '0 8px' : 'var(--gap-md)',
        minHeight: '64px'
      }}>
        {!collapsed && <div className="sidebar-logo-dot" />}
        {!collapsed && (
          <div className="sidebar-logo-text">
            <h1>كُشُوف</h1>
            <span>المعلم</span>
          </div>
        )}
        <button
          className="btn-icon sidebar-toggle-btn"
          onClick={() => setCollapsed(c => !c)}
          style={{
            marginInlineStart: collapsed ? '0' : 'auto',
            background: collapsed ? 'var(--accent-50)' : 'transparent',
            color: 'var(--accent-600)',
            border: collapsed ? '1px solid var(--accent-200)' : 'none',
            borderRadius: 'var(--radius-md)',
            padding: collapsed ? '4px' : '8px'
          }}
          title={collapsed ? 'توسيع' : 'طي'}
        >
          <ChevronLeft size={16} style={{ transform: collapsed ? undefined : 'rotate(180deg)', transition: 'transform 200ms' }} />
        </button>
      </div>

      {/* Nav */}
      <nav className="sidebar-nav">
        {visibleItems.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            title={collapsed ? item.label : undefined}
            onClick={() => setMobileOpen(false)}
          >
            {item.icon}
            {!collapsed && <span className="nav-label">{item.label}</span>}
          </NavLink>
        ))}

        <div className="nav-divider" />

        {/* Staff profile link — only shown for non-student roles */}
        {user?.role !== 'student' && (
          <NavLink
            to="/profile"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            onClick={() => setMobileOpen(false)}
          >
            <User size={18} />
            {!collapsed && <span className="nav-label">حسابي</span>}
          </NavLink>
        )}
      </nav>

      {/* Footer */}
      <div className="sidebar-footer">
        {!collapsed && (
          <div style={{ marginBottom: 'var(--gap-sm)' }}>
            <p style={{ fontSize: 'var(--font-sm)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.full_name}
            </p>
            <p style={{ fontSize: 'var(--font-xs)', color: 'var(--color-text-muted)' }}>
              {user?.role === 'admin' ? 'مدير النظام' : user?.role === 'teacher' ? 'مدرس' : user?.role === 'student' ? 'طالب' : 'مساعد مدرس'}
            </p>
          </div>
        )}
        <button
          className="btn btn-ghost w-full"
          onClick={handleLogout}
          title={collapsed ? 'تسجيل الخروج' : undefined}
          style={{ justifyContent: collapsed ? 'center' : 'flex-start' }}
        >
          <LogOut size={20} />
          {!collapsed && <span>تسجيل الخروج</span>}
        </button>
      </div>
    </>
  )

  return (
    <div className="app-shell" dir="rtl">
      {/* Desktop sidebar */}
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
        {sidebarContent}
      </aside>

      {/* Mobile backdrop */}
      <div
        className={`mobile-backdrop ${mobileOpen ? 'show' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      {/* Mobile sidebar drawer */}
      {mobileOpen && (
        <aside className="sidebar mobile-open">
          {sidebarContent}
        </aside>
      )}

      {/* Main content */}
      <div className="main-content">
        {/* Mobile top bar */}
        <header className="top-navbar">
          <button className="btn-icon" onClick={() => setMobileOpen(o => !o)}>
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className="sidebar-logo-dot" />
          <span style={{ fontWeight: 700, fontSize: 'var(--font-sm)' }}>كُشُوف</span>
        </header>

        {/* Page content */}
        <main className="page-body">
          <Outlet context={features} />
        </main>
      </div>
    </div>
  )
}