import { AppError } from '../errors.js';
import { findMethodReceipt, findReceipt } from '../models/pagos.js';

export async function readReceipt(pool, storage, paymentId, tenantId) {
  const receipt = await findReceipt(pool, paymentId, tenantId);
  try {
    return { ...receipt, buffer: await storage.read(receipt.comprobante_storage_key) };
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new AppError(503, 'EVIDENCIA_NO_DISPONIBLE', 'La evidencia registrada no está disponible.');
    }
    throw error;
  }
}

export async function readMethodReceipt(pool, storage, methodId, tenantId) {
  const receipt = await findMethodReceipt(pool, methodId, tenantId);
  try {
    return { ...receipt, buffer: await storage.read(receipt.comprobante_storage_key) };
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new AppError(503, 'EVIDENCIA_NO_DISPONIBLE', 'La evidencia registrada no está disponible.');
    }
    throw error;
  }
}
