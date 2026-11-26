import { assert } from '../errors.js';

export async function findPublication(client, publicationId, tenantId, lock = false) {
  const { rows } = await client.query(`SELECT p.*,u.nombre AS autor,au.nombre AS actualizado_por_nombre
    FROM publicaciones p
    JOIN usuarios u ON u.id=p.creado_por
    JOIN usuarios au ON au.id=p.actualizado_por
    WHERE p.id=$1 AND p.establecimiento_id=$2 ${lock ? 'FOR UPDATE OF p' : ''}`,
  [publicationId, tenantId]);
  assert(rows[0], 404, 'PUBLICACION_NO_ENCONTRADA', 'La publicación no existe en este establecimiento.');
  return rows[0];
}

export async function findPublicationImage(pool, publicationId, tenantId, role) {
  const { rows } = await pool.query(`SELECT id,imagen_storage_key,imagen_mime FROM publicaciones
    WHERE id=$1 AND establecimiento_id=$2 AND imagen_storage_key IS NOT NULL
      AND ($3<>'CLIENTE' OR (estado='PUBLICADA' AND vigente_desde<=NOW() AND vigente_hasta>NOW()))`,
  [publicationId, tenantId, role]);
  assert(rows[0], 404, 'IMAGEN_NO_ENCONTRADA', 'La publicación no tiene una imagen disponible.');
  return rows[0];
}
