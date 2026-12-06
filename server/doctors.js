import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dataFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'doctors.json')

const SEED = [
  {
    name: 'Dilnoza Ahmedova',
    role: 'Kardiolog · 15 yillik tajriba',
    text: 'Yurak ishemik kasalligi va arterial gipertenziya bo‘yicha mutaxassis.',
  },
  {
    name: 'Sardor Karimov',
    role: 'Nevrolog · 12 yillik tajriba',
    text: 'Migren, nevropatiya va uyqu buzilishlarini davolash bilan shug‘ullanadi.',
  },
  {
    name: 'Malika Nazarova',
    role: 'Pediatr · 10 yillik tajriba',
    text: 'Bolalar immuniteti, rivojlanishi va emlash jadvali bo‘yicha maslahatchi.',
  },
]

let cache = null

function initialsOf(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

async function save() {
  await fs.mkdir(path.dirname(dataFile), { recursive: true })
  await fs.writeFile(dataFile, JSON.stringify(cache, null, 2), 'utf8')
}

async function load() {
  if (cache) return cache

  try {
    const parsed = JSON.parse(await fs.readFile(dataFile, 'utf8'))
    const list = Array.isArray(parsed) ? parsed : parsed?.doctors
    cache = Array.isArray(list) ? list.filter((item) => item?.id && item?.name) : []
  } catch {
    cache = SEED.map((doctor) => ({ id: crypto.randomUUID(), initials: initialsOf(doctor.name), ...doctor }))
    await save()
  }

  return cache
}

export async function listDoctors() {
  return (await load()).map((doctor) => ({ ...doctor }))
}

export async function addDoctor(input) {
  const name = String(input?.name ?? '').replace(/\s+/g, ' ').trim()
  const role = String(input?.role ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  const text = String(input?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 400)

  if (name.length < 3) throw new Error('Shifokor ismini kiriting (kamida 3 harf).')

  const doctors = await load()
  if (doctors.some((doctor) => doctor.name.toLowerCase() === name.toLowerCase())) {
    throw new Error('Bu ismli shifokor allaqachon ro‘yxatda bor.')
  }

  const doctor = { id: crypto.randomUUID(), initials: initialsOf(name), name, role, text }
  doctors.push(doctor)
  await save()
  return { ...doctor }
}

export async function removeDoctor(id) {
  const doctors = await load()
  const index = doctors.findIndex((doctor) => doctor.id === id)
  if (index === -1) return false

  doctors.splice(index, 1)
  await save()
  return true
}
