import { randomUUID } from 'node:crypto';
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
  const timeCalculated = cancelled ? 0 : segments.reduce((sum, segment) => sum + segment.importe_centavos, 0);
  const hasAdjustment = !cancelled && session.tiempo_aplicado_centavos !== null
    && session.tiempo_aplicado_centavos !== undefined;
  const timeTotal = hasAdjustment ? Number(session.tiempo_aplicado_centavos) : timeCalculated;
  if (hasAdjustment) {
    assert(Number(session.tiempo_calculado_ajuste_centavos) === timeCalculated,
      409, 'AJUSTE_TIEMPO_INCONSISTENTE', 'El ajuste de tiempo requiere revisión administrativa.');
  }
  const timePaid = Number(session.tiempo_pagado_centavos);
  assert(Number.isSafeInteger(timePaid) && timePaid >= 0 && timePaid <= timeTotal,
    409, 'TIEMPO_PAGADO_INVALIDO', 'El tiempo pagado supera el tiempo facturable.');
  const items = consumptions.map((row) => {
    const productTotal = Number(row.cantidad) * Number(row.precio_unitario_centavos);
    const paidAmount = Number(row.monto_pagado_centavos ?? (
      Number(row.cantidad_pagada) * Number(row.precio_unitario_centavos)
    ));
    return {
      id: row.id, producto_id: row.producto_id, nombre: row.nombre_producto, cantidad: Number(row.cantidad),
      cantidad_pagada: Math.floor(paidAmount / Number(row.precio_unitario_centavos)),
      pendiente: Number(row.cantidad) - Math.floor(paidAmount / Number(row.precio_unitario_centavos)),
      precio_unitario_centavos: Number(row.precio_unitario_centavos),
      total_centavos: productTotal, pagado_centavos: paidAmount,
      saldo_centavos: productTotal - paidAmount,
    };
  });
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
    segundos_facturables: seconds,
    tiempo_calculado_centavos: timeCalculated,
    tiempo_cobrado_centavos: timeTotal,
    tiempo_ajuste_centavos: timeTotal - timeCalculated,
    tiempo_ajuste_motivo: hasAdjustment ? session.tiempo_ajuste_motivo : null,
    tiempo_ajustado_por: hasAdjustment ? session.tiempo_ajustado_por : null,
    tiempo_ajustado_en: hasAdjustment ? new Date(session.tiempo_ajustado_en).toISOString() : null,
    tiempo_pagado_centavos: timePaid,
    tiempo_saldo_centavos: timeTotal - timePaid,
    total_centavos: total, saldo_centavos: balance, consumos: items,
  };
}

export async function accountSnapshotWithPlayers(client, session, consumptions, tenantId, now = new Date()) {
  const [{ rows: players }, payments] = await Promise.all([
    client.query('SELECT id, alias FROM sesion_jugadores WHERE sesion_id=$1 AND establecimiento_id=$2 ORDER BY alias',
      [session.id, tenantId]),
    readSessionPayments(client, session.id, tenantId),
  ]);
  return { ...accountSnapshot(session, consumptions, now), jugadores: players, pagos: payments };
}

export async function readSessionPayments(client, sessionId, tenantId) {
  const { rows } = await client.query(`SELECT p.id,p.metodo,p.monto_centavos,p.validado_en,
      a.id AS asignacion_id,a.jugador_id,a.jugador_alias,a.monto_centavos AS asignacion_monto_centavos,
      pm.id AS metodo_id,pm.metodo AS metodo_detalle,pm.monto_centavos AS metodo_monto_centavos,
      pm.numero_comprobante,pm.comprobante_img_url
    FROM transacciones_pago p
    JOIN pagos_asignaciones a ON a.pago_id=p.id
    JOIN pagos_metodos pm ON pm.asignacion_id=a.id
    WHERE p.sesion_id=$1 AND p.establecimiento_id=$2 AND p.estado='VALIDADO'
    ORDER BY p.validado_en,p.id,a.id,pm.metodo`, [sessionId, tenantId]);
  const payments = new Map();
  for (const row of rows) {
    if (!payments.has(row.id)) payments.set(row.id, {
      id: row.id, metodo: row.metodo, monto_centavos: Number(row.monto_centavos),
      validado_en: new Date(row.validado_en).toISOString(), asignaciones: [],
    });
    const payment = payments.get(row.id);
    let allocation = payment.asignaciones.find((entry) => entry.id === row.asignacion_id);
    if (!allocation) {
      allocation = {
        id: row.asignacion_id, jugador_id: row.jugador_id, jugador: row.jugador_alias,
        monto_centavos: Number(row.asignacion_monto_centavos), metodos: [],
      };
      payment.asignaciones.push(allocation);
    }
    allocation.metodos.push({
      id: row.metodo_id, metodo: row.metodo_detalle,
      monto_centavos: Number(row.metodo_monto_centavos),
      numero_comprobante: row.numero_comprobante,
      comprobante_img_url: row.comprobante_img_url,
    });
  }
  return [...payments.values()];
}

export async function adjustTimeCharge(pool, { actor, sessionId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(session.estado === 'POR_COBRAR', 409, 'SESION_NO_DETENIDA',
      'Detenga el tiempo antes de modificar el importe a cobrar.');
    assert(session.version === input.version_cuenta, 409, 'CUENTA_CAMBIO',
      'La cuenta cambió. Actualícela antes de ajustar el tiempo.');
    const consumptions = await findConsumptions(client, sessionId, actor.tenantId);
    const before = accountSnapshot(session, consumptions, clock());
    const calculated = before.tiempo_calculado_centavos;
    const applied = input.monto_tiempo_centavos;
    assert(applied >= before.tiempo_pagado_centavos, 409, 'TIEMPO_MENOR_QUE_PAGADO',
      'El importe ajustado no puede ser menor que el tiempo ya pagado.');
    const differs = applied !== calculated;
    assert(!differs || input.motivo, 400, 'MOTIVO_REQUERIDO',
      'Indique el motivo del ajuste del importe de tiempo.');
    const now = clock();
    if (differs) {
      await client.query(`UPDATE sesiones_juego SET
        tiempo_calculado_ajuste_centavos=$1, tiempo_aplicado_centavos=$2,
        tiempo_ajuste_diferencia_centavos=$3, tiempo_ajuste_motivo=$4,
        tiempo_ajustado_por=$5, tiempo_ajustado_en=$6, version=version+1
        WHERE id=$7 AND establecimiento_id=$8`, [
        calculated, applied, applied - calculated, input.motivo,
        actor.userId, now, sessionId, actor.tenantId,
      ]);
    } else {
      await client.query(`UPDATE sesiones_juego SET
        tiempo_calculado_ajuste_centavos=NULL, tiempo_aplicado_centavos=NULL,
        tiempo_ajuste_diferencia_centavos=NULL, tiempo_ajuste_motivo=NULL,
        tiempo_ajustado_por=NULL, tiempo_ajustado_en=NULL, version=version+1
        WHERE id=$1 AND establecimiento_id=$2`, [sessionId, actor.tenantId]);
    }
    const updated = await accountSnapshotWithPlayers(
      client, await findSession(client, sessionId, actor.tenantId), consumptions, actor.tenantId, now,
    );
    await client.query(`INSERT INTO auditoria
      (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
      VALUES ($1,$2,$3,$4,$5,$6)`, [
      randomUUID(), actor.tenantId, actor.userId,
      differs ? 'IMPORTE_TIEMPO_AJUSTADO' : 'IMPORTE_TIEMPO_RESTAURADO', sessionId,
      JSON.stringify({
        segundos_facturables: updated.segundos_facturables,
        importe_calculado_centavos: calculated,
        importe_anterior_centavos: before.tiempo_cobrado_centavos,
        importe_aplicado_centavos: applied,
        diferencia_centavos: applied - calculated,
        motivo: input.motivo ?? null,
      }),
    ]);
    const eventId = randomUUID();
    await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
      VALUES ($1,$2,'cuenta:actualizada',$3)`, [
      eventId, actor.tenantId,
      JSON.stringify({ evento_id: eventId, sesion_id: sessionId, version: updated.version, cuenta: updated }),
    ]);
    await client.query('COMMIT');
    return updated;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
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
    const result = await accountSnapshotWithPlayers(client, session, consumptions, tenantId, clock());
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
