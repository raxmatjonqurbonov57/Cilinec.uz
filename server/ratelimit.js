// IP bo‘yicha kunlik limit: bir IP bir kunda jami 5 soatgacha maslahatdan foydalanadi.
// Qo‘shimcha daqiqalik chegara ochiq endpoint orqali Gemini kvotasini yeb qo‘yishning oldini oladi.
//
// Sozlamalar (.env):
//   ADVISOR_DAILY_HOURS=5          — kunlik vaqt limiti (soat)
//   ADVISOR_RATE_PER_MINUTE=6      — bir daqiqada yuboriladigan xabarlar soni
//   ADVISOR_SESSION_GAP_MINUTES=10 — shu tanaffusdan keyin vaqt hisobi yangi sessiyadan boshlanadi

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FILE = process.env.ADVISOR_LIMIT_FILE || path.join(root, 'data', 'advisor-limits.json')
const MINUTE_MS = 60 * 1000
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000

export const DAILY_HOURS = Math.min(24, Math.max(0.01, Number(process.env.ADVISOR_DAILY_HOURS) || 5))
export const PER_MINUTE_LIMIT = Math.max(1, Number(process.env.ADVISOR_RATE_PER_MINUTE) || 6)
const DAILY_MS = DAILY_HOURS * 60 * 60 * 1000
const SESSION_GAP_MS = Math.max(1, Number(process.env.ADVISOR_SESSION_GAP_MINUTES) || 10) * MINUTE_MS

/** Mahalliy (Toshkent) kunning kaliti: 2026-11-25 */
const dayKey = (now) => new Date(now + TASHKENT_OFFSET_MS).toISOString().slice(0, 10)

/** Keyingi mahalliy yarim tun (limit shu vaqtda yangilanadi) */
const nextResetAt = (now) => {
  const local = new Date(now + TASHKENT_OFFSET_MS)
  const nextMidnightUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1)
  return nextMidnightUtc - TASHKENT_OFFSET_MS
}

const resetLabel = (resetAt) =>
  new Date(resetAt + TASHKENT_OFFSET_MS).toISOString().slice(11, 16)

/**
 * ip -> { day, usedMs, lastAt, count, stamps: number[] }
 *   usedMs  — kun bo‘yi faol suhbatga ketgan vaqt
 *   lastAt  — oxirgi xabar vaqti (tanaffusni hisoblash uchun)
 *   stamps  — oxirgi daqiqadagi so‘rovlar
 */
const buckets = new Map()

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'))
    if (!data || typeof data !== 'object') return
    const today = dayKey(Date.now())
    Object.entries(data).forEach(([ip, entry]) => {
      // Eski formatdagi yozuvlar (kunlik vaqt hisobisiz) tashlab yuboriladi
      if (!entry || entry.day !== today) return
      const usedMs = Math.max(0, Number(entry.usedMs) || 0)
      buckets.set(ip, {
        day: today,
        usedMs: Math.min(usedMs, DAILY_MS),
        lastAt: Number(entry.lastAt) || 0,
        count: Math.max(0, Number(entry.count) || 0),
        stamps: [],
      })
    })
  } catch {
    // Fayl hali yo‘q — birinchi ishga tushirish.
  }
}

load()

let saveTimer = null

function persist() {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    const snapshot = JSON.stringify(
      Object.fromEntries(
        [...buckets].map(([ip, entry]) => [
          ip,
          { day: entry.day, usedMs: entry.usedMs, lastAt: entry.lastAt, count: entry.count },
        ]),
      ),
    )
    fs.promises
      .mkdir(path.dirname(FILE), { recursive: true })
      .then(() => fs.promises.writeFile(FILE, snapshot, 'utf8'))
      .catch((error) => console.error('[limit] saqlash xatosi:', error.message))
  }, 400)
  if (typeof saveTimer.unref === 'function') saveTimer.unref()
}

function prune(now) {
  if (buckets.size < 2000) return
  const today = dayKey(now)
  for (const [ip, entry] of buckets) {
    if (entry.day !== today) buckets.delete(ip)
  }
}

/**
 * Bitta xabar uchun limitdan hisob yechadi.
 * @returns {{allowed: boolean, reason?: 'minute' | 'day', limitHours: number,
 *            usedSeconds: number, remainingSeconds: number, retryAfter: number,
 *            resetAt: number, resetLabel: string}}
 */
export function consumeAdvisorQuota(ip) {
  const key = String(ip || 'unknown')
  const now = Date.now()
  const today = dayKey(now)
  const resetAt = nextResetAt(now)

  const existing = buckets.get(key)
  const entry =
    existing && existing.day === today
      ? existing
      : { day: today, usedMs: 0, lastAt: 0, count: 0, stamps: [] }

  // Faol suhbat vaqtini qo‘shamiz; uzoq tanaffusdan keyin yangi sessiya boshlanadi
  if (entry.lastAt && now - entry.lastAt <= SESSION_GAP_MS) {
    entry.usedMs += now - entry.lastAt
  }
  entry.lastAt = now

  const usedSeconds = Math.round(entry.usedMs / 1000)
  const base = {
    limitHours: DAILY_HOURS,
    usedSeconds,
    remainingSeconds: Math.max(0, Math.round((DAILY_MS - entry.usedMs) / 1000)),
    resetAt,
    resetLabel: resetLabel(resetAt),
  }

  // 1) Daqiqalik himoya — kvotani to‘satdan yeb qo‘yishning oldini oladi
  entry.stamps = entry.stamps.filter((stamp) => now - stamp < MINUTE_MS)
  if (entry.stamps.length >= PER_MINUTE_LIMIT) {
    buckets.set(key, entry)
    return {
      allowed: false,
      reason: 'minute',
      ...base,
      retryAfter: Math.max(1, Math.ceil((MINUTE_MS - (now - entry.stamps[0])) / 1000)),
    }
  }

  // 2) Kunlik 5 soatlik limit
  if (entry.usedMs >= DAILY_MS) {
    buckets.set(key, entry)
    return {
      allowed: false,
      reason: 'day',
      ...base,
      remainingSeconds: 0,
      retryAfter: Math.max(1, Math.ceil((resetAt - now) / 1000)),
    }
  }

  entry.stamps.push(now)
  entry.count += 1
  buckets.set(key, entry)
  prune(now)
  persist()

  return { allowed: true, ...base }
}
