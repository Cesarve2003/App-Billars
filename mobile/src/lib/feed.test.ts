import assert from 'node:assert/strict';
import test from 'node:test';
import { isPublicationVisible, nextPublicationBoundary } from './feed';

const publication = { vigente_desde: '2026-12-08T12:00:00Z', vigente_hasta: '2026-12-08T12:01:00Z' };
const start = Date.parse(publication.vigente_desde);
const end = Date.parse(publication.vigente_hasta);

test('solo muestra la publicación desde el inicio y hasta antes del vencimiento exacto', () => {
  assert.equal(isPublicationVisible(publication, start - 1), false);
  assert.equal(isPublicationVisible(publication, start), true);
  assert.equal(isPublicationVisible(publication, end - 1), true);
  assert.equal(isPublicationVisible(publication, end), false);
  assert.equal(isPublicationVisible(publication, end + 1), false);
});

test('retiradas y fechas inválidas nunca aparecen', () => {
  assert.equal(isPublicationVisible({ ...publication, estado: 'RETIRADA' }, start), false);
  assert.equal(isPublicationVisible({ ...publication, vigente_hasta: 'inválida' }, start), false);
});

test('programa la retirada de una tarjeta ya cargada aunque no haya otra respuesta de red', () => {
  assert.equal(nextPublicationBoundary([publication], end - 350), 350);
  assert.equal(nextPublicationBoundary([publication], end), null);
  assert.equal(nextPublicationBoundary([], start), null);
  assert.equal(nextPublicationBoundary([{ ...publication, estado: 'RETIRADA' }], start), null);
});

test('admite el reloj corregido del servidor y acota temporizadores de fechas lejanas', () => {
  const phoneNow = start + 3600_000;
  const serverOffset = -3600_000;
  assert.equal(isPublicationVisible(publication, phoneNow + serverOffset), true);
  assert.equal(nextPublicationBoundary([publication], start - 86400_000), 60_000);
});
