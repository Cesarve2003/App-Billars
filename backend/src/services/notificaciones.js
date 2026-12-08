import { randomUUID } from 'node:crypto';
import { findSession } from '../models/cuentas.js';
import { accountSnapshot } from './cuentas.js';

const MAX_ATTEMPTS = 5;
const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export async function processTimedSessionsOnce(pool, clock = () => new Date(), batchSize = 100) {
  const client = await pool.connect();
  const now = clock();
  let alerts = 0;
  let exhausted = 0;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT id,establecimiento_id FROM sesiones_juego
      WHERE estado='ACTIVA' AND modalidad='PROGRAMADA'
      ORDER BY hora_inicio,id LIMIT $1 FOR UPDATE SKIP LOCKED`, [batchSize]);
    for (const row of rows) {
      const session = await findSession(client, row.id, row.establecimiento_id);
      const snapshot = accountSnapshot(session, [], now);
      if (snapshot.alerta_dos_minutos) {
        const created = await createTwoMinuteAlert(client, session, snapshot, now);
        if (created) alerts += 1;
      }
      if (snapshot.segundos_restantes === 0) {
        const updated = await client.query(`UPDATE sesiones_juego SET estado='AGOTADA',version=version+1
          WHERE id=$1 AND establecimiento_id=$2 AND estado='ACTIVA' RETURNING version`,
        [session.id, session.establecimiento_id]);
        if (updated.rows[0]) {
          exhausted += 1;
          await enqueueSessionEvent(client, session.establecimiento_id, 'mesas:actualizadas', {
            sesion_id: session.id, mesa_id: session.mesa_id, cambio: 'SESION_AGOTADA',
            estado_sesion: 'AGOTADA', version: updated.rows[0].version,
          });
          await enqueueSessionEvent(client, session.establecimiento_id, 'cuenta:actualizada', {
            sesion_id: session.id, mesa_id: session.mesa_id, cambio: 'SESION_AGOTADA',
            estado_sesion: 'AGOTADA', version: updated.rows[0].version,
          });
        }
      }
    }
    await client.query('COMMIT');
    return { revisadas: rows.length, alertas: alerts, agotadas: exhausted };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Sin conexión para revertir. */ }
    throw error;
  } finally { client.release(); }
}

async function createTwoMinuteAlert(client, session, snapshot, now) {
  const alertId = randomUUID();
  const inserted = await client.query(`INSERT INTO alertas_sesion
      (id,establecimiento_id,sesion_id,tipo,numero_mesa,segundos_restantes,creado_en)
    VALUES ($1,$2,$3,'DOS_MINUTOS',$4,$5,$6)
    ON CONFLICT (sesion_id,tipo) DO NOTHING RETURNING id`, [
    alertId, session.establecimiento_id, session.id, session.numero_mesa,
    snapshot.segundos_restantes, now,
  ]);
  if (!inserted.rows[0]) return false;
  await client.query(`INSERT INTO notificaciones_entregas
      (id,alerta_id,establecimiento_id,dispositivo_id,usuario_id,proximo_intento_en,creado_en,actualizado_en)
    SELECT gen_random_uuid(),$1,$2,d.id,d.usuario_id,$3,$3,$3
    FROM dispositivos_notificacion d
    WHERE d.establecimiento_id=$2 AND d.activo=TRUE
      AND EXISTS (SELECT 1 FROM sesion_jugadores j
        WHERE j.sesion_id=$4 AND j.establecimiento_id=$2 AND j.usuario_id=d.usuario_id
          AND j.salida_en IS NULL)`, [alertId, session.establecimiento_id, now, session.id]);
  await enqueueSessionEvent(client, session.establecimiento_id, 'sesion:alerta-dos-minutos', {
    alerta_id: alertId, sesion_id: session.id, mesa_id: session.mesa_id,
    numero_mesa: Number(session.numero_mesa), segundos_restantes: snapshot.segundos_restantes,
    cambio: 'DOS_MINUTOS',
  });
  return true;
}

async function enqueueSessionEvent(client, tenantId, event, payload) {
  const eventId = randomUUID();
  await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
    VALUES ($1,$2,$3,$4)`, [eventId, tenantId, event,
    JSON.stringify({ evento_id: eventId, ...payload })]);
}

export async function dispatchNotificationDeliveriesOnce(pool, messaging, clock = () => new Date(), batchSize = 50) {
  if (!messaging) return { reclamadas: 0, enviadas: 0, reintentos: 0, fallidas: 0 };
  const now = clock();
  const deliveries = await claimDeliveries(pool, now, batchSize);
  const totals = { reclamadas: deliveries.length, enviadas: 0, reintentos: 0, fallidas: 0 };
  for (const delivery of deliveries) {
    try {
      const messageId = await messaging.send(buildFcmMessage(delivery));
      await markDelivered(pool, delivery.id, messageId, clock());
      totals.enviadas += 1;
    } catch (error) {
      const result = await markDeliveryFailure(pool, delivery, error, clock());
      totals[result] += 1;
    }
  }
  return totals;
}

async function claimDeliveries(pool, now, batchSize) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE notificaciones_entregas SET estado='REINTENTO',bloqueo_hasta=NULL,
      proximo_intento_en=$1,actualizado_en=$1,ultimo_error_codigo='BLOQUEO_VENCIDO',
      ultimo_error_mensaje='El proceso anterior no confirmó la entrega.'
      WHERE estado='ENVIANDO' AND bloqueo_hasta<$1`, [now]);
    const { rows } = await client.query(`SELECT e.id,e.intentos,d.token,a.id AS alerta_id,a.sesion_id,
        a.numero_mesa,a.segundos_restantes
      FROM notificaciones_entregas e
      JOIN dispositivos_notificacion d ON d.id=e.dispositivo_id
      JOIN alertas_sesion a ON a.id=e.alerta_id AND a.establecimiento_id=e.establecimiento_id
      WHERE e.estado IN ('PENDIENTE','REINTENTO') AND e.proximo_intento_en<=$1
        AND e.intentos<$2 AND d.activo=TRUE
      ORDER BY e.proximo_intento_en,e.creado_en,e.id LIMIT $3 FOR UPDATE OF e SKIP LOCKED`,
    [now, MAX_ATTEMPTS, batchSize]);
    const leaseUntil = new Date(now.getTime() + 2 * 60 * 1000);
    for (const row of rows) {
      await client.query(`UPDATE notificaciones_entregas SET estado='ENVIANDO',intentos=intentos+1,
        bloqueo_hasta=$1,actualizado_en=$2 WHERE id=$3`, [leaseUntil, now, row.id]);
      row.intentos = Number(row.intentos) + 1;
    }
    await client.query('COMMIT');
    return rows;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Sin conexión para revertir. */ }
    throw error;
  } finally { client.release(); }
}

function buildFcmMessage(delivery) {
  return {
    token: delivery.token,
    notification: {
      title: 'Quedan 2 minutos',
      body: `La sesión de la Mesa ${delivery.numero_mesa} está por terminar.`,
    },
    data: {
      tipo: 'DOS_MINUTOS', alerta_id: delivery.alerta_id, sesion_id: delivery.sesion_id,
      numero_mesa: String(delivery.numero_mesa), segundos_restantes: String(delivery.segundos_restantes),
      url: '/(app)/mesa',
    },
    android: {
      priority: 'high', collapseKey: `sesion-${delivery.sesion_id}-dos-minutos`,
      notification: { channelId: 'tiempo-mesa-v2', sound: 'default', tag: `sesion-${delivery.sesion_id}-dos-minutos` },
    },
  };
}

async function markDelivered(pool, deliveryId, messageId, now) {
  await pool.query(`UPDATE notificaciones_entregas SET estado='ENVIADA',fcm_mensaje_id=$1,
    enviado_en=$2,actualizado_en=$2,bloqueo_hasta=NULL,ultimo_error_codigo=NULL,ultimo_error_mensaje=NULL
    WHERE id=$3 AND estado='ENVIANDO'`, [messageId, now, deliveryId]);
}

async function markDeliveryFailure(pool, delivery, error, now) {
  const code = String(error?.code ?? 'FCM_ERROR');
  const message = String(error?.message ?? 'FCM no confirmó la entrega.').slice(0, 1000);
  const invalidToken = INVALID_TOKEN_CODES.has(code);
  const exhausted = delivery.intentos >= MAX_ATTEMPTS;
  const state = invalidToken || exhausted ? 'FALLIDA' : 'REINTENTO';
  const nextAttempt = new Date(now.getTime() + retryDelayMs(delivery.intentos));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE notificaciones_entregas SET estado=$1,proximo_intento_en=$2,
      bloqueo_hasta=NULL,actualizado_en=$3,ultimo_error_codigo=$4,ultimo_error_mensaje=$5
      WHERE id=$6 AND estado='ENVIANDO'`, [state, nextAttempt, now, code, message, delivery.id]);
    if (invalidToken) {
      const disabled = await client.query(`UPDATE dispositivos_notificacion SET activo=FALSE,desactivado_en=$1,
        actualizado_en=$1,ultimo_error_codigo=$2,ultimo_error_en=$1 WHERE token=$3 RETURNING id`,
      [now, code, delivery.token]);
      if (disabled.rows[0]) {
        await client.query(`UPDATE notificaciones_entregas SET estado='FALLIDA',bloqueo_hasta=NULL,
          actualizado_en=$1,ultimo_error_codigo=$2,
          ultimo_error_mensaje='FCM indicó que el token ya no es válido.'
          WHERE dispositivo_id=$3 AND estado IN ('PENDIENTE','REINTENTO')`,
        [now, code, disabled.rows[0].id]);
      }
    }
    await client.query('COMMIT');
    return state === 'FALLIDA' ? 'fallidas' : 'reintentos';
  } catch (dbError) {
    try { await client.query('ROLLBACK'); } catch { /* Sin conexión para revertir. */ }
    throw dbError;
  } finally { client.release(); }
}

function retryDelayMs(attempt) {
  return [30_000, 120_000, 600_000, 1_800_000, 3_600_000][Math.max(0, attempt - 1)];
}

export function startNotificationDispatcher(pool, messaging, options = {}) {
  const intervalMs = options.intervalMs ?? 1000;
  const clock = options.clock ?? (() => new Date());
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await processTimedSessionsOnce(pool, clock);
      await dispatchNotificationDeliveriesOnce(pool, messaging, clock);
    } catch (error) {
      console.error('No se pudo procesar las alertas de tiempo:', error.message);
    } finally { running = false; }
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
