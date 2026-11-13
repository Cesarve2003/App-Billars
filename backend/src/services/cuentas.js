import { findSession, findConsumptions } from '../models/cuentas.js';
import { assert } from '../errors.js';

// Tiempo exacto en segundos y redondeo monetario half-up al centavo.
export function timeCost(seconds, hourlyRateCents) {
  assert(Number.isSafeInteger(seconds) && seconds >= 0 && Number.isSafeInteger(hourlyRateCents)
    && hourlyRateCents >= 0, 409, 'TIEMPO_INVALIDO', 'La duración o tarifa requiere revisión administrativa.');
  const value = (BigInt(seconds) * BigInt(hourlyRateCents) + 1800n) / 3600n;
  assert(value <= 1000000000n, 409, 'LIMITE_IMPORTE', 'Importe fuera del límite permitido.');
  return Number(value);
}

export function accountSnapshot(session, consumptions, now = new Date()) {
  const end = new Date(session.hora_fin_facturable ?? now);
  const seconds = Math.max(0, Math.floor((end - new Date(session.hora_inicio)) / 1000));
  assert(seconds <= 31536000, 409, 'TIEMPO_INVALIDO', 'La duración requiere revisión administrativa.');
  const timeTotal = timeCost(seconds, session.tarifa_hora_centavos);
  const timePaid = Number(session.tiempo_pagado_centavos);
  assert(Number.isSafeInteger(timePaid) && timePaid >= 0 && timePaid <= timeTotal,
    409, 'TIEMPO_PAGADO_INVALIDO', 'El tiempo pagado supera el tiempo facturable.');
  const items = consumptions.map((row) => ({
    id: row.id, nombre: row.nombre_producto, cantidad: row.cantidad,
    cantidad_pagada: row.cantidad_pagada, pendiente: row.cantidad - row.cantidad_pagada,
    precio_unitario_centavos: row.precio_unitario_centavos,
    saldo_centavos: (row.cantidad - row.cantidad_pagada) * row.precio_unitario_centavos,
  }));
  const total = timeTotal + items.reduce((sum, row) => sum + row.cantidad * row.precio_unitario_centavos, 0);
  const balance = timeTotal - timePaid + items.reduce((sum, row) => sum + row.saldo_centavos, 0);
  assert(Number.isSafeInteger(total) && total <= 1000000000, 409, 'LIMITE_IMPORTE', 'Cuenta fuera del límite permitido.');
  return {
    sesion_id: session.id, mesa_id: session.mesa_id, numero_mesa: session.numero_mesa,
    estado_sesion: session.estado, estado_mesa: session.estado_mesa, version: session.version,
    hora_servidor: now.toISOString(), hora_inicio: new Date(session.hora_inicio).toISOString(),
    hora_fin_facturable: session.hora_fin_facturable ? new Date(session.hora_fin_facturable).toISOString() : null,
    tarifa_hora_centavos: session.tarifa_hora_centavos,
    segundos_facturables: seconds, tiempo_pagado_centavos: timePaid,
    tiempo_saldo_centavos: timeTotal - timePaid,
    total_centavos: total, saldo_centavos: balance, consumos: items,
  };
}

export async function readAccount(pool, sessionId, tenantId, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const session = await findSession(client, sessionId, tenantId);
    const consumptions = await findConsumptions(client, sessionId, tenantId);
    const { rows: players } = await client.query(
      'SELECT id, alias FROM sesion_jugadores WHERE sesion_id=$1 AND establecimiento_id=$2 ORDER BY alias',
      [sessionId, tenantId],
    );
    const result = { ...accountSnapshot(session, consumptions, clock()), jugadores: players };
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
