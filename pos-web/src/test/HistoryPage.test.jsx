import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HistoryPage from '../components/HistoryPage.jsx';

function response(body) {
  return {
    ok: true, status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  };
}

describe('HistoryPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('consulta sesiones y cambia al historial de cobros del establecimiento', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url.includes('/historial/cobros')) return response({
        tipo: 'cobros', paginacion: { limite: 25, offset: 0, hay_mas: false },
        registros: [{
          id: 'payment-1', validado_en: '2026-11-17T12:00:00.000Z', numero_mesa: 1,
          numero_comprobante: 'TRF-1001',
          monto_centavos: 750, tiempo_centavos: 600, productos_centavos: 150,
          cajero: 'Cajero', jugador: null,
        }],
      });
      return response({
        tipo: 'sesiones', paginacion: { limite: 25, offset: 0, hay_mas: false },
        registros: [{
          id: 'session-1', hora_inicio: '2026-11-17T10:00:00.000Z', numero_mesa: 1,
          estado: 'FINALIZADA', modalidad: 'LIBRE', jugadores_alias: 'Ana, Luis',
          tiempo_pagado_centavos: 600, tiempo_aplicado_centavos: null,
          tiempo_calculado_ajuste_centavos: null, total_pagado_centavos: 750,
        }],
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<HistoryPage token="jwt-personal" />);

    expect(await screen.findByText('Ana, Luis')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cobros' }));
    expect(await screen.findByText(/Tiempo.*6,00.*Productos.*1,50/)).toBeInTheDocument();
    expect(screen.getByText('Cajero')).toBeInTheDocument();
    expect(screen.getByText('TRF-1001')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url.includes('limite=25') && url.includes('offset=0'))).toBe(true);
  });

  it('aplica un rango de fechas al historial', async () => {
    const fetchMock = vi.fn(async () => response({
      tipo: 'sesiones', registros: [], paginacion: { limite: 25, offset: 0, hay_mas: false },
    }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<HistoryPage token="jwt-personal" />);
    await screen.findByText('No existen registros para este período.');
    await user.type(screen.getByLabelText('Historial desde'), '2026-11-01');
    await user.type(screen.getByLabelText('Historial hasta'), '2026-11-17');
    await user.click(screen.getByRole('button', { name: 'Aplicar fechas' }));
    expect(fetchMock.mock.calls.some(([url]) => url.includes('desde=2026-11-01')
      && url.includes('hasta=2026-11-17'))).toBe(true);
  });
});
