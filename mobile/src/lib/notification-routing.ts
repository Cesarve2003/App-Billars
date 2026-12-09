const destinations = {
  DOS_MINUTOS: '/(app)/mesa',
  TIEMPO_AGOTADO: '/(app)/mesa',
  TIEMPO_EXTENDIDO: '/(app)/mesa',
  JUGADOR_AGREGADO: '/(app)/mesa',
  CONSUMO_AGREGADO: '/(app)/cuenta',
  CONSUMO_ANULADO: '/(app)/cuenta',
  SESION_POR_COBRAR: '/(app)/cuenta',
  PAGO_REGISTRADO: '/(app)/cuenta',
  PUBLICACION_PUBLICADA: '/(app)/feed',
} as const;

export function notificationDestination(data: Record<string, unknown> = {}) {
  const tipo = data.tipo;
  if (typeof tipo !== 'string' || !Object.hasOwn(destinations, tipo)) return null;
  if (tipo === 'PAGO_REGISTRADO' && data.url === '/(app)/historial') return '/(app)/historial';
  return destinations[tipo as keyof typeof destinations];
}
