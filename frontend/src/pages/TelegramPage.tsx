import { useState, useEffect } from 'react'
import { Send } from 'lucide-react'
import { client } from '../api/client'
import type { TelegramConfig } from '../types'

export default function TelegramPage() {
  const [config, setConfig]     = useState<TelegramConfig | null>(null)
  const [loading, setLoading]   = useState(true)
  const [token, setToken]       = useState('')
  const [username, setUsername] = useState('')
  const [saving, setSaving]     = useState(false)
  const [msg, setMsg]           = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const { data } = await client.get('/telegram/config')
      setConfig(data)
    } catch {
      setConfig(null)
    } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMsg('')
    try {
      await client.post('/telegram/config', { bot_token: token, bot_username: username || null })
      setMsg('✅ تم حفظ إعدادات البوت بنجاح')
      setToken('')
      load()
    } catch (err: any) {
      setMsg('❌ ' + (err.response?.data?.detail || 'حدث خطأ'))
    } finally { setSaving(false) }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">إعدادات تيليجرام</h1>
          <p className="page-subtitle">ربط البوت وإرسال الإشعارات للطلاب وأولياء الأمور</p>
        </div>
      </div>

      <div className="card" style={{ maxWidth: 560 }}>
        <h2 style={{ fontSize: 'var(--font-lg)', fontWeight: 600, marginBottom: 'var(--gap-md)' }}>
          <Send size={18} style={{ display: 'inline', marginInlineEnd: 8 }} />
          إعداد البوت
        </h2>

        {loading ? (
          <div className="loading-center" style={{ minHeight: 100 }}><div className="spinner" /></div>
        ) : config ? (
          <div style={{ marginBottom: 'var(--gap-md)' }}>
            <p className="text-sm text-muted">البوت الحالي</p>
            <p style={{ fontWeight: 600, marginTop: 4 }}>
              {config.bot_username ? `@${config.bot_username}` : '(غير محدد)'}
            </p>
            <p className="text-muted" style={{ marginTop: 4, fontSize: 13 }}>{config.token_masked}</p>
            <span className={`badge ${config.is_active ? 'badge-green' : 'badge-red'}`} style={{ marginTop: 8 }}>
              {config.is_active ? 'نشط' : 'غير نشط'}
            </span>
          </div>
        ) : (
          <p className="text-muted text-sm" style={{ marginBottom: 'var(--gap-md)' }}>
            لم يتم إعداد بوت بعد
          </p>
        )}

        <form onSubmit={saveConfig} className="form-grid">
          <div className="form-group">
            <label className="form-label">Bot Token (من @BotFather)</label>
            <input
              className="form-input"
              type="password"
              placeholder="123456:ABC-DEF..."
              value={token}
              onChange={e => setToken(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">اسم البوت (اختياري)</label>
            <input
              className="form-input"
              placeholder="MyAttendanceBot"
              value={username}
              onChange={e => setUsername(e.target.value)}
            />
          </div>
          {msg && (
            <p style={{ color: msg.startsWith('✅') ? 'var(--color-success)' : 'var(--color-error)', fontSize: 'var(--font-sm)' }}>
              {msg}
            </p>
          )}
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}
          </button>
        </form>
      </div>
    </div>
  )
}
