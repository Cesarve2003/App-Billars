import jwt from 'jsonwebtoken';
import { clientPresenceRoom, notifyClientPresence } from './presencia.js';

export function configureSockets(io, pool, jwtConfig) {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const claims = jwt.verify(token, jwtConfig.secret, {
        issuer: jwtConfig.issuer,
        audience: jwtConfig.audience,
        algorithms: ['HS256'],
      });
      const { rows } = await pool.query(`SELECT ue.rol FROM usuarios_establecimientos ue
        JOIN usuarios u ON u.id=ue.usuario_id
        WHERE ue.usuario_id=$1 AND ue.establecimiento_id=$2 AND ue.rol=$3
          AND ue.rol IN ('ADMIN','CAJERO','CLIENTE') AND ue.activo=TRUE AND u.activo=TRUE
          AND u.requiere_cambio_password=FALSE`,
      [claims.sub, claims.establecimiento_id, claims.rol]);
      if (!rows[0]) throw new Error('Acceso revocado.');
      socket.data.actor = { userId: claims.sub, tenantId: claims.establecimiento_id, role: rows[0].rol };
      next();
    } catch {
      next(new Error('No autorizado.'));
    }
  });
  io.on('connection', async (socket) => {
    const actor = socket.data.actor;
    if (['ADMIN', 'CAJERO'].includes(actor.role)) {
      socket.join(`establecimiento:${actor.tenantId}`);
      return;
    }
    socket.join(`usuario:${actor.userId}`);
    socket.on('disconnect', () => {
      if (socket.data.presencia_registrada) notifyClientPresence(io, actor.tenantId, 'DESCONECTADO');
    });
    try { await syncClientSessions(socket, pool, actor); } catch { socket.disconnect(true); return; }
    if (!socket.connected) return;
    socket.data.conectado_en = new Date().toISOString();
    await socket.join(clientPresenceRoom(actor.tenantId));
    if (!socket.connected) return;
    socket.data.presencia_registrada = true;
    notifyClientPresence(io, actor.tenantId, 'CONECTADO');
    socket.on('sesiones:sincronizar', async (ack) => {
      try {
        const sessions = await syncClientSessions(socket, pool, actor);
        if (typeof ack === 'function') ack({ sesiones: sessions });
      } catch {
        if (typeof ack === 'function') ack({ error: 'No se pudieron sincronizar las sesiones.' });
      }
    });
  });
}

async function syncClientSessions(socket, pool, actor) {
  for (const room of socket.rooms) {
    if (room.startsWith('sesion:')) socket.leave(room);
  }
  const { rows } = await pool.query(`SELECT DISTINCT j.sesion_id FROM sesion_jugadores j
      JOIN sesiones_juego s ON s.id=j.sesion_id AND s.establecimiento_id=j.establecimiento_id
      WHERE j.usuario_id=$1 AND j.establecimiento_id=$2
        AND s.estado IN ('ACTIVA','PAUSADA','AGOTADA','POR_COBRAR')`, [actor.userId, actor.tenantId]);
  for (const row of rows) socket.join(`sesion:${row.sesion_id}`);
  return rows.map((row) => row.sesion_id);
}
