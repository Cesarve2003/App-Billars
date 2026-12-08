import { describe, expect, it, vi } from 'vitest';
import { account } from './fixtures.js';
import {
  buildCheckoutPayment, buildPayment, calculateSelectedAmount, formatMoney, newIdempotencyKey,
  splitEqually, timeCost,
} from '../payment.js';

describe('utilidades de cobro', () => {
  it('replica segundos exactos y redondeo half-up del backend', () => {
    expect(timeCost(17, 100)).toBe(0);
    expect(timeCost(18, 100)).toBe(1);
    expect(timeCost(3600, 600)).toBe(600);
    expect(calculateSelectedAmount(account, 'PARCIAL', {}, 50)).toBe(50);
  });

  it('calcula unidades y crea el contrato parcial con el snapshot', () => {
    const selected = { [account.consumos[0].id]: 2 };
    const payment = buildPayment(account, 'PARCIAL', selected, 50, account.jugadores[0].id, ' trf-001 ');
    expect(payment).toEqual({
      modo: 'PARCIAL',
      numero_comprobante: 'TRF-001',
      version_cuenta: 3,
      monto_esperado_centavos: 550,
      verificado_visualmente: true,
      jugador_id: account.jugadores[0].id,
      monto_tiempo_centavos: 50,
      items: [{ consumo_id: account.consumos[0].id, cantidad: 2 }],
    });
  });

  it('envía TOTAL sin selecciones y usa el saldo del snapshot', () => {
    expect(buildPayment(account, 'TOTAL', { [account.consumos[0].id]: 2 }, 20, '', 'TRF-002')).toMatchObject({
      modo: 'TOTAL', numero_comprobante: 'TRF-002', monto_esperado_centavos: 1000, monto_tiempo_centavos: 0, items: [],
    });
    expect(formatMoney(1234)).toContain('12,34');
  });

  it('genera una clave idempotente UUID', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'key-uuid' });
    expect(newIdempotencyKey()).toBe('key-uuid');
    vi.unstubAllGlobals();
  });

  it('genera un UUID v4 válido sin randomUUID (contexto no seguro por IP)', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes) => {
        for (let index = 0; index < bytes.length; index += 1) bytes[index] = index;
        return bytes;
      },
    });
    expect(newIdempotencyKey()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    vi.unstubAllGlobals();

    vi.stubGlobal('crypto', undefined);
    expect(newIdempotencyKey()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    vi.unstubAllGlobals();
  });

  it('reparte centavos y construye un cobro mixto por jugador', () => {
    expect(splitEqually(1000, [{ id: 'ana' }, { id: 'luis' }, { id: 'maria' }])).toEqual({
      ana: 334, luis: 333, maria: 333,
    });
    const receipt = new File(['img'], 'receipt.jpg', { type: 'image/jpeg' });
    const result = buildCheckoutPayment(account, 'PARCIAL', [{
      jugador_id: account.jugadores[0].id, efectivo: '2.00', transferencia: '3.00',
      numero_comprobante: ' trf-mixto-1 ', comprobante: receipt, verificado: true,
    }]);
    expect(result.payment).toEqual({
      modo: 'PARCIAL', version_cuenta: 3, monto_esperado_centavos: 500,
      asignaciones: [{
        jugador_id: account.jugadores[0].id, efectivo_centavos: 200,
        transferencia: {
          monto_centavos: 300, numero_comprobante: 'TRF-MIXTO-1',
          verificado_visualmente: true, comprobante_indice: 0,
        },
      }],
    });
    expect(result.receipts).toEqual([receipt]);
  });
});
