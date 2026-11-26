import { z } from 'zod';
import { AppError, assert } from '../errors.js';
import { readMethodReceipt, readReceipt } from '../services/comprobantes.js';
import { normalizeReceipt } from '../services/imagenes.js';
import { registerPayment, registerTransfer } from '../services/pagos.js';
import { checkoutPaymentSchema, paymentSchema } from '../validators/pagos.js';

const idempotencySchema = z.uuid();

function parsePaymentData(value) {
  assert(typeof value === 'string', 400, 'DATOS_REQUERIDOS', 'Incluya el campo multipart «pago».');
  try {
    return paymentSchema.parse(JSON.parse(value));
  } catch (error) {
    if (error instanceof SyntaxError) throw new AppError(400, 'JSON_INVALIDO', 'El campo «pago» no contiene JSON válido.');
    throw error;
  }
}

function parseCheckoutData(value) {
  assert(typeof value === 'string', 400, 'DATOS_REQUERIDOS', 'Incluya el campo multipart «pago».');
  try {
    return checkoutPaymentSchema.parse(JSON.parse(value));
  } catch (error) {
    if (error instanceof SyntaxError) throw new AppError(400, 'JSON_INVALIDO', 'El campo «pago» no contiene JSON válido.');
    throw error;
  }
}

export function createPaymentController({ pool, storage, maxReceiptBytes }) {
  return {
    checkout: async (req, res) => {
      const key = idempotencySchema.safeParse(req.get('Idempotency-Key'));
      assert(key.success, 400, 'CLAVE_IDEMPOTENCIA_INVALIDA', 'Envíe Idempotency-Key como UUID.');
      const input = parseCheckoutData(req.body.pago);
      const files = Array.isArray(req.files) ? req.files : [];
      const images = await Promise.all(files.map((file) => normalizeReceipt(file, maxReceiptBytes)));
      const result = await registerPayment(pool, storage, {
        actor: req.actor, sessionId: req.params.sessionId, input, key: key.data, images,
      });
      res.status(result.repetido ? 200 : 201).json(result);
    },

    transfer: async (req, res) => {
      const key = idempotencySchema.safeParse(req.get('Idempotency-Key'));
      assert(key.success, 400, 'CLAVE_IDEMPOTENCIA_INVALIDA', 'Envíe Idempotency-Key como UUID.');
      // `pago` es el contrato público. `datos` se conserva temporalmente para
      // clientes de la primera iteración y puede retirarse al versionar la API.
      const input = parsePaymentData(req.body.pago ?? req.body.datos);
      const image = await normalizeReceipt(req.file, maxReceiptBytes);
      const result = await registerTransfer(pool, storage, {
        actor: req.actor,
        sessionId: req.params.sessionId,
        input,
        key: key.data,
        image,
      });
      res.status(result.repetido ? 200 : 201).json(result);
    },

    receipt: async (req, res) => {
      const receipt = await readReceipt(pool, storage, req.params.paymentId, req.actor.tenantId);
      res.set({
        'Content-Type': receipt.comprobante_mime,
        'Content-Length': receipt.buffer.length,
        'Content-Disposition': `inline; filename="comprobante-${receipt.id}.jpg"`,
        'Cache-Control': 'private, no-store, max-age=0',
        Pragma: 'no-cache',
      });
      res.send(receipt.buffer);
    },

    methodReceipt: async (req, res) => {
      const receipt = await readMethodReceipt(pool, storage, req.params.paymentId, req.actor.tenantId);
      res.set({
        'Content-Type': receipt.comprobante_mime,
        'Content-Length': receipt.buffer.length,
        'Content-Disposition': `inline; filename="comprobante-${receipt.id}.jpg"`,
        'Cache-Control': 'private, no-store, max-age=0',
        Pragma: 'no-cache',
      });
      res.send(receipt.buffer);
    },
  };
}
