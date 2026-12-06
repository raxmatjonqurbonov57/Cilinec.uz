import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dataFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'users.json')
const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i

export const ROLES = ['superadmin', 'admin', 'shifokor']
// OWNER — owner rol: parol bilan kiradi, ro‘yxatlarda ko‘rinadi.
export const OWNER_ROLE = 'owner'

// Har rol uchun o‘z qiyinlik bosqichi
export const PASSWORD_RULES = {
  shifokor: { min: 6, steps: 'Bitta oddiy parol' },
  admin: { min: 8, steps: 'Ikki parol' },
  superadmin: { min: 10, steps: 'Email tasdiqlash + kuchli parol' },
}

let cache = null

async function save() {
  await fs.mkdir(path.dirname(dataFile), { recursive: true })
  await fs.writeFile(dataFile, JSON.stringify({ users: cache }, null, 2), 'utf8')
}

async function load() {
  if (cache) return cache

  try {
    const parsed = JSON.parse(await fs.readFile(dataFile, 'utf8'))
    const list = Array.isArray(parsed) ? parsed : parsed?.users
    cache = Array.isArray(list)
      ? list
          .filter((user) => user?.id && user?.username)
          .map((user) => ({ ...user, status: user.status === 'pending' ? 'pending' : 'active' }))
      : []
  } catch {
    cache = []
  }

  return cache
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

function matchesPassword(password, stored) {
  const [salt, hash] = String(stored ?? '').split(':')
  if (!salt || !hash) return false

  const candidate = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected)
}

export function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email ?? null,
    role: user.role,
    status: user.status === 'pending' ? 'pending' : user.status === 'blocked' ? 'blocked' : 'active',
    blockedBy: user.blockedBy ?? null,
    aiCheck: user.aiCheck ?? null,
    blockedAt: user.blockedAt ?? null,
    hasSecondPassword: Boolean(user.secondPassword),
    createdAt: user.createdAt,
  }
}

export async function hasUsers() {
  return (await load()).length > 0
}

// Faol superadmin bormi? Bo‘lmasa, birinchi superadmin ruxsatsiz ochiladi —
// aks holda uni tasdiqlaydigan hech kim bo‘lmaydi.
export async function hasSuperadmin() {
  return (await load()).some((user) => user.role === 'superadmin' && user.status !== 'pending')
}

export async function listUsers() {
  return (await load()).map(publicUser)
}

/** Tasdiqlash kutayotgan akkaunt so‘rovlari */
export async function listPendingUsers() {
  return (await load()).filter((user) => user.status === 'pending').map(publicUser)
}

/** Superadmin ruxsat bergandan keyingina akkaunt ishlaydi */
export async function approveUser(id) {
  const users = await load()
  const user = users.find((item) => item.id === id)
  if (!user) throw new Error('So‘rov topilmadi.')
  if (user.status !== 'pending') throw new Error('Bu akkaunt allaqachon tasdiqlangan.')

  user.status = 'active'
  user.approvedAt = new Date().toISOString()
  await save()
  return publicUser(user)
}

/** So‘rovni rad etish — faqat tasdiqlanmagan akkaunt o‘chiriladi */
export async function rejectUser(id) {
  const users = await load()
  const index = users.findIndex((item) => item.id === id)
  if (index === -1 || users[index].status !== 'pending') return false

  users.splice(index, 1)
  await save()
  return true
}

export async function getUserById(id) {
  const user = (await load()).find((item) => item.id === id)
  return user ? publicUser(user) : null
}

/** Login vaqtida bloklangan akkauntni aniqlash uchun (parolsiz ma’lumot) */
export async function findUserByUsername(usernameInput) {
  const username = String(usernameInput ?? '').trim().toLowerCase()
  const user = (await load()).find((item) => item.username === username)
  return user ? publicUser(user) : null
}

export async function registerUser(input) {
  const username = String(input?.username ?? '').trim().toLowerCase()
  const password = String(input?.password ?? '')
  const role = String(input?.role ?? '').trim() || 'shifokor'
  const secondPassword = String(input?.secondPassword ?? '')
  const email = String(input?.email ?? '').trim().toLowerCase()
  const status = input?.status === 'pending' ? 'pending' : 'active'
  const aiCheck = input?.aiCheck && typeof input.aiCheck === 'object' ? input.aiCheck : null

  if (!ROLES.includes(role)) {
    throw new Error('Rol noto‘g‘ri: superadmin, admin yoki shifokor.')
  }
  if (!USERNAME_RE.test(username)) {
    throw new Error('Login 3–32 belgi bo‘lsin: lotin harflari, raqamlar, _ . -')
  }

  const users = await load()

  if (users.length === 0 && role !== 'superadmin') {
    throw new Error('Birinchi akkaunt superadmin bo‘lishi kerak.')
  }
  if (users.some((user) => user.username === username)) {
    throw new Error('Bu login allaqachon band.')
  }

  const minLength = PASSWORD_RULES[role].min
  if (password.length < minLength) {
    throw new Error(`Bu rol uchun parol kamida ${minLength} belgi bo‘lsin.`)
  }

  let secondHash = null
  if (role === 'admin') {
    if (secondPassword.length < 8) {
      throw new Error('Admin uchun ikkinchi parol kamida 8 belgi bo‘lsin.')
    }
    if (secondPassword === password) {
      throw new Error('Ikkinchi parol birinchi paroldan farq qilsin.')
    }
    secondHash = hashPassword(secondPassword)
  }

  if (role === 'superadmin' && !EMAIL_RE.test(email)) {
    throw new Error('Superadmin uchun to‘g‘ri email kiriting.')
  }

  const user = {
    id: crypto.randomUUID(),
    username,
    email: email || null,
    role,
    status,
    aiCheck,
    password: hashPassword(password),
    secondPassword: secondHash,
    createdAt: new Date().toISOString(),
    ...(status === 'pending' ? { requestedAt: new Date().toISOString() } : {}),
  }

  users.push(user)
  await save()
  return user
}

// OWNER akkauntini .env dagi OWNER_PASSWORD bo‘yicha yaratadi (mavjud bo‘lsa tegmaydi).
export async function ensureOwner({ username, password }) {
  const name = String(username ?? 'owner').trim().toLowerCase()
  if (!password || String(password).length < 8) throw new Error('OWNER paroli kamida 8 belgi bo‘lsin.')

  const users = await load()
  const existing = users.find((item) => item.username === name)
  if (existing) {
    if (existing.role !== OWNER_ROLE) throw new Error(`“${name}” logini band — OWNER uchun boshqa login tanlang.`)
    // Boshqa kompyuterga ko‘chirilganda yoki parol almashtirilganda .env ustun turadi
    if (!matchesPassword(String(password), existing.password)) {
      existing.password = hashPassword(String(password))
      existing.status = 'active'
      existing.blockedAt = null
      await save()
    }
    return publicUser(existing)
  }

  const user = {
    id: crypto.randomUUID(),
    username: name,
    email: null,
    role: OWNER_ROLE,
    status: 'active',
    aiCheck: { verdict: 'owner', reason: 'Mahalliy OWNER akkaunti.', at: new Date().toISOString() },
    password: hashPassword(String(password)),
    secondPassword: null,
    createdAt: new Date().toISOString(),
  }

  users.push(user)
  await save()
  return publicUser(user)
}

// Saytda faqat bitta OWNER bo‘lishi mumkin: qolgan ownerlar bloklanadi.
export async function enforceSingleOwner(keepUsername = '') {
  const users = await load()
  const keep = String(keepUsername ?? '').trim().toLowerCase()
  const owners = users.filter((item) => item.role === OWNER_ROLE)
  if (owners.length <= 1) return null

  const survivor = owners.find((item) => item.username === keep) ?? owners[0]
  for (const item of owners) {
    if (item.id === survivor.id) continue
    item.role = 'shifokor'
    item.status = 'blocked'
    item.blockedAt = new Date().toISOString()
    item.blockedBy = 'SYSTEM'
    item.password = hashPassword(crypto.randomUUID())
  }
  await save()
  return survivor.username
}

export async function verifyUser(usernameInput, password) {
  const username = String(usernameInput ?? '').trim().toLowerCase()
  const user = (await load()).find((item) => item.username === username)
  // Tasdiqlanmagan yoki bloklangan akkaunt kira olmaydi
  if (!user || user.status !== 'active') return null
  if (!matchesPassword(String(password ?? ''), user.password)) return null
  return user
}

export function checkSecondPassword(user, input) {
  if (!user?.secondPassword) return true
  return matchesPassword(String(input ?? ''), user.secondPassword)
}

export async function setUserRole(id, role, secondPasswordInput) {
  if (!ROLES.includes(role)) throw new Error('Bunday rol yo‘q.')

  const users = await load()
  const user = users.find((item) => item.id === id)
  if (!user) throw new Error('Foydalanuvchi topilmadi.')
  if (user.role === OWNER_ROLE || role === OWNER_ROLE) {
    throw new Error('OWNER rolini o‘zgartirib bo‘lmaydi.')
  }

  if (user.role === 'superadmin' && role !== 'superadmin') {
    const supers = users.filter((item) => item.role === 'superadmin').length
    if (supers <= 1) throw new Error('Kamida bitta superadmin qolishi kerak.')
  }

  if (role === 'admin') {
    const second = String(secondPasswordInput ?? '')
    if (second) {
      if (second.length < 8) throw new Error('Ikkinchi parol kamida 8 belgi bo‘lsin.')
      if (matchesPassword(second, user.password)) {
        throw new Error('Ikkinchi parol asosiy paroldan farq qilsin.')
      }
      user.secondPassword = hashPassword(second)
    } else if (!user.secondPassword) {
      throw new Error('Admin roli uchun ikkinchi parol kerak.')
    }
  }

  user.role = role
  await save()
  return publicUser(user)
}

// “O‘chirish” o‘rniga bloklash: akkaunt saqlanadi, lekin kira olmaydi
// va login urinishida “sizni bloklashdi” xabari + murojaat manzili ko‘rsatiladi.
export async function blockUser(id, blockedBy = '', actorRole = '') {
  const users = await load()
  const user = users.find((item) => item.id === id)
  if (!user) throw new Error('Foydalanuvchi topilmadi.')
  // OWNER har qanday rol ustidan turadi: uni hech kim (superadmin ham)
  // bloklay olmaydi va roli o‘zgartirilmaydi.
  if (user.role === OWNER_ROLE) throw new Error('OWNER akkauntini bloklab bo‘lmaydi.')
  if (
    user.role === 'superadmin' &&
    actorRole !== OWNER_ROLE &&
    users.filter((item) => item.role === 'superadmin' && item.status === 'active').length <= 1
  ) {
    throw new Error('Yagona superadminni faqat OWNER bloklay oladi.')
  }

  user.status = 'blocked'
  user.blockedAt = new Date().toISOString()
  user.blockedBy = String(blockedBy || '').slice(0, 40)
  await save()
  return publicUser(user)
}

export async function unblockUser(id) {
  const users = await load()
  const user = users.find((item) => item.id === id)
  if (!user) throw new Error('Foydalanuvchi topilmadi.')

  user.status = 'active'
  user.blockedAt = null
  user.blockedBy = null
  await save()
  return publicUser(user)
}

export async function removeUser(id) {
  const users = await load()
  const index = users.findIndex((item) => item.id === id)
  if (index === -1) return false

  const target = users[index]
  if (target.role === OWNER_ROLE) throw new Error('OWNER akkauntini o‘chirib bo‘lmaydi.')
  if (target.role === 'superadmin' && users.filter((item) => item.role === 'superadmin').length <= 1) {
    throw new Error('Yagona superadminni o‘chirib bo‘lmaydi.')
  }

  users.splice(index, 1)
  await save()
  return true
}
