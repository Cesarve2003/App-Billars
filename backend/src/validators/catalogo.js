import { z } from 'zod';

export const categoryParamsSchema = z.object({ categoryId: z.uuid() }).strict();
export const supplierParamsSchema = z.object({ supplierId: z.uuid() }).strict();
export const productParamsSchema = z.object({ productId: z.uuid() }).strict();

export const createCategorySchema = z.object({
  nombre: z.string().trim().min(1).max(80),
}).strict();

export const updateCategorySchema = z.object({
  nombre: z.string().trim().min(1).max(80).optional(),
  activo: z.boolean().optional(),
}).strict().refine((input) => Object.keys(input).length > 0, { message: 'Incluya al menos un cambio.' });

export const createSupplierSchema = z.object({
  nombre: z.string().trim().min(1).max(120),
  contacto: z.string().trim().max(120).nullable().optional(),
  telefono: z.string().trim().max(40).nullable().optional(),
  correo: z.email().max(160).nullable().optional(),
}).strict();

export const updateSupplierSchema = createSupplierSchema.partial().extend({
  activo: z.boolean().optional(),
}).strict().refine((input) => Object.keys(input).length > 0, { message: 'Incluya al menos un cambio.' });

export const createProductSchema = z.object({
  nombre: z.string().trim().min(1).max(120),
  categoria_id: z.uuid().nullable().optional(),
  precio_centavos: z.number().int().min(1).max(100000000),
  costo_unitario_centavos: z.number().int().min(0).max(100000000).default(0),
  stock_minimo: z.number().int().min(0).max(1000000).default(0),
}).strict();

export const updateProductSchema = createProductSchema.partial().extend({
  activo: z.boolean().optional(),
}).strict().refine((input) => Object.keys(input).length > 0, { message: 'Incluya al menos un cambio.' });

export const stockEntrySchema = z.object({
  cantidad: z.number().int().min(1).max(1000000),
  proveedor_id: z.uuid(),
  costo_unitario_centavos: z.number().int().min(0).max(100000000),
  fecha_documento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(
    (value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)),
    { message: 'La fecha no es válida.' },
  ).optional(),
  observaciones: z.string().trim().min(1).max(1000),
}).strict();

export const stockAdjustmentSchema = z.object({
  nuevo_stock: z.number().int().min(0).max(1000000000),
  observaciones: z.string().trim().min(1).max(1000),
}).strict();
