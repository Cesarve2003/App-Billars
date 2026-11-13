import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../errors.js';

export function notFound(_req, _res, next) {
  next(new AppError(404, 'RUTA_NO_ENCONTRADA', 'La ruta solicitada no existe.'));
}

export function errorHandler(error, _req, res, _next) {
  if (error instanceof ZodError) {
    return res.status(400).json({
      error: { code: 'DATOS_INVALIDOS', message: 'Revise los datos enviados.', details: error.issues },
    });
  }
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({
      error: { code: tooLarge ? 'COMPROBANTE_MUY_GRANDE' : 'MULTIPART_INVALIDO', message: tooLarge
        ? 'El comprobante supera el tamaño permitido.' : 'La carga multipart no es válida.' },
    });
  }
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({ error: { code: 'JSON_INVALIDO', message: 'El JSON enviado no es válido.' } });
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  const body = { code: error.code ?? 'ERROR_INTERNO', message: status === 500
    ? 'No se pudo completar la operación.' : error.message };
  if (error.details) body.details = error.details;
  if (status === 500) console.error(error);
  return res.status(status).json({ error: body });
}
