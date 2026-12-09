import assert from 'node:assert/strict';
import test from 'node:test';
import { chronologicalMessages, isNearLatest } from './chat';
import type { ChatMessage } from '../types';

test('ordena la conversación cronológicamente sin llevar los fijados al final ni mutar la respuesta', () => {
  const messages = [
    { id: 'new', estado: 'PUBLICADO', fijado: true, creado_en: '2026-12-08T12:02:00Z' },
    { id: 'old', estado: 'PUBLICADO', fijado: false, creado_en: '2026-12-08T12:01:00Z' },
  ] as ChatMessage[];
  assert.deepEqual(chronologicalMessages(messages).map((message) => message.id), ['old', 'new']);
  assert.equal(messages[0].id, 'new');
});

test('no desplaza al último mensaje si la persona está leyendo mensajes anteriores', () => {
  assert.equal(isNearLatest(1200, 500, 0), false);
  assert.equal(isNearLatest(1200, 500, 650), true);
  assert.equal(isNearLatest(200, 500, 0), true);
});
