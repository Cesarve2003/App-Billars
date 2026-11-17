import { randomBytes } from 'node:crypto';
import { pool } from '../src/db/pool.js';
import { hashPassword } from '../src/services/passwords.js';

const adminId = process.env.ADMIN_USER_ID ?? '20000000-0000-4000-8000-000000000001';
const email = (process.env.ADMIN_EMAIL ?? 'admin@appbillars.local').trim().toLowerCase();
const generated = !process.env.ADMIN_PASSWORD;
const password = process.env.ADMIN_PASSWORD ?? `Ab-${randomBytes(9).toString('base64url')}!`;
if (process.env.NODE_ENV === 'production' && generated) {
  throw new Error('En producción debe proporcionar ADMIN_PASSWORD de forma segura.');
}
try {
  const result = await pool.query(`UPDATE usuarios SET correo=$1,password_hash=$2,
    requiere_cambio_password=TRUE,password_actualizado_en=NOW() WHERE id=$3 RETURNING id,nombre`,
  [email, await hashPassword(password), adminId]);
  if (!result.rows[0]) throw new Error('No existe el ADMIN técnico. Ejecute primero db:seed.');
  console.log(`ADMIN activado: ${email}`);
  if (generated) console.log(`Contraseña temporal: ${password}`);
  console.log('Debe cambiar la contraseña al iniciar sesión.');
} finally { await pool.end(); }
