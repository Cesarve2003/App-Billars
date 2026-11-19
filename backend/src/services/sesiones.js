import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';
import { assertAssignableClient } from './clientes.js';
import { findConsumptions, findSession } from '../models/cuentas.js';
import { findTable } from '../models/mesas.js';
import { accountSnapshot } from './cuentas.js';

export async function listOperationalTables(pool, tenantId, clock = () => new Date()) {
  const { rows: tables } = await pool.query(`SELECT id,numero,nombre,activo,estado
    FROM mesas WHERE establecimiento_id=$1 AND activo=TRUE ORDER BY numero`, [tenantId]);
  const result = [];
  for (const table of tables) {
    const { rows } = await pool.query(`SELECT id FROM sesiones_juego
      WHERE mesa_id=$1 AND establecimiento_id=$2
        AND estado IN ('ACTIVA','PAUSADA','AGOTADA','POR_COBRAR')
      ORDER BY hora_inicio DESC LIMIT 1`, [table.id, tenantId]);
    if (!rows[0]) { result.push({ ...table, sesion: null }); continue; }
    const session = await findSession(pool, rows[0].id, tenantId);
    const consumptions = await findConsumptions(pool, rows[0].id, tenantId);
    const { rows: players } = await pool.query(`SELECT id,usuario_id,alias,entrada_en,salida_en
      FROM sesion_jugadores WHERE sesion_id=$1 AND establecimiento_id=$2 ORDER BY entrada_en,id`,
    [session.id, tenantId]);
    result.push({ ...table, sesion: { ...accountSnapshot(session, consumptions, clock()), jugadores: players } });
  }
  return result;
}

export async function openSession(pool, { actor, tableId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const table = await findTable(client, tableId, actor.tenantId, true);
    assert(table.activo && table.estado === 'DISPONIBLE', 409, 'MESA_NO_DISPONIBLE', 'La mesa no está disponible.');
    const now = clock();
    const start = input.hora_inicio ? new Date(input.hora_inicio) : now;
    assert(!Number.isNaN(start.valueOf()) && start <= now, 400, 'HORA_INICIO_INVALIDA', 'La hora inicial no puede estar en el futuro.');
    const retroactive = now.valueOf() - start.valueOf() > 5000;
    assert(!retroactive || actor.role === 'ADMIN', 403, 'RETROACTIVO_SOLO_ADMIN',
      'Solo ADMIN puede registrar un inicio retroactivo.');
    assert(now.valueOf() - start.valueOf() <= 24 * 3600 * 1000, 400, 'RETROACTIVO_FUERA_DE_TURNO',
      'El inicio retroactivo no puede exceder 24 horas.');
    const { rows: establishment } = await client.query(`SELECT tarifa_hora_centavos FROM establecimientos
      WHERE id=$1 FOR UPDATE`, [actor.tenantId]);
    const id = randomUUID();
    await client.query(`INSERT INTO sesiones_juego
      (id,establecimiento_id,mesa_id,modalidad,duracion_programada_segundos,hora_inicio,tarifa_hora_centavos)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [
      id, actor.tenantId, tableId, input.modalidad,
      input.modalidad === 'PROGRAMADA' ? input.duracion_programada_segundos : null,
      start, establishment[0].tarifa_hora_centavos,
    ]);
    await client.query(`INSERT INTO sesion_segmentos_tiempo
      (id,sesion_id,establecimiento_id,modalidad,inicio_en,duracion_programada_segundos,
       tarifa_hora_centavos,creado_por,motivo)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Apertura de sesión')`, [
      randomUUID(), id, actor.tenantId, input.modalidad, start,
      input.modalidad === 'PROGRAMADA' ? input.duracion_programada_segundos : null,
      establishment[0].tarifa_hora_centavos, actor.userId,
    ]);
    for (const item of input.jugadores) {
      if (item.usuario_id) await assertAssignableClient(client, actor.tenantId, item.usuario_id, id);
      await client.query(`INSERT INTO sesion_jugadores
        (id,sesion_id,establecimiento_id,usuario_id,alias,entrada_en) VALUES ($1,$2,$3,$4,$5,$6)`,
      [randomUUID(), id, actor.tenantId, item.usuario_id ?? null, item.alias, start]);
    }
    await client.query("UPDATE mesas SET estado='OCUPADA' WHERE id=$1 AND establecimiento_id=$2", [tableId, actor.tenantId]);
    await audit(client, actor, 'SESION_ABIERTA', id, {
      mesa_id: tableId, modalidad: input.modalidad, duracion_programada_segundos: input.duracion_programada_segundos ?? null,
      hora_inicio: start.toISOString(), retroactivo: retroactive, jugadores: input.jugadores.length,
    });
    await queueTableUpdate(client, actor.tenantId, id, tableId, 'SESION_ABIERTA');
    await client.query('COMMIT');
    return readSession(pool, id, actor.tenantId, clock);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function readSession(pool, sessionId, tenantId, clock = () => new Date()) {
  const session = await findSession(pool, sessionId, tenantId);
  const consumptions = await findConsumptions(pool, sessionId, tenantId);
  const { rows: players } = await pool.query(`SELECT id,usuario_id,alias,entrada_en,salida_en
    FROM sesion_jugadores WHERE sesion_id=$1 AND establecimiento_id=$2 ORDER BY entrada_en,id`,
  [sessionId, tenantId]);
  return { ...accountSnapshot(session, consumptions, clock()), jugadores: players };
}

export async function pauseSession(pool, { actor, sessionId, reason }, clock = () => new Date()) {
  assert(['ADMIN', 'CAJERO'].includes(actor.role), 403, 'PAUSA_SOLO_PERSONAL',
    'Solo el personal puede pausar una sesión.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(session.estado === 'ACTIVA', 409, 'SESION_NO_PAUSABLE', 'La sesión no se puede pausar en su estado actual.');
    const now = clock();
    const pauseId = randomUUID();
    await client.query(`INSERT INTO sesion_pausas
      (id,sesion_id,establecimiento_id,inicio_en,motivo,creado_por) VALUES ($1,$2,$3,$4,$5,$6)`,
    [pauseId, sessionId, actor.tenantId, now, reason, actor.userId]);
    await client.query("UPDATE sesiones_juego SET estado='PAUSADA',version=version+1 WHERE id=$1 AND establecimiento_id=$2",
      [sessionId, actor.tenantId]);
    await audit(client, actor, 'SESION_PAUSADA', sessionId, { pausa_id: pauseId, motivo: reason });
    await queueTableUpdate(client, actor.tenantId, sessionId, session.mesa_id, 'SESION_PAUSADA');
    await client.query('COMMIT');
    return readSession(pool, sessionId, actor.tenantId, clock);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function resumeSession(pool, { actor, sessionId }, clock = () => new Date()) {
  assert(['ADMIN', 'CAJERO'].includes(actor.role), 403, 'PAUSA_SOLO_PERSONAL',
    'Solo el personal puede reanudar una sesión pausada.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(session.estado === 'PAUSADA', 409, 'SESION_NO_PAUSADA', 'La sesión no está pausada.');
    const now = clock();
    const { rows } = await client.query(`UPDATE sesion_pausas SET fin_en=$1,finalizado_por=$2
      WHERE sesion_id=$3 AND establecimiento_id=$4 AND fin_en IS NULL RETURNING id,inicio_en`,
    [now, actor.userId, sessionId, actor.tenantId]);
    assert(rows[0], 409, 'PAUSA_INCONSISTENTE', 'No se encontró el intervalo de pausa abierto.');
    await client.query("UPDATE sesiones_juego SET estado='ACTIVA',version=version+1 WHERE id=$1 AND establecimiento_id=$2",
      [sessionId, actor.tenantId]);
    await audit(client, actor, 'SESION_REANUDADA', sessionId, { pausa_id: rows[0].id });
    await queueTableUpdate(client, actor.tenantId, sessionId, session.mesa_id, 'SESION_REANUDADA');
    await client.query('COMMIT');
    return readSession(pool, sessionId, actor.tenantId, clock);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function extendSession(pool, { actor, sessionId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(session.modalidad === 'PROGRAMADA' && ['ACTIVA', 'PAUSADA', 'AGOTADA'].includes(session.estado),
      409, 'SESION_NO_EXTENSIBLE', 'Solo puede extender una sesión programada abierta.');
    const duration = Number(session.duracion_programada_segundos) + input.segundos;
    assert(duration <= 86400, 400, 'DURACION_EXCEDIDA', 'La duración programada total no puede superar 24 horas.');
    await client.query(`UPDATE sesiones_juego SET duracion_programada_segundos=$1,
      estado=CASE WHEN estado='AGOTADA' THEN 'ACTIVA' ELSE estado END,version=version+1
      WHERE id=$2 AND establecimiento_id=$3`, [duration, sessionId, actor.tenantId]);
    const { rows: extendedSegments } = await client.query(`UPDATE sesion_segmentos_tiempo
      SET duracion_programada_segundos=$1
      WHERE sesion_id=$2 AND establecimiento_id=$3 AND fin_en IS NULL AND modalidad='PROGRAMADA'
      RETURNING id`,
    [duration, sessionId, actor.tenantId]);
    assert(extendedSegments.length === 1, 409, 'SEGMENTO_INCONSISTENTE',
      'No se encontró el segmento programado activo.');
    await audit(client, actor, 'SESION_EXTENDIDA', sessionId, {
      segundos_agregados: input.segundos, duracion_anterior: session.duracion_programada_segundos,
      duracion_nueva: duration, motivo: input.motivo,
    });
    await queueTableUpdate(client, actor.tenantId, sessionId, session.mesa_id, 'SESION_EXTENDIDA');
    await client.query('COMMIT');
    return readSession(pool, sessionId, actor.tenantId, clock);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function changeSessionModality(pool, { actor, sessionId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(['ACTIVA', 'PAUSADA', 'AGOTADA'].includes(session.estado), 409,
      'SESION_NO_CONVERTIBLE', 'La sesión no permite cambiar modalidad en su estado actual.');
    assert(session.modalidad !== input.modalidad, 409, 'MODALIDAD_SIN_CAMBIOS',
      'La sesión ya utiliza esa modalidad.');
    const now = clock();
    let { rows: openSegments } = await client.query(`SELECT id,modalidad,duracion_programada_segundos
      FROM sesion_segmentos_tiempo WHERE sesion_id=$1 AND establecimiento_id=$2 AND fin_en IS NULL FOR UPDATE`,
    [sessionId, actor.tenantId]);
    if (!openSegments[0]) {
      const legacyId = randomUUID();
      await client.query(`INSERT INTO sesion_segmentos_tiempo
        (id,sesion_id,establecimiento_id,modalidad,inicio_en,duracion_programada_segundos,
         tarifa_hora_centavos,motivo)
        VALUES ($1,$2,$3,$4,$5,$6,$7,'Compatibilidad de sesión')`, [
        legacyId, sessionId, actor.tenantId, session.modalidad, session.hora_inicio,
        session.duracion_programada_segundos, session.tarifa_hora_centavos,
      ]);
      openSegments = [{ id: legacyId, modalidad: session.modalidad,
        duracion_programada_segundos: session.duracion_programada_segundos }];
    }
    await client.query('UPDATE sesion_segmentos_tiempo SET fin_en=$1 WHERE id=$2', [now, openSegments[0].id]);
    const duration = input.modalidad === 'PROGRAMADA' ? input.duracion_programada_segundos : null;
    const newSegmentId = randomUUID();
    await client.query(`INSERT INTO sesion_segmentos_tiempo
      (id,sesion_id,establecimiento_id,modalidad,inicio_en,duracion_programada_segundos,
       tarifa_hora_centavos,creado_por,motivo)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
      newSegmentId, sessionId, actor.tenantId, input.modalidad, now, duration,
      session.tarifa_hora_centavos, actor.userId, input.motivo,
    ]);
    await client.query(`UPDATE sesiones_juego SET modalidad=$1,duracion_programada_segundos=$2,
      estado=CASE WHEN estado='AGOTADA' THEN 'ACTIVA' ELSE estado END,version=version+1
      WHERE id=$3 AND establecimiento_id=$4`, [input.modalidad, duration, sessionId, actor.tenantId]);
    await audit(client, actor, 'SESION_MODALIDAD_CAMBIADA', sessionId, {
      segmento_anterior_id: openSegments[0].id, segmento_nuevo_id: newSegmentId,
      modalidad_anterior: session.modalidad, duracion_anterior: session.duracion_programada_segundos,
      modalidad_nueva: input.modalidad, duracion_nueva: duration, motivo: input.motivo,
    });
    await queueTableUpdate(client, actor.tenantId, sessionId, session.mesa_id, 'SESION_MODALIDAD_CAMBIADA');
    await client.query('COMMIT');
    return readSession(pool, sessionId, actor.tenantId, clock);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function addPlayer(pool, { actor, sessionId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(['ACTIVA', 'PAUSADA', 'AGOTADA'].includes(session.estado), 409,
      'SESION_NO_ADMITE_JUGADORES', 'La sesión no admite cambios de jugadores.');
    const { rows: active } = await client.query(`SELECT id,usuario_id,alias FROM sesion_jugadores
      WHERE sesion_id=$1 AND establecimiento_id=$2 AND salida_en IS NULL FOR UPDATE`, [sessionId, actor.tenantId]);
    assert(active.length < 4, 409, 'CAPACIDAD_MESA', 'La mesa ya tiene cuatro jugadores activos.');
    assert(!active.some((item) => item.alias.toLocaleLowerCase('es') === input.alias.toLocaleLowerCase('es')),
      409, 'JUGADOR_DUPLICADO', 'Ese alias ya está activo en la mesa.');
    if (input.usuario_id) {
      assert(!active.some((item) => item.usuario_id === input.usuario_id),
        409, 'CLIENTE_DUPLICADO', 'Ese cliente ya está activo en la mesa.');
      await assertAssignableClient(client, actor.tenantId, input.usuario_id, sessionId);
    }
    const id = randomUUID();
    await client.query(`INSERT INTO sesion_jugadores
      (id,sesion_id,establecimiento_id,usuario_id,alias,entrada_en) VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, sessionId, actor.tenantId, input.usuario_id ?? null, input.alias, clock()]);
    await audit(client, actor, 'JUGADOR_AGREGADO', id, { sesion_id: sessionId, alias: input.alias });
    await queueTableUpdate(client, actor.tenantId, sessionId, session.mesa_id, 'JUGADOR_AGREGADO');
    await client.query('COMMIT');
    return readSession(pool, sessionId, actor.tenantId, clock);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function removePlayer(pool, { actor, sessionId, playerId }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    const { rows: count } = await client.query(`SELECT count(*)::int AS total FROM sesion_jugadores
      WHERE sesion_id=$1 AND establecimiento_id=$2 AND salida_en IS NULL`, [sessionId, actor.tenantId]);
    assert(count[0].total > 1, 409, 'MINIMO_JUGADORES', 'La sesión debe conservar al menos un jugador activo.');
    const { rows } = await client.query(`UPDATE sesion_jugadores SET salida_en=$1
      WHERE id=$2 AND sesion_id=$3 AND establecimiento_id=$4 AND salida_en IS NULL RETURNING alias`,
    [clock(), playerId, sessionId, actor.tenantId]);
    assert(rows[0], 404, 'JUGADOR_NO_ENCONTRADO', 'El jugador activo no existe en esta sesión.');
    await audit(client, actor, 'JUGADOR_RETIRADO', playerId, { sesion_id: sessionId, alias: rows[0].alias });
    await queueTableUpdate(client, actor.tenantId, sessionId, session.mesa_id, 'JUGADOR_RETIRADO');
    await client.query('COMMIT');
    return readSession(pool, sessionId, actor.tenantId, clock);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function stopSession(pool, { actor, sessionId }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(['ACTIVA', 'PAUSADA', 'AGOTADA'].includes(session.estado), 409,
      'SESION_NO_DETENIBLE', 'La sesión no se puede detener en su estado actual.');
    const now = clock();
    const reason = 'Tiempo detenido desde el POS';
    if (session.estado === 'PAUSADA') {
      await client.query(`UPDATE sesion_pausas SET fin_en=$1,finalizado_por=$2
        WHERE sesion_id=$3 AND establecimiento_id=$4 AND fin_en IS NULL`,
      [now, actor.userId, sessionId, actor.tenantId]);
    }
    await client.query(`UPDATE sesiones_juego SET estado='POR_COBRAR',hora_fin_facturable=$1,
      motivo_cierre=$2,version=version+1 WHERE id=$3 AND establecimiento_id=$4`,
    [now, reason, sessionId, actor.tenantId]);
    await client.query(`UPDATE sesion_segmentos_tiempo SET fin_en=$1
      WHERE sesion_id=$2 AND establecimiento_id=$3 AND fin_en IS NULL`, [now, sessionId, actor.tenantId]);
    await client.query(`UPDATE sesion_jugadores SET salida_en=COALESCE(salida_en,$1)
      WHERE sesion_id=$2 AND establecimiento_id=$3`, [now, sessionId, actor.tenantId]);
    await audit(client, actor, 'SESION_DETENIDA', sessionId, { motivo: reason, hora_fin_facturable: now.toISOString() });
    await queueTableUpdate(client, actor.tenantId, sessionId, session.mesa_id, 'SESION_DETENIDA');
    await client.query('COMMIT');
    return readSession(pool, sessionId, actor.tenantId, clock);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function cancelSession(pool, { actor, sessionId, reason }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const session = await findSession(client, sessionId, actor.tenantId, true);
    assert(['ACTIVA', 'PAUSADA', 'AGOTADA'].includes(session.estado), 409,
      'SESION_NO_CANCELABLE', 'Solo puede cancelar una apertura que todavía esté en operación.');
    const { rows: activity } = await client.query(`SELECT
      (SELECT count(*)::int FROM detalle_consumos WHERE sesion_id=$1 AND establecimiento_id=$2) AS consumos,
      (SELECT count(*)::int FROM transacciones_pago WHERE sesion_id=$1 AND establecimiento_id=$2) AS pagos`,
    [sessionId, actor.tenantId]);
    assert(activity[0].consumos === 0 && activity[0].pagos === 0, 409,
      'SESION_CON_MOVIMIENTOS', 'No puede cancelar una sesión con consumos o pagos registrados.');
    const now = clock();
    await client.query(`UPDATE sesion_pausas SET fin_en=COALESCE(fin_en,$1),finalizado_por=COALESCE(finalizado_por,$2)
      WHERE sesion_id=$3 AND establecimiento_id=$4`, [now, actor.userId, sessionId, actor.tenantId]);
    await client.query(`UPDATE sesion_segmentos_tiempo SET fin_en=$1
      WHERE sesion_id=$2 AND establecimiento_id=$3 AND fin_en IS NULL`, [now, sessionId, actor.tenantId]);
    await client.query(`UPDATE sesion_jugadores SET salida_en=COALESCE(salida_en,$1)
      WHERE sesion_id=$2 AND establecimiento_id=$3`, [now, sessionId, actor.tenantId]);
    await client.query(`UPDATE sesiones_juego SET estado='CANCELADA',hora_fin_facturable=$1,hora_cierre=$1,
      motivo_cierre=$2,version=version+1 WHERE id=$3 AND establecimiento_id=$4`,
    [now, reason, sessionId, actor.tenantId]);
    await client.query("UPDATE mesas SET estado='DISPONIBLE' WHERE id=$1 AND establecimiento_id=$2",
      [session.mesa_id, actor.tenantId]);
    await audit(client, actor, 'SESION_CANCELADA', sessionId, {
      mesa_id: session.mesa_id, motivo: reason, hora_cancelacion: now.toISOString(),
    });
    await queueTableUpdate(client, actor.tenantId, sessionId, session.mesa_id, 'SESION_CANCELADA');
    await client.query('COMMIT');
    return readSession(pool, sessionId, actor.tenantId, clock);
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

function audit(client, actor, action, entityId, data) {
  return client.query(`INSERT INTO auditoria
    (id,establecimiento_id,usuario_id,accion,entidad_id,datos) VALUES ($1,$2,$3,$4,$5,$6)`,
  [randomUUID(), actor.tenantId, actor.userId, action, entityId, JSON.stringify(data)]);
}

async function queueTableUpdate(client, tenantId, sessionId, tableId, change) {
  const eventId = randomUUID();
  const { rows } = await client.query(`SELECT DISTINCT usuario_id FROM sesion_jugadores
    WHERE sesion_id=$1 AND establecimiento_id=$2 AND usuario_id IS NOT NULL`, [sessionId, tenantId]);
  return client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
    VALUES ($1,$2,'mesas:actualizadas',$3)`, [eventId, tenantId, JSON.stringify({
    evento_id: eventId, sesion_id: sessionId, mesa_id: tableId, cambio: change,
    destinatarios_usuario_ids: rows.map((row) => row.usuario_id),
  })]);
}

async function rollback(client) {
  try { await client.query('ROLLBACK'); } catch { /* La conexión ya no permite revertir. */ }
}
