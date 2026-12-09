import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_NOTICE_QUEUE, enqueueNotice, notificationBehavior, paymentNoticeCard, pushNotice } from './notification-presentation';

function consumption(id = 'delivery-1') {
  return pushNotice(id, { title: 'Consumo agregado a tu mesa', body: '2 × Agua · Mesa 3',
    data: { tipo: 'CONSUMO_AGREGADO', notificacion_id: id } })!;
}

test('presenta consumo con identidad dorada y acceso a la cuenta', () => {
  const notice = consumption();
  assert.equal(notice.kind, 'drink');
  assert.equal(notice.tone, 'gold');
  assert.equal(notice.action, 'Ver mi cuenta');
  assert.equal(notice.destination, '/(app)/cuenta');
  assert.equal(notice.urgent, false);
});

test('mantiene la alerta crítica diferenciada y las novedades con su destino', () => {
  const urgent = pushNotice('request-1', { title: 'Quedan 2 minutos', body: 'Tu mesa está por terminar.',
    data: { tipo: 'DOS_MINUTOS', alerta_id: 'alert-1' } })!;
  assert.equal(urgent.id, 'alert-1');
  assert.equal(urgent.kind, 'clock');
  assert.equal(urgent.urgent, true);
  assert.equal(urgent.destination, '/(app)/mesa');
  const news = pushNotice('news-1', { title: 'Nuevo torneo', body: 'Torneo del viernes',
    data: { tipo: 'PUBLICACION_PUBLICADA' } })!;
  assert.equal(news.kind, 'news');
  assert.equal(news.tone, 'info');
  assert.equal(news.action, 'Ver novedades');
});

test('ignora avisos incompletos o desconocidos para mantener la presentación nativa de respaldo', () => {
  assert.equal(pushNotice('1', {}), null);
  assert.equal(pushNotice('1', { title: 'Prueba', body: 'Prueba', data: { tipo: 'PRUEBA' } }), null);
  assert.equal(pushNotice('1', { title: ' ', body: 'Prueba', data: { tipo: 'CONSUMO_AGREGADO' } }), null);
});

test('deduplica un pago recibido por Socket.io y FCM, incluso después de cerrar la tarjeta', () => {
  const payment = paymentNoticeCard({ eventId: 'event-1', paymentId: 'pay-1', amountCents: 750,
    receiptNumber: 'REF-1', validatedAt: '2026-12-08T12:00:00Z' });
  const push = pushNotice('fcm-1', { title: 'Pago registrado', body: 'Pago de $7.50',
    data: { tipo: 'PAGO_REGISTRADO', evento_id: 'event-1', notificacion_id: 'delivery-1' } })!;
  const queue = enqueueNotice(EMPTY_NOTICE_QUEUE, payment);
  assert.equal(enqueueNotice(queue, push), queue);
  const dismissed = { ...queue, items: [] };
  assert.equal(enqueueNotice(dismissed, push), dismissed);
  assert.match(payment.body, /\$7\.50.*REF-1/);
  assert.equal(payment.tone, 'success');
});

test('da prioridad a la alerta de dos minutos y limita la cola y el historial', () => {
  let queue = EMPTY_NOTICE_QUEUE;
  for (let index = 0; index < 110; index += 1) queue = enqueueNotice(queue, consumption(`delivery-${index}`));
  assert.equal(queue.items.length, 5);
  assert.equal(queue.seenIds.length, 100);
  const urgent = pushNotice('urgent-1', { title: 'Quedan 2 minutos', body: 'Revisa tu mesa.',
    data: { tipo: 'DOS_MINUTOS', alerta_id: 'urgent-1' } })!;
  queue = enqueueNotice(queue, urgent);
  assert.equal(queue.items[0].id, 'urgent-1');
  assert.equal(queue.items.length, 5);
});

test('no duplica el banner nativo dentro de la app y conserva el sonido urgente', () => {
  assert.deepEqual(notificationBehavior(true, false), {
    shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false,
  });
  assert.equal(notificationBehavior(true, true).shouldPlaySound, true);
  assert.equal(notificationBehavior(true, true).shouldShowBanner, false);
  assert.deepEqual(notificationBehavior(false, false), {
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  });
});
