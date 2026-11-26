import { useEffect, useMemo, useState } from 'react';
import { adjustAccountTimeCharge, ApiError, submitTransfer } from '../api.js';
import { buildPayment, calculateSelectedAmount, formatMoney, newIdempotencyKey } from '../payment.js';

const emptyItems = {};

export default function PaymentForm({ account, token, sessionId, onPaid, onConflict, onAccountUpdated }) {
  const [mode, setMode] = useState('TOTAL');
  const [items, setItems] = useState(emptyItems);
  const [timeCents, setTimeCents] = useState(0);
  const [playerId, setPlayerId] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [receiptNumber, setReceiptNumber] = useState('');
  const [verified, setVerified] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(null);
  const [finalTotalValue, setFinalTotalValue] = useState('');
  const [timeAdjustmentReason, setTimeAdjustmentReason] = useState('');
  const [adjustingTime, setAdjustingTime] = useState(false);
  const [adjustmentError, setAdjustmentError] = useState(null);
  const [adjustmentMessage, setAdjustmentMessage] = useState('');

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
    setReceiptNumber('');
    setVerified(false);
    setError(null);
    setIdempotencyKey(null);
    setFinalTotalValue((account.saldo_centavos / 100).toFixed(2));
    setTimeAdjustmentReason('');
    setAdjustmentError(null);
  }, [account.sesion_id, account.version]);

  const currentTimeCharge = account.tiempo_cobrado_centavos
    ?? account.tiempo_saldo_centavos + account.tiempo_pagado_centavos;
  const calculatedTimeCharge = account.tiempo_calculado_centavos ?? currentTimeCharge;
  const pendingProducts = account.consumos.reduce((sum, item) => sum + item.saldo_centavos, 0);
  const calculatedPendingTotal = Math.max(0, calculatedTimeCharge - account.tiempo_pagado_centavos)
    + pendingProducts;
  const requestedPendingTotal = finalTotalValue.trim() === ''
    ? null : Math.round(Number(finalTotalValue) * 100);
  const requestedTimeCharge = requestedPendingTotal === null ? null
    : requestedPendingTotal - pendingProducts + account.tiempo_pagado_centavos;
  const validRequestedTotal = Number.isSafeInteger(requestedPendingTotal)
    && requestedPendingTotal >= pendingProducts && requestedPendingTotal <= 1000000000
    && Number.isSafeInteger(requestedTimeCharge) && requestedTimeCharge >= account.tiempo_pagado_centavos
    && requestedTimeCharge <= 1000000000;
  const adjustmentChanged = validRequestedTotal && requestedPendingTotal !== account.saldo_centavos;
  const adjustmentNeedsReason = validRequestedTotal && requestedTimeCharge !== calculatedTimeCharge;
  const hasPendingAdjustment = account.estado_sesion === 'POR_COBRAR'
    && (!validRequestedTotal || requestedPendingTotal !== account.saldo_centavos);

  const amount = useMemo(
    () => calculateSelectedAmount(account, mode, items, timeCents),
    [account, mode, items, timeCents],
  );
  const hasPartialSelection = timeCents > 0 || Object.values(items).some(Boolean);
  const canSubmit = Boolean(receipt && receiptNumber.trim().length >= 3 && verified
    && amount > 0 && (mode === 'TOTAL' || hasPartialSelection)
    && !submitting && !hasPendingAdjustment);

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
      const payment = buildPayment(account, mode, items, timeCents, playerId, receiptNumber);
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

  async function handleTimeAdjustment() {
    if (!adjustmentChanged || !validRequestedTotal || requestedTimeCharge === null
      || (adjustmentNeedsReason && timeAdjustmentReason.trim().length < 3)) return;
    setAdjustingTime(true);
    setAdjustmentError(null);
    setAdjustmentMessage('');
    try {
      const updated = await adjustAccountTimeCharge(token, sessionId, {
        version_cuenta: account.version,
        monto_tiempo_centavos: requestedTimeCharge,
        ...(adjustmentNeedsReason ? { motivo: timeAdjustmentReason.trim() } : {}),
      });
      setAdjustmentMessage(adjustmentNeedsReason
        ? 'Total final actualizado y auditado.' : 'Total restaurado al cálculo real de la cuenta.');
      onAccountUpdated?.(updated);
    } catch (requestError) {
      setAdjustmentError(requestError instanceof ApiError
        ? requestError : new ApiError(0, 'ERROR_INESPERADO', 'No se pudo ajustar el importe de tiempo.'));
    } finally {
      setAdjustingTime(false);
    }
  }

  return (
    <form className="card payment-card" onSubmit={handleSubmit} aria-labelledby="payment-title">
      <div className="section-heading">
        <div><span className="eyebrow">Transferencia bancaria</span><h2 id="payment-title">Registrar cobro</h2></div>
      </div>

      {account.estado_sesion === 'POR_COBRAR' && (
        <section className="time-adjustment" aria-labelledby="time-adjustment-title">
          <div>
            <h3 id="time-adjustment-title">Valor total a cobrar</h3>
            <small>Total real: {formatMoney(calculatedPendingTotal)} entre tiempo y consumos pendientes. El reloj y sus segundos no se modificarán.</small>
          </div>
          <div className="field-row">
            <label htmlFor="final-total">Total final</label>
            <input id="final-total" type="number" inputMode="decimal" min={pendingProducts / 100} max="10000000" step="0.01"
              value={finalTotalValue} onChange={(event) => {
                setFinalTotalValue(event.target.value); setAdjustmentError(null); setAdjustmentMessage('');
              }} />
            <span>Real: {formatMoney(calculatedPendingTotal)}</span>
          </div>
          {requestedPendingTotal !== null && requestedPendingTotal < pendingProducts
            && <small className="adjustment-validation">El total no puede ser menor que los consumos pendientes ({formatMoney(pendingProducts)}).</small>}
          {validRequestedTotal && <div className="adjustment-breakdown">
            <span>Tiempo incluido: <strong>{formatMoney(requestedPendingTotal - pendingProducts)}</strong></span>
            <span>Consumos incluidos: <strong>{formatMoney(pendingProducts)}</strong></span>
          </div>}
          {adjustmentNeedsReason && (
            <label className="field" htmlFor="time-adjustment-reason">
              Motivo obligatorio
              <textarea id="time-adjustment-reason" minLength="3" maxLength="500"
                value={timeAdjustmentReason} onChange={(event) => setTimeAdjustmentReason(event.target.value)} />
            </label>
          )}
          <button className="secondary-button" type="button" onClick={handleTimeAdjustment}
            disabled={!adjustmentChanged || !validRequestedTotal
              || (adjustmentNeedsReason && timeAdjustmentReason.trim().length < 3) || adjustingTime}>
            {adjustingTime ? 'Guardando ajuste…' : 'Guardar total a cobrar'}
          </button>
          {hasPendingAdjustment && <small className="pending-adjustment">Guarde este total antes de registrar el cobro.</small>}
          {adjustmentMessage && <div className="alert alert-success" role="status">{adjustmentMessage}</div>}
          {adjustmentError && <div className="alert alert-error" role="alert">{adjustmentError.message}</div>}
        </section>
      )}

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
          {(account.jugadores ?? []).map((player) => <option key={player.id} value={player.id}>{player.alias}</option>)}
        </select>
      </label>

      <label className="field" htmlFor="receipt-number">
        Número de comprobante de la transferencia
        <input id="receipt-number" type="text" minLength="3" maxLength="80"
          autoComplete="off" placeholder="Ej. 1234567890" value={receiptNumber}
          onChange={(event) => changed(() => setReceiptNumber(event.target.value.toUpperCase()))} required />
        <small className="optional">Debe coincidir con el número visible en la banca y no puede reutilizarse.</small>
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
