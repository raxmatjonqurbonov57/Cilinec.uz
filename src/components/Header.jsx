import { useEffect, useState } from 'react'

const LINKS = [
  { href: '#xizmatlar', label: 'Xizmatlar' },
  { href: '#klinika', label: 'Klinika' },
  { href: '#maslahat', label: 'Maslahat' },
  { href: '#shifokorlar', label: 'Shifokorlar' },
  { href: '#aloqa', label: 'Aloqa' },
  { href: '/admin', label: 'Kirish' },
]

export default function Header() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!open) return

    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onOutside = (event) => {
      if (!event.target.closest('.site-header')) setOpen(false)
    }

    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onOutside)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onOutside)
    }
  }, [open])

  return (
    <header className={`site-header${scrolled ? ' scrolled' : ''}`} id="top">
      <div className="wrap header-inner">
        <a className="logo" href="#top" aria-label="Cilenic — bosh sahifa">
          <span className="logo-mark" aria-hidden="true">
            <img src="/logo-mark.svg" alt="" width="36" height="36" />
          </span>
          <span className="logo-text">
            Cilenic<span className="logo-dot">.uz</span>
          </span>
        </a>

        <nav className={`nav${open ? ' open' : ''}`} id="nav" aria-label="Asosiy navigatsiya">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setOpen(false)}>
              {link.label}
            </a>
          ))}
       
        </nav>

        <div className="header-actions">
          <a className="header-phone" href="tel:+998712000000">
            +998 71 200 00 00
          </a>
          <button
            className="menu-toggle"
            type="button"
            aria-expanded={open}
            aria-controls="nav"
            aria-label={open ? 'Menyuni yopish' : 'Menyuni ochish'}
            onClick={() => setOpen((value) => !value)}
          >
            <span></span>
            <span></span>
            <span></span>
          </button>
        </div>
      </div>
    </header>
  )
}
