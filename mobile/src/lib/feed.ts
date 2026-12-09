type PublicationValidity = { vigente_desde: string; vigente_hasta: string; estado?: string };

export function isPublicationVisible(publication: PublicationValidity, now: number) {
  return (!publication.estado || publication.estado === 'PUBLICADA')
    && Date.parse(publication.vigente_desde) <= now && now < Date.parse(publication.vigente_hasta);
}

export function nextPublicationBoundary(publications: PublicationValidity[], now: number) {
  let next = Infinity;
  for (const publication of publications) {
    if (publication.estado && publication.estado !== 'PUBLICADA') continue;
    for (const date of [publication.vigente_desde, publication.vigente_hasta]) {
      const time = Date.parse(date);
      if (time > now) next = Math.min(next, time);
    }
  }
  return Number.isFinite(next) ? Math.max(1, Math.min(next - now, 60_000)) : null;
}
