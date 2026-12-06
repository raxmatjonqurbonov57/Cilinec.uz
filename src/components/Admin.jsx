import { useEffect, useRef, useState } from 'react'
import PatientThreads from './PatientThreads.jsx'

const TOKEN_KEY = 'cilinic-admin-token'
const LOGOUT_KEY = 'cilinic-logout'

// Eski brauzerda saqlangan admin seanslarini bir marta bekor qilamiz.
try {
  const REVOKE_FLAG = 'cilinic-admin-revoked-2'
  if (!localStorage.getItem(REVOKE_FLAG)) {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem('admin-token')
    localStorage.removeItem('cilinic-admin')
    sessionStorage.removeItem(TOKEN_KEY)
    localStorage.setItem(REVOKE_FLAG, '1')
  }
} catch {
  /* brauzer xotirasi yopiq bo‘lsa o‘tkazib yuboramiz */
}

const ROLE_LABELS = { superadmin: 'Superadmin', admin: 'Admin', shifokor: 'Shifokor', owner: 'OWNER' }

const AUDIT_LABELS = {
  login: 'Kirish',
  'login-fail': 'Xato login',
  'owner-login': 'OWNER kirdi',
  'owner-denied': 'OWNER rad etildi',
  signup: 'Yangi so‘rov',
  approve: 'Tasdiqlandi',
  reject: 'Rad etildi',
  role: 'Rol o‘zgardi',
  block: 'Bloklandi',
  unblock: 'Blokdan chiqdi',
  chat: 'Chat xabari',
      'chat-blocked': 'Bloklangan xabar',
    'chat-delete': 'Xabar o‘chirildi',
    'chat-toggle': 'Chat boshqaruvi',
    'chat-clear': 'Chat tozalandi',
    security: 'Xavfsizlik',
    logout: 'Chiqish',
    booking: 'Bron',
  }
const ROLE_HINTS = {
  superadmin: 'Shifokorlar + foydalanuvchilar va rollar',
  admin: 'Shifokorlarni qo‘shish va o‘chirish',
  shifokor: 'Faqat ko‘rish',
}

const ROLE_ORDER = ['superadmin', 'admin', 'shifokor']
const ROLE_STEPS = {
  superadmin: 'Email tasdiqlash + kuchli parol (10+)',
  admin: 'Ikki parol (8+ belgi)',
  shifokor: 'Bitta oddiy parol (6+ belgi)',
}
const PASSWORD_MIN = { superadmin: 10, admin: 8, shifokor: 6 }

const initialsOf = (name) => {
  const parts = String(name ?? '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase()
}

const aiLabel = (check) => {
  if (check.verdict === 'ok') return 'toza'
  if (check.verdict === 'suspect') return `shubhali — ${check.reason}`
  if (check.verdict === 'bootstrap') return 'birinchi superadmin (tekshiruvsiz)'
  return `tekshirilmagan — ${check.reason}`
}

function EmailSetup({ token }) {
  const [state, setState] = useState({ loading: true, ready: false, user: '' })
  const [open, setOpen] = useState(false)
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState({ message: '', error: false })

  useEffect(() => {
    let active = true

    fetch('/api/admin/email', { headers: token ? { 'x-admin-token': token } : {} })
      .then((response) => response.json())
      .then((data) => {
        if (active) setState({ loading: false, ready: Boolean(data?.ready), user: data?.user || '' })
      })
      .catch(() => {
        if (active) setState({ loading: false, ready: false, user: '' })
      })

    return () => {
      active = false
    }
  }, [token])

  const onSave = async (event) => {
    event.preventDefault()

    if (!pass.trim()) {
      setNote({ message: 'Gmail app parolni kiriting.', error: true })
      return
    }

    setBusy(true)
    setNote({ message: 'Gmail bilan tekshirilmoqda…', error: false })

    try {
      const response = await fetch('/api/admin/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { 'x-admin-token': token } : {}) },
        body: JSON.stringify({ pass: pass.trim() }),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setNote({ message: data?.error || 'Saqlab bo‘lmadi.', error: true })
        return
      }

      setState({ loading: false, ready: true, user: data?.user || state.user })
      setPass('')
      setOpen(false)
      setNote({ message: 'Email tayyor — tasdiqlash kodi to‘g‘ridan-to‘g‘ri Gmail’ga yuboriladi.', error: false })
    } catch {
      setNote({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-smtp">
      <p className={`admin-smtp-state${state.ready ? ' is-ready' : ''}`}>
        <span>
          {state.loading
            ? 'Tekshirilmoqda…'
            : state.ready
              ? `Tayyor: ${state.user || 'SMTP'} orqali yuboriladi`
              : 'Sozlanmagan — kod emailga ketmaydi'}
        </span>
        {state.ready && !open && (
          <button
            type="button"
            className="admin-switch"
            onClick={() => {
              setOpen(true)
              setNote({ message: '', error: false })
            }}
          >
            O‘zgartirish
          </button>
        )}
      </p>

      {(open || !state.ready) && !state.loading && (
        <form className="admin-smtp-form" onSubmit={onSave}>
          <div className="admin-field">
            <label htmlFor="smtpPass">Gmail app parol</label>
            <input
              id="smtpPass"
              name="smtpPass"
              type="password"
              autoComplete="off"
              value={pass}
              onChange={(event) => setPass(event.target.value)}
              placeholder="16 belgili app password"
              required
            />
            <small className="admin-field-hint">
              Google Account → Xavfsizlik → 2 bosqichli tasdiqlash (yoqilgan bo‘lsin) → App passwords → yangi parol.
              Parol shu kompyuterdagi .env fayliga yoziladi va Gmail orqali darhol tekshiriladi.
            </small>
          </div>
          <div>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? 'Tekshirilmoqda…' : 'Saqlash va tekshirish'}
            </button>
          </div>
        </form>
      )}

      {note.message && <p className={`admin-note${note.error ? ' error' : ''}`}>{note.message}</p>}
    </div>
  )
}

function GeminiSetup({ token }) {
  const [state, setState] = useState({ loading: true, ready: false, model: '', keyHint: '' })
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState({ message: '', error: false })

  useEffect(() => {
    let active = true

    fetch('/api/admin/gemini', { headers: token ? { 'x-admin-token': token } : {} })
      .then((response) => response.json())
      .then((data) => {
        if (active)
          setState({
            loading: false,
            ready: Boolean(data?.ready),
            model: data?.model || '',
            keyHint: data?.keyHint || '',
          })
      })
      .catch(() => {
        if (active) setState({ loading: false, ready: false, model: '', keyHint: '' })
      })

    return () => {
      active = false
    }
  }, [token])

  const onSave = async (event) => {
    event.preventDefault()

    if (!key.trim()) {
      setNote({ message: 'Gemini API kalitni kiriting.', error: true })
      return
    }

    setBusy(true)
    setNote({ message: 'Google bilan tekshirilmoqda…', error: false })

    try {
      const response = await fetch('/api/admin/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { 'x-admin-token': token } : {}) },
        body: JSON.stringify({ key: key.trim() }),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setNote({ message: data?.error || 'Saqlab bo‘lmadi.', error: true })
        return
      }

      setState((prev) => ({ ...prev, loading: false, ready: true, model: data?.model || prev.model }))
      setKey('')
      setOpen(false)
      setNote({ message: 'Gemini tayyor — maslahatchi endi AI orqali javob beradi.', error: false })
    } catch {
      setNote({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="admin-smtp">
      <p className={`admin-smtp-state${state.ready ? ' is-ready' : ''}`}>
        <span>
          {state.loading
            ? 'Tekshirilmoqda…'
            : state.ready
              ? `Tayyor: ${state.model || 'Gemini'}${state.keyHint ? ` · ${state.keyHint}` : ''}`
              : 'Sozlanmagan — maslahatchi ichki qoidalar bo‘yicha javob beradi'}
        </span>
        {state.ready && !open && (
          <button
            type="button"
            className="admin-switch"
            onClick={() => {
              setOpen(true)
              setNote({ message: '', error: false })
            }}
          >
            O‘zgartirish
          </button>
        )}
      </p>

      {(open || !state.ready) && !state.loading && (
        <form className="admin-smtp-form" onSubmit={onSave}>
          <div className="admin-field">
            <label htmlFor="geminiKey">Gemini API kalit</label>
            <input
              id="geminiKey"
              name="geminiKey"
              type="password"
              autoComplete="off"
              spellCheck="false"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder="AIza…"
              required
            />
            <small className="admin-field-hint">
              aistudio.google.com/apikey → “Create API key” → kalitni nusxalab shu yerga qo‘ying. Kalit shu
              kompyuterdagi .env fayliga yoziladi va Google orqali darhol tekshiriladi.
            </small>
          </div>
          <div>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? 'Tekshirilmoqda…' : 'Saqlash va tekshirish'}
            </button>
          </div>
        </form>
      )}

      {note.message && <p className={`admin-note${note.error ? ' error' : ''}`}>{note.message}</p>}
    </div>
  )
}

export default function Admin() {
  // “Yangi akkaunt ochish” — alohida sahifa: /admin/yangi-akkaunt
  const createPage = window.location.pathname.replace(/\/+$/, '') === '/admin/yangi-akkaunt'
  // Yashirin OWNER kirish sahifasi: /admin/owner — avtomatik kirish o‘chirilgan bo‘ladi
  const ownerPage = window.location.pathname.replace(/\/+$/, '') === '/admin/owner'

  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '')
  const [me, setMe] = useState(null)
  const [checking, setChecking] = useState(Boolean(token))
  const [needsSetup, setNeedsSetup] = useState(false)
  const [mode, setMode] = useState(createPage ? 'register' : 'login')
  // OWNER sahifasida faqat login formasi ko‘rinadi
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState({ message: '', error: false })
  const [devCode, setDevCode] = useState('')
  const [aiChat, setAiChat] = useState([])
  const [aiDraft, setAiDraft] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [blockedContact, setBlockedContact] = useState(null)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [role, setRole] = useState('superadmin')
  const [secondPassword, setSecondPassword] = useState('')
  const [ownerSecret, setOwnerSecret] = useState('')
  const [showOwnerSecret, setShowOwnerSecret] = useState(false)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sending, setSending] = useState(false)
  const [showSecond, setShowSecond] = useState(false)

  const [doctors, setDoctors] = useState([])
  const [loadingDoctors, setLoadingDoctors] = useState(true)
  const [form, setForm] = useState({ name: '', role: '', text: '' })

  const [users, setUsers] = useState([])
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [requests, setRequests] = useState([])
  const [messages, setMessages] = useState([])
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [showMessages, setShowMessages] = useState(false)
  const [blockedLog, setBlockedLog] = useState([])
  const [securityEvents, setSecurityEvents] = useState([])
  const [auditEvents, setAuditEvents] = useState([])
  const [loadingAudit, setLoadingAudit] = useState(false)
  const [chatEnabled, setChatEnabled] = useState(true)
  const [chatMessages, setChatMessages] = useState([])
  const [chatText, setChatText] = useState('')
  const [loadingChat, setLoadingChat] = useState(false)
  const [sendingChat, setSendingChat] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [editingText, setEditingText] = useState('')
  const chatListRef = useRef(null)

  const canManageDoctors = me?.role === 'superadmin' || me?.role === 'admin' || me?.role === 'owner'
  const isSuperadmin = me?.role === 'superadmin' || me?.role === 'owner'
  const activeUsers = users.filter((user) => user.status === 'active')
  const blockedUsers = users.filter((user) => user.status === 'blocked')

  const loadDoctors = async () => {
    try {
      const response = await fetch('/api/doctors')
      const data = await response.json()
      setDoctors(Array.isArray(data.doctors) ? data.doctors : [])
    } catch {
      setStatus({ message: 'Shifokorlar ro‘yxatini yuklab bo‘lmadi.', error: true })
    } finally {
      setLoadingDoctors(false)
    }
  }

  const loadModeration = async () => {
    try {
      const response = await fetch('/api/admin/moderation', {
        headers: { 'x-admin-token': sessionStorage.getItem(TOKEN_KEY) || '' },
      })
      if (!response.ok) return
      const data = await response.json()
      setBlockedLog(Array.isArray(data.events) ? data.events : [])
    } catch {
      /* jim */
    }
  }

  const loadAuditLog = async () => {
    setLoadingAudit(true)
    try {
      const response = await fetch('/api/admin/audit', {
        headers: { 'x-admin-token': sessionStorage.getItem(TOKEN_KEY) || '' },
      })
      if (!response.ok) return
      const data = await response.json()
      setAuditEvents(Array.isArray(data.events) ? data.events : [])
    } catch {
      /* jim */
    } finally {
      setLoadingAudit(false)
    }
  }

  const loadUsers = async () => {
    setLoadingUsers(true)
    try {
      const response = await fetch('/api/admin/users', {
        headers: { 'x-admin-token': sessionStorage.getItem(TOKEN_KEY) || '' },
      })
      if (!response.ok) return
      const data = await response.json()
      setUsers(Array.isArray(data.users) ? data.users : [])
    } catch {
      /* jim */
    } finally {
      setLoadingUsers(false)
    }
  }

  // Lokal kompyuterda login formasi ko‘rinmaydi: server superadmin nomidan seans beradi
  const autoLogin = async () => {
    try {
      const response = await fetch('/api/admin/auto', { method: 'POST' })
      if (!response.ok) return false
      const data = await response.json().catch(() => null)
      if (!data?.token) return false
      sessionStorage.setItem(TOKEN_KEY, data.token)
      localStorage.removeItem('cilinic-owner-mode')
      setToken(data.token)
      setMe(data.user)
      return true
    } catch {
      return false
    }
  }

  const loadRequests = async () => {
    try {
      const response = await fetch('/api/admin/requests', {
        headers: { 'x-admin-token': sessionStorage.getItem(TOKEN_KEY) || '' },
      })
      if (!response.ok) return
      const data = await response.json()
      setRequests(Array.isArray(data.requests) ? data.requests : [])
    } catch {
      /* jim */
    }
  }

  const loadChat = async () => {
    setLoadingChat(true)
    try {
      const response = await fetch('/api/admin/chat', {
        headers: { 'x-admin-token': sessionStorage.getItem(TOKEN_KEY) || '' },
      })
      if (!response.ok) return
      const data = await response.json()
      setChatEnabled(data.enabled !== false)
      setChatMessages(Array.isArray(data.messages) ? data.messages : [])
    } catch {
      /* jim */
    } finally {
      setLoadingChat(false)
    }
  }

  const onToggleChat = async (enabled) => {
    setBusy(true)
    try {
      const response = await fetch('/api/admin/chat/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': sessionStorage.getItem(TOKEN_KEY) || '' },
        body: JSON.stringify({ enabled }),
      })
      const data = await response.json().catch(() => null)
      if (response.ok && typeof data?.enabled === 'boolean') setChatEnabled(data.enabled)
      setStatus({ message: data?.enabled ? 'Chat yoqildi.' : 'Chat to‘xtatildi.', error: !response.ok })
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const onClearChat = async () => {
    if (!window.confirm('Barcha chat xabarlari o‘chirilsinmi?')) return
    setBusy(true)
    try {
      const response = await fetch('/api/admin/chat/clear', {
        method: 'POST',
        headers: { 'x-admin-token': sessionStorage.getItem(TOKEN_KEY) || '' },
      })
      if (response.ok) {
        setChatMessages([])
        setStatus({ message: 'Chat tozalandi.', error: false })
      }
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const onSendChat = async (event) => {
    event.preventDefault()
    const text = chatText.trim()
    if (!text) return

    setSendingChat(true)
    try {
      const response = await fetch('/api/admin/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ text }),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setStatus({ message: data?.error || 'Xabar yuborilmadi.', error: true })
        return
      }

      setChatText('')
      setChatMessages((current) => [...current, data.message].slice(-100))
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setSendingChat(false)
    }
  }

  const onStartEdit = (message) => {
    setEditingId(message.id)
    setEditingText(message.text)
  }

  const onCancelEdit = () => {
    setEditingId('')
    setEditingText('')
  }

  const onSaveEdit = async (event) => {
    event.preventDefault()
    const text = editingText.trim()
    if (!text) return

    setSendingChat(true)
    try {
      const response = await fetch(`/api/admin/chat/${editingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ text }),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setStatus({ message: data?.error || 'Tahrirlab bo‘lmadi.', error: true })
        return
      }

      setChatMessages((current) => current.map((item) => (item.id === data.message.id ? data.message : item)))
      onCancelEdit()
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setSendingChat(false)
    }
  }

  const onDeleteChat = async (message) => {
    if (!window.confirm('Bu xabar o‘chirilsinmi?')) return

    try {
      const response = await fetch(`/api/admin/chat/${message.id}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': token },
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setStatus({ message: data?.error || 'O‘chirib bo‘lmadi.', error: true })
        return
      }

      setChatMessages((current) => current.filter((item) => item.id !== message.id))
      if (editingId === message.id) onCancelEdit()
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    }
  }

  const loadMessages = async () => {
    setLoadingMessages(true)
    try {
      const response = await fetch('/api/admin/messages', {
        headers: { 'x-admin-token': sessionStorage.getItem(TOKEN_KEY) || '' },
      })
      if (!response.ok) return
      const data = await response.json()
      setMessages(Array.isArray(data.messages) ? data.messages : [])
    } catch {
      /* jim */
    } finally {
      setLoadingMessages(false)
    }
  }

  const onRemoveMessage = async (message) => {
    setBusy(true)
    try {
      const response = await fetch(`/api/admin/messages/${message.id}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': token },
      })
      if (!response.ok) {
        setStatus({ message: 'Xabarni o‘chirib bo‘lmadi.', error: true })
        return
      }
      setMessages((current) => current.filter((item) => item.id !== message.id))
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const onApproveRequest = async (request) => {
    setBusy(true)
    try {
      const response = await fetch(`/api/admin/requests/${request.id}/approve`, {
        method: 'POST',
        headers: { 'x-admin-token': token },
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setStatus({ message: data?.error || 'Tasdiqlab bo‘lmadi.', error: true })
        return
      }

      setRequests((current) => current.filter((item) => item.id !== request.id))
      setStatus({
        message: `${request.username} tasdiqlandi — endi ${ROLE_LABELS[request.role]} sifatida kira oladi.`,
        error: false,
      })
      loadUsers()
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const onRejectRequest = async (request) => {
    setBusy(true)
    try {
      const response = await fetch(`/api/admin/requests/${request.id}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': token },
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setStatus({ message: data?.error || 'Rad etib bo‘lmadi.', error: true })
        return
      }

      setRequests((current) => current.filter((item) => item.id !== request.id))
      setStatus({ message: `${request.username} so‘rovi rad etildi.`, error: false })
      loadUsers()
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    fetch('/api/admin/status')
      .then((response) => response.json())
      .then((data) => {
        // Sozlash faqat bazada birorta akkaunt bo‘lmasa kerak. Aks holda login ko‘rinadi.
        if (!ownerPage && !data.hasUsers) {
          setNeedsSetup(true)
          setMode('register')
        } else {
          setRole('shifokor')
          setMode('login')
        }
      })
      .catch(() => {})

    // OWNER sahifasida va chiqqandan keyin avtomatik kirish yo‘q — faqat login/parol
    const loggedOut = localStorage.getItem(LOGOUT_KEY) === '1'
    if (!sessionStorage.getItem(TOKEN_KEY) && !ownerPage && !loggedOut) autoLogin()
  }, [ownerPage])

  useEffect(() => {
    if (!token) {
      setMe(null)
      setChecking(false)
      return
    }

    let active = true
    setChecking(true)

    fetch('/api/admin/me', { headers: { 'x-admin-token': token } })
      .then(async (response) => {
        const data = await response.json().catch(() => null)
        if (!response.ok) throw new Error('unauthorized')
        if (active) setMe(data.user)
      })
      .catch(async () => {
        if (!active) return
        // Seans eskirgan bo‘lsa tiklaymiz — OWNER sahifasida va chiqqandan keyin emas
        const restored = ownerPage || localStorage.getItem(LOGOUT_KEY) === '1' ? false : await autoLogin()
        if (!restored) {
          sessionStorage.removeItem(TOKEN_KEY)
          setToken('')
          setMe(null)
        }
      })
      .finally(() => {
        if (active) setChecking(false)
      })

    return () => {
      active = false
    }
  }, [token])

  useEffect(() => {
    loadDoctors()
  }, [])

  useEffect(() => {
    if (createPage) {
      setMode('register')
      setShowSecond(false)
    }
  }, [createPage])

  useEffect(() => {
    if (!canManageDoctors) return
    loadMessages()
    const timer = setInterval(loadMessages, 20000)
    return () => clearInterval(timer)
  }, [canManageDoctors])

  useEffect(() => {
    if (!me) return
    loadChat()
    const timer = setInterval(loadChat, 5000)
    return () => clearInterval(timer)
  }, [me])

  // Yangi xabar kelganda chat oxiriga tushamiz
  useEffect(() => {
    const list = chatListRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [chatMessages.length])

  useEffect(() => {
    if (isSuperadmin) loadUsers()
  }, [isSuperadmin])

  // Yangi so‘rovlar va bloklangan xabarlar: superadmin paneli har 15 soniyada tekshiradi
  useEffect(() => {
    if (!isSuperadmin) {
      setRequests([])
      setBlockedLog([])
      return
    }

    loadRequests()
    loadModeration()
    const timer = setInterval(() => {
      loadRequests()
      loadModeration()
    }, 15000)
    return () => clearInterval(timer)
  }, [isSuperadmin])

  // To‘liq jurnal faqat OWNER uchun
  useEffect(() => {
    if (me?.role === 'owner') loadAuditLog()
  }, [me?.role])

  // Xavfsizlik hodisalari OWNER uchun
  useEffect(() => {
    if (me?.role !== 'owner') {
      setSecurityEvents([])
      return
    }
    loadAuditLog()
  }, [me?.role])

  // Chiqish: token serverda bekor qilinadi, seans va OWNER rejimi tozalanadi.
  // Chiqqandan keyin lokal avtomatik kirish qayta ishlamaydi — login formasi chiqadi.
  const logout = async () => {
    const current = sessionStorage.getItem(TOKEN_KEY)

    try {
      if (current) {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { 'x-admin-token': current },
        })
      }
    } catch {
      /* server javob bermasa ham lokal seans tozalanadi */
    }

    sessionStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem('cilinic-owner-mode')
    localStorage.setItem(LOGOUT_KEY, '1')
    setToken('')
    setMe(null)
    setShowMessages(false)
    setStatus({ message: 'Tizimdan chiqdingiz.', error: false })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const onSubmitAuth = async (event) => {
    event.preventDefault()
    const chosenRole = needsSetup ? 'superadmin' : role

    if (mode === 'register') {
      if (password !== confirm) {
        setStatus({ message: 'Parollar bir xil emas.', error: true })
        return
      }
      if (password.length < PASSWORD_MIN[chosenRole]) {
        setStatus({
          message: `Bu rol uchun parol kamida ${PASSWORD_MIN[chosenRole]} belgi bo‘lsin.`,
          error: true,
        })
        return
      }
      if (chosenRole === 'admin' && secondPassword.length < 8) {
        setStatus({ message: 'Admin uchun ikkinchi parol kamida 8 belgi bo‘lsin.', error: true })
        return
      }
      if (chosenRole === 'superadmin' && !email.trim()) {
        setStatus({ message: 'Superadmin uchun email kiriting.', error: true })
        return
      }
      if (chosenRole === 'superadmin' && (needsSetup || me) && !code.trim()) {
        setStatus({ message: 'Superadmin uchun tasdiqlash kodi kerak.', error: true })
        return
      }
    }

    setBusy(true)

    try {
      const body =
        mode === 'register'
          ? { username, password, role: chosenRole, secondPassword, email: email.trim(), code: code.trim() }
          : { username, password, secret: ownerSecret, ...(secondPassword ? { secondPassword } : {}) }

      const response = await fetch(mode === 'register' ? '/api/admin/register' : '/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { 'x-admin-token': token } : {}) },
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok || (!data?.token && !data?.user)) {
        if (data?.needsSecond) setShowSecond(true)
        if (data?.needsOwnerSecret) setShowOwnerSecret(true)
        setBlockedContact(data?.blocked ? { contact: data.contact, label: data.contactLabel } : null)
        setStatus({ message: data?.error || 'Amal bajarilmadi.', error: true })
        return
      }

      setBlockedContact(null)

      // Yangi akkaunt joriy seansni almashtirmaydi
      if (!data.token) {
        setUsername('')
        setPassword('')
        setConfirm('')
        setSecondPassword('')
        setEmail('')
        setCode('')
        setDevCode('')
        setMode('login')
        setStatus({
          message: data.pending
            ? `So‘rov yuborildi (${data.user.username}). Superadmin “Ruxsat berish” tugmasini bosgach, shu login/parol bilan kirasiz.`
            : `${data.user.username} akkaunti ochildi.`,
          error: false,
        })
        if (isSuperadmin) {
          loadUsers()
          loadRequests()
        }
        if (createPage && !data.pending) window.location.href = '/admin'
        return
      }

      sessionStorage.setItem(TOKEN_KEY, data.token)
      localStorage.removeItem(LOGOUT_KEY)
      // OWNER rejimi: devtools himoyasi va tashqi cheklovlar o‘chadi
      if (data.user.role === 'owner') localStorage.setItem('cilinic-owner-mode', '1')
      else localStorage.removeItem('cilinic-owner-mode')
      setToken(data.token)
      setMe(data.user)
      setMode('login')
      setUsername('')
      setPassword('')
      setConfirm('')
      setSecondPassword('')
      setEmail('')
      setCode('')
      setShowSecond(false)
      setNeedsSetup(false)
      setStatus({
        message: `Xush kelibsiz, ${data.user.username}. Rol: ${ROLE_LABELS[data.user.role]}.`,
        error: false,
      })

      if (createPage) {
        window.location.href = '/admin'
        return
      }
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const onSendCode = async () => {
    if (!email.trim()) {
      setStatus({ message: 'Avval emailni kiriting.', error: true })
      return
    }

    setSending(true)

    try {
      const response = await fetch('/api/admin/verify/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { 'x-admin-token': token } : {}) },
        body: JSON.stringify({ email: email.trim() }),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setDevCode('')
        setStatus({ message: data?.error || 'Kod yuborilmadi.', error: true })
        return
      }

      if (data.delivery === 'console') {
        setDevCode(String(data.devCode ?? ''))
        setStatus({
          message: 'SMTP hali sozlanmagan — kod emailga emas, pastda ko‘rsatildi.',
          error: false,
        })
        return
      }

      setDevCode('')
      setStatus({ message: `${data.email} manziliga tasdiqlash kodi yuborildi.`, error: false })
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setSending(false)
    }
  }

  const onChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  const onAddDoctor = async (event) => {
    event.preventDefault()
    setBusy(true)

    try {
      const response = await fetch('/api/admin/doctors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify(form),
      })
      const data = await response.json().catch(() => null)

      if (response.status === 401) {
        logout()
        return
      }
      if (response.status === 403) {
        setStatus({ message: 'Bu amal uchun ruxsat yo‘q.', error: true })
        return
      }
      if (!response.ok || !data?.doctor) {
        setStatus({ message: data?.error || 'Shifokorni qo‘shib bo‘lmadi.', error: true })
        return
      }

      setDoctors((current) => [...current, data.doctor])
      setForm({ name: '', role: '', text: '' })
      setStatus({ message: `${data.doctor.name} ro‘yxatga qo‘shildi.`, error: false })
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const onRemoveDoctor = async (doctor) => {
    if (!window.confirm(`${doctor.name} ro‘yxatdan o‘chirilsinmi?`)) return
    setBusy(true)

    try {
      const response = await fetch(`/api/admin/doctors/${doctor.id}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': token },
      })

      if (response.status === 403) {
        setStatus({ message: 'Bu amal uchun ruxsat yo‘q.', error: true })
        return
      }
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        setStatus({ message: data?.error || 'O‘chirib bo‘lmadi.', error: true })
        return
      }

      setDoctors((current) => current.filter((item) => item.id !== doctor.id))
      setStatus({ message: `${doctor.name} o‘chirildi.`, error: false })
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const onChangeRole = async (user, nextRole) => {
    let second = ''

    if (nextRole === 'admin' && !user.hasSecondPassword) {
      const value = window.prompt('Admin uchun ikkinchi parol (kamida 8 belgi):', '')
      if (value === null) return
      if (value.trim().length < 8) {
        setStatus({ message: 'Ikkinchi parol kamida 8 belgi bo‘lsin.', error: true })
        return
      }
      second = value
    }

    setBusy(true)

    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ role: nextRole, secondPassword: second }),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setStatus({ message: data?.error || 'Rolni o‘zgartirib bo‘lmadi.', error: true })
        return
      }

      setUsers((current) => current.map((item) => (item.id === data.user.id ? data.user : item)))
      setStatus({ message: `${data.user.username}: rol — ${ROLE_LABELS[data.user.role]}.`, error: false })
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const onRemoveUser = async (user) => {
    if (!window.confirm(`${user.username} bloklansinmi? U panelga kira olmaydi va "sizni bloklashdi" xabarini ko‘radi.`)) {
      return
    }
    setBusy(true)

    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': token },
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setStatus({ message: data?.error || 'Bloklab bo‘lmadi.', error: true })
        return
      }

      setUsers((current) => current.map((item) => (item.id === user.id ? data.user : item)))
      setStatus({ message: `${user.username} bloklandi.`, error: false })
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const onUnblockUser = async (user) => {
    setBusy(true)

    try {
      const response = await fetch(`/api/admin/users/${user.id}/unblock`, {
        method: 'POST',
        headers: { 'x-admin-token': token },
      })
      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setStatus({ message: data?.error || 'Blokdan chiqarib bo‘lmadi.', error: true })
        return
      }

      setUsers((current) => current.map((item) => (item.id === user.id ? data.user : item)))
      setStatus({ message: `${user.username} blokdan chiqarildi.`, error: false })
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q.', error: true })
    } finally {
      setBusy(false)
    }
  }

  const sendAi = async () => {
    const text = aiDraft.trim()
    if (!text || aiBusy) return
    const next = [...aiChat, { role: 'user', text }]
    setAiChat(next)
    setAiDraft('')
    setAiBusy(true)
    try {
      const response = await fetch('/api/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ messages: next }),
      })
      const data = await response.json().catch(() => null)
      setAiChat((prev) => [
        ...prev,
        { role: 'assistant', text: data?.reply || data?.error || 'Javob kelmadi — qayta urinib ko‘ring.' },
      ])
    } catch {
      setAiChat((prev) => [...prev, { role: 'assistant', text: 'Server bilan aloqa yo‘q.' }])
    } finally {
      setAiBusy(false)
    }
  }

  const authTitle = mode === 'login' ? 'Login' : needsSetup ? 'Superadmin yarating' : 'Yangi akkaunt ochish'
  const activeRole = needsSetup ? 'superadmin' : role
  const authSub =
    mode === 'login'
      ? 'Login va parol bilan kiring. Admin akkauntda ikkinchi parol ham so‘raladi.'
      : needsSetup
        ? 'Bazada hali akkaunt yo‘q. Birinchi akkaunt superadmin bo‘ladi: email tasdiqlash + kuchli parol.'
        : me
          ? 'Rolni tanlang — qiyinlik shunga qarab o‘zgaradi.'
          : 'So‘rov yuboriladi. Superadmin tasdiqlagach, shu login va parol bilan kira olasiz.'

  return (
    <div className="admin-page">
      <div className="admin-wrap">
        <div className="admin-head">
          <div>
            <p className="eyebrow">Cilenic.uz</p>
            <h1>{createPage ? 'Yangi akkaunt' : 'Admin panel'}</h1>
          </div>
          <div className="admin-row">
            {me && (
              <span className="admin-user">
                <strong>{me.username}</strong>
                <span className={`admin-badge admin-badge--${me.role}`}>{ROLE_LABELS[me.role]}</span>
              </span>
            )}
            {me && canManageDoctors && (
              <div className="admin-msg">
                <button
                  type="button"
                  className="admin-msg-btn"
                  aria-expanded={showMessages}
                  onClick={() => {
                    setShowMessages((open) => !open)
                    if (!showMessages) loadMessages()
                  }}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path
                      d="M6.6 3.5c.5-.5 1.2-.5 1.7 0l2 2c.5.5.5 1.2 0 1.7l-1 1a1.2 1.2 0 0 0-.1 1.4 12 12 0 0 0 4.2 4.2c.5.3 1.1.2 1.4-.1l1-1c.5-.5 1.2-.5 1.7 0l2 2c.5.5.5 1.2 0 1.7l-1.2 1.2c-.7.7-1.7 1-2.7.8-3.4-.8-6.5-2.7-8.8-5S4 10.5 3.2 7.1c-.2-1 .1-2 .8-2.7L5.2 3.2z"
                      fill="currentColor"
                    />
                  </svg>
                  <span>Xabarlar</span>
                  {messages.length + (isSuperadmin ? requests.length + blockedLog.length : 0) > 0 && (
                    <span className="admin-msg-count">
                      {messages.length + (isSuperadmin ? requests.length + blockedLog.length : 0)}
                    </span>
                  )}
                </button>

              </div>
            )}
            {me && !createPage && (
              <a className="admin-msg-btn" href="#bemor-chati">
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path
                    d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"
                    fill="currentColor"
                  />
                </svg>
                <span>Bemor chati</span>
              </a>
            )}
            {me && !createPage && (
              <a className="admin-msg-btn" href="#shifokorlar-chati">
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path
                    d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm3 5h10v2H7V9zm0 4h7v2H7v-2z"
                    fill="currentColor"
                  />
                </svg>
                <span>Chat</span>
              </a>
            )}
            <a className="admin-link" href={createPage ? '/admin' : '/'}>
              {createPage ? 'Panelga qaytish' : 'Saytga qaytish'}
            </a>
            {me && (
              <button type="button" className="admin-switch admin-switch--exit" onClick={logout}>
                Chiqish
              </button>
            )}
          </div>
        </div>

        {!createPage && me && canManageDoctors && showMessages && (
          <div className="admin-card admin-msg-panel">
            <div className="admin-msg-head">
              <strong>Xabarlar</strong>
              <button type="button" className="admin-msg-close" onClick={() => setShowMessages(false)} aria-label="Yopish">
                ×
              </button>
            </div>

            {isSuperadmin && (
              <>
                <h3 className="admin-msg-sub">Akkaunt so‘rovlari ({requests.length})</h3>
                {requests.length === 0 && <p className="admin-empty">Yangi akkaunt so‘rovi yo‘q.</p>}
                <div className="admin-msg-list">
                  {requests.map((request) => (
                    <div className="admin-msg-item" key={request.id}>
                      <strong>{request.username}</strong>
                      <small>
                        {request.email ? `${request.email} · ` : ''}
                        {ROLE_LABELS[request.role]}
                        {request.aiCheck ? ` · AI: ${aiLabel(request.aiCheck)}` : ''}
                      </small>
                      <div className="admin-msg-actions">
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => onApproveRequest(request)}
                          disabled={busy}
                        >
                          Ruxsat berish
                        </button>
                        <button
                          type="button"
                          className="admin-msg-del"
                          onClick={() => onRejectRequest(request)}
                          disabled={busy}
                        >
                          Rad etish
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            <h3 className="admin-msg-sub">Bloklangan xabarlar ({blockedLog.length})</h3>
            {blockedLog.length === 0 && <p className="admin-empty">Hozircha bloklangan xabar yo‘q.</p>}
            <div className="admin-msg-list">
              {blockedLog.slice(0, 8).map((event) => (
                <div className="admin-msg-item" key={event.id}>
                  <strong>{event.username}</strong>
                  <small>
                    {event.reason || 'Nomaqbul xabar'} · {new Date(event.at).toLocaleString()}
                  </small>
                  <p className="admin-msg-text">“{event.detail}”</p>
                </div>
              ))}
            </div>

            {me?.role === 'owner' && (
              <div className="admin-msg-item" style={{ marginBottom: 12 }}>
                <strong>Chat boshqaruvi (OWNER)</strong>
                <small>Holat: {chatEnabled ? 'yoqilgan' : 'to‘xtatilgan'}</small>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button type="button" className="admin-btn admin-btn--secondary" onClick={() => onToggleChat(true)} disabled={busy || chatEnabled}>
                    Chatni yoqish
                  </button>
                  <button type="button" className="admin-btn admin-btn--secondary" onClick={() => onToggleChat(false)} disabled={busy || !chatEnabled}>
                    Chatni to‘xtatish
                  </button>
                  <button type="button" className="admin-btn admin-btn--secondary" onClick={onClearChat} disabled={busy}>
                    Chatni tozalash
                  </button>
                </div>
              </div>
            )}

            {!chatEnabled && (
              <p className="admin-empty">Chat vaqtincha to‘xtatilgan.</p>
            )}

            <h3 className="admin-msg-sub">Chatdagi so‘nggi xabarlar</h3>
            {chatMessages.length === 0 && <p className="admin-empty">Chatda hozircha xabar yo‘q.</p>}
            <div className="admin-msg-list">
              {[...chatMessages]
                .slice(-3)
                .reverse()
                .map((message) => (
                  <div className="admin-msg-item" key={message.id}>
                    <strong>
                      {message.username}{' '}
                      <span className={`admin-badge admin-badge--${message.role}`}>{ROLE_LABELS[message.role]}</span>
                    </strong>
                    <small>{message.text.slice(0, 120)}</small>
                  </div>
                ))}
              {chatMessages.length > 0 && (
                <a className="admin-msg-more" href="#shifokorlar-chati" onClick={() => setShowMessages(false)}>
                  Chatga o‘tish →
                </a>
              )}
            </div>

            <h3 className="admin-msg-sub">Qo‘ng‘iroq so‘rovlari</h3>
            {loadingMessages && <p className="admin-empty">Yuklanmoqda…</p>}
            {!loadingMessages && messages.length === 0 && <p className="admin-empty">Hozircha qo‘ng‘iroq so‘rovi yo‘q.</p>}

            <div className="admin-msg-list">
              {messages.map((message) => (
                <div className="admin-msg-item" key={message.id}>
                  <strong>{message.name}</strong>
                  <a href={`tel:${String(message.phone).replace(/[^\d+]/g, '')}`}>{message.phone}</a>
                  <small>
                    {message.service || 'Yo‘nalish ko‘rsatilmagan'}
                    {message.date ? ` · ${message.date}` : ''} · {new Date(message.createdAt).toLocaleString()}
                  </small>
                  <button
                    type="button"
                    className="admin-msg-del"
                    onClick={() => onRemoveMessage(message)}
                    disabled={busy}
                  >
                    O‘chirish
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {status.message && <p className={`admin-note${status.error ? ' error' : ''}`}>{status.message}</p>}

        {blockedContact && (
          <p className="admin-note error">
            Murojaat qilish:{' '}
            <a href={blockedContact.contact}>{blockedContact.label}</a>
          </p>
        )}

        {checking && !me && <p className="admin-empty">Tekshirilmoqda…</p>}

        {!checking &&
          (createPage ? !me || isSuperadmin : !me || (isSuperadmin && mode === 'register')) && (
          <form className="admin-card admin-form" onSubmit={onSubmitAuth}>
            <h2>{authTitle}</h2>
            <p className="admin-sub">{authSub}</p>

            {mode === 'register' && (
              <div className="admin-field">
                <span className="admin-field-label">Rolni tanlang</span>
                <div className="admin-role-pick">
                  {ROLE_ORDER.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`admin-role-option${activeRole === value ? ' is-active' : ''}`}
                      onClick={() => {
                        setRole(value)
                        setStatus({ message: '', error: false })
                      }}
                      disabled={needsSetup && value !== 'superadmin'}
                    >
                      <strong>{ROLE_LABELS[value]}</strong>
                      <small>{ROLE_STEPS[value]}</small>
                    </button>
                  ))}
                </div>
                {needsSetup ? (
                  <small className="admin-field-hint">Birinchi akkaunt superadmin bo‘ladi va darhol kiradi.</small>
                ) : (
                  !me && (
                    <small className="admin-field-hint">
                      Superadmin bo‘lishni so‘rasangiz, mavjud superadmin “Ruxsat berish” tugmasini bosishi kerak.
                    </small>
                  )
                )}
              </div>
            )}

            <div className="admin-field">
              <label htmlFor="adminUsername">Login</label>
              <input
                id="adminUsername"
                name="username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck="false"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
              />
            </div>

            <div className="admin-field">
              <label htmlFor="adminPassword">Parol</label>
              <input
                id="adminPassword"
                name="password"
                type="password"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                minLength={mode === 'register' ? PASSWORD_MIN[activeRole] : 6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>

            {mode === 'register' && (
              <div className="admin-field">
                <label htmlFor="adminConfirm">Parolni takrorlang</label>
                <input
                  id="adminConfirm"
                  name="confirm"
                  type="password"
                  autoComplete="new-password"
                  minLength={PASSWORD_MIN[activeRole]}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  required
                />
              </div>
            )}

            {mode === 'register' && activeRole === 'admin' && (
              <div className="admin-field">
                <label htmlFor="adminSecond">Ikkinchi parol</label>
                <input
                  id="adminSecond"
                  name="secondPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={secondPassword}
                  onChange={(event) => setSecondPassword(event.target.value)}
                  required
                />
                <small className="admin-field-hint">Kirishda ikkala parol ham so‘raladi.</small>
              </div>
            )}

            {mode === 'register' && activeRole === 'superadmin' && (
              <>
                <div className="admin-field">
                  <label htmlFor="adminEmail">Email</label>
                  <input
                    id="adminEmail"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="ismingiz@email.com"
                    required
                  />
                </div>

                {(needsSetup || me) && (
                <div className="admin-field">
                  <label htmlFor="adminCode">Tasdiqlash kodi</label>
                  <div className="admin-code-row">
                    <input
                      id="adminCode"
                      name="code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      placeholder="6 xonali kod"
                      required
                    />
                    <button type="button" className="admin-btn-code" onClick={onSendCode} disabled={sending || busy}>
                      {sending ? 'Yuborilmoqda…' : 'Kod yuborish'}
                    </button>
                  </div>
                  <small className="admin-field-hint">
                    Kod emailga yuboriladi. SMTP sozlanmagan bo‘lsa pastda ko‘rsatiladi.
                  </small>
                  {devCode && (
                    <div className="admin-devcode">
                      <span>Lokal tasdiqlash kodi</span>
                      <strong>{devCode}</strong>
                      <button type="button" className="admin-btn-code" onClick={() => setCode(devCode)}>
                        Kodni qo‘yish
                      </button>
                    </div>
                  )}
                </div>
                )}
                {!needsSetup && !me && (
                  <small className="admin-field-hint">
                    Tasdiqlash kodi kerak emas — so‘rov mavjud superadminga yuboriladi va u ruxsat bergach kirasiz.
                  </small>
                )}
              </>
            )}

            {mode === 'login' && showSecond && (
              <div className="admin-field">
                <label htmlFor="adminSecondLogin">Ikkinchi parol</label>
                <input
                  id="adminSecondLogin"
                  name="secondPasswordLogin"
                  type="password"
                  autoComplete="current-password"
                  value={secondPassword}
                  onChange={(event) => setSecondPassword(event.target.value)}
                  required
                />
              </div>
            )}

            {mode === 'login' && (showOwnerSecret || username.trim().toLowerCase() === 'owner') && (
              <div className="admin-field">
                <label htmlFor="adminOwnerSecret">OWNER maxfiy kaliti</label>
                <input
                  id="adminOwnerSecret"
                  name="ownerSecret"
                  type="password"
                  autoComplete="off"
                  value={ownerSecret}
                  onChange={(event) => setOwnerSecret(event.target.value)}
                  placeholder="Faqat OWNER biladigan kalit"
                />
                <small className="admin-field-hint">
                  Parolni bilish yetarli emas — bu kalitni hech kimga bermang.
                </small>
              </div>
            )}

            <div>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy
                  ? 'Tekshirilmoqda…'
                  : mode === 'login'
                    ? 'Kirish'
                    : needsSetup
                      ? 'Superadmin yaratish'
                      : me
                        ? 'Akkaunt ochish'
                        : 'So‘rov yuborish'}
              </button>
            </div>

            {!needsSetup && !createPage && !ownerPage && (
              <button
                type="button"
                className="admin-switch"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login')
                  setShowSecond(false)
                  setStatus({ message: '', error: false })
                }}
              >
                {mode === 'login' ? 'Akkaunt so‘rash' : me ? 'Yopish' : 'Akkountim bor — kirish'}
              </button>
            )}

            <p className="admin-login-hint">
              Qiyinlik bosqichlari: shifokor — bitta parol (6+), admin — ikkita parol (8+), superadmin — email kodi +
              kuchli parol (10+). Parollar hash qilib saqlanadi.
            </p>
          </form>
        )}

        {me && !createPage && (
          <>
            <div className="admin-card chat-card" id="shifokorlar-chati">
              <div className="chat-head">
                <div className="chat-title">
                  <span className="chat-logo" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18">
                      <path
                        d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"
                        fill="currentColor"
                      />
                    </svg>
                  </span>
                  <div>
                    <h2>Shifokorlar chati</h2>
                    <p className="chat-sub">Malaka oshirish · barcha xodimlar uchun umumiy suhbat</p>
                  </div>
                </div>
                <span className="chat-count">{chatMessages.length} xabar</span>
              </div>

              <div className="chat-body" ref={chatListRef}>
                {loadingChat && chatMessages.length === 0 && <p className="admin-empty">Yuklanmoqda…</p>}
                {!loadingChat && chatMessages.length === 0 && (
                  <div className="chat-empty">
                    <span className="chat-empty-icon" aria-hidden="true">
                      💬
                    </span>
                    <strong>Hozircha xabar yo‘q</strong>
                    <span>Birinchi bo‘lib yozing — hamkasblaringiz ko‘radi.</span>
                  </div>
                )}

                {chatMessages.map((message) => {
                  const own = message.username === me.username
                  const canManage = own || me.role === 'superadmin'
                  const isEditing = editingId === message.id
                  const avatar = (
                    <span className={`chat-avatar chat-avatar--${message.role}${own ? ' is-self' : ''}`} aria-hidden="true">
                      {initialsOf(message.username)}
                    </span>
                  )

                  return (
                    <div className={`chat-row${own ? ' own' : ''}`} key={message.id}>
                      {!own && avatar}
                      <div className="chat-bubble-wrap">
                        <div className="chat-meta">
                          <strong>{message.username}</strong>
                          <span className={`admin-badge admin-badge--${message.role}`}>{ROLE_LABELS[message.role]}</span>
                          <small>
                            {new Date(message.createdAt).toLocaleTimeString('uz-UZ', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {message.editedAt ? ' · tahrirlangan' : ''}
                          </small>
                        </div>

                        {isEditing ? (
                          <form className="chat-edit" onSubmit={onSaveEdit}>
                            <input
                              value={editingText}
                              onChange={(event) => setEditingText(event.target.value)}
                              maxLength={500}
                              aria-label="Xabarni tahrirlash"
                            />
                            <button className="chat-mini-btn" type="submit" disabled={sendingChat || !editingText.trim()}>
                              Saqlash
                            </button>
                            <button className="chat-mini-btn chat-mini-btn--muted" type="button" onClick={onCancelEdit}>
                              Bekor
                            </button>
                          </form>
                        ) : (
                          <>
                            <div className="chat-bubble">{message.text}</div>
                            {canManage && (
                              <div className="chat-actions">
                                <button type="button" onClick={() => onStartEdit(message)}>
                                  Tahrirlash
                                </button>
                                <button type="button" className="is-danger" onClick={() => onDeleteChat(message)}>
                                  O‘chirish
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                      {own && avatar}
                    </div>
                  )
                })}
              </div>

              <form className="chat-composer" onSubmit={onSendChat}>
                <span className="chat-avatar chat-avatar--self" aria-hidden="true">
                  {initialsOf(me.username)}
                </span>
                <input
                  value={chatText}
                  onChange={(event) => setChatText(event.target.value)}
                  placeholder="Xabar yozing…"
                  maxLength={500}
                  aria-label="Chat xabari"
                />
                <button className="chat-send" type="submit" disabled={sendingChat || !chatText.trim()} aria-label="Yuborish">
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path
                      d="M3.4 20.4l17.4-8.4a1 1 0 0 0 0-1.8L3.4 1.8a1 1 0 0 0-1.4 1.1l1.6 6.5L14 12l-10.4 2.6-1.6 6.5a1 1 0 0 0 1.4 1.3z"
                      fill="currentColor"
                    />
                  </svg>
                </button>
              </form>
            </div>

            {me && <PatientThreads token={token} me={me} />}

            {canManageDoctors ? (
              <form className="admin-card admin-form" onSubmit={onAddDoctor}>
                <h2>Yangi shifokor qo‘shish</h2>
                <p className="admin-sub">Qo‘shilgan shifokor saytdagi “Shifokorlar” bo‘limida darhol ko‘rinadi.</p>
                <div className="admin-field">
                  <label htmlFor="name">Ism-familiya</label>
                  <input
                    id="name"
                    name="name"
                    value={form.name}
                    onChange={onChange}
                    placeholder="Masalan, Aziza Yusupova"
                    required
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="roleInput">Mutaxassislik va tajriba</label>
                  <input
                    id="roleInput"
                    name="role"
                    value={form.role}
                    onChange={onChange}
                    placeholder="Masalan, Kardiolog · 8 yillik tajriba"
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="text">Qisqa tavsif</label>
                  <textarea
                    id="text"
                    name="text"
                    rows="3"
                    value={form.text}
                    onChange={onChange}
                    placeholder="Qaysi kasalliklar bilan ishlaydi"
                  ></textarea>
                </div>
                <div>
                  <button className="btn btn-primary" type="submit" disabled={busy}>
                    {busy ? 'Saqlanmoqda…' : 'Qo‘shish'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="admin-card">
                <h2>Shifokor qo‘shish</h2>
                <p className="admin-sub">
                  Sizning rolingiz — {ROLE_LABELS[me.role]}. Shifokorlarni qo‘shish yoki o‘chirish uchun superadmin
                  yoki admin roli kerak.
                </p>
              </div>
            )}

            <div className="admin-card">
              <h2>Shifokorlar ({doctors.length})</h2>
              <p className="admin-sub">
                {canManageDoctors ? 'Kerak bo‘lmagan shifokorni o‘chirish mumkin.' : 'Siz faqat ko‘rish huquqiga egasiz.'}
              </p>

              {loadingDoctors && <p className="admin-empty">Yuklanmoqda…</p>}
              {!loadingDoctors && doctors.length === 0 && <p className="admin-empty">Ro‘yxat bo‘sh.</p>}

              <div className="admin-list">
                {doctors.map((doctor) => (
                  <div className="admin-item" key={doctor.id}>
                    <div>
                      <strong>{doctor.name}</strong>
                      {doctor.role && <small>{doctor.role}</small>}
                      {doctor.text && <p>{doctor.text}</p>}
                    </div>
                    {canManageDoctors && (
                      <button
                        type="button"
                        className="admin-btn-danger"
                        onClick={() => onRemoveDoctor(doctor)}
                        disabled={busy}
                      >
                        O‘chirish
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="admin-card">
              <h2>AI yordamchi</h2>
              <p className="admin-sub">
                {me.role === 'owner'
                  ? 'OWNER rejimi: AI barcha mavzularda (sayt, kod, boshqaruv, tibbiyot) javob beradi va limitsiz ishlaydi.'
                  : me.role === 'shifokor'
                    ? 'Shifokor rejimi: AI klinik maslahat, simptom tahlili va davolash yondashuvlari bo‘yicha yordam beradi.'
                    : me.role === 'admin'
                      ? 'Admin rejimi: AI bemorlar, navbat, jadval va operatsion vazifalar bo‘yicha yordam beradi.'
                      : 'Superadmin rejimi: AI xodimlar, rollar, xavfsizlik va klinika boshqaruvi bo‘yicha yordam beradi.'}
              </p>
              <div className="admin-ai-feed">
                {aiChat.length === 0 && <p className="admin-empty">Savolingizni yozing — javob rolingizga mos bo‘ladi.</p>}
                {aiChat.map((message, index) => (
                  <div key={index} className={`admin-ai-msg admin-ai-msg--${message.role}`}>
                    {message.text}
                  </div>
                ))}
              </div>
              <div className="admin-ai-row">
                <textarea
                  value={aiDraft}
                  onChange={(event) => setAiDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      sendAi()
                    }
                  }}
                  rows={2}
                  placeholder="Savol yozing… (Enter — yuborish)"
                  aria-label="AI yordamchiga savol"
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={sendAi}
                  disabled={aiBusy || !aiDraft.trim()}
                >
                  {aiBusy ? 'Yuborilmoqda…' : 'Yuborish'}
                </button>
              </div>
            </div>

            {isSuperadmin && (
              <div className="admin-card">
                <h2>Foydalanuvchilar va rollar ({activeUsers.length})</h2>
                <p className="admin-sub">
                  Yangi akkaunt ochish faqat superadmin uchun. Rolni o‘zgartiring: superadmin — hamma narsa, admin —
                  shifokorlar, shifokor — faqat ko‘rish.
                </p>

                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      window.location.href = '/admin/yangi-akkaunt'
                    }}
                    disabled={busy}
                  >
                    Yangi akkaunt ochish
                  </button>
                </div>

                {loadingUsers && <p className="admin-empty">Yuklanmoqda…</p>}

                <div className="admin-list">
                  {activeUsers.map((user) => (
                    <div className="admin-item" key={user.id}>
                      <div>
                        <strong>{user.username}</strong>
                        <small>
                          {user.email ? `${user.email} · ` : ''}
                          {ROLE_HINTS[user.role]}
                        </small>
                      </div>
                      <div className="admin-item-actions">
                        <select
                          value={user.role}
                          onChange={(event) => onChangeRole(user, event.target.value)}
                          disabled={busy || user.username === me.username || user.role === 'owner'}
                          aria-label={`${user.username} roli`}
                        >
                          <option value="superadmin">Superadmin</option>
                          <option value="admin">Admin</option>
                          <option value="shifokor">Shifokor</option>
                        </select>
                        {user.username !== me.username && user.role !== 'owner' && (
                          <button
                            type="button"
                            className="admin-btn-danger"
                            onClick={() => onRemoveUser(user)}
                            disabled={busy}
                          >
                            Bloklash
                          </button>
                        )}
                        {user.role === 'owner' && (
                          <span className="admin-badge admin-badge--owner" title="OWNER himoyalangan">
                            Himoyalangan
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {blockedUsers.length > 0 && (
                  <>
                    <h3 className="admin-msg-sub">Bloklangan akkauntlar ({blockedUsers.length})</h3>
                    <div className="admin-list">
                      {blockedUsers.map((user) => (
                        <div className="admin-item" key={user.id}>
                          <div>
                            <strong>{user.username}</strong>
                            <small>
                              {user.email ? `${user.email} · ` : ''}
                              Bloklangan
                              {user.blockedAt ? ` · ${new Date(user.blockedAt).toLocaleString()}` : ''}
                            </small>
                          </div>
                          <div className="admin-item-actions">
                            <button
                              type="button"
                              className="admin-switch"
                              onClick={() => onUnblockUser(user)}
                              disabled={busy}
                            >
                              Blokdan chiqarish
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                <div className="admin-roles">
                  {Object.entries(ROLE_HINTS).map(([role, hint]) => (
                    <p key={role}>
                      <span className={`admin-badge admin-badge--${role}`}>{ROLE_LABELS[role]}</span> {hint}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {me?.role === 'owner' && (
              <div className="admin-card">
                <h2>Tizim jurnali ({auditEvents.length})</h2>
                <p className="admin-sub">
                  Nimalar bo‘lyapti: kirishlar, akkauntlar, chat, bronlar va bloklangan xabarlar. Bu bo‘lim faqat OWNER
                  uchun ko‘rinadi.
                </p>

                {loadingAudit && auditEvents.length === 0 && <p className="admin-empty">Yuklanmoqda…</p>}

                <div className="admin-audit">
                  {auditEvents.map((event) => (
                    <div className="admin-audit-item" key={event.id}>
                      <span className={`admin-audit-type admin-audit-type--${event.type}`}>
                        {AUDIT_LABELS[event.type] || event.type}
                      </span>
                      <div>
                        <strong>{event.username}</strong>
                        <small>
                          {new Date(event.at).toLocaleString()}
                          {event.reason ? ` · ${event.reason}` : ''}
                        </small>
                        {event.detail && <p>{event.detail}</p>}
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <button type="button" className="admin-switch" onClick={loadAuditLog} disabled={loadingAudit}>
                    Yangilash
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
