import { z } from 'zod';
import { calendarDate, queryInteger } from './campos.js';

export const staffHistoryParamsSchema = z.object({
  tipo: z.enum(['sesiones', 'cobros', 'consumos', 'inventario', 'caja', 'auditoria']),
}).strict();

export const personalHistoryParamsSchema = z.object({
  tipo: z.enum(['sesiones', 'cobros', 'consumos']),
}).strict();

export const historyQuerySchema = z.object({
  desde: calendarDate.optional(),
  hasta: calendarDate.optional(),
  limite: queryInteger(1, 100).default(25),
  offset: queryInteger(0).default(0),
}).strict().refine((value) => !value.desde || !value.hasta || value.desde <= value.hasta, {
  message: 'La fecha inicial no puede ser posterior a la final.', path: ['desde'],
});
