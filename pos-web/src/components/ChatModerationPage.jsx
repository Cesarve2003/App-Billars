import { useEffect, useRef, useState } from 'react';
import {
  ApiError, getChatMessages, getChatReports, pinChatMessage, resolveChatReport,
  sendChatMessage, silenceChatUser, unsilenceChatUser, withdrawChatMessage,
} from '../api.js';
import ChatConversation from './ChatConversation.jsx';
import NumericInput from './NumericInput.jsx';

export default function ChatModerationPage({ token, role = 'ADMIN', connected = false, refreshKey = 0 }) {
  const [messages, setMessages] = useState([]);
  const [reports, setReports] = useState([]);
  const [reportFilter, setReportFilter] = useState('PENDIENTE');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [view, setView] = useState('conversation');
  const canModerate = role === 'ADMIN';
  const requestSequence = useRef(0);

  async function load(filter = reportFilter) {
    const sequence = ++requestSequence.current;
    setLoading(true);
    try {
      const [messageResult, reportResult] = await Promise.all([
        getChatMessages(token), canModerate ? getChatReports(token, filter) : Promise.resolve({ reportes: [] }),
      ]);
      if (sequence !== requestSequence.current) return;
      setMessages(messageResult.mensajes ?? []);
      setReports(reportResult.reportes ?? []);
      setError(null);
    } catch (requestError) {
      if (sequence !== requestSequence.current) return;
      setError(normalizeError(requestError, 'No se pudo consultar el chat global.'));
    } finally { if (sequence === requestSequence.current) setLoading(false); }
  }

  useEffect(() => {
    void load();
    return () => { requestSequence.current += 1; };
  }, [token, role, refreshKey, connected]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(key, operation, success) {
    setBusy(key); setError(null); setNotice('');
    try {
      await operation();
      setNotice(success);
      await load();
    } catch (requestError) {
      setError(normalizeError(requestError, 'No se pudo completar la acción de moderación.'));
    } finally { setBusy(''); }
  }

  function changeFilter(value) {
    setReportFilter(value);
    void load(value);
  }

  async function send(content) {
    const message = await sendChatMessage(token, content);
    // No permitir que una consulta anterior sustituya el mensaje recién confirmado.
    requestSequence.current += 1;
    setMessages((current) => [...current.filter((entry) => entry.id !== message.id), message]);
    void load();
  }

  return <div className="chat-moderation-page">
    <div className="chat-view-toolbar"><div className="chat-view-switch" aria-label="Vista del chat">
      <button className={`compact-button ${view === 'conversation' ? 'chat-view-active' : ''}`} type="button"
        aria-pressed={view === 'conversation'} onClick={() => setView('conversation')}>Chat global</button>
      {canModerate && <button className={`compact-button ${view === 'moderation' ? 'chat-view-active' : ''}`} type="button"
        aria-pressed={view === 'moderation'} onClick={() => setView('moderation')}>Moderación{reports.some((report) => report.estado === 'PENDIENTE')
          ? ` (${reports.filter((report) => report.estado === 'PENDIENTE').length})` : ''}</button>}
    </div><button className="compact-button" type="button" onClick={() => load()} disabled={loading}>Actualizar chat</button></div>
    {notice && <div className="alert alert-success" role="status">{notice}</div>}
    {error && <div className="alert alert-error" role="alert">{error.message}</div>}
    {view === 'conversation' || !canModerate ? <ChatConversation messages={messages} loading={loading} connected={connected}
      onSend={['ADMIN', 'CAJERO'].includes(role) ? send : undefined} /> : <><section>
      <div className="section-heading"><div><span className="eyebrow">Sala del establecimiento</span>
        <h2>Mensajes recientes</h2></div><button className="compact-button" type="button"
        onClick={() => load()} disabled={loading}>Actualizar</button></div>
      {loading && !messages.length ? <div className="card empty-state">Consultando mensajes…</div>
        : messages.length ? <div className="chat-admin-list">{messages.map((message) => <ModerationMessage
          key={message.id} message={message} busy={busy} act={act} token={token} />)}</div>
          : <div className="card empty-state">No existen mensajes dentro de la retención de 90 días.</div>}
    </section>
    <section>
      <div className="section-heading"><div><span className="eyebrow">Cola de revisión</span><h2>Reportes</h2></div>
        <label className="chat-report-filter">Estado<select value={reportFilter}
          onChange={(event) => changeFilter(event.target.value)}><option value="PENDIENTE">Pendientes</option>
          <option value="ATENDIDO">Atendidos</option><option value="DESCARTADO">Descartados</option>
          <option value="TODOS">Todos</option></select></label></div>
      {reports.length ? <div className="chat-report-list">{reports.map((report) => <ReportCard key={report.id}
        report={report} token={token} busy={busy} act={act} />)}</div>
        : <div className="card empty-state">No hay reportes con este estado.</div>}
    </section></>}
  </div>;
}

function ModerationMessage({ message, busy, act, token }) {
  const [withdrawReason, setWithdrawReason] = useState('');
  const [silenceReason, setSilenceReason] = useState('');
  const [hours, setHours] = useState('24');
  return <article className={`card chat-admin-message ${message.estado === 'RETIRADO' ? 'chat-message-withdrawn' : ''}`}>
    <div className="chat-admin-heading"><div className="chat-admin-author">
      {message.autor.foto_url ? <img src={message.autor.foto_url} alt="" referrerPolicy="no-referrer" />
        : <span>{initials(message.autor.nombre)}</span>}
      <div><strong>{message.autor.nombre}</strong><small>{formatDate(message.creado_en)}</small></div></div>
      <div className="chat-message-badges">{message.fijado && <span className="status status-live">FIJADO</span>}
        {message.reportes_pendientes > 0 && <span className="status">{message.reportes_pendientes} REPORTE(S)</span>}
        {message.estado === 'RETIRADO' && <span className="status">RETIRADO</span>}</div></div>
    <p>{message.contenido}</p>
    {message.motivo_retiro && <small>Motivo de retiro: {message.motivo_retiro}</small>}
    {message.estado === 'PUBLICADO' && <>
      <div className="chat-inline-actions"><button className="secondary-button" type="button"
        disabled={Boolean(busy)} onClick={() => act(`pin-${message.id}`,
          () => pinChatMessage(token, message.id, !message.fijado),
          message.fijado ? 'Mensaje desfijado.' : 'Mensaje fijado.')}>{message.fijado ? 'Desfijar' : 'Fijar'}</button></div>
      <div className="chat-moderation-forms"><div><label>Motivo para retirar<input value={withdrawReason}
        maxLength="500" onChange={(event) => setWithdrawReason(event.target.value)} /></label>
        <button className="danger-button" type="button" disabled={Boolean(busy) || withdrawReason.trim().length < 3}
          onClick={() => act(`withdraw-${message.id}`, () => withdrawChatMessage(token, message.id, withdrawReason.trim()),
            'Mensaje retirado del chat.')}>Retirar mensaje</button></div>
      <div><label>Silenciar al autor<input value={silenceReason} maxLength="500" placeholder="Motivo"
        onChange={(event) => setSilenceReason(event.target.value)} /></label><label>Horas<NumericInput min="1" max="720"
        value={hours} onChange={(event) => setHours(event.target.value)} /></label>
        <div className="chat-inline-actions"><button className="danger-button" type="button"
           disabled={Boolean(busy) || silenceReason.trim().length < 3 || !Number.isSafeInteger(Number(hours)) || Number(hours) < 1 || Number(hours) > 720}
          onClick={() => act(`silence-${message.id}`, () => silenceChatUser(token, message.autor_id, {
             motivo: silenceReason.trim(), duracion_horas: Number(hours),
          }), 'Cliente silenciado.')}>Silenciar</button><button className="secondary-button" type="button"
          disabled={Boolean(busy)} onClick={() => act(`unsilence-${message.id}`,
            () => unsilenceChatUser(token, message.autor_id), 'Cliente habilitado.')}>Habilitar</button></div></div></div>
    </>}
  </article>;
}

function ReportCard({ report, token, busy, act }) {
  const [note, setNote] = useState('');
  return <article className="card chat-report-card"><div className="chat-admin-heading"><div>
    <strong>Mensaje de {report.autor}</strong><small>Reportado por {report.reportado_por} · {formatDate(report.creado_en)}</small></div>
    <span className={`status ${report.estado === 'PENDIENTE' ? 'status-live' : ''}`}>{report.estado}</span></div>
    <blockquote>{report.contenido}</blockquote><p><strong>Motivo:</strong> {report.motivo}</p>
    {report.nota_resolucion && <small>Resolución: {report.nota_resolucion}</small>}
    {report.estado === 'PENDIENTE' && <div className="chat-report-resolution"><label>Nota de resolución<input
      value={note} maxLength="500" onChange={(event) => setNote(event.target.value)} /></label>
      <div className="chat-inline-actions"><button className="primary-button" type="button"
        disabled={Boolean(busy) || note.trim().length < 3} onClick={() => act(`report-${report.id}`,
          () => resolveChatReport(token, report.id, { estado: 'ATENDIDO', nota: note.trim() }),
          'Reporte atendido.')}>Marcar atendido</button><button className="secondary-button" type="button"
        disabled={Boolean(busy) || note.trim().length < 3} onClick={() => act(`report-${report.id}`,
          () => resolveChatReport(token, report.id, { estado: 'DESCARTADO', nota: note.trim() }),
          'Reporte descartado.')}>Descartar</button></div></div>}
  </article>;
}

const formatDate = (value) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const normalizeError = (error, fallback) => error instanceof ApiError ? error : new ApiError(0, 'ERROR_INESPERADO', fallback);
