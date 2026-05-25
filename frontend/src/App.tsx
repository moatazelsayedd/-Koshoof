import { Suspense, lazy } from 'react'
import { HashRouter, BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'

// Detect if running inside Electron (file:// protocol)
const isElectron = window.location.protocol === 'file:'
const Router = isElectron ? HashRouter : BrowserRouter
import { LangProvider } from './context/LangContext'
import Layout from './components/Layout'

// ── Landing ────────────────────────────────────────────────────
const LandingPage    = lazy(() => import('./pages/Landing/LandingPage'))

// ── Auth ───────────────────────────────────────────────────────
const LoginPage      = lazy(() => import('./pages/Auth/LoginPage'))
const ActivatePage   = lazy(() => import('./pages/Auth/ActivatePage'))
const ForgotPasswordPage = lazy(() => import('./pages/Auth/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('./pages/Auth/ResetPasswordPage'))

// ── Staff pages ────────────────────────────────────────────────
const DashboardPage      = lazy(() => import('./pages/Dashboard/DashboardPage'))
const StudentsPage       = lazy(() => import('./pages/Students/StudentsPage'))
const ManualCheckinPage  = lazy(() => import('./pages/ManualCheckin/ManualCheckinPage'))
const CoursesPage        = lazy(() => import('./pages/Courses/CoursesPage'))
const SessionsPage       = lazy(() => import('./pages/Sessions/SessionsPage'))
const SessionDetailsPage = lazy(() => import('./pages/Sessions/SessionDetailsPage'))
const GroupsPage         = lazy(() => import('./pages/Groups/GroupsPage'))
const AppealsPage        = lazy(() => import('./pages/Appeals/AppealsPage'))
const ExamsPage          = lazy(() => import('./pages/ExamsPage'))
const GradesPage         = lazy(() => import('./pages/GradesPage'))
const FeesPage           = lazy(() => import('./pages/FeesPage'))
const AnalyticsPage      = lazy(() => import('./pages/Analytics/AnalyticsPage'))
const TelegramPage       = lazy(() => import('./pages/TelegramPage'))
const UsersPage          = lazy(() => import('./pages/UsersPage'))

// ── Shared authenticated pages ─────────────────────────────────
const AttendancePage     = lazy(() => import('./pages/AttendancePage'))
const ProfilePage        = lazy(() => import('./pages/ProfilePage'))
const StudentProfilePage = lazy(() => import('./pages/Students/StudentProfilePage'))
const CheckInPage        = lazy(() => import('./pages/CheckIn/CheckInPage'))

// ── Student portal ─────────────────────────────────────────────
const StudentPortal         = lazy(() => import('./pages/Dashboard/StudentDashboardPage'))
const StudentProfileView    = lazy(() => import('./pages/Students/StudentProfileViewPage'))
const StudentSelfProfile    = lazy(() => import('./pages/Students/StudentSelfProfilePage'))
const StudentSettings       = lazy(() => import('./pages/Students/StudentSettingsPage'))

// ── Loading ────────────────────────────────────────────────────
function PageSpinner() {
  return (
    <div className="loading-center" style={{ minHeight: '100vh' }}>
      <div className="spinner spinner-lg" />
    </div>
  )
}

// ── Guards ─────────────────────────────────────────────────────
import { Outlet, useSearchParams, useLocation } from 'react-router-dom'
import FeatureDisabled from './components/FeatureDisabled'
import { isFeatureEnabled } from './utils/features'

function RequireStaff() {
  const { isAuthenticated, isStaff } = useAuth()
  if (!isAuthenticated) return <Navigate to="/" replace />
  if (!isStaff) return <Navigate to="/student-portal" replace />
  return <Outlet />
}

function RequireTeacher({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isTeacher } = useAuth()
  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (!isTeacher) return <Navigate to="/dashboard" replace />
  return <>{children}</>
}



function RequireFeature({ name, children }: { name: string; children: React.ReactNode }) {
  const { isAuthenticated, features, loadingFeatures } = useAuth()
  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (loadingFeatures) return <PageSpinner />
  if (!isFeatureEnabled(features, name)) return <FeatureDisabled />
  return <>{children}</>
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, initialLoading } = useAuth()
  if (initialLoading) return <PageSpinner />
  if (!isAuthenticated) return <Navigate to="/" replace />
  return <>{children}</>
}

function RedirectByRole() {
  const { isAuthenticated, initialLoading, isStaff } = useAuth()
  if (initialLoading) return <PageSpinner />
  if (!isAuthenticated) return <Navigate to="/login" replace />
  return <Navigate to={isStaff ? '/dashboard' : '/student-portal'} replace />
}

function isPublicCheckinRoute(): boolean {
  const loc = useLocation()
  const params = new URLSearchParams(loc.search)
  return (
    /\/checkin(\/|\?|#|$)/i.test(loc.pathname) ||
    /\/checkin(\/|\?|#|$)/i.test(loc.hash) ||
    params.has('token')
  )
}

/** QR links must never bounce to login — support /?token=... and hash routes */
function RootEntry() {
  const { isAuthenticated, initialLoading, isStaff } = useAuth()
  if (isPublicCheckinRoute()) return <CheckInPage />
  if (initialLoading) return <PageSpinner />
  if (isAuthenticated) return <Navigate to={isStaff ? '/dashboard' : '/student-portal'} replace />
  return <LandingPage />
}

function FallbackRoute() {
  if (isPublicCheckinRoute()) return <CheckInPage />
  return <Navigate to="/" replace />
}

// ── App ────────────────────────────────────────────────────────
export default function App() {
  return (
    <Router>
      <LangProvider>
        <AuthProvider>
          <Suspense fallback={<PageSpinner />}>
          <Routes>
            <Route path="/login"           element={<LoginPage />} />
            <Route path="/activate"        element={<ActivatePage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password"  element={<ResetPasswordPage />} />
            <Route path="/"                element={<RootEntry />} />

            {/* Authenticated shell */}
            <Route element={<RequireAuth><Layout /></RequireAuth>}>
              {/* Staff only routes */}
              <Route element={<RequireStaff />}>
                <Route path="/dashboard"      element={<DashboardPage />} />
                <Route path="/students"       element={<StudentsPage />} />
                <Route path="/students/:id"   element={<StudentProfilePage />} />
                <Route path="/groups"         element={<GroupsPage />} />
                <Route path="/courses"        element={<CoursesPage />} />
                <Route path="/sessions"       element={<SessionsPage />} />
                <Route path="/sessions/:id"   element={<SessionDetailsPage />} />
                <Route path="/sessions/:id/qr" element={<SessionDetailsPage />} />
                <Route path="/exams"          element={<RequireFeature name="quizzes"><ExamsPage /></RequireFeature>} />
                <Route path="/analytics"      element={<RequireFeature name="fees"><AnalyticsPage /></RequireFeature>} />
                <Route path="/users"          element={<RequireTeacher><UsersPage /></RequireTeacher>} />
                <Route path="/telegram"       element={<RequireTeacher><RequireFeature name="telegram_bot"><TelegramPage /></RequireFeature></RequireTeacher>} />
                <Route path="/manual-checkin" element={<RequireFeature name="manual_checkin"><ManualCheckinPage /></RequireFeature>} />
              </Route>

              {/* Student portal routes */}
              <Route path="/student-portal"    element={<StudentPortal />} />
              <Route path="/student/profile"   element={<StudentProfileView />} />
              <Route path="/student/me"        element={<StudentSelfProfile />} />
              <Route path="/student/settings"  element={<StudentSettings />} />

              {/* Shared authenticated routes */}
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/appeals"    element={<RequireFeature name="appeals"><AppealsPage /></RequireFeature>} />
              <Route path="/grades"     element={<RequireFeature name="grades"><GradesPage /></RequireFeature>} />
              <Route path="/fees"       element={<RequireFeature name="fees"><FeesPage /></RequireFeature>} />
              <Route path="/profile"    element={<ProfilePage />} />
            </Route>

            <Route path="/checkin" element={<CheckInPage />} />
            <Route path="*" element={<FallbackRoute />} />
          </Routes>
        </Suspense>
        </AuthProvider>
      </LangProvider>
    </Router>
  )
}