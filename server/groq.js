// Groq (bepul tier): chat moderatsiyasi uchun OpenAI-mos API.
// Gemini limiti tugasa ham AI tekshiruvi ishlashda davom etadi.

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const MODEL = process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b'

export function groqReady() {
  return Boolean(process.env.GROQ_API_KEY?.trim())
}

/**
 * Chat xabarini AI bilan tekshiradi.
 * @returns {Promise<{verdict: 'ok'|'block', reason: string}|null>}
 */
export async function moderateWithGroq({ text, username }) {
  const apiKey = process.env.GROQ_API_KEY?.trim()
  if (!apiKey) return null

  const prompt = `Chatdagi xabar:
- muallif: ${username}
- matn: "${String(text).slice(0, 500)}"

Bu xabarda haqorat, qo‘pol so‘z, tahdid, spam yoki sayt/klinikaga qarshi ochiq salbiy tashviqot bormi?
Oddiy tanqid va tibbiy muhokama — ruxsat. Faqat JSON: {"verdict":"ok","reason":"qisqa o‘zbekcha sabab"} yoki {"verdict":"block","reason":"sabab"}.`

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(GROQ_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: MODEL,
          temperature: 0,
          max_tokens: 500,
          reasoning_effort: 'low',
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Sen klinika ichki chatining moderatorisan. Haqorat, qo‘pol so‘z, tahdid va saytga qarshi ochiq salbiy tashviqotni bloklaysan. Faqat JSON qaytarasan.',
            },
            { role: 'user', content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(10000),
      })

      if (!response.ok) {
        if (response.status === 429 && attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 700))
          continue
        }
        console.error('[guard] Groq moderatsiya xatosi:', response.status)
        return null
      }

      const data = await response.json()
      const raw = data?.choices?.[0]?.message?.content?.trim()
      if (!raw) return null

      const parsed = JSON.parse(raw)
      return {
        verdict: parsed?.verdict === 'block' ? 'block' : 'ok',
        reason: String(parsed?.reason ?? '').slice(0, 160),
      }
    } catch (error) {
      if (attempt === 1) {
        console.error('[guard] Groq moderatsiya javob bermadi:', error.message)
        return null
      }
    }
  }

  return null
}
