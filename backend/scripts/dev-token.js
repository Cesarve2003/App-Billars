import jwt from 'jsonwebtoken';
import { config } from '../src/config.js';

if (process.env.NODE_ENV === 'production') throw new Error('Este script no está disponible en producción.');
const userId = process.env.DEV_USER_ID ?? '20000000-0000-4000-8000-000000000001';
const tenantId = process.env.DEV_TENANT_ID ?? '10000000-0000-4000-8000-000000000001';
const role = process.env.DEV_ROLE ?? 'ADMIN';
if (!['ADMIN', 'CAJERO'].includes(role)) throw new Error('DEV_ROLE debe ser ADMIN o CAJERO.');
console.log(jwt.sign({ establecimiento_id: tenantId, rol: role }, config.jwtSecret, {
  subject: userId,
  issuer: config.jwtIssuer,
  audience: config.jwtAudience,
  algorithm: 'HS256',
  expiresIn: '8h',
}));
