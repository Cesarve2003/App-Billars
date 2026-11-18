import jwt from 'jsonwebtoken';
import { AppError, assert } from '../errors.js';

const ROLES = new Set(['ADMIN', 'CAJERO', 'CLIENTE']);

function bearerToken(header = '') {
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new AppError(401, 'TOKEN_REQUERIDO', 'Se requiere autenticación.');
  return match[1];
}

export function authenticate(pool, jwtConfig) {
  return async (req, _res, next) => {
    try {
      const claims = jwt.verify(bearerToken(req.headers.authorization), jwtConfig.secret, {
        issuer: jwtConfig.issuer,
        audience: jwtConfig.audience,
        algorithms: ['HS256'],
      });
      assert(typeof claims.sub === 'string' && typeof claims.establecimiento_id === 'string'
        && typeof claims.rol === 'string' && ROLES.has(claims.rol),
      401, 'TOKEN_INVALIDO', 'El token no contiene una identidad válida.');
      const { rows } = await pool.query(`
        SELECT ue.rol,u.nombre,u.correo,u.foto_url,u.requiere_cambio_password,e.nombre AS establecimiento
        FROM usuarios_establecimientos ue
        JOIN usuarios u ON u.id=ue.usuario_id
        JOIN establecimientos e ON e.id=ue.establecimiento_id
        WHERE ue.usuario_id=$1 AND ue.establecimiento_id=$2 AND ue.rol=$3
          AND ue.activo=TRUE AND u.activo=TRUE
      `, [claims.sub, claims.establecimiento_id, claims.rol]);
      assert(rows[0], 403, 'ACCESO_REVOCADO', 'El acceso al establecimiento no está activo.');
      req.actor = {
        userId: claims.sub, tenantId: claims.establecimiento_id, role: rows[0].rol,
        nombre: rows[0].nombre, correo: rows[0].correo, foto_url: rows[0].foto_url,
        establecimiento: rows[0].establecimiento,
        requiere_cambio_password: rows[0].requiere_cambio_password,
      };
      next();
    } catch (error) {
      if (error instanceof AppError) return next(error);
      return next(new AppError(401, 'TOKEN_INVALIDO', 'El token no es válido o expiró.'));
    }
  };
}

export function requireRoles(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.actor?.role)) {
      return next(new AppError(403, 'ROL_INSUFICIENTE', 'No tiene permisos para esta operación.'));
    }
    return next();
  };
}

export function requireUpdatedPassword(req, _res, next) {
  if (req.actor?.requiere_cambio_password) {
    return next(new AppError(403, 'CAMBIO_PASSWORD_REQUERIDO',
      'Debe cambiar la contraseña temporal antes de operar el sistema.'));
  }
  return next();
}
