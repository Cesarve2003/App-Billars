import { useCallback, useEffect, useState } from 'react';
import { getConnectedClients } from '../api.js';

export default function ConnectedClientsPage({ token, connected = false, refreshKey = 0 }) {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [manualRevision, setManualRevision] = useState(0);
  const refresh = useCallback(() => setManualRevision((current) => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    getConnectedClients(token, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setSnapshot(result); setError('');
    }).catch((requestError) => {
      if (!controller.signal.aborted) setError(requestError.message ?? 'No se pudieron consultar las conexiones.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, connected, refreshKey, manualRevision]);

  useEffect(() => {
    const timer = setInterval(refresh, 15_000);
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [refresh]);

  const users = snapshot?.usuarios ?? [];
  return <section className="connected-clients-page">
    <div className="card connected-clients-summary"><div className="connected-clients-total">
      <span className="connected-clients-count">{error || !snapshot ? '—' : snapshot.total}</span>
      <div><h2>Clientes conectados</h2><p>Usuarios con conexión activa a la app, sin duplicar sus dispositivos.</p></div>
    </div><div className="connected-clients-controls"><span className={`status ${connected ? 'status-live' : ''}`}>
      {connected ? 'EN VIVO' : 'CONSULTA PERIÓDICA'}</span>
      <button className="compact-button" type="button" disabled={loading} onClick={refresh}>{loading ? 'Consultando…' : 'Actualizar'}</button>
    </div></div>
    {error ? <div className="alert alert-error" role="alert">{error} No se puede confirmar quién está conectado en este momento.</div>
      : loading && !snapshot ? <div className="card empty-state">Consultando usuarios conectados…</div>
        : users.length ? <div className="connected-clients-grid">{users.map((user) => <article className="card connected-client" key={user.id}>
          <div className="connected-client-avatar">{user.foto_url ? <img src={user.foto_url} alt="" referrerPolicy="no-referrer" />
            : <span aria-hidden="true">{initials(user.nombre)}</span>}<i aria-hidden="true" /></div>
          <div className="connected-client-info"><h3>{user.nombre}</h3><span className="connected-client-label">Conectado a la app</span>
            <small>Desde {formatDate(user.conectado_desde)}</small>
            {user.conexiones > 1 && <small>{user.conexiones} conexiones activas</small>}
          </div>
        </article>)}</div> : <div className="card empty-state">No hay clientes conectados a la app en este momento.</div>}
    <p className="connected-clients-note">Solo visualización. Esta lista no incluye al personal del POS ni confirma presencia física o conexión al Wi-Fi del local.</p>
    {snapshot && !error && <small className="connected-clients-updated">Última consulta: {formatDate(snapshot.consultado_en)}</small>}
  </section>;
}

const formatDate = (value) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(value));
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
