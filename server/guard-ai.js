// Akkaunt so‘rovlarini tekshirish: oddiy qoidalar + Gemini AI.
// Xavfli so‘rov bloklanadi (shu login/email 30 daqiqa qabul qilinmaydi),
// shubhalisi esa yaratiladi-yu, superadmin panelida ogohlantirish bilan ko‘rsatiladi.

import { reviewSignup } from './gemini.js'

const HOUR_MS = 60 * 60 * 1000
const SIGNUPS_PER_HOUR = 8
const BLOCK_MINUTES = 30

const signupStamps = new Map() // ip -> number[]
const blockedKeys = new Map() // login|email -> until (ms)

const DISPOSABLE_EMAIL =
  /(mailinator|tempmail|10minutemail|guerrillamail|yopmail|trashmail|sharklasers|maildrop|getnada|temp-mail)/i
const UNSAFE_TEXT = /[<>]|javascript:|onerror=|onload=|script/i

const keyOf = (username, email) => `${String(username).toLowerCase()}|${String(email).toLowerCase()}`

/** Bloklangan so‘rov uchun qolgan daqiqa (0 — blok yo‘q) */
export function blockedKeyMinutes(key) {
  const until = blockedKeys.get(key) ?? 0
  if (until <= Date.now()) {
    blockedKeys.delete(key)
    return 0
  }
  return Math.max(1, Math.ceil((until - Date.now()) / 60000))
}

export function blockKey(key, minutes = BLOCK_MINUTES) {
  blockedKeys.set(key, Date.now() + minutes * 60000)
}

function countSignups(ip) {
  const now = Date.now()
  const stamps = (signupStamps.get(ip) ?? []).filter((stamp) => now - stamp < HOUR_MS)
  signupStamps.set(ip, stamps)
  return stamps.length
}

function noteSignup(ip) {
  const stamps = signupStamps.get(ip) ?? []
  stamps.push(Date.now())
  signupStamps.set(ip, stamps)

  // Xotira cheksiz o‘smasin
  if (signupStamps.size > 5000) {
    const now = Date.now()
    for (const [key, list] of signupStamps) {
      if (!list.some((stamp) => now - stamp < HOUR_MS)) signupStamps.delete(key)
    }
  }
}

/**
 * @returns {Promise<{verdict: 'ok'|'suspect'|'block'|'bootstrap'|'unchecked', reason: string}>}
 */
export async function screenSignup({ username, email, role, ip, failedLogins }) {
  const requests = countSignups(ip) + 1
  noteSignup(ip)

  if (UNSAFE_TEXT.test(username) || UNSAFE_TEXT.test(email)) {
    return { verdict: 'block', reason: 'Login yoki emailda ruxsatsiz belgilar bor.' }
  }
  if (email && DISPOSABLE_EMAIL.test(email)) {
    return { verdict: 'block', reason: 'Bir martalik (vaqtinchalik) email manzili.' }
  }
  if (requests > SIGNUPS_PER_HOUR) {
    return { verdict: 'block', reason: 'Bitta manzildan juda ko‘p akkaunt so‘rovi yuborilgan.' }
  }
  if (failedLogins >= 10) {
    return { verdict: 'block', reason: 'Shu manzildan ko‘p marta noto‘g‘ri login urinilgan.' }
  }

  const ai = await reviewSignup({ username, email, role, ip, requests, failedLogins })

  if (ai?.verdict === 'block') {
    return { verdict: 'block', reason: ai.reason || 'AI so‘rovni xavfli deb baholadi.' }
  }
  if (ai?.verdict === 'suspect') {
    return { verdict: 'suspect', reason: ai.reason || 'AI so‘rovni shubhali deb baholadi.' }
  }
  if (ai?.verdict === 'ok') {
    return { verdict: 'ok', reason: ai.reason || 'AI tekshiruvi toza.' }
  }

  return { verdict: 'unchecked', reason: 'AI kaliti yo‘q — oddiy xavfsizlik qoidalari tekshirildi.' }
}

export { keyOf }
