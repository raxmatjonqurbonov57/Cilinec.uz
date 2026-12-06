import { useEffect, useRef, useState } from 'react'

const CHIPS = [
  { label: 'Sog‘lom vazn tashlash', text: 'Qanday qilib sog‘lom va shoshilmasdan vazn tashlashim mumkin? Menda 5 kg ortiqcha vazn bor.' },
  { label: 'Figura uchun mashqlar', text: 'Figura uchun uyda qanday mashqlar qilsam bo‘ladi? Qorni va yonlarni ixchamlash kerak.' },
  { label: 'Sochni o‘stirish', text: 'Sochim sekin o‘sadi va uchidan to‘kilyapti. Qanday parvarish qilsam bo‘ladi?' },
  { label: 'Kundalik ovqatlanish', text: 'Kundalik ratsionimni qanday tuzsam bo‘ladi? Kuniga qancha oqsil va suv kerak?' },
  { label: 'Bosh og‘riq va uyqu', text: 'Uch kundan beri boshim og‘riyapti va uyqum buzilgan, isitma yo‘q.' },
  { label: 'Yuz va teri parvarishi', text: 'Yuzim quruq va vaqti-vaqti bilan toshmalar chiqadi. Kundalik parvarishni qanday qilsam bo‘ladi?' },
]

const INTRO = {
  role: 'assistant',
  text: 'Assalomu alaykum! Men Cilenic yordamchi maslahatchisiman: sog‘liq, vazn tashlash, figura uchun mashqlar, ovqatlanish, soch va teri parvarishi bo‘yicha maslahat beraman. Boshqa mavzularda yordam bera olmayman.',
}

const ERROR_TEXT = 'Javob kelmadi. Iltimos, qayta yuboring yoki +998 71 200 00 00 raqamiga qo‘ng‘iroq qiling.'

export default function Advisor() {
  const [messages, setMessages] = useState([INTRO])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [source, setSource] = useState('')
  const [thread, setThread] = useState(null)
  const [threadMessages, setThreadMessages] = useState([])
  const [threadDraft, setThreadDraft] = useState('')
  const [threadBusy, setThreadBusy] = useState(false)
  const [threadError, setThreadError] = useState('')
  const feedRef = useRef(null)
  const inputRef = useRef(null)
  const threadFeedRef = useRef(null)
  const threadTimer = useRef(null)

  useEffect(() => {
    const feed = feedRef.current
    if (feed) feed.scrollTop = feed.scrollHeight
  }, [messages, busy])

  const send = async (raw) => {
    const text = raw.trim()
    if (!text || busy) return

    const next = [...messages, { role: 'user', text }]
    setMessages(next)
    setDraft('')
    setError('')
    setBusy(true)
    if (inputRef.current) inputRef.current.style.height = 'auto'

    try {
      const adminToken = sessionStorage.getItem('cilinic-admin-token')
      const response = await fetch('/api/advisor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { 'x-admin-token': adminToken } : {}),
        },
        body: JSON.stringify({ messages: next }),
      })
      const data = await response.json().catch(() => null)

      if (!response.ok || !data?.reply) {
        const message = data?.error || 'Server javob bermadi'
        setError(message)
        return
      }

      setMessages((prev) => [...prev, { role: 'assistant', text: data.reply }])
      setSource(data.source)
    } catch {
      setError(ERROR_TEXT)
    } finally {
      setBusy(false)
    }
  }

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      send(draft)
    }
  }

  const reset = () => {
    setMessages([INTRO])
    setDraft('')
    setError('')
    setSource('')
    closeThread()
  }

  // --- Bemor ↔ shifokor chati ---
  const lastComplaint = [...messages].reverse().find((message) => message.role === 'user')?.text ?? ''

  const stopPolling = () => {
    if (threadTimer.current) clearInterval(threadTimer.current)
    threadTimer.current = null
  }

  const closeThread = () => {
    stopPolling()
    setThread(null)
    setThreadMessages([])
    setThreadDraft('')
    setThreadError('')
  }

  const loadThread = async (active) => {
    if (!active) return
    try {
      const response = await fetch(`/api/thread/${active.id}?token=${encodeURIComponent(active.token)}`)
      const data = await response.json().catch(() => null)
      if (!response.ok) return
      setThreadMessages(data.thread?.messages ?? [])
    } catch {
      /* keyingi so‘rovda qayta urinadi */
    }
  }

  const startThread = async () => {
    if (!lastComplaint || threadBusy) return
    setThreadBusy(true)
    setThreadError('')

    try {
      const response = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: lastComplaint }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.thread) {
        setThreadError(data?.error || 'Shifokor bilan chat ochilmadi.')
        return
      }

      const active = {
        id: data.thread.id,
        token: data.thread.token,
        doctorName: data.thread.doctorName,
        doctorRole: data.thread.doctorRole,
        direction: data.thread.direction,
      }
      setThread(active)
      await loadThread(active)
      stopPolling()
      threadTimer.current = setInterval(() => loadThread(active), 4000)
    } catch {
      setThreadError('Server bilan aloqa yo‘q.')
    } finally {
      setThreadBusy(false)
    }
  }

  const sendThread = async (event) => {
    event.preventDefault()
    const text = threadDraft.trim()
    if (!text || !thread || threadBusy) return

    setThreadBusy(true)
    setThreadError('')
    try {
      const response = await fetch(`/api/thread/${thread.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: thread.token, text }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        setThreadError(data?.error || 'Xabar yuborilmadi.')
        return
      }
      setThreadDraft('')
      await loadThread(thread)
    } catch {
      setThreadError('Server bilan aloqa yo‘q.')
    } finally {
      setThreadBusy(false)
    }
  }

  useEffect(() => () => stopPolling(), [])

  useEffect(() => {
    const feed = threadFeedRef.current
    if (feed) feed.scrollTop = feed.scrollHeight
  }, [threadMessages])

  return (
    <section className="section advisor-section" id="maslahat">
      <div className="wrap">
        <div className="advisor-head reveal">
          <p className="eyebrow">AI maslahatchi</p>
          <h2>
            Sog‘liq va parvarish —<br />
            <em>savol-javob.</em>
          </h2>
          <p className="section-sub">
            Vazn tashlash, figura uchun mashqlar, soch va teri parvarishi, ovqatlanish yoki shikoyatlar — chatga
            yozing, maslahatchi qisqa javob beradi. <span className="demo-tag">namuna</span>
          </p>
        </div>

        <div className="adv-chat reveal">
          <div className="adv-chat-head">
            <span className="adv-chat-avatar" aria-hidden="true">
              C
            </span>
            <div className="adv-chat-who">
              <strong>Cilenic maslahatchi</strong>
              <span>
                <i className="adv-chat-dot" aria-hidden="true" /> onlayn · sun’iy intellekt
              </span>
            </div>
            <button type="button" className="adv-chat-reset" onClick={reset} disabled={busy}>
              Yangidan
            </button>
          </div>

          <div className="adv-feed" ref={feedRef} role="log" aria-live="polite" aria-busy={busy}>
            {messages.map((message, index) => (
              <div key={index} className={`adv-msg adv-msg--${message.role}`}>
                <div className="adv-bubble">{message.text}</div>
              </div>
            ))}

            {busy && (
              <div className="adv-msg adv-msg--assistant">
                <div className="adv-bubble adv-bubble--typing">
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
              </div>
            )}

            {error && (
              <div className="adv-msg adv-msg--assistant">
                <div className="adv-bubble adv-bubble--error">{error}</div>
              </div>
            )}
          </div>

          {messages.length === 1 && !busy && (
            <div className="adv-chat-chips">
              {CHIPS.map((chip) => (
                <button key={chip.label} type="button" className="chip" onClick={() => send(chip.text)}>
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          <form
            className="adv-composer"
            onSubmit={(event) => {
              event.preventDefault()
              send(draft)
            }}
          >
            <textarea
              id="advisorMessage"
              name="message"
              rows="1"
              placeholder="Masalan: sochimni qanday o‘stirsam bo‘ladi yoki vazn tashlash uchun nima qilay?"
              ref={inputRef}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                const el = event.target
                el.style.height = 'auto'
                el.style.height = `${Math.min(el.scrollHeight, 144)}px`
              }}
              onKeyDown={onKeyDown}
              aria-label="Xabar"
            />
            <button className="btn btn-primary adv-send" type="submit" disabled={busy || !draft.trim()}>
              {busy ? 'Yozmoqda…' : 'Yuborish'}
            </button>
          </form>

          <p className="adv-chat-caption">
            {source === 'gemini'
              ? 'Javob Gemini AI tomonidan tuzildi.'
              : source === 'mistral'
                ? 'Javob Mistral AI tomonidan tuzildi.'
                : source === 'local'
                  ? 'AI kaliti sozlanmagan yoki kvota tugagan — javob ichki bilim bazasidan olindi.'
                  : 'Enter — yuborish, Shift + Enter — yangi qator.'}
          </p>

          {messages.some((message) => message.role === 'user') && !thread && (
            <button type="button" className="adv-doctor-btn" onClick={startThread} disabled={threadBusy}>
              {threadBusy ? 'Shifokor izlanmoqda…' : 'Shifokorga yozish'}
            </button>
          )}
          {threadError && <p className="adv-chat-caption adv-chat-caption--error">{threadError}</p>}
        </div>

        {thread && (
          <div className="doc-chat reveal">
            <div className="doc-chat-head">
              <span className="adv-chat-avatar" aria-hidden="true">
                {thread.doctorName.slice(0, 1)}
              </span>
              <div className="adv-chat-who">
                <strong>{thread.doctorName}</strong>
                <span>
                  <i className="adv-chat-dot" aria-hidden="true" /> {thread.direction} · shifokor javobi shu yerda
                </span>
              </div>
              <button type="button" className="adv-chat-reset" onClick={closeThread}>
                Yopish
              </button>
            </div>

            <div className="doc-feed" ref={threadFeedRef} role="log" aria-live="polite">
              {threadMessages.map((message) => (
                <div key={message.id} className={`doc-msg doc-msg--${message.from}`}>
                  <span className="doc-msg-who">{message.author}</span>
                  <div className="doc-bubble">{message.text}</div>
                </div>
              ))}
            </div>

            <form className="doc-form" onSubmit={sendThread}>
              <input
                value={threadDraft}
                onChange={(event) => setThreadDraft(event.target.value)}
                placeholder="Shifokorga savolingizni yozing…"
                maxLength={800}
                aria-label="Shifokorga xabar"
              />
              <button className="btn btn-primary" type="submit" disabled={threadBusy || !threadDraft.trim()}>
                Yuborish
              </button>
            </form>
          </div>
        )}

        <p className="advisor-disclaimer">
          Bu maslahat tibbiy tashxis o‘rnini bosmaydi. Shoshilinch holatlarda 103 raqamiga yoki eng yaqin qabulxonaga
          murojaat qiling.
        </p>
      </div>
    </section>
  )
}
