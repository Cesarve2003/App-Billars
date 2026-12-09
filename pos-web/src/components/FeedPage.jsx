import { useEffect, useState } from 'react';
import {
  ApiError, createPublication, getPublicationImage, getPublications, updatePublication, withdrawPublication,
} from '../api.js';
import { publicationState } from '../feed.js';

const typeNames = { NOTICIA: 'Noticia', PROMOCION: 'Promoción', TORNEO: 'Torneo' };

function initialForm() {
  const from = new Date();
  const until = new Date(from.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    tipo: 'NOTICIA', titulo: '', contenido: '',
    vigente_desde: toLocalInput(from), vigente_hasta: toLocalInput(until), imagen: null,
  };
}

export default function FeedPage({ token, role, refreshKey = 0 }) {
  const [records, setRecords] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [editing, setEditing] = useState(null);
  const [withdraw, setWithdraw] = useState(null);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawError, setWithdrawError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [serverOffset, setServerOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');

  async function load() {
    setLoading(true);
    try {
      const response = await getPublications(token);
      const receivedAt = Date.now();
      const serverTime = Date.parse(response.hora_servidor ?? '');
      setNow(receivedAt);
      setServerOffset(Number.isFinite(serverTime) ? serverTime - receivedAt : 0);
      setRecords(response.publicaciones ?? []);
      setError(null);
    } catch (requestError) {
      setError(normalizeError(requestError, 'No se pudieron consultar las publicaciones.'));
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [token, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setError(null); setMessage('');
  }

  async function submit(event) {
    event.preventDefault();
    setError(null); setMessage('');
    const start = new Date(form.vigente_desde);
    const end = new Date(form.vigente_hasta);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      setError(new ApiError(400, 'VIGENCIA_INVALIDA', 'La fecha final debe ser posterior a la fecha inicial.'));
      return;
    }
    setSaving(true);
    const input = {
      tipo: form.tipo, titulo: form.titulo.trim(), contenido: form.contenido.trim(),
      vigente_desde: start.toISOString(),
      vigente_hasta: end.toISOString(),
      ...(editing ? { version: editing.version } : {}),
    };
    try {
      if (editing) await updatePublication(token, editing.id, input, form.imagen);
      else await createPublication(token, input, form.imagen);
      setMessage(editing ? 'Publicación actualizada.' : start.getTime() > Date.now() + serverOffset
        ? 'Publicación programada. Aparecerá durante la vigencia indicada.' : 'Publicación creada y enviada al feed.');
      setEditing(null); setForm(initialForm());
      await load();
    } catch (requestError) {
      setError(normalizeError(requestError, 'No se pudo guardar la publicación.'));
    } finally { setSaving(false); }
  }

  function beginEdit(publication) {
    setEditing(publication);
    setForm({
      tipo: publication.tipo, titulo: publication.titulo, contenido: publication.contenido,
      vigente_desde: toLocalInput(new Date(publication.vigente_desde)),
      vigente_hasta: toLocalInput(new Date(publication.vigente_hasta)), imagen: null,
    });
    setMessage(''); setError(null); window.scrollTo?.({ top: 0, behavior: 'smooth' });
  }

  async function confirmWithdraw(event) {
    event.preventDefault();
    if (!withdraw || saving || withdrawReason.trim().length < 3) return;
    setSaving(true); setWithdrawError('');
    try {
      await withdrawPublication(token, withdraw.id, { version: withdraw.version, motivo: withdrawReason.trim() });
      setRecords((current) => current.filter((publication) => publication.id !== withdraw.id));
      if (editing?.id === withdraw.id) { setEditing(null); setForm(initialForm()); }
      setWithdraw(null); setWithdrawReason(''); setMessage('Publicación eliminada del feed.');
      await load();
    } catch (requestError) {
      setWithdrawError(normalizeError(requestError, 'No se pudo eliminar la publicación.').message);
    } finally { setSaving(false); }
  }

  const visibleRecords = records.filter((publication) => showHistory
    || ['VISIBLE', 'PROGRAMADA'].includes(publicationState(publication, now + serverOffset)));

  return <div className="feed-admin-page">
    <form className="card feed-editor" onSubmit={submit}>
      <div className="section-heading"><div><span className="eyebrow">Contenido para clientes</span>
        <h2>{editing ? 'Editar publicación' : 'Nueva publicación'}</h2></div>
        {editing && <button className="compact-button" type="button" onClick={() => { setEditing(null); setForm(initialForm()); }}>Cancelar edición</button>}
      </div>
      <div className="form-grid feed-form-grid">
        <label>Tipo<select value={form.tipo} onChange={(event) => update('tipo', event.target.value)}>
          <option value="NOTICIA">Noticia</option><option value="PROMOCION">Promoción</option><option value="TORNEO">Torneo</option>
        </select></label>
        <label>Título<input value={form.titulo} minLength="3" maxLength="160" required
          onChange={(event) => update('titulo', event.target.value)} /></label>
        <label>Visible desde<input type="datetime-local" value={form.vigente_desde} required
          onChange={(event) => update('vigente_desde', event.target.value)} /></label>
        <label>Visible hasta<input type="datetime-local" value={form.vigente_hasta} required min={form.vigente_desde}
          onChange={(event) => update('vigente_hasta', event.target.value)} /></label>
        <label className="wide">Contenido<textarea value={form.contenido} minLength="3" maxLength="5000" required rows="6"
          onChange={(event) => update('contenido', event.target.value)} /></label>
      </div>
      <p className="feed-validity-help">La publicación solo aparece entre estas fechas y se oculta automáticamente al vencer.</p>
      <label className="file-picker" htmlFor="publication-image"><span>{form.imagen ? 'Cambiar imagen' : editing ? 'Reemplazar imagen (opcional)' : 'Agregar imagen (opcional)'}</span>
        <small>{form.imagen?.name ?? 'JPEG, PNG o WebP.'}</small></label>
      <input id="publication-image" aria-label="Imagen de la publicación" className="visually-hidden" type="file" accept="image/*"
        onChange={(event) => update('imagen', event.target.files?.[0] ?? null)} />
      {form.imagen && <LocalPreview file={form.imagen} />}
      {message && <div className="alert alert-success" role="status">{message}</div>}
      {error && <div className="alert alert-error" role="alert">{error.message}</div>}
      <button className="primary-button" disabled={saving} type="submit">{saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Publicar en el feed'}</button>
    </form>

    <section className="feed-records">
      <div className="section-heading"><div><span className="eyebrow">Administración</span><h2>Publicaciones</h2></div>
        <button className="compact-button" type="button" onClick={load} disabled={loading}>Actualizar</button></div>
      <label className="feed-history-toggle"><input type="checkbox" checked={showHistory}
        onChange={(event) => setShowHistory(event.target.checked)} />Mostrar historial (expiradas y eliminadas)</label>
      {loading && !records.length ? <div className="card empty-state">Consultando publicaciones…</div>
        : visibleRecords.length ? <div className="feed-admin-grid">{visibleRecords.map((publication) => <article className="card feed-admin-card" key={publication.id}>
          {publication.imagen_url && <ProtectedImage token={token} publication={publication} />}
          <div className="feed-card-heading"><span className={`feed-type feed-type-${publication.tipo.toLowerCase()}`}>{typeNames[publication.tipo]}</span>
            <span className={`status ${publicationState(publication, now + serverOffset) === 'VISIBLE' ? 'status-live' : ''}`}>{publicationState(publication, now + serverOffset)}</span></div>
          <h3>{publication.titulo}</h3><p>{publication.contenido}</p>
          {publication.tipo === 'TORNEO' && <TournamentParticipants publication={publication} />}
          <small>Vigencia: {formatDate(publication.vigente_desde)} — {formatDate(publication.vigente_hasta)}</small>
          <small>Autor: {publication.autor} · versión {publication.version}</small>
          {publication.motivo_retiro && <p className="feed-withdrawn">Eliminada: {publication.motivo_retiro}</p>}
          {publication.estado === 'PUBLICADA' && <div className="feed-actions"><button className="secondary-button" type="button" disabled={saving} onClick={() => beginEdit(publication)}>Editar</button>
            {role === 'ADMIN' && <button className="danger-button" type="button" disabled={saving} onClick={() => {
              setWithdraw(publication); setWithdrawReason('Eliminada manualmente desde el POS'); setWithdrawError('');
            }}>Eliminar del feed</button>}</div>}
          {withdraw?.id === publication.id && <form className="feed-withdraw-panel" onSubmit={confirmWithdraw}
            aria-label={`Eliminar ${publication.titulo}`}>
            <h4>¿Eliminar “{publication.titulo}” del feed?</h4>
            <p>Dejará de aparecer para los clientes. Se conservará un respaldo administrativo.</p>
            <label className="field">Motivo de eliminación<textarea minLength="3" maxLength="500" required value={withdrawReason}
              onChange={(event) => setWithdrawReason(event.target.value)} /></label>
            {withdrawError && <div className="alert alert-error" role="alert">{withdrawError}</div>}
            <div className="feed-actions"><button className="danger-button" type="submit" disabled={saving || withdrawReason.trim().length < 3}>
              {saving ? 'Eliminando…' : 'Confirmar eliminación'}</button>
              <button className="secondary-button" type="button" disabled={saving} onClick={() => setWithdraw(null)}>Cancelar</button></div>
          </form>}
        </article>)}</div> : <div className="card empty-state">{records.length && !showHistory
          ? 'No hay publicaciones activas ni programadas. Consulta el historial para ver las anteriores.' : 'No existen publicaciones.'}</div>}
    </section>
  </div>;
}

function TournamentParticipants({ publication }) {
  const participants = publication.preinscripciones ?? [];
  return <section className="tournament-participants">
    <div className="tournament-participants-heading"><h4>Preinscritos</h4>
      <span>{publication.total_preinscritos ?? participants.length}</span></div>
    {participants.length ? <ul>{participants.map((participant) => <li
      key={`${participant.nombre}-${participant.preinscrito_en}`}>
      {participant.foto_url ? <img src={participant.foto_url} alt="" referrerPolicy="no-referrer" />
        : <span className="participant-avatar">{initials(participant.nombre)}</span>}
      <span><strong>{participant.nombre}</strong><small>{formatDate(participant.preinscrito_en)}</small></span>
    </li>)}</ul> : <p className="feed-no-participants">Todavía no hay clientes preinscritos.</p>}
  </section>;
}

function LocalPreview({ file }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(file); setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url ? <img className="publication-preview" src={url} alt="Vista previa de la publicación" /> : null;
}

function ProtectedImage({ token, publication }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let active = true; let objectUrl = '';
    getPublicationImage(token, publication.id).then((blob) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob); setUrl(objectUrl);
    }).catch(() => {});
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [token, publication.id, publication.version]);
  return url ? <img className="feed-admin-image" src={url} alt="" /> : <div className="feed-image-loading">Cargando imagen…</div>;
}

function toLocalInput(date) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}
const formatDate = (value) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const normalizeError = (error, fallback) => error instanceof ApiError ? error : new ApiError(0, 'ERROR_INESPERADO', fallback);
