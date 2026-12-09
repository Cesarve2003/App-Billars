import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';
import { findPublication, findPublicationImage } from '../models/publicaciones.js';

const EDITABLE_FIELDS = ['tipo', 'titulo', 'contenido', 'vigente_desde', 'vigente_hasta'];

export async function listFeed(pool, actor, query, clock = () => new Date()) {
  const now = clock();
  const { rows } = await pool.query(`SELECT p.*,u.nombre AS autor,au.nombre AS actualizado_por_nombre
    FROM publicaciones p JOIN usuarios u ON u.id=p.creado_por JOIN usuarios au ON au.id=p.actualizado_por
    WHERE p.establecimiento_id=$1 AND p.estado='PUBLICADA'
      AND p.vigente_desde<=$2 AND p.vigente_hasta>$2
    ORDER BY p.vigente_desde DESC,p.id DESC LIMIT $3 OFFSET $4`,
  [actor.tenantId, now, query.limite + 1, query.offset]);
  return { ...await page(pool, rows, query, now, actor.userId), hora_servidor: now.toISOString() };
}

export async function listPublications(pool, tenantId, query, clock = () => new Date()) {
  const values = [tenantId];
  const conditions = ['p.establecimiento_id=$1'];
  if (query.estado !== 'TODAS') {
    values.push(query.estado);
    conditions.push(`p.estado=$${values.length}`);
  }
  values.push(query.limite + 1, query.offset);
  const { rows } = await pool.query(`SELECT p.*,u.nombre AS autor,au.nombre AS actualizado_por_nombre
    FROM publicaciones p JOIN usuarios u ON u.id=p.creado_por JOIN usuarios au ON au.id=p.actualizado_por
    WHERE ${conditions.join(' AND ')} ORDER BY p.creado_en DESC,p.id DESC
    LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
  const now = clock();
  return { ...await page(pool, rows, query, now, null), hora_servidor: now.toISOString() };
}

export async function registerTournament(pool, { actor, publicationId }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const publication = await findPublication(client, publicationId, actor.tenantId, true);
    const now = clock();
    assert(publication.tipo === 'TORNEO', 409, 'NO_ES_TORNEO',
      'La publicación seleccionada no corresponde a un torneo.');
    assert(publication.estado === 'PUBLICADA' && new Date(publication.vigente_desde) <= now
      && new Date(publication.vigente_hasta) > now, 409, 'TORNEO_NO_VIGENTE',
      'El torneo no está disponible para preinscripciones.');
    const { rows } = await client.query(`SELECT estado,preinscrito_en FROM torneo_preinscripciones
      WHERE publicacion_id=$1 AND usuario_id=$2 FOR UPDATE`, [publicationId, actor.userId]);
    if (rows[0]?.estado === 'ACTIVA') {
      await client.query('COMMIT');
      return { publicacion_id: publicationId, estado: 'ACTIVA',
        preinscrito_en: new Date(rows[0].preinscrito_en).toISOString(), repetida: true };
    }
    if (rows[0]) {
      await client.query(`UPDATE torneo_preinscripciones SET estado='ACTIVA',preinscrito_en=$1,
        actualizado_en=$1,cancelado_en=NULL WHERE publicacion_id=$2 AND usuario_id=$3`,
      [now, publicationId, actor.userId]);
    } else {
      await client.query(`INSERT INTO torneo_preinscripciones
        (publicacion_id,establecimiento_id,usuario_id,estado,preinscrito_en,actualizado_en)
        VALUES ($1,$2,$3,'ACTIVA',$4,$4)`, [publicationId, actor.tenantId, actor.userId, now]);
    }
    await audit(client, actor, 'TORNEO_PREINSCRIPCION_REGISTRADA', publicationId, {
      publicacion_id: publicationId, preinscrito_en: now.toISOString(),
    });
    await enqueueFeedEvent(client, actor.tenantId, publicationId, 'PREINSCRIPCION_REGISTRADA', publication.version, publication.titulo);
    await client.query('COMMIT');
    return { publicacion_id: publicationId, estado: 'ACTIVA', preinscrito_en: now.toISOString(), repetida: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

export async function cancelTournamentRegistration(pool, { actor, publicationId }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const publication = await findPublication(client, publicationId, actor.tenantId, true);
    assert(publication.tipo === 'TORNEO', 409, 'NO_ES_TORNEO',
      'La publicación seleccionada no corresponde a un torneo.');
    const { rows } = await client.query(`SELECT estado FROM torneo_preinscripciones
      WHERE publicacion_id=$1 AND usuario_id=$2 FOR UPDATE`, [publicationId, actor.userId]);
    assert(rows[0]?.estado === 'ACTIVA', 409, 'PREINSCRIPCION_NO_ACTIVA',
      'No existe una preinscripción activa para cancelar.');
    const now = clock();
    await client.query(`UPDATE torneo_preinscripciones SET estado='CANCELADA',actualizado_en=$1,
      cancelado_en=$1 WHERE publicacion_id=$2 AND usuario_id=$3`, [now, publicationId, actor.userId]);
    await audit(client, actor, 'TORNEO_PREINSCRIPCION_CANCELADA', publicationId, {
      publicacion_id: publicationId, cancelado_en: now.toISOString(),
    });
    await enqueueFeedEvent(client, actor.tenantId, publicationId, 'PREINSCRIPCION_CANCELADA', publication.version, publication.titulo);
    await client.query('COMMIT');
    return { publicacion_id: publicationId, estado: 'CANCELADA', cancelado_en: now.toISOString() };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

export async function createPublication(pool, storage, { actor, input, image }, clock = () => new Date()) {
  const client = await pool.connect();
  const publicationId = randomUUID();
  const storageKey = image ? `${randomUUID()}.jpg` : null;
  let stored = false;
  let committed = false;
  let commitAttempted = false;
  try {
    await client.query('BEGIN');
    const now = clock();
    const from = input.vigente_desde ? new Date(input.vigente_desde) : now;
    const until = new Date(input.vigente_hasta);
    assert(until > from, 400, 'VIGENCIA_INVALIDA', 'La fecha final debe ser posterior a la fecha inicial.');
    await client.query(`INSERT INTO publicaciones
      (id,establecimiento_id,tipo,titulo,contenido,imagen_url,imagen_storage_key,imagen_sha256,
       imagen_mime,vigente_desde,vigente_hasta,creado_por,actualizado_por,creado_en,actualizado_en)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,$13,$13)`, [
      publicationId, actor.tenantId, input.tipo, input.titulo, input.contenido,
      image ? `/api/publicaciones/${publicationId}/imagen` : null, storageKey,
      image?.sha256 ?? null, image ? 'image/jpeg' : null, from, until, actor.userId, now,
    ]);
    if (image) {
      await storage.save(storageKey, image.buffer);
      stored = true;
    }
    const publication = snapshot(await findPublication(client, publicationId, actor.tenantId), now);
    await audit(client, actor, 'PUBLICACION_CREADA', publicationId, publication);
    await enqueueFeedEvent(client, actor.tenantId, publicationId, 'CREADA', publication.version, publication.titulo);
    commitAttempted = true;
    await client.query('COMMIT');
    committed = true;
    return publication;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    if (stored && !committed && !commitAttempted) await storage.remove(storageKey).catch(() => {});
    throw error;
  } finally { client.release(); }
}

export async function updatePublication(pool, storage, {
  actor, publicationId, input, image,
}, clock = () => new Date()) {
  const client = await pool.connect();
  const newStorageKey = image ? `${randomUUID()}.jpg` : null;
  let newStored = false;
  let committed = false;
  let commitAttempted = false;
  try {
    await client.query('BEGIN');
    const previous = await findPublication(client, publicationId, actor.tenantId, true);
    assert(previous.estado === 'PUBLICADA', 409, 'PUBLICACION_RETIRADA', 'Una publicación retirada no puede editarse.');
    assert(Number(previous.version) === input.version, 409, 'PUBLICACION_CAMBIO',
      'La publicación cambió. Actualice antes de editar.');
    const changes = EDITABLE_FIELDS.filter((field) => Object.hasOwn(input, field));
    const from = new Date(input.vigente_desde ?? previous.vigente_desde);
    const until = new Date(input.vigente_hasta ?? previous.vigente_hasta);
    assert(until > from, 400, 'VIGENCIA_INVALIDA', 'La fecha final debe ser posterior a la fecha inicial.');
    const assignments = changes.map((field, index) => `${field}=$${index + 1}`);
    const values = changes.map((field) => input[field]);
    if (image) {
      assignments.push(`imagen_url=$${values.length + 1}`, `imagen_storage_key=$${values.length + 2}`,
        `imagen_sha256=$${values.length + 3}`, `imagen_mime='image/jpeg'`);
      values.push(`/api/publicaciones/${publicationId}/imagen`, newStorageKey, image.sha256);
      await storage.save(newStorageKey, image.buffer);
      newStored = true;
    }
    const now = clock();
    values.push(actor.userId, now, publicationId, actor.tenantId);
    await client.query(`UPDATE publicaciones SET ${assignments.join(',')},
      actualizado_por=$${values.length - 3},actualizado_en=$${values.length - 2},version=version+1
      WHERE id=$${values.length - 1} AND establecimiento_id=$${values.length}`, values);
    const publication = snapshot(await findPublication(client, publicationId, actor.tenantId), now);
    await audit(client, actor, 'PUBLICACION_ACTUALIZADA', publicationId, {
      anterior: snapshot(previous, now), nueva: publication, imagen_reemplazada: Boolean(image),
    });
    await enqueueFeedEvent(client, actor.tenantId, publicationId, 'ACTUALIZADA', publication.version, publication.titulo);
    commitAttempted = true;
    await client.query('COMMIT');
    committed = true;
    if (image && previous.imagen_storage_key) await storage.remove(previous.imagen_storage_key).catch(() => {});
    return publication;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    if (newStored && !committed && !commitAttempted) await storage.remove(newStorageKey).catch(() => {});
    throw error;
  } finally { client.release(); }
}

export async function withdrawPublication(pool, { actor, publicationId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const previous = await findPublication(client, publicationId, actor.tenantId, true);
    assert(previous.estado === 'PUBLICADA', 409, 'PUBLICACION_RETIRADA', 'La publicación ya fue retirada.');
    assert(Number(previous.version) === input.version, 409, 'PUBLICACION_CAMBIO',
      'La publicación cambió. Actualice antes de retirarla.');
    const now = clock();
    await client.query(`UPDATE publicaciones SET estado='RETIRADA',retirado_por=$1,motivo_retiro=$2,
      retirado_en=$3,actualizado_por=$1,actualizado_en=$3,version=version+1
      WHERE id=$4 AND establecimiento_id=$5`, [actor.userId, input.motivo, now, publicationId, actor.tenantId]);
    const publication = snapshot(await findPublication(client, publicationId, actor.tenantId), now);
    await audit(client, actor, 'PUBLICACION_RETIRADA', publicationId, {
      motivo: input.motivo, anterior: snapshot(previous, now),
    });
    await enqueueFeedEvent(client, actor.tenantId, publicationId, 'RETIRADA', publication.version, publication.titulo);
    await client.query('COMMIT');
    return publication;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Conexión perdida. */ }
    throw error;
  } finally { client.release(); }
}

export async function readPublicationImage(pool, storage, publicationId, actor) {
  const image = await findPublicationImage(pool, publicationId, actor.tenantId, actor.role);
  try { return { ...image, buffer: await storage.read(image.imagen_storage_key) }; }
  catch (error) {
    if (error.code === 'ENOENT') {
      assert(false, 503, 'IMAGEN_NO_DISPONIBLE', 'La imagen registrada no está disponible.');
    }
    throw error;
  }
}

async function page(pool, rows, query, now, currentUserId) {
  const publications = rows.slice(0, query.limite).map((row) => snapshot(row, now));
  const registrations = await tournamentRegistrations(pool, publications.map((item) => item.id));
  for (const publication of publications) {
    const publicationRegistrations = registrations.get(publication.id) ?? [];
    publication.preinscripciones = publicationRegistrations.map((entry) => ({
      nombre: entry.nombre, foto_url: entry.foto_url, preinscrito_en: entry.preinscrito_en,
    }));
    publication.total_preinscritos = publicationRegistrations.length;
    publication.usuario_preinscrito = Boolean(currentUserId
      && publicationRegistrations.some((entry) => entry.usuario_id === currentUserId));
  }
  return {
    publicaciones: publications,
    paginacion: { limite: query.limite, offset: query.offset, hay_mas: rows.length > query.limite },
  };
}

async function tournamentRegistrations(pool, publicationIds) {
  if (!publicationIds.length) return new Map();
  const { rows } = await pool.query(`SELECT t.publicacion_id,t.usuario_id,u.nombre,u.foto_url,t.preinscrito_en
    FROM torneo_preinscripciones t JOIN usuarios u ON u.id=t.usuario_id
    WHERE t.publicacion_id=ANY($1::uuid[]) AND t.estado='ACTIVA' AND u.activo=TRUE
    ORDER BY t.preinscrito_en,t.usuario_id`, [publicationIds]);
  const result = new Map();
  for (const row of rows) {
    const current = result.get(row.publicacion_id) ?? [];
    current.push({ usuario_id: row.usuario_id, nombre: row.nombre, foto_url: row.foto_url,
      preinscrito_en: new Date(row.preinscrito_en).toISOString() });
    result.set(row.publicacion_id, current);
  }
  return result;
}

function snapshot(row, now = new Date()) {
  return {
    id: row.id, tipo: row.tipo, titulo: row.titulo, contenido: row.contenido,
    imagen_url: row.imagen_url, vigente_desde: new Date(row.vigente_desde).toISOString(),
    vigente_hasta: new Date(row.vigente_hasta).toISOString(), estado: row.estado,
    autor: row.autor, actualizado_por: row.actualizado_por_nombre,
    creado_en: new Date(row.creado_en).toISOString(), actualizado_en: new Date(row.actualizado_en).toISOString(),
    retirado_en: row.retirado_en ? new Date(row.retirado_en).toISOString() : null,
    motivo_retiro: row.motivo_retiro, version: Number(row.version),
    vigente: row.estado === 'PUBLICADA' && new Date(row.vigente_desde) <= now && new Date(row.vigente_hasta) > now,
  };
}

async function audit(client, actor, action, entityId, data) {
  await client.query(`INSERT INTO auditoria (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
    VALUES ($1,$2,$3,$4,$5,$6)`, [randomUUID(), actor.tenantId, actor.userId, action, entityId, JSON.stringify(data)]);
}

async function enqueueFeedEvent(client, tenantId, publicationId, change, version, title) {
  const { rows } = await client.query(`SELECT ue.usuario_id FROM usuarios_establecimientos ue
    JOIN usuarios u ON u.id=ue.usuario_id WHERE ue.establecimiento_id=$1 AND ue.rol='CLIENTE'
      AND ue.activo=TRUE AND u.activo=TRUE`, [tenantId]);
  const id = randomUUID();
  await client.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
    VALUES ($1,$2,'feed:actualizado',$3)`, [id, tenantId, JSON.stringify({
    evento_id: id, publicacion_id: publicationId, cambio: change, version, titulo: title,
    destinatarios_usuario_ids: rows.map((row) => row.usuario_id),
  })]);
}
