import { useEffect, useState } from 'react'
import Header from './components/Header.jsx'
import Advisor from './components/Advisor.jsx'

const SERVICES = [
  {
    title: 'Terapiya',
    text: 'Umumiy tekshiruv, surunkali kasalliklarni kuzatish va davolash rejasini shaxsiy tuzish.',
  },
  {
    title: 'Kardiologiya',
    text: 'EKG, ExoKG va yurak-qon tomir kasalliklarining oldini olish bo‘yicha maslahatlar.',
  },
  {
    title: 'Nevrologiya',
    text: 'Bosh og‘rig‘i, uyqu buzilishi va asab tizimi kasalliklarini aniqlash va davolash.',
  },
  {
    title: 'Diagnostika',
    text: 'UZI, rentgen va laboratoriya tekshiruvlari — natijalar bir kunda tayyor bo‘ladi.',
  },
  {
    title: 'Pediatriya',
    text: 'Bolalar salomatligini kuzatish, emlash jadvali va ota-onalar uchun maslahatlar.',
  },
  {
    title: 'Stomatologiya',
    text: 'Tishlarni davolash, gigiyena va estetik tiklash — og‘riqsiz va xavfsiz sharoitda.',
  },
]

function useReveal(dependency) {
  useEffect(() => {
    const items = document.querySelectorAll('.reveal')
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (reduceMotion || !('IntersectionObserver' in window)) {
      items.forEach((item) => item.classList.add('in'))
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    )

    items.forEach((item) => observer.observe(item))
    return () => observer.disconnect()
  }, [dependency])
}

function BookingForm() {
  const [status, setStatus] = useState({ message: '', error: false })

  const onSubmit = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const name = form.elements.name
    const phone = form.elements.phone

    name.classList.remove('invalid')
    phone.classList.remove('invalid')

    if (name.value.trim().length < 2) {
      name.classList.add('invalid')
      name.focus()
      setStatus({ message: 'Iltimos, ismingizni kiriting.', error: true })
      return
    }

    if (phone.value.replace(/\D/g, '').length < 9) {
      phone.classList.add('invalid')
      phone.focus()
      setStatus({ message: 'Iltimos, to‘g‘ri telefon raqam kiriting.', error: true })
      return
    }

    const service = form.elements.service.value
    const date = form.elements.date.value

    setStatus({ message: 'Yuborilmoqda…', error: false })

    try {
      const response = await fetch('/api/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.value.trim(), phone: phone.value.trim(), service, date }),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => null)
        setStatus({ message: data?.error || 'So‘rovni yuborib bo‘lmadi — qayta urinib ko‘ring.', error: true })
        return
      }

      setStatus({
        message: `Rahmat, ${name.value.trim()}! ${service} bo‘yicha so‘rovingiz qabul qilindi. Administrator tez orada qo‘ng‘iroq qiladi.`,
        error: false,
      })
      form.reset()
    } catch {
      setStatus({ message: 'Server bilan aloqa yo‘q — birozdan keyin qayta urinib ko‘ring.', error: true })
    }
  }

  return (
    <form className="booking-form reveal" id="bookingForm" noValidate onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="name">Ismingiz</label>
        <input id="name" name="name" type="text" placeholder="Masalan, Aziza" autoComplete="name" required />
      </div>
      <div className="field">
        <label htmlFor="phone">Telefon raqamingiz</label>
        <input id="phone" name="phone" type="tel" placeholder="+998 90 123 45 67" autoComplete="tel" required />
      </div>
      <div className="field">
        <label htmlFor="service">Yo‘nalish</label>
        <select id="service" name="service" defaultValue="Terapiya">
          <option>Terapiya</option>
          <option>Kardiologiya</option>
          <option>Nevrologiya</option>
          <option>Pediatriya</option>
          <option>Diagnostika</option>
          <option>Stomatologiya</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="date">Qulay sana</label>
        <input id="date" name="date" type="date" />
      </div>
      <button className="btn btn-primary btn-block" type="submit">
        So‘rov yuborish
      </button>
      <p className="form-note">Ma’lumotlaringiz faqat qabulni tashkil etish uchun ishlatiladi.</p>
      <p className={`form-status${status.message ? ' show' : ''}${status.error ? ' error' : ''}`} role="status" aria-live="polite">
        {status.message}
      </p>
    </form>
  )
}

export default function App() {
  const [doctors, setDoctors] = useState(null)
  useReveal(doctors)

  useEffect(() => {
    let active = true

    fetch('/api/doctors')
      .then((response) => response.json())
      .then((data) => {
        if (active) setDoctors(Array.isArray(data.doctors) ? data.doctors : [])
      })
      .catch(() => {
        if (active) setDoctors([])
      })

    return () => {
      active = false
    }
  }, [])

  return (
    <>
      <a className="skip-link" href="#main">
        Asosiy mazmunga o‘tish
      </a>

      <Header />

      <main id="main">
        <section className="hero">
          <div className="wrap hero-grid">
            <div className="hero-copy reveal">
              <p className="eyebrow">
                <span className="pulse-dot" aria-hidden="true"></span>Xususiy klinika
              </p>
              <h1>
                Sog‘lig‘ingiz —<br />
                <em>bizning vazifamiz.</em>
              </h1>
              <p className="lead">
                Cilenic — zamonaviy uskunalar, tajribali shifokorlar va insoniy munosabat bir joyda. Tashxis
                qo‘yishdan davolashgacha bo‘lgan barcha bosqichlar bitta klinikada.
              </p>
              <div className="hero-actions">
                <a className="btn btn-ghost" href="tel:+998712000000">
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M6.6 3.5 9 8l-2 1.6a12 12 0 0 0 6.4 6.4L15 14l4.5 2.4-.6 3.1a1.6 1.6 0 0 1-1.8 1.3C9.6 20 4 14.4 3.2 6.9A1.6 1.6 0 0 1 4.5 5.1l2.1-.6Z"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                  </svg>
                  Qo‘ng‘iroq qilish
                </a>
              </div>
              <dl className="hero-stats">
                <div>
                  <dt>12+</dt>
                  <dd>yillik tajriba</dd>
                </div>
                <div>
                  <dt>40+</dt>
                  <dd>malakali shifokor</dd>
                </div>
                <div>
                  <dt>25 000+</dt>
                  <dd>minnatdor bemor</dd>
                </div>
              </dl>
             
            </div>

            <div className="hero-media reveal">
              <img
                src="/images/clinic.jpg"
                alt="Cilenic klinikasining yorug‘ qabulxona va kutish zali"
                width="1248"
                height="832"
              />
              <div className="media-card">
                <span className="media-card-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
                  </svg>
                </span>
                <div>
                  <strong>Dush – Shanba</strong>
                  <span>
                    08:00 – 20:00 · Favqulodda yordam 24/7 <span className="demo-tag">namuna</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section services" id="xizmatlar">
          <div className="wrap">
            <div className="section-head reveal">
              <p className="eyebrow">Xizmatlar</p>
              <h2>Bitta klinikada to‘liq tibbiy yordam</h2>
              <p className="section-sub">
                Har bir yo‘nalish bo‘yicha tajribali mutaxassislar va zamonaviy diagnostika uskunalari.
              </p>
            </div>

            <div className="cards">
              {SERVICES.map((service, index) => (
                <article className="card reveal" key={service.title}>
                  <span className="card-num">{String(index + 1).padStart(2, '0')}</span>
                  <h3>{service.title}</h3>
                  <p>{service.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="section about" id="klinika">
          <div className="wrap about-grid">
            <div className="about-media reveal">
              <img
                src="/images/consultation.jpg"
                alt="Cilenic shifokori bemor bilan maslahatlashmoqda"
                width="1184"
                height="880"
                loading="lazy"
              />
              <div className="about-badge">
                <strong>JCI</strong>
                <span>
                  standartlariga mos
                  <br />
                  xizmat sifati
                </span>
              </div>
            </div>

            <div className="about-copy reveal">
              <p className="eyebrow">Klinika haqida</p>
              <h2>
                Bizga ishonch —<br />
                e’tibordan boshlanadi
              </h2>
              <p>
                Cilenic 2013-yildan buyon Toshkentda faoliyat yuritadi. Biz uchun har bir bemor — bu shunchaki
                tashxis emas, balki tinglanishi va tushunilishi kerak bo‘lgan inson.
              </p>
              <ul className="check-list">
                <li>Tashxis va davolashda xalqaro protokollarga tayanamiz</li>
                <li>Shifokor bilan yetarlicha vaqt ajratilgan maslahat</li>
                <li>Barcha tekshiruvlar bitta binoda — vaqtni tejaydi</li>
                <li>Elektron tibbiy karta va natijalarni onlayn kuzatish</li>
              </ul>
              <a className="btn btn-primary" href="#qabul">
                Mutaxassis tanlash
              </a>
            </div>
          </div>
        </section>

        <Advisor />

        <section className="section doctors" id="shifokorlar">
          <div className="wrap">
            <div className="section-head reveal">
              <p className="eyebrow">Shifokorlar</p>
              <h2>O‘z ishining ustalari</h2>
              <p className="section-sub">
                Har bir mutaxassis 10 yildan ortiq amaliy tajribaga ega va muntazam malaka oshiradi.
              </p>
              <p className="demo-note">
                <span className="demo-tag">namuna</span> Shifokorlarning ismi, mutaxassisligi va tajribasi hozircha
                namuna.
              </p>
            </div>

            <div className="doctor-grid">
              {(doctors ?? []).map((doctor) => (
                <article className="doctor reveal" key={doctor.id}>
                  <div className="doctor-avatar" aria-hidden="true">
                    {doctor.initials}
                  </div>
                  <div className="doctor-body">
                    <h3>{doctor.name}</h3>
                    <p className="doctor-role">{doctor.role}</p>
                    <p>{doctor.text}</p>
                  </div>
                </article>
              ))}
            </div>

            {doctors?.length === 0 && (
              <p className="doctor-empty">
                Shifokorlar ro‘yxati hozircha bo‘sh. <a href="/admin">Admin panel</a> orqali qo‘shishingiz mumkin.
              </p>
            )}
          </div>
        </section>

        <section className="section booking" id="qabul">
          <div className="wrap booking-grid">
            <div className="booking-copy reveal">
              <p className="eyebrow eyebrow-light">Onlayn qabul</p>
              <h2>
                Qulay vaqtni tanlang —<br />
                qolganini biz hal qilamiz
              </h2>
              <p>
                Formani to‘ldiring, administrator 15 daqiqa ichida qo‘ng‘iroq qilib vaqtni tasdiqlaydi. Shoshilinch
                holatlarda to‘g‘ridan-to‘g‘ri qo‘ng‘iroq qiling.
              </p>
              <a className="booking-phone" href="tel:+998712000000">
                <span>Qo‘ng‘iroq markazi</span>
                <strong>+998 71 200 00 00</strong>
                <em className="demo-tag">namuna</em>
              </a>
            </div>

            <BookingForm />
          </div>
        </section>

        <section className="section contact" id="aloqa">
          <div className="wrap">
            <div className="section-head reveal">
              <p className="eyebrow">Aloqa</p>
              <h2>Bizni topish oson</h2>
              <p className="demo-note">
                <span className="demo-tag">namuna</span> Manzil, ish vaqti, telefon va boshqa aloqa ma’lumotlari
                hozircha namuna.
              </p>
            </div>
            <div className="contact-grid">
              <div className="contact-card reveal">
                <h3>Manzil</h3>
                <p>
                  Toshkent shahri, Mirzo Ulug‘bek tumani,
                  <br />
                  Buyuk Ipak Yo‘li ko‘chasi, 12
                </p>
                <p className="muted">Mo‘ljal: “Mega Planet” savdo markazi yonida</p>
              </div>
              <div className="contact-card reveal">
                <h3>Ish vaqti</h3>
                <p>Dushanba – Shanba: 08:00 – 20:00</p>
                <p>Yakshanba: dam olish kuni</p>
                <p className="muted">Shoshilinch yordam — kecha-yu kunduz</p>
              </div>
              <div className="contact-card reveal">
                <h3>Bog‘lanish</h3>
                <p>
                  <a href="tel:+998712000000">+998 71 200 00 00</a>
                </p>
                <p>
                  <a href="mailto:info@cilenic.uz">info@cilenic.uz</a>
                </p>
                <p className="muted">Telegram: @cilenic_uz</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="wrap footer-grid">
          <div>
            <a className="logo logo-light" href="#top">
              <span className="logo-mark" aria-hidden="true">
                <img src="/logo-mark-light.svg" alt="" width="36" height="36" />
              </span>
              <span className="logo-text">
                Cilenic<span className="logo-dot">.uz</span>
              </span>
            </a>
            <p className="footer-note">
              Toshkentdagi zamonaviy xususiy klinika.
              <br />
              Sog‘lig‘ingiz — bizning vazifamiz.
            </p>
          </div>
          <nav className="footer-nav" aria-label="Sayt bo‘limlari">
            <a href="#xizmatlar">Xizmatlar</a>
            <a href="#klinika">Klinika</a>
            <a href="#shifokorlar">Shifokorlar</a>
            <a href="#qabul">Qabulga yozilish</a>
          </nav>
          <div className="footer-contact">
            <a href="tel:+998712000000">+998 71 200 00 00</a>
            <a href="mailto:info@cilenic.uz">info@cilenic.uz</a>
            <p>© {new Date().getFullYear()} Cilenic. Barcha huquqlar himoyalangan.</p>
          </div>
        </div>
      </footer>
    </>
  )
}
