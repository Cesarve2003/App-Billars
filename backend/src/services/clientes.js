import { findConsumptions, findSession } from '../models/cuentas.js';
import { assert } from '../errors.js';
import { accountSnapshot, readSessionPayments } from './cuentas.js';

const OPEN_STATES = ['ACTIVA', 'PAUSADA', 'AGOTADA', 'POR_COBRAR'];

export async function listRegisteredClients(pool, tenantId, { busqueda, limite }) {
  const { rows } = await pool.query(`SELECT u.id,u.nombre,u.correo,u.foto_url,
      ocupacion.sesion_id,ocupacion.numero_mesa,
      (ocupacion.sesion_id IS NULL) AS disponible
    FROM usuarios_establecimientos ue
    JOIN usuarios u ON u.id=ue.usuario_id
    LEFT JOIN LATERAL (
      SELECT s.id AS sesion_id,m.numero AS numero_mesa
      FROM sesion_jugadores j
      JOIN sesiones_juego s ON s.id=j.sesion_id AND s.establecimiento_id=j.establecimiento_id
      JOIN mesas m ON m.id=s.mesa_id AND m.establecimiento_id=s.establecimiento_id
      WHERE j.usuario_id=u.id AND j.establecimiento_id=ue.establecimiento_id
        AND s.estado=ANY($4::text[]) AND (j.salida_en IS NULL OR s.estado='POR_COBRAR')
      ORDER BY s.hora_inicio DESC LIMIT 1
    ) ocupacion ON TRUE
    WHERE ue.establecimiento_id=$1 AND ue.rol='CLIENTE' AND ue.activo=TRUE
      AND u.activo=TRUE AND u.firebase_uid IS NOT NULL
      AND ($2='' OR strpos(lower(COALESCE(u.nombre,'')),lower($2))>0
        OR strpos(lower(COALESCE(u.correo,'')),lower($2))>0)
    ORDER BY disponible DESC,u.nombre,u.correo
    LIMIT $3`, [tenantId, busqueda, limite, OPEN_STATES]);
  return rows;
}

export async function assertAssignableClient(client, tenantId, userId, currentSessionId) {
  const { rows } = await client.query(`SELECT u.id,u.nombre,u.correo FROM usuarios u
    JOIN usuarios_establecimientos ue ON ue.usuario_id=u.id
    WHERE u.id=$1 AND ue.establecimiento_id=$2 AND ue.rol='CLIENTE'
      AND u.activo=TRUE AND ue.activo=TRUE`, [userId, tenantId]);
  assert(rows[0], 404, 'CLIENTE_NO_ENCONTRADO', 'El cliente no está activo en este establecimiento.');
  const occupied = await client.query(`SELECT s.id,m.numero FROM sesion_jugadores j
    JOIN sesiones_juego s ON s.id=j.sesion_id AND s.establecimiento_id=j.establecimiento_id
    JOIN mesas m ON m.id=s.mesa_id AND m.establecimiento_id=s.establecimiento_id
    WHERE j.usuario_id=$1 AND j.establecimiento_id=$2 AND s.id<>$3
      AND s.estado=ANY($4::text[]) AND (j.salida_en IS NULL OR s.estado='POR_COBRAR')
    LIMIT 1`, [userId, tenantId, currentSessionId, OPEN_STATES]);
  assert(!occupied.rows[0], 409, 'CLIENTE_EN_OTRA_MESA',
    `El cliente ya está vinculado a la Mesa ${occupied.rows[0]?.numero ?? ''}.`);
  return rows[0];
}

export async function getCurrentClientTable(pool, actor, clock = () => new Date()) {
  const { rows } = await pool.query(`SELECT j.id AS jugador_id,j.alias,j.entrada_en,j.salida_en,s.id AS sesion_id
    FROM sesion_jugadores j
    JOIN sesiones_juego s ON s.id=j.sesion_id AND s.establecimiento_id=j.establecimiento_id
    WHERE j.usuario_id=$1 AND j.establecimiento_id=$2 AND s.estado=ANY($3::text[])
      AND (j.salida_en IS NULL OR s.estado='POR_COBRAR')
    ORDER BY CASE WHEN j.salida_en IS NULL THEN 0 ELSE 1 END,s.hora_inicio DESC,j.entrada_en DESC
    LIMIT 1`, [actor.userId, actor.tenantId, OPEN_STATES]);
  const linked = rows[0];
  if (!linked) return { sesion: null, jugador: null, jugadores: [] };

  const session = await findSession(pool, linked.sesion_id, actor.tenantId);
  const consumptions = await findConsumptions(pool, linked.sesion_id, actor.tenantId);
  const { rows: players } = await pool.query(`SELECT id,alias,entrada_en,salida_en,
      usuario_id=$1 AS es_usuario_actual
    FROM sesion_jugadores WHERE sesion_id=$2 AND establecimiento_id=$3
    ORDER BY entrada_en,id`, [actor.userId, linked.sesion_id, actor.tenantId]);
  const payments = await readSessionPayments(pool, linked.sesion_id, actor.tenantId);
  const { tiempo_ajustado_por: _adjustedBy, ...publicAccount } = accountSnapshot(session, consumptions, clock());
  return {
    sesion: { ...publicAccount, pagos: payments },
    jugador: {
      id: linked.jugador_id, alias: linked.alias,
      entrada_en: linked.entrada_en, salida_en: linked.salida_en,
    },
    jugadores: players,
  };
}
