import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use una fecha YYYY-MM-DD.').refine(
  (value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)),
  { message: 'La fecha no es válida.' },
);

export const staffHistoryParamsSchema = z.object({
  tipo: z.enum(['sesiones', 'cobros', 'consumos', 'inventario', 'caja', 'auditoria']),
}).strict();

export const personalHistoryParamsSchema = z.object({
  tipo: z.enum(['sesiones', 'cobros', 'consumos']),
}).strict();

export const historyQuerySchema = z.object({
  desde: date.optional(),
  hasta: date.optional(),
  limite: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
}).strict().refine((value) => !value.desde || !value.hasta || value.desde <= value.hasta, {
  message: 'La fecha inicial no puede ser posterior a la final.', path: ['desde'],
});
