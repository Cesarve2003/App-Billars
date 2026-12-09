import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';

const RETENTION_DAYS = 90;

export async function listChatMessages(pool, actor, query, clock = () => new Date()) {
  const includeModeration = actor.role === 'ADMIN';
  const now = clock();
  await purgeExpiredChat(pool, actor.tenantId, now);
  const values = [actor.tenantId, now, query.limite + 1, query.offset];
  const { rows } = await pool.query(`SELECT m.id,m.usuario_id,m.contenido,m.estado,m.fijado,m.creado_en,m.retirado_en,
        m.motivo_retiro,u.nombre,u.foto_url,
        (SELECT count(*)::int FROM chat_reportes r
          WHERE r.mensaje_id=m.id AND r.estado='PENDIENTE') AS reportes_pendientes
      FROM chat_mensajes m JOIN usuarios u ON u.id=m.usuario_id
      WHERE m.establecimiento_id=$1 AND m.creado_en >= $2::timestamptz - INTERVAL '${RETENTION_DAYS} days'
        AND ($5::boolean OR m.estado='PUBLICADO')
       ORDER BY m.fijado DESC,m.creado_en DESC,m.id DESC LIMIT $3 OFFSET $4`, [...values, includeModeration]);
  // Retirar el centinela de paginación antes de ordenar; de lo contrario se perdía el mensaje más reciente.
  const messages = rows.slice(0, query.limite).sort((a, b) => Number(b.fijado) - Number(a.fijado)
    || new Date(a.creado_en) - new Date(b.creado_en) || a.id.localeCompare(b.id));
  return {
    mensajes: messages.map((row) => messageSnapshot(row, actor, includeModeration)),
    paginacion: { limite: query.limite, offset: query.offset, hay_mas: rows.length > query.limite },
  };
}

async function purgeExpiredChat(pool, tenantId, now) {
  await pool.query(`DELETE FROM chat_mensajes m WHERE m.establecimiento_id=$1
    AND m.creado_en < $2::timestamptz - INTERVAL '${RETENTION_DAYS} days'
    AND NOT EXISTS (SELECT 1 FROM chat_reportes r WHERE r.mensaje_id=m.id AND r.estado='PENDIENTE')`,
  [tenantId, now]);
}

export async function createChatMessage(pool, { actor, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const now = clock();
    const silence = await client.query(`SELECT silenciado_hasta FROM chat_silencios
      WHERE establecimiento_id=$1 AND usuario_id=$2 AND silenciado_hasta>$3`,
    [actor.tenantId, actor.userId, now]);
    assert(!silence.rows[0], 403, 'CHAT_SILENCIADO', `No puede escribir hasta ${silence.rows[0]?.silenciado_hasta ?? ''}.`);
    const recent = await client.query(`SELECT count(*)::int AS total FROM chat_mensajes
      WHERE establecimiento_id=$1 AND usuario_id=$2 AND creado_en>$3::timestamptz - INTERVAL '1 minute'`,
    [actor.tenantId, actor.userId, now]);
    assert(recent.rows[0].total < 8, 429, 'CHAT_FRECUENCIA_EXCEDIDA',
      'Espere un momento antes de enviar más mensajes.');
    const id = randomUUID();
    await client.query(`INSERT INTO chat_mensajes
      (id,establecimiento_id,usuario_id,contenido,creado_en) VALUES ($1,$2,$3,$4,$5)`,
    [id, actor.tenantId, actor.userId, input.contenido, now]);
    const message = await findMessage(client, actor.tenantId, id);
    await enqueueChatEvent(client, actor.tenantId, id, 'MENSAJE_CREADO');
    await client.query('COMMIT');
    return messageSnapshot(message, actor, actor.role === 'ADMIN');
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

export async function reportChatMessage(pool, { actor, messageId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const now = clock();
    const message = await findMessage(client, actor.tenantId, messageId, true);
    assert(message.estado === 'PUBLICADO', 409, 'MENSAJE_RETIRADO', 'El mensaje ya no está disponible.');
    assert(new Date(message.creado_en).getTime() >= now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000,
      409, 'MENSAJE_FUERA_RETENCION', 'El mensaje ya no está dentro del período de retención.');
    assert(message.usuario_id !== actor.userId, 409, 'REPORTE_PROPIO', 'No puede reportar su propio mensaje.');
    const previous = await client.query(`SELECT id FROM chat_reportes
      WHERE mensaje_id=$1 AND reportado_por=$2 AND estado='PENDIENTE' FOR UPDATE`, [messageId, actor.userId]);
    if (previous.rows[0]) {
      await client.query('COMMIT');
      return { id: previous.rows[0].id, estado: 'PENDIENTE', repetido: true };
    }
    const id = randomUUID();
    await client.query(`INSERT INTO chat_reportes
      (id,establecimiento_id,mensaje_id,reportado_por,motivo,creado_en)
      VALUES ($1,$2,$3,$4,$5,$6)`, [id, actor.tenantId, messageId, actor.userId, input.motivo, now]);
    await enqueueModerationEvent(client, actor.tenantId, messageId, 'MENSAJE_REPORTADO');
    await client.query('COMMIT');
    return { id, estado: 'PENDIENTE', repetido: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

export async function pinChatMessage(pool, { actor, messageId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const previous = await findMessage(client, actor.tenantId, messageId, true);
    assert(previous.estado === 'PUBLICADO', 409, 'MENSAJE_RETIRADO', 'No se puede fijar un mensaje retirado.');
    const now = clock();
    await client.query(`UPDATE chat_mensajes SET fijado=$1,fijado_por=$2,fijado_en=$3
      WHERE id=$4 AND establecimiento_id=$5`, [input.fijado, input.fijado ? actor.userId : null,
      input.fijado ? now : null, messageId, actor.tenantId]);
    await audit(client, actor, input.fijado ? 'CHAT_MENSAJE_FIJADO' : 'CHAT_MENSAJE_DESFIJADO', messageId, {
      mensaje_id: messageId,
    });
    await enqueueChatEvent(client, actor.tenantId, messageId, input.fijado ? 'MENSAJE_FIJADO' : 'MENSAJE_DESFIJADO');
    const message = await findMessage(client, actor.tenantId, messageId);
    await client.query('COMMIT');
    return messageSnapshot(message, actor, true);
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

export async function withdrawChatMessage(pool, { actor, messageId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const previous = await findMessage(client, actor.tenantId, messageId, true);
    assert(previous.estado === 'PUBLICADO', 409, 'MENSAJE_RETIRADO', 'El mensaje ya fue retirado.');
    const now = clock();
    await client.query(`UPDATE chat_mensajes SET estado='RETIRADO',fijado=FALSE,fijado_por=NULL,fijado_en=NULL,
      retirado_por=$1,retirado_en=$2,motivo_retiro=$3 WHERE id=$4 AND establecimiento_id=$5`,
    [actor.userId, now, input.motivo, messageId, actor.tenantId]);
    await audit(client, actor, 'CHAT_MENSAJE_RETIRADO', messageId, {
      mensaje_id: messageId, usuario_id: previous.usuario_id, motivo: input.motivo,
    });
    await enqueueChatEvent(client, actor.tenantId, messageId, 'MENSAJE_RETIRADO');
    const message = await findMessage(client, actor.tenantId, messageId);
    await client.query('COMMIT');
    return messageSnapshot(message, actor, true);
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

export async function silenceChatUser(pool, { actor, userId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const membership = await client.query(`SELECT ue.rol,u.nombre FROM usuarios_establecimientos ue
      JOIN usuarios u ON u.id=ue.usuario_id WHERE ue.establecimiento_id=$1 AND ue.usuario_id=$2
        AND ue.rol='CLIENTE' AND ue.activo=TRUE AND u.activo=TRUE FOR UPDATE OF ue`,
    [actor.tenantId, userId]);
    assert(membership.rows[0], 404, 'CLIENTE_NO_ENCONTRADO', 'El cliente no existe en este establecimiento.');
    const now = clock();
    const until = new Date(now.getTime() + input.duracion_horas * 60 * 60 * 1000);
    await client.query(`INSERT INTO chat_silencios
      (establecimiento_id,usuario_id,silenciado_por,motivo,silenciado_desde,silenciado_hasta,actualizado_en)
      VALUES ($1,$2,$3,$4,$5,$6,$5)
      ON CONFLICT (establecimiento_id,usuario_id) DO UPDATE SET silenciado_por=EXCLUDED.silenciado_por,
        motivo=EXCLUDED.motivo,silenciado_desde=EXCLUDED.silenciado_desde,
        silenciado_hasta=EXCLUDED.silenciado_hasta,actualizado_en=EXCLUDED.actualizado_en`,
    [actor.tenantId, userId, actor.userId, input.motivo, now, until]);
    await audit(client, actor, 'CHAT_USUARIO_SILENCIADO', userId, {
      usuario_id: userId, motivo: input.motivo, silenciado_hasta: until.toISOString(),
    });
    await enqueueChatEvent(client, actor.tenantId, null, 'USUARIO_SILENCIADO', [userId]);
    await client.query('COMMIT');
    return { usuario_id: userId, nombre: membership.rows[0].nombre, motivo: input.motivo,
      silenciado_hasta: until.toISOString() };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

export async function unsilenceChatUser(pool, { actor, userId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const removed = await client.query(`DELETE FROM chat_silencios
      WHERE establecimiento_id=$1 AND usuario_id=$2 RETURNING usuario_id`, [actor.tenantId, userId]);
    assert(removed.rows[0], 404, 'SILENCIO_NO_ENCONTRADO', 'El cliente no tiene un silencio registrado.');
    await audit(client, actor, 'CHAT_USUARIO_HABILITADO', userId, { usuario_id: userId });
    await enqueueChatEvent(client, actor.tenantId, null, 'USUARIO_HABILITADO', [userId]);
    await client.query('COMMIT');
    return { usuario_id: userId, silenciado: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

export async function listChatReports(pool, tenantId, query) {
  const values = [tenantId];
  const condition = query.estado === 'TODOS' ? '' : `AND r.estado=$${values.push(query.estado)}`;
  values.push(query.limite + 1, query.offset);
  const { rows } = await pool.query(`SELECT r.id,r.mensaje_id,r.motivo,r.estado,r.creado_en,
      r.resuelto_en,r.nota_resolucion,reporter.nombre AS reportado_por_nombre,
      autor.nombre AS autor_nombre,m.contenido,m.estado AS mensaje_estado,m.usuario_id AS autor_id
    FROM chat_reportes r JOIN chat_mensajes m ON m.id=r.mensaje_id
    JOIN usuarios reporter ON reporter.id=r.reportado_por JOIN usuarios autor ON autor.id=m.usuario_id
    WHERE r.establecimiento_id=$1 ${condition} ORDER BY r.creado_en DESC,r.id DESC
    LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
  return { reportes: rows.slice(0, query.limite).map(reportSnapshot),
    paginacion: { limite: query.limite, offset: query.offset, hay_mas: rows.length > query.limite } };
}

export async function resolveChatReport(pool, { actor, reportId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT * FROM chat_reportes
      WHERE id=$1 AND establecimiento_id=$2 FOR UPDATE`, [reportId, actor.tenantId]);
    assert(rows[0], 404, 'REPORTE_NO_ENCONTRADO', 'El reporte no existe en este establecimiento.');
    assert(rows[0].estado === 'PENDIENTE', 409, 'REPORTE_RESUELTO', 'El reporte ya fue resuelto.');
    const now = clock();
    await client.query(`UPDATE chat_reportes SET estado=$1,resuelto_por=$2,resuelto_en=$3,nota_resolucion=$4
      WHERE id=$5 AND establecimiento_id=$6`, [input.estado, actor.userId, now, input.nota,
      reportId, actor.tenantId]);
    await audit(client, actor, 'CHAT_REPORTE_RESUELTO', reportId, {
      reporte_id: reportId, estado: input.estado, nota: input.nota,
    });
    await enqueueModerationEvent(client, actor.tenantId, rows[0].mensaje_id, 'REPORTE_RESUELTO');
    await client.query('COMMIT');
    return { id: reportId, estado: input.estado, nota_resolucion: input.nota, resuelto_en: now.toISOString() };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

async function findMessage(client, tenantId, messageId, lock = false) {
  const { rows } = await client.query(`SELECT m.*,u.nombre,u.foto_url,
      (SELECT count(*)::int FROM chat_reportes r WHERE r.mensaje_id=m.id AND r.estado='PENDIENTE') AS reportes_pendientes
    FROM chat_mensajes m JOIN usuarios u ON u.id=m.usuario_id
    WHERE m.id=$1 AND m.establecimiento_id=$2 ${lock ? 'FOR UPDATE OF m' : ''}`, [messageId, tenantId]);
  assert(rows[0], 404, 'MENSAJE_NO_ENCONTRADO', 'El mensaje no existe en este establecimiento.');
  return rows[0];
}

function messageSnapshot(row, actor, includeModeration) {
  return {
    id: row.id, contenido: row.contenido, estado: row.estado, fijado: row.fijado,
    creado_en: new Date(row.creado_en).toISOString(), autor: { nombre: row.nombre, foto_url: row.foto_url },
    es_propio: row.usuario_id === actor.userId,
    ...(includeModeration ? { autor_id: row.usuario_id, reportes_pendientes: Number(row.reportes_pendientes ?? 0),
      retirado_en: row.retirado_en ? new Date(row.retirado_en).toISOString() : null,
      motivo_retiro: row.motivo_retiro } : {}),
  };
}

function reportSnapshot(row) {
  return { id: row.id, mensaje_id: row.mensaje_id, motivo: row.motivo, estado: row.estado,
    creado_en: new Date(row.creado_en).toISOString(), reportado_por: row.reportado_por_nombre,
    autor_id: row.autor_id, autor: row.autor_nombre, contenido: row.contenido,
    mensaje_estado: row.mensaje_estado, resuelto_en: row.resuelto_en ? new Date(row.resuelto_en).toISOString() : null,
    nota_resolucion: row.nota_resolucion };
}

async function audit(client, actor, action, entityId, data) {
  await client.query(`INSERT INTO auditoria (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
    VALUES ($1,$2,$3,$4,$5,$6)`, [randomUUID(), actor.tenantId, actor.userId, action, entityId, JSON.stringify(data)]);
}

async function enqueueChatEvent(client, tenantId, messageId, change, extraRecipients = []) {
  const { rows } = await client.query(`SELECT ue.usuario_id FROM usuarios_establecimientos ue
    JOIN usuarios u ON u.id=ue.usuario_id WHERE ue.establecimiento_id=$1 AND ue.rol='CLIENTE'
      AND ue.activo=TRUE AND u.activo=TRUE`, [tenantId]);
  const id = randomUUID();
  await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
    VALUES ($1,$2,'chat:actualizado',$3)`, [id, tenantId, JSON.stringify({ evento_id: id,
    mensaje_id: messageId, cambio: change,
    destinatarios_usuario_ids: [...new Set([...rows.map((row) => row.usuario_id), ...extraRecipients])],
  })]);
}

async function enqueueModerationEvent(client, tenantId, messageId, change) {
  const id = randomUUID();
  await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
    VALUES ($1,$2,'chat:moderacion',$3)`, [id, tenantId,
    JSON.stringify({ evento_id: id, mensaje_id: messageId, cambio: change })]);
}
