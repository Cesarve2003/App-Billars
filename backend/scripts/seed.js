import { pool } from '../src/db/pool.js';

const ids = {
  local: '10000000-0000-4000-8000-000000000001',
  admin: '20000000-0000-4000-8000-000000000001',
};
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query(`INSERT INTO establecimientos (id,nombre)
    VALUES ($1,'App Billars') ON CONFLICT DO NOTHING`, [ids.local]);
  await client.query(`INSERT INTO usuarios (id,nombre)
    VALUES ($1,'Administrador local') ON CONFLICT DO NOTHING`, [ids.admin]);
  await client.query(`INSERT INTO usuarios_establecimientos (usuario_id,establecimiento_id,rol)
    VALUES ($1,$2,'ADMIN') ON CONFLICT DO NOTHING`, [ids.admin, ids.local]);
  await client.query('COMMIT');
  console.log('Bootstrap local creado sin mesas, productos ni transacciones de demostración.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
