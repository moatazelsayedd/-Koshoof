import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react'
import type { User } from '../types'
import { getMe, logoutUser } from '../api/auth'
import { client, isCheckinPublicPage } from '../api/client'

interface AuthContextType {
  user: User | null
  token: string | null
  setUser: (user: User | null | ((prev: User | null) => User | null)) => void
  refreshUser: () => Promise<void>
  login: (token: string, refreshToken: string, user: User) => void
  logout: () => Promise<void>
  isAuthenticated: boolean
  isTeacher: boolean
  isTA: boolean
  isAdmin: boolean
  isStaff: boolean
  isStudent: boolean
  features: Record<string, any>
  loadingFeatures: boolean
  initialLoading: boolean
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const publicCheckin = isCheckinPublicPage()
  const [user, setUser] = useState<User | null>(() => {
    if (publicCheckin) return null
    try {
      const stored = localStorage.getItem('user')
      return stored ? JSON.parse(stored) : null
    } catch { return null }
  })
  const [token, setToken] = useState<string | null>(() =>
    publicCheckin ? null : localStorage.getItem('access_token')
  )
  const [features, setFeatures] = useState<Record<string, any>>({})
  const [loadingFeatures, setLoadingFeatures] = useState(true)
  const [initialLoading, setInitialLoading] = useState(() => !publicCheckin && !!localStorage.getItem('access_token'))

  useEffect(() => {
    if (isCheckinPublicPage()) {
      setLoadingFeatures(false)
      return
    }
    setLoadingFeatures(true)
    client.get('/features')
      .then(res => {
        setFeatures(res.data || {})
      })
      .catch(err => {
        console.error('Failed to load licensed features:', err)
      })
      .finally(() => {
        setLoadingFeatures(false)
      })
  }, [token])

  useEffect(() => {
    if (isCheckinPublicPage()) { setInitialLoading(false); return }
    if (!token) { setInitialLoading(false); return }
    let cancelled = false
    getMe()
      .then(res => {
        if (cancelled) return
        setUser(res.data)
        localStorage.setItem('user', JSON.stringify(res.data))
      })
      .catch((err: any) => {
        if (cancelled) return
        const status = err.response?.status
        if (status === 401 || status === 403 || status === 404) {
          localStorage.removeItem('access_token')
          localStorage.removeItem('refresh_token')
          localStorage.removeItem('user')
          setToken(null)
          setUser(null)
        }
      })
      .finally(() => { if (!cancelled) setInitialLoading(false) })
    return () => { cancelled = true; setInitialLoading(false) }
  }, [token])

  const login = useCallback((newToken: string, newRefreshToken: string, newUser: User) => {
    localStorage.setItem('access_token', newToken)
    localStorage.setItem('refresh_token', newRefreshToken)
    localStorage.setItem('user', JSON.stringify(newUser))
    setToken(newToken)
    setUser(newUser)
  }, [])

  const logout = useCallback(async () => {
    try {
      const rf = localStorage.getItem('refresh_token')
      if (rf) {
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('user')
        await logoutUser(rf).catch(() => {})
      }
    } finally {
      localStorage.removeItem('access_token')
      localStorage.removeItem('refresh_token')
      localStorage.removeItem('user')
      setToken(null)
      setUser(null)
    }
  }, [])

  const refreshUser = useCallback(async () => {
    try {
      const res = await getMe()
      setUser(res.data)
      localStorage.setItem('user', JSON.stringify(res.data))
    } catch (err: any) {
      if (err.response && (err.response.status === 401 || err.response.status === 403 || err.response.status === 404)) {
        await logout()
      } else {
        console.error('Failed to refresh user profile:', err)
      }
    }
  }, [logout])

  const isAuthenticated = !!user && !!token
  const isTeacher = user?.role === 'teacher' || user?.role === 'admin'
  const isTA = user?.role === 'ta'
  const isAdmin = user?.role === 'admin'
  const isStaff = isTeacher || isTA || isAdmin
  const isStudent = user?.role === 'student'

  return (
    <AuthContext.Provider value={{
      user, token, setUser,
      login, logout, refreshUser,
      isAuthenticated, isTeacher, isTA, isAdmin, isStaff, isStudent,
      features, loadingFeatures, initialLoading,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
