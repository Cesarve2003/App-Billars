import { z } from 'zod';

const dateTime = z.iso.datetime({ offset: true });

export const publicationParamsSchema = z.object({ publicationId: z.uuid() }).strict();

export const publicationListSchema = z.object({
  limite: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  estado: z.enum(['PUBLICADA', 'RETIRADA', 'TODAS']).default('TODAS'),
}).strict();

export const feedListSchema = z.object({
  limite: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();

export const createPublicationSchema = z.object({
  tipo: z.enum(['NOTICIA', 'PROMOCION', 'TORNEO']),
  titulo: z.string().trim().min(3).max(160),
  contenido: z.string().trim().min(3).max(5000),
  vigente_desde: dateTime.optional(),
  vigente_hasta: dateTime,
}).strict().refine((data) => !data.vigente_desde
  || new Date(data.vigente_hasta) > new Date(data.vigente_desde), {
  message: 'La fecha final debe ser posterior a la fecha inicial.', path: ['vigente_hasta'],
});

export const updatePublicationSchema = z.object({
  version: z.number().int().positive(),
  tipo: z.enum(['NOTICIA', 'PROMOCION', 'TORNEO']).optional(),
  titulo: z.string().trim().min(3).max(160).optional(),
  contenido: z.string().trim().min(3).max(5000).optional(),
  vigente_desde: dateTime.optional(),
  vigente_hasta: dateTime.optional(),
}).strict().refine((data) => Object.keys(data).some((key) => key !== 'version'), {
  message: 'Incluya al menos un cambio además de la versión.',
});

export const withdrawPublicationSchema = z.object({
  version: z.number().int().positive(),
  motivo: z.string().trim().min(3).max(500),
}).strict();
