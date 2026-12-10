// Ma'lumot saqlash qatlami.
//
// Ikki rejim:
//   1) TURSO_DATABASE_URL berilgan bo‘lsa — barcha JSON hujjatlar Turso (libSQL)
//      bazasidagi kv jadvalida saqlanadi. Render free rejada fayl tizimi
//      vaqtinchalik bo‘lgani uchun bu rejim ishlatiladi.
//   2) Render’dan tashqarida — lokal `data/<nom>.json` fayllari (dev uchun).
//
// Render’da (RENDER muhit o‘zgaruvchisi bor) TURSO_DATABASE_URL bo‘lmasa,
// lokal faylga jimgina yozish yo‘q: har bir o‘qish/yozish `StoreError`
// beradi. Sababi — Render free rejada disk vaqtinchalik, fayl har deployda
// yo‘qoladi va foydalanuvchi buni sezmay qoladi.

//
// Hujjat nomi — fayl nomi bilan bir xil: 'doctors', 'threads', 'users', ...

import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data')

const TURSO_URL = String(process.env.TURSO_DATABASE_URL ?? '').trim()
const TURSO_TOKEN = String(process.env.TURSO_AUTH_TOKEN ?? '').trim()

export const usingDatabase = Boolean(TURSO_URL)

// Render o‘z muhitida RENDER=true (va RENDER_SERVICE_ID) beradi.
const onRender = Boolean(process.env.RENDER) || Boolean(process.env.RENDER_SERVICE_ID)
/** Render’da baza manzili yo‘q: lokal faylga qaytish taqiqlanadi. */
export const databaseMissing = !usingDatabase && onRender

/** Baza xatosi: chaqiruvchi buni ushlab, foydalanuvchiga aniq javob beradi. */
export class StoreError extends Error {
  constructor(message, cause) {
    super(message, cause ? { cause } : undefined)
    this.name = 'StoreError'
  }
}

/** Turso kabi masofaviy manzil token talab qiladi. */
const remoteUrl = /^(libsql|https?|wss?):\/\//i.test(TURSO_URL)

let client = null
let schemaReady = null

const DB_TIMEOUT_MS = 10_000

/** Baza javob bermasa, so‘rov osilib qolmasin. */
function withTimeout(promise, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new StoreError(`${label}: ${DB_TIMEOUT_MS / 1000} soniya ichida javob bo‘lmadi.`))
    }, DB_TIMEOUT_MS)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

async function db() {
  if (!TURSO_URL) return null
  if (remoteUrl && !TURSO_TOKEN) {
    throw new StoreError('TURSO_AUTH_TOKEN yo‘q: Turso bazasi uchun token kerak.')
  }
  if (!schemaReady) {
    schemaReady = (async () => {
      const { createClient } = await import('@libsql/client')
      client = createClient({ url: TURSO_URL, authToken: TURSO_TOKEN || undefined })
      await withTimeout(
        client.execute(
          'CREATE TABLE IF NOT EXISTS kv (name TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)',
        ),
        'Turso bazasiga ulanish',
      )
      return client
    })().catch((error) => {
      schemaReady = null
      throw new StoreError(`Turso bazasiga ulanib bo‘lmadi: ${error.message}`, error)
    })
  }
  return schemaReady
}

/** Server ishga tushganda baza haqiqatan ishlayotganini tekshiradi. */
export async function checkDatabase() {
  if (!usingDatabase) return
  const connection = await db()
  await withTimeout(connection.execute('SELECT 1'), 'Turso bazasi tekshiruvi')
}

export function dataFile(name) {
  return path.join(DATA_DIR, `${name}.json`)
}

function missingDatabaseError() {
  return new StoreError(
    'TURSO_DATABASE_URL yo‘q: Render’da fayllar doimiy saqlanmaydi. Environment’ga Turso URL va token qo‘shing.',
  )
}

/** JSON hujjatni o‘qiydi. Hujjat yo‘q bo‘lsa — `fallback`. Xato bo‘lsa — `StoreError`. */
export async function readJson(name, fallback = null) {
  if (databaseMissing) throw missingDatabaseError()
  if (!usingDatabase) {
    let text
    try {
      text = await fs.readFile(dataFile(name), 'utf8')
    } catch (error) {
      if (error.code === 'ENOENT') return fallback
      throw new StoreError(`“${name}” faylini o‘qib bo‘lmadi: ${error.message}`, error)
    }
    try {
      return JSON.parse(text)
    } catch (error) {
      throw new StoreError(`“${name}” fayli buzilgan (noto‘g‘ri JSON): ${error.message}`, error)
    }
  }

  const connection = await db()
  let result
  try {
    result = await withTimeout(
      connection.execute({ sql: 'SELECT value FROM kv WHERE name = ?', args: [name] }),
      `“${name}” o‘qish`,
    )
  } catch (error) {
    throw new StoreError(`Turso bazasidan “${name}” o‘qib bo‘lmadi: ${error.message}`, error)
  }
  if (!result.rows.length) return fallback
  try {
    return JSON.parse(result.rows[0].value)
  } catch (error) {
    throw new StoreError(`Turso bazasidagi “${name}” yozuvi buzilgan: ${error.message}`, error)
  }
}

/** JSON hujjatni yozadi (to‘liq almashtiriladi). Xato bo‘lsa — `StoreError`. */
export async function writeJson(name, value) {
  if (databaseMissing) throw missingDatabaseError()
  const text = JSON.stringify(value)

  if (!usingDatabase) {
    try {
      await fs.mkdir(path.dirname(dataFile(name)), { recursive: true })
      await fs.writeFile(dataFile(name), JSON.stringify(value, null, 2), 'utf8')
    } catch (error) {
      throw new StoreError(`“${name}” fayliga yozib bo‘lmadi: ${error.message}`, error)
    }
    return
  }

  const connection = await db()
  try {
    await withTimeout(
      connection.execute({
        sql: 'INSERT INTO kv (name, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        args: [name, text, new Date().toISOString()],
      }),
      `“${name}” yozish`,
    )
  } catch (error) {
    throw new StoreError(`Turso bazasiga “${name}” yozib bo‘lmadi: ${error.message}`, error)
  }
}

/** Xato bo‘lsa jurnalga yozadi va `false` qaytaradi — chaqiruvchi oqimni to‘xtatmaydi. */
export async function writeJsonSafe(name, value) {
  try {
    await writeJson(name, value)
    return true
  } catch (error) {
    console.error(`[store] XATO: ${error.message}`)
    return false
  }
}
