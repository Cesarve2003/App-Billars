import { z } from 'zod';

export const clientSearchSchema = z.object({
  busqueda: z.string().trim().max(120).default(''),
  limite: z.coerce.number().int().min(1).max(100).default(50),
}).strict();
