import { useEffect, useMemo, useRef, useState } from 'react';
import { conversationMessages } from '../chat.js';

export default function ChatConversation({ messages, loading, connected, onSend }) {
  const viewport = useRef(null);
  const followLatest = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const sendingLock = useRef(false);
  const ordered = useMemo(() => conversationMessages(messages), [messages]);
  const pinned = ordered.filter((message) => message.fijado);

  function scrollToLatest() {
    if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
    followLatest.current = true;
    setShowJump(false);
  }

  useEffect(() => {
    if (followLatest.current && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [ordered]);

  async function send(event) {
    event?.preventDefault();
    const content = draft.trim();
    if (!onSend || !content || content.length > 1000 || sendingLock.current) return;
    sendingLock.current = true;
    setSending(true); setSendError('');
    const sentDraft = draft;
    try {
      followLatest.current = true;
      await onSend(content);
      setDraft((current) => current === sentDraft ? '' : current);
      scrollToLatest();
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'No se pudo enviar el mensaje. Inténtalo nuevamente.');
    } finally { sendingLock.current = false; setSending(false); }
  }

  return <section className="card chat-conversation-shell" aria-label="Conversación del chat global">
    <header className="chat-conversation-header"><span className="chat-room-icon" aria-hidden="true">8</span>
      <div><h2>Conversación en vivo</h2><small>La misma sala que ven los jugadores en el celular</small></div>
      <span className={`status ${connected ? 'status-live' : ''}`}>{connected ? 'EN VIVO' : 'RECONECTANDO'}</span></header>
    {pinned[0] && <div className="chat-conversation-pinned"><strong>FIJADO{pinned.length > 1 ? ` · ${pinned.length} mensajes` : ''}</strong>
      <span>{pinned[0].autor.nombre}: {pinned[0].contenido}</span></div>}
    <div ref={viewport} className="chat-conversation-viewport" role="log" aria-label="Mensajes del chat global"
      aria-live="polite" aria-relevant="additions text" tabIndex={0} onScroll={(event) => {
        const element = event.currentTarget;
        const near = element.scrollHeight - element.clientHeight - element.scrollTop <= 96;
        followLatest.current = near;
        setShowJump(!near);
      }}>
      {loading && !ordered.length ? <p className="chat-conversation-empty">Consultando mensajes…</p>
        : ordered.length ? ordered.map((message) => <article key={message.id} className={`chat-conversation-message ${message.es_propio ? 'chat-conversation-own' : ''}`}>
          {message.autor.foto_url ? <img className="chat-conversation-avatar" src={message.autor.foto_url} alt="" referrerPolicy="no-referrer" />
            : <span className="chat-conversation-avatar" aria-hidden="true">{initials(message.autor.nombre)}</span>}
          <div className="chat-conversation-bubble"><strong>{message.autor.nombre}{message.es_propio ? ' · Tú' : ''}</strong>
            {message.fijado && <small className="chat-conversation-pin">MENSAJE FIJADO</small>}
            <p>{message.contenido}</p><time dateTime={message.creado_en}>{formatDate(message.creado_en)}</time>
          </div>
        </article>) : <p className="chat-conversation-empty">Todavía no hay mensajes. Los mensajes de los jugadores aparecerán aquí.</p>}
    </div>
    {showJump && <button className="compact-button chat-conversation-jump" type="button" onClick={scrollToLatest}>Ir al último mensaje ↓</button>}
    {onSend ? <form className="chat-conversation-composer" onSubmit={send} aria-label="Enviar al chat global">
      {sendError && <p className="chat-send-error" role="alert">{sendError}</p>}
      <div className="chat-composer-row"><textarea aria-label="Mensaje al chat global" value={draft} maxLength={1000}
        rows={2} placeholder="Escribe un mensaje para los jugadores…" onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault(); void send();
          }
        }} />
        <button className="primary-button" type="submit" disabled={sending || !draft.trim()}>{sending ? 'Enviando…' : 'Enviar'}</button>
      </div><div className="chat-composer-help"><span>Enter para enviar · Shift + Enter para nueva línea</span><span>{draft.length}/1000</span></div>
    </form> : <footer className="chat-conversation-footer"><span className="chat-readonly-dot" />Vista del chat de jugadores · Solo lectura desde el POS</footer>}
  </section>;
}

const formatDate = (value) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
