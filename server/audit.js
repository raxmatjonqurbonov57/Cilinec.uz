// Hodisalar jurnali: loginlar, akkauntlar, bloklangan xabarlar, bronlar, chat.
// Faqat OWNER (va bloklangan xabarlar bo‘yicha superadmin) ko‘radi.

import crypto from 'node:crypto'
import { readJson, writeJson } from './store.js'
const MAX_EVENTS = 800

let cache = null

async function save() {
  await writeJson('audit', { events: cache })
}

async function load() {
  if (cache) return cache

  const parsed = await readJson('audit', null)
  const list = Array.isArray(parsed) ? parsed : parsed?.events
  cache = Array.isArray(list) ? list.filter((event) => event?.id && event?.type) : []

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
