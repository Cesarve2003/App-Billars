import assert from 'node:assert/strict';
import test from 'node:test';
import { displayedSessionSeconds, formatDuration, formatMoney } from './domain';
import type { ClientAccount } from '../types';

const account = {
  modalidad: 'LIBRE', estado_sesion: 'ACTIVA', segundos_facturables: 30,
  segundos_restantes: null, hora_servidor: '2026-11-17T12:00:00.000Z',
} as ClientAccount;

test('presenta dinero y duración para Ecuador', () => {
  assert.match(formatMoney(125), /1[,.]25/);
  assert.equal(formatDuration(3661), '01:01:01');
});

test('proyecta el cronómetro sin reemplazar el tiempo canónico del servidor', () => {
  assert.equal(displayedSessionSeconds(account, Date.parse(account.hora_servidor) + 5000), 35);
  assert.equal(displayedSessionSeconds({ ...account, modalidad: 'PROGRAMADA', segundos_restantes: 3 },
    Date.parse(account.hora_servidor) + 5000), 0);
  assert.equal(displayedSessionSeconds({ ...account, estado_sesion: 'PAUSADA' },
    Date.parse(account.hora_servidor) + 5000), 30);
});
