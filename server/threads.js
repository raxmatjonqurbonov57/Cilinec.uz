// Bemor ↔ shifokor chati: AI shikoyatni yo‘nalishga ajratadi, shifokor panelda
// javob beradi, bemor saytdagi chatda ko‘radi. Suhbatlar data/threads.json da.
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dataFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'threads.json')

let cache = null
let saving = Promise.resolve()

const clean = (value, max = 800) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

async function load() {
  if (cache) return cache
  try {
    const parsed = JSON.parse(await fs.readFile(dataFile, 'utf8'))
    cache = Array.isArray(parsed?.threads) ? parsed.threads : []
  } catch {
    cache = []
  }
  return cache
}

// Ketma-ket yozish: bir vaqtda kelgan ikki xabar faylni buzmasin.
function save() {
  saving = saving.then(async () => {
    await fs.mkdir(path.dirname(dataFile), { recursive: true })
    await fs.writeFile(dataFile, JSON.stringify({ threads: cache }, null, 2), 'utf8')
  })
  return saving
}

export async function listThreads() {
  const threads = await load()
  return [...threads].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}

export async function getThread(id) {
  return (await load()).find((thread) => thread.id === id) ?? null
}

export async function createThread({ patientName, direction, doctorName }) {
  const threads = await load()
  const now = new Date().toISOString()
  const thread = {
    id: crypto.randomUUID(),
    token: crypto.randomBytes(16).toString('hex'),
    patientName: clean(patientName, 60) || 'Bemor',
    direction: clean(direction, 80),
    doctorName: clean(doctorName, 80),
    status: 'Yangi',
    createdAt: now,
    updatedAt: now,
    messages: [],
  }
  threads.push(thread)
  await save()
  return thread
}

export async function addThreadMessage(id, message) {
  const thread = await getThread(id)
  if (!thread) return null

  const entry = {
    id: crypto.randomUUID(),
    from: message.from === 'doctor' ? 'doctor' : message.from === 'ai' ? 'ai' : 'patient',
    author: clean(message.author, 60) || 'Bemor',
    text: clean(message.text, 800),
    createdAt: new Date().toISOString(),
  }
  thread.messages.push(entry)
  thread.updatedAt = entry.createdAt
  thread.status = entry.from === 'doctor' ? 'Javob berildi' : entry.from === 'patient' ? 'Bemordan xabar' : thread.status
  await save()
  return entry
}
