import { useEffect, useRef, useState } from 'react';
import { ApiError, apiConfig, getAccount } from './api.js';
import { formatMoney } from './payment.js';
import AccountView from './components/AccountView.jsx';
import PaymentForm from './components/PaymentForm.jsx';

const TOKEN_KEY = 'app-billars-pos-token';

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '');
  const [sessionInput, setSessionInput] = useState('');
  const [activeSessionId, setActiveSessionId] = useState('');
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [paymentResult, setPaymentResult] = useState(null);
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

  const releasedByServer = paymentResult?.cuenta?.estado_mesa === 'DISPONIBLE'
    && paymentResult?.cuenta?.estado_sesion === 'FINALIZADA';

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#main" aria-label="App Billars, ir al contenido">
          <img className="brand-logo" src="/logo.png" alt="" />
          <span><strong>App Billars</strong><small>POS · Cobros</small></span>
        </a>
        <span className="api-indicator">API: {apiConfig.baseUrl || 'proxy local'}</span>
      </header>

      <main id="main">
        <section className="hero">
          <span className="eyebrow">Caja segura</span>
          <h1>Cobro y validación de transferencias</h1>
          <p>Revise la cuenta, confirme la transferencia en la banca y adjunte el comprobante.</p>
        </section>

        <form className="session-loader card" onSubmit={loadAccount}>
          <label htmlFor="token">Token de acceso</label>
          <div className="loader-grid">
            <input id="token" type="password" autoComplete="off" placeholder="JWT del cajero" value={token} onChange={(event) => setToken(event.target.value)} required />
            <input aria-label="ID de sesión" type="text" autoComplete="off" placeholder="UUID de la sesión" value={sessionInput} onChange={(event) => setSessionInput(event.target.value)} required />
            <button className="secondary-button" type="submit" disabled={loading || !token.trim() || !sessionInput.trim()}>{loading ? 'Cargando…' : 'Cargar cuenta'}</button>
          </div>
          <small>El token se conserva solo durante esta pestaña.</small>
        </form>

        {error && <div className="alert alert-error page-alert" role="alert"><strong>{error.status ? `Error ${error.status}` : 'Sin conexión'}</strong><span>{error.message}</span></div>}

        {paymentResult && (
          <div className={`alert page-alert ${releasedByServer ? 'alert-success' : 'alert-info'}`} role="status">
            <strong>{releasedByServer ? 'Mesa liberada por el servidor' : 'Pago registrado'}</strong>
            <span>Pago {paymentResult.pago_id} por {formatMoney(paymentResult.monto_centavos)}.</span>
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
                onConflict={() => loadAccount(null, activeSessionId)}
              />
            ) : <div className="card closed-card"><h2>Sesión finalizada</h2><p>El servidor no permite registrar más cobros en esta sesión.</p></div>}
          </div>
        )}
      </main>
    </div>
  );
}
