import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { AppError, assert } from '../errors.js';

const FORMATOS = new Set(['jpeg', 'png', 'webp']);

export async function normalizeReceipt(file, maxBytes) {
  assert(file?.buffer?.length, 400, 'COMPROBANTE_REQUERIDO', 'Adjunte una imagen del comprobante.');
  assert(file.buffer.length <= maxBytes, 413, 'COMPROBANTE_MUY_GRANDE', 'El comprobante supera el tamaño permitido.');
  try {
    const source = sharp(file.buffer, { failOn: 'warning', limitInputPixels: 40_000_000, animated: false });
    const metadata = await source.metadata();
    assert(FORMATOS.has(metadata.format) && (metadata.pages ?? 1) === 1,
      415, 'TIPO_IMAGEN_INVALIDO', 'Use una imagen JPEG, PNG o WebP no animada.');
    const buffer = await source.rotate().resize({
      width: 4096,
      height: 4096,
      fit: 'inside',
      withoutEnlargement: true,
    }).flatten({ background: '#ffffff' }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    assert(buffer.length <= maxBytes, 413, 'COMPROBANTE_MUY_GRANDE', 'La imagen normalizada supera el tamaño permitido.');
    return { buffer, sha256: createHash('sha256').update(buffer).digest('hex'), mime: 'image/jpeg' };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(415, 'IMAGEN_INVALIDA', 'El archivo no es una imagen válida o está dañado.');
  }
}

export async function normalizePublicationImage(file, maxBytes) {
  assert(file?.buffer?.length, 400, 'IMAGEN_REQUERIDA', 'Adjunte una imagen para la publicación.');
  try {
    return await normalizeReceipt(file, maxBytes);
  } catch (error) {
    if (error.code === 'COMPROBANTE_REQUERIDO') {
      throw new AppError(400, 'IMAGEN_REQUERIDA', 'Adjunte una imagen para la publicación.');
    }
    if (error.code === 'COMPROBANTE_MUY_GRANDE') {
      throw new AppError(413, 'IMAGEN_MUY_GRANDE', 'La imagen supera el tamaño permitido.');
    }
    throw error;
  }
}
