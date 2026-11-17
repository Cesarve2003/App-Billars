import { z } from 'zod';

export const uuid = z.uuid();
export const sessionParamsSchema = z.object({ sessionId: uuid }).strict();
export const paymentParamsSchema = z.object({ paymentId: uuid }).strict();
export const consumptionParamsSchema = z.object({ sessionId: uuid, consumptionId: uuid }).strict();
const item = z.object({
  consumo_id: uuid,
  cantidad: z.number().int().min(1).max(1000),
}).strict();

export const paymentSchema = z.object({
  modo: z.enum(['TOTAL', 'PARCIAL']),
  numero_comprobante: z.string().trim().min(3).max(80).regex(/^[^\r\n\t]+$/)
    .transform((value) => value.toUpperCase()),
  version_cuenta: z.number().int().positive(),
  monto_esperado_centavos: z.number().int().min(1).max(1000000000),
  verificado_visualmente: z.literal(true),
  jugador_id: uuid.optional(),
  monto_tiempo_centavos: z.number().int().min(0).max(1000000000).default(0),
  items: z.array(item).max(100).default([]),
}).strict().superRefine((data, ctx) => {
  if (new Set(data.items.map((entry) => entry.consumo_id)).size !== data.items.length) {
    ctx.addIssue({ code: 'custom', message: 'No repita consumos.' });
  }
  if (data.modo === 'TOTAL' && (data.items.length || data.monto_tiempo_centavos)) {
    ctx.addIssue({ code: 'custom', message: 'El cobro total se calcula automáticamente.' });
  }
  if (data.modo === 'PARCIAL' && !data.items.length && !data.monto_tiempo_centavos) {
    ctx.addIssue({ code: 'custom', message: 'Seleccione productos o un monto de tiempo.' });
  }
});

export const consumptionSchema = z.object({
  producto_id: uuid,
  cantidad: z.number().int().min(1).max(1000),
}).strict();

export const cancelConsumptionSchema = z.object({
  motivo: z.string().trim().min(3).max(500),
}).strict();

export const timeChargeAdjustmentSchema = z.object({
  version_cuenta: z.number().int().positive(),
  monto_tiempo_centavos: z.number().int().min(0).max(1000000000),
  motivo: z.string().trim().min(3).max(500).optional(),
}).strict();
