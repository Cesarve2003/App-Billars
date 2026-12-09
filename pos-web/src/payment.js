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
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return uuidV4FromRandomBytes();
}

// crypto.randomUUID exige un contexto seguro (HTTPS o localhost). El POS también
// se abre por IP en la red local (HTTP), donde solo getRandomValues está disponible.
function uuidV4FromRandomBytes() {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function centsFromInput(value) {
  const normalized = String(value).replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return 0;
  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : 0;
}

export function splitEqually(totalCents, players) {
  if (!players.length) return {};
  const base = Math.floor(totalCents / players.length);
  const remainder = totalCents % players.length;
  return Object.fromEntries(players.map((player, index) => [player.id, base + (index < remainder ? 1 : 0)]));
}

export function buildCheckoutPayment(account, mode, allocations) {
  const receipts = [];
  const assigned = allocations.flatMap((allocation) => {
    const efectivo = centsFromInput(allocation.efectivo);
    const transferencia = centsFromInput(allocation.transferencia);
    if (!efectivo && !transferencia) return [];
    const entry = {
      ...(allocation.jugador_id ? { jugador_id: allocation.jugador_id } : {}),
      efectivo_centavos: efectivo,
    };
    if (transferencia) {
      const receiptIndex = receipts.length;
      receipts.push(allocation.comprobante);
      entry.transferencia = {
        monto_centavos: transferencia,
        numero_comprobante: allocation.numero_comprobante.trim().toUpperCase(),
        verificado_visualmente: allocation.verificado,
        comprobante_indice: receiptIndex,
      };
    }
    return [entry];
  });
  const amount = assigned.reduce((total, allocation) => total + allocation.efectivo_centavos
    + (allocation.transferencia?.monto_centavos ?? 0), 0);
  return {
    payment: {
      modo: mode, version_cuenta: account.version,
      monto_esperado_centavos: amount, asignaciones: assigned,
    },
    receipts,
  };
}
