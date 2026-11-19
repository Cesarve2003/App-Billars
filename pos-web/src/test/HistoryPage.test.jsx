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

  it('muestra el resultado neto y abre el cierre detallado desde Caja', async () => {
    const shift = {
      id: 'shift-1', estado: 'CERRADO', responsable: 'Cajero', fondo_inicial_centavos: 1000,
      abierto_en: '2026-11-18T10:00:00.000Z', cerrado_en: '2026-11-18T18:00:00.000Z',
      efectivo_esperado_centavos: 700, efectivo_contado_centavos: 700, diferencia_centavos: 0,
      observacion_cierre: 'Todo correcto', ingresos_centavos: 1500, egresos_centavos: 300,
      retiros_centavos: 500, resultado_neto_centavos: 1200,
    };
    const report = {
      ...shift,
      resumen: {
        cobros: 2, sesiones_atendidas: 2, ingresos_centavos: 1500,
        ingresos_tiempo_centavos: 1200, ingresos_productos_centavos: 300,
        egresos_centavos: 300, retiros_centavos: 500, resultado_neto_centavos: 1200,
      },
      cobros: [{
        id: 'payment-1', numero_mesa: 1, numero_comprobante: 'TRF-1001',
        metodo: 'TRANSFERENCIA', monto_centavos: 1500, tiempo_centavos: 1200,
        productos_centavos: 300, validado_en: '2026-11-18T12:00:00.000Z',
      }],
      productos: [{ producto: 'Agua', cantidad: 2, monto_centavos: 300 }],
      movimientos: [{
        id: 'movement-1', tipo: 'EGRESO', monto_centavos: 300,
        motivo: 'Compra de hielo', creado_en: '2026-11-18T14:00:00.000Z',
      }],
    };
    const fetchMock = vi.fn(async (url) => {
      if (url.includes('/historial/caja')) return response({
        tipo: 'caja', registros: [shift], paginacion: { limite: 25, offset: 0, hay_mas: false },
      });
      if (url.endsWith('/caja/turnos/shift-1/reporte')) return response({ turno: report });
      return response({
        tipo: 'sesiones', registros: [], paginacion: { limite: 25, offset: 0, hay_mas: false },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<HistoryPage token="jwt-personal" />);
    await screen.findByText('No existen registros para este período.');
    await user.click(screen.getByRole('button', { name: 'Caja' }));
    expect(await screen.findByText('Cajero')).toBeInTheDocument();
    expect(screen.getByText('Resultado neto')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver cierre' }));
    expect(await screen.findByRole('heading', { name: 'Resultado del turno' })).toBeInTheDocument();
    expect(screen.getByText(/Compra de hielo/)).toBeInTheDocument();
    expect(screen.getByText(/Agua · 2 unidades/)).toBeInTheDocument();
    expect(screen.getByText('Observación del cierre:')).toBeInTheDocument();
  });
});
