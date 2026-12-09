import { randomUUID } from 'node:crypto';

export async function registerNotificationDevice(pool, { actor, input }, clock = () => new Date()) {
  const now = clock();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const previous = await client.query(`SELECT id,establecimiento_id,usuario_id
      FROM dispositivos_notificacion WHERE token=$1 FOR UPDATE`, [input.token]);
    const changedOwner = previous.rows[0] && (previous.rows[0].establecimiento_id !== actor.tenantId
      || previous.rows[0].usuario_id !== actor.userId);
    if (changedOwner) {
      await client.query(`UPDATE notificaciones_entregas SET estado='FALLIDA',bloqueo_hasta=NULL,
        actualizado_en=$1,ultimo_error_codigo='DISPOSITIVO_REASIGNADO',
        ultimo_error_mensaje='El token fue registrado por otra identidad autenticada.'
        WHERE dispositivo_id=$2 AND estado IN ('PENDIENTE','REINTENTO')`, [now, previous.rows[0].id]);
    }
    const { rows } = await client.query(`INSERT INTO dispositivos_notificacion
        (id,establecimiento_id,usuario_id,proveedor,plataforma,token,dispositivo_id,app_version,
         activo,registrado_en,actualizado_en,desactivado_en,ultimo_error_codigo,ultimo_error_en)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$9,NULL,NULL,NULL)
      ON CONFLICT (token) DO UPDATE SET establecimiento_id=EXCLUDED.establecimiento_id,
        usuario_id=EXCLUDED.usuario_id,proveedor=EXCLUDED.proveedor,plataforma=EXCLUDED.plataforma,
        dispositivo_id=EXCLUDED.dispositivo_id,app_version=EXCLUDED.app_version,activo=TRUE,
        actualizado_en=EXCLUDED.actualizado_en,desactivado_en=NULL,ultimo_error_codigo=NULL,ultimo_error_en=NULL
      RETURNING id,proveedor,plataforma,activo,actualizado_en`, [
      randomUUID(), actor.tenantId, actor.userId, input.proveedor, input.plataforma, input.token,
      input.dispositivo_id ?? null, input.app_version ?? null, now,
    ]);
    await client.query('COMMIT');
    return deviceSnapshot(rows[0]);
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Sin conexión para revertir. */ }
    throw error;
  } finally { client.release(); }
}

export async function deactivateNotificationDevice(pool, { actor, token }, clock = () => new Date()) {
  const now = clock();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await deactivateDevice(client, actor, token, now);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Sin conexión para revertir. */ }
    throw error;
  } finally { client.release(); }
}

// También se utiliza dentro del cierre autenticado con refresh token, aunque el JWT haya vencido.
export async function deactivateDevice(client, actor, token, now) {
  const { rows } = await client.query(`UPDATE dispositivos_notificacion
    SET activo=FALSE,desactivado_en=$1,actualizado_en=$1
    WHERE establecimiento_id=$2 AND usuario_id=$3 AND token=$4
    RETURNING id,proveedor,plataforma,activo,actualizado_en`, [now, actor.tenantId, actor.userId, token]);
  if (rows[0]) {
    await client.query(`UPDATE notificaciones_entregas SET estado='FALLIDA',bloqueo_hasta=NULL,
      actualizado_en=$1,ultimo_error_codigo='DISPOSITIVO_DESACTIVADO',
      ultimo_error_mensaje='El cliente cerró sesión o desactivó este dispositivo.'
      WHERE dispositivo_id=$2 AND estado IN ('PENDIENTE','REINTENTO')`, [now, rows[0].id]);
  }
  return rows[0] ? deviceSnapshot(rows[0]) : { id: null, activo: false };
}

export async function listPendingPosAlerts(pool, tenantId) {
  const { rows } = await pool.query(`SELECT a.id,a.sesion_id,a.numero_mesa,a.segundos_restantes,a.creado_en
    FROM alertas_sesion a JOIN sesiones_juego s
      ON s.id=a.sesion_id AND s.establecimiento_id=a.establecimiento_id
    WHERE a.establecimiento_id=$1 AND a.reconocido_pos_en IS NULL
      AND s.estado IN ('ACTIVA','PAUSADA','AGOTADA','POR_COBRAR')
    ORDER BY a.creado_en,a.id`, [tenantId]);
  return rows.map(alertSnapshot);
}

export async function acknowledgePosAlert(pool, { actor, alertId }, clock = () => new Date()) {
  const { rows } = await pool.query(`UPDATE alertas_sesion SET reconocido_pos_por=$1,reconocido_pos_en=$2
    WHERE id=$3 AND establecimiento_id=$4 AND reconocido_pos_en IS NULL
    RETURNING id,sesion_id,numero_mesa,segundos_restantes,creado_en`,
  [actor.userId, clock(), alertId, actor.tenantId]);
  if (rows[0]) return alertSnapshot(rows[0]);
  const existing = await pool.query(`SELECT id,sesion_id,numero_mesa,segundos_restantes,creado_en
    FROM alertas_sesion WHERE id=$1 AND establecimiento_id=$2`, [alertId, actor.tenantId]);
  return existing.rows[0] ? alertSnapshot(existing.rows[0]) : null;
}

function deviceSnapshot(row) {
  return { id: row.id, proveedor: row.proveedor, plataforma: row.plataforma, activo: row.activo,
    actualizado_en: new Date(row.actualizado_en).toISOString() };
}

function alertSnapshot(row) {
  return { id: row.id, sesion_id: row.sesion_id, numero_mesa: Number(row.numero_mesa),
    segundos_restantes: Number(row.segundos_restantes), creado_en: new Date(row.creado_en).toISOString() };
}
