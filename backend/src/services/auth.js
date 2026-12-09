import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { assert } from '../errors.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { deactivateDevice } from './dispositivos.js';

const ACCESS_TTL = '15m';
const REFRESH_DAYS = 30;
const tokenHash = (token) => createHash('sha256').update(token).digest('hex');
const dummyHash = hashPassword('Credencial-inexistente-para-comparacion');

function publicUser(row) {
  return {
    id: row.id, nombre: row.nombre, correo: row.correo, rol: row.rol,
    establecimiento_id: row.establecimiento_id, establecimiento: row.establecimiento,
    requiere_cambio_password: row.requiere_cambio_password, foto_url: row.foto_url ?? null,
  };
}

function accessToken(user, jwtConfig) {
  return jwt.sign({ establecimiento_id: user.establecimiento_id, rol: user.rol }, jwtConfig.secret, {
    subject: user.id, issuer: jwtConfig.issuer, audience: jwtConfig.audience,
    algorithm: 'HS256', expiresIn: ACCESS_TTL,
  });
}

async function createRefresh(client, user, metadata, clock) {
  const id = randomUUID();
  const token = randomBytes(32).toString('base64url');
  const now = clock();
  const expires = new Date(now.getTime() + REFRESH_DAYS * 86400000);
  await client.query(`INSERT INTO sesiones_refresh
    (id,usuario_id,establecimiento_id,token_hash,creado_en,expira_en,ip,user_agent)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [
    id, user.id, user.establecimiento_id, tokenHash(token), now, expires,
    metadata.ip ?? null, metadata.userAgent ?? null,
  ]);
  return { id, token, expires };
}

export async function issueSession(client, jwtConfig, user, metadata, clock = () => new Date()) {
  const refresh = await createRefresh(client, user, metadata, clock);
  return { accessToken: accessToken(user, jwtConfig), refresh, usuario: publicUser(user) };
}

export async function login(pool, jwtConfig, { input, metadata }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT u.id,u.nombre,u.correo,u.foto_url,u.password_hash,
        u.requiere_cambio_password,u.activo,ue.establecimiento_id,ue.rol,ue.activo AS membresia_activa,
        e.nombre AS establecimiento
      FROM usuarios u JOIN usuarios_establecimientos ue ON ue.usuario_id=u.id
      JOIN establecimientos e ON e.id=ue.establecimiento_id
      WHERE lower(u.correo)=lower($1) AND ue.rol IN ('ADMIN','CAJERO')
        AND ($2::uuid IS NULL OR ue.establecimiento_id=$2)
      ORDER BY ue.establecimiento_id`, [input.correo, input.establecimiento_id ?? null]);
    const validPassword = await verifyPassword(input.password, rows[0]?.password_hash ?? await dummyHash);
    assert(validPassword && rows[0].activo && rows[0].membresia_activa,
      401, 'CREDENCIALES_INVALIDAS', 'Correo o contraseña incorrectos.');
    assert(rows.length === 1, 409, 'ESTABLECIMIENTO_REQUERIDO',
      'Seleccione el establecimiento para iniciar sesión.');
    const user = publicUser(rows[0]);
    const session = await issueSession(client, jwtConfig, user, metadata, clock);
    await client.query(`INSERT INTO auditoria (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
      VALUES ($1,$2,$3,'INICIO_SESION',$3,$4)`, [
      randomUUID(), user.establecimiento_id, user.id, JSON.stringify({ ip: metadata.ip ?? null }),
    ]);
    await client.query('COMMIT');
    return session;
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function rotateRefresh(pool, jwtConfig, refreshToken, metadata, clock = () => new Date()) {
  assert(refreshToken, 401, 'REFRESH_REQUERIDO', 'La sesión debe renovarse.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT sr.*,u.nombre,u.correo,u.foto_url,u.activo,u.requiere_cambio_password,
        ue.rol,ue.activo AS membresia_activa,e.nombre AS establecimiento
      FROM sesiones_refresh sr JOIN usuarios u ON u.id=sr.usuario_id
      JOIN usuarios_establecimientos ue ON ue.usuario_id=sr.usuario_id
        AND ue.establecimiento_id=sr.establecimiento_id
      JOIN establecimientos e ON e.id=sr.establecimiento_id
      WHERE sr.token_hash=$1 FOR UPDATE OF sr`, [tokenHash(refreshToken)]);
    const session = rows[0];
    assert(session, 401, 'REFRESH_INVALIDO', 'La sesión ya no es válida.');
    if (session.revocado_en) {
      await client.query(`UPDATE sesiones_refresh SET revocado_en=COALESCE(revocado_en,$1),
        motivo_revocacion=COALESCE(motivo_revocacion,'REUTILIZACION_DETECTADA')
        WHERE usuario_id=$2 AND establecimiento_id=$3 AND revocado_en IS NULL`,
      [clock(), session.usuario_id, session.establecimiento_id]);
      await client.query('COMMIT');
      assert(false, 401, 'REFRESH_REUTILIZADO', 'La sesión fue revocada por seguridad.');
    }
    const now = clock();
    assert(new Date(session.expira_en) > now && session.activo && session.membresia_activa,
      401, 'REFRESH_EXPIRADO', 'La sesión expiró o fue revocada.');
    const user = publicUser({ ...session, id: session.usuario_id, establecimiento_id: session.establecimiento_id });
    const replacement = await createRefresh(client, user, metadata, clock);
    await client.query(`UPDATE sesiones_refresh SET usado_en=$1,revocado_en=$1,
      motivo_revocacion='ROTADO',reemplazada_por=$2 WHERE id=$3`, [now, replacement.id, session.id]);
    await client.query('COMMIT');
    return { accessToken: accessToken(user, jwtConfig), refresh: replacement, usuario: user };
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function logout(pool, refreshToken, clock = () => new Date()) {
  if (!refreshToken) return;
  await pool.query(`UPDATE sesiones_refresh SET revocado_en=COALESCE(revocado_en,$1),
    motivo_revocacion=COALESCE(motivo_revocacion,'CIERRE_SESION') WHERE token_hash=$2`,
  [clock(), tokenHash(refreshToken)]);
}

export async function logoutClient(pool, input, clock = () => new Date()) {
  const client = await pool.connect();
  const now = clock();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT sr.id,sr.usuario_id,sr.establecimiento_id
      FROM sesiones_refresh sr JOIN usuarios_establecimientos ue ON ue.usuario_id=sr.usuario_id
        AND ue.establecimiento_id=sr.establecimiento_id AND ue.rol='CLIENTE'
      WHERE sr.token_hash=$1 AND sr.revocado_en IS NULL AND sr.expira_en>$2 FOR UPDATE OF sr`,
    [tokenHash(input.refresh_token), now]);
    if (rows[0]) {
      const session = rows[0];
      await client.query(`UPDATE sesiones_refresh SET revocado_en=$1,motivo_revocacion='CIERRE_SESION'
        WHERE id=$2`, [now, session.id]);
      if (input.token_notificacion) {
        await deactivateDevice(client, { userId: session.usuario_id, tenantId: session.establecimiento_id },
          input.token_notificacion, now);
      }
    }
    await client.query('COMMIT');
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

export async function changePassword(pool, jwtConfig, { actor, input, metadata }, clock = () => new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`SELECT u.id,u.nombre,u.correo,u.password_hash,
        u.requiere_cambio_password,ue.rol,ue.establecimiento_id,e.nombre AS establecimiento
      FROM usuarios u JOIN usuarios_establecimientos ue ON ue.usuario_id=u.id
      JOIN establecimientos e ON e.id=ue.establecimiento_id
      WHERE u.id=$1 AND ue.establecimiento_id=$2 FOR UPDATE OF u`, [actor.userId, actor.tenantId]);
    assert(rows[0] && await verifyPassword(input.password_actual, rows[0].password_hash),
      400, 'PASSWORD_ACTUAL_INVALIDO', 'La contraseña actual no es correcta.');
    const passwordHash = await hashPassword(input.password_nuevo);
    const now = clock();
    await client.query(`UPDATE usuarios SET password_hash=$1,requiere_cambio_password=FALSE,
      password_actualizado_en=$2 WHERE id=$3`, [passwordHash, now, actor.userId]);
    await client.query(`UPDATE sesiones_refresh SET revocado_en=COALESCE(revocado_en,$1),
      motivo_revocacion=COALESCE(motivo_revocacion,'CAMBIO_PASSWORD')
      WHERE usuario_id=$2 AND revocado_en IS NULL`, [now, actor.userId]);
    const user = publicUser({ ...rows[0], requiere_cambio_password: false });
    const refresh = await createRefresh(client, user, metadata, clock);
    await client.query(`INSERT INTO auditoria (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
      VALUES ($1,$2,$3,'PASSWORD_CAMBIADO',$3,'{}')`, [randomUUID(), actor.tenantId, actor.userId]);
    await client.query('COMMIT');
    return { accessToken: accessToken(user, jwtConfig), refresh, usuario: user };
  } catch (error) { await rollback(client); throw error; } finally { client.release(); }
}

async function rollback(client) {
  try { await client.query('ROLLBACK'); } catch { /* Conexión no disponible. */ }
}
