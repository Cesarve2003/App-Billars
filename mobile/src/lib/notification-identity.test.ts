import assert from 'node:assert/strict';
import test from 'node:test';
import { isPaymentForUser, isPushForUser } from './notification-identity';
import { notificationBehavior } from './notification-presentation';

const iter = { id: 'iter', establecimiento_id: 'local-1' };
const cesar = { id: 'cesar', establecimiento_id: 'local-1' };

test('un aviso pendiente de Iter no se muestra bajo César ni sin sesión', () => {
  const data = { tipo: 'PAGO_REGISTRADO', destinatario_usuario_id: 'iter', establecimiento_id: 'local-1' };
  assert.equal(isPushForUser(data, iter), true);
  assert.equal(isPushForUser(data, cesar), false);
  assert.equal(isPushForUser(data, null), false);
  assert.equal(isPushForUser(data, { ...iter, establecimiento_id: 'local-2' }), false);
  assert.deepEqual(notificationBehavior(false, true, false), {
    shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false,
  });
});

test('no asigna notificaciones antiguas sin destinatario al perfil que esté abierto', () => {
  assert.equal(isPushForUser({ tipo: 'PAGO_REGISTRADO' }, cesar), false);
  assert.equal(isPushForUser({ destinatario_usuario_id: 'cesar' }, cesar), false);
});

test('los pagos por Socket.io también exigen pertenecer a sus destinatarios y local', () => {
  const payment = { destinatarios_usuario_ids: ['iter'], establecimiento_id: 'local-1' };
  assert.equal(isPaymentForUser(payment, iter), true);
  assert.equal(isPaymentForUser(payment, cesar), false);
  assert.equal(isPaymentForUser(payment, null), false);
  assert.equal(isPaymentForUser({ ...payment, establecimiento_id: 'local-2' }, iter), false);
  for (const payload of [null, {}, { destinatarios_usuario_ids: 'iter' }, { establecimiento_id: 'local-1' }]) {
    assert.equal(isPaymentForUser(payload, iter), false);
  }
});
