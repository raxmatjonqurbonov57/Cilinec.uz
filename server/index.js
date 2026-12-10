import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import compression from 'compression'
import express from 'express'
import { chatReply, recommend } from './advisor.js'
import { addChatMessage, clearChatMessages, deleteChatMessage, editChatMessage, isChatEnabled, listChatMessages, setChatEnabled } from './chat.js'
import { screenChatMessage } from './moderation.js'
import { addDoctor, listDoctors, removeDoctor } from './doctors.js'
import { askAi, geminiStatus, saveGeminiKey } from './gemini.js'
import { blockKey, blockedKeyMinutes, keyOf, screenSignup } from './guard-ai.js'
import { PER_MINUTE_LIMIT, consumeAdvisorQuota } from './ratelimit.js'
import { saveSmtpPassword, sendVerificationCode, smtpStatus } from './mailer.js'
import { StoreError, checkDatabase, databaseMissing, usingDatabase } from './store.js'
import { addMessage, bookingWaitSeconds, listMessages, removeMessage } from './messages.js'
import { addAudit, listAudit } from './audit.js'
import { addThreadMessage, createThread, getThread, listThreads } from './threads.js'
import {
  approveUser,
  blockUser,
  checkSecondPassword,
  ensureOwner,
  enforceSingleOwner,
  findUserByUsername,
  getUserById,
  hasSuperadmin,
  hasUsers,
  listPendingUsers,
  listUsers,
  publicUser,
  registerUser,
  rejectUser,
  setUserRole,
  unblockUser,
  verifyUser,
} from './users.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const isProd = process.argv.includes('--prod')
const port = Number(process.env.PORT) || 5174
const TOKEN_TTL = 8 * 60 * 60 * 1000
const CODE_TTL = 10 * 60 * 1000
const CODE_COOLDOWN = 60 * 1000
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i
const tokens = new Map()
const codes = new Map()

// Seanslarni bekor qilish nuqtasi: bundan oldin berilgan barcha tokenlar ishlamaydi.
// Fayl saqlanadi, shuning uchun server qayta ishga tushsa ham eski seanslar tiklanmaydi.
const sessionFile = path.join(root, 'data', 'session.json')
let revokedBefore = 0
try {
  revokedBefore = Number(JSON.parse(fs.readFileSync(sessionFile, 'utf8'))?.revokedBefore) || 0
} catch {
  revokedBefore = 0
}
if (!revokedBefore) {
  revokedBefore = Date.now()
  try {
    fs.mkdirSync(path.dirname(sessionFile), { recursive: true })
    fs.writeFileSync(sessionFile, JSON.stringify({ revokedBefore }), 'utf8')
  } catch (error) {
    console.error('[session]', error.message)
  }
}

const clientIp = (req) => req.ip || req.socket?.remoteAddress || 'unknown'

// --- Kirish urinishlarini cheklash (brute-force himoyasi) ---
const AUTH_WINDOW_MS = 10 * 60 * 1000
const AUTH_MAX_FAILS = 8
const AUTH_MAX_FAILS_PER_IP = 25
const authFails = new Map()

function addAuthFail(key) {
  const now = Date.now()
  const stamps = (authFails.get(key) ?? []).filter((stamp) => now - stamp < AUTH_WINDOW_MS)
  stamps.push(now)
  authFails.set(key, stamps)
  if (authFails.size > 5000) {
    for (const [name, list] of authFails) {
      if (!list.some((stamp) => now - stamp < AUTH_WINDOW_MS)) authFails.delete(name)
    }
  }
}

function authWait(key) {
  const now = Date.now()
  const stamps = (authFails.get(key) ?? []).filter((stamp) => now - stamp < AUTH_WINDOW_MS)
  authFails.set(key, stamps)
  const limit = key.startsWith('ip|') ? AUTH_MAX_FAILS_PER_IP : AUTH_MAX_FAILS
  if (stamps.length < limit) return 0
  return Math.max(1, Math.ceil((AUTH_WINDOW_MS - (now - stamps[0])) / 1000))
}

const clearAuthFails = (key) => authFails.delete(key)

function rejectTooManyAttempts(res, wait) {
  res.setHeader('Retry-After', String(wait))
  const minutes = Math.max(1, Math.ceil(wait / 60))
  res.status(429).json({
    error: `Juda ko‘p noto‘g‘ri urinish. Xavfsizlik uchun ${minutes} daqiqadan keyin qayta urinib ko‘ring.`,
  })
}

const app = express()
app.disable('x-powered-by')
// Render (va boshqa reverse proxy) orqasida haqiqiy IP `x-forwarded-for`da keladi:
// bu bo‘lmasa barcha foydalanuvchilar bitta IP hisoblanib, limitlar erta tugaydi.
app.set('trust proxy', isProd || process.env.TRUST_PROXY === '1' ? 1 : false)
// Javoblar gzip bilan siqiladi: sekin mobil internetda sayt tezroq ochiladi.
app.use(compression())

// Brauzerga faqat kerakli javob sarlavhalari ketadi
app.use((_req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('X-Frame-Options', 'SAMEORIGIN')
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  next()
})

// Ichki fayllar (baza, server kodi, .env, loglar) hech qanday holatda berilmaydi.
// Dev rejimda Vite butun papkani ochib qo‘yadi — shuning uchun bu filtr express darajasida turadi.
const SECRET_PATH_RE =
  /^\/(?!\.well-known\/)(?:\.|server(?:\/|$)|data(?:\/|$)|package(?:-lock)?\.json$|bun\.lock$|vite\.config\.js$|dev\.log$)/i

// Vite “/@fs/...” orqali ham ichki fayllarni berishi mumkin — faqat shu yo‘lni yopamiz.
const SECRET_FS_RE = /\/@fs\/.*(?:[\\/](?:server|data)[\\/]|[\\/]\.env|[\\/]dev\.log)/i

app.use((req, res, next) => {
  let pathname = req.path
  try {
    pathname = decodeURIComponent(pathname)
  } catch {
    res.status(400).json({ error: 'Noto‘g‘ri manzil.' })
    return
  }

  if (SECRET_PATH_RE.test(pathname) || SECRET_FS_RE.test(pathname)) {
    res.status(404).json({ error: 'Topilmadi.' })
    return
  }

  next()
})

app.use(express.json({ limit: '16kb' }))

// AI qoriqchi / WAF: shubhali so‘rovlar bloklanadi va OWNERga yetib boradi
const SUSPICIOUS_PATTERNS = [
  /\.\.\//i,
  /%2e%2e/i,
  /<script/i,
  /javascript:/i,
  /union\s+select/i,
  /select\s+.+\s+from/i,
  /drop\s+table/i,
  /insert\s+into/i,
  /or\s+1\s*=\s*1/i,
  /'\s*or\s*'/i,
  /\bexec\s*\(/i,
  /%3cscript/i,
  /etc\/passwd/i,
]

app.use(async (req, res, next) => {
  const rawTarget = `${req.method} ${req.originalUrl || req.url}`
  let target = rawTarget
  try { target = decodeURIComponent(rawTarget) } catch { /* jim */ }
  if (SUSPICIOUS_PATTERNS.some((pattern) => pattern.test(target) || pattern.test(rawTarget))) {
    try {
      await addAudit('security', {
        username: '—',
        detail: target.slice(0, 300),
        reason: 'Shubhali so‘rov bloklandi',
      })
    } catch {
      /* jim */
    }
    res.status(403).json({ error: 'So‘rov bloklandi.' })
    return
  }
  next()
})

function issueToken(user) {
  for (const [key, session] of tokens) {
    if (session.expires < Date.now()) tokens.delete(key)
  }

  const token = crypto.randomUUID()
  tokens.set(token, {
    userId: user.id,
    username: user.username,
    role: user.role,
    issuedAt: Date.now(),
    expires: Date.now() + TOKEN_TTL,
  })
  return token
}

function isLoopbackRequest(req) {
  const remote = String(req.socket?.remoteAddress ?? '')
  const local = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
  const behindProxy = Boolean(req.headers['x-forwarded-for'] || req.headers['forwarded'])
  return local && !behindProxy
}

// OWNER — superadmin bilan bir xil huquq, ustiga hech qanday limit yo‘q
const hasFullAccess = (role) => role === 'superadmin' || role === 'owner'

function currentSession(req) {
  const token = String(req.get('x-admin-token') ?? '')
  const session = tokens.get(token)
  if (!session) return null

  if (session.expires < Date.now() || session.issuedAt <= revokedBefore) {
    tokens.delete(token)
    return null
  }

  return session
}

async function requireAuth(req, res, next) {
  const session = currentSession(req)
  if (!session) {
    res.status(401).json({ error: 'Ruxsat yo‘q — qaytadan kiring.' })
    return
  }

  const user = await getUserById(session.userId)
  if (!user || user.status !== 'active') {
    res.status(401).json({ error: 'Akkaunt topilmadi yoki tasdiqlanmagan — qaytadan kiring.' })
    return
  }

  // Rol har so‘rovda bazadan olinadi: rol o‘zgarsa seans ham darhol yangilanadi
  req.session = { ...session, username: user.username, role: user.role }
  next()
}

function requireRole(...roles) {
  return (req, res, next) => {
    // OWNER — superadminning barcha huquqlariga ega
    const allowed = roles.includes(req.session.role) || (req.session.role === 'owner' && roles.includes('superadmin'))
    if (!allowed) {
      res.status(403).json({ error: 'Bu amal uchun ruxsat yo‘q.' })
      return
    }
    next()
  }
}

app.get('/api/admin/status', async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ hasUsers: await hasUsers(), needsSuperadmin: !(await hasSuperadmin()) })
})

// Lokal kompyuterda login formasi kerak emas: faol superadmin nomidan seans beriladi.
// Faqat 127.0.0.1/::1 dan, proxy sarlavhalarisiz ishlaydi — deploy qilinganda login talab qolinadi.
app.post('/api/admin/auto', async (req, res) => {
  res.set('Cache-Control', 'no-store')

  if (String(process.env.ADMIN_LOCAL_AUTO_LOGIN ?? 'true').toLowerCase() === 'false') {
    res.status(403).json({ error: 'Avtomatik kirish o‘chirilgan.' })
    return
  }

  const remote = String(req.socket?.remoteAddress ?? '')
  const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1'
  const behindProxy = Boolean(req.headers['x-forwarded-for'] || req.headers['forwarded'])

  if (!isLoopback || behindProxy) {
    res.status(403).json({ error: 'Avtomatik kirish faqat lokal kompyuterda ishlaydi.' })
    return
  }

  const users = await listUsers()
  const superadmin = users.find((user) => user.role === 'superadmin' && user.status === 'active')

  if (!superadmin) {
    res.status(404).json({ error: 'Faol superadmin yo‘q — avval uni yarating.' })
    return
  }

  res.json({ token: issueToken(superadmin), user: superadmin })
})

// Email (SMTP) holati. Birinchi akkaunt yaratilishidan oldin ham ochiq — parol o‘zi qaytmaydi.
app.get('/api/admin/email', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const status = smtpStatus()
  const canSee = !(await hasSuperadmin()) || hasFullAccess(currentSession(req)?.role)
  res.json({ ready: status.ready, host: status.host, user: canSee ? status.user : '' })
})

// Gmail app parolni saqlash + darhol tekshirish (faqat superadmin yoki birinchi sozlashda)
app.post('/api/admin/email', async (req, res) => {
  const bootstrapping = !(await hasSuperadmin())

  if (!bootstrapping && !hasFullAccess(currentSession(req)?.role)) {
    res.status(403).json({ error: 'Faqat superadmin email sozlamalarini o‘zgartira oladi.' })
    return
  }

  const wait = authWait(`smtp|${clientIp(req)}`)
  if (wait) {
    rejectTooManyAttempts(res, wait)
    return
  }
  addAuthFail(`smtp|${clientIp(req)}`)

  try {
    const saved = await saveSmtpPassword(req.body?.pass)
    res.json({ ok: true, user: saved.user, from: saved.from })
  } catch (error) {
    console.error('[mail]', error.message)
    res.status(400).json({ error: error.message })
  }
})

// Gemini AI kaliti holati (kalit o‘zi qaytmaydi)
app.get('/api/admin/gemini', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const status = geminiStatus()
  const canSee = hasFullAccess(currentSession(req)?.role)
  res.json(canSee ? status : { ready: status.ready, model: status.model, keyHint: '' })
})

// Gemini API kalitini saqlash + darhol tekshirish (faqat superadmin)
app.post('/api/admin/gemini', async (req, res) => {
  if (!hasFullAccess(currentSession(req)?.role)) {
    res.status(403).json({ error: 'Faqat superadmin AI kalitini o‘zgartira oladi.' })
    return
  }

  try {
    const saved = await saveGeminiKey(req.body?.key)
    res.json({ ok: true, model: saved.model })
  } catch (error) {
    console.error('[gemini]', error.message)
    res.status(400).json({ error: error.message })
  }
})

// Superadmin uchun emailga tasdiqlash kodi yuborish
app.post('/api/admin/verify/start', async (req, res) => {
  // Kod faqat superadmin yaratish uchun kerak: faol superadmin bo‘lsa, faqat u so‘ray oladi
  if ((await hasSuperadmin()) && !hasFullAccess(currentSession(req)?.role)) {
    res.status(403).json({ error: 'Kod yuborish uchun superadmin sifatida kiring.' })
    return
  }

  const ipKey = `verify|${clientIp(req)}`
  const wait = authWait(ipKey)
  if (wait) {
    rejectTooManyAttempts(res, wait)
    return
  }
  addAuthFail(ipKey)

  const email = String(req.body?.email ?? '').trim().toLowerCase()

  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'To‘g‘ri email kiriting.' })
    return
  }

  for (const [key, entry] of codes) {
    if (entry.expires < Date.now()) codes.delete(key)
  }

  const pending = codes.get(email)
  if (pending && Date.now() - pending.sentAt < CODE_COOLDOWN) {
    res.status(429).json({ error: 'Kod yaqinda yuborildi — 1 daqiqadan so‘ng qayta urinib ko‘ring.' })
    return
  }

  const code = String(crypto.randomInt(100000, 1000000))
  codes.set(email, { code, tries: 0, sentAt: Date.now(), expires: Date.now() + CODE_TTL })

  try {
    const delivery = await sendVerificationCode(email, code)
    res.json({ ok: true, email, delivery, devCode: delivery === 'console' ? code : undefined })
  } catch (error) {
    codes.delete(email)
    console.error('[mail]', error.message)
    res.status(502).json({ error: `Email yuborilmadi: ${error.message}` })
  }
})

app.post('/api/admin/register', async (req, res) => {
  const body = req.body ?? {}
  // Birinchi superadmin: faqat bazada birorta akkaunt bo‘lmasa ruxsat so‘ralmaydi.
  // Owner mavjud bo‘lsa, yangi superadminni faqat u (yoki superadmin) ochadi.
  const bootstrapping = !(await hasUsers())
  const session = currentSession(req)

  const requestedRole = String(body.role ?? '').trim() || 'shifokor'

  // Birinchi superadmin (bootstrap) darhol yaratiladi. Keyin:
  //  - tashqaridan faqat shifokor/admin uchun so‘rov yuboriladi (superadmin emas),
  //  - superadmin esa o‘zi superadmin/admin akkauntini qo‘sha oladi,
  //  - har qanday superadmin/admin akkaunti mavjud superadmin ruxsat bergandan keyin ishlaydi.
  if (bootstrapping) {
    if (String(body.role ?? '').trim() && String(body.role).trim() !== 'superadmin') {
      res.status(400).json({ error: 'Birinchi akkaunt superadmin bo‘lishi kerak.' })
      return
    }
  } else {
    const fullAccess = Boolean(session && hasFullAccess(session.role))
    // Superadminni faqat superadmin yoki OWNER ochadi — tashqaridan emas
    if (!fullAccess && requestedRole === 'superadmin') {
      res.status(403).json({ error: 'Superadmin akkauntini faqat superadmin yoki OWNER ochadi.' })
      return
    }
    if (session && !fullAccess) {
      res.status(403).json({ error: 'Akkaunt ochish uchun superadmin sifatida kiring.' })
      return
    }
  }

  const ip = clientIp(req)
  const ipKey = `register|${ip}`
  const wait = authWait(ipKey)
  if (wait) {
    rejectTooManyAttempts(res, wait)
    return
  }

  const signupKey = keyOf(String(body.username ?? ''), String(body.email ?? ''))
  const blockedMinutes = blockedKeyMinutes(signupKey)
  if (blockedMinutes) {
    res.setHeader('Retry-After', String(blockedMinutes * 60))
    res.status(403).json({
      error: `Xavfsizlik tekshiruvi bu so‘rovni blokladi. ${blockedMinutes} daqiqadan keyin qayta urinib ko‘ring.`,
    })
    return
  }

  const role = bootstrapping ? 'superadmin' : requestedRole
  const email = String(body.email ?? '').trim().toLowerCase()

  // Birinchi superadmin darhol ishlaydi. Qolgan barcha akkauntlar (admin ham, shifokor ham)
  // mavjud superadmin ruxsat bergandan keyingina panelga kira oladi.
  const needsApproval = !bootstrapping
  const status = needsApproval ? 'pending' : 'active'

  // Email kodi faqat tizim egasi (birinchi superadmin) yoki superadmin o‘zi yangi
  // superadmin qo‘shganda talab qilinadi. Tashqaridan kelgan so‘rov baribir tasdiqlanadi.
  if (role === 'superadmin' && (bootstrapping || session)) {
    const pending = codes.get(email)

    if (!pending) {
      res.status(400).json({ error: 'Avval emailga tasdiqlash kodi yuboring.' })
      return
    }
    if (pending.expires < Date.now()) {
      codes.delete(email)
      res.status(400).json({ error: 'Kod muddati tugadi — yangi kod oling.' })
      return
    }
    if (pending.tries >= 5) {
      codes.delete(email)
      res.status(400).json({ error: 'Juda ko‘p urinish — yangi kod oling.' })
      return
    }
    if (pending.code !== String(body.code ?? '').trim()) {
      pending.tries += 1
      res.status(400).json({ error: 'Tasdiqlash kodi noto‘g‘ri.' })
      return
    }

    codes.delete(email)
  }

  // AI + qoidalar tekshiruvi: noto‘g‘ri yoki ortiqcha harakat bloklanadi.
  // Birinchi superadmin (bootstrap) tekshirilmaydi — sayt egasi birinchi bo‘lib kiradi.
  const failedLogins = (authFails.get(`ip|${ip}`) ?? []).length
  const screen = bootstrapping
    ? { verdict: 'bootstrap', reason: 'Birinchi superadmin — tasdiqlash talab qilinmaydi.' }
    : await screenSignup({
        username: String(body.username ?? '').trim().toLowerCase(),
        email,
        role,
        ip,
        failedLogins,
      })

  if (screen.verdict === 'block') {
    blockKey(signupKey)
    addAuthFail(ipKey)
    console.warn('[guard] akkaunt so‘rovi bloklandi:', signupKey, '—', screen.reason)
    res.status(403).json({
      error: `AI xavfsizlik tekshiruvi so‘rovni blokladi: ${screen.reason}`,
    })
    return
  }

  try {
    const user = await registerUser({
      ...body,
      role,
      email,
      status,
      aiCheck: { verdict: screen.verdict, reason: screen.reason, at: new Date().toISOString() },
    })
    // Bootstrap’da darhol kiradi; superadmin yaratgan akkaunt esa joriy seansni almashtirmaydi
    const payload = { user: publicUser(user) }
    if (bootstrapping) payload.token = issueToken(user)
    if (status === 'pending') payload.pending = true
    res.status(201).json(payload)
  } catch (error) {
    addAuthFail(ipKey)
    res.status(400).json({ error: error.message })
  }
})

app.post('/api/admin/login', async (req, res) => {
  const ip = clientIp(req)
  const username = String(req.body?.username ?? '').trim().toLowerCase()
  const userKey = `login|${ip}|${username}`
  const ipKey = `ip|${ip}`

  // OWNER ham oddiy himoya ostida: parolni cheksiz terib bo‘lmaydi.
  const knownUser = await findUserByUsername(username)
  const isOwnerAttempt = knownUser?.role === 'owner'

  // Ketma-ket noto‘g‘ri urinishlar: parol terib kirishning oldini oladi
  const wait = authWait(userKey) || authWait(ipKey)
  if (wait) {
    rejectTooManyAttempts(res, wait)
    return
  }

  const user = await verifyUser(username, req.body?.password)

  if (!user) {
    // Bloklangan akkauntga "sizni bloklashdi" xabari va murojaat manzili
    const blocked = await findUserByUsername(username)
    if (blocked?.status === 'blocked') {
      const byOwner = blocked.blockedBy === 'owner' || blocked.blockedBy === 'OWNER'
      const activeSuperadmin = (await listUsers()).find(
        (item) => item.role === 'superadmin' && item.status === 'active',
      )
      const email = activeSuperadmin?.email ?? ''
      res.status(403).json({
        error: byOwner
          ? 'Sizni OWNER tarafidan bloklashdi. Murojaat uchun OWNER bilan bog‘laning.'
          : email
            ? `Sizni bloklashdi. Murojaat uchun superadminga yozing: ${email}`
            : 'Sizni bloklashdi. Murojaat uchun superadminga yozing.',
        blocked: true,
        blockedBy: blocked.blockedBy ?? null,
        contact: byOwner ? '/admin/owner' : email ? `mailto:${email}` : '/admin',
        contactLabel: byOwner ? 'OWNER' : email || 'Superadmin',
      })
      return
    }

    addAuthFail(userKey)
    addAuthFail(ipKey)
    await addAudit('login-fail', { username: username || '—', detail: `IP: ${ip}${isOwnerAttempt ? ' · OWNER urinishi' : ''}` })
    res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' })
    return
  }

  // OWNER akkaunti parol bilan kira oladi (faqat shu kompyuter cheklovi olib tashlandi)

  // Admin akkauntlarda ikkinchi parol ham talab qilinadi
  if (user.secondPassword) {
    const second = String(req.body?.secondPassword ?? '')
    if (!second) {
      res.status(401).json({ error: 'Ikkinchi parolni kiriting.', needsSecond: true })
      return
    }
    if (!checkSecondPassword(user, second)) {
      addAuthFail(userKey)
      addAuthFail(ipKey)
      res.status(401).json({ error: 'Ikkinchi parol noto‘g‘ri.', needsSecond: true })
      return
    }
  }

  // OWNER: faqat maxfiy kalit bilan kiradi, eski OWNER seanslari bekor qilinadi
  if (user.role === 'owner') {
    const expected = String(process.env.OWNER_SECRET ?? '').trim()
    if (!expected) {
      res.status(503).json({ error: 'OWNER maxfiy kaliti serverda sozlanmagan (OWNER_SECRET).' })
      return
    }
    const secret = String(req.body?.secret ?? '').trim()
    if (!secret) {
      res.status(401).json({ error: 'OWNER maxfiy kalitini kiriting.', needsOwnerSecret: true })
      return
    }
    const secretBuf = Buffer.from(secret)
    const expectedBuf = Buffer.from(expected)
    const secretOk =
      secretBuf.length === expectedBuf.length && crypto.timingSafeEqual(secretBuf, expectedBuf)
    if (!secretOk) {
      addAuthFail(userKey)
      addAuthFail(ipKey)
      await addAudit('login-fail', { username: user.username, detail: `OWNER maxfiy kaliti xato · IP: ${ip}` })
      res.status(401).json({ error: 'OWNER maxfiy kaliti noto‘g‘ri.', needsOwnerSecret: true })
      return
    }
    // Eng oxirgi kirgan OWNER qoladi: oldingi OWNER seanslari darhol bekor qilinadi
    for (const [key, session] of tokens) {
      if (session.role === 'owner') tokens.delete(key)
    }
  }

  clearAuthFails(userKey)
  clearAuthFails(ipKey)
  await addAudit(user.role === 'owner' ? 'owner-login' : 'login', {
    username: user.username,
    detail: `Rol: ${user.role} · IP: ${ip}`,
  })
  res.json({ token: issueToken(user), user: publicUser(user) })
})

// Chiqish: token darhol bekor qilinadi (boshqa hech kim ishlatib olmaydi)
app.post('/api/admin/logout', async (req, res) => {
  const token = String(req.get('x-admin-token') ?? '')
  const session = tokens.get(token)

  if (token && session) {
    tokens.delete(token)
    await addAudit('logout', { username: session.username, detail: `IP: ${clientIp(req)}` })
  }

  res.set('Cache-Control', 'no-store')
  res.json({ ok: true })
})

app.get('/api/admin/me', requireAuth, (req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ user: { username: req.session.username, role: req.session.role } })
})

app.get('/api/admin/users', requireAuth, requireRole('superadmin'), async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const users = await listUsers()
  // OWNER ko‘rinadi (bolrigi bilinsin), lekin owner foydalanuvchi shaxsiy ma’lumotlarini ko‘rmaydi
  const visible = req.session.role === 'owner'
    ? users.map((user) => ({ ...user, email: null, aiCheck: null }))
    : users
  res.json({ users: visible })
})

// OWNER uchun to‘liq jurnal: akkauntlar, loginlar, chat, bronlar, bloklangan xabarlar
app.get('/api/admin/audit', requireAuth, requireRole('owner'), async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const events = await listAudit(300)
  // OWNER AI chat mazmunini ko‘rmaydi — faqat hodisa haqida
  const masked = req.session.role === 'owner'
    ? events.map((event) => (event.type === 'chat' || event.type === 'chat-blocked'
        ? { ...event, detail: '[yashirin]' }
        : event))
    : events
  res.json({ events: masked })
})

// Bloklangan haqorat/salbiy xabarlar — superadmin va OWNER ko‘radi
app.get('/api/admin/moderation', requireAuth, requireRole('superadmin'), async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const events = await listAudit(400)
  const filtered = events.filter((event) => event.type === 'chat-blocked')
  const masked = req.session.role === 'owner'
    ? filtered.map((event) => ({ ...event, detail: '[yashirin]' }))
    : filtered
  res.json({ events: masked })
})

app.patch('/api/admin/users/:id', requireAuth, requireRole('superadmin'), async (req, res) => {
  // OWNER foydalanuvchi ma’lumotlariga (rol) tega olmaydi — faqat bloklash/ko‘rish
  if (req.session.role === 'owner') {
    res.status(403).json({ error: 'OWNER foydalanuvchi ma’lumotlarini o‘zgartira olmaydi.' })
    return
  }
  try {
    const user = await setUserRole(req.params.id, String(req.body?.role ?? ''), req.body?.secondPassword)
    await addAudit('role', { username: req.session.username, detail: `${user.username} → ${user.role}` })
    res.json({ user })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

// Akkauntni o‘chirish o‘rniga bloklash — kirishda "sizni bloklashdi" xabari chiqadi
app.delete('/api/admin/users/:id', requireAuth, requireRole('superadmin'), async (req, res) => {
  if (req.params.id === req.session.userId) {
    res.status(400).json({ error: 'O‘z akkauntingizni bloklay olmaysiz.' })
    return
  }

  try {
    const user = await blockUser(
      req.params.id,
      req.session.role === 'owner' ? 'OWNER' : req.session.username,
      req.session.role,
    )
    await addAudit('block', { username: req.session.username, detail: user.username })
    res.json({ ok: true, user })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

app.post('/api/admin/users/:id/unblock', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const user = await unblockUser(req.params.id)
    await addAudit('unblock', { username: req.session.username, detail: user.username })
    res.json({ ok: true, user })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

// Tasdiqlash kutayotgan akkaunt so‘rovlari (faqat superadmin)
app.get('/api/admin/requests', requireAuth, requireRole('superadmin'), async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ requests: await listPendingUsers() })
})

app.post(
  '/api/admin/requests/:id/approve',
  requireAuth,
  requireRole('superadmin'),
  async (req, res) => {
    try {
      const user = await approveUser(req.params.id)
      await addAudit('approve', { username: req.session.username, detail: `${user.username} (${user.role})` })
      res.json({ ok: true, user })
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  },
)

app.delete('/api/admin/requests/:id', requireAuth, requireRole('superadmin'), async (req, res) => {
  const removed = await rejectUser(req.params.id)
  if (!removed) {
    res.status(404).json({ error: 'So‘rov topilmadi.' })
    return
  }
  res.json({ ok: true })
})

app.get('/api/doctors', async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ doctors: await listDoctors() })
})

app.post('/api/admin/doctors', requireAuth, requireRole('superadmin', 'admin'), async (req, res) => {
  try {
    res.status(201).json({ doctor: await addDoctor(req.body) })
  } catch (error) {
    if (error instanceof StoreError) throw error
    res.status(400).json({ error: error.message })
  }
})

app.delete(
  '/api/admin/doctors/:id',
  requireAuth,
  requireRole('superadmin', 'admin'),
  async (req, res) => {
    const removed = await removeDoctor(req.params.id)

    if (!removed) {
      res.status(404).json({ error: 'Shifokor topilmadi.' })
      return
    }

    res.json({ ok: true })
  },
)

// Saytdagi bron formasi: so‘rov admin panelning “Xabarlar” bo‘limiga tushadi
app.post('/api/booking', async (req, res) => {
  const wait = bookingWaitSeconds(clientIp(req))
  if (wait) {
    res.setHeader('Retry-After', String(wait))
    res.status(429).json({ error: 'Juda ko‘p so‘rov yuborildi — birozdan keyin qayta urinib ko‘ring.' })
    return
  }

  try {
    const message = await addMessage(req.body)
    await addAudit('booking', {
      username: message.name,
      detail: `${message.phone} · ${message.service || 'yo‘nalish yo‘q'} · ${message.date || 'sana yo‘q'}`,
    })
    res.status(201).json({ ok: true, message })
  } catch (error) {
    if (error instanceof StoreError) throw error
    res.status(400).json({ error: error.message })
  }
})

// Qo‘ng‘iroq so‘rovlari (admin panel “Xabarlar”)
app.get('/api/admin/messages', requireAuth, requireRole('superadmin', 'admin'), async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ messages: await listMessages() })
})

app.delete(
  '/api/admin/messages/:id',
  requireAuth,
  requireRole('superadmin', 'admin'),
  async (req, res) => {
    const removed = await removeMessage(req.params.id)
    if (!removed) {
      res.status(404).json({ error: 'Xabar topilmadi.' })
      return
    }
    res.json({ ok: true })
  },
)

// Shifokorlar chati: barcha tibbiyot xodimlari uchun umumiy suhbat
app.get('/api/admin/chat', requireAuth, async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  const messages = await listChatMessages()
  res.json({
    enabled: await isChatEnabled(),
    messages: messages.map((message) => (message.role === 'owner' ? { ...message, role: 'admin' } : message)),
  })
})

// OWNER (va superadmin) chatni to‘xtatib/qayta yoqishi mumkin
app.post('/api/admin/chat/toggle', requireAuth, requireRole('superadmin'), async (req, res) => {
  const enabled = await setChatEnabled(req.body?.enabled !== false)
  await addAudit('chat-toggle', {
    username: req.session.username,
    detail: enabled ? 'Chat yoqildi' : 'Chat to‘xtatildi',
  })
  res.json({ ok: true, enabled })
})

// OWNER chatni tozalashi mumkin (barcha xabarlar)
app.post('/api/admin/chat/clear', requireAuth, requireRole('superadmin'), async (req, res) => {
  await clearChatMessages()
  await addAudit('chat-clear', { username: req.session.username, detail: 'Barcha chat xabarlari o‘chirildi' })
  res.json({ ok: true })
})

app.post('/api/admin/chat', requireAuth, async (req, res) => {
  // AI moderatsiya: haqorat, qo‘pol so‘z yoki saytga qarshi matn bloklanadi
  // Chat to‘xtatilgan bo‘lsa, faqat OWNER qayta yoqishi mumkin — qolganlar yozolmaydi
  if (!(await isChatEnabled())) {
    res.status(403).json({ error: 'Chat vaqtincha to‘xtatilgan.' })
    return
  }

  const screened = await screenChatMessage({ text: req.body?.text, username: req.session.username })
  if (screened.blocked) {
    // Har bir haqorat/salbiy xabar superadminga yetib boradi
    await addAudit('chat-blocked', {
      username: req.session.username,
      detail: String(req.body?.text ?? '').slice(0, 400),
      reason: screened.reason,
    })
    res.status(403).json({ error: `Xabar bloklandi: ${screened.reason}` })
    return
  }

  try {
    const message = await addChatMessage(
      { id: req.session.userId, username: req.session.username, role: req.session.role },
      req.body,
    )
    await addAudit('chat', { username: req.session.username, detail: message.text.slice(0, 200) })
    res.status(201).json({ message })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

// Muallif o‘z xabarini tahrirlaydi/o‘chiradi; superadmin istalgan xabarni moderatsiya qiladi
app.patch('/api/admin/chat/:id', requireAuth, async (req, res) => {
  try {
    const message = await editChatMessage(
      { id: req.session.userId, role: req.session.role },
      req.params.id,
      req.body,
    )
    res.json({ message })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

app.delete('/api/admin/chat/:id', requireAuth, async (req, res) => {
  try {
    await deleteChatMessage({ id: req.session.userId, role: req.session.role }, req.params.id)
    res.json({ ok: true })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

// Chat maslahatchi: suhbat tarixini qabul qiladi va matnli javob qaytaradi.
// Suhbat serverda saqlanmaydi — bir foydalanuvchining xabarlari boshqasiga ko‘rinmaydi.
app.post('/api/advisor', async (req, res) => {
  res.set('Cache-Control', 'no-store')

  const incoming = Array.isArray(req.body?.messages)
    ? req.body.messages
    : [{ role: 'user', text: req.body?.complaint }]

  const messages = incoming
    .slice(-14)
    .map((message) => ({
      role: message?.role === 'assistant' || message?.role === 'model' ? 'assistant' : 'user',
      text: String(message?.text ?? message?.content ?? '')
        .replace(/\s+/g, ' ')
        .slice(0, 1000)
        .trim(),
    }))
    .filter((message) => message.text)

  const last = [...messages].reverse().find((message) => message.role === 'user')

  if (!last || last.text.length < 2) {
    res.status(400).json({ error: 'Savol juda qisqa.' })
    return
  }

  // Rol: owner — cheklovsiz, xodimlar — o‘z vazifasi doirasida, mehmon — sog‘liq maslahati
  const role = currentSession(req)?.role ?? 'patient'

  // Ochiq endpoint Gemini kvotasini yeb qo‘ymasin: bir IP bir kunda 5 soatgacha suhbatlashadi.
  // OWNER uchun limit yo‘q.
  const quota =
    role === 'owner'
      ? { allowed: true, limitHours: 0, remainingSeconds: 0, retryAfter: 0 }
      : consumeAdvisorQuota(clientIp(req))
  if (!quota.allowed) {
    res.setHeader('Retry-After', String(quota.retryAfter))
    res.status(429).json({
      error:
        quota.reason === 'minute'
          ? `Juda tez yozilyapti. Bir daqiqada ${PER_MINUTE_LIMIT} tagacha xabar yuborish mumkin — ${quota.retryAfter} soniyadan keyin qayta urinib ko‘ring.`
          : `Bugungi ${quota.limitHours} soatlik maslahat limiti tugadi. Yangi limit ${quota.resetLabel} da (Toshkent vaqti) ochiladi yoki +998 71 200 00 00 ga qo‘ng‘iroq qiling.`,
      limitHours: quota.limitHours,
      remainingSeconds: 0,
      retryAfter: quota.retryAfter,
      resetAt: quota.resetAt,
    })
    return
  }

  try {
    const ai = await askAi(messages, { role })
    if (ai) {
      res.json({
        source: ai.provider,
        role,
        reply: ai.reply,
        limitHours: quota.limitHours,
        remainingSeconds: quota.remainingSeconds,
      })
      return
    }
    console.warn('[advisor] AI kaliti topilmadi — ichki javob ishlatildi')
  } catch (error) {
    console.error('[ai]', error.message)
  }

  // Gemini bo‘lmasa: bemorga/shifokorga mahalliy tibbiy javob, boshqaruv rollariga qisqa eslatma
  const localReply =
    role === 'owner' || role === 'superadmin' || role === 'admin'
      ? 'AI kaliti sozlanmagan yoki kvota tugagan (GEMINI_API_KEY / MISTRAL_API_KEY). Kalit qo‘shilgach bu suhbat rolga mos to‘liq javob beradi.'
      : chatReply(messages)

  res.json({
    source: 'local',
    role,
    reply: localReply,
    limitHours: quota.limitHours,
    remainingSeconds: quota.remainingSeconds,
  })
})

// --- Bemor ↔ shifokor chati ---
// AI shikoyatni yo‘nalishga ajratadi va shu yo‘nalishdagi shifokorga ulaydi.
const SPECIALTY_BY_DIRECTION = {
  kardiologiya: 'kardiolog',
  nevrologiya: 'nevrolog',
  pediatriya: 'pediatr',
  stomatologiya: 'stomatolog',
  otolaringologiya: 'otolaringolog',
  gastroenterologiya: 'gastroenterolog',
  dermatologiya: 'dermatolog',
  'travmatologiya-ortopediya': 'travmatolog',
  oftalmologiya: 'oftalmolog',
  urologiya: 'urolog',
  'trixologiya — soch va bosh terisi': 'trixolog',
  'dietologiya — ovqatlanish va vazn': 'dietolog',
  'diagnostika va laboratoriya': 'laborator',
  terapiya: 'terapevt',
  'soch va teri parvarishi': 'trixolog',
  'sog‘lom turmush tarzi': 'dietolog',
}

async function doctorForDirection(direction) {
  const doctors = await listDoctors()
  if (!doctors.length) return { name: 'Terapevt', role: 'Umumiy amaliyot shifokori' }

  const key = SPECIALTY_BY_DIRECTION[String(direction ?? '').toLowerCase()] ?? ''
  const match = key ? doctors.find((doctor) => String(doctor.role ?? '').toLowerCase().includes(key)) : null
  const picked = match ?? doctors[0]
  return { name: picked.name, role: picked.role }
}

// Sayt: AI maslahatdan keyin bemor shifokorga yozadi.
app.post('/api/triage', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const text = String(req.body?.message ?? '').trim()
  if (text.length < 3) {
    res.status(400).json({ error: 'Shikoyatni yozing.' })
    return
  }

  try {
    const advice = recommend(text)
    const doctor = await doctorForDirection(advice.direction)
    const thread = await createThread({
      patientName: req.body?.name,
      direction: advice.direction,
      doctorName: doctor.name,
    })

    await addThreadMessage(thread.id, {
      from: 'ai',
      author: 'Cilenic AI',
      text: `Shikoyat: ${text}\nYo‘nalish: ${advice.direction}\nTavsiya: ${advice.advice.join(' ')}`,
    })

    res.status(201).json({
      thread: {
        id: thread.id,
        token: thread.token,
        doctorName: doctor.name,
        doctorRole: doctor.role,
        direction: advice.direction,
        advice: advice.advice,
      },
    })
  } catch (error) {
    console.error('[triage]', error.message)
    res.status(500).json({ error: 'Chatni ochib bo‘lmadi.' })
  }
})

app.get('/api/thread/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const thread = await getThread(req.params.id)
  const token = String(req.query?.token ?? '')
  if (!thread || token !== thread.token) {
    res.status(404).json({ error: 'Chat topilmadi.' })
    return
  }
  res.json({ thread })
})

app.post('/api/thread/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const thread = await getThread(req.params.id)
  const token = String(req.body?.token ?? '')
  if (!thread || token !== thread.token) {
    res.status(404).json({ error: 'Chat topilmadi.' })
    return
  }

  const text = String(req.body?.text ?? '').trim()
  if (text.length < 1) {
    res.status(400).json({ error: 'Xabar bo‘sh.' })
    return
  }

  const screened = await screenChatMessage({ text, username: thread.patientName })
  if (screened.blocked) {
    await addAudit('chat-blocked', { username: thread.patientName, detail: text.slice(0, 300), reason: screened.reason })
    res.status(403).json({ error: `Xabar bloklandi: ${screened.reason}` })
    return
  }

  await addThreadMessage(thread.id, { from: 'patient', author: thread.patientName, text })
  res.status(201).json({ ok: true })
})

// Panel: barcha bemor chatlari (shifokor, admin, superadmin, owner)
app.get('/api/admin/threads', requireAuth, async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  const threads = await listThreads()
  res.json({
    threads: threads.map((thread) => ({
      id: thread.id,
      patientName: thread.patientName,
      direction: thread.direction,
      doctorName: thread.doctorName,
      status: thread.status,
      updatedAt: thread.updatedAt,
      last: thread.messages.at(-1)?.text ?? '',
      count: thread.messages.length,
    })),
  })
})

app.get('/api/admin/threads/:id', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const thread = await getThread(req.params.id)
  if (!thread) {
    res.status(404).json({ error: 'Chat topilmadi.' })
    return
  }
  res.json({ thread })
})

app.post('/api/admin/threads/:id', requireAuth, async (req, res) => {
  const thread = await getThread(req.params.id)
  if (!thread) {
    res.status(404).json({ error: 'Chat topilmadi.' })
    return
  }

  const text = String(req.body?.text ?? '').trim()
  if (text.length < 1) {
    res.status(400).json({ error: 'Xabar bo‘sh.' })
    return
  }

  const screened = await screenChatMessage({ text, username: req.session.username })
  if (screened.blocked) {
    await addAudit('chat-blocked', { username: req.session.username, detail: text.slice(0, 300), reason: screened.reason })
    res.status(403).json({ error: `Xabar bloklandi: ${screened.reason}` })
    return
  }

  const message = await addThreadMessage(thread.id, { from: 'doctor', author: req.session.username, text })
  await addAudit('chat', { username: req.session.username, detail: `Bemor chat: ${thread.patientName}` })
  res.status(201).json({ message })
})

// Noma’lum API manzillari HTML o‘rniga JSON 404 qaytaradi
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Bunday API yo‘q.' })
})

// Xato javoblarida stack yoki ichki ma’lumot ko‘rsatilmaydi
app.use((error, _req, res, _next) => {
  if (error?.type === 'entity.too.large') {
    res.status(413).json({ error: 'So‘rov juda katta.' })
    return
  }
  if (error instanceof SyntaxError) {
    res.status(400).json({ error: 'So‘rov formati noto‘g‘ri.' })
    return
  }
  if (error instanceof StoreError) {
    console.error('[store] XATO:', error.message)
    res.status(503).json({ error: 'Ma’lumotlar bazasi bilan aloqa yo‘q. Keyinroq qayta urinib ko‘ring.' })
    return
  }
  console.error('[server]', error?.message)
  res.status(500).json({ error: 'Server xatosi.' })
})

if (isProd) {
  const dist = path.join(root, 'dist')
  // Vite fayl nomlariga hash qo‘yadi — ularni bir yilga keshlash xavfsiz.
  app.use(
    express.static(dist, {
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        }
      },
    }),
  )
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next()
    res.sendFile(path.join(dist, 'index.html'))
  })
} else {
  const { createServer } = await import('vite')
  const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'spa' })
  app.use(vite.middlewares)
}

// OWNER akkaunti: .env dagi OWNER_USERNAME/OWNER_PASSWORD bo‘yicha, faqat shu kompyuter uchun
const ownerPassword = process.env.OWNER_PASSWORD?.trim()
if (ownerPassword) {
  try {
    const owner = await ensureOwner({
      username: process.env.OWNER_USERNAME?.trim() || 'owner',
      password: ownerPassword,
    })
    const extra = await enforceSingleOwner(owner.username)
    console.log(`[owner] ${owner.username} tayyor — faqat bitta OWNER.`)
    if (extra) console.log(`[owner] qolgan owner akkauntlar bloklandi: ${extra}`)
  } catch (error) {
    console.error('[owner]', error.message)
  }
}

// Render konteyner ichida 0.0.0.0 bo‘lmasa tashqi so‘rov yetib kelmaydi.
const host = process.env.HOST?.trim() || (isProd ? '0.0.0.0' : '127.0.0.1')

app.listen(port, host, async () => {
  console.log(`Cilinic.uz → http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}`)
  console.log(`[store] ma’lumot manbasi: ${usingDatabase ? 'Turso (doimiy)' : databaseMissing ? 'YO‘Q' : 'lokal data/ fayllar'}`)

  // Render’da baza manzili bo‘lmasa, jimgina lokal faylga yozmaymiz.
  if (databaseMissing) {
    console.error('[store] XATO: TURSO_DATABASE_URL yo‘q.')
    console.error('[store] Render free rejada disk vaqtinchalik — bronlar va boshqa ma’lumotlar saqlanmaydi.')
    console.error('[store] Tuzatish: Render → Environment → TURSO_DATABASE_URL va TURSO_AUTH_TOKEN qo‘shing, keyin qayta deploy qiling.')
  }

  // Baza rejimida ulanishni tekshiramiz: xato jurnalda aniq ko‘rinsin.
  // Port darhol ochiladi, tekshiruv orqa fonda ketadi.
  if (usingDatabase) {
    checkDatabase()
      .then(() => console.log('[store] Turso bazasiga ulandi — ma’lumotlar doimiy saqlanadi.'))
      .catch((error) => {
        console.error(`[store] XATO: ${error.message}`)
        console.error('[store] Ma’lumotlar saqlanmaydi. TURSO_DATABASE_URL va TURSO_AUTH_TOKEN ni tekshiring.')
      })
  }
})
