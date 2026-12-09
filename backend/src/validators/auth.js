import { z } from 'zod';
import { uuid } from './pagos.js';
import { fcmToken } from './notificaciones.js';
import { emailAddress } from './campos.js';

const email = emailAddress();
const password = z.string().min(10).max(128);

export const loginSchema = z.object({
  correo: email,
  password,
  establecimiento_id: uuid.optional(),
}).strict();

const authToken = z.string().trim().min(20).max(10000);
export const firebaseClientLoginSchema = z.object({ id_token: authToken }).strict();
export const clientRefreshSchema = z.object({ refresh_token: authToken }).strict();
export const clientLogoutSchema = z.object({
  refresh_token: authToken, token_notificacion: fcmToken.optional(),
}).strict();

export const changePasswordSchema = z.object({
  password_actual: password,
  password_nuevo: password,
}).strict().refine((data) => data.password_actual !== data.password_nuevo, {
  message: 'La nueva contraseña debe ser diferente.', path: ['password_nuevo'],
});

export const createCashierSchema = z.object({
  nombre: z.string().trim().min(2).max(120),
  correo: email,
  password_temporal: password,
}).strict();

export const staffParamsSchema = z.object({ usuarioId: uuid }).strict();
export const updateStaffSchema = z.object({ activo: z.boolean() }).strict();
export const resetStaffPasswordSchema = z.object({ password_temporal: password }).strict();
