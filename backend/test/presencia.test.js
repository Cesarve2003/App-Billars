import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { configureSockets } from '../src/sockets/index.js';
import { clientPresenceRoom } from '../src/sockets/presencia.js';

const jwtConfig = { secret: 'secreto-de-pruebas-de-presencia-con-mas-de-32-caracteres', issuer: 'test', audience: 'test-pos' };
const tenantId = '10000000-0000-4000-8000-000000000001';
const userId = '20000000-0000-4000-8000-000000000001';

function harness({ failSessions = false } = {}) {
  let authenticate;
  let connect;
  const events = [];
  const io = {
    use(callback) { authenticate = callback; },
    on(event, callback) { if (event === 'connection') connect = callback; },
    to(room) { return { emit(event, payload) { events.push({ room, event, payload }); } }; },
  };
  const pool = { query: async (sql, params) => {
    if (sql.includes('ue.rol')) return { rows: [{ rol: params[2] }] };
    if (failSessions) throw new Error('Base no disponible');
    return { rows: [] };
  } };
  configureSockets(io, pool, jwtConfig);
  return { events, async connection(role = 'CLIENTE') {
    const handlers = new Map();
    const token = jwt.sign({ establecimiento_id: tenantId, rol: role }, jwtConfig.secret,
      { subject: userId, issuer: jwtConfig.issuer, audience: jwtConfig.audience, expiresIn: '1h' });
    const socket = { connected: true, data: {}, rooms: new Set(), handshake: { auth: { token } },
      async join(room) { this.rooms.add(room); }, leave(room) { this.rooms.delete(room); },
      on(event, callback) { handlers.set(event, callback); },
      disconnect() { this.connected = false; this.rooms.clear(); handlers.get('disconnect')?.('client disconnect'); },
    };
    await new Promise((resolve, reject) => authenticate(socket, (error) => error ? reject(error) : resolve()));
    await connect(socket);
    return socket;
  } };
}

test('registra conexiones autenticadas de clientes y avisa solo a la sala del personal', async () => {
  const server = harness();
  const socket = await server.connection();
  assert.ok(socket.rooms.has(clientPresenceRoom(tenantId)));
  assert.ok(Number.isFinite(Date.parse(socket.data.conectado_en)));
  assert.deepEqual(server.events, [{ room: `establecimiento:${tenantId}`,
    event: 'clientes:conexion-actualizada', payload: { cambio: 'CONECTADO' } }]);
  socket.disconnect();
  assert.equal(socket.rooms.size, 0);
  assert.deepEqual(server.events.at(-1).payload, { cambio: 'DESCONECTADO' });
});

test('el personal del POS no se incluye como usuario conectado a la app', async () => {
  const server = harness();
  for (const role of ['ADMIN', 'CAJERO']) {
    const socket = await server.connection(role);
    assert.ok(socket.rooms.has(`establecimiento:${tenantId}`));
    assert.equal(socket.rooms.has(clientPresenceRoom(tenantId)), false);
  }
  assert.equal(server.events.length, 0);
});

test('una conexión fallida no se anuncia como usuario conectado', async () => {
  const server = harness({ failSessions: true });
  const socket = await server.connection();
  assert.equal(socket.connected, false);
  assert.equal(server.events.length, 0);
});
