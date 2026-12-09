import { z } from 'zod';
import { queryInteger } from './campos.js';

export const clientSearchSchema = z.object({
  busqueda: z.string().trim().max(120).default(''),
  limite: queryInteger(1, 100).default(50),
}).strict();
