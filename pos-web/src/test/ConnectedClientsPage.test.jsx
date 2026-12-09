import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ConnectedClientsPage from '../components/ConnectedClientsPage.jsx';

const user = { id: 'client-1', nombre: 'Ana Jugadora', foto_url: null,
  conectado_desde: '2026-12-08T12:00:00Z', conexiones: 2 };
const snapshot = (users) => ({ usuarios: users, total: users.length, consultado_en: '2026-12-08T12:05:00Z' });
const jsonResponse = (body, status = 200) => ({ ok: status === 200, status,
  headers: new Headers({ 'content-type': 'application/json' }), json: async () => body });

describe('usuarios conectados', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('solo muestra clientes conectados, sin controles para modificar o asignar mesas', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(snapshot([user])));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConnectedClientsPage token="jwt-pos" connected />);
    expect(await screen.findByRole('heading', { name: 'Ana Jugadora' })).toBeInTheDocument();
    expect(screen.getByText('2 conexiones activas')).toBeInTheDocument();
    expect(screen.getByText('Solo visualización.', { exact: false })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/clientes/conectados'),
      expect.objectContaining({ cache: 'no-store', headers: { Authorization: 'Bearer jwt-pos' } }));
  });

  it('quita a quien se desconecta al recibir una revisión en vivo', async () => {
    let users = [user];
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(snapshot(users))));
    const { rerender } = render(<ConnectedClientsPage token="jwt-pos" connected refreshKey={0} />);
    await screen.findByRole('heading', { name: user.nombre });
    users = [];
    rerender(<ConnectedClientsPage token="jwt-pos" connected refreshKey={1} />);
    expect(await screen.findByText('No hay clientes conectados a la app en este momento.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: user.nombre })).not.toBeInTheDocument();
  });

  it('no presenta una lista antigua como confirmada si falla la consulta', async () => {
    const interaction = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(snapshot([user])))
      .mockResolvedValue(jsonResponse({ error: { message: 'Conexión no disponible' } }, 503));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConnectedClientsPage token="jwt-pos" connected />);
    await screen.findByRole('heading', { name: user.nombre });
    await interaction.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se puede confirmar quién está conectado');
    expect(screen.queryByRole('heading', { name: user.nombre })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  });
});
