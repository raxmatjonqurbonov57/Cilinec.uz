// Shifokorlar chati: klinika xodimlari uchun umumiy suhbat (malaka oshirish).
// Xabarlar data/chat.json da saqlanadi, oxirgi 300 tasi qoladi.

import crypto from 'node:crypto'
import { readJson, writeJson } from './store.js'
const MAX_MESSAGES = 300

let configCache = null

async function loadConfig() {
  if (configCache) return configCache
  const parsed = await readJson('chat-config', null)
  configCache = { enabled: parsed?.enabled !== false }
  return configCache
}

async function saveConfig() {
  await writeJson('chat-config', configCache)
}

export async function isChatEnabled() {
  return (await loadConfig()).enabled
}

export async function setChatEnabled(value) {
  configCache = { enabled: Boolean(value) }
  await saveConfig()
  return configCache.enabled
}

let cache = null

async function load() {
  if (cache) return cache

  const parsed = await readJson('chat', null)
  const list = Array.isArray(parsed) ? parsed : parsed?.messages
  cache = Array.isArray(list) ? list.filter((item) => item?.id) : []

  return cache
}

async function save() {
  await writeJson('chat', { messages: cache })
}

export async function listChatMessages() {
  return (await load()).slice(-100).map((message) => ({ ...message }))
}

export async function clearChatMessages() {
  const messages = await load()
  messages.length = 0
  await save()
  return true
}

export async function addChatMessage(user, input) {
  const text = String(input?.text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500)

  if (!text) throw new Error('Xabar bo‘sh bo‘lmasin.')

  const messages = await load()
  const message = {
    id: crypto.randomUUID(),
    userId: user.id,
    username: user.username,
    role: user.role,
    text,
    createdAt: new Date().toISOString(),
  }

  messages.push(message)
  if (messages.length > MAX_MESSAGES) messages.splice(0, messages.length - MAX_MESSAGES)

  await save()
  return { ...message }
}

export async function editChatMessage(user, id, input) {
  const text = String(input?.text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500)

  if (!text) throw new Error('Xabar bo‘sh bo‘lmasin.')

  const messages = await load()
  const message = messages.find((item) => item.id === id)
  if (!message) throw new Error('Xabar topilmadi.')
  if (message.userId !== user.id && user.role !== 'superadmin') {
    throw new Error('Bu xabarni tahrirlashga ruxsat yo‘q.')
  }

  message.text = text
  message.editedAt = new Date().toISOString()
  await save()
  return { ...message }
}

export async function deleteChatMessage(user, id) {
  const messages = await load()
  const index = messages.findIndex((item) => item.id === id)
  if (index === -1) throw new Error('Xabar topilmadi.')

  const message = messages[index]
  if (message.userId !== user.id && user.role !== 'superadmin') {
    throw new Error('Bu xabarni o‘chirishga ruxsat yo‘q.')
  }

  messages.splice(index, 1)
  await save()
  return true
}
