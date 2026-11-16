import { useEffect, useState } from 'react';
import {
  ApiError, closeCashShift, getCurrentCashShift, openCashShift, registerCashMovement,
} from '../api.js';
import { formatMoney } from '../payment.js';

const toCents = (value) => Math.max(0, Math.round((Number.parseFloat(value) || 0) * 100));

function normalizeError(error) {
  return error instanceof ApiError ? error : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo conectar con el servidor.');
}

export default function CashPage({ token }) {
  const [shift, setShift] = useState(null);
  const [openingFund, setOpeningFund] = useState('0.00');
  const [movement, setMovement] = useState({ tipo: 'EGRESO', monto: '0.00', motivo: '' });
  const [closing, setClosing] = useState({ contado: '0.00', observacion: '' });
  const [lastClose, setLastClose] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');

  async function load() {
    if (!token) { setLoading(false); return; }
    setLoading(true); setError(null);
    try { setShift(await getCurrentCashShift(token)); }
    catch (requestError) { setError(normalizeError(requestError)); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  async function perform(action, success) {
    setError(null); setMessage('');
    try { const result = await action(); setMessage(success); return result; }
    catch (requestError) { setError(normalizeError(requestError)); return null; }
  }

  async function submitOpen(event) {
    event.preventDefault();
    const opened = await perform(() => openCashShift(token, toCents(openingFund)), 'Turno de caja abierto.');
    if (opened) { setShift(opened); setLastClose(null); }
  }

  async function submitMovement(event) {
    event.preventDefault();
    const saved = await perform(() => registerCashMovement(token, shift.id, {
      tipo: movement.tipo, monto_centavos: toCents(movement.monto), motivo: movement.motivo,
    }), 'Movimiento de caja registrado.');
    if (saved) {
      setMovement((current) => ({ ...current, monto: '0.00', motivo: '' }));
      await load();
    }
  }

  async function submitClose(event) {
    event.preventDefault();
    const closed = await perform(() => closeCashShift(token, shift.id, {
      efectivo_contado_centavos: toCents(closing.contado), observacion: closing.observacion || null,
    }), 'Turno cerrado; el arqueo quedó guardado.');
    if (closed) { setLastClose(closed); setShift(null); setClosing({ contado: '0.00', observacion: '' }); }
  }

  if (!token) return <div className="card empty-state"><h2>Caja</h2><p>Ingrese un token de personal para operar su turno.</p></div>;

  return (
    <div className="cash-page">
      {error && <div className="alert alert-error page-alert" role="alert"><strong>{error.status ? `Error ${error.status}` : 'Sin conexión'}</strong><span>{error.message}</span></div>}
      {message && <div className="alert alert-success page-alert" role="status">{message}</div>}
      {loading ? <div className="card empty-state">Consultando turno…</div> : !shift ? (
        <form className="card operation-panel cash-open" onSubmit={submitOpen}>
          <span className="eyebrow">Inicio obligatorio</span><h2>Abrir turno de caja</h2>
          <p>Todo cobro quedará vinculado al turno del usuario autenticado.</p>
          <label>Fondo inicial (opcional)<input aria-label="Fondo inicial" type="number" min="0" step="0.01" value={openingFund} onChange={(event) => setOpeningFund(event.target.value)} /></label>
          <button className="primary-button">Abrir turno</button>
        </form>
      ) : (
        <>
          <section className="card cash-summary">
            <div><span className="eyebrow">Turno abierto</span><h2>Control de efectivo</h2><small>ID {shift.id}</small></div>
            <div className="cash-total"><span>Efectivo esperado</span><strong>{formatMoney(shift.efectivo_esperado_actual_centavos)}</strong></div>
          </section>
          <div className="cash-grid">
            <form className="card operation-panel" onSubmit={submitMovement}>
              <h2>Egreso o retiro</h2>
              <label>Tipo<select value={movement.tipo} onChange={(event) => setMovement((current) => ({ ...current, tipo: event.target.value }))}><option value="EGRESO">Egreso</option><option value="RETIRO">Retiro</option></select></label>
              <label>Monto<input aria-label="Monto del movimiento" type="number" min="0.01" step="0.01" value={movement.monto} onChange={(event) => setMovement((current) => ({ ...current, monto: event.target.value }))} required /></label>
              <label>Motivo<textarea value={movement.motivo} onChange={(event) => setMovement((current) => ({ ...current, motivo: event.target.value }))} minLength="3" required /></label>
              <button className="secondary-button">Registrar movimiento</button>
            </form>
            <form className="card operation-panel" onSubmit={submitClose}>
              <h2>Cerrar y arquear</h2>
              <label>Efectivo contado<input aria-label="Efectivo contado" type="number" min="0" step="0.01" value={closing.contado} onChange={(event) => setClosing((current) => ({ ...current, contado: event.target.value }))} required /></label>
              <label>Observación<textarea value={closing.observacion} onChange={(event) => setClosing((current) => ({ ...current, observacion: event.target.value }))} /></label>
              <button className="primary-button">Cerrar turno</button>
            </form>
          </div>
          <section className="card operation-panel"><h2>Movimientos del turno</h2>{shift.movimientos.length ? <ul className="cash-movements">{shift.movimientos.map((item) => <li key={item.id}><span>{item.tipo} · {item.motivo}</span><strong>-{formatMoney(item.monto_centavos)}</strong></li>)}</ul> : <p>Sin egresos ni retiros.</p>}</section>
        </>
      )}
      {lastClose && <section className="card cash-summary"><div><span className="eyebrow">Último arqueo</span><h2>Turno cerrado</h2></div><div className="cash-total"><span>Diferencia</span><strong>{formatMoney(lastClose.diferencia_centavos)}</strong></div></section>}
    </div>
  );
}
