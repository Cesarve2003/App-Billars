import { formatMoney } from './payment.js';

export const MAX_NOTIFICACIONES = 40;
export const MAX_TOASTS = 3;
export const DURACION_TOAST_MS = 9000;
export const DURACION_TOAST_CRITICO_MS = 14000;

export function crearNotificacion({
  id, tipo = 'sistema', tono = 'gold', titulo, descripcion,
  creadoEn = new Date().toISOString(), leida = false,
}) {
  return { id, tipo, tono, titulo, descripcion, creadoEn, leida };
}

export function notificacionDesdeAlerta(alerta) {
  return crearNotificacion({
    id: `alerta:${alerta.id}`,
    tipo: 'tiempo',
    tono: 'gold',
    titulo: `Mesa ${alerta.numero_mesa} · quedan 2 minutos`,
    descripcion: 'Avise a los jugadores y prepare el cierre o una extensión.',
    creadoEn: alerta.creado_en ?? new Date().toISOString(),
  });
}

const CAMBIOS_DE_MESA = {
  SESION_ABIERTA: {
    tipo: 'mesa', tono: 'info', titulo: 'Mesa iniciada',
    descripcion: 'Se abrió una nueva sesión de juego.',
  },
  SESION_PAUSADA: {
    tipo: 'tiempo', tono: 'gold', titulo: 'Sesión en pausa',
    descripcion: 'El cronómetro quedó detenido hasta que se reanude.',
  },
  SESION_REANUDADA: {
    tipo: 'tiempo', tono: 'gold', titulo: 'Sesión reanudada',
    descripcion: 'El cronómetro volvió a contar el tiempo de juego.',
  },
  SESION_EXTENDIDA: {
    tipo: 'tiempo', tono: 'gold', titulo: 'Tiempo extendido',
    descripcion: 'Se agregó tiempo adicional a la sesión.',
  },
  SESION_MODALIDAD_CAMBIADA: {
    tipo: 'tiempo', tono: 'gold', titulo: 'Modalidad actualizada',
    descripcion: 'La sesión cambió entre tiempo libre y programado.',
  },
  SESION_DETENIDA: {
    tipo: 'pago', tono: 'gold', titulo: 'Cobro pendiente',
    descripcion: 'La sesión se detuvo y espera el cobro en caja.',
  },
  SESION_AGOTADA: {
    tipo: 'tiempo', tono: 'danger', titulo: 'Tiempo excedido',
    descripcion: 'La sesión agotó su tiempo y la mesa sigue ocupada.',
  },
  SESION_CANCELADA: {
    tipo: 'mesa', tono: 'danger', titulo: 'Sesión cancelada',
    descripcion: 'Se canceló la sesión de la mesa.',
  },
  SESION_CERRADA_SIN_SALDO: {
    tipo: 'mesa', tono: 'success', titulo: 'Cuenta cerrada sin saldo',
    descripcion: 'La sesión finalizó sin cobro adicional y la mesa quedó disponible.',
  },
};

export function notificacionDesdeEvento(evento, payload = {}) {
  if (evento === 'sesion:alerta-dos-minutos') {
    if (!payload.alerta_id) return null;
    return notificacionDesdeAlerta({
      id: payload.alerta_id,
      numero_mesa: payload.numero_mesa,
      creado_en: payload.creado_en,
    });
  }
  if (evento === 'pago:exitoso') {
    const referencia = payload.numero_comprobante ?? payload.pago_id ?? 'sin comprobante';
    return crearNotificacion({
      id: payload.evento_id ?? `pago:${payload.pago_id}`,
      tipo: 'pago',
      tono: 'success',
      titulo: 'Pago registrado',
      descripcion: `Comprobante ${referencia} · ${formatMoney(payload.monto_centavos)}`,
      creadoEn: payload.validado_en ?? undefined,
    });
  }
  if (evento === 'mesas:actualizadas' || evento === 'cuenta:actualizada') {
    const plantilla = CAMBIOS_DE_MESA[payload.cambio];
    if (!plantilla) return null;
    const id = payload.evento_id ?? `${evento}:${payload.sesion_id}:${payload.cambio}`;
    return crearNotificacion({ id, ...plantilla });
  }
  return null;
}

export function contarNoLeidas(notificaciones) {
  return notificaciones.filter((notificacion) => !notificacion.leida).length;
}

const horaFormatter = new Intl.DateTimeFormat('es-EC', { hour: '2-digit', minute: '2-digit', hour12: false });
const diaFormatter = new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit' });

export function etiquetaMomento(iso, ahora = new Date()) {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '';
  const minutos = Math.floor((ahora.getTime() - fecha.getTime()) / 60000);
  if (minutos < 1) return 'Ahora mismo';
  if (minutos < 60) return `Hace ${minutos} min`;
  const hoy = ahora.toDateString();
  const ayer = new Date(ahora);
  ayer.setDate(ayer.getDate() - 1);
  if (fecha.toDateString() === hoy) return `Hoy · ${horaFormatter.format(fecha)}`;
  if (fecha.toDateString() === ayer.toDateString()) return `Ayer · ${horaFormatter.format(fecha)}`;
  return `${diaFormatter.format(fecha)} · ${horaFormatter.format(fecha)}`;
}
