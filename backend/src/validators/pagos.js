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

const transferPortion = z.object({
  monto_centavos: z.number().int().min(1).max(1000000000),
  numero_comprobante: z.string().trim().min(3).max(80).regex(/^[^\r\n\t]+$/)
    .transform((value) => value.toUpperCase()),
  verificado_visualmente: z.literal(true),
  comprobante_indice: z.number().int().min(0).max(7),
}).strict();

const playerAllocation = z.object({
  jugador_id: uuid.optional(),
  efectivo_centavos: z.number().int().min(0).max(1000000000).default(0),
  transferencia: transferPortion.optional(),
}).strict().superRefine((data, ctx) => {
  if (data.efectivo_centavos + (data.transferencia?.monto_centavos ?? 0) <= 0) {
    ctx.addIssue({ code: 'custom', message: 'Cada integrante debe cancelar un valor positivo.' });
  }
});

export const checkoutPaymentSchema = z.object({
  modo: z.enum(['TOTAL', 'PARCIAL']),
  version_cuenta: z.number().int().positive(),
  monto_esperado_centavos: z.number().int().min(1).max(1000000000),
  asignaciones: z.array(playerAllocation).min(1).max(5),
}).strict().superRefine((data, ctx) => {
  const playerIds = data.asignaciones.map((entry) => entry.jugador_id ?? null);
  if (new Set(playerIds).size !== playerIds.length) {
    ctx.addIssue({ code: 'custom', message: 'No repita integrantes en el mismo cobro.' });
  }
  const amount = data.asignaciones.reduce((total, entry) => total
    + entry.efectivo_centavos + (entry.transferencia?.monto_centavos ?? 0), 0);
  if (amount !== data.monto_esperado_centavos) {
    ctx.addIssue({ code: 'custom', message: 'Las formas de pago no coinciden con el total indicado.' });
  }
  const indexes = data.asignaciones.flatMap((entry) => entry.transferencia
    ? [entry.transferencia.comprobante_indice] : []);
  if (new Set(indexes).size !== indexes.length) {
    ctx.addIssue({ code: 'custom', message: 'Cada transferencia requiere su propio comprobante.' });
  }
  const receipts = data.asignaciones.flatMap((entry) => entry.transferencia
    ? [entry.transferencia.numero_comprobante] : []);
  if (new Set(receipts).size !== receipts.length) {
    ctx.addIssue({ code: 'custom', message: 'No repita números de comprobante.' });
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
