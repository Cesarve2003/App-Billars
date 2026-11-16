import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TablesPage from '../components/TablesPage.jsx';

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  };
}

describe('TablesPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('abre una mesa programada con jugadores desde el POS', async () => {
    const table = { id: 'table-1', numero: 1, nombre: 'Principal', activo: true, estado: 'DISPONIBLE', sesion: null };
    const session = {
      sesion_id: 'session-1', mesa_id: table.id, numero_mesa: 1, estado_sesion: 'ACTIVA',
      estado_mesa: 'OCUPADA', modalidad: 'PROGRAMADA', duracion_programada_segundos: 3600,
      segundos_facturables: 0, segundos_restantes: 3600, tiempo_saldo_centavos: 0,
      jugadores: [{ id: 'player-1', alias: 'Ana', salida_en: null }],
    };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url.endsWith('/mesas/estado')) return response({ mesas: [table] });
      if (url.endsWith('/mesas/table-1/sesiones') && options.method === 'POST') {
        return response({ sesion: session }, 201);
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<TablesPage token="jwt-admin" />);
    await user.click(await screen.findByRole('button', { name: 'Abrir mesa' }));
    const form = screen.getByRole('heading', { name: 'Abrir mesa 1' }).closest('form');
    await user.selectOptions(within(form).getByLabelText('Modalidad'), 'PROGRAMADA');
    await user.clear(within(form).getByLabelText('Duración en minutos'));
    await user.type(within(form).getByLabelText('Duración en minutos'), '60');
    await user.type(within(form).getByLabelText(/Jugadores/), 'Ana');
    await user.click(within(form).getByRole('button', { name: 'Iniciar sesión' }));
    expect(await screen.findByText('01:00:00')).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url]) => url.endsWith('/mesas/table-1/sesiones'));
    expect(JSON.parse(post[1].body)).toEqual({
      modalidad: 'PROGRAMADA', duracion_programada_segundos: 3600,
      jugadores: [{ alias: 'Ana' }],
    });
  });
});
