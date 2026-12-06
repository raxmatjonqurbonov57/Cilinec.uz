// Chat moderatsiyasi: qo‘pol so‘zlar/haqorat va saytga qarshi salbiy tashviqot.
// Avval oddiy qoidalar, keyin Gemini AI tekshiruvi.

import { moderateChatMessage } from './gemini.js'
import { moderateWithGroq } from './groq.js'

const RULES = [
  // O‘zbekcha haqorat/qo‘pol so‘zlar
  /\b(ahmoq|tentak|jinni|esiz|ablah|harom|siktir|jalab|qangara|itvachcha)\b/i,
  // Ruscha haqoratlar
  /(дурак|идиот|тупой|сука|бляд|хуй|пизд|ебан|шлюх|дебил|мраз)/i,
  // Inglizcha haqoratlar
  /\b(fuck|shit|bitch|asshole|bastard|idiot)\b/i,
  // Sayt/klinikaga qarshi ochiq salbiy tashviqot
  /(sayt\w*\s+(yomon|firibgar|aldov|yaroqsiz|soxta)|klinika\w*\s+(yomon|firibgar|aldov|soxta)|firibgar|aldovchi|saytdan\s+foydalanmang)/i,
  // Bir gap ichida sayt/klinika + aldash, bormang, uyalish kabi salbiy chaqiriqlar
  /(sayt|klinika|cilinic|panel|admin)\w*[^.!?]{0,80}(aldab|aldov|firibgar|soxta|yaroqsiz|bormasin|bormang|uyalmasin|ishonmang)/i,
  /\bhech kim\s+(bu yerga\s+)?bormasin\b/i,
  /\b(uyalmasin|uyalsin)\b/i,
]

/**
 * @returns {Promise<{blocked: boolean, reason?: string}>}
 */
export async function screenChatMessage({ text, username }) {
  const value = String(text ?? '')

  if (RULES.some((rule) => rule.test(value))) {
    return { blocked: true, reason: 'Haqorat, qo‘pol so‘z yoki saytga qarshi salbiy matn.' }
  }

  // AI: avval Groq (bepul, kuniga 1000), keyin Gemini (kunlik limiti tugasa ham Groq ishlaydi)
  let ai = await moderateWithGroq({ text: value, username })
  if (!ai) ai = await moderateChatMessage({ text: value, username })
  if (!ai) console.warn('[guard] AI moderatsiya javob bermadi — faqat qoidalar ishladi.')

  if (ai?.verdict === 'block') {
    return { blocked: true, reason: ai.reason || 'AI xabarni nomaqbul deb baholadi.' }
  }

  return { blocked: false }
}
