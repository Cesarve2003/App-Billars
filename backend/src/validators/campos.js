import { z } from 'zod';

export const calendarDate = z.iso.date();
export const emailAddress = (max = 254) => z.string().trim().toLowerCase().pipe(z.email().max(max));

export const phoneNumber = z.string().trim().max(40).refine((value) => {
  const digits = value.replace(/\D/g, '');
  return value === '' || (/^\+?[\d(][\d ()-]*$/.test(value) && digits.length >= 7 && digits.length <= 15);
}, { message: 'Ingrese un teléfono de entre 7 y 15 dígitos, sin letras.' });

export const timeZone = z.string().trim().min(1).max(80).refine((value) => {
  try { new Intl.DateTimeFormat('es-EC', { timeZone: value }).format(); return true; }
  catch { return false; }
}, { message: 'La zona horaria no es válida. Ejemplo: America/Guayaquil.' });

// Los parámetros URL son texto: no aceptar exponentes, signos, vacíos o fracciones como enteros.
export const queryInteger = (min, max = Number.MAX_SAFE_INTEGER) => z.string()
  .regex(/^\d+$/, 'Ingrese solo números enteros.').transform(Number)
  .pipe(z.number().int().min(min).max(max));
