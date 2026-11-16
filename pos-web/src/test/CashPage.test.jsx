import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CashPage from '../components/CashPage.jsx';
import { formatMoney } from '../payment.js';

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  };
}

describe('CashPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('abre y cierra el turno mostrando el arqueo del servidor', async () => {
    const opened = {
      id: 'shift-1', estado: 'ABIERTO', fondo_inicial_centavos: 1000,
      efectivo_esperado_actual_centavos: 1000, movimientos: [],
    };
    const closed = {
      ...opened, estado: 'CERRADO', efectivo_esperado_centavos: 1000,
      efectivo_contado_centavos: 950, diferencia_centavos: -50,
    };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url.endsWith('/caja/turno-actual')) return response({ turno: null });
      if (url.endsWith('/caja/turnos') && options.method === 'POST') return response({ turno: opened }, 201);
      if (url.endsWith('/caja/turnos/shift-1/cerrar')) return response({ turno: closed });
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<CashPage token="jwt-cajero" />);

    const fund = await screen.findByLabelText('Fondo inicial');
    await user.clear(fund);
    await user.type(fund, '10.00');
    await user.click(screen.getByRole('button', { name: 'Abrir turno' }));
    expect(await screen.findByText(formatMoney(1000))).toBeInTheDocument();

    const counted = screen.getByLabelText('Efectivo contado');
    await user.clear(counted);
    await user.type(counted, '9.50');
    await user.click(screen.getByRole('button', { name: 'Cerrar turno' }));
    expect(await screen.findByText('Turno cerrado')).toBeInTheDocument();
    expect(screen.getByText(formatMoney(-50))).toBeInTheDocument();
    const closeCall = fetchMock.mock.calls.find(([url]) => url.endsWith('/cerrar'));
    expect(JSON.parse(closeCall[1].body)).toEqual({ efectivo_contado_centavos: 950, observacion: null });
  });
});
