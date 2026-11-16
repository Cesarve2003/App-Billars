import { assert } from '../errors.js';

export async function findSession(client, sessionId, tenantId, lock = false) {
  const { rows } = await client.query(`
    SELECT s.*, m.numero AS numero_mesa, m.nombre AS nombre_mesa, m.estado AS estado_mesa,
      COALESCE((SELECT SUM(EXTRACT(EPOCH FROM (p.fin_en-p.inicio_en)))::int
        FROM sesion_pausas p WHERE p.sesion_id=s.id AND p.establecimiento_id=s.establecimiento_id
          AND p.fin_en IS NOT NULL),0) AS segundos_pausados,
      (SELECT p.inicio_en FROM sesion_pausas p
        WHERE p.sesion_id=s.id AND p.establecimiento_id=s.establecimiento_id AND p.fin_en IS NULL
        LIMIT 1) AS pausa_actual_en
    FROM sesiones_juego s JOIN mesas m ON m.id = s.mesa_id AND m.establecimiento_id = s.establecimiento_id
    WHERE s.id = $1 AND s.establecimiento_id = $2 ${lock ? 'FOR UPDATE OF s, m' : ''}
  `, [sessionId, tenantId]);
  assert(rows[0], 404, 'SESION_NO_ENCONTRADA', 'La sesión no existe en este local.');
  const { rows: segments } = await client.query(`SELECT id,modalidad,inicio_en,fin_en,
    duracion_programada_segundos,tarifa_hora_centavos,motivo
    FROM sesion_segmentos_tiempo WHERE sesion_id=$1 AND establecimiento_id=$2
    ORDER BY inicio_en,id`, [sessionId, tenantId]);
  const { rows: pauses } = await client.query(`SELECT id,inicio_en,fin_en
    FROM sesion_pausas WHERE sesion_id=$1 AND establecimiento_id=$2 ORDER BY inicio_en,id`,
  [sessionId, tenantId]);
  return { ...rows[0], segmentos_tiempo: segments, pausas: pauses };
}

export async function findConsumptions(client, sessionId, tenantId) {
  const { rows } = await client.query(`
    SELECT d.*, EXISTS (
      SELECT 1 FROM kardex_movimientos k WHERE k.consumo_id = d.id
        AND k.establecimiento_id = d.establecimiento_id AND k.tipo = 'SALIDA_POS'
        AND k.cantidad = -d.cantidad
    ) AS inventario_registrado
    FROM detalle_consumos d WHERE d.sesion_id = $1 AND d.establecimiento_id = $2
      AND NOT EXISTS (SELECT 1 FROM consumo_anulaciones a
        WHERE a.consumo_id=d.id AND a.sesion_id=d.sesion_id AND a.establecimiento_id=d.establecimiento_id)
    ORDER BY d.creado_en, d.id
  `, [sessionId, tenantId]);
  return rows;
}
