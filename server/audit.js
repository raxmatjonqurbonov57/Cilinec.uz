// Hodisalar jurnali: loginlar, akkauntlar, bloklangan xabarlar, bronlar, chat.
// Faqat OWNER (va bloklangan xabarlar bo‘yicha superadmin) ko‘radi.

import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dataFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'audit.json')
const MAX_EVENTS = 800

let cache = null

async function save() {
  await fs.mkdir(path.dirname(dataFile), { recursive: true })
  await fs.writeFile(dataFile, JSON.stringify({ events: cache }, null, 2), 'utf8')
}

async function load() {
  if (cache) return cache

  try {
    const parsed = JSON.parse(await fs.readFile(dataFile, 'utf8'))
    const list = Array.isArray(parsed) ? parsed : parsed?.events
    cache = Array.isArray(list) ? list.filter((event) => event?.id && event?.type) : []
  } catch {
    cache = []
  }

  return cache
}

export async function addAudit(type, { username = '', detail = '', reason = '' } = {}) {
  const events = await load()
  const entry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    type: String(type).slice(0, 40),
    username: String(username || '—').slice(0, 40),
    detail: String(detail || '').slice(0, 500),
    reason: String(reason || '').slice(0, 200),
  }

  events.push(entry)
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS)
  await save()
  return entry
}

export async function listAudit(limit = 200) {
  const events = await load()
  return events.slice(-limit).reverse()
}
