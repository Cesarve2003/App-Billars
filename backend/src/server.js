import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { configureSockets } from './sockets/index.js';
import { startOutboxDispatcher } from './sockets/outbox.js';
import { startNotificationDispatcher } from './services/notificaciones.js';
import { LocalReceiptStorage } from './storage/local.js';
import { createFirebaseServices } from './firebase.js';
import { clientPresenceRoom } from './sockets/presencia.js';

const jwtConfig = { secret: config.jwtSecret, issuer: config.jwtIssuer, audience: config.jwtAudience };
const firebase = createFirebaseServices(config.firebaseProjectId);
const dependencies = {
  pool,
  jwt: jwtConfig,
  storage: new LocalReceiptStorage(config.uploadDir),
  maxReceiptBytes: config.maxReceiptBytes,
  origin: config.origin,
  production: config.production,
  firebaseAuth: firebase.auth,
  mobileTenantId: config.mobileTenantId,
  getClientSockets: (tenantId) => io.in(clientPresenceRoom(tenantId)).fetchSockets(),
};
const app = createApp(dependencies);
const server = createServer(app);
const io = new Server(server, { cors: { origin: config.origin, methods: ['GET', 'POST'], credentials: true } });
configureSockets(io, pool, jwtConfig);
const stopDispatcher = startOutboxDispatcher(pool, io);
const stopNotificationDispatcher = startNotificationDispatcher(pool, firebase.messaging);

server.listen(config.port, () => console.log(`API de App Billars escuchando en el puerto ${config.port}.`));

async function shutdown() {
  stopDispatcher();
  stopNotificationDispatcher();
  io.close();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
