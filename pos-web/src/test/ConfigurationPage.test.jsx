import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ConfigurationPage from '../components/ConfigurationPage.jsx';

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  };
}

describe('ConfigurationPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('carga datos reales y permite agregar una mesa', async () => {
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url.endsWith('/configuracion/establecimiento')) {
        return response({ establecimiento: {
          nombre: 'App Billars', tarifa_hora_centavos: 600, moneda: 'USD',
          zona_horaria: 'America/Guayaquil', abierto: false,
        } });
      }
      if (url.endsWith('/configuracion/mesas') && options.method === 'POST') {
        return response({ mesa: { id: 'mesa-2', numero: 2, nombre: 'Mesa VIP', estado: 'DISPONIBLE', activo: true } }, 201);
      }
      if (url.endsWith('/configuracion/mesas')) {
        return response({ mesas: [{ id: 'mesa-1', numero: 1, nombre: null, estado: 'DISPONIBLE', activo: true }] });
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<ConfigurationPage token="jwt-admin" />);

    expect(await screen.findByDisplayValue('App Billars')).toBeInTheDocument();
    expect(screen.getByText('Mesa 1')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Número de nueva mesa'), '2');
    await user.type(screen.getByLabelText('Nombre de nueva mesa'), 'Mesa VIP');
    await user.click(screen.getByRole('button', { name: 'Agregar mesa' }));
    expect(await screen.findByText('Mesa VIP')).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, options]) => options?.method === 'POST');
    expect(JSON.parse(post[1].body)).toEqual({ numero: 2, nombre: 'Mesa VIP' });
  });
});
