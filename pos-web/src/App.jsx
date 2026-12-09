import { useCallback, useEffect, useRef, useState } from 'react';
import {
  acknowledgeTimeAlert, ApiError, getAccount, getPendingTimeAlerts, logoutStaff, refreshStaffSession,
} from './api.js';
import { formatMoney } from './payment.js';
import AccountView from './components/AccountView.jsx';
import PaymentForm from './components/PaymentForm.jsx';
import ConfigurationPage from './components/ConfigurationPage.jsx';
import CatalogPage from './components/CatalogPage.jsx';
import TablesPage from './components/TablesPage.jsx';
import CashPage from './components/CashPage.jsx';
import HistoryPage from './components/HistoryPage.jsx';
import LoginPage from './components/LoginPage.jsx';
import ChangePasswordPage from './components/ChangePasswordPage.jsx';
import StaffPage from './components/StaffPage.jsx';
import FeedPage from './components/FeedPage.jsx';
import ChatModerationPage from './components/ChatModerationPage.jsx';
import ConnectedClientsPage from './components/ConnectedClientsPage.jsx';
import NotificationCenter from './components/NotificationCenter.jsx';
import ToastStack from './components/ToastStack.jsx';
import { connectPosSocket } from './realtime.js';
import {
  MAX_NOTIFICACIONES, MAX_TOASTS, DURACION_TOAST_MS, DURACION_TOAST_CRITICO_MS,
  crearNotificacion, notificacionDesdeAlerta, notificacionDesdeEvento,
} from './notifications.js';

export default function App({ socketFactory = connectPosSocket }) {
  const [auth, setAuth] = useState({ loading: true, token: '', user: null });
  const [sessionInput, setSessionInput] = useState('');
  const [activeSessionId, setActiveSessionId] = useState('');
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [paymentResult, setPaymentResult] = useState(null);
  const [screen, setScreen] = useState('mesas');
  const [socketStatus, setSocketStatus] = useState('disconnected');
  const [timeAlerts, setTimeAlerts] = useState([]);
  const [notificaciones, setNotificaciones] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [acknowledgingAlert, setAcknowledgingAlert] = useState(false);
  const [realtimeRevision, setRealtimeRevision] = useState({ tables: 0, history: 0, account: 0, feed: 0, chat: 0, presence: 0 });
  const abortRef = useRef(null);
  const realtimeAbortRef = useRef(null);
  const activeSessionRef = useRef('');
  const notificacionesVistas = useRef(new Set());
  const toastTimers = useRef(new Set());

  const dismissToast = useCallback((id) => {
    setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, saliendo: true } : toast)));
    const timer = setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
      toastTimers.current.delete(timer);
    }, 220);
    toastTimers.current.add(timer);
  }, []);

  const registrarNotificacion = useCallback((notificacion) => {
    if (!notificacion || notificacionesVistas.current.has(notificacion.id)) return;
    notificacionesVistas.current.add(notificacion.id);
    setNotificaciones((current) => [notificacion, ...current].slice(0, MAX_NOTIFICACIONES));
    const duracion = notificacion.tono === 'danger' || notificacion.tipo === 'tiempo'
      ? DURACION_TOAST_CRITICO_MS : DURACION_TOAST_MS;
    setToasts((current) => [{ ...notificacion, duracion }, ...current].slice(0, MAX_TOASTS));
    const timer = setTimeout(() => {
      dismissToast(notificacion.id);
      toastTimers.current.delete(timer);
    }, duracion);
    toastTimers.current.add(timer);
  }, [dismissToast]);

  const marcarTodasLeidas = useCallback(() => {
    setNotificaciones((current) => current.map((notificacion) => (
      notificacion.leida ? notificacion : { ...notificacion, leida: true }
    )));
  }, []);

  const marcarLeida = useCallback((id) => {
    setNotificaciones((current) => current.map((notificacion) => (
      notificacion.id === id ? { ...notificacion, leida: true } : notificacion
    )));
  }, []);

  useEffect(() => () => {
    abortRef.current?.abort();
    realtimeAbortRef.current?.abort();
    for (const timer of toastTimers.current) clearTimeout(timer);
    toastTimers.current.clear();
  }, []);
  useEffect(() => { activeSessionRef.current = activeSessionId; }, [activeSessionId]);
  useEffect(() => {
    refreshStaffSession().then(applyAuthentication)
      .catch(() => setAuth({ loading: false, token: '', user: null }));
  }, []);
  useEffect(() => {
    if (!auth.token) return undefined;
    const payload = parseJwt(auth.token);
    const delay = Math.max(5000, (payload.exp * 1000) - Date.now() - 60000);
    const timer = setTimeout(() => refreshStaffSession().then(applyAuthentication).catch(handleExpired), delay);
    return () => clearTimeout(timer);
  }, [auth.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!auth.token || auth.user?.requiere_cambio_password) return undefined;
    let active = true;
    getPendingTimeAlerts(auth.token).then((alerts) => {
      if (!active) return;
      setTimeAlerts(alerts);
      for (const alerta of alerts) registrarNotificacion(notificacionDesdeAlerta(alerta));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [auth.token, auth.user?.requiere_cambio_password, registrarNotificacion]);
  useEffect(() => {
    if (!auth.token || auth.user?.requiere_cambio_password) return undefined;
    const socket = socketFactory(auth.token);
    setSocketStatus('connecting');
    socket.on('connect', () => setSocketStatus('connected'));
    socket.on('disconnect', () => setSocketStatus('disconnected'));
    socket.on('connect_error', () => setSocketStatus('disconnected'));

    const refresh = (payload = {}) => setRealtimeRevision((current) => ({
      ...current,
      tables: current.tables + 1,
      history: current.history + 1,
      feed: current.feed,
      chat: current.chat,
      account: payload.sesion_id && payload.sesion_id === activeSessionRef.current
        ? current.account + 1 : current.account,
    }));
    socket.on('mesas:actualizadas', (payload = {}) => {
      registrarNotificacion(notificacionDesdeEvento('mesas:actualizadas', payload));
      refresh(payload);
    });
    socket.on('cuenta:actualizada', refresh);
    socket.on('pago:exitoso', (payload = {}) => {
      registrarNotificacion(notificacionDesdeEvento('pago:exitoso', payload));
      refresh(payload);
    });
    socket.on('feed:actualizado', () => setRealtimeRevision((current) => ({
      ...current, history: current.history + 1, feed: current.feed + 1,
    })));
    const refreshChat = () => setRealtimeRevision((current) => ({ ...current, chat: current.chat + 1 }));
    socket.on('chat:actualizado', refreshChat);
    socket.on('chat:moderacion', refreshChat);
    socket.on('clientes:conexion-actualizada', () => setRealtimeRevision((current) => ({
      ...current, presence: current.presence + 1,
    })));
    socket.on('sesion:alerta-dos-minutos', (payload) => {
      setTimeAlerts((current) => current.some((alert) => alert.id === payload.alerta_id)
        ? current : [...current, {
          id: payload.alerta_id, sesion_id: payload.sesion_id, numero_mesa: Number(payload.numero_mesa),
          segundos_restantes: Number(payload.segundos_restantes), creado_en: new Date().toISOString(),
        }]);
      registrarNotificacion(notificacionDesdeEvento('sesion:alerta-dos-minutos', payload));
      playTimeAlertSound();
      refresh(payload);
    });
    return () => {
      socket.disconnect();
      setSocketStatus('disconnected');
    };
  }, [auth.token, auth.user?.requiere_cambio_password, socketFactory, registrarNotificacion]);
  useEffect(() => {
    if (!realtimeRevision.account || !activeSessionId || !auth.token) return undefined;
    realtimeAbortRef.current?.abort();
    const controller = new AbortController();
    realtimeAbortRef.current = controller;
    getAccount(activeSessionId, auth.token, controller.signal)
      .then((updated) => {
        setAccount(updated);
        setError(null);
      })
      .catch((requestError) => {
        if (requestError.name !== 'AbortError') setError(requestError instanceof ApiError ? requestError
          : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo actualizar la cuenta en tiempo real.'));
      });
    return () => controller.abort();
  }, [realtimeRevision.account, activeSessionId, auth.token]);

  function applyAuthentication(result, { anunciar = false } = {}) {
    setAuth({ loading: false, token: result.access_token, user: result.usuario });
    if (anunciar) {
      registrarNotificacion(crearNotificacion({
        id: `sesion:${Date.now()}`,
        tipo: 'seguridad',
        tono: 'gold',
        titulo: 'Sesión iniciada',
        descripcion: `Bienvenido, ${result.usuario.nombre}.`,
      }));
    }
  }

  function handleExpired() {
    setAuth({ loading: false, token: '', user: null });
  }

  async function handleLogout() {
    try { await logoutStaff(); } catch { /* La sesión local se cierra aunque la red falle. */ }
    setAuth({ loading: false, token: '', user: null });
    setAccount(null); setPaymentResult(null); setTimeAlerts([]); setScreen('mesas');
    setNotificaciones([]); setToasts([]); notificacionesVistas.current.clear();
  }

  async function acknowledgeCurrentTimeAlert() {
    const current = timeAlerts[0];
    if (!current || acknowledgingAlert) return;
    setAcknowledgingAlert(true);
    try {
      await acknowledgeTimeAlert(auth.token, current.id);
      setTimeAlerts((alerts) => alerts.filter((alert) => alert.id !== current.id));
      marcarLeida(`alerta:${current.id}`);
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError
        : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo reconocer la alerta de tiempo.'));
    } finally { setAcknowledgingAlert(false); }
  }

  async function loadAccount(event, forcedId) {
    event?.preventDefault();
    const sessionId = (forcedId ?? sessionInput).trim();
    if (!sessionId || !auth.token) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    setPaymentResult(null);
    try {
      const loaded = await getAccount(sessionId, auth.token, controller.signal);
      setAccount(loaded);
      setActiveSessionId(sessionId);
      setSessionInput(sessionId);
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError(requestError instanceof ApiError ? requestError : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo conectar con el servidor.'));
        setAccount(null);
      }
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  }

  function handlePaid(result) {
    setPaymentResult(result);
    if (result?.cuenta) setAccount(result.cuenta);
  }

  function openSessionCharge(sessionId) {
    setScreen('cobros');
    loadAccount(null, sessionId);
  }

  const releasedByServer = paymentResult?.cuenta?.estado_mesa === 'DISPONIBLE'
    && paymentResult?.cuenta?.estado_sesion === 'FINALIZADA';

  if (auth.loading) return <main className="login-shell"><div className="card empty-state">Restaurando sesión segura…</div></main>;
  if (!auth.token) return <LoginPage onAuthenticated={(result) => applyAuthentication(result, { anunciar: true })} />;
  if (auth.user.requiere_cambio_password) return <ChangePasswordPage token={auth.token} user={auth.user}
    onChanged={applyAuthentication} onLogout={handleLogout} />;

  const token = auth.token;
  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#main" aria-label="Cue Control, ir al contenido">
          <img className="brand-logo" src="/logo.png" alt="" />
          <span><strong>Cue Control</strong><small>POS · Cobros</small></span>
        </a>
        <nav className="topnav" aria-label="Módulos principales">
          <button className={screen === 'mesas' ? 'active' : ''} type="button" onClick={() => setScreen('mesas')}>Mesas</button>
          <button className={screen === 'cobros' ? 'active' : ''} type="button" onClick={() => setScreen('cobros')}>Cobros</button>
          <button className={screen === 'caja' ? 'active' : ''} type="button" onClick={() => setScreen('caja')}>Caja</button>
          <button className={screen === 'catalogo' ? 'active' : ''} type="button" onClick={() => setScreen('catalogo')}>Catálogo</button>
          <button className={screen === 'historiales' ? 'active' : ''} type="button" onClick={() => setScreen('historiales')}>Historiales</button>
          <button className={screen === 'feed' ? 'active' : ''} type="button" onClick={() => setScreen('feed')}>Feed</button>
          <button className={screen === 'chat' ? 'active' : ''} type="button" onClick={() => setScreen('chat')}>Chat</button>
          <button className={screen === 'conectados' ? 'active' : ''} type="button" onClick={() => setScreen('conectados')}>Conectados</button>
          {auth.user.rol === 'ADMIN' && <button className={screen === 'personal' ? 'active' : ''} type="button" onClick={() => setScreen('personal')}>Personal</button>}
          <button className={screen === 'configuracion' ? 'active' : ''} type="button" onClick={() => setScreen('configuracion')}>Configuración</button>
        </nav>
        <div className="active-user"><NotificationCenter notificaciones={notificaciones} onMarcarTodas={marcarTodasLeidas} onMarcarLeida={marcarLeida} /><span><strong>{auth.user.nombre}</strong><small>{auth.user.rol} · {auth.user.establecimiento} · {socketStatus === 'connected' ? 'En vivo' : 'Reconectando'}</small></span><button className="compact-button" type="button" onClick={handleLogout}>Salir</button></div>
      </header>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {timeAlerts[0] && <aside className="time-alert-banner" role="alert" aria-live="assertive">
        <div><span className="time-alert-icon" aria-hidden="true">!</span><span><strong>Quedan 2 minutos en Mesa {timeAlerts[0].numero_mesa}</strong>
          <small>Avise a los jugadores y prepare el cierre o una extensión. {timeAlerts.length > 1 ? `${timeAlerts.length} alertas pendientes.` : ''}</small></span></div>
        <button type="button" onClick={acknowledgeCurrentTimeAlert} disabled={acknowledgingAlert}>
          {acknowledgingAlert ? 'Confirmando…' : 'Entendido'}
        </button>
      </aside>}

      <main id="main">
        <section className="hero">
          <span className="eyebrow">{screen === 'conectados' ? 'Conexiones en tiempo real' : screen === 'chat' ? 'Comunidad en tiempo real' : screen === 'feed' ? 'Comunidad y novedades' : screen === 'cobros' ? 'Cobro seguro' : screen === 'caja' ? 'Turno y arqueo' : screen === 'catalogo' ? 'Stock y Kardex' : screen === 'historiales' ? 'Trazabilidad completa' : screen === 'personal' ? 'Accesos del equipo' : screen === 'mesas' ? 'Operación en vivo' : 'Control del establecimiento'}</span>
          <h1>{screen === 'conectados' ? 'Usuarios conectados a la app' : screen === 'chat' ? 'Chat global de jugadores' : screen === 'feed' ? 'Feed de noticias y torneos' : screen === 'cobros' ? 'Cobros en efectivo y transferencia' : screen === 'caja' ? 'Caja del personal' : screen === 'catalogo' ? 'Catálogo e inventario' : screen === 'historiales' ? 'Historiales del establecimiento' : screen === 'personal' ? 'Personal y credenciales' : screen === 'mesas' ? 'Mesas y cronómetros' : 'Configuración administrativa'}</h1>
          <p>{screen === 'conectados' ? 'Visualice únicamente los clientes que mantienen una conexión activa con la aplicación.' : screen === 'chat' ? 'Participe en la conversación de los jugadores en vivo. El ADMIN también puede revisar reportes y moderar el contenido.' : screen === 'feed' ? 'Publique noticias, promociones y torneos con imagen y vigencia para la aplicación móvil.' : screen === 'cobros' ? 'Distribuya el cobro por integrante y registre efectivo, transferencia o ambas formas.' : screen === 'caja' ? 'Abra su turno antes de cobrar y registre retiros, egresos y arqueo.' : screen === 'catalogo' ? 'Configure productos, proveedores, precios y existencias del local.' : screen === 'historiales' ? 'Consulte sesiones, cobros, comandas, inventario, caja y acciones del personal.' : screen === 'personal' ? 'Cree cajeros, controle su acceso y restablezca credenciales temporales.' : screen === 'mesas' ? 'Controle sesiones libres o programadas, jugadores, pausas y extensiones.' : 'Administre los datos, la tarifa vigente y las mesas sin editar código.'}</p>
        </section>

        {screen === 'cobros' ? <>
        <form className="session-loader card" onSubmit={loadAccount}>
          <div className="loader-grid">
            <input aria-label="ID de sesión" type="text" minLength={36} maxLength={36} pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}" autoComplete="off" spellCheck={false} placeholder="UUID de la sesión" value={sessionInput} onChange={(event) => setSessionInput(event.target.value)} required />
             <button className="secondary-button" type="submit" disabled={loading || !sessionInput.trim()}>{loading ? 'Cargando…' : 'Cargar cuenta'}</button>
          </div>
        </form>

        {error && <div className="alert alert-error page-alert" role="alert"><strong>{error.status ? `Error ${error.status}` : 'Sin conexión'}</strong><span>{error.message}</span></div>}

        {paymentResult && (
          <div className={`alert page-alert ${releasedByServer ? 'alert-success' : 'alert-info'}`} role="status">
            <strong>{paymentResult.sin_cobro ? 'Cuenta cerrada sin saldo pendiente' : releasedByServer ? 'Mesa liberada por el servidor' : 'Pago registrado'}</strong>
            {paymentResult.sin_cobro ? <span>No se registró un pago adicional.{releasedByServer ? ' La mesa quedó disponible.' : ''}</span>
              : <span>Pago {paymentResult.numero_comprobante || paymentResult.pago_id} por {formatMoney(paymentResult.monto_centavos)}.</span>}
            {paymentResult.tiempo && paymentResult.tiempo.diferencia_centavos !== 0 && (
              <span>Tiempo calculado: {formatMoney(paymentResult.tiempo.importe_calculado_centavos)}; tiempo cobrado: {formatMoney(paymentResult.tiempo.importe_cobrado_centavos)}.</span>
            )}
            {!releasedByServer && <span>La mesa continúa en estado {paymentResult.cuenta?.estado_mesa ?? 'informado por servidor'}.</span>}
          </div>
        )}

        {account && (
          <div className="workspace">
            <AccountView account={account} />
            {account.estado_sesion !== 'FINALIZADA' ? (
              <PaymentForm
                account={account}
                token={token}
                sessionId={activeSessionId}
                onPaid={handlePaid}
                onClosed={handlePaid}
                onAccountUpdated={setAccount}
                onConflict={() => loadAccount(null, activeSessionId)}
              />
            ) : <div className="card closed-card"><h2>Sesión finalizada</h2><p>El servidor no permite registrar más cobros en esta sesión.</p></div>}
          </div>
        )}
        </> : screen === 'mesas' ? <TablesPage token={token} onCharge={openSessionCharge} refreshKey={realtimeRevision.tables} /> : screen === 'caja' ? <CashPage token={token} /> : screen === 'catalogo' ? <CatalogPage token={token} role={auth.user.rol} /> : screen === 'historiales' ? <HistoryPage token={token} refreshKey={realtimeRevision.history} /> : screen === 'feed' ? <FeedPage token={token} role={auth.user.rol} refreshKey={realtimeRevision.feed} /> : screen === 'chat' ? <ChatModerationPage token={token} role={auth.user.rol} connected={socketStatus === 'connected'} refreshKey={realtimeRevision.chat} /> : screen === 'conectados' ? <ConnectedClientsPage token={token} connected={socketStatus === 'connected'} refreshKey={realtimeRevision.presence} /> : screen === 'personal' ? <StaffPage token={token} /> : <ConfigurationPage token={token} />}
      </main>
    </div>
  );
}

function playTimeAlertSound() {
  try {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (AudioContext) {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(880, context.currentTime);
      oscillator.frequency.setValueAtTime(660, context.currentTime + 0.22);
      gain.gain.setValueAtTime(0.12, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.48);
      oscillator.connect(gain); gain.connect(context.destination);
      oscillator.start(); oscillator.stop(context.currentTime + 0.5);
      oscillator.addEventListener('ended', () => { void context.close(); });
    }
    window.navigator.vibrate?.([300, 180, 300]);
  } catch { /* La alerta visual permanece si el navegador bloquea audio o vibración. */ }
}

function parseJwt(token) {
  try {
    const value = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
    return JSON.parse(atob(value.padEnd(Math.ceil(value.length / 4) * 4, '=')));
  }
  catch { return { exp: Math.floor(Date.now() / 1000) + 60 }; }
}
