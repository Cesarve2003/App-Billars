import { useEffect, useMemo, useState } from 'react';
import { ApiError, submitTransfer } from '../api.js';
import { buildPayment, calculateSelectedAmount, formatMoney, newIdempotencyKey } from '../payment.js';

const emptyItems = {};

export default function PaymentForm({ account, token, sessionId, onPaid, onConflict }) {
  const [mode, setMode] = useState('TOTAL');
  const [items, setItems] = useState(emptyItems);
  const [timeCents, setTimeCents] = useState(0);
  const [playerId, setPlayerId] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [verified, setVerified] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(null);

  useEffect(() => {
    if (!receipt) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(receipt);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [receipt]);

  useEffect(() => {
    setMode('TOTAL');
    setItems(emptyItems);
    setTimeCents(0);
    setPlayerId('');
    setReceipt(null);
    setVerified(false);
    setError(null);
    setIdempotencyKey(null);
  }, [account.sesion_id, account.version]);

  const amount = useMemo(
    () => calculateSelectedAmount(account, mode, items, timeCents),
    [account, mode, items, timeCents],
  );
  const hasPartialSelection = timeCents > 0 || Object.values(items).some(Boolean);
  const canSubmit = Boolean(receipt && verified && amount > 0 && (mode === 'TOTAL' || hasPartialSelection) && !submitting);

  function changed(action) {
    setIdempotencyKey(null);
    setError(null);
    action();
  }

  function selectQuantity(consumption, value) {
    const quantity = Math.max(0, Math.min(consumption.pendiente, Number.parseInt(value, 10) || 0));
    changed(() => setItems((current) => ({ ...current, [consumption.id]: quantity })));
  }

  function selectTimeAmount(value) {
    const selected = Math.max(0, Math.min(account.tiempo_saldo_centavos,
      Math.round((Number.parseFloat(value) || 0) * 100)));
    changed(() => setTimeCents(selected));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    const key = idempotencyKey ?? newIdempotencyKey();
    setIdempotencyKey(key);
    setSubmitting(true);
    setProgress(0);
    setError(null);
    try {
      const payment = buildPayment(account, mode, items, timeCents, playerId);
      const result = await submitTransfer({
        sessionId,
        token,
        idempotencyKey: key,
        payment,
        receipt,
        onProgress: setProgress,
      });
      setProgress(100);
      onPaid(result);
    } catch (requestError) {
      const normalized = requestError instanceof ApiError
        ? requestError
        : new ApiError(0, 'ERROR_INESPERADO', 'Ocurrió un error inesperado al registrar el pago.');
      setError(normalized);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="card payment-card" onSubmit={handleSubmit} aria-labelledby="payment-title">
      <div className="section-heading">
        <div><span className="eyebrow">Transferencia bancaria</span><h2 id="payment-title">Registrar cobro</h2></div>
      </div>

      <fieldset className="mode-switch">
        <legend>Tipo de cobro</legend>
        <label className={mode === 'TOTAL' ? 'selected' : ''}>
          <input type="radio" name="mode" value="TOTAL" checked={mode === 'TOTAL'} onChange={() => changed(() => setMode('TOTAL'))} />
          Total <small>libera la mesa si el servidor lo confirma</small>
        </label>
        <label className={mode === 'PARCIAL' ? 'selected' : ''}>
          <input type="radio" name="mode" value="PARCIAL" checked={mode === 'PARCIAL'} onChange={() => changed(() => setMode('PARCIAL'))} />
          Parcial <small>asigne un monto de tiempo o seleccione unidades</small>
        </label>
      </fieldset>

      {mode === 'PARCIAL' && (
        <div className="partial-panel">
          <div className="field-row">
            <label htmlFor="time-amount">Monto de tiempo</label>
            <input id="time-amount" type="number" inputMode="decimal" min="0" step="0.01" max={account.tiempo_saldo_centavos / 100} value={(timeCents / 100).toFixed(2)} onChange={(event) => selectTimeAmount(event.target.value)} />
            <span>de {formatMoney(account.tiempo_saldo_centavos)} pendientes</span>
          </div>
          <h3>Unidades de consumos</h3>
          <div className="quantity-list">
            {account.consumos.filter((item) => item.pendiente > 0).map((item) => (
              <div className="quantity-item" key={item.id}>
                <label htmlFor={`item-${item.id}`}>{item.nombre}<small>{formatMoney(item.precio_unitario_centavos)} c/u</small></label>
                <input id={`item-${item.id}`} aria-label={`Cantidad de ${item.nombre}`} type="number" inputMode="numeric" min="0" max={item.pendiente} value={items[item.id] ?? 0} onChange={(event) => selectQuantity(item, event.target.value)} />
                <span>/ {item.pendiente}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <label className="field" htmlFor="player">
        Jugador asociado <span className="optional">opcional</span>
        <select id="player" value={playerId} onChange={(event) => changed(() => setPlayerId(event.target.value))}>
          <option value="">Cuenta general de la mesa</option>
          {account.jugadores.map((player) => <option key={player.id} value={player.id}>{player.alias}</option>)}
        </select>
      </label>

      <div className="receipt-block">
        <label className="file-picker" htmlFor="receipt">
          <span>{receipt ? 'Cambiar comprobante' : 'Capturar o subir comprobante'}</span>
          <small>Use una imagen legible de la transferencia.</small>
        </label>
        <input id="receipt" className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={(event) => changed(() => setReceipt(event.target.files?.[0] ?? null))} />
        {previewUrl && <img className="receipt-preview" src={previewUrl} alt="Vista previa del comprobante" />}
      </div>

      <label className="verification">
        <input type="checkbox" checked={verified} onChange={(event) => changed(() => setVerified(event.target.checked))} />
        <span>Verifiqué visualmente en la banca que el monto, destinatario y estado de la transferencia son correctos.</span>
      </label>

      <div className="amount-box">
        <span>Monto esperado según snapshot v{account.version}</span>
        <strong>{formatMoney(amount)}</strong>
        <small>Estimación local; el servidor volverá a validar el importe y la cuenta.</small>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <strong>{error.status ? `Error ${error.status}` : 'Error de conexión'}</strong>
          <span>{error.message}</span>
          {error.status === 409 && <button type="button" className="link-button" onClick={onConflict}>Actualizar cuenta</button>}
        </div>
      )}

      {submitting && (
        <div className="upload-status" role="status">
          <span>Enviando comprobante… {progress}%</span>
          <progress max="100" value={progress}>{progress}%</progress>
        </div>
      )}

      <button className="primary-button" type="submit" disabled={!canSubmit}>
        {submitting ? 'Registrando pago…' : `Validar y cobrar ${formatMoney(amount)}`}
      </button>
    </form>
  );
}
