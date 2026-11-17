import { randomUUID } from 'node:crypto';
import { assert } from '../errors.js';
import { hashPassword } from './passwords.js';

export async function listStaff(pool, tenantId) {
  const { rows } = await pool.query(`SELECT u.id,u.nombre,u.correo,ue.rol,ue.activo,
      u.requiere_cambio_password,u.password_actualizado_en
    FROM usuarios_establecimientos ue JOIN usuarios u ON u.id=ue.usuario_id
    WHERE ue.establecimiento_id=$1 AND ue.rol IN ('ADMIN','CAJERO')
    ORDER BY ue.rol,u.nombre`, [tenantId]);
  return rows;
}

export async function createCashier(pool, { actor, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const duplicate = await client.query('SELECT id FROM usuarios WHERE lower(correo)=lower($1)', [input.correo]);
    assert(!duplicate.rows[0], 409, 'CORREO_DUPLICADO', 'Ya existe una cuenta con este correo.');
    const id = randomUUID();
    const passwordHash = await hashPassword(input.password_temporal);
    await client.query(`INSERT INTO usuarios
      (id,nombre,correo,password_hash,requiere_cambio_password,password_actualizado_en)
      VALUES ($1,$2,$3,$4,TRUE,$5)`, [id, input.nombre, input.correo, passwordHash, clock()]);
    await client.query(`INSERT INTO usuarios_establecimientos (usuario_id,establecimiento_id,rol)
      VALUES ($1,$2,'CAJERO')`, [id, actor.tenantId]);
    await audit(client, actor, 'CAJERO_CREADO', id, { nombre: input.nombre, correo: input.correo });
    await client.query('COMMIT');
    return { id, nombre: input.nombre, correo: input.correo, rol: 'CAJERO', activo: true, requiere_cambio_password: true };
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function updateStaff(pool, { actor, userId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await findCashier(client, actor.tenantId, userId, true);
    assert(found.activo !== input.activo, 400, 'SIN_CAMBIOS', 'El cajero ya tiene ese estado.');
    await client.query(`UPDATE usuarios_establecimientos SET activo=$1
      WHERE usuario_id=$2 AND establecimiento_id=$3`, [input.activo, userId, actor.tenantId]);
    if (!input.activo) await revoke(client, userId, actor.tenantId, 'CUENTA_DESACTIVADA', clock());
    await audit(client, actor, input.activo ? 'CAJERO_ACTIVADO' : 'CAJERO_DESACTIVADO', userId, {});
    await client.query('COMMIT');
    return { ...found, activo: input.activo };
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function resetStaffPassword(pool, { actor, userId, input }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await findCashier(client, actor.tenantId, userId, true);
    const now = clock();
    await client.query(`UPDATE usuarios SET password_hash=$1,requiere_cambio_password=TRUE,
      password_actualizado_en=$2 WHERE id=$3`, [await hashPassword(input.password_temporal), now, userId]);
    await revoke(client, userId, actor.tenantId, 'PASSWORD_RESTABLECIDO', now);
    await audit(client, actor, 'PASSWORD_CAJERO_RESTABLECIDO', userId, {});
    await client.query('COMMIT');
    return { usuario_id: userId, requiere_cambio_password: true };
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

async function findCashier(client, tenantId, userId, lock) {
  const { rows } = await client.query(`SELECT u.id,u.nombre,u.correo,ue.rol,ue.activo,
      u.requiere_cambio_password FROM usuarios u JOIN usuarios_establecimientos ue ON ue.usuario_id=u.id
    WHERE u.id=$1 AND ue.establecimiento_id=$2 AND ue.rol='CAJERO' ${lock ? 'FOR UPDATE OF u,ue' : ''}`,
  [userId, tenantId]);
  assert(rows[0], 404, 'CAJERO_NO_ENCONTRADO', 'El cajero no existe en este establecimiento.');
  return rows[0];
}

function revoke(client, userId, tenantId, reason, now) {
  return client.query(`UPDATE sesiones_refresh SET revocado_en=COALESCE(revocado_en,$1),
    motivo_revocacion=COALESCE(motivo_revocacion,$2)
    WHERE usuario_id=$3 AND establecimiento_id=$4 AND revocado_en IS NULL`, [now, reason, userId, tenantId]);
}
function audit(client, actor, action, entityId, data) {
  return client.query(`INSERT INTO auditoria (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
    VALUES ($1,$2,$3,$4,$5,$6)`, [randomUUID(), actor.tenantId, actor.userId, action, entityId, JSON.stringify(data)]);
}
async function rollback(client) { try { await client.query('ROLLBACK'); } catch { /* Sin conexión. */ } }
