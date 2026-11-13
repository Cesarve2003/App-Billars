import { pool } from '../src/db/pool.js';

const ids = {
  local: '10000000-0000-4000-8000-000000000001',
  admin: '20000000-0000-4000-8000-000000000001',
  cajero: '20000000-0000-4000-8000-000000000002',
  mesa: '30000000-0000-4000-8000-000000000001',
  sesion: '40000000-0000-4000-8000-000000000001',
  producto: '50000000-0000-4000-8000-000000000001',
};
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query(`INSERT INTO establecimientos (id,nombre) VALUES ($1,'Local de desarrollo') ON CONFLICT DO NOTHING`, [ids.local]);
  await client.query(`INSERT INTO usuarios (id,nombre) VALUES ($1,'Administrador local'),($2,'Cajero local') ON CONFLICT DO NOTHING`, [ids.admin, ids.cajero]);
  await client.query(`INSERT INTO usuarios_establecimientos (usuario_id,establecimiento_id,rol)
    VALUES ($1,$3,'ADMIN'),($2,$3,'CAJERO') ON CONFLICT DO NOTHING`, [ids.admin, ids.cajero, ids.local]);
  await client.query(`INSERT INTO mesas (id,establecimiento_id,numero,estado)
    VALUES ($1,$2,1,'OCUPADA') ON CONFLICT DO NOTHING`, [ids.mesa, ids.local]);
  await client.query(`INSERT INTO sesiones_juego
    (id,establecimiento_id,mesa_id,hora_inicio,tarifa_hora_centavos)
    VALUES ($1,$2,$3,NOW() - INTERVAL '30 minutes',600) ON CONFLICT DO NOTHING`, [ids.sesion, ids.local, ids.mesa]);
  await client.query(`INSERT INTO productos
    (id,establecimiento_id,nombre,precio_centavos,costo_unitario_centavos,stock)
    VALUES ($1,$2,'Bebida de prueba',150,80,20) ON CONFLICT DO NOTHING`, [ids.producto, ids.local]);
  await client.query('COMMIT');
  console.log('Datos locales creados. Consulte backend/README.md para usar sus UUID.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
