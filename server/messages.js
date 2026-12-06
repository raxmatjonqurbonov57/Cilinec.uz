// Saytdan kelgan qo‘ng‘iroq so‘rovlari (bron formasi) — admin panelidagi “Xabarlar” bo‘limi uchun.

import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dataFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'messages.json')
const RATE_WINDOW_MS = 15 * 60 * 1000
const RATE_LIMIT = 5
const received = new Map()

let cache = null

async function load() {
  if (cache) return cache

  try {
    const parsed = JSON.parse(await fs.readFile(dataFile, 'utf8'))
    const list = Array.isArray(parsed) ? parsed : parsed?.messages
    cache = Array.isArray(list) ? list.filter((item) => item?.id) : []
  } catch {
    cache = []
  }

  return cache
}

async function save() {
  await fs.mkdir(path.dirname(dataFile), { recursive: true })
  await fs.writeFile(dataFile, JSON.stringify({ messages: cache }, null, 2), 'utf8')
}

/** Bir manzildan spam bo‘lmasin: 15 daqiqada 5 ta so‘rov. Qolgan sekundni qaytaradi. */
export function bookingWaitSeconds(ip) {
  const now = Date.now()
  const key = String(ip || 'unknown')
  const stamps = (received.get(key) ?? []).filter((stamp) => now - stamp < RATE_WINDOW_MS)
  received.set(key, stamps)

  if (stamps.length >= RATE_LIMIT) {
    return Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - stamps[0])) / 1000))
  }

  stamps.push(now)
  return 0
}

export async function addMessage(input) {
  const name = String(input?.name ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  const phone = String(input?.phone ?? '')
    .replace(/[^\d+\s()-]/g, '')
    .trim()
    .slice(0, 24)
  const service = String(input?.service ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input?.date ?? '')) ? String(input.date) : ''

  if (name.length < 2) throw new Error('Ismingizni kiriting.')
  if (phone.replace(/\D/g, '').length < 9) throw new Error('Telefon raqamni to‘g‘ri kiriting.')

  const messages = await load()
  const message = {
    id: crypto.randomUUID(),
    name,
    phone,
    service,
    date,
    createdAt: new Date().toISOString(),
  }

  messages.push(message)
  // Eski yozuvlar cheksiz yig‘ilib qolmasin
  if (messages.length > 500) messages.splice(0, messages.length - 500)

  await save()
  return { ...message }
}

export async function listMessages() {
  const messages = await load()
  return messages
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((message) => ({ ...message }))
}

export async function removeMessage(id) {
  const messages = await load()
  const index = messages.findIndex((message) => message.id === id)
  if (index === -1) return false

  messages.splice(index, 1)
  await save()
  return true
}
