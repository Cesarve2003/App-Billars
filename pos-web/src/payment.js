export const formatMoney = (cents) => new Intl.NumberFormat('es-EC', {
  style: 'currency',
  currency: 'USD',
}).format((Number(cents) || 0) / 100);

export function formatDuration(totalSeconds) {
  const seconds = Math.max(0, Number.parseInt(totalSeconds, 10) || 0);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map((value) => String(value).padStart(2, '0')).join(':');
}

export function timeCost(seconds, hourlyRateCents) {
  return Math.floor((seconds * hourlyRateCents + 1800) / 3600);
}

export function calculateSelectedAmount(account, mode, selectedItems, selectedTimeCents) {
  if (mode === 'TOTAL') return account.saldo_centavos;
  const productsAmount = account.consumos.reduce((total, consumption) => (
    total + (selectedItems[consumption.id] ?? 0) * consumption.precio_unitario_centavos
  ), 0);
  return selectedTimeCents + productsAmount;
}

export function buildPayment(account, mode, selectedItems, selectedTimeCents, playerId, receiptNumber) {
  const payment = {
    modo: mode,
    numero_comprobante: receiptNumber.trim().toUpperCase(),
    version_cuenta: account.version,
    monto_esperado_centavos: calculateSelectedAmount(account, mode, selectedItems, selectedTimeCents),
    verificado_visualmente: true,
    monto_tiempo_centavos: mode === 'PARCIAL' ? selectedTimeCents : 0,
    items: mode === 'PARCIAL'
      ? account.consumos.flatMap((consumption) => {
        const quantity = selectedItems[consumption.id] ?? 0;
        return quantity ? [{ consumo_id: consumption.id, cantidad: quantity }] : [];
      })
      : [],
  };
  if (playerId) payment.jugador_id = playerId;
  return payment;
}

export function newIdempotencyKey() {
  return crypto.randomUUID();
}
