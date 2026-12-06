import dns from 'node:dns/promises'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import nodemailer from 'nodemailer'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envPath = path.join(root, '.env')

let transporter = null
let transporterKey = ''

// .env fayliga keyin yozilgan SMTP sozlamalari serverni qayta ishga tushirmasdan o‘qilsin.
function reloadEnvFile() {
  try {
    process.loadEnvFile?.(envPath)
  } catch {
    // .env yo‘q bo‘lsa muhim emas
  }
}

function smtpConfig() {
  reloadEnvFile()

  const host = String(process.env.SMTP_HOST ?? '').trim()
  if (!host) return null

  const user = String(process.env.SMTP_USER ?? '').trim()
  // Gmail app password ko‘pincha bo‘shliqlar bilan nusxalanadi.
  const pass = String(process.env.SMTP_PASS ?? '').replace(/\s+/g, '')

  return {
    host,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: String(process.env.SMTP_SECURE ?? '').toLowerCase() === 'true',
    user,
    pass,
    from: String(process.env.SMTP_FROM ?? '').trim() || user || 'no-reply@cilenic.uz',
  }
}

function configKey(config) {
  return `${config.host}:${config.port}:${config.user}:${config.from}`
}

// Ba’zi tarmoqlarda nodemailer’ning o‘z DNS so‘rovi (dns.resolve) osilib qoladi,
// shuning uchun hostni tizim resolveri orqali IP ga aylantiramiz.
async function resolveHost(host) {
  if (/^[\d.]+$/.test(host) || host.includes(':')) return host
  try {
    const { address } = await dns.lookup(host, { family: 4 })
    return address || host
  } catch {
    return host
  }
}

async function buildTransport(config) {
  const address = await resolveHost(config.host)
  const usingIp = address !== config.host

  return nodemailer.createTransport({
    host: address,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    ...(usingIp ? { tls: { servername: config.host } } : {}),
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  })
}

/** Panelga ko‘rsatish uchun holat (parolning o‘zi hech qachon qaytmaydi). */
export function smtpStatus() {
  const config = smtpConfig()
  return {
    host: config?.host ?? '',
    user: config?.user ?? '',
    from: config?.from ?? '',
    ready: Boolean(config && (!config.user || config.pass)),
  }
}

export function writeEnvValue(key, value) {
  let text = ''
  try {
    text = fs.readFileSync(envPath, 'utf8')
  } catch {
    text = ''
  }

  const line = `${key}=${value}`
  const pattern = new RegExp(`^${key}=.*$`, 'm')

  if (pattern.test(text)) {
    text = text.replace(pattern, line)
  } else {
    text = `${text.replace(/\s*$/, '')}\n${line}\n`
  }

  fs.writeFileSync(envPath, text, 'utf8')
  process.env[key] = value
}

/**
 * Gmail app parolni .env ga yozadi va darhol SMTP orqali tekshiradi.
 * Tekshiruv o‘tmasa fayl o‘zgarmaydi va xato matni qaytadi.
 */
export async function saveSmtpPassword(rawPass) {
  const pass = String(rawPass ?? '').replace(/\s+/g, '')

  if (pass.length < 8) {
    throw new Error('App parol juda qisqa — Gmail 16 belgili app parol beradi.')
  }

  const base = smtpConfig()
  if (!base) {
    throw new Error('SMTP_HOST bo‘sh — .env faylida SMTP_HOST ni to‘ldiring.')
  }

  const candidate = { ...base, pass }
  const transport = await buildTransport(candidate)

  try {
    await transport.verify()
  } catch (error) {
    const message = String(error?.message ?? '')
    if (error?.code === 'EAUTH' || /invalid login|username and password not accepted|535/i.test(message)) {
      throw new Error(
        'Gmail app parolni qabul qilmadi. Gmail’da 2 bosqichli tasdiqlash yoqilganini va parol “App password” ekanini tekshiring.',
      )
    }
    throw new Error(`SMTP ulanish xatosi: ${message || error?.code || 'noma’lum xato'}`)
  }

  writeEnvValue('SMTP_PASS', pass)
  transporter = transport
  transporterKey = configKey(candidate)

  return { user: candidate.user, from: candidate.from }
}

/**
 * Tasdiqlash kodini emailga yuboradi.
 * SMTP sozlanmagan bo‘lsagina kod server konsoliga chiqadi va "console" qaytadi.
 */
export async function sendVerificationCode(email, code) {
  const config = smtpConfig()

  if (!config || (config.user && !config.pass)) {
    const reason = !config ? 'SMTP_HOST bo‘sh' : 'SMTP_PASS bo‘sh'
    console.log(`[mail] ${reason}. ${email} uchun tasdiqlash kodi: ${code}`)
    return 'console'
  }

  const key = configKey(config)
  if (!transporter || transporterKey !== key) {
    transporter = await buildTransport(config)
    transporterKey = key
  }

  try {
    await transporter.sendMail({
      from: config.from,
      to: email,
      subject: 'Cilenic.uz — superadmin tasdiqlash kodi',
      text: `Tasdiqlash kodi: ${code}\nKod 10 daqiqa amal qiladi. Agar siz so‘ramagan bo‘lsangiz, xatni e’tiborsiz qoldiring.`,
      html: `<p>Cilenic.uz admin paneli uchun tasdiqlash kodi:</p><p style="font-size:28px;letter-spacing:6px;font-weight:700">${code}</p><p>Kod 10 daqiqa amal qiladi.</p>`,
    })
  } catch (error) {
    // Keyingi urinishda tranzport qayta qurilsin (parol o‘zgargan bo‘lishi mumkin).
    transporter = null
    transporterKey = ''
    const message = String(error?.message ?? '')
    if (error?.code === 'EAUTH' || /invalid login|username and password not accepted|535/i.test(message)) {
      throw new Error('Gmail app parol qabul qilmadi — panelda “Email (SMTP)” bo‘limida parolni yangilang.')
    }
    throw new Error(message || 'SMTP xatosi')
  }

  return 'email'
}
