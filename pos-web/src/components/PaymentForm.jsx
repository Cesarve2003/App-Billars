import { useEffect, useMemo, useState } from 'react';
import { adjustAccountTimeCharge, ApiError, closeAccountWithoutBalance, submitPayment } from '../api.js';
import {
  buildCheckoutPayment, centsFromInput, formatMoney, newIdempotencyKey, splitEqually,
} from '../payment.js';
import NumericInput from './NumericInput.jsx';
import { numericInputError } from '../input-validation.js';

const generalPlayer = { id: '', alias: 'Cuenta general de la mesa' };

function emptyAllocation(player) {
  return {
    jugador_id: player.id, jugador: player.alias, efectivo: '', transferencia: '',
    numero_comprobante: '', comprobante: null, verificado: false,
  };
}

export default function PaymentForm({ account, token, sessionId, onPaid, onClosed, onConflict, onAccountUpdated }) {
  const [mode, setMode] = useState('TOTAL');
  const [allocations, setAllocations] = useState([emptyAllocation(generalPlayer)]);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(null);
  const [finalTotalValue, setFinalTotalValue] = useState('');
  const [timeAdjustmentReason, setTimeAdjustmentReason] = useState('');
  const [adjustingTime, setAdjustingTime] = useState(false);
  const [adjustmentError, setAdjustmentError] = useState(null);
  const [adjustmentMessage, setAdjustmentMessage] = useState('');
  const [confirmZeroClose, setConfirmZeroClose] = useState(false);
  const [closeReason, setCloseReason] = useState('');
  const zeroBalance = account.saldo_centavos === 0;

  useEffect(() => {
    setMode('TOTAL');
    setAllocations([emptyAllocation(generalPlayer)]);
    setError(null);
    setIdempotencyKey(null);
    setFinalTotalValue((account.saldo_centavos / 100).toFixed(2));
    setTimeAdjustmentReason('');
    setAdjustmentError(null);
    setConfirmZeroClose(false);
    setCloseReason('');
  }, [account.sesion_id, account.version]);

  const currentTimeCharge = account.tiempo_cobrado_centavos
    ?? account.tiempo_saldo_centavos + account.tiempo_pagado_centavos;
  const calculatedTimeCharge = account.tiempo_calculado_centavos ?? currentTimeCharge;
  const pendingProducts = account.consumos.reduce((sum, item) => sum + item.saldo_centavos, 0);
  const calculatedPendingTotal = Math.max(0, calculatedTimeCharge - account.tiempo_pagado_centavos)
    + pendingProducts;
  const requestedPendingTotal = finalTotalValue.trim() === '' ? null : Math.round(Number(finalTotalValue) * 100);
  const requestedTimeCharge = requestedPendingTotal === null ? null
    : requestedPendingTotal - pendingProducts + account.tiempo_pagado_centavos;
  const validRequestedTotal = finalTotalValue !== '' && !numericInputError(finalTotalValue, {
    decimal: true, min: pendingProducts / 100, max: 10000000,
  }) && Number.isSafeInteger(requestedPendingTotal)
    && requestedPendingTotal >= pendingProducts && requestedPendingTotal <= 1000000000
    && Number.isSafeInteger(requestedTimeCharge) && requestedTimeCharge >= account.tiempo_pagado_centavos
    && requestedTimeCharge <= 1000000000;
  const adjustmentChanged = validRequestedTotal && requestedPendingTotal !== account.saldo_centavos;
  const adjustmentNeedsReason = validRequestedTotal && requestedTimeCharge !== calculatedTimeCharge;
  const hasPendingAdjustment = account.estado_sesion === 'POR_COBRAR'
    && (!validRequestedTotal || requestedPendingTotal !== account.saldo_centavos);

  const amount = useMemo(() => allocations.reduce((total, allocation) => total
    + centsFromInput(allocation.efectivo) + centsFromInput(allocation.transferencia), 0), [allocations]);
  const remaining = account.saldo_centavos - amount;
  const transfersValid = allocations.every((allocation) => !centsFromInput(allocation.transferencia)
    || (allocation.numero_comprobante.trim().length >= 3 && allocation.comprobante && allocation.verificado));
  const canSubmit = amount > 0 && amount <= account.saldo_centavos
    && (mode === 'PARCIAL' || amount === account.saldo_centavos)
    && transfersValid && !submitting && !hasPendingAdjustment;

  function changed(action) {
    setIdempotencyKey(null);
    setError(null);
    action();
  }

  function changeMode(nextMode) {
    changed(() => {
      setMode(nextMode);
      const players = nextMode === 'PARCIAL' && account.jugadores?.length ? account.jugadores : [generalPlayer];
      setAllocations(players.map(emptyAllocation));
    });
  }

  function updateAllocation(index, field, value) {
    changed(() => setAllocations((current) => current.map((allocation, position) => (
      position === index ? { ...allocation, [field]: value } : allocation
    ))));
  }

  function divideEqually() {
    const shares = splitEqually(account.saldo_centavos, allocations.map((allocation) => ({ id: allocation.jugador_id || 'general' })));
    changed(() => setAllocations((current) => current.map((allocation) => ({
      ...allocation,
      efectivo: ((shares[allocation.jugador_id || 'general'] ?? 0) / 100).toFixed(2),
      transferencia: '', numero_comprobante: '', comprobante: null, verificado: false,
    }))));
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
      const { payment, receipts } = buildCheckoutPayment(account, mode, allocations);
      const result = await submitPayment({
        sessionId, token, idempotencyKey: key, payment, receipts, onProgress: setProgress,
      });
      setProgress(100);
      onPaid(result);
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError
        : new ApiError(0, 'ERROR_INESPERADO', 'Ocurrió un error inesperado al registrar el pago.'));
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
        version_cuenta: account.version, monto_tiempo_centavos: requestedTimeCharge,
        ...(adjustmentNeedsReason ? { motivo: timeAdjustmentReason.trim() } : {}),
      });
      setAdjustmentMessage(adjustmentNeedsReason
        ? 'Total final actualizado y auditado.' : 'Total restaurado al cálculo real de la cuenta.');
      onAccountUpdated?.(updated);
    } catch (requestError) {
      setAdjustmentError(requestError instanceof ApiError ? requestError
        : new ApiError(0, 'ERROR_INESPERADO', 'No se pudo ajustar el importe de tiempo.'));
    } finally { setAdjustingTime(false); }
  }

  async function handleZeroBalanceClose() {
    if (!zeroBalance || account.estado_sesion !== 'POR_COBRAR' || hasPendingAdjustment
      || submitting || adjustingTime || closeReason.trim().length < 3) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await closeAccountWithoutBalance(token, sessionId, {
        version_cuenta: account.version, motivo: closeReason.trim(),
      });
      if (onClosed) onClosed(result);
      else onAccountUpdated?.(result.cuenta);
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError
        : new ApiError(0, 'ERROR_INESPERADO', 'No se pudo cerrar la cuenta sin saldo.'));
    } finally { setSubmitting(false); }
  }

  return <form className="card payment-card" onSubmit={handleSubmit} aria-labelledby="payment-title">
    <div className="section-heading"><div><span className="eyebrow">Efectivo o transferencia</span>
      <h2 id="payment-title">{zeroBalance ? 'Cuenta sin saldo pendiente' : 'Registrar cobro'}</h2></div></div>

    {account.estado_sesion === 'POR_COBRAR' && <section className="time-adjustment" aria-labelledby="time-adjustment-title">
      <div><h3 id="time-adjustment-title">Valor total a cobrar</h3>
        <small>Total real: {formatMoney(calculatedPendingTotal)} entre tiempo y consumos pendientes.</small></div>
      <div className="field-row"><label htmlFor="final-total">Total final</label>
        <NumericInput id="final-total" min={pendingProducts / 100} max="10000000" step="0.01" required
          value={finalTotalValue} onChange={(event) => { setFinalTotalValue(event.target.value); setAdjustmentError(null); setAdjustmentMessage(''); }} />
        <span>Real: {formatMoney(calculatedPendingTotal)}</span></div>
      {requestedPendingTotal !== null && requestedPendingTotal < pendingProducts
        && <small className="adjustment-validation">El total no puede ser menor que los consumos pendientes ({formatMoney(pendingProducts)}).</small>}
      {validRequestedTotal && <div className="adjustment-breakdown"><span>Tiempo incluido: <strong>{formatMoney(requestedPendingTotal - pendingProducts)}</strong></span>
        <span>Consumos incluidos: <strong>{formatMoney(pendingProducts)}</strong></span></div>}
      {adjustmentNeedsReason && <label className="field" htmlFor="time-adjustment-reason">Motivo obligatorio
        <textarea id="time-adjustment-reason" minLength="3" maxLength="500" value={timeAdjustmentReason}
          onChange={(event) => setTimeAdjustmentReason(event.target.value)} /></label>}
      <button className="secondary-button" type="button" onClick={handleTimeAdjustment}
        disabled={!adjustmentChanged || !validRequestedTotal || (adjustmentNeedsReason && timeAdjustmentReason.trim().length < 3) || adjustingTime}>
        {adjustingTime ? 'Guardando ajuste…' : 'Guardar total a cobrar'}</button>
      {hasPendingAdjustment && <small className="pending-adjustment">Guarde este total antes de registrar el cobro.</small>}
      {adjustmentMessage && <div className="alert alert-success" role="status">{adjustmentMessage}</div>}
      {adjustmentError && <div className="alert alert-error" role="alert">{adjustmentError.message}</div>}
    </section>}

    {zeroBalance && <section className="zero-balance-panel" aria-label="Cierre sin saldo">
      <p>El saldo pendiente es {formatMoney(0)}. No es necesario registrar un pago de cero.</p>
      {account.estado_sesion === 'POR_COBRAR' ? <>
        <p>Puede cerrar la cuenta y liberar la mesa. Si corresponde cobrar un importe, ajuste primero el total con su motivo.</p>
        {!confirmZeroClose ? <button type="button" className="primary-button"
          disabled={hasPendingAdjustment || adjustingTime || submitting} onClick={() => setConfirmZeroClose(true)}>
          Cerrar cuenta sin saldo</button> : <>
          <h3>Confirmar cierre sin cobro adicional</h3>
          <label className="field">Motivo del cierre<textarea aria-label="Motivo del cierre sin saldo" minLength={3} maxLength={500}
            value={closeReason} onChange={(event) => setCloseReason(event.target.value)}
            placeholder="Ej. Sesión breve con importe redondeado a cero" required /></label>
          <small>La operación quedará auditada. No se crearán pagos ni se modificarán el inventario o los cobros anteriores.</small>
          <div className="zero-balance-actions"><button type="button" className="secondary-button" disabled={submitting}
            onClick={() => { setConfirmZeroClose(false); setCloseReason(''); }}>Volver</button>
            <button type="button" className="primary-button" onClick={handleZeroBalanceClose}
              disabled={submitting || adjustingTime || hasPendingAdjustment || closeReason.trim().length < 3}>
              {submitting ? 'Cerrando cuenta…' : 'Confirmar cierre y liberar mesa'}</button></div>
        </>}
      </> : <p>Detenga el tiempo desde Mesas antes de cerrar esta cuenta.</p>}
    </section>}

    {!zeroBalance && <><fieldset className="mode-switch"><legend>Tipo de cobro</legend>
      <label className={mode === 'TOTAL' ? 'selected' : ''}><input type="radio" name="mode" value="TOTAL"
        checked={mode === 'TOTAL'} onChange={() => changeMode('TOTAL')} />Total
        <small>Debe cubrir todo el saldo pendiente</small></label>
      <label className={mode === 'PARCIAL' ? 'selected' : ''}><input type="radio" name="mode" value="PARCIAL"
        checked={mode === 'PARCIAL'} onChange={() => changeMode('PARCIAL')} />Por integrantes
        <small>Registre lo que cancela cada jugador</small></label>
    </fieldset>

    {mode === 'PARCIAL' && allocations.length > 1 && <button className="secondary-button equal-split-button" type="button" onClick={divideEqually}>
      Dividir saldo por igual</button>}
    <div className="player-payments">{allocations.map((allocation, index) => {
      const transferAmount = centsFromInput(allocation.transferencia);
      return <section className="player-payment" key={allocation.jugador_id || 'general'}>
        <div className="player-payment-heading"><div><span className="eyebrow">Integrante</span><h3>{allocation.jugador}</h3></div>
          <strong>{formatMoney(centsFromInput(allocation.efectivo) + transferAmount)}</strong></div>
        <div className="payment-method-grid">
          <label htmlFor={`cash-${index}`}>Efectivo
            <NumericInput id={`cash-${index}`} aria-label={`Efectivo de ${allocation.jugador}`} min="0" max="10000000" step="0.01"
              value={allocation.efectivo} onChange={(event) => updateAllocation(index, 'efectivo', event.target.value)} placeholder="0.00" /></label>
          <label htmlFor={`transfer-${index}`}>Transferencia
            <NumericInput id={`transfer-${index}`} aria-label={`Transferencia de ${allocation.jugador}`} min="0" max="10000000" step="0.01"
              value={allocation.transferencia} onChange={(event) => updateAllocation(index, 'transferencia', event.target.value)} placeholder="0.00" /></label>
        </div>
        {transferAmount > 0 && <div className="transfer-evidence">
          <label className="field" htmlFor={`receipt-number-${index}`}>Número de comprobante
            <input id={`receipt-number-${index}`} aria-label={`Número de comprobante de ${allocation.jugador}`} minLength="3" maxLength="80" autoCapitalize="characters" spellCheck={false} required
              value={allocation.numero_comprobante} onChange={(event) => updateAllocation(index, 'numero_comprobante', event.target.value.toUpperCase())} /></label>
          <label className="file-picker" htmlFor={`receipt-${index}`}><span>{allocation.comprobante ? 'Cambiar comprobante' : 'Capturar o subir comprobante'}</span>
            <small>{allocation.comprobante?.name ?? 'Use una imagen legible.'}</small></label>
          <input id={`receipt-${index}`} aria-label={`Comprobante de ${allocation.jugador}`} className="visually-hidden" type="file" accept="image/*" capture="environment"
            onChange={(event) => updateAllocation(index, 'comprobante', event.target.files?.[0] ?? null)} />
          <ReceiptPreview file={allocation.comprobante} player={allocation.jugador} />
          <label className="verification"><input type="checkbox" aria-label={`Verificar transferencia de ${allocation.jugador}`}
            checked={allocation.verificado} onChange={(event) => updateAllocation(index, 'verificado', event.target.checked)} />
            <span>Verifiqué visualmente esta transferencia en la banca.</span></label>
        </div>}
      </section>;
    })}</div>

    <div className="amount-box"><span>Asignado según snapshot v{account.version}</span><strong>{formatMoney(amount)}</strong>
      <small className={remaining < 0 ? 'adjustment-validation' : ''}>{remaining >= 0 ? `Saldo sin asignar: ${formatMoney(remaining)}` : `Excede el saldo por ${formatMoney(-remaining)}`}</small></div></>}
    {error && <div className="alert alert-error" role="alert"><strong>{error.status ? `Error ${error.status}` : 'Error de conexión'}</strong>
      <span>{error.message}</span>{error.status === 409 && <button type="button" className="link-button" onClick={onConflict}>Actualizar cuenta</button>}</div>}
    {submitting && !zeroBalance && <div className="upload-status" role="status"><span>Registrando cobro… {progress}%</span>
      <progress max="100" value={progress}>{progress}%</progress></div>}
    {!zeroBalance && <button className="primary-button" type="submit" disabled={!canSubmit}>
      {submitting ? 'Registrando pago…' : `Registrar cobro ${formatMoney(amount)}`}</button>}
  </form>;
}

function ReceiptPreview({ file, player }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) {
      setUrl('');
      return undefined;
    }
    const nextUrl = URL.createObjectURL(file);
    setUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [file]);
  return url ? <img className="receipt-preview" src={url}
    alt={`Vista previa del comprobante de ${player}`} /> : null;
}
