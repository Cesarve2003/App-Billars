import { assert } from '../errors.js';

export async function listConnectedClients(pool, getClientSockets, tenantId, clock = () => new Date()) {
  assert(typeof getClientSockets === 'function', 503, 'PRESENCIA_NO_DISPONIBLE',
    'No se pudo consultar las conexiones de la aplicación.');
  const sockets = await getClientSockets(tenantId);
  const now = clock();
  const connections = new Map();
  for (const socket of sockets) {
    const actor = socket.data?.actor;
    if (socket.connected === false || actor?.role !== 'CLIENTE' || actor.tenantId !== tenantId) continue;
    const timestamp = Date.parse(socket.data.conectado_en);
    const since = Number.isFinite(timestamp) ? timestamp : now.getTime();
    const previous = connections.get(actor.userId);
    connections.set(actor.userId, { count: (previous?.count ?? 0) + 1,
      since: Math.min(previous?.since ?? since, since) });
  }
  if (!connections.size) return { usuarios: [], total: 0, consultado_en: now.toISOString() };
  const { rows } = await pool.query(`SELECT u.id,u.nombre,u.foto_url FROM usuarios u
    JOIN usuarios_establecimientos ue ON ue.usuario_id=u.id
    WHERE ue.establecimiento_id=$1 AND ue.rol='CLIENTE' AND ue.activo=TRUE AND u.activo=TRUE
      AND u.id=ANY($2::uuid[]) ORDER BY lower(u.nombre),u.id`, [tenantId, [...connections.keys()]]);
  const users = rows.map((user) => ({ ...user, conectado_desde: new Date(connections.get(user.id).since).toISOString(),
    conexiones: connections.get(user.id).count }));
  return { usuarios: users, total: users.length, consultado_en: now.toISOString() };
}
