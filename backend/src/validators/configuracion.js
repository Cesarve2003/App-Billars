import { z } from 'zod';
import { emailAddress, phoneNumber, timeZone } from './campos.js';

export const tableParamsSchema = z.object({ mesaId: z.uuid() }).strict();

const optionalText = (max) => z.string().trim().max(max).nullable().optional();

export const establishmentConfigurationSchema = z.object({
  nombre: z.string().trim().min(2).max(120).optional(),
  direccion: optionalText(240),
  telefono: phoneNumber.nullable().optional(),
  correo: emailAddress(160).nullable().optional(),
  redes: z.record(z.string().max(40), z.url().max(500)).refine(
    (value) => Object.keys(value).length <= 10,
    { message: 'No registre más de 10 redes sociales.' },
  ).optional(),
  moneda: z.string().regex(/^[A-Z]{3}$/).optional(),
  zona_horaria: timeZone.optional(),
  tarifa_hora_centavos: z.number().int().min(1).max(1000000).optional(),
  abierto: z.boolean().optional(),
}).strict().refine((input) => Object.keys(input).length > 0, { message: 'Incluya al menos un cambio.' });

export const createTableSchema = z.object({
  numero: z.number().int().min(1).max(9999),
  nombre: z.string().trim().min(1).max(80).nullable().optional(),
}).strict();

export const updateTableSchema = z.object({
  numero: z.number().int().min(1).max(9999).optional(),
  nombre: z.string().trim().min(1).max(80).nullable().optional(),
  activo: z.boolean().optional(),
  estado: z.enum(['DISPONIBLE', 'MANTENIMIENTO']).optional(),
}).strict().refine((input) => Object.keys(input).length > 0, { message: 'Incluya al menos un cambio.' });
