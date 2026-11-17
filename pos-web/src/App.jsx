import { useEffect, useRef, useState } from 'react';
import { ApiError, apiConfig, getAccount } from './api.js';
import { formatMoney } from './payment.js';
import AccountView from './components/AccountView.jsx';
import PaymentForm from './components/PaymentForm.jsx';
import ConfigurationPage from './components/ConfigurationPage.jsx';
import CatalogPage from './components/CatalogPage.jsx';
import TablesPage from './components/TablesPage.jsx';
import CashPage from './components/CashPage.jsx';
import HistoryPage from './components/HistoryPage.jsx';

const TOKEN_KEY = 'app-billars-pos-token';

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '');
  const [sessionInput, setSessionInput] = useState('');
  const [activeSessionId, setActiveSessionId] = useState('');
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [paymentResult, setPaymentResult] = useState(null);
  const [screen, setScreen] = useState('mesas');
  const abortRef = useRef(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function loadAccount(event, forcedId) {
    event?.preventDefault();
    const sessionId = (forcedId ?? sessionInput).trim();
    if (!sessionId || !token.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    sessionStorage.setItem(TOKEN_KEY, token.trim());
    setLoading(true);
    setError(null);
    setPaymentResult(null);
    try {
      const loaded = await getAccount(sessionId, token.trim(), controller.signal);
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

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#main" aria-label="App Billars, ir al contenido">
          <img className="brand-logo" src="/logo.png" alt="" />
          <span><strong>App Billars</strong><small>POS · Cobros</small></span>
        </a>
        <nav className="topnav" aria-label="Módulos principales">
          <button className={screen === 'mesas' ? 'active' : ''} type="button" onClick={() => setScreen('mesas')}>Mesas</button>
          <button className={screen === 'cobros' ? 'active' : ''} type="button" onClick={() => setScreen('cobros')}>Cobros</button>
          <button className={screen === 'caja' ? 'active' : ''} type="button" onClick={() => setScreen('caja')}>Caja</button>
          <button className={screen === 'catalogo' ? 'active' : ''} type="button" onClick={() => setScreen('catalogo')}>Catálogo</button>
          <button className={screen === 'historiales' ? 'active' : ''} type="button" onClick={() => setScreen('historiales')}>Historiales</button>
          <button className={screen === 'configuracion' ? 'active' : ''} type="button" onClick={() => setScreen('configuracion')}>Configuración</button>
        </nav>
        <span className="api-indicator">API: {apiConfig.baseUrl || 'proxy local'}</span>
      </header>

      <main id="main">
        <section className="hero">
          <span className="eyebrow">{screen === 'cobros' ? 'Cobro seguro' : screen === 'caja' ? 'Turno y arqueo' : screen === 'catalogo' ? 'Stock y Kardex' : screen === 'historiales' ? 'Trazabilidad completa' : screen === 'mesas' ? 'Operación en vivo' : 'Control del establecimiento'}</span>
          <h1>{screen === 'cobros' ? 'Cobro y validación de transferencias' : screen === 'caja' ? 'Caja del personal' : screen === 'catalogo' ? 'Catálogo e inventario' : screen === 'historiales' ? 'Historiales del establecimiento' : screen === 'mesas' ? 'Mesas y cronómetros' : 'Configuración administrativa'}</h1>
          <p>{screen === 'cobros' ? 'Revise la cuenta y seleccione los conceptos del cobro.' : screen === 'caja' ? 'Abra su turno antes de cobrar y registre retiros, egresos y arqueo.' : screen === 'catalogo' ? 'Configure productos, proveedores, precios y existencias del local.' : screen === 'historiales' ? 'Consulte sesiones, cobros, comandas, inventario, caja y acciones del personal.' : screen === 'mesas' ? 'Controle sesiones libres o programadas, jugadores, pausas y extensiones.' : 'Administre los datos, la tarifa vigente y las mesas sin editar código.'}</p>
        </section>

        <section className="access-bar card">
          <label htmlFor="token">Token de acceso</label>
          <input id="token" type="password" autoComplete="off" placeholder="JWT del personal" value={token} onChange={(event) => setToken(event.target.value)} required />
          <button className="secondary-button" type="button" onClick={() => sessionStorage.setItem(TOKEN_KEY, token.trim())} disabled={!token.trim()}>Usar sesión</button>
          <small>Acceso temporal de desarrollo; será reemplazado por el inicio de sesión.</small>
        </section>

        {screen === 'cobros' ? <>
        <form className="session-loader card" onSubmit={loadAccount}>
          <div className="loader-grid">
            <input aria-label="ID de sesión" type="text" autoComplete="off" placeholder="UUID de la sesión" value={sessionInput} onChange={(event) => setSessionInput(event.target.value)} required />
            <button className="secondary-button" type="submit" disabled={loading || !token.trim() || !sessionInput.trim()}>{loading ? 'Cargando…' : 'Cargar cuenta'}</button>
          </div>
        </form>

        {error && <div className="alert alert-error page-alert" role="alert"><strong>{error.status ? `Error ${error.status}` : 'Sin conexión'}</strong><span>{error.message}</span></div>}

        {paymentResult && (
          <div className={`alert page-alert ${releasedByServer ? 'alert-success' : 'alert-info'}`} role="status">
            <strong>{releasedByServer ? 'Mesa liberada por el servidor' : 'Pago registrado'}</strong>
            <span>Pago {paymentResult.numero_comprobante || paymentResult.pago_id} por {formatMoney(paymentResult.monto_centavos)}.</span>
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
                token={token.trim()}
                sessionId={activeSessionId}
                onPaid={handlePaid}
                onAccountUpdated={setAccount}
                onConflict={() => loadAccount(null, activeSessionId)}
              />
            ) : <div className="card closed-card"><h2>Sesión finalizada</h2><p>El servidor no permite registrar más cobros en esta sesión.</p></div>}
          </div>
        )}
        </> : screen === 'mesas' ? <TablesPage token={token.trim()} onCharge={openSessionCharge} /> : screen === 'caja' ? <CashPage token={token.trim()} /> : screen === 'catalogo' ? <CatalogPage token={token.trim()} /> : screen === 'historiales' ? <HistoryPage token={token.trim()} /> : <ConfigurationPage token={token.trim()} />}
      </main>
    </div>
  );
}
