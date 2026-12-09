import { z } from 'zod';

export const tableSessionParamsSchema = z.object({ mesaId: z.uuid() }).strict();
export const sessionOperationParamsSchema = z.object({ sessionId: z.uuid() }).strict();
export const playerParamsSchema = z.object({ sessionId: z.uuid(), playerId: z.uuid() }).strict();

const player = z.object({
  usuario_id: z.uuid().nullable().optional(),
  alias: z.string().trim().min(1).max(60),
}).strict();

export const openSessionSchema = z.object({
  modalidad: z.enum(['LIBRE', 'PROGRAMADA']),
  duracion_programada_segundos: z.number().int().min(60).max(86400).nullable().optional(),
  hora_inicio: z.iso.datetime({ offset: true }).optional(),
  jugadores: z.array(player).min(1).max(4),
}).strict().superRefine((input, ctx) => {
  if (input.modalidad === 'PROGRAMADA' && !input.duracion_programada_segundos) {
    ctx.addIssue({ code: 'custom', path: ['duracion_programada_segundos'], message: 'Indique la duración programada.' });
  }
  if (input.modalidad === 'LIBRE' && input.duracion_programada_segundos) {
    ctx.addIssue({ code: 'custom', path: ['duracion_programada_segundos'], message: 'El tiempo libre no usa duración programada.' });
  }
  const aliases = input.jugadores.map((item) => item.alias.toLocaleLowerCase('es'));
  if (new Set(aliases).size !== aliases.length) {
    ctx.addIssue({ code: 'custom', path: ['jugadores'], message: 'No repita jugadores en la apertura.' });
  }
  const linkedUsers = input.jugadores.filter((item) => item.usuario_id).map((item) => item.usuario_id);
  if (new Set(linkedUsers).size !== linkedUsers.length) {
    ctx.addIssue({ code: 'custom', path: ['jugadores'], message: 'No repita clientes registrados en la apertura.' });
  }
});

export const reasonSchema = z.object({
  motivo: z.string().trim().min(3).max(500),
}).strict();

export const closeZeroBalanceSchema = reasonSchema.extend({
  version_cuenta: z.number().int().positive(),
}).strict();

export const extendSessionSchema = z.object({
  segundos: z.number().int().min(60).max(86400),
  motivo: z.string().trim().min(3).max(500),
}).strict();

export const changeModalitySchema = z.object({
  modalidad: z.enum(['LIBRE', 'PROGRAMADA']),
  duracion_programada_segundos: z.number().int().min(60).max(86400).nullable().optional(),
  motivo: z.string().trim().min(3).max(500),
}).strict().superRefine((input, ctx) => {
  if (input.modalidad === 'PROGRAMADA' && !input.duracion_programada_segundos) {
    ctx.addIssue({ code: 'custom', path: ['duracion_programada_segundos'], message: 'Indique la nueva duración programada.' });
  }
  if (input.modalidad === 'LIBRE' && input.duracion_programada_segundos) {
    ctx.addIssue({ code: 'custom', path: ['duracion_programada_segundos'], message: 'El tiempo libre no usa duración programada.' });
  }
});

export const addPlayerSchema = player;
