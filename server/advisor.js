// Local, on-device symptom advisor for the Cilenic demo site.
// The complaint never leaves the browser and the result is not a diagnosis.

const normalize = (value) =>
  value
    .toLowerCase()
    .replace(/[‘’ʻʼ`´']/g, '')
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim()

const EMERGENCY_SIGNS = [
  'nafas olmay',
  'nafas ololmay',
  'nafas qisil',
  'hushidan',
  'hushimdan',
  'hushini yoqot',
  'qon ket',
  'falaj',
  'insult',
  'infarkt',
  'zaharlan',
  'kuchli kokrak ogri',
]

const DOCTORS = {
  cardio: { name: 'Dilnoza Ahmedova', role: 'Kardiolog · 15 yillik tajriba' },
  neuro: { name: 'Sardor Karimov', role: 'Nevrolog · 12 yillik tajriba' },
  pediatrics: { name: 'Malika Nazarova', role: 'Pediatr · 10 yillik tajriba' },
  therapy: { name: 'Terapevt', role: 'Umumiy amaliyot shifokori' },
  ent: { name: 'Otolaringolog', role: 'Quloq, tomoq va burun yo‘nalishi' },
  dental: { name: 'Stomatolog', role: 'Tish va milk yo‘nalishi' },
  gastro: { name: 'Gastroenterolog', role: 'Ovqat hazm qilish tizimi' },
  derma: { name: 'Dermatolog', role: 'Teri va allergiya yo‘nalishi' },
  trauma: { name: 'Travmatolog-ortoped', role: 'Suyak, bo‘g‘im va umurtqa' },
  eye: { name: 'Oftalmolog', role: 'Ko‘rish organi yo‘nalishi' },
  urology: { name: 'Urolog', role: 'Siydik yo‘llari va buyrak' },
  lab: { name: 'Laboratoriya diagnostikasi', role: 'Tahlil va tekshiruvlar' },
}

const RULES = [
  {
    id: 'cardio',
    direction: 'Kardiologiya',
    keywords: [
      'yurak',
      'kokrak',
      'kukrak',
      'bosim',
      'giperton',
      'gipot',
      'puls',
      'aritmi',
      'hansir',
      'ekg',
      'xolesterin',
      'tomir',
      'shish',
    ],
    reason:
      'Shikoyatlaringiz yurak-qon tomir tizimiga mos keladi, shuning uchun birinchi navbatda kardiolog ko‘rigi tavsiya etiladi.',
    advice: [
      'Jismoniy zo‘riqishni to‘xtatib, tinch o‘tiring va nafasni tekislang.',
      'Qon bosimi va yurak urishini o‘lchab, ko‘rsatkichlarni yozib qo‘ying — shifokorga kerak bo‘ladi.',
      'Ko‘rikda odatda EKG va qon tahlili buyuriladi; tahlilga och qoringa boring.',
    ],
  },
  {
    id: 'neuro',
    direction: 'Nevrologiya',
    keywords: [
      'bosh ogri',
      'boshim ogri',
      'migren',
      'bosh aylan',
      'uyqu',
      'uyqusiz',
      'asab',
      'uvish',
      'talvasa',
      'xotira',
      'titrash',
      'stress',
      'ensirash',
    ],
    reason:
      'Belgilar asab tizimi bilan bog‘liq bo‘lishi mumkin — bosh og‘riq, uyqu buzilishi va uvishish nevrolog ko‘rigini talab qiladi.',
    advice: [
      'Kun davomida suv ichib, ekran oldida uzoq o‘tirishni kamaytiring.',
      'Bosh og‘riqning qachon va qanday boshlanganini yozib boring.',
      'Agar og‘riq kuchli va to‘satdan boshlangan bo‘lsa, kechiktirmasdan ko‘rikdan o‘ting.',
    ],
  },
  {
    id: 'pediatrics',
    direction: 'Pediatriya',
    keywords: [
      'bola',
      'bolam',
      'bolangiz',
      'chaqaloq',
      'farzand',
      'emlash',
      'vaksina',
      'godak',
      'bolalar',
    ],
    reason:
      'Shikoyat bolaga tegishli bo‘lsa, pediatr ko‘rigi eng to‘g‘ri qadam bo‘ladi — dozalar yoshga qarab belgilanadi.',
    advice: [
      'Bolaning haroratini o‘lchab, qachon ko‘tarilganini yozib qo‘ying.',
      'Suyuqlik bering va ovqatlantirishni majburlashsiz davom ettiring.',
      'Chaqaloqlarda harorat 38° dan oshsa yoki holat tez yomonlashsa, darhol shifokorga murojaat qiling.',
    ],
  },
  {
    id: 'ent',
    direction: 'Otolaringologiya',
    keywords: ['quloq', 'burun', 'tomoq', 'angina', 'halqum', 'bodomcha', 'sinusit', 'gudda', 'ovoz'],
    reason:
      'Quloq, tomoq yoki burun bilan bog‘liq shikoyatlar otolaringolog yo‘nalishiga tegishli.',
    advice: [
      'Iliq suyuqlik iching va tomoqni sovuqdan saqlang.',
      'Burun bitishi uchun fiziologik sho‘r eritma bilan yuvish yordam beradi.',
      'Harorat 38° dan yuqori bo‘lib 3 kundan oshsa, ko‘rikni kechiktirmang.',
    ],
  },
  {
    id: 'dental',
    direction: 'Stomatologiya',
    keywords: ['tish', 'milk', 'jag', 'karies', 'protez', 'implant'],
    reason:
      'Tish va milk bilan bog‘liq og‘riqni stomatolog ko‘rigisiz uyda hal qilish xavfli — o‘choq chuqurlashishi mumkin.',
    advice: [
      'Og‘riq tomonda chaynashni kamaytiring, juda issiq va sovuq ovqatdan saqlaning.',
      'Tishni yumshoq cho‘tka bilan, kuch ishlatmasdan tozalang.',
      'Og‘riq kechada kuchaysa yoki yuz shishsa, ertaga emas, bugun qabulga yoziling.',
    ],
  },
  {
    id: 'gastro',
    direction: 'Gastroenterologiya',
    keywords: [
      'oshqozon',
      'qorin',
      'ich ket',
      'ich qot',
      'kongil ayn',
      'jigar',
      'gastro',
      'reflyuks',
      'ovqat hazm',
      'qayt qil',
    ],
    reason:
      'Qorin sohasidagi shikoyatlar ovqat hazm qilish tizimi bilan bog‘liq bo‘lishi mumkin, shuning uchun gastroenterolog ko‘rigi tavsiya etiladi.',
    advice: [
      'Og‘ir, yog‘li va achchiq taomlarni bir necha kunga cheklang.',
      'Ovqatni kichik porsiyalarda, sekin iste’mol qiling.',
      'Qorinda kuchli og‘riq, qon aralash najas yoki tinimsiz qayt qilish bo‘lsa, darhol murojaat qiling.',
    ],
  },
  {
    id: 'derma',
    direction: 'Dermatologiya',
    keywords: ['teri', 'toshma', 'qichish', 'allergiya', 'dog', 'sichqoncha'],
    reason:
      'Teri va toshmalar ko‘pincha allergik yoki yallig‘lanishli sababga ega — dermatolog aniqlab beradi.',
    advice: [
      'Yangi kosmetika, sovun va kiyimlarni vaqtincha ishlatmang.',
      'Toshma joyini tirnamang va issiq suv bilan yuvmang.',
      'Nafas qisishi yoki lab va ko‘z shishishi bilan birga kelsa, darhol tez yordam chaqiring.',
    ],
  },
  {
    id: 'trauma',
    direction: 'Travmatologiya-ortopediya',
    keywords: [
      'bel',
      'boyin',
      'tizza',
      'yelka',
      'suyak',
      'lat',
      'umurtqa',
      'mushak',
      'tortish',
      'chokish',
      'bogim',
    ],
    reason:
      'Bo‘g‘im, suyak yoki umurtqa bilan bog‘liq og‘riq travmatolog-ortoped ko‘rigini talab qiladi.',
    advice: [
      'Og‘riqli sohaga og‘irlik tushirmang va yuk ko‘tarmang.',
      'Birinchi sutkada sovuq kompress, keyin iliq kompress qo‘llash mumkin.',
      'Shishish, harakat cheklanishi yoki shakl o‘zgarishi bo‘lsa, rentgen tekshiruvi kerak.',
    ],
  },
  {
    id: 'eye',
    direction: 'Oftalmologiya',
    keywords: ['koz', 'korish', 'kozoynak', 'lazer', 'kiraymi', 'xiralash'],
    reason:
      'Ko‘rish bilan bog‘liq o‘zgarishlar oftalmolog tekshiruvini talab qiladi; ba’zi holatlarda bu umumiy kasallik belgisi bo‘ladi.',
    advice: [
      'Ekran oldidagi vaqtni kamaytiring va har 20 daqiqada uzoqqa qarang.',
      'Ko‘zni ishqalamang; qizarish bo‘lsa, tomchilarni shifokorsiz tanlamang.',
      'Ko‘rish to‘satdan pasaysa yoki ko‘z oldida dog‘lar paydo bo‘lsa, darhol murojaat qiling.',
    ],
  },
  {
    id: 'urology',
    direction: 'Urologiya',
    keywords: ['siydik', 'buyrak', 'siyish'],
    reason:
      'Siydik chiqarish va buyrak bilan bog‘liq shikoyatlar urolog ko‘rigini talab qiladi.',
    advice: [
      'Kun davomida yetarlicha suv iching.',
      'Siydik rangini va og‘riq belgilarini kuzatib boring.',
      'Harorat ko‘tarilishi yoki bel og‘rig‘i qo‘shilsa, tez yordamga murojaat qiling.',
    ],
  },
  {
    id: 'lab',
    direction: 'Diagnostika va laboratoriya',
    keywords: ['tahlil', 'tekshiruv', 'uzi', 'rentgen', 'laborator', 'skrining', 'analiz', 'natija'],
    reason:
      'Sizga tekshiruv natijalari kerak bo‘lsa, laboratoriya va diagnostika bo‘limi eng tez yo‘l — natijalarni shifokor izohlaydi.',
    advice: [
      'Qon tahlili uchun odatda 8 soatlik ochlik tavsiya etiladi.',
      'Avvalgi tekshiruv natijalarini olib kelishni unutmang.',
      'Natijani albatta shifokor bilan birga ko‘rib chiqing — raqamlar o‘zi tashxis emas.',
    ],
  },
  {
    id: 'fitness',
    direction: 'Sog‘lom turmush tarzi',
    keywords: [
      'vazn',
      'ozish',
      'ozmoq',
      'oriqlash',
      'semiz',
      'figura',
      'mashq',
      'sport',
      'fitnes',
      'kaloriya',
      'diyeta',
      'parhez',
      'yog',
      'muskul',
    ],
    reason:
      'Vazn va figura bo‘yicha maslahat kundalik odatlarga tayanadi: ozgina kaloriya tanqisligi, muntazam harakat va yetarli oqsil.',
    advice: [
      'Kunlik kaloriyani 300–500 kkalga kamaytiring — shoshilmasdan, haftasiga 0,5–1 kg sur’at bilan.',
      'Haftada 3 marta 30–40 daqiqalik kuch mashqi (squat, plank, yengil gantel) va qolgan kunlarda 7–8 ming qadam.',
      'Har ovqatda oqsil (tuxum, tovuq, tvorog, loviya) va ko‘proq sabzavot qo‘shing, shirin ichimliklarni kamaytiring.',
      'Kuniga 1,5–2 litr suv iching va kamida 7 soat uxlang — uyqu yetishmasa, ishtaha oshadi.',
    ],
  },
  {
    id: 'haircare',
    direction: 'Soch va teri parvarishi',
    keywords: [
      'soch',
      'sochim',
      'sochni',
      'kokil',
      'qirqil',
      'bosh teri',
      'kepak',
      'yuz',
      'husn',
      'akne',
      'parvarish',
      'naml',
    ],
    reason:
      'Soch va teri holati ko‘pincha ovqatlanish, uyqu va noto‘g‘ri parvarishga bog‘liq — oddiy odatlarni tuzatish yetarli bo‘ladi.',
    advice: [
      'Sochni haftada 2–3 marta yumshoq shampun bilan yuving; juda issiq suv va qattiq tarashdan saqlaning.',
      'Oqsil, temir va B12 yetishmasligi soch to‘kilishiga sabab bo‘ladi — tuxum, go‘sht, yasmiq va ko‘katlarni ratsionga qo‘shing.',
      'Sochni har 6–8 haftada uchlaridan qirqdirib turing, jingalak quritgich va dazmoldan kamroq foydalaning.',
      'Yuzni kuniga 2 marta yumshoq tozalagich bilan yuvib, namlovchi krem surting; yangi vositalarni birma-bir sinab ko‘ring.',
    ],
  },
]

const DEFAULT_RULE = {
  id: 'therapy',
  direction: 'Terapiya',
  reason:
    'Belgilar aniq bir yo‘nalishga to‘g‘ri kelmadi, shuning uchun umumiy terapevt ko‘rigidan boshlash tavsiya etiladi — u kerak bo‘lsa, sizni tor mutaxassisga yo‘naltiradi.',
  advice: [
    'Shikoyatning boshlanish vaqtini va kuchaygan holatlarni yozib qo‘ying.',
    'Harorat, bosim va umumiy holatni kuzatib boring.',
    'Holat 2–3 kunda yaxshilanmasa yoki yomonlashsa, qabulga yoziling.',
  ],
}

const initialsOf = (name) =>
  name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

const scoreRule = (rule, text) => {
  let score = 0
  rule.keywords.forEach((keyword) => {
    if (text.includes(keyword)) score += keyword.length
  })
  return score
}

/**
 * Gemini kaliti bo‘lmaganda ishlatiladigan oddiy chat javobi.
 * Shifokor ismi yoki yo‘nalish ko‘rsatilmaydi — faqat umumiy maslahat.
 */
export const chatReply = (messages) => {
  const last = [...messages].reverse().find((message) => message.role === 'user')?.text ?? ''
  const result = recommend(last)

  // Faqat ruxsat etilgan mavzular: tanish mavzu bo‘lmasa, aniqlashtiramiz
  if (result.urgency === 'attention') {
    return 'Men sog‘liq, vazn tashlash, figura uchun mashqlar, ovqatlanish, soch va teri parvarishi bo‘yicha yordamchi maslahatchiman. Boshqa mavzularda maslahat bera olmayman. Nima ustida ishlashni xohlaysiz — vazn, mashq, soch parvarishi yoki biror belgimi?'
  }

  const lines = result.advice.map((item) => `• ${item}`)
  return `${lines.join('\n')}\n\nBu umumiy maslahat, tashxis emas. Holat yomonlashsa, shifokor ko‘rigidan o‘ting.`
}

export const recommend = (complaint) => {
  const text = normalize(complaint)
  const emergency = EMERGENCY_SIGNS.some((sign) => text.includes(sign))

  let best = null
  let bestScore = 0

  RULES.forEach((rule) => {
    const score = scoreRule(rule, text)
    if (score > bestScore) {
      best = rule
      bestScore = score
    }
  })

  const rule = best ?? DEFAULT_RULE
  const doctor = DOCTORS[rule.id] ?? DOCTORS.therapy

  const advice = [...rule.advice]
  if (emergency) {
    advice.unshift(
      'Darhol 103 raqamiga qo‘ng‘iroq qiling yoki eng yaqin qabulxonaga murojaat qiling — bu holat kechiktirishni talab qilmaydi.',
    )
  }

  return {
    urgency: emergency ? 'emergency' : bestScore > 0 ? 'routine' : 'attention',
    urgencyLabel: emergency ? 'Shoshilinch' : bestScore > 0 ? 'Rejaviy ko‘rik' : 'Umumiy ko‘rik',
    direction: rule.direction,
    doctor: { ...doctor, initials: initialsOf(doctor.name) },
    reason: rule.reason,
    advice,
  }
}
