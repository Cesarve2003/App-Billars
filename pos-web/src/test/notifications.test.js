import { describe, expect, it } from 'vitest';
import {
  contarNoLeidas, etiquetaMomento, notificacionDesdeAlerta, notificacionDesdeEvento,
} from '../notifications.js';
import { formatMoney } from '../payment.js';

describe('notificaciones', () => {
  it('crea la notificación de dos minutos a partir de la alerta', () => {
    const notificacion = notificacionDesdeEvento('sesion:alerta-dos-minutos', {
      alerta_id: 'alerta-1', numero_mesa: 7, segundos_restantes: 120,
    });
    expect(notificacion).toMatchObject({
      id: 'alerta:alerta-1', tipo: 'tiempo', tono: 'gold', leida: false,
      titulo: 'Mesa 7 · quedan 2 minutos',
    });
  });

  it('reutiliza el identificador de la alerta durable sin duplicarla', () => {
    const desdeSocket = notificacionDesdeEvento('sesion:alerta-dos-minutos', {
      alerta_id: 'alerta-9', numero_mesa: 3,
    });
    const desdeServidor = notificacionDesdeAlerta({ id: 'alerta-9', numero_mesa: 3, creado_en: '2026-12-08T05:00:00.000Z' });
    expect(desdeSocket.id).toBe(desdeServidor.id);
  });

  it('describe un pago exitoso con su comprobante y monto', () => {
    const notificacion = notificacionDesdeEvento('pago:exitoso', {
      evento_id: 'evento-pago', pago_id: 'pago-1', numero_comprobante: 'REC-001', monto_centavos: 1250,
    });
    expect(notificacion).toMatchObject({
      id: 'evento-pago', tipo: 'pago', tono: 'success', titulo: 'Pago registrado',
    });
    expect(notificacion.descripcion).toContain('REC-001');
    expect(notificacion.descripcion).toContain(formatMoney(1250));
  });

  it('marca el tiempo excedido como alerta crítica de mesa', () => {
    const notificacion = notificacionDesdeEvento('mesas:actualizadas', {
      evento_id: 'evento-agotada', sesion_id: 'sesion-1', cambio: 'SESION_AGOTADA',
    });
    expect(notificacion).toMatchObject({
      tipo: 'tiempo', tono: 'danger', titulo: 'Tiempo excedido',
    });
  });

  it('ignora eventos sin diseño definido o sin datos suficientes', () => {
    expect(notificacionDesdeEvento('mesas:actualizadas', { cambio: 'JUGADOR_AGREGADO' })).toBeNull();
    expect(notificacionDesdeEvento('chat:actualizado', {})).toBeNull();
    expect(notificacionDesdeEvento('sesion:alerta-dos-minutos', {})).toBeNull();
  });

  it('cuenta las notificaciones pendientes de leer', () => {
    const ahora = new Date().toISOString();
    expect(contarNoLeidas([
      { id: '1', leida: false, creadoEn: ahora },
      { id: '2', leida: true, creadoEn: ahora },
      { id: '3', leida: false, creadoEn: ahora },
    ])).toBe(2);
    expect(contarNoLeidas([])).toBe(0);
  });

  it('etiqueta el momento de cada evento', () => {
    const ahora = new Date('2026-12-08T15:00:00.000Z');
    expect(etiquetaMomento('2026-12-08T14:59:40.000Z', ahora)).toBe('Ahora mismo');
    expect(etiquetaMomento('2026-12-08T14:55:00.000Z', ahora)).toBe('Hace 5 min');
    expect(etiquetaMomento('2026-12-07T15:00:00.000Z', ahora)).toMatch(/^Ayer · \d{2}:\d{2}$/);
  });
});
