import { randomUUID } from 'node:crypto';
import { AppError, assert } from '../errors.js';
import { issueSession } from './auth.js';

function identityName(identity, email) {
  const candidate = typeof identity.name === 'string' ? identity.name.trim() : '';
  return (candidate || email.split('@')[0] || 'Jugador').slice(0, 120);
}

function identityPhoto(identity) {
  if (typeof identity.picture !== 'string' || identity.picture.length > 2048) return null;
  return identity.picture.startsWith('https://') ? identity.picture : null;
}

async function verifyIdentity(firebaseAuth, idToken) {
  assert(firebaseAuth, 503, 'FIREBASE_NO_CONFIGURADO', 'La autenticación de clientes aún no está configurada.');
  try {
    return await firebaseAuth.verifyIdToken(idToken);
  } catch {
    throw new AppError(401, 'FIREBASE_TOKEN_INVALIDO', 'La identidad de Firebase no es válida o expiró.');
  }
}

export async function loginFirebaseClient(pool, jwtConfig, {
  firebaseAuth, mobileTenantId, input, metadata,
}, clock = () => new Date()) {
  const identity = await verifyIdentity(firebaseAuth, input.id_token);
  const email = typeof identity.email === 'string' ? identity.email.trim().toLowerCase() : '';
  assert(email && identity.email_verified === true, 403, 'CORREO_NO_VERIFICADO',
    'Verifica tu correo antes de ingresar a App Billars.');
  assert(typeof identity.uid === 'string' && identity.uid.length <= 128,
    401, 'FIREBASE_TOKEN_INVALIDO', 'La identidad de Firebase no contiene un usuario válido.');
  assert(mobileTenantId, 503, 'LOCAL_MOVIL_NO_CONFIGURADO', 'El establecimiento móvil aún no está configurado.');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const establishment = await client.query('SELECT id,nombre FROM establecimientos WHERE id=$1', [mobileTenantId]);
    assert(establishment.rows[0], 503, 'LOCAL_MOVIL_NO_CONFIGURADO', 'El establecimiento móvil no existe.');

    const found = await client.query(`SELECT u.* FROM usuarios u
      WHERE u.firebase_uid=$1 OR lower(u.correo)=lower($2)
      ORDER BY CASE WHEN u.firebase_uid=$1 THEN 0 ELSE 1 END
      LIMIT 1 FOR UPDATE`, [identity.uid, email]);
    let user = found.rows[0];
    if (user) {
      assert(user.activo, 403, 'CUENTA_CLIENTE_INACTIVA', 'Tu cuenta de cliente está desactivada.');
      assert(!user.firebase_uid || user.firebase_uid === identity.uid, 409, 'CORREO_VINCULADO',
        'El correo ya está vinculado a otra identidad.');
      const memberships = await client.query('SELECT rol FROM usuarios_establecimientos WHERE usuario_id=$1', [user.id]);
      assert(!memberships.rows.some((membership) => ['ADMIN', 'CAJERO'].includes(membership.rol)),
        409, 'CUENTA_PERSONAL_SEPARADA', 'Utiliza un correo diferente al de tu cuenta de personal.');
      const updated = await client.query(`UPDATE usuarios SET firebase_uid=$1,nombre=$2,correo=$3,
          foto_url=$4 WHERE id=$5 RETURNING *`, [
        identity.uid, identityName(identity, email), email, identityPhoto(identity), user.id,
      ]);
      [user] = updated.rows;
    } else {
      const id = randomUUID();
      const inserted = await client.query(`INSERT INTO usuarios
        (id,nombre,correo,firebase_uid,foto_url) VALUES ($1,$2,$3,$4,$5) RETURNING *`, [
        id, identityName(identity, email), email, identity.uid, identityPhoto(identity),
      ]);
      [user] = inserted.rows;
    }

    const membership = await client.query(`SELECT rol,activo FROM usuarios_establecimientos
      WHERE usuario_id=$1 AND establecimiento_id=$2 FOR UPDATE`, [user.id, mobileTenantId]);
    if (membership.rows[0]) {
      assert(membership.rows[0].rol === 'CLIENTE' && membership.rows[0].activo,
        403, 'MEMBRESIA_CLIENTE_INACTIVA', 'Tu acceso como cliente no está activo en este establecimiento.');
    } else {
      await client.query(`INSERT INTO usuarios_establecimientos
        (usuario_id,establecimiento_id,rol) VALUES ($1,$2,'CLIENTE')`, [user.id, mobileTenantId]);
    }

    const sessionUser = {
      ...user, rol: 'CLIENTE', establecimiento_id: mobileTenantId,
      establecimiento: establishment.rows[0].nombre, requiere_cambio_password: false,
    };
    const session = await issueSession(client, jwtConfig, sessionUser, metadata, clock);
    await client.query(`INSERT INTO auditoria (id,establecimiento_id,usuario_id,accion,entidad_id,datos)
      VALUES ($1,$2,$3,'CLIENTE_AUTENTICADO_FIREBASE',$3,$4)`, [
      randomUUID(), mobileTenantId, user.id, JSON.stringify({ proveedor: identity.firebase?.sign_in_provider ?? null }),
    ]);
    await client.query('COMMIT');
    return session;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Sin conexión para revertir. */ }
    throw error;
  } finally { client.release(); }
}
