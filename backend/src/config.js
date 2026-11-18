import 'dotenv/config';
import { resolve } from 'node:path';
import { z } from 'zod';

const env = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_ISSUER: z.string().default('app-billars'),
  JWT_AUDIENCE: z.string().default('app-billars-pos'),
  POS_ORIGIN: z.url().default('http://localhost:5173'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  UPLOAD_DIR: z.string().default('.data/comprobantes'),
  MAX_RECEIPT_BYTES: z.coerce.number().int().min(1024).max(20 * 1024 * 1024).default(8 * 1024 * 1024),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FIREBASE_PROJECT_ID: z.string().trim().min(1).optional(),
  MOBILE_ESTABLISHMENT_ID: z.uuid().default('10000000-0000-4000-8000-000000000001'),
}).parse(process.env);

export const config = {
  databaseUrl: env.DATABASE_URL,
  jwtSecret: env.JWT_SECRET,
  jwtIssuer: env.JWT_ISSUER,
  jwtAudience: env.JWT_AUDIENCE,
  origin: env.POS_ORIGIN,
  port: env.PORT,
  uploadDir: resolve(env.UPLOAD_DIR),
  maxReceiptBytes: env.MAX_RECEIPT_BYTES,
  production: env.NODE_ENV === 'production',
  firebaseProjectId: env.FIREBASE_PROJECT_ID ?? null,
  mobileTenantId: env.MOBILE_ESTABLISHMENT_ID,
};
