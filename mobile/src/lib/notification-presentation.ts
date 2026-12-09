import { notificationDestination } from './notification-routing';
import type { PaymentSuccessNotice } from './client-events';

export type NoticeKind = 'drink' | 'table' | 'clock' | 'payment' | 'news';
export type NoticeTone = 'gold' | 'success' | 'danger' | 'info';
export type ClientNotice = {
  id: string;
  title: string;
  body: string;
  kind: NoticeKind;
  tone: NoticeTone;
  label: string;
  action: string;
  destination: NonNullable<ReturnType<typeof notificationDestination>>;
  urgent: boolean;
};

const appearances: Record<string, { kind: NoticeKind; tone: NoticeTone; label: string }> = {
  DOS_MINUTOS: { kind: 'clock', tone: 'gold', label: 'ÚLTIMOS 2 MINUTOS' },
  TIEMPO_AGOTADO: { kind: 'clock', tone: 'danger', label: 'TIEMPO FINALIZADO' },
  TIEMPO_EXTENDIDO: { kind: 'clock', tone: 'gold', label: 'MÁS TIEMPO DE JUEGO' },
  JUGADOR_AGREGADO: { kind: 'table', tone: 'gold', label: 'TU MESA ESTÁ LISTA' },
  CONSUMO_AGREGADO: { kind: 'drink', tone: 'gold', label: 'NUEVO CONSUMO' },
  CONSUMO_ANULADO: { kind: 'drink', tone: 'info', label: 'CUENTA ACTUALIZADA' },
  SESION_POR_COBRAR: { kind: 'payment', tone: 'gold', label: 'PRE-FACTURA LISTA' },
  PAGO_REGISTRADO: { kind: 'payment', tone: 'success', label: 'PAGO CONFIRMADO' },
  PUBLICACION_PUBLICADA: { kind: 'news', tone: 'info', label: 'NOVEDADES DEL CLUB' },
};

const actions = {
  '/(app)/mesa': 'Ver mi mesa', '/(app)/cuenta': 'Ver mi cuenta',
  '/(app)/feed': 'Ver novedades', '/(app)/historial': 'Ver historial',
};

export function pushNotice(identifier: string, content: {
  title?: string | null; body?: string | null; data?: Record<string, unknown>;
}): ClientNotice | null {
  const data = content.data ?? {};
  const destination = notificationDestination(data);
  if (!destination || typeof data.tipo !== 'string') return null;
  const appearance = appearances[data.tipo];
  if (!appearance || !content.title?.trim() || !content.body?.trim()) return null;
  const id = data.evento_id ?? data.alerta_id ?? data.notificacion_id ?? identifier;
  return {
    id: typeof id === 'string' ? id : identifier, title: content.title, body: content.body,
    ...appearance, destination, action: actions[destination], urgent: data.tipo === 'DOS_MINUTOS',
  };
}

export function paymentNoticeCard(payment: PaymentSuccessNotice): ClientNotice {
  return {
    id: payment.eventId, title: 'Pago registrado',
    body: `El establecimiento confirmó tu pago de $${(payment.amountCents / 100).toFixed(2)}.`
      + (payment.receiptNumber ? ` Comprobante ${payment.receiptNumber}.` : ''),
    ...appearances.PAGO_REGISTRADO, destination: '/(app)/historial', action: 'Ver historial', urgent: false,
  };
}

export function notificationBehavior(handledInApp: boolean, urgent: boolean, allowed = true) {
  return {
    shouldShowBanner: allowed && !handledInApp, shouldShowList: allowed && !handledInApp,
    shouldPlaySound: allowed && (!handledInApp || urgent), shouldSetBadge: false,
  };
}

export type NoticeQueue = { items: ClientNotice[]; seenIds: string[] };
export const EMPTY_NOTICE_QUEUE: NoticeQueue = { items: [], seenIds: [] };

// Una sola tarjeta visible; historial acotado para deduplicar Socket.io y FCM.
export function enqueueNotice(queue: NoticeQueue, notice: ClientNotice): NoticeQueue {
  if (queue.seenIds.includes(notice.id)) return queue;
  const items = notice.urgent ? [notice, ...queue.items] : [...queue.items, notice];
  return { items: items.slice(0, 5), seenIds: [...queue.seenIds, notice.id].slice(-100) };
}
