import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { timeCost } from '../src/services/cuentas.js';
import {
  addPlayer, cancelSession, changeSessionModality, extendSession, openSession, pauseSession, readSession,
  removePlayer, resumeSession, stopSession,
} from '../src/services/sesiones.js';
import { dispatchOutboxOnce } from '../src/sockets/outbox.js';
import { hashPassword } from '../src/services/passwords.js';
import {
  dispatchNotificationDeliveriesOnce, processTimedSessionsOnce,
} from '../src/services/notificaciones.js';

const ids = {
  tenant: '10000000-0000-4000-8000-000000000001',
  otherTenant: '10000000-0000-4000-8000-000000000002',
  admin: '20000000-0000-4000-8000-000000000001',
  cashier: '20000000-0000-4000-8000-000000000003',
  client: '20000000-0000-4000-8000-000000000004',
  otherClient: '20000000-0000-4000-8000-000000000005',
  otherAdmin: '20000000-0000-4000-8000-000000000002',
  table: '30000000-0000-4000-8000-000000000001',
  secondTable: '30000000-0000-4000-8000-000000000002',
  session: '40000000-0000-4000-8000-000000000001',
  product: '50000000-0000-4000-8000-000000000001',
  category: '51000000-0000-4000-8000-000000000001',
  supplier: '52000000-0000-4000-8000-000000000001',
  secondProduct: '53000000-0000-4000-8000-000000000001',
  shift: '54000000-0000-4000-8000-000000000001',
};
const secret = 'secreto-de-integracion-con-mas-de-32-caracteres';
const jwtConfig = { secret, issuer: 'test', audience: 'pos-test' };
const migrationPaths = [
  '001_cobros.sql', '002_segmentos_sesion.sql', '003_turnos_caja.sql', '004_anulaciones_consumo.sql',
  '005_ajuste_importe_tiempo.sql',
  '006_numero_comprobante_transferencia.sql',
  '007_autenticacion_personal.sql',
  '008_autenticacion_clientes_firebase.sql',
  '009_pagos_mixtos_por_jugador.sql',
  '010_feed_publicaciones.sql',
  '011_preinscripciones_torneos.sql',
  '012_chat_global.sql',
  '013_notificaciones_tiempo.sql',
].map((name) =>
  join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'db', 'migrations', name));

class TestPool {
  constructor(db) { this.db = db; }
  query(text, params) { return this.db.query(text, params); }
  async connect() {
    return { query: (text, params) => this.db.query(text, params), release() {} };
  }
}

class MemoryStorage {
  files = new Map();
  async save(key, buffer) {
    if (this.files.has(key)) throw new Error('Clave duplicada.');
    this.files.set(key, Buffer.from(buffer));
  }
  async read(key) {
    const value = this.files.get(key);
    if (!value) { const error = new Error('No existe.'); error.code = 'ENOENT'; throw error; }
    return value;
  }
  async remove(key) { this.files.delete(key); }
}

function token(userId = ids.admin, tenantId = ids.tenant, role = 'ADMIN') {
  return jwt.sign({ establecimiento_id: tenantId, rol: role }, secret, {
    subject: userId, issuer: jwtConfig.issuer, audience: jwtConfig.audience, expiresIn: '1h',
  });
}

async function setup({ firebaseIdentity } = {}) {
  const db = new PGlite();
  for (const migrationPath of migrationPaths) await db.exec(await readFile(migrationPath, 'utf8'));
  await db.query(`INSERT INTO establecimientos (id,nombre) VALUES ($1,'Principal'),($2,'Otro')`, [ids.tenant, ids.otherTenant]);
  await db.query(`INSERT INTO usuarios (id,nombre) VALUES
    ($1,'Admin'),($2,'Otro admin'),($3,'Cajero'),($4,'Cliente'),($5,'Otro cliente')`,
  [ids.admin, ids.otherAdmin, ids.cashier, ids.client, ids.otherClient]);
  await db.query(`INSERT INTO usuarios_establecimientos (usuario_id,establecimiento_id,rol)
    VALUES ($1,$3,'ADMIN'),($2,$4,'ADMIN'),($5,$3,'CAJERO'),
      ($6,$3,'CLIENTE'),($7,$3,'CLIENTE')`,
  [ids.admin, ids.otherAdmin, ids.tenant, ids.otherTenant, ids.cashier, ids.client, ids.otherClient]);
  await db.query(`INSERT INTO mesas (id,establecimiento_id,numero,estado) VALUES ($1,$2,1,'OCUPADA')`, [ids.table, ids.tenant]);
  await db.query(`INSERT INTO sesiones_juego
    (id,establecimiento_id,mesa_id,hora_inicio,tarifa_hora_centavos)
    VALUES ($1,$2,$3,NOW() - INTERVAL '10 minutes',600)`, [ids.session, ids.tenant, ids.table]);
  await db.query(`INSERT INTO productos
    (id,establecimiento_id,nombre,precio_centavos,costo_unitario_centavos,stock)
    VALUES ($1,$2,'Agua',150,80,2)`, [ids.product, ids.tenant]);
  await db.query(`INSERT INTO turnos_caja
    (id,establecimiento_id,usuario_id,fondo_inicial_centavos)
    VALUES ($1,$2,$3,0)`, [ids.shift, ids.tenant, ids.admin]);
  const pool = new TestPool(db);
  const storage = new MemoryStorage();
  const app = createApp({
    pool, storage, jwt: jwtConfig, maxReceiptBytes: 1024 * 1024,
    origin: 'http://localhost:5173', rateLimit: false, mobileTenantId: ids.tenant,
    firebaseAuth: {
      verifyIdToken: async (idToken) => {
        if (idToken !== 'firebase-token-valido-para-pruebas') throw new Error('Token inválido.');
        return firebaseIdentity ?? {
          uid: 'firebase-cliente-nuevo', email: 'movil@example.com', email_verified: true,
          name: 'Cliente Firebase', picture: 'https://example.com/avatar.png',
          firebase: { sign_in_provider: 'password' },
        };
      },
    },
  });
  const image = await sharp({ create: { width: 30, height: 30, channels: 3, background: '#eee' } }).png().toBuffer();
  return { db, pool, storage, app, image };
}

async function getAccount(app) {
  const response = await request(app).get(`/api/sesiones/${ids.session}/cuenta`)
    .set('Authorization', `Bearer ${token()}`).expect(200);
  return response.body.cuenta;
}

function addConsumption(context, quantity = 1) {
  return request(context.app).post(`/api/sesiones/${ids.session}/consumos`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ producto_id: ids.product, cantidad: quantity });
}

function transfer(context, data, key) {
  return request(context.app).post(`/api/sesiones/${ids.session}/pagos/transferencia`)
    .set('Authorization', `Bearer ${token()}`)
    .set('Idempotency-Key', key)
    .field('pago', JSON.stringify({ numero_comprobante: `REF-${key}`, ...data }))
    .attach('comprobante', context.image, { filename: 'captura.png', contentType: 'image/png' });
}

test('calcula segundos exactos con redondeo monetario half-up', () => {
  assert.equal(timeCost(17, 100), 0);
  assert.equal(timeCost(18, 100), 1);
  assert.equal(timeCost(3600, 600), 600);
});

test('registra dispositivos y despacha una sola alerta FCM al cruzar dos minutos', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const programmedSession = '40000000-0000-4000-8000-000000000099';
  const programmedTable = '30000000-0000-4000-8000-000000000099';
  const segment = '41000000-0000-4000-8000-000000000099';
  const player = '42000000-0000-4000-8000-000000000099';
  const fcmToken = `fcm-${'a'.repeat(120)}`;
  const invalidFcmToken = `fcm-invalid-${'b'.repeat(120)}`;
  const start = new Date('2026-12-07T20:00:00.000Z');
  await context.db.query(`INSERT INTO mesas (id,establecimiento_id,numero,estado)
    VALUES ($1,$2,9,'OCUPADA')`, [programmedTable, ids.tenant]);
  await context.db.query(`INSERT INTO sesiones_juego
    (id,establecimiento_id,mesa_id,estado,modalidad,duracion_programada_segundos,
     hora_inicio,tarifa_hora_centavos)
    VALUES ($1,$2,$3,'ACTIVA','PROGRAMADA',240,$4,600)`,
  [programmedSession, ids.tenant, programmedTable, start]);
  await context.db.query(`INSERT INTO sesion_segmentos_tiempo
    (id,sesion_id,establecimiento_id,modalidad,inicio_en,duracion_programada_segundos,
     tarifa_hora_centavos,motivo)
    VALUES ($1,$2,$3,'PROGRAMADA',$4,240,600,'Prueba de alerta')`,
  [segment, programmedSession, ids.tenant, start]);
  await context.db.query(`INSERT INTO sesion_jugadores
    (id,sesion_id,establecimiento_id,usuario_id,alias)
    VALUES ($1,$2,$3,$4,'Cliente')`, [player, programmedSession, ids.tenant, ids.client]);

  const registered = await request(context.app).post('/api/notificaciones/dispositivos')
    .set('Authorization', `Bearer ${token(ids.client, ids.tenant, 'CLIENTE')}`)
    .send({ token: fcmToken, proveedor: 'FCM', plataforma: 'ANDROID',
      dispositivo_id: 'android-prueba', app_version: '1.0.0' }).expect(201);
  assert.equal(registered.body.dispositivo.activo, true);
  await request(context.app).post('/api/notificaciones/dispositivos')
    .set('Authorization', `Bearer ${token(ids.client, ids.tenant, 'CLIENTE')}`)
    .send({ token: invalidFcmToken, proveedor: 'FCM', plataforma: 'ANDROID',
      dispositivo_id: 'android-invalido', app_version: '1.0.0' }).expect(201);
  await request(context.app).post('/api/notificaciones/dispositivos')
    .set('Authorization', `Bearer ${token(ids.cashier, ids.tenant, 'CAJERO')}`)
    .send({ token: fcmToken, proveedor: 'FCM', plataforma: 'ANDROID' }).expect(403);

  const beforeThreshold = await processTimedSessionsOnce(context.pool,
    () => new Date('2026-12-07T20:01:59.000Z'));
  assert.equal(beforeThreshold.alertas, 0);
  const threshold = await processTimedSessionsOnce(context.pool,
    () => new Date('2026-12-07T20:02:00.000Z'));
  assert.equal(threshold.alertas, 1);
  const repeated = await processTimedSessionsOnce(context.pool,
    () => new Date('2026-12-07T20:02:30.000Z'));
  assert.equal(repeated.alertas, 0);
  assert.equal((await context.db.query(`SELECT count(*)::int AS total FROM alertas_sesion
    WHERE sesion_id=$1`, [programmedSession])).rows[0].total, 1);
  const deliveries = await context.db.query(`SELECT e.usuario_id,e.estado,a.segundos_restantes
    FROM notificaciones_entregas e JOIN alertas_sesion a ON a.id=e.alerta_id`);
  assert.equal(deliveries.rows.length, 2);
  assert.ok(deliveries.rows.every((delivery) => delivery.usuario_id === ids.client));
  assert.ok(deliveries.rows.every((delivery) => Number(delivery.segundos_restantes) === 120));

  let validTokenAttempts = 0;
  const sentMessages = [];
  const messaging = { send: async (message) => {
    sentMessages.push(message);
    if (message.token === invalidFcmToken) {
      const error = new Error('El token ya no está registrado.');
      error.code = 'messaging/registration-token-not-registered';
      throw error;
    }
    validTokenAttempts += 1;
    if (validTokenAttempts === 1) { const error = new Error('FCM temporalmente no disponible.'); error.code = 'messaging/server-unavailable'; throw error; }
    return 'projects/app-billars/messages/mensaje-1';
  } };
  const firstDispatch = await dispatchNotificationDeliveriesOnce(context.pool, messaging,
    () => new Date('2026-12-07T20:02:01.000Z'));
  assert.equal(firstDispatch.reintentos, 1);
  assert.equal(firstDispatch.fallidas, 1);
  assert.equal((await context.db.query(`SELECT activo FROM dispositivos_notificacion WHERE token=$1`,
    [invalidFcmToken])).rows[0].activo, false);
  const tooEarly = await dispatchNotificationDeliveriesOnce(context.pool, messaging,
    () => new Date('2026-12-07T20:02:20.000Z'));
  assert.equal(tooEarly.reclamadas, 0);
  const secondDispatch = await dispatchNotificationDeliveriesOnce(context.pool, messaging,
    () => new Date('2026-12-07T20:02:32.000Z'));
  assert.equal(secondDispatch.enviadas, 1);
  const successfulMessage = sentMessages.findLast((message) => message.token === fcmToken);
  assert.equal(successfulMessage.android.notification.channelId, 'tiempo-mesa-v2');
  assert.equal(successfulMessage.data.sesion_id, programmedSession);
  const deliveryState = await context.db.query(`SELECT e.estado,e.intentos,e.fcm_mensaje_id,d.token
    FROM notificaciones_entregas e JOIN dispositivos_notificacion d ON d.id=e.dispositivo_id`);
  const delivered = deliveryState.rows.find((row) => row.token === fcmToken);
  const invalid = deliveryState.rows.find((row) => row.token === invalidFcmToken);
  assert.equal(delivered.estado, 'ENVIADA');
  assert.equal(Number(delivered.intentos), 2);
  assert.equal(invalid.estado, 'FALLIDA');

  const pending = await request(context.app).get('/api/notificaciones/alertas-pos')
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.equal(pending.body.alertas.length, 1);
  await request(context.app).post(`/api/notificaciones/alertas-pos/${pending.body.alertas[0].id}/reconocer`)
    .set('Authorization', `Bearer ${token()}`).expect(200);
  await request(context.app).get('/api/notificaciones/alertas-pos')
    .set('Authorization', `Bearer ${token()}`).expect(200)
    .expect(({ body }) => assert.equal(body.alertas.length, 0));

  const expiration = await processTimedSessionsOnce(context.pool,
    () => new Date('2026-12-07T20:04:00.000Z'));
  assert.equal(expiration.agotadas, 1);
  assert.equal((await context.db.query(`SELECT estado FROM sesiones_juego WHERE id=$1`,
    [programmedSession])).rows[0].estado, 'AGOTADA');
  const events = await context.db.query(`SELECT evento FROM eventos_pendientes
    WHERE payload->>'sesion_id'=$1`, [programmedSession]);
  assert.equal(events.rows.filter((row) => row.evento === 'sesion:alerta-dos-minutos').length, 1);
  assert.ok(events.rows.some((row) => row.evento === 'mesas:actualizadas'));

  await request(context.app).post('/api/notificaciones/dispositivos/desactivar')
    .set('Authorization', `Bearer ${token(ids.client, ids.tenant, 'CLIENTE')}`)
    .send({ token: fcmToken }).expect(200)
    .expect(({ body }) => assert.equal(body.dispositivo.activo, false));
  assert.equal((await context.db.query(`SELECT activo FROM dispositivos_notificacion WHERE token=$1`,
    [fcmToken])).rows[0].activo, false);
});

test('autentica, renueva y permite al ADMIN gestionar cuentas de cajero', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await context.db.query(`UPDATE usuarios SET correo='admin@appbillars.local',password_hash=$1,
    requiere_cambio_password=FALSE WHERE id=$2`, [await hashPassword('Admin-Seguro-2026!'), ids.admin]);
  const agent = request.agent(context.app);
  const logged = await agent.post('/api/auth/login').send({
    correo: 'admin@appbillars.local', password: 'Admin-Seguro-2026!',
  }).expect(200);
  assert.equal(logged.body.usuario.rol, 'ADMIN');
  assert.ok(logged.body.access_token);
  assert.match(logged.headers['set-cookie'][0], /HttpOnly/);
  await request(context.app).get('/api/auth/me')
    .set('Authorization', `Bearer ${logged.body.access_token}`).expect(200)
    .expect(({ body }) => assert.equal(body.usuario.nombre, 'Admin'));
  const refreshed = await agent.post('/api/auth/refresh').expect(200);
  assert.ok(refreshed.body.access_token);

  const created = await request(context.app).post('/api/personal')
    .set('Authorization', `Bearer ${refreshed.body.access_token}`)
    .send({ nombre: 'Cajera Uno', correo: 'cajera@appbillars.local', password_temporal: 'Temporal-2026!' })
    .expect(201);
  assert.equal(created.body.usuario.rol, 'CAJERO');
  const cashierAgent = request.agent(context.app);
  const cashierLogin = await cashierAgent.post('/api/auth/login').send({
    correo: 'cajera@appbillars.local', password: 'Temporal-2026!',
  }).expect(200);
  assert.equal(cashierLogin.body.usuario.requiere_cambio_password, true);
  await request(context.app).get('/api/mesas/estado')
    .set('Authorization', `Bearer ${cashierLogin.body.access_token}`).expect(403)
    .expect(({ body }) => assert.equal(body.error.code, 'CAMBIO_PASSWORD_REQUERIDO'));
  const changed = await cashierAgent.post('/api/auth/cambiar-clave')
    .set('Authorization', `Bearer ${cashierLogin.body.access_token}`)
    .send({ password_actual: 'Temporal-2026!', password_nuevo: 'Definitiva-2026!' }).expect(200);
  assert.equal(changed.body.usuario.requiere_cambio_password, false);
  await cashierAgent.post('/api/auth/logout').expect(204);

  await request(context.app).post(`/api/personal/${created.body.usuario.id}/restablecer-clave`)
    .set('Authorization', `Bearer ${refreshed.body.access_token}`)
    .send({ password_temporal: 'Restablecida-2026!' }).expect(200);
  await cashierAgent.post('/api/auth/login').send({
    correo: 'cajera@appbillars.local', password: 'Definitiva-2026!',
  }).expect(401);
  await cashierAgent.post('/api/auth/login').send({
    correo: 'cajera@appbillars.local', password: 'Restablecida-2026!',
  }).expect(200).expect(({ body }) => assert.equal(body.usuario.requiere_cambio_password, true));

  await request(context.app).patch(`/api/personal/${created.body.usuario.id}`)
    .set('Authorization', `Bearer ${refreshed.body.access_token}`).send({ activo: false }).expect(200);
  await cashierAgent.post('/api/auth/login').send({
    correo: 'cajera@appbillars.local', password: 'Restablecida-2026!',
  }).expect(401);
  const audits = await context.db.query(`SELECT accion FROM auditoria WHERE accion IN
    ('INICIO_SESION','CAJERO_CREADO','PASSWORD_CAMBIADO','CAJERO_DESACTIVADO')`);
  assert.ok(audits.rows.length >= 4);
});

test('intercambia una identidad Firebase verificada por una sesión CLIENTE rotatoria', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const logged = await request(context.app).post('/api/auth/cliente/firebase')
    .send({ id_token: 'firebase-token-valido-para-pruebas' }).expect(200);
  assert.equal(logged.body.usuario.rol, 'CLIENTE');
  assert.equal(logged.body.usuario.correo, 'movil@example.com');
  assert.equal(logged.body.usuario.foto_url, 'https://example.com/avatar.png');
  assert.ok(logged.body.access_token);
  assert.ok(logged.body.refresh_token);

  await request(context.app).get('/api/mi-mesa')
    .set('Authorization', `Bearer ${logged.body.access_token}`).expect(200)
    .expect(({ body }) => assert.equal(body.sesion, null));
  const persisted = await context.db.query(`SELECT u.firebase_uid,ue.rol FROM usuarios u
    JOIN usuarios_establecimientos ue ON ue.usuario_id=u.id WHERE u.correo='movil@example.com'`);
  assert.equal(persisted.rows[0].firebase_uid, 'firebase-cliente-nuevo');
  assert.equal(persisted.rows[0].rol, 'CLIENTE');

  const clients = await request(context.app).get('/api/clientes?busqueda=movil@example.com')
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.equal(clients.body.clientes.length, 1);
  assert.equal(clients.body.clientes[0].correo, 'movil@example.com');
  assert.equal(clients.body.clientes[0].disponible, true);
  await request(context.app).post(`/api/sesiones/${ids.session}/jugadores`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ usuario_id: clients.body.clientes[0].id, alias: 'Cliente Firebase' }).expect(201);
  await request(context.app).get('/api/mi-mesa')
    .set('Authorization', `Bearer ${logged.body.access_token}`).expect(200)
    .expect(({ body }) => {
      assert.equal(body.sesion.sesion_id, ids.session);
      assert.equal(body.jugador.alias, 'Cliente Firebase');
    });
  const occupiedClients = await request(context.app).get('/api/clientes?busqueda=movil')
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.equal(occupiedClients.body.clientes[0].disponible, false);
  assert.equal(occupiedClients.body.clientes[0].numero_mesa, 1);

  const refreshed = await request(context.app).post('/api/auth/cliente/refresh')
    .send({ refresh_token: logged.body.refresh_token }).expect(200);
  assert.notEqual(refreshed.body.refresh_token, logged.body.refresh_token);
  await request(context.app).post('/api/auth/cliente/logout')
    .send({ refresh_token: refreshed.body.refresh_token }).expect(204);
});

test('rechaza una identidad Firebase cuyo correo no está verificado', async (t) => {
  const context = await setup({ firebaseIdentity: {
    uid: 'firebase-sin-verificar', email: 'pendiente@example.com', email_verified: false,
  } });
  t.after(() => context.db.close());
  await request(context.app).post('/api/auth/cliente/firebase')
    .send({ id_token: 'firebase-token-valido-para-pruebas' }).expect(403)
    .expect(({ body }) => assert.equal(body.error.code, 'CORREO_NO_VERIFICADO'));
});

test('ADMIN configura establecimiento y tarifa con auditoría; CAJERO no puede editar', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await request(context.app).patch('/api/configuracion/establecimiento')
    .set('Authorization', `Bearer ${token(ids.cashier, ids.tenant, 'CAJERO')}`)
    .send({ tarifa_hora_centavos: 900 }).expect(403);

  const response = await request(context.app).patch('/api/configuracion/establecimiento')
    .set('Authorization', `Bearer ${token()}`)
    .send({
      nombre: 'App Billars Centro', tarifa_hora_centavos: 900,
      moneda: 'USD', zona_horaria: 'America/Guayaquil', abierto: true,
    }).expect(200);
  assert.equal(response.body.establecimiento.nombre, 'App Billars Centro');
  assert.equal(response.body.establecimiento.tarifa_hora_centavos, 900);
  assert.equal(response.body.establecimiento.abierto, true);
  const audit = await context.db.query("SELECT datos FROM auditoria WHERE accion='CONFIGURACION_ESTABLECIMIENTO_ACTUALIZADA'");
  assert.equal(audit.rows.length, 1);
  const details = typeof audit.rows[0].datos === 'string' ? JSON.parse(audit.rows[0].datos) : audit.rows[0].datos;
  assert.equal(details.cambios.tarifa_hora_centavos.anterior, 600);
  assert.equal(details.cambios.tarifa_hora_centavos.nuevo, 900);
});

test('ADMIN crea y configura mesas sin duplicar números ni alterar una mesa ocupada', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await request(context.app).post('/api/configuracion/mesas')
    .set('Authorization', `Bearer ${token(ids.cashier, ids.tenant, 'CAJERO')}`)
    .send({ numero: 2 }).expect(403);

  const created = await request(context.app).post('/api/configuracion/mesas')
    .set('Authorization', `Bearer ${token()}`)
    .send({ numero: 2, nombre: 'Mesa VIP' }).expect(201);
  assert.equal(created.body.mesa.numero, 2);
  assert.equal(created.body.mesa.nombre, 'Mesa VIP');

  await request(context.app).post('/api/configuracion/mesas')
    .set('Authorization', `Bearer ${token()}`)
    .send({ numero: 2 }).expect(409);
  await request(context.app).patch(`/api/configuracion/mesas/${ids.table}`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ estado: 'MANTENIMIENTO' }).expect(409);

  const updated = await request(context.app).patch(`/api/configuracion/mesas/${created.body.mesa.id}`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ estado: 'MANTENIMIENTO', activo: false }).expect(200);
  assert.equal(updated.body.mesa.estado, 'MANTENIMIENTO');
  assert.equal(updated.body.mesa.activo, false);
  const list = await request(context.app).get('/api/configuracion/mesas')
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.deepEqual(list.body.mesas.map((table) => table.numero), [1, 2]);
});

test('ADMIN configura catálogo y registra una entrada Kardex atómica', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await request(context.app).post('/api/catalogo/categorias')
    .set('Authorization', `Bearer ${token(ids.cashier, ids.tenant, 'CAJERO')}`)
    .send({ nombre: 'Bebidas' }).expect(403);

  const category = await request(context.app).post('/api/catalogo/categorias')
    .set('Authorization', `Bearer ${token()}`)
    .send({ nombre: 'Bebidas' }).expect(201);
  const supplier = await request(context.app).post('/api/catalogo/proveedores')
    .set('Authorization', `Bearer ${token()}`)
    .send({ nombre: 'Distribuidora Central', contacto: 'Ventas' }).expect(201);
  const product = await request(context.app).post('/api/catalogo/productos')
    .set('Authorization', `Bearer ${token()}`)
    .send({
      nombre: 'Cola', categoria_id: category.body.categoria.id,
      precio_centavos: 175, stock_minimo: 4,
    }).expect(201);
  assert.equal(product.body.producto.stock, 0);

  await request(context.app).post(`/api/inventario/productos/${product.body.producto.id}/entradas`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ cantidad: 12, proveedor_id: supplier.body.proveedor.id, costo_unitario_centavos: 85 })
    .expect(400);
  const entry = await request(context.app).post(`/api/inventario/productos/${product.body.producto.id}/entradas`)
    .set('Authorization', `Bearer ${token(ids.cashier, ids.tenant, 'CAJERO')}`)
    .send({
      cantidad: 12, proveedor_id: supplier.body.proveedor.id,
      costo_unitario_centavos: 85, fecha_documento: '2026-11-13',
      observaciones: 'Carga inicial del local piloto',
    }).expect(201);
  assert.equal(entry.body.stock_anterior, 0);
  assert.equal(entry.body.stock_actual, 12);

  const saved = await context.db.query('SELECT stock,costo_unitario_centavos FROM productos WHERE id=$1',
    [product.body.producto.id]);
  assert.deepEqual(saved.rows[0], { stock: 12, costo_unitario_centavos: 0 });
  const kardex = await request(context.app).get(`/api/inventario/productos/${product.body.producto.id}/kardex`)
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.equal(kardex.body.movimientos[0].proveedor, 'Distribuidora Central');
  assert.equal(kardex.body.movimientos[0].costo_total_centavos, 1020);
  const products = await request(context.app).get('/api/catalogo/productos')
    .set('Authorization', `Bearer ${token(ids.cashier, ids.tenant, 'CAJERO')}`).expect(200);
  assert.equal(products.body.productos.find((item) => item.id === product.body.producto.id).ultima_entrada_fecha, '2026-11-13');

  const adjustment = await request(context.app).post(`/api/inventario/productos/${product.body.producto.id}/ajustes`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ nuevo_stock: 10, observaciones: 'Diferencia encontrada en conteo físico' }).expect(201);
  assert.equal(adjustment.body.diferencia, -2);
  assert.equal(adjustment.body.stock_actual, 10);
  const adjustedMovement = await context.db.query("SELECT tipo,cantidad,saldo_anterior,saldo_nuevo FROM kardex_movimientos WHERE tipo='AJUSTE'");
  assert.deepEqual(adjustedMovement.rows[0], { tipo: 'AJUSTE', cantidad: -2, saldo_anterior: 12, saldo_nuevo: 10 });
});

test('exige y arquea un turno de caja propio con movimientos auditados', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const cashierToken = token(ids.cashier, ids.tenant, 'CAJERO');
  const opened = await request(context.app).post('/api/caja/turnos')
    .set('Authorization', `Bearer ${cashierToken}`)
    .send({ fondo_inicial_centavos: 1000 }).expect(201);
  assert.equal(opened.body.turno.efectivo_esperado_actual_centavos, 1000);

  await request(context.app).post('/api/caja/turnos')
    .set('Authorization', `Bearer ${cashierToken}`)
    .send({ fondo_inicial_centavos: 0 }).expect(409);
  const shiftId = opened.body.turno.id;
  const movement = await request(context.app).post(`/api/caja/turnos/${shiftId}/movimientos`)
    .set('Authorization', `Bearer ${cashierToken}`)
    .send({ tipo: 'RETIRO', monto_centavos: 250, motivo: 'Retiro preventivo de efectivo' }).expect(201);
  assert.equal(movement.body.movimiento.monto_centavos, 250);
  await request(context.app).post(`/api/caja/turnos/${shiftId}/movimientos`)
    .set('Authorization', `Bearer ${cashierToken}`)
    .send({ tipo: 'EGRESO', monto_centavos: 800, motivo: 'No debe superar el disponible' }).expect(409);

  const current = await request(context.app).get('/api/caja/turno-actual')
    .set('Authorization', `Bearer ${cashierToken}`).expect(200);
  assert.equal(current.body.turno.efectivo_esperado_actual_centavos, 750);
  const closed = await request(context.app).post(`/api/caja/turnos/${shiftId}/cerrar`)
    .set('Authorization', `Bearer ${cashierToken}`)
    .send({ efectivo_contado_centavos: 700, observacion: 'Faltante informado para revisión' }).expect(200);
  assert.equal(closed.body.turno.efectivo_esperado_centavos, 750);
  assert.equal(closed.body.turno.diferencia_centavos, -50);
  assert.deepEqual(closed.body.turno.resumen, {
    cobros: 0, sesiones_atendidas: 0, ingresos_centavos: 0,
    ingresos_tiempo_centavos: 0, ingresos_productos_centavos: 0,
    egresos_centavos: 0, retiros_centavos: 250, resultado_neto_centavos: 0,
  });
  const afterClose = await request(context.app).get('/api/caja/turno-actual')
    .set('Authorization', `Bearer ${cashierToken}`).expect(200);
  assert.equal(afterClose.body.turno, null);
});

test('detalla ingresos, egresos, retiros y resultado neto del cierre de caja', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await context.db.query('UPDATE turnos_caja SET fondo_inicial_centavos=1000 WHERE id=$1', [ids.shift]);
  const consumption = await addConsumption(context).expect(201);
  const account = consumption.body.cuenta;
  await transfer(context, {
    modo: 'PARCIAL', version_cuenta: account.version, monto_esperado_centavos: 150,
    numero_comprobante: 'TRF-CIERRE-001', verificado_visualmente: true,
    monto_tiempo_centavos: 0, items: [{ consumo_id: account.consumos[0].id, cantidad: 1 }],
  }, '60000000-0000-4000-8000-000000000020').expect(201);
  await request(context.app).post(`/api/caja/turnos/${ids.shift}/movimientos`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ tipo: 'EGRESO', monto_centavos: 100, motivo: 'Compra de hielo' }).expect(201);
  await request(context.app).post(`/api/caja/turnos/${ids.shift}/movimientos`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ tipo: 'RETIRO', monto_centavos: 200, motivo: 'Retiro preventivo' }).expect(201);

  const closed = await request(context.app).post(`/api/caja/turnos/${ids.shift}/cerrar`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ efectivo_contado_centavos: 700, observacion: 'Cierre completo' }).expect(200);
  assert.equal(closed.body.turno.efectivo_esperado_centavos, 700);
  assert.equal(closed.body.turno.diferencia_centavos, 0);
  assert.deepEqual(closed.body.turno.resumen, {
    cobros: 1, sesiones_atendidas: 1, ingresos_centavos: 150,
    ingresos_tiempo_centavos: 0, ingresos_productos_centavos: 150,
    egresos_centavos: 100, retiros_centavos: 200, resultado_neto_centavos: 50,
  });
  assert.equal(closed.body.turno.cobros[0].numero_comprobante, 'TRF-CIERRE-001');
  assert.deepEqual(closed.body.turno.productos, [{ producto: 'Agua', cantidad: 1, monto_centavos: 150 }]);
  assert.deepEqual(closed.body.turno.movimientos.map(({ tipo, monto_centavos, motivo }) => ({
    tipo, monto_centavos, motivo,
  })), [
    { tipo: 'EGRESO', monto_centavos: 100, motivo: 'Compra de hielo' },
    { tipo: 'RETIRO', monto_centavos: 200, motivo: 'Retiro preventivo' },
  ]);

  const report = await request(context.app).get(`/api/caja/turnos/${ids.shift}/reporte`)
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.equal(report.body.turno.resumen.resultado_neto_centavos, 50);
  await request(context.app).get(`/api/caja/turnos/${ids.shift}/reporte`)
    .set('Authorization', `Bearer ${token(ids.otherAdmin, ids.otherTenant)}`).expect(404);

  const history = await request(context.app).get('/api/historial/caja')
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.equal(history.body.registros[0].ingresos_centavos, 150);
  assert.equal(history.body.registros[0].egresos_centavos, 100);
  assert.equal(history.body.registros[0].retiros_centavos, 200);
  assert.equal(history.body.registros[0].resultado_neto_centavos, 50);
});

test('controla sesión programada, pausa no facturable, jugadores y cierre de tiempo', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await context.db.query(`INSERT INTO mesas (id,establecimiento_id,numero,estado)
    VALUES ($1,$2,2,'DISPONIBLE')`, [ids.secondTable, ids.tenant]);
  const actor = { userId: ids.admin, tenantId: ids.tenant, role: 'ADMIN' };
  await request(context.app).post(`/api/sesiones/${ids.session}/pausar`)
    .set('Authorization', `Bearer ${token(ids.cashier, ids.tenant, 'CAJERO')}`)
    .send({ motivo: 'Pausa solicitada desde caja' }).expect(200);
  await request(context.app).post(`/api/sesiones/${ids.session}/reanudar`)
    .set('Authorization', `Bearer ${token(ids.cashier, ids.tenant, 'CAJERO')}`).expect(200);
  let now = new Date('2026-11-16T12:00:00.000Z');
  const clock = () => new Date(now);
  const opened = await openSession(context.pool, {
    actor, tableId: ids.secondTable,
    input: {
      modalidad: 'PROGRAMADA', duracion_programada_segundos: 180,
      jugadores: [{ alias: 'Ana' }, { alias: 'Luis' }],
    },
  }, clock);
  assert.equal(opened.modalidad, 'PROGRAMADA');
  assert.equal(opened.jugadores.filter((player) => !player.salida_en).length, 2);

  now = new Date('2026-11-16T12:01:00.000Z');
  const paused = await pauseSession(context.pool, { actor, sessionId: opened.sesion_id, reason: 'Revisión de la mesa' }, clock);
  assert.equal(paused.pausada, true);
  now = new Date('2026-11-16T12:02:00.000Z');
  await resumeSession(context.pool, { actor, sessionId: opened.sesion_id }, clock);
  now = new Date('2026-11-16T12:02:30.000Z');
  const afterPause = await readSession(context.pool, opened.sesion_id, ids.tenant, clock);
  assert.equal(afterPause.segundos_facturables, 90);
  assert.equal(afterPause.segundos_pausados, 60);
  assert.equal(afterPause.segundos_restantes, 90);
  assert.equal(afterPause.alerta_dos_minutos, true);

  const withThirdPlayer = await addPlayer(context.pool, {
    actor, sessionId: opened.sesion_id, input: { alias: 'Marta' },
  }, clock);
  const third = withThirdPlayer.jugadores.find((player) => player.alias === 'Marta');
  assert.ok(third);
  const afterRemoval = await removePlayer(context.pool, {
    actor, sessionId: opened.sesion_id, playerId: third.id,
  }, clock);
  assert.equal(afterRemoval.jugadores.filter((player) => !player.salida_en).length, 2);

  const extended = await extendSession(context.pool, {
    actor, sessionId: opened.sesion_id, input: { segundos: 120, motivo: 'Solicitud de jugadores' },
  }, clock);
  assert.equal(extended.duracion_programada_segundos, 300);
  now = new Date('2026-11-16T12:08:00.000Z');
  const expired = await readSession(context.pool, opened.sesion_id, ids.tenant, clock);
  assert.equal(expired.estado_sesion, 'AGOTADA');
  assert.equal(expired.segundos_facturables, 300);
  assert.equal(expired.segundos_restantes, 0);

  const stopped = await stopSession(context.pool, {
    actor, sessionId: opened.sesion_id, reason: 'Fin solicitado por clientes',
  }, clock);
  assert.equal(stopped.estado_sesion, 'POR_COBRAR');
  assert.equal(stopped.estado_mesa, 'OCUPADA');
  const events = await context.db.query(`SELECT evento,payload FROM eventos_pendientes
    WHERE establecimiento_id=$1 AND payload->>'sesion_id'=$2 ORDER BY creado_en`,
  [ids.tenant, opened.sesion_id]);
  assert.equal(events.rows.length, 7);
  assert.ok(events.rows.every((row) => row.evento === 'mesas:actualizadas'));
  assert.deepEqual(events.rows.map((row) => row.payload.cambio), [
    'SESION_ABIERTA', 'SESION_PAUSADA', 'SESION_REANUDADA', 'JUGADOR_AGREGADO',
    'JUGADOR_RETIRADO', 'SESION_EXTENDIDA', 'SESION_DETENIDA',
  ]);
});

test('cambia modalidad conservando segmentos y cancela solo aperturas sin movimientos', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await context.db.query(`INSERT INTO mesas (id,establecimiento_id,numero,estado)
    VALUES ($1,$2,2,'DISPONIBLE')`, [ids.secondTable, ids.tenant]);
  const actor = { userId: ids.cashier, tenantId: ids.tenant, role: 'CAJERO' };
  let now = new Date('2026-11-16T15:00:00.000Z');
  const clock = () => new Date(now);
  const opened = await openSession(context.pool, {
    actor, tableId: ids.secondTable, input: { modalidad: 'LIBRE', jugadores: [{ alias: 'Sofía' }] },
  }, clock);

  now = new Date('2026-11-16T15:01:00.000Z');
  const programmed = await changeSessionModality(context.pool, {
    actor, sessionId: opened.sesion_id,
    input: { modalidad: 'PROGRAMADA', duracion_programada_segundos: 120, motivo: 'Solicitud de la mesa' },
  }, clock);
  assert.equal(programmed.segmentos_tiempo.length, 2);
  assert.equal(programmed.segmentos_tiempo[0].segundos_facturables, 60);
  assert.equal(programmed.segundos_restantes, 120);

  now = new Date('2026-11-16T15:02:30.000Z');
  const freeAgain = await changeSessionModality(context.pool, {
    actor, sessionId: opened.sesion_id,
    input: { modalidad: 'LIBRE', duracion_programada_segundos: null, motivo: 'Continuar sin límite' },
  }, clock);
  assert.equal(freeAgain.segmentos_tiempo.length, 3);
  assert.deepEqual(freeAgain.segmentos_tiempo.map((segment) => segment.segundos_facturables), [60, 90, 0]);
  assert.equal(freeAgain.segundos_facturables, 150);

  now = new Date('2026-11-16T15:03:00.000Z');
  const cancelled = await cancelSession(context.pool, {
    actor, sessionId: opened.sesion_id, reason: 'Apertura realizada en mesa equivocada',
  }, clock);
  assert.equal(cancelled.estado_sesion, 'CANCELADA');
  assert.equal(cancelled.estado_mesa, 'DISPONIBLE');
  assert.equal(cancelled.segundos_facturables, 0);
  assert.equal(cancelled.tiempo_saldo_centavos, 0);

  await addConsumption(context).expect(201);
  await assert.rejects(() => cancelSession(context.pool, {
    actor, sessionId: ids.session, reason: 'Intento inválido con consumo',
  }, clock), (error) => error.code === 'SESION_CON_MOVIMIENTOS');
  const audits = await context.db.query(`SELECT accion FROM auditoria
    WHERE entidad_id=$1 ORDER BY creado_en`, [opened.sesion_id]);
  assert.deepEqual(audits.rows.map((row) => row.accion), [
    'SESION_ABIERTA', 'SESION_MODALIDAD_CAMBIADA', 'SESION_MODALIDAD_CAMBIADA', 'SESION_CANCELADA',
  ]);
});

test('aísla las cuentas por establecimiento y exige membresía JWT activa', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await request(context.app).get(`/api/sesiones/${ids.session}/cuenta`).expect(401);
  await request(context.app).get(`/api/sesiones/${ids.session}/cuenta`)
    .set('Authorization', `Bearer ${token(ids.otherAdmin, ids.otherTenant)}`)
    .expect(404)
    .expect(({ body }) => assert.equal(body.error.code, 'SESION_NO_ENCONTRADA'));
});

test('el personal ve todo el historial y CLIENTE solo sus registros vinculados', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await addConsumption(context).expect(201);
  await request(context.app).post('/api/catalogo/categorias')
    .set('Authorization', `Bearer ${token()}`).send({ nombre: 'Historial prueba' }).expect(201);

  const staff = await request(context.app).get('/api/historial/sesiones?limite=10&offset=0')
    .set('Authorization', `Bearer ${token(ids.cashier, ids.tenant, 'CAJERO')}`).expect(200);
  assert.equal(staff.body.tipo, 'sesiones');
  assert.equal(staff.body.registros.length, 1);
  assert.equal(staff.body.registros[0].numero_mesa, 1);

  const inventory = await request(context.app).get('/api/historial/inventario?limite=10&offset=0')
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.equal(inventory.body.registros[0].tipo, 'SALIDA_POS');
  const audits = await request(context.app).get('/api/historial/auditoria?limite=10&offset=0')
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.ok(audits.body.registros.some((row) => row.accion === 'CATEGORIA_CREADA'));

  const clientToken = token(ids.client, ids.tenant, 'CLIENTE');
  await request(context.app).get('/api/historial/sesiones')
    .set('Authorization', `Bearer ${clientToken}`).expect(403);
  const empty = await request(context.app).get('/api/mi-historial/sesiones')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(empty.body.registros.length, 0);
  await request(context.app).get('/api/mi-mesa')
    .set('Authorization', `Bearer ${clientToken}`).expect(200)
    .expect(({ body }) => assert.equal(body.sesion, null));
  await request(context.app).get('/api/mi-mesa')
    .set('Authorization', `Bearer ${token()}`).expect(403);

  await context.db.query(`INSERT INTO sesion_jugadores
    (id,sesion_id,establecimiento_id,usuario_id,alias)
    VALUES ('70000000-0000-4000-8000-000000000001',$1,$2,$3,'Cliente móvil')`,
  [ids.session, ids.tenant, ids.client]);
  const personal = await request(context.app).get('/api/mi-historial/sesiones?limite=5')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(personal.body.registros.length, 1);
  assert.equal(personal.body.registros[0].alias, 'Cliente móvil');
  assert.equal(personal.body.registros[0].numero_mesa, 1);
  assert.equal(Object.hasOwn(personal.body.registros[0], 'jugadores_alias'), false);
  const currentTable = await request(context.app).get('/api/mi-mesa')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(currentTable.body.sesion.sesion_id, ids.session);
  assert.equal(currentTable.body.sesion.numero_mesa, 1);
  assert.equal(currentTable.body.jugador.alias, 'Cliente móvil');
  assert.equal(currentTable.body.jugadores[0].es_usuario_actual, true);
  assert.equal(Object.hasOwn(currentTable.body.sesion, 'tiempo_ajustado_por'), false);

  const otherPersonal = await request(context.app).get('/api/mi-historial/sesiones')
    .set('Authorization', `Bearer ${token(ids.otherClient, ids.tenant, 'CLIENTE')}`).expect(200);
  assert.equal(otherPersonal.body.registros.length, 0);
  await request(context.app).get('/api/mi-mesa')
    .set('Authorization', `Bearer ${token(ids.otherClient, ids.tenant, 'CLIENTE')}`).expect(200)
    .expect(({ body }) => assert.equal(body.sesion, null));
  await request(context.app).get('/api/mi-historial/cobros')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  const personalConsumptions = await request(context.app).get('/api/mi-historial/consumos')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(personalConsumptions.body.registros[0].nombre_producto, 'Agua');
});

test('ADMIN y CAJERO administran un feed vigente, aislado y auditado para clientes', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const cashierToken = token(ids.cashier, ids.tenant, 'CAJERO');
  const created = await request(context.app).post('/api/publicaciones')
    .set('Authorization', `Bearer ${cashierToken}`)
    .field('publicacion', JSON.stringify({
      tipo: 'TORNEO', titulo: 'Torneo relámpago',
      contenido: 'Torneo informativo del sábado a las 19:00.',
      vigente_desde: '2026-01-01T00:00:00.000Z',
      vigente_hasta: '2030-01-01T00:00:00.000Z',
    }))
    .attach('imagen', context.image, { filename: 'torneo.png', contentType: 'image/png' })
    .expect(201);
  const publication = created.body.publicacion;
  assert.equal(publication.tipo, 'TORNEO');
  assert.equal(publication.vigente, true);
  assert.equal(publication.autor, 'Cajero');
  assert.ok(publication.imagen_url);

  const clientToken = token(ids.client, ids.tenant, 'CLIENTE');
  const feed = await request(context.app).get('/api/feed/publicaciones')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(feed.body.publicaciones.length, 1);
  assert.equal(feed.body.publicaciones[0].titulo, 'Torneo relámpago');
  await request(context.app).get(publication.imagen_url)
    .set('Authorization', `Bearer ${clientToken}`).expect(200).expect('Content-Type', 'image/jpeg');
  await request(context.app).get(publication.imagen_url)
    .set('Authorization', `Bearer ${token(ids.otherAdmin, ids.otherTenant)}`).expect(404);

  const updated = await request(context.app).patch(`/api/publicaciones/${publication.id}`)
    .set('Authorization', `Bearer ${cashierToken}`)
    .field('publicacion', JSON.stringify({
      version: publication.version, titulo: 'Torneo relámpago actualizado',
    })).expect(200);
  assert.equal(updated.body.publicacion.version, 2);
  await request(context.app).post(`/api/publicaciones/${publication.id}/retirar`)
    .set('Authorization', `Bearer ${cashierToken}`)
    .send({ version: 2, motivo: 'Intento sin permisos' }).expect(403);
  const withdrawn = await request(context.app).post(`/api/publicaciones/${publication.id}/retirar`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ version: 2, motivo: 'El torneo fue cancelado' }).expect(200);
  assert.equal(withdrawn.body.publicacion.estado, 'RETIRADA');
  const emptyFeed = await request(context.app).get('/api/feed/publicaciones')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(emptyFeed.body.publicaciones.length, 0);
  await request(context.app).get(publication.imagen_url)
    .set('Authorization', `Bearer ${clientToken}`).expect(404);
  await request(context.app).get(publication.imagen_url)
    .set('Authorization', `Bearer ${token()}`).expect(200);
  const audit = await context.db.query(`SELECT accion FROM auditoria
    WHERE entidad_id=$1 ORDER BY creado_en,accion`, [publication.id]);
  assert.deepEqual(new Set(audit.rows.map((row) => row.accion)), new Set([
    'PUBLICACION_CREADA', 'PUBLICACION_ACTUALIZADA', 'PUBLICACION_RETIRADA',
  ]));
  const events = await context.db.query(`SELECT payload FROM eventos_pendientes
    WHERE evento='feed:actualizado' ORDER BY creado_en,id`);
  assert.equal(events.rows.length, 3);
  assert.deepEqual(events.rows[0].payload.destinatarios_usuario_ids.sort(), [ids.client, ids.otherClient].sort());
});

test('clientes preinscriben torneos una sola vez y la lista pública conserva el historial', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const cashierToken = token(ids.cashier, ids.tenant, 'CAJERO');
  const adminToken = token();
  const clientToken = token(ids.client, ids.tenant, 'CLIENTE');
  const otherClientToken = token(ids.otherClient, ids.tenant, 'CLIENTE');
  const foreignClientId = '20000000-0000-4000-8000-000000000006';
  await context.db.query(`INSERT INTO usuarios (id,nombre) VALUES ($1,'Cliente externo')`, [foreignClientId]);
  await context.db.query(`INSERT INTO usuarios_establecimientos (usuario_id,establecimiento_id,rol)
    VALUES ($1,$2,'CLIENTE')`, [foreignClientId, ids.otherTenant]);
  await context.db.query(`UPDATE usuarios SET correo='cliente@app.local',foto_url='https://example.com/cliente.png'
    WHERE id=$1`, [ids.client]);

  const created = await request(context.app).post('/api/publicaciones')
    .set('Authorization', `Bearer ${cashierToken}`)
    .field('publicacion', JSON.stringify({
      tipo: 'TORNEO', titulo: 'Torneo con preinscripción', contenido: 'Participación abierta.',
      vigente_desde: '2026-01-01T00:00:00.000Z', vigente_hasta: '2030-01-01T00:00:00.000Z',
    })).expect(201);
  const publication = created.body.publicacion;
  const endpoint = `/api/feed/publicaciones/${publication.id}/preinscripcion`;

  const first = await request(context.app).post(endpoint)
    .set('Authorization', `Bearer ${clientToken}`).expect(201);
  assert.equal(first.body.preinscripcion.estado, 'ACTIVA');
  assert.equal(first.body.preinscripcion.repetida, false);
  const repeated = await request(context.app).post(endpoint)
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(repeated.body.preinscripcion.repetida, true);
  assert.equal(repeated.body.preinscripcion.preinscrito_en, first.body.preinscripcion.preinscrito_en);
  await request(context.app).post(endpoint)
    .set('Authorization', `Bearer ${otherClientToken}`).expect(201);

  const clientFeed = await request(context.app).get('/api/feed/publicaciones')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  const tournament = clientFeed.body.publicaciones[0];
  assert.equal(tournament.total_preinscritos, 2);
  assert.equal(tournament.usuario_preinscrito, true);
  assert.deepEqual(tournament.preinscripciones.map((entry) => entry.nombre).sort(), ['Cliente', 'Otro cliente']);
  const ownEntry = tournament.preinscripciones.find((entry) => entry.nombre === 'Cliente');
  assert.equal(ownEntry.foto_url, 'https://example.com/cliente.png');
  assert.equal(Object.hasOwn(ownEntry, 'correo'), false);
  assert.equal(Object.hasOwn(ownEntry, 'usuario_id'), false);

  const staffList = await request(context.app).get('/api/publicaciones?limite=20&offset=0&estado=TODAS')
    .set('Authorization', `Bearer ${cashierToken}`).expect(200);
  assert.equal(staffList.body.publicaciones[0].total_preinscritos, 2);
  assert.equal(staffList.body.publicaciones[0].usuario_preinscrito, false);
  await request(context.app).post(endpoint)
    .set('Authorization', `Bearer ${adminToken}`).expect(403);
  await request(context.app).post(endpoint)
    .set('Authorization', `Bearer ${token(foreignClientId, ids.otherTenant, 'CLIENTE')}`)
    .expect(404).expect(({ body }) => assert.equal(body.error.code, 'PUBLICACION_NO_ENCONTRADA'));

  await request(context.app).delete(endpoint)
    .set('Authorization', `Bearer ${clientToken}`).expect(200)
    .expect(({ body }) => assert.equal(body.preinscripcion.estado, 'CANCELADA'));
  await request(context.app).delete(endpoint)
    .set('Authorization', `Bearer ${clientToken}`).expect(409)
    .expect(({ body }) => assert.equal(body.error.code, 'PREINSCRIPCION_NO_ACTIVA'));
  const afterCancellation = await request(context.app).get('/api/feed/publicaciones')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(afterCancellation.body.publicaciones[0].total_preinscritos, 1);
  assert.equal(afterCancellation.body.publicaciones[0].usuario_preinscrito, false);
  assert.equal(afterCancellation.body.publicaciones[0].preinscripciones[0].nombre, 'Otro cliente');

  const news = await request(context.app).post('/api/publicaciones')
    .set('Authorization', `Bearer ${cashierToken}`)
    .field('publicacion', JSON.stringify({
      tipo: 'NOTICIA', titulo: 'Noticia sin registro', contenido: 'Contenido informativo.',
      vigente_desde: '2026-01-01T00:00:00.000Z', vigente_hasta: '2030-01-01T00:00:00.000Z',
    })).expect(201);
  await request(context.app).post(`/api/feed/publicaciones/${news.body.publicacion.id}/preinscripcion`)
    .set('Authorization', `Bearer ${clientToken}`).expect(409)
    .expect(({ body }) => assert.equal(body.error.code, 'NO_ES_TORNEO'));

  const expired = await request(context.app).post('/api/publicaciones')
    .set('Authorization', `Bearer ${cashierToken}`)
    .field('publicacion', JSON.stringify({
      tipo: 'TORNEO', titulo: 'Torneo finalizado', contenido: 'Ya no recibe participantes.',
      vigente_desde: '2020-01-01T00:00:00.000Z', vigente_hasta: '2021-01-01T00:00:00.000Z',
    })).expect(201);
  await request(context.app).post(`/api/feed/publicaciones/${expired.body.publicacion.id}/preinscripcion`)
    .set('Authorization', `Bearer ${clientToken}`).expect(409)
    .expect(({ body }) => assert.equal(body.error.code, 'TORNEO_NO_VIGENTE'));

  await request(context.app).post(`/api/publicaciones/${publication.id}/retirar`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ version: publication.version, motivo: 'Torneo retirado por organización' }).expect(200);
  await request(context.app).post(endpoint)
    .set('Authorization', `Bearer ${clientToken}`).expect(409)
    .expect(({ body }) => assert.equal(body.error.code, 'TORNEO_NO_VIGENTE'));
  const retained = await request(context.app).get('/api/publicaciones?limite=20&offset=0&estado=RETIRADA')
    .set('Authorization', `Bearer ${adminToken}`).expect(200);
  assert.equal(retained.body.publicaciones[0].total_preinscritos, 1);
  assert.equal(retained.body.publicaciones[0].preinscripciones[0].nombre, 'Otro cliente');

  const rows = await context.db.query(`SELECT usuario_id,estado,cancelado_en
    FROM torneo_preinscripciones WHERE publicacion_id=$1 ORDER BY usuario_id`, [publication.id]);
  assert.equal(rows.rows.length, 2);
  assert.equal(rows.rows.find((row) => row.usuario_id === ids.client).estado, 'CANCELADA');
  assert.ok(rows.rows.find((row) => row.usuario_id === ids.client).cancelado_en);
  const audit = await context.db.query(`SELECT accion FROM auditoria WHERE entidad_id=$1
    AND accion LIKE 'TORNEO_PREINSCRIPCION_%' ORDER BY creado_en,id`, [publication.id]);
  assert.deepEqual(audit.rows.map((row) => row.accion).sort(), [
    'TORNEO_PREINSCRIPCION_CANCELADA',
    'TORNEO_PREINSCRIPCION_REGISTRADA',
    'TORNEO_PREINSCRIPCION_REGISTRADA',
  ]);
  const events = await context.db.query(`SELECT payload->>'cambio' AS cambio FROM eventos_pendientes
    WHERE evento='feed:actualizado' AND payload->>'publicacion_id'=$1`, [publication.id]);
  assert.equal(events.rows.filter((row) => row.cambio === 'PREINSCRIPCION_REGISTRADA').length, 2);
  assert.equal(events.rows.filter((row) => row.cambio === 'PREINSCRIPCION_CANCELADA').length, 1);
});

test('chat global intercambia mensajes y ADMIN modera con aislamiento y auditoría', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await context.db.query(`UPDATE usuarios SET foto_url='https://example.com/avatar-cliente.png' WHERE id=$1`, [ids.client]);
  const clientToken = token(ids.client, ids.tenant, 'CLIENTE');
  const otherClientToken = token(ids.otherClient, ids.tenant, 'CLIENTE');
  const adminToken = token();
  const cashierToken = token(ids.cashier, ids.tenant, 'CAJERO');

  const first = await request(context.app).post('/api/chat/mensajes')
    .set('Authorization', `Bearer ${clientToken}`).send({ contenido: '¿Quién juega esta noche?' }).expect(201);
  const second = await request(context.app).post('/api/chat/mensajes')
    .set('Authorization', `Bearer ${otherClientToken}`).send({ contenido: 'Yo me apunto para las ocho.' }).expect(201);
  assert.equal(first.body.mensaje.es_propio, true);
  assert.equal(second.body.mensaje.es_propio, true);

  const clientList = await request(context.app).get('/api/chat/mensajes?limite=50&offset=0')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(clientList.body.mensajes.length, 2);
  assert.equal(clientList.body.mensajes[0].autor.nombre, 'Cliente');
  assert.equal(clientList.body.mensajes[0].autor.foto_url, 'https://example.com/avatar-cliente.png');
  assert.equal(clientList.body.mensajes[0].es_propio, true);
  assert.equal(Object.hasOwn(clientList.body.mensajes[0], 'autor_id'), false);
  assert.equal(clientList.body.mensajes[1].es_propio, false);
  await request(context.app).get('/api/chat/mensajes')
    .set('Authorization', `Bearer ${token(ids.otherAdmin, ids.otherTenant)}`).expect(200)
    .expect(({ body }) => assert.equal(body.mensajes.length, 0));

  await request(context.app).post(`/api/chat/mensajes/${first.body.mensaje.id}/reportar`)
    .set('Authorization', `Bearer ${clientToken}`).send({ motivo: 'No aplica' }).expect(409)
    .expect(({ body }) => assert.equal(body.error.code, 'REPORTE_PROPIO'));
  const report = await request(context.app).post(`/api/chat/mensajes/${first.body.mensaje.id}/reportar`)
    .set('Authorization', `Bearer ${otherClientToken}`).send({ motivo: 'Contenido fuera de contexto' }).expect(201);
  await request(context.app).post(`/api/chat/mensajes/${first.body.mensaje.id}/reportar`)
    .set('Authorization', `Bearer ${otherClientToken}`).send({ motivo: 'Reporte repetido' }).expect(200)
    .expect(({ body }) => assert.equal(body.reporte.repetido, true));
  await request(context.app).get('/api/chat/reportes')
    .set('Authorization', `Bearer ${cashierToken}`).expect(403);
  const reports = await request(context.app).get('/api/chat/reportes?estado=PENDIENTE&limite=20&offset=0')
    .set('Authorization', `Bearer ${adminToken}`).expect(200);
  assert.equal(reports.body.reportes.length, 1);
  assert.equal(reports.body.reportes[0].autor, 'Cliente');

  await request(context.app).patch(`/api/chat/mensajes/${second.body.mensaje.id}/fijar`)
    .set('Authorization', `Bearer ${cashierToken}`).send({ fijado: true }).expect(403);
  await request(context.app).patch(`/api/chat/mensajes/${second.body.mensaje.id}/fijar`)
    .set('Authorization', `Bearer ${adminToken}`).send({ fijado: true }).expect(200);
  const pinned = await request(context.app).get('/api/chat/mensajes')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(pinned.body.mensajes[0].id, second.body.mensaje.id);
  assert.equal(pinned.body.mensajes[0].fijado, true);

  const silence = await request(context.app).post(`/api/chat/usuarios/${ids.otherClient}/silenciar`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ motivo: 'Pausa preventiva por moderación', duracion_horas: 2 }).expect(200);
  assert.equal(silence.body.silencio.usuario_id, ids.otherClient);
  await request(context.app).post('/api/chat/mensajes')
    .set('Authorization', `Bearer ${otherClientToken}`).send({ contenido: 'Mensaje bloqueado' }).expect(403)
    .expect(({ body }) => assert.equal(body.error.code, 'CHAT_SILENCIADO'));
  await request(context.app).delete(`/api/chat/usuarios/${ids.otherClient}/silenciar`)
    .set('Authorization', `Bearer ${adminToken}`).expect(200);
  await request(context.app).post('/api/chat/mensajes')
    .set('Authorization', `Bearer ${otherClientToken}`).send({ contenido: 'Ya puedo participar nuevamente.' }).expect(201);

  await request(context.app).post(`/api/chat/mensajes/${first.body.mensaje.id}/retirar`)
    .set('Authorization', `Bearer ${adminToken}`).send({ motivo: 'Retirado después de revisión' }).expect(200);
  const afterWithdrawal = await request(context.app).get('/api/chat/mensajes')
    .set('Authorization', `Bearer ${clientToken}`).expect(200);
  assert.equal(afterWithdrawal.body.mensajes.some((message) => message.id === first.body.mensaje.id), false);
  const moderationList = await request(context.app).get('/api/chat/mensajes')
    .set('Authorization', `Bearer ${adminToken}`).expect(200);
  const withdrawn = moderationList.body.mensajes.find((message) => message.id === first.body.mensaje.id);
  assert.equal(withdrawn.estado, 'RETIRADO');
  assert.equal(withdrawn.autor_id, ids.client);
  assert.equal(withdrawn.reportes_pendientes, 1);

  await request(context.app).post(`/api/chat/reportes/${report.body.reporte.id}/resolver`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ estado: 'ATENDIDO', nota: 'Mensaje revisado y retirado por moderación' }).expect(200);
  await request(context.app).post(`/api/chat/reportes/${report.body.reporte.id}/resolver`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ estado: 'DESCARTADO', nota: 'Intento repetido' }).expect(409);

  const oldId = '89000000-0000-4000-8000-000000000001';
  await context.db.query(`INSERT INTO chat_mensajes
    (id,establecimiento_id,usuario_id,contenido,creado_en)
    VALUES ($1,$2,$3,'Mensaje con más de noventa días',NOW() - INTERVAL '91 days')`,
  [oldId, ids.tenant, ids.client]);
  const retained = await request(context.app).get('/api/chat/mensajes')
    .set('Authorization', `Bearer ${adminToken}`).expect(200);
  assert.equal(retained.body.mensajes.some((message) => message.id === oldId), false);
  assert.equal((await context.db.query('SELECT count(*)::int AS total FROM chat_mensajes WHERE id=$1', [oldId])).rows[0].total, 0);

  const audits = await context.db.query(`SELECT accion FROM auditoria WHERE accion LIKE 'CHAT_%'`);
  assert.deepEqual(new Set(audits.rows.map((row) => row.accion)), new Set([
    'CHAT_MENSAJE_FIJADO', 'CHAT_USUARIO_SILENCIADO', 'CHAT_USUARIO_HABILITADO',
    'CHAT_MENSAJE_RETIRADO', 'CHAT_REPORTE_RESUELTO',
  ]));
  const events = await context.db.query(`SELECT evento,payload->>'cambio' AS cambio FROM eventos_pendientes
    WHERE evento IN ('chat:actualizado','chat:moderacion')`);
  assert.ok(events.rows.some((row) => row.evento === 'chat:actualizado' && row.cambio === 'MENSAJE_CREADO'));
  assert.ok(events.rows.some((row) => row.evento === 'chat:moderacion' && row.cambio === 'MENSAJE_REPORTADO'));
});

test('registra consumo, stock y Kardex en una sola transacción', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const response = await addConsumption(context).expect(201);
  assert.equal(response.body.stock_actual, 1);
  assert.equal(response.body.cuenta.consumos[0].saldo_centavos, 150);
  const product = await context.db.query('SELECT stock FROM productos WHERE id=$1', [ids.product]);
  const kardex = await context.db.query('SELECT cantidad,saldo_anterior,saldo_nuevo FROM kardex_movimientos');
  assert.equal(product.rows[0].stock, 1);
  assert.deepEqual(kardex.rows[0], { cantidad: -1, saldo_anterior: 2, saldo_nuevo: 1 });

  await addConsumption(context, 2).expect(409);
  assert.equal((await context.db.query('SELECT count(*)::int AS total FROM detalle_consumos')).rows[0].total, 1);
  assert.equal((await context.db.query('SELECT stock FROM productos WHERE id=$1', [ids.product])).rows[0].stock, 1);
});

test('corrige consumos con motivo y siempre repone el stock', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const first = await addConsumption(context).expect(201);
  const firstId = first.body.consumo.id;
  const returned = await request(context.app)
    .post(`/api/sesiones/${ids.session}/consumos/${firstId}/anular`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ motivo: 'Producto cargado por equivocación' }).expect(200);
  assert.equal(returned.body.stock_actual, 2);
  assert.equal(returned.body.cuenta.consumos.length, 0);
  await request(context.app).post(`/api/sesiones/${ids.session}/consumos/${firstId}/anular`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ motivo: 'Intento duplicado' }).expect(409);

  const second = await addConsumption(context).expect(201);
  const secondId = second.body.consumo.id;
  const secondCorrection = await request(context.app)
    .post(`/api/sesiones/${ids.session}/consumos/${secondId}/anular`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ motivo: 'Segunda carga realizada por error' }).expect(200);
  assert.equal(secondCorrection.body.stock_actual, 2);
  assert.equal((await context.db.query('SELECT stock FROM productos WHERE id=$1', [ids.product])).rows[0].stock, 2);
  const movements = await context.db.query(`SELECT tipo,cantidad FROM kardex_movimientos
    WHERE consumo_id IN ($1,$2) ORDER BY creado_en,id`, [firstId, secondId]);
  assert.deepEqual(movements.rows.map((row) => `${row.tipo}:${row.cantidad}`).sort(), [
    'ANULACION_CONSUMO:1', 'ANULACION_CONSUMO:1', 'SALIDA_POS:-1', 'SALIDA_POS:-1',
  ]);
  const annulments = await context.db.query('SELECT tipo,motivo FROM consumo_anulaciones ORDER BY anulado_en,consumo_id');
  assert.deepEqual(annulments.rows.map((row) => row.tipo), ['NO_ENTREGADO', 'NO_ENTREGADO']);
});

test('ADMIN y CAJERO ajustan el monto de tiempo detenido sin alterar los segundos reales', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const cashierToken = token(ids.cashier, ids.tenant, 'CAJERO');
  let account = await getAccount(context.app);
  await request(context.app).patch(`/api/sesiones/${ids.session}/cuenta/tiempo`)
    .set('Authorization', `Bearer ${cashierToken}`)
    .send({ version_cuenta: account.version, monto_tiempo_centavos: 600, motivo: 'Redondeo autorizado' })
    .expect(409)
    .expect(({ body }) => assert.equal(body.error.code, 'SESION_NO_DETENIDA'));

  await context.db.query(`UPDATE sesiones_juego SET estado='POR_COBRAR',
    hora_inicio='2026-11-17T10:00:00.000Z', hora_fin_facturable='2026-11-17T11:02:00.000Z'
    WHERE id=$1`, [ids.session]);
  account = await getAccount(context.app);
  assert.equal(account.segundos_facturables, 3720);
  assert.equal(account.tiempo_calculado_centavos, 620);

  await request(context.app).patch(`/api/sesiones/${ids.session}/cuenta/tiempo`)
    .set('Authorization', `Bearer ${cashierToken}`)
    .send({ version_cuenta: account.version, monto_tiempo_centavos: 600 })
    .expect(400)
    .expect(({ body }) => assert.equal(body.error.code, 'MOTIVO_REQUERIDO'));

  const adjusted = await request(context.app).patch(`/api/sesiones/${ids.session}/cuenta/tiempo`)
    .set('Authorization', `Bearer ${cashierToken}`)
    .send({
      version_cuenta: account.version, monto_tiempo_centavos: 600,
      motivo: 'Se cobran solamente sesenta minutos',
    }).expect(200);
  assert.equal(adjusted.body.cuenta.segundos_facturables, 3720);
  assert.equal(adjusted.body.cuenta.tiempo_calculado_centavos, 620);
  assert.equal(adjusted.body.cuenta.tiempo_cobrado_centavos, 600);
  assert.equal(adjusted.body.cuenta.tiempo_ajuste_centavos, -20);
  assert.equal(adjusted.body.cuenta.saldo_centavos, 600);
  assert.equal(adjusted.body.cuenta.tiempo_ajustado_por, ids.cashier);
  assert.deepEqual(adjusted.body.cuenta.jugadores, []);

  const payment = await transfer(context, {
    modo: 'TOTAL', version_cuenta: adjusted.body.cuenta.version,
    monto_esperado_centavos: 600,
    verificado_visualmente: true, monto_tiempo_centavos: 0, items: [],
  }, '60000000-0000-4000-8000-000000000010').expect(201);
  assert.equal(payment.body.monto_centavos, 600);
  assert.equal(payment.body.tiempo.segundos_reales, 3720);
  assert.equal(payment.body.tiempo.importe_calculado_centavos, 620);
  assert.equal(payment.body.tiempo.importe_cobrado_centavos, 600);
  assert.equal(payment.body.tiempo.diferencia_centavos, -20);
  assert.equal(payment.body.cuenta.estado_sesion, 'FINALIZADA');

  const saved = await context.db.query(`SELECT tiempo_calculado_ajuste_centavos,
    tiempo_aplicado_centavos,tiempo_ajuste_diferencia_centavos,tiempo_ajuste_motivo,
    tiempo_ajustado_por FROM sesiones_juego WHERE id=$1`, [ids.session]);
  assert.deepEqual(saved.rows[0], {
    tiempo_calculado_ajuste_centavos: 620,
    tiempo_aplicado_centavos: 600,
    tiempo_ajuste_diferencia_centavos: -20,
    tiempo_ajuste_motivo: 'Se cobran solamente sesenta minutos',
    tiempo_ajustado_por: ids.cashier,
  });
  const audit = await context.db.query("SELECT datos FROM auditoria WHERE accion='IMPORTE_TIEMPO_AJUSTADO'");
  const data = typeof audit.rows[0].datos === 'string' ? JSON.parse(audit.rows[0].datos) : audit.rows[0].datos;
  assert.equal(data.importe_calculado_centavos, 620);
  assert.equal(data.importe_aplicado_centavos, 600);
});

test('rechaza cualquier cobro cuando el personal no tiene turno de caja abierto', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await context.db.query('DELETE FROM turnos_caja WHERE id=$1', [ids.shift]);
  const account = await getAccount(context.app);
  const data = {
    modo: 'TOTAL', version_cuenta: account.version,
    monto_esperado_centavos: account.saldo_centavos,
    verificado_visualmente: true, monto_tiempo_centavos: 0, items: [],
  };
  await transfer(context, data, '60000000-0000-4000-8000-000000000009').expect(409)
    .expect(({ body }) => assert.equal(body.error.code, 'TURNO_CAJA_REQUERIDO'));
  assert.equal((await context.db.query('SELECT count(*)::int AS total FROM transacciones_pago')).rows[0].total, 0);
  assert.equal(context.storage.files.size, 0);
});

test('el parcial es idempotente, no toca stock y no libera la mesa', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const consumption = await addConsumption(context).expect(201);
  const account = consumption.body.cuenta;
  const data = {
    modo: 'PARCIAL', version_cuenta: account.version, monto_esperado_centavos: 150,
    numero_comprobante: 'TRF-PARCIAL-001',
    verificado_visualmente: true, monto_tiempo_centavos: 0,
    items: [{ consumo_id: account.consumos[0].id, cantidad: 1 }],
  };
  const key = '60000000-0000-4000-8000-000000000001';
  const first = await transfer(context, data, key).expect(201);
  assert.equal(first.body.repetido, false);
  assert.equal(first.body.cuenta.estado_sesion, 'ACTIVA');
  assert.equal(first.body.cuenta.estado_mesa, 'OCUPADA');
  assert.equal(first.body.cuenta.consumos[0].cantidad_pagada, 1);
  assert.deepEqual(first.body.cuenta.jugadores, []);
  assert.equal((await context.db.query('SELECT stock FROM productos WHERE id=$1', [ids.product])).rows[0].stock, 1);

  const retry = await transfer(context, data, key).expect(200);
  assert.equal(retry.body.repetido, true);
  assert.equal(retry.body.pago_id, first.body.pago_id);
  assert.equal((await context.db.query('SELECT count(*)::int AS total FROM transacciones_pago')).rows[0].total, 1);
  assert.equal((await context.db.query('SELECT turno_caja_id FROM transacciones_pago')).rows[0].turno_caja_id, ids.shift);
  assert.equal(context.storage.files.size, 1);
  await transfer(context, data, '60000000-0000-4000-8000-000000000011').expect(409)
    .expect(({ body }) => assert.equal(body.error.code, 'NUMERO_COMPROBANTE_DUPLICADO'));
  await request(context.app)
    .post(`/api/sesiones/${ids.session}/consumos/${account.consumos[0].id}/anular`)
    .set('Authorization', `Bearer ${token()}`)
    .send({ motivo: 'No debe anularse porque ya fue pagado' }).expect(409)
    .expect(({ body }) => assert.equal(body.error.code, 'CONSUMO_PAGADO'));
});

test('TOTAL fija hora, cubre pendientes, libera y protege el comprobante', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await addConsumption(context).expect(201);
  await context.db.query(`INSERT INTO sesion_jugadores
    (id,sesion_id,establecimiento_id,usuario_id,alias)
    VALUES ('70000000-0000-4000-8000-000000000002',$1,$2,$3,'Cliente notificado')`,
  [ids.session, ids.tenant, ids.client]);
  await request(context.app).post(`/api/sesiones/${ids.session}/detener`)
    .set('Authorization', `Bearer ${token()}`).expect(200);
  const account = await getAccount(context.app);
  const payment = await transfer(context, {
    modo: 'TOTAL', version_cuenta: account.version,
    monto_esperado_centavos: account.saldo_centavos,
    verificado_visualmente: true, monto_tiempo_centavos: 0, items: [],
    numero_comprobante: 'trf-total-2026-001',
  }, '60000000-0000-4000-8000-000000000002').expect(201);
  assert.equal(payment.body.numero_comprobante, 'TRF-TOTAL-2026-001');
  assert.equal(payment.body.cuenta.saldo_centavos, 0);
  assert.equal(payment.body.cuenta.estado_sesion, 'FINALIZADA');
  assert.equal(payment.body.cuenta.estado_mesa, 'DISPONIBLE');
  assert.ok(payment.body.cuenta.hora_fin_facturable);
  const paymentEvent = await context.db.query("SELECT payload FROM eventos_pendientes WHERE evento='pago:exitoso'");
  const eventPayload = typeof paymentEvent.rows[0].payload === 'string'
    ? JSON.parse(paymentEvent.rows[0].payload) : paymentEvent.rows[0].payload;
  assert.equal(eventPayload.numero_comprobante, 'TRF-TOTAL-2026-001');
  assert.deepEqual(eventPayload.destinatarios_usuario_ids, [ids.client]);

  const url = payment.body.comprobante_img_url;
  await request(context.app).get(url)
    .set('Authorization', `Bearer ${token(ids.otherAdmin, ids.otherTenant)}`).expect(404);
  const receipt = await request(context.app).get(url)
    .set('Authorization', `Bearer ${token()}`).expect(200).expect('Content-Type', 'image/jpeg');
  assert.ok(receipt.body.length > 0);
});

test('registra efectivo y pago mixto por integrantes, y cierra al saldar una sesión detenida', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  await context.db.query(`INSERT INTO sesion_jugadores
    (id,sesion_id,establecimiento_id,usuario_id,alias) VALUES
    ('70000000-0000-4000-8000-000000000011',$1,$2,$3,'Ana'),
    ('70000000-0000-4000-8000-000000000012',$1,$2,NULL,'Luis')`,
  [ids.session, ids.tenant, ids.client]);
  await addConsumption(context, 1).expect(201);
  await request(context.app).post(`/api/sesiones/${ids.session}/detener`)
    .set('Authorization', `Bearer ${token()}`).expect(200);
  const account = await getAccount(context.app);
  const anaAmount = Math.floor(account.saldo_centavos / 2);
  const luisAmount = account.saldo_centavos - anaAmount;
  const cashAna = Math.floor(anaAmount / 2);
  const transferAna = anaAmount - cashAna;
  const payment = {
    modo: 'PARCIAL', version_cuenta: account.version,
    monto_esperado_centavos: account.saldo_centavos,
    asignaciones: [{
      jugador_id: '70000000-0000-4000-8000-000000000011',
      efectivo_centavos: cashAna,
      transferencia: {
        monto_centavos: transferAna, numero_comprobante: 'MIX-ANA-001',
        verificado_visualmente: true, comprobante_indice: 0,
      },
    }, {
      jugador_id: '70000000-0000-4000-8000-000000000012',
      efectivo_centavos: luisAmount,
    }],
  };
  const response = await request(context.app).post(`/api/sesiones/${ids.session}/pagos`)
    .set('Authorization', `Bearer ${token()}`)
    .set('Idempotency-Key', '60000000-0000-4000-8000-000000000021')
    .field('pago', JSON.stringify(payment))
    .attach('comprobantes', context.image, { filename: 'ana.png', contentType: 'image/png' })
    .expect(201);
  assert.equal(response.body.metodo, 'MIXTO');
  assert.equal(response.body.asignaciones.length, 2);
  assert.equal(response.body.cuenta.saldo_centavos, 0);
  assert.equal(response.body.cuenta.estado_sesion, 'FINALIZADA');
  assert.equal(response.body.cuenta.estado_mesa, 'DISPONIBLE');
  assert.equal(response.body.cuenta.pagos[0].asignaciones.length, 2);
  const methods = await context.db.query(`SELECT metodo,sum(monto_centavos)::int AS monto
    FROM pagos_metodos GROUP BY metodo ORDER BY metodo`);
  assert.deepEqual(methods.rows, [
    { metodo: 'EFECTIVO', monto: cashAna + luisAmount },
    { metodo: 'TRANSFERENCIA', monto: transferAna },
  ]);
  const shift = await request(context.app).get('/api/caja/turno-actual')
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.equal(shift.body.turno.efectivo_esperado_actual_centavos, cashAna + luisAmount);
  const history = await request(context.app).get('/api/historial/cobros')
    .set('Authorization', `Bearer ${token()}`).expect(200);
  assert.equal(history.body.registros[0].efectivo_centavos, cashAna + luisAmount);
  assert.equal(history.body.registros[0].transferencia_centavos, transferAna);
  const personal = await request(context.app).get('/api/mi-historial/cobros?limite=100')
    .set('Authorization', `Bearer ${token(ids.client, ids.tenant, 'CLIENTE')}`).expect(200);
  assert.equal(personal.body.registros.length, 3);
});

test('un parcial que cubre el saldo de una sesión activa no libera la mesa', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const account = await getAccount(context.app);
  const payment = {
    modo: 'PARCIAL', version_cuenta: account.version,
    monto_esperado_centavos: account.saldo_centavos,
    asignaciones: [{ efectivo_centavos: account.saldo_centavos }],
  };
  const response = await request(context.app).post(`/api/sesiones/${ids.session}/pagos`)
    .set('Authorization', `Bearer ${token()}`)
    .set('Idempotency-Key', '60000000-0000-4000-8000-000000000022')
    .field('pago', JSON.stringify(payment)).expect(201);
  assert.equal(response.body.cuenta.estado_sesion, 'ACTIVA');
  assert.equal(response.body.cuenta.estado_mesa, 'OCUPADA');
});

test('rechaza evidencia falsa y despacha eventos persistidos', async (t) => {
  const context = await setup();
  t.after(() => context.db.close());
  const account = await getAccount(context.app);
  await request(context.app).post(`/api/sesiones/${ids.session}/pagos/transferencia`)
    .set('Authorization', `Bearer ${token()}`)
    .set('Idempotency-Key', '60000000-0000-4000-8000-000000000012')
    .field('pago', JSON.stringify({
      modo: 'TOTAL', version_cuenta: account.version,
      monto_esperado_centavos: account.saldo_centavos,
      verificado_visualmente: true, monto_tiempo_centavos: 0, items: [],
    }))
    .attach('comprobante', context.image, { filename: 'captura.png', contentType: 'image/png' })
    .expect(400);
  await request(context.app).post(`/api/sesiones/${ids.session}/pagos/transferencia`)
    .set('Authorization', `Bearer ${token()}`)
    .set('Idempotency-Key', '60000000-0000-4000-8000-000000000003')
    .field('pago', JSON.stringify({
      modo: 'TOTAL', version_cuenta: account.version,
      numero_comprobante: 'TRF-EVIDENCIA-FALSA',
      monto_esperado_centavos: account.saldo_centavos,
      verificado_visualmente: true, monto_tiempo_centavos: 0, items: [],
    }))
    .attach('comprobante', Buffer.from('no es imagen'), { filename: 'captura.jpg', contentType: 'image/jpeg' })
    .expect(415);
  assert.equal((await context.db.query('SELECT count(*)::int AS total FROM transacciones_pago')).rows[0].total, 0);

  await addConsumption(context).expect(201);
  const emitted = [];
  const operator = (rooms) => ({
    to: (room) => operator([...rooms, room]),
    emit: (event, payload) => rooms.forEach((room) => emitted.push({ room, event, payload })),
  });
  const io = { to: (room) => operator([room]) };
  assert.equal(await dispatchOutboxOnce(context.pool, io), 1);
  assert.equal(emitted[0].room, `establecimiento:${ids.tenant}`);
  assert.equal(emitted[0].event, 'cuenta:actualizada');
  assert.equal(emitted[1].room, `sesion:${ids.session}`);
  assert.equal((await context.db.query('SELECT count(*)::int AS total FROM eventos_pendientes WHERE enviado_en IS NULL')).rows[0].total, 0);

  await context.db.query(`INSERT INTO eventos_pendientes (id,establecimiento_id,evento,payload)
    VALUES ('80000000-0000-4000-8000-000000000001',$1,'pago:exitoso',$2)`, [
    ids.tenant, JSON.stringify({ sesion_id: ids.session, destinatarios_usuario_ids: [ids.client] }),
  ]);
  assert.equal(await dispatchOutboxOnce(context.pool, io), 1);
  assert.ok(emitted.some((entry) => entry.room === `usuario:${ids.client}` && entry.event === 'pago:exitoso'));
});
