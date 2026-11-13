export const formatMoney = (cents) => new Intl.NumberFormat('es-EC', {
  style: 'currency',
  currency: 'USD',
}).format((Number(cents) || 0) / 100);

export function timeCost(minutes, hourlyRateCents) {
  return Math.floor((minutes * hourlyRateCents + 30) / 60);
}

export function calculateSelectedAmount(account, mode, selectedItems, selectedMinutes) {
  if (mode === 'TOTAL') return account.saldo_centavos;
  const from = account.minutos_pagados;
  const to = from + selectedMinutes;
  const timeAmount = timeCost(to, account.tarifa_hora_centavos)
    - timeCost(from, account.tarifa_hora_centavos);
  const productsAmount = account.consumos.reduce((total, consumption) => (
    total + (selectedItems[consumption.id] ?? 0) * consumption.precio_unitario_centavos
  ), 0);
  return timeAmount + productsAmount;
}

export function buildPayment(account, mode, selectedItems, selectedMinutes, playerId) {
  const payment = {
    modo: mode,
    version_cuenta: account.version,
    monto_esperado_centavos: calculateSelectedAmount(account, mode, selectedItems, selectedMinutes),
    verificado_visualmente: true,
    minutos_tiempo: mode === 'PARCIAL' ? selectedMinutes : 0,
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
