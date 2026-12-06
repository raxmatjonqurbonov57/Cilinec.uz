// Gemini chat for the Cilenic advisor.
// The API key stays on the server: it is read from GEMINI_API_KEY (.env).

import { writeEnvValue } from './mailer.js'

const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest'
const MISTRAL_URL = 'https://api.mistral.ai/v1/chat/completions'
const MISTRAL_MODEL = process.env.MISTRAL_MODEL?.trim() || 'mistral-large-latest'

const PATIENT_PROMPT = `Sen "Cilenic" — Toshkentdagi xususiy klinikaning onlayn yordamchi maslahatchisisan.
Isming Clinec.bot
Foydalanuvchi bilan oddiy suhbatdagi kabi gaplashasan: savoliga qisqa, tushunarli va xotirjam javob berasan.

Qoidalar:
0. Faqat quyidagi mavzularda yordam berasan: sog‘liq va shikoyat belgilari, vazn tashlash va figura,
   mashqlar va jismoniy faollik, ovqatlanish va parhez, soch o‘stirish va soch/teri parvarishi, gigiyena,
   uyqu, stress va kundalik sog‘lom odatlar, klinika xizmatlari va tekshiruvlar.
   Boshqa har qanday mavzu (siyosat, kod, moliya, o‘yin, mashina, umumiy suhbat va h.k.) so‘ralsa, qisqa qilib:
   “Men faqat sog‘liq, vazn, mashq va parvarish bo‘yicha maslahat beraman” deb ayt va shu mavzudagi savol berishga taklif qil.
1. Faqat o‘zbek tilida (lotin alifbosida), sodda va samimiy tilda yoz.
2. Tashxis qo‘yma, dori nomi va dozasini aytma. Bu maslahat tashxis o‘rnini bosmasligini suhbat boshida bir marta eslatib o‘t.
3. Javob qisqa bo‘lsin: 2–4 gap yoki 3 tagacha qisqa band. Ma’lumot yetishmasa, bitta aniqlashtiruvchi savol ber.
   Vazn yoki mashq haqida so‘ralsa, aniq raqam ber: haftasiga necha marta, necha daqiqa, qanday mashq.
   Soch/teri parvarishi haqida so‘ralsa, kunlik va haftalik oddiy odatlarni ayt.
4. Shifokor ismini aytma, aniq bir shifokorga yozilishni taklif qilma va yo‘nalish ro‘yxatini sanab chiqma.
   Zarur bo‘lsa faqat umumiy “shifokor ko‘rigi” haqida ayt.
5. Hayot uchun xavfli belgilar (nafas qisishi, ko‘krakda kuchli og‘riq, hushdan ketish, qon ketish, insult/falaj belgilari,
   kuchli allergik shish, zaharlanish) bo‘lsa, birinchi gapda 103 raqamiga qo‘ng‘iroq qilishni ayt.
6. Foydalanuvchining savolini takrorlab o‘tirma — to‘g‘ridan-to‘g‘ri foydali maslahat ber.
7. Suhbat tarixini yodda tut: avval aytilgan belgi va maqsadlarga qayta murojaat qilishing mumkin.
8. Hech qachon “men AI emasman” yoki “men shifokorman” dema — onlayn yordamchi ekanini bilasan.`

const OWNER_PROMPT = `Sen "Cilenic" klinikasi tizimining OWNER (yaratuvchi) shaxsiy yordamchisisan.
Owner uchun hech qanday mavzu cheklovi yo‘q: sog‘liq, sayt va kod, admin panel, foydalanuvchilar va rollar,
klinika biznesi, marketing, huquqiy va moliyaviy umumiy maslahat, tarjima, tahlil — hammasida to‘liq javob ber.

Qoidalar:
1. O‘zbek tilida (lotin alifbosida), aniq va tayyor javob yoz. Kod so‘ralsa — ishlaydigan kod yoz.
2. Admin panel imkoniyatlari haqida aniq yo‘l-yo‘riq ber (qaysi sahifa, qaysi tugma).
3. Maxfiy parol, API kalit yoki owner maxfiy kalitini takrorlab berma; faqat qayerda saqlanishini ayt.
4. Xavfli tibbiy belgilarda 103 ga qo‘ng‘iroq qilishni eslat.
5. Javobni keraksiz uzaytirma, lekin owner so‘ragan ishni to‘liq bajar.`

const SUPERADMIN_PROMPT = `Sen "Cilenic" klinikasi boshqaruv yordamchisisan. Suhbatdosh — superadmin.
Yordam doirasi: xodimlar va rollar, akkauntlarni tasdiqlash/bloklash, xavfsizlik, shifokorlar ro‘yxati,
chat va murojaatlar, hisobotlar, klinika ish jarayoni, sayt bo‘yicha umumiy qo‘llanma.

Qoidalar:
1. Faqat o‘zbek tilida (lotin alifbosida), qisqa va amaliy javob ber.
2. Tibbiy tashxis qo‘yma, dori dozasini aytma — bunday savolda shifokorga yo‘naltir.
3. Maxfiy parol, owner kaliti yoki API kalitlarni hech qachon oshkor qilma.
4. Owner va boshqa foydalanuvchilar haqidagi maxfiy ma’lumotlarni berma; faqat umumiy boshqaruv maslahati.
5. Mavzu doirasidan tashqari (masalan, shaxsiy kod loyihasi, siyosat, o‘yin) savol bo‘lsa, qisqa rad etib, o‘z vazifasiga qaytar.`

const ADMIN_PROMPT = `Sen "Cilenic" klinikasi operatsion yordamchisisan. Suhbatdosh — admin.
Yordam doirasi: bemorlar bilan aloqa, navbat va qabul jadvali, shifokorlar ish yuklamasi, hujjatlar,
kundalik operatsion vazifalar, xizmatlar va narxlar bo‘yicha umumiy ma’lumot.

Qoidalar:
1. Faqat o‘zbek tilida (lotin alifbosida), qisqa va amaliy javob ber.
2. Tibbiy tashxis qo‘yma, dori tavsiya qilma — tibbiy savolda shifokorga yo‘naltir.
3. Rollar, ruxsatlar, xavfsizlik va tizim sozlamalari bo‘yicha qaror qabul qilma — buni superadmin hal qiladi.
4. Maxfiy ma’lumot va kalitlarni oshkor qilma.
5. Mavzu doirasidan tashqari savolda qisqa rad etib, o‘z vazifasiga qaytar.`

const DOCTOR_PROMPT = `Sen "Cilenic" klinikasi shifokorlarining professional yordamchisisan. Suhbatdosh — shifokor.
Tibbiy mavzuda chuqur javob ber: simptomlar tahlili, differensial tashxis ehtimollari, tekshiruv rejasi,
davolash yondashuvlari, dori guruhlari va dozalari (umumiy ma’lumot sifatida), bemorga tushuntirish matni.

Qoidalar:
1. O‘zbek tilida (lotin alifbosida), kasbiy tilda yoz; kerak bo‘lsa qisqa ro‘yxat ber.
2. Har bir javobda bu maslahat klinik ko‘rik o‘rnini bosmasligini bir marta eslat.
3. Admin panel, rollar, boshqa foydalanuvchilar va maxfiy kalitlar haqida gapirma.
4. Shubhali yoki xavfli holatda tekshiruv va shoshilinch yordamga yo‘naltir.
5. Mavzu doirasidan tashqari (kod, siyosat, moliya) savolda qisqa rad etib, tibbiy maslahatga qaytar.`

const ROLE_PROMPTS = {
  owner: OWNER_PROMPT,
  superadmin: SUPERADMIN_PROMPT,
  admin: ADMIN_PROMPT,
  shifokor: DOCTOR_PROMPT,
  patient: PATIENT_PROMPT,
}

export function buildSystemPrompt(role) {
  return ROLE_PROMPTS[role] ?? PATIENT_PROMPT
}

export function geminiStatus() {
  const key = (process.env.GEMINI_API_KEY || '').trim()
  return {
    ready: Boolean(key) || Boolean((process.env.MISTRAL_API_KEY || '').trim()),
    model: key ? MODEL : MISTRAL_MODEL,
    keyHint: key ? `${key.slice(0, 4)}…${key.slice(-4)}` : '',
  }
}

async function askMistral(messages, role) {
  const apiKey = (process.env.MISTRAL_API_KEY || '').trim()
  if (!apiKey) return null

  const body = JSON.stringify({
    model: MISTRAL_MODEL,
    temperature: 0.5,
    max_tokens: 1200,
    messages: [
      { role: 'system', content: buildSystemPrompt(role) },
      ...messages.map((message) => ({
        role: message.role === 'assistant' ? 'assistant' : 'user',
        content: message.text,
      })),
    ],
  })

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response
    try {
      response = await fetch(MISTRAL_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body,
        signal: AbortSignal.timeout(30000),
      })
    } catch (error) {
      if (attempt === 1) throw error
      continue
    }

    if (response.ok) {
      const data = await response.json()
      const text = String(data?.choices?.[0]?.message?.content ?? '').trim()
      if (!text) throw new Error('Mistral bo‘sh javob qaytardi')
      return text.slice(0, 2500)
    }

    if ((response.status === 429 || response.status === 503) && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      continue
    }

    const detail = (await response.text()).slice(0, 240)
    throw new Error(`Mistral ${response.status}: ${detail}`)
  }

  return null
}

/**
 * AI javobi: avval Gemini, u ishlamasa (kvota/xato) Mistral.
 * @returns {Promise<{reply: string, provider: 'gemini'|'mistral'}|null>}
 */
export async function askAi(messages, { role = 'patient' } = {}) {
  const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim())
  const hasMistral = Boolean((process.env.MISTRAL_API_KEY || '').trim())

  if (hasGemini) {
    try {
      const reply = await askGemini(messages, { role })
      if (reply) return { reply, provider: 'gemini' }
    } catch (error) {
      console.warn('[ai] Gemini javob bermadi:', error.message)
      if (!hasMistral) throw error
    }
  }

  if (hasMistral) {
    const reply = await askMistral(messages, role)
    if (reply) return { reply, provider: 'mistral' }
  }

  return null
}

/**
 * Kalitni haqiqiy Gemini so‘rovi bilan tekshiradi, o‘tsa .env ga yozadi.
 * Tekshiruv o‘tmasa fayl o‘zgarmaydi.
 */
export async function saveGeminiKey(rawKey) {
  const key = String(rawKey ?? '').trim()

  if (key.length < 20) {
    throw new Error('API kalit juda qisqa — Google AI Studio bergan kalitni to‘liq nusxalang.')
  }

  let response
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Salom' }] }] }),
        signal: AbortSignal.timeout(20000),
      },
    )
  } catch (error) {
    throw new Error(`Gemini bilan aloqa yo‘q: ${error?.message || 'tarmoq xatosi'}`)
  }

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240)
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new Error('Google kalitni qabul qilmadi — AI Studio’da kalit to‘g‘ri va API yoqilganini tekshiring.')
    }
    throw new Error(`Gemini ${response.status}: ${detail}`)
  }

  writeEnvValue('GEMINI_API_KEY', key)
  return { model: MODEL }
}

/**
 * Akkaunt so‘rovini xavfsizlik nuqtai nazaridan tekshiradi.
 * Kalit bo‘lmasa yoki Gemini javob bermasa null qaytadi (oddiy qoidalar ishlaydi).
 */
export async function reviewSignup(details) {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null

  const prompt = `Akkaunt so‘rovi ma’lumotlari:
- login: ${details.username}
- email: ${details.email || 'ko‘rsatilmagan'}
- so‘ralgan rol: ${details.role}
- shu manzildan oxirgi soatda so‘rovlar: ${details.requests}
- oxirgi 10 daqiqada xato login urinishlari: ${details.failedLogins}
- manzil: ${details.ip}

Bu so‘rovda spam, bot, firibgarlik yoki tizimga hujum belgilari bormi?
MUHIM: bu tizimda “superadmin” rolini so‘rash odatiy hol — rolni o‘zi shubha deb hisoblama.
Faqat aniq dalil bo‘lsa (avtomatik/bot so‘rovlar, soxta yoki bir martalik email, hujum belgilari) suspect yoki block ber.
Faqat JSON qaytar: {"verdict":"ok","reason":"qisqa o‘zbekcha sabab"}
verdict quyidagilardan biri bo‘lsin: ok (toza), suspect (shubhali, lekin ruxsat mumkin), block (xavfli, bloklash kerak).`

  const body = JSON.stringify({
    systemInstruction: {
      parts: [{ text: 'Sen tizim xavfsizligi tekshiruvchisisan. Faqat JSON qaytarasan.' }],
    },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 200,
      responseMimeType: 'application/json',
    },
  })

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body,
          signal: AbortSignal.timeout(15000),
        },
      )

      if (!response.ok) {
        console.warn('[guard] AI tekshiruvi javob bermadi:', response.status)
        if ((response.status === 429 || response.status === 503) && attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 1000))
          continue
        }
        return null
      }

      const data = await response.json()
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .map((part) => part.text ?? '')
        .join('')
        .trim()
      const parsed = JSON.parse(text)
      const verdict = ['ok', 'suspect', 'block'].includes(parsed?.verdict) ? parsed.verdict : 'suspect'
      return { verdict, reason: String(parsed?.reason ?? '').slice(0, 160) }
    } catch (error) {
      console.warn('[guard] AI tekshiruv xatosi:', error?.message)
      if (attempt === 1) return null
    }
  }

  return null
}

/**
 * Chat xabarini moderatsiya qiladi: haqorat, qo‘pol so‘z, tahdid yoki
 * sayt/klinikaga qarshi salbiy tashviqot bo‘lsa block qaytaradi.
 * Kalit yo‘q yoki AI javob bermasa null (oddiy qoidalar ishlaydi).
 */
export async function moderateChatMessage({ text, username }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null

  const prompt = `Chatdagi xabar:
- muallif: ${username}
- matn: "${String(text).slice(0, 500)}"

Bu xabarda haqorat, qo‘pol so‘z, tahdid, spam yoki sayt/klinikaga qarshi ochiq salbiy tashviqot bormi?
Oddiy tanqid yoki tibbiy muhokama — ruxsat. Faqat JSON qaytar:
{"verdict":"ok","reason":"qisqa o‘zbekcha sabab"}
verdict: ok yoki block.`

  const body = JSON.stringify({
    systemInstruction: {
      parts: [{ text: 'Sen chat moderatorisan. Faqat JSON qaytarasan.' }],
    },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 120,
      responseMimeType: 'application/json',
    },
  })

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body,
          signal: AbortSignal.timeout(12000),
        },
      )

      if (!response.ok) {
        if ((response.status === 429 || response.status === 503) && attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 800))
          continue
        }
        return null
      }

      const data = await response.json()
      const raw = (data?.candidates?.[0]?.content?.parts ?? [])
        .map((part) => part.text ?? '')
        .join('')
        .trim()
      const parsed = JSON.parse(raw)
      return {
        verdict: parsed?.verdict === 'block' ? 'block' : 'ok',
        reason: String(parsed?.reason ?? '').slice(0, 160),
      }
    } catch {
      if (attempt === 1) return null
    }
  }

  return null
}

/**
 * Suhbat tarixini Gemini’ga yuborib, oddiy matnli javob qaytaradi.
 * Kalit bo‘lmasa null qaytadi (server ichki javobga o‘tadi).
 */
export async function askGemini(messages, { role = 'patient' } = {}) {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null

  const contents = messages
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.text }],
    }))
    // Gemini suhbatni foydalanuvchi xabaridan boshlashini talab qiladi
    .filter((entry, index, all) => index > 0 || entry.role === 'user')
    .filter((entry, index, all) => !(index === 0 && all.length === 1 && entry.role !== 'user'))

  if (contents.length === 0) return null

  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: buildSystemPrompt(role) }] },
    contents,
    generationConfig: {
      temperature: 0.6,
      maxOutputTokens: 1200,
      // flash modellari javobdan oldin “o‘ylab” token sarflaydi — qisqa javob uchun o‘chiriladi
    },
  })

  // Google vaqtincha band bo‘lsa (503) yoki limit ursa (429) — bir marta qayta urinamiz
  let response
  for (let attempt = 0; attempt < 2; attempt += 1) {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body,
        signal: AbortSignal.timeout(25000),
      },
    )

    if (response.ok || (response.status !== 429 && response.status !== 503)) break
    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1200))
  }

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300)
    throw new Error(`Gemini ${response.status}: ${detail}`)
  }

  const data = await response.json()
  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? '')
    .join('')
    .trim()

  if (!text) {
    const blocked = data?.promptFeedback?.blockReason
    throw new Error(blocked ? `Gemini javobni blokladi: ${blocked}` : 'Gemini bo‘sh javob qaytardi')
  }

  return text.slice(0, 2500)
}
