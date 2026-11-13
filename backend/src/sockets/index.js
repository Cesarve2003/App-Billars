import jwt from 'jsonwebtoken';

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
          AND ue.rol IN ('ADMIN','CAJERO') AND ue.activo=TRUE AND u.activo=TRUE`,
      [claims.sub, claims.establecimiento_id, claims.rol]);
      if (!rows[0]) throw new Error('Acceso revocado.');
      socket.data.actor = { userId: claims.sub, tenantId: claims.establecimiento_id, role: rows[0].rol };
      next();
    } catch {
      next(new Error('No autorizado.'));
    }
  });
  io.on('connection', (socket) => {
    socket.join(`establecimiento:${socket.data.actor.tenantId}`);
  });
}
