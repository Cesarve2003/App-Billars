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
  const segments = calculateTimeSegments(session, now);
  const currentSegment = segments.at(-1);
  const cancelled = session.estado === 'CANCELADA';
  const seconds = cancelled ? 0 : segments.reduce((sum, segment) => sum + segment.segundos_facturables, 0);
  assert(seconds <= 31536000, 409, 'TIEMPO_INVALIDO', 'La duración requiere revisión administrativa.');
  const timeTotal = cancelled ? 0 : segments.reduce((sum, segment) => sum + segment.importe_centavos, 0);
  const timePaid = Number(session.tiempo_pagado_centavos);
  assert(Number.isSafeInteger(timePaid) && timePaid >= 0 && timePaid <= timeTotal,
    409, 'TIEMPO_PAGADO_INVALIDO', 'El tiempo pagado supera el tiempo facturable.');
  const items = consumptions.map((row) => ({
    id: row.id, producto_id: row.producto_id, nombre: row.nombre_producto, cantidad: row.cantidad,
    cantidad_pagada: row.cantidad_pagada, pendiente: row.cantidad - row.cantidad_pagada,
    precio_unitario_centavos: row.precio_unitario_centavos,
    saldo_centavos: (row.cantidad - row.cantidad_pagada) * row.precio_unitario_centavos,
  }));
  const total = timeTotal + items.reduce((sum, row) => sum + row.cantidad * row.precio_unitario_centavos, 0);
  const balance = timeTotal - timePaid + items.reduce((sum, row) => sum + row.saldo_centavos, 0);
  const currentElapsed = currentSegment?.segundos_transcurridos ?? 0;
  const programmedExpired = session.modalidad === 'PROGRAMADA' && currentSegment
    && currentElapsed >= Number(session.duracion_programada_segundos);
  const operationalState = session.estado === 'ACTIVA' && programmedExpired ? 'AGOTADA' : session.estado;
  assert(Number.isSafeInteger(total) && total <= 1000000000, 409, 'LIMITE_IMPORTE', 'Cuenta fuera del límite permitido.');
  return {
    sesion_id: session.id, mesa_id: session.mesa_id, numero_mesa: session.numero_mesa,
    estado_sesion: operationalState, estado_mesa: session.estado_mesa, version: session.version,
    hora_servidor: now.toISOString(), hora_inicio: new Date(session.hora_inicio).toISOString(),
    hora_fin_facturable: session.hora_fin_facturable ? new Date(session.hora_fin_facturable).toISOString() : null,
    tarifa_hora_centavos: session.tarifa_hora_centavos,
    modalidad: session.modalidad, duracion_programada_segundos: session.duracion_programada_segundos,
    segmentos_tiempo: segments, pausada: Boolean(session.pausa_actual_en),
    segundos_pausados: totalPausedSeconds(session.pausas ?? [], now),
    segundos_restantes: session.modalidad === 'PROGRAMADA'
      ? Math.max(0, Number(session.duracion_programada_segundos) - currentElapsed) : null,
    alerta_dos_minutos: session.modalidad === 'PROGRAMADA'
      && currentElapsed < Number(session.duracion_programada_segundos)
      && Number(session.duracion_programada_segundos) - currentElapsed <= 120,
    segundos_facturables: seconds, tiempo_pagado_centavos: timePaid,
    tiempo_saldo_centavos: timeTotal - timePaid,
    total_centavos: total, saldo_centavos: balance, consumos: items,
  };
}

function calculateTimeSegments(session, now) {
  const configured = session.segmentos_tiempo?.length ? session.segmentos_tiempo : [{
    id: null, modalidad: session.modalidad, inicio_en: session.hora_inicio,
    fin_en: session.hora_fin_facturable, duracion_programada_segundos: session.duracion_programada_segundos,
    tarifa_hora_centavos: session.tarifa_hora_centavos, motivo: 'Compatibilidad de sesión',
  }];
  return configured.map((segment) => {
    const start = new Date(segment.inicio_en);
    const candidateEnd = new Date(segment.fin_en ?? session.hora_fin_facturable ?? now);
    const end = candidateEnd < start ? start : candidateEnd;
    const rawSeconds = Math.max(0, Math.floor((end - start) / 1000));
    const pausedSeconds = pausedSecondsWithin(session.pausas ?? [], start, end, now);
    const elapsed = Math.max(0, rawSeconds - pausedSeconds);
    const billable = segment.modalidad === 'PROGRAMADA'
      ? Math.min(elapsed, Number(segment.duracion_programada_segundos)) : elapsed;
    return {
      id: segment.id, modalidad: segment.modalidad,
      inicio_en: start.toISOString(), fin_en: segment.fin_en ? new Date(segment.fin_en).toISOString() : null,
      duracion_programada_segundos: segment.duracion_programada_segundos,
      tarifa_hora_centavos: Number(segment.tarifa_hora_centavos),
      segundos_transcurridos: elapsed, segundos_facturables: billable,
      segundos_pausados: pausedSeconds,
      importe_centavos: session.estado === 'CANCELADA' ? 0 : timeCost(billable, Number(segment.tarifa_hora_centavos)),
      motivo: segment.motivo,
    };
  });
}

function pausedSecondsWithin(pauses, start, end, now) {
  return pauses.reduce((total, pause) => {
    const pauseStart = new Date(pause.inicio_en);
    const pauseEnd = new Date(pause.fin_en ?? now);
    const overlapStart = pauseStart > start ? pauseStart : start;
    const overlapEnd = pauseEnd < end ? pauseEnd : end;
    return total + Math.max(0, Math.floor((overlapEnd - overlapStart) / 1000));
  }, 0);
}

function totalPausedSeconds(pauses, now) {
  return pauses.reduce((total, pause) => total + Math.max(0,
    Math.floor((new Date(pause.fin_en ?? now) - new Date(pause.inicio_en)) / 1000)), 0);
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
