import { describe, expect, it, vi } from 'vitest';
import { account } from './fixtures.js';
import { buildPayment, calculateSelectedAmount, formatMoney, newIdempotencyKey, timeCost } from '../payment.js';

describe('utilidades de cobro', () => {
  it('replica el redondeo acumulado del tiempo del backend', () => {
    expect(timeCost(1, 100)).toBe(2);
    expect(calculateSelectedAmount(account, 'PARCIAL', {}, 5)).toBe(50);
  });

  it('calcula unidades y crea el contrato parcial con el snapshot', () => {
    const selected = { [account.consumos[0].id]: 2 };
    const payment = buildPayment(account, 'PARCIAL', selected, 5, account.jugadores[0].id);
    expect(payment).toEqual({
      modo: 'PARCIAL',
      version_cuenta: 3,
      monto_esperado_centavos: 550,
      verificado_visualmente: true,
      jugador_id: account.jugadores[0].id,
      minutos_tiempo: 5,
      items: [{ consumo_id: account.consumos[0].id, cantidad: 2 }],
    });
  });

  it('envía TOTAL sin selecciones y usa el saldo del snapshot', () => {
    expect(buildPayment(account, 'TOTAL', { [account.consumos[0].id]: 2 }, 20, '')).toMatchObject({
      modo: 'TOTAL', monto_esperado_centavos: 1000, minutos_tiempo: 0, items: [],
    });
    expect(formatMoney(1234)).toContain('12,34');
  });

  it('genera una clave idempotente UUID', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'key-uuid' });
    expect(newIdempotencyKey()).toBe('key-uuid');
    vi.unstubAllGlobals();
  });
});
