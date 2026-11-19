import assert from 'node:assert/strict';
import test from 'node:test';
import { paymentSuccessNotice } from './client-events';

test('convierte un evento pago:exitoso en un aviso visible', () => {
  assert.deepEqual(paymentSuccessNotice({
    evento_id: 'event-1', pago_id: 'payment-1', numero_comprobante: 'TRF-1001',
    monto_centavos: 750, validado_en: '2026-11-19T12:00:00.000Z',
  }), {
    eventId: 'event-1', paymentId: 'payment-1', receiptNumber: 'TRF-1001',
    amountCents: 750, validatedAt: '2026-11-19T12:00:00.000Z',
  });
});

test('ignora eventos de pago incompletos', () => {
  assert.equal(paymentSuccessNotice(null), null);
  assert.equal(paymentSuccessNotice({ evento_id: 'event-1', monto_centavos: 0 }), null);
});
