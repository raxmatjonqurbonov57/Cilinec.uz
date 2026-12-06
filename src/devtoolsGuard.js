const POLL_MS = 1000
const TOKEN_KEY = 'cilinic-admin-token'
const OWNER_KEY = 'cilinic-owner-mode'

let installed = false

// OWNER rejimi: bayroq faqat owner loginida qo‘yiladi. Sahifa ochilganda
// token serverda tekshiriladi — eskirgan yoki qo‘lda qo‘yilgan bayroq o‘chiriladi.
function ownerMode() {
  try {
    return localStorage.getItem(OWNER_KEY) === '1'
  } catch {
    return false
  }
}

// 1) DevTools oynani qismga bo‘lib ochsa: ichki oyna kichrayadi
function sizeDetection() {
  const widthGap = window.outerWidth - window.innerWidth
  const heightGap = window.outerHeight - window.innerHeight
  return widthGap > 160 || heightGap > 160
}

// 2) Alohida (undocked) oynada ochilganda o‘lcham o‘zgarmaydi.
// Konsol obyektni formatlaganda getter ishga tushadi — bu faqat DevTools ochiq bo‘lsa bo‘ladi.
// Avtomatlashtirilgan brauzer (navigator.webdriver) bunga kirmaydi: u yerda yolg‘on blok chiqmasin.
function makeConsoleProbe() {
  const probe = {}
  try {
    Object.defineProperty(probe, '__cilinic_probe', {
      get() {
        consoleProbeHit = true
        return 'x'
      },
      enumerable: true,
    })
  } catch {
    /* defineProperty ishlamasa oddiy obyekt qoladi */
  }
  return probe
}

let consoleProbeHit = false

function verifyOwnerSession() {
  let token = ''
  try {
    token = sessionStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return
  }
  if (!token) {
    try {
      localStorage.removeItem(OWNER_KEY)
    } catch {
      /* localStorage yopiq bo‘lsa ham davom etamiz */
    }
    return
  }

  fetch('/api/admin/me', { headers: { 'x-admin-token': token } })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (data?.user?.role !== 'owner') {
        try {
          localStorage.removeItem(OWNER_KEY)
        } catch {
          /* ignore */
        }
      }
    })
    .catch(() => {
      // Server javob bermasa owner rejimiga ishonmaymiz.
      try {
        localStorage.removeItem(OWNER_KEY)
      } catch {
        /* ignore */
      }
    })
}

export function installDevtoolsGuard() {
  if (installed || typeof document === 'undefined') return
  installed = true
  try {
    if (localStorage.getItem(OWNER_KEY) === '1' && sessionStorage.getItem(TOKEN_KEY)) {
      verifyOwnerSession()
    } else {
      localStorage.removeItem(OWNER_KEY)
    }
  } catch {
    /* localStorage yopiq bo‘lsa himoya odatdagidek ishlaydi */
  }

  const overlay = document.createElement('div')
  overlay.className = 'guard-overlay'
  overlay.hidden = true
  overlay.tabIndex = -1
  overlay.innerHTML = `
    <div class="guard-card" role="alertdialog" aria-live="assertive" aria-label="Dasturchi qurilmasi aniqlandi">
      <span class="guard-badge">Xavfsizlik</span>
      <h2>Dasturchi paneli aniqlandi</h2>
      <p class="guard-text">Brauzer dasturchi paneli (DevTools) ishga tushgani aniqlandi. Sayt vaqtincha bloklandi.</p>
      <p class="guard-locked">Kirish bloklandi. Panelni yopsangiz, sahifa avtomatik tiklanadi.</p>
    </div>
  `
  document.body.appendChild(overlay)

  let visible = false
  let sizeStrikes = 0
  let consoleStrikes = 0

  // Panel aniqlanishi bilanoq blok: sahifa xiralashadi va bosilmaydi.
  const show = () => {
    if (visible) return
    visible = true
    overlay.hidden = false
    overlay.classList.add('guard-blocked')
    document.documentElement.classList.add('guard-on', 'guard-blocked')
    document.body.style.overflow = 'hidden'
    try {
      overlay.focus()
    } catch {
      /* fokus qo‘llanmasa ham blok ishlaydi */
    }
  }

  const hide = () => {
    if (!visible) return
    visible = false
    overlay.hidden = true
    overlay.classList.remove('guard-blocked')
    document.body.style.overflow = ''
    document.documentElement.classList.remove('guard-on', 'guard-blocked')
  }

  const checkConsole = () => {
    if (navigator.webdriver) {
      consoleProbeHit = false
      return false
    }
    consoleProbeHit = false
    try {
      // DevTools ochiq bo‘lsa konsol obyektni formatalab, getterni chaqiradi.
      console.debug(makeConsoleProbe())
    } catch {
      /* konsol mavjud bo‘lmasa o‘tkazib yuboramiz */
    }
    return consoleProbeHit
  }

  const check = () => {
    if (ownerMode()) {
      sizeStrikes = 0
      consoleStrikes = 0
      hide()
      return
    }

    // Tor oynacha (telefon yoki yon paneldagi preview) o‘lchovini DevTools bilan aralashtirmaymiz.
    if (window.innerWidth < 500 || document.visibilityState === 'hidden') {
      sizeStrikes = 0
      consoleStrikes = 0
      hide()
      return
    }

    // Panel oynani bo‘lib ochsa: 2 marta ketma-ket tasdiq (tasodifiy tebranish bo‘lmasin).
    if (sizeDetection()) {
      sizeStrikes += 1
    } else {
      sizeStrikes = 0
    }

    // Undocked panel: konsol getteri 2 marta ketma-ket ishga tushsa.
    if (checkConsole()) {
      consoleStrikes += 1
    } else {
      consoleStrikes = 0
    }

    if (sizeStrikes >= 2 || consoleStrikes >= 2) show()
    else hide()
  }

  check()
  setInterval(check, POLL_MS)

  // 3) Undocked panel uchun tuzoq: `debugger` faqat DevTools ochiq bo‘lsa to‘xtatadi.
  // Panel yopiq bo‘lsa bu qator hech narsa qilmaydi. Owner rejimida o‘chadi.
  setInterval(() => {
    if (ownerMode()) return
    if (document.visibilityState === 'hidden') return
    if (window.innerWidth < 500) return
    // eslint-disable-next-line no-debugger
    debugger
  }, 2000)
  // Oyna o‘lchami o‘zgarganda darhol tekshiramiz (paneldan chiqqanda ham).
  window.addEventListener('resize', check)
  window.addEventListener('focus', check)

  const onKey = (event) => {
    if (ownerMode()) return
    const key = String(event.key ?? '').toLowerCase()
    const shortcut =
      event.key === 'F12' ||
      (event.ctrlKey && event.shiftKey && ['i', 'j', 'c', 'k', 'm', 'e'].includes(key)) ||
      (event.ctrlKey && key === 'u') ||
      (event.metaKey && event.altKey && ['i', 'j', 'c', 'u'].includes(key))

    if (shortcut) {
      event.preventDefault()
      event.stopPropagation()
      show()
    }
  }

  document.addEventListener('keydown', onKey, true)
  document.addEventListener('contextmenu', (event) => {
    if (!ownerMode()) {
      event.preventDefault()
      show()
    }
  })
  // Bloklangan holatda nusxa olish va tortishni ham to‘xtatamiz
  document.addEventListener('dragstart', (event) => {
    if (!ownerMode()) event.preventDefault()
  })
}
