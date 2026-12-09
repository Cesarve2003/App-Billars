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
          await enqueuePushNotifications(client, {
            tenantId: session.establecimiento_id,
            tipo: 'TIEMPO_AGOTADO',
            titulo: 'Tu tiempo terminó',
            cuerpo: `La Mesa ${session.numero_mesa} agotó su tiempo programado.`,
            datos: {
              sesion_id: session.id, mesa_id: session.mesa_id, numero_mesa: session.numero_mesa,
              url: '/(app)/mesa',
            },
            tag: `sesion-${session.id}-agotada`,
            claveEvento: `sesion:${session.id}:agotada:${updated.rows[0].version}`,
            usuarioIds: await listSessionPushRecipients(client, session.establecimiento_id, session.id),
            now,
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
      (id,alerta_id,establecimiento_id,dispositivo_id,usuario_id,tipo,proximo_intento_en,creado_en,actualizado_en)
    SELECT gen_random_uuid(),$1,$2,d.id,d.usuario_id,'DOS_MINUTOS',$3,$3,$3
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

// Encola una push para los dispositivos activos de los destinatarios indicados.
// Si usuarioIds es null se usan todos los clientes activos del establecimiento.
// Debe ejecutarse dentro de la misma transacción que el hecho de negocio.
export async function enqueuePushNotifications(client, {
  tenantId, tipo, titulo, cuerpo, datos = {}, tag = null, claveEvento = null,
  usuarioIds = null, now = new Date(),
}) {
  const params = [tenantId, tipo, titulo, cuerpo, JSON.stringify(datos), tag, claveEvento, now];
  let userFilter = '';
  if (usuarioIds !== null) {
    const recipients = [...new Set(usuarioIds)];
    if (!recipients.length) return 0;
    params.push(recipients);
    userFilter = `AND d.usuario_id=ANY($${params.length}::uuid[])`;
  }
  const { rowCount } = await client.query(`INSERT INTO notificaciones_entregas
      (id,establecimiento_id,dispositivo_id,usuario_id,tipo,titulo,cuerpo,datos,tag,clave_evento,
       proximo_intento_en,creado_en,actualizado_en)
    SELECT gen_random_uuid(),$1,d.id,d.usuario_id,$2,$3,$4,$5::jsonb,$6,$7,$8,$8,$8
    FROM dispositivos_notificacion d
    JOIN usuarios_establecimientos ue ON ue.usuario_id=d.usuario_id
      AND ue.establecimiento_id=d.establecimiento_id AND ue.rol='CLIENTE' AND ue.activo=TRUE
    JOIN usuarios u ON u.id=d.usuario_id AND u.activo=TRUE
    WHERE d.establecimiento_id=$1 AND d.activo=TRUE ${userFilter}
    ON CONFLICT DO NOTHING`, params);
  return rowCount ?? 0;
}

export async function listSessionPushRecipients(client, tenantId, sessionId) {
  const { rows } = await client.query(`SELECT DISTINCT usuario_id FROM sesion_jugadores
    WHERE sesion_id=$1 AND establecimiento_id=$2 AND usuario_id IS NOT NULL AND salida_en IS NULL`,
  [sessionId, tenantId]);
  return rows.map((row) => row.usuario_id);
}

// Solo anuncia publicaciones visibles; las programadas esperan a su fecha de inicio.
export async function processPublishedPublicationsOnce(pool, clock = () => new Date(), batchSize = 50) {
  const client = await pool.connect();
  const now = clock();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT id,establecimiento_id,tipo,titulo FROM publicaciones
      WHERE push_anunciada_en IS NULL AND estado='PUBLICADA'
        AND vigente_desde<=$1 AND vigente_hasta>$1
      ORDER BY vigente_desde,id LIMIT $2 FOR UPDATE SKIP LOCKED`, [now, batchSize]);
    for (const publication of rows) {
      const titles = { NOTICIA: 'Nueva noticia', PROMOCION: 'Nueva promoción', TORNEO: 'Nuevo torneo' };
      await enqueuePushNotifications(client, {
        tenantId: publication.establecimiento_id, tipo: 'PUBLICACION_PUBLICADA',
        titulo: titles[publication.tipo] ?? 'Nueva publicación', cuerpo: publication.titulo,
        datos: { publicacion_id: publication.id, tipo_publicacion: publication.tipo, url: '/(app)/feed' },
        tag: `publicacion-${publication.id}`, claveEvento: `publicacion:${publication.id}`, now,
      });
      await client.query('UPDATE publicaciones SET push_anunciada_en=$1 WHERE id=$2', [now, publication.id]);
    }
    await client.query('COMMIT');
    return rows.length;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Sin conexión para revertir. */ }
    throw error;
  } finally { client.release(); }
}

export async function dispatchNotificationDeliveriesOnce(pool, messaging, clock = () => new Date(), batchSize = 50) {
  if (!messaging) return { reclamadas: 0, enviadas: 0, reintentos: 0, fallidas: 0 };
  const now = clock();
  const deliveries = await claimDeliveries(pool, now, batchSize);
  const totals = { reclamadas: deliveries.length, enviadas: 0, reintentos: 0, fallidas: 0 };
  for (const delivery of deliveries) {
    try {
      // El propietario puede cambiar mientras otra entrega del lote espera a FCM.
      const eligible = await pool.query(`SELECT e.id FROM notificaciones_entregas e
        JOIN dispositivos_notificacion d ON d.id=e.dispositivo_id
          AND d.usuario_id=e.usuario_id AND d.establecimiento_id=e.establecimiento_id AND d.activo=TRUE
        JOIN usuarios_establecimientos ue ON ue.usuario_id=e.usuario_id
          AND ue.establecimiento_id=e.establecimiento_id AND ue.rol='CLIENTE' AND ue.activo=TRUE
        JOIN usuarios u ON u.id=e.usuario_id AND u.activo=TRUE
        WHERE e.id=$1 AND e.estado='ENVIANDO' AND d.token=$2`, [delivery.id, delivery.token]);
      if (!eligible.rows[0]) {
        await pool.query(`UPDATE notificaciones_entregas SET estado='FALLIDA',bloqueo_hasta=NULL,
          actualizado_en=$1,ultimo_error_codigo='DESTINATARIO_NO_VIGENTE',
          ultimo_error_mensaje='La identidad o el dispositivo dejaron de estar activos antes del envío.'
          WHERE id=$2 AND estado='ENVIANDO'`, [clock(), delivery.id]);
        totals.fallidas += 1;
        continue;
      }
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
    await client.query(`UPDATE notificaciones_entregas e SET estado='FALLIDA',actualizado_en=$1,
      bloqueo_hasta=NULL,ultimo_error_codigo='PUBLICACION_NO_VIGENTE',
      ultimo_error_mensaje='La publicación fue retirada o dejó de estar vigente.'
      WHERE e.tipo='PUBLICACION_PUBLICADA' AND e.estado IN ('PENDIENTE','REINTENTO')
        AND NOT EXISTS (SELECT 1 FROM publicaciones p
          WHERE p.id::text=e.datos->>'publicacion_id' AND p.establecimiento_id=e.establecimiento_id
            AND p.estado='PUBLICADA' AND p.vigente_desde<=$1 AND p.vigente_hasta>$1)`, [now]);
    const { rows } = await client.query(`SELECT e.id,e.intentos,e.tipo,e.titulo,e.cuerpo,e.datos,e.tag,
        e.alerta_id,e.usuario_id,e.establecimiento_id,d.token,a.sesion_id,a.numero_mesa,a.segundos_restantes
      FROM notificaciones_entregas e
      JOIN dispositivos_notificacion d ON d.id=e.dispositivo_id
        AND d.usuario_id=e.usuario_id AND d.establecimiento_id=e.establecimiento_id
      JOIN usuarios_establecimientos ue ON ue.usuario_id=e.usuario_id
        AND ue.establecimiento_id=e.establecimiento_id AND ue.rol='CLIENTE' AND ue.activo=TRUE
      JOIN usuarios u ON u.id=e.usuario_id AND u.activo=TRUE
      LEFT JOIN alertas_sesion a ON a.id=e.alerta_id AND a.establecimiento_id=e.establecimiento_id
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
  const recipient = { destinatario_usuario_id: delivery.usuario_id, establecimiento_id: delivery.establecimiento_id };
  if (delivery.tipo === 'DOS_MINUTOS') {
    return {
      token: delivery.token,
      notification: {
        title: 'Quedan 2 minutos',
        body: `La sesión de la Mesa ${delivery.numero_mesa} está por terminar.`,
      },
      data: {
        ...recipient,
        tipo: 'DOS_MINUTOS', alerta_id: delivery.alerta_id, sesion_id: delivery.sesion_id,
        numero_mesa: String(delivery.numero_mesa), segundos_restantes: String(delivery.segundos_restantes),
        url: '/(app)/mesa',
      },
      android: {
        priority: 'high', collapseKey: `sesion-${delivery.sesion_id}-dos-minutos`,
        notification: { channelId: 'tiempo-mesa-v2', sound: 'default', color: '#F5C451',
          tag: `sesion-${delivery.sesion_id}-dos-minutos` },
      },
    };
  }
  const tag = delivery.tag ?? `evento-${delivery.id}`;
  return {
    token: delivery.token,
    notification: {
      title: delivery.titulo ?? 'App Billars',
      body: delivery.cuerpo ?? 'Tienes una novedad en tu mesa.',
    },
    data: { ...normalizePushData(delivery.datos), ...recipient, tipo: delivery.tipo, notificacion_id: delivery.id },
    android: {
      priority: 'high',
      notification: { channelId: 'avisos-v1', sound: 'default', tag,
        color: delivery.tipo === 'PAGO_REGISTRADO' ? '#67D391'
          : delivery.tipo === 'TIEMPO_AGOTADO' ? '#FF817C' : '#F5C451' },
    },
  };
}

function normalizePushData(data) {
  const value = typeof data === 'string' ? JSON.parse(data) : data;
  return Object.fromEntries(Object.entries(value ?? {})
    .filter(([, item]) => item !== null && item !== undefined)
    .map(([key, item]) => [key, typeof item === 'string' ? item : JSON.stringify(item)]));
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
      await processPublishedPublicationsOnce(pool, clock);
      await dispatchNotificationDeliveriesOnce(pool, messaging, clock);
    } catch (error) {
      console.error('No se pudo procesar las notificaciones:', error.message);
    } finally { running = false; }
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
