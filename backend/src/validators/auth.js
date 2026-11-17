import { z } from 'zod';
import { uuid } from './pagos.js';

const email = z.email().trim().toLowerCase().max(254);
const password = z.string().min(10).max(128);

export const loginSchema = z.object({
  correo: email,
  password,
  establecimiento_id: uuid.optional(),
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
