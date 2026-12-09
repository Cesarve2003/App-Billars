import { describe, expect, it } from 'vitest';
import { publicationState } from '../feed.js';

describe('vigencia administrativa del feed', () => {
  const publication = { estado: 'PUBLICADA', vigente_desde: '2026-12-08T12:00:00Z', vigente_hasta: '2026-12-08T12:01:00Z' };
  const start = Date.parse(publication.vigente_desde);
  const end = Date.parse(publication.vigente_hasta);

  it('recalcula programada, visible y expirada sin confiar en el booleano almacenado', () => {
    expect(publicationState({ ...publication, vigente: true }, start - 1)).toBe('PROGRAMADA');
    expect(publicationState({ ...publication, vigente: false }, start)).toBe('VISIBLE');
    expect(publicationState({ ...publication, vigente: true }, end)).toBe('EXPIRADA');
  });

  it('conserva la distinción entre eliminadas y expiradas', () => {
    expect(publicationState({ ...publication, estado: 'RETIRADA' }, start)).toBe('ELIMINADA');
    expect(publicationState({ ...publication, vigente_hasta: 'inválida' }, start)).toBe('EXPIRADA');
  });
});
