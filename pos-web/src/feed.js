export function publicationState(publication, now = Date.now()) {
  if (publication.estado === 'RETIRADA') return 'ELIMINADA';
  const start = Date.parse(publication.vigente_desde);
  const end = Date.parse(publication.vigente_hasta);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= now) return 'EXPIRADA';
  return start > now ? 'PROGRAMADA' : 'VISIBLE';
}
