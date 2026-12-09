import { z } from 'zod';
import { queryInteger } from './campos.js';

export const chatMessageParamsSchema = z.object({ messageId: z.uuid() }).strict();
export const chatUserParamsSchema = z.object({ userId: z.uuid() }).strict();
export const chatReportParamsSchema = z.object({ reportId: z.uuid() }).strict();

export const chatListSchema = z.object({
  limite: queryInteger(1, 100).default(50),
  offset: queryInteger(0).default(0),
}).strict();

export const chatReportListSchema = chatListSchema.extend({
  estado: z.enum(['PENDIENTE', 'ATENDIDO', 'DESCARTADO', 'TODOS']).default('PENDIENTE'),
}).strict();

export const createChatMessageSchema = z.object({
  contenido: z.string().trim().min(1).max(1000),
}).strict();

export const chatReasonSchema = z.object({
  motivo: z.string().trim().min(3).max(500),
}).strict();

export const chatPinSchema = z.object({ fijado: z.boolean() }).strict();

export const chatSilenceSchema = z.object({
  motivo: z.string().trim().min(3).max(500),
  duracion_horas: z.number().int().min(1).max(720),
}).strict();

export const chatResolveReportSchema = z.object({
  estado: z.enum(['ATENDIDO', 'DESCARTADO']),
  nota: z.string().trim().min(3).max(500),
}).strict();
