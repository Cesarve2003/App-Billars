import assert from 'node:assert/strict';
import test from 'node:test';
import { notificationDestination } from './notification-routing';

test('dirige los avisos reales a mesa, cuenta, novedades o historial', () => {
  for (const tipo of ['DOS_MINUTOS', 'TIEMPO_AGOTADO', 'TIEMPO_EXTENDIDO', 'JUGADOR_AGREGADO']) {
    assert.equal(notificationDestination({ tipo }), '/(app)/mesa');
  }
  for (const tipo of ['CONSUMO_AGREGADO', 'CONSUMO_ANULADO', 'SESION_POR_COBRAR', 'PAGO_REGISTRADO']) {
    assert.equal(notificationDestination({ tipo }), '/(app)/cuenta');
  }
  assert.equal(notificationDestination({ tipo: 'PUBLICACION_PUBLICADA' }), '/(app)/feed');
  assert.equal(notificationDestination({ tipo: 'PAGO_REGISTRADO', url: '/(app)/historial' }), '/(app)/historial');
});

test('ignora tipos desconocidos y no abre URLs externas ni rutas arbitrarias', () => {
  for (const data of [{}, { tipo: null }, { tipo: 'constructor' }, { tipo: 'CHAT' }, { url: '/acceso' }]) {
    assert.equal(notificationDestination(data), null);
  }
  assert.equal(notificationDestination({ tipo: 'CONSUMO_AGREGADO', url: 'https://example.com' }), '/(app)/cuenta');
});
