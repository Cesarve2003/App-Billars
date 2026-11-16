import { z } from 'zod';

export const shiftParamsSchema = z.object({ shiftId: z.uuid() }).strict();

export const openShiftSchema = z.object({
  fondo_inicial_centavos: z.number().int().min(0).max(1000000000).default(0),
}).strict();

export const closeShiftSchema = z.object({
  efectivo_contado_centavos: z.number().int().min(0).max(1000000000),
  observacion: z.string().trim().max(500).nullable().optional(),
}).strict();

export const cashMovementSchema = z.object({
  tipo: z.enum(['EGRESO', 'RETIRO']),
  monto_centavos: z.number().int().min(1).max(1000000000),
  motivo: z.string().trim().min(3).max(500),
}).strict();
