export const clientPresenceRoom = (tenantId) => `clientes-app:${tenantId}`;

export function notifyClientPresence(io, tenantId, change) {
  // Solo el personal recibe el aviso. La lista se consulta por una ruta protegida.
  io.to(`establecimiento:${tenantId}`).emit('clientes:conexion-actualizada', { cambio: change });
}
