import { useEffect, useRef, useState } from 'react'

const initialsOf = (name) =>
  String(name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('') || '?'

const timeOf = (iso) =>
  new Date(iso).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

// Bemor ↔ shifokor chati: AI bemorni yo‘nalishga mos shifokorga ulaydi,
// shifokor shu yerda javob beradi va bemor saytdagi chatda o‘qiydi.
export default function PatientThreads({ token, me }) {
  const [threads, setThreads] = useState([])
  const [activeId, setActiveId] = useState('')
  const [thread, setThread] = useState(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const feedRef = useRef(null)

  const loadList = async () => {
    try {
      const response = await fetch('/api/admin/threads', { headers: { 'x-admin-token': token } })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        setError(data?.error || 'Chatlarni yuklab bo‘lmadi.')
        return
      }
      setThreads(data.threads ?? [])
      setActiveId((current) => current || data.threads?.[0]?.id || '')
    } catch {
      setError('Server bilan aloqa yo‘q.')
    } finally {
      setLoading(false)
    }
  }

  const loadThread = async (id) => {
    if (!id) return
    try {
      const response = await fetch(`/api/admin/threads/${id}`, { headers: { 'x-admin-token': token } })
      const data = await response.json().catch(() => null)
      if (!response.ok) return
      setThread(data.thread)
    } catch {
      /* keyingi urinishda qayta yuklanadi */
    }
  }

  useEffect(() => {
    loadList()
    const timer = setInterval(loadList, 6000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    if (!activeId) return
    loadThread(activeId)
    const timer = setInterval(() => loadThread(activeId), 5000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, token])

  useEffect(() => {
    const feed = feedRef.current
    if (feed) feed.scrollTop = feed.scrollHeight
  }, [thread])

  const send = async (event) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text || !activeId || sending) return

    setSending(true)
    setError('')
    try {
      const response = await fetch(`/api/admin/threads/${activeId}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ text }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        setError(data?.error || 'Xabar yuborilmadi.')
        return
      }
      setDraft('')
      await loadThread(activeId)
      await loadList()
    } catch {
      setError('Server bilan aloqa yo‘q.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="admin-card chat-card" id="bemor-chati">
      <div className="chat-head">
        <div className="chat-title">
          <span className="chat-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path
                d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"
                fill="currentColor"
              />
            </svg>
          </span>
          <div>
            <h2>Bemor chati</h2>
            <p className="chat-sub">AI yo‘naltirgan bemorlar · shifokor javobi saytda ko‘rinadi</p>
          </div>
        </div>
        <span className="chat-count">{threads.length} chat</span>
      </div>

      {error && <p className="admin-empty error">{error}</p>}

      <div className="thread-layout">
        <div className="thread-list">
          {loading && threads.length === 0 && <p className="admin-empty">Yuklanmoqda…</p>}
          {!loading && threads.length === 0 && <p className="admin-empty">Hozircha bemor chati yo‘q.</p>}
          {threads.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`thread-item${item.id === activeId ? ' is-active' : ''}`}
              onClick={() => setActiveId(item.id)}
            >
              <span className="thread-item-top">
                <strong>{item.patientName}</strong>
                <small>{timeOf(item.updatedAt)}</small>
              </span>
              <span className="thread-item-sub">
                {item.direction} · {item.doctorName}
              </span>
              <span className="thread-item-last">{item.last || 'Xabar yo‘q'}</span>
              <span className="thread-item-tag">{item.status}</span>
            </button>
          ))}
        </div>

        <div className="thread-chat">
          {!thread && <p className="admin-empty">Chatni tanlang.</p>}
          {thread && (
            <>
              <div className="thread-chat-head">
                <strong>{thread.patientName}</strong>
                <span>
                  {thread.direction} · {thread.doctorName}
                </span>
              </div>

              <div className="chat-body" ref={feedRef}>
                {thread.messages.map((message) => {
                  const mine = message.from === 'doctor'
                  return (
                    <div className={`chat-row${mine ? ' own' : ''}`} key={message.id}>
                      {!mine && (
                        <span
                          className={`chat-avatar chat-avatar--${message.from === 'ai' ? 'admin' : 'shifokor'}`}
                          aria-hidden="true"
                        >
                          {message.from === 'ai' ? 'AI' : initialsOf(message.author)}
                        </span>
                      )}
                      <div className="chat-bubble-wrap">
                        <div className="chat-meta">
                          <strong>{message.author}</strong>
                          <small>{timeOf(message.createdAt)}</small>
                        </div>
                        <div className="chat-bubble">{message.text}</div>
                      </div>
                      {mine && (
                        <span className="chat-avatar chat-avatar--self" aria-hidden="true">
                          {initialsOf(me?.username)}
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>

              <form className="chat-composer" onSubmit={send}>
                <span className="chat-avatar chat-avatar--self" aria-hidden="true">
                  {initialsOf(me?.username)}
                </span>
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Bemorga javob yozing…"
                  maxLength={800}
                  aria-label="Bemorga javob"
                />
                <button className="chat-send" type="submit" disabled={sending || !draft.trim()} aria-label="Yuborish">
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path
                      d="M3.4 20.4l17.4-8.4a1 1 0 0 0 0-1.8L3.4 1.8a1 1 0 0 0-1.4 1.1l1.6 6.5L14 12l-10.4 2.6-1.6 6.5a1 1 0 0 0 1.4 1.3z"
                      fill="currentColor"
                    />
                  </svg>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
