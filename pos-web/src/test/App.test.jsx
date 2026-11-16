import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { account } from './fixtures.js';

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('carga una cuenta real mediante Authorization Bearer', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ cuenta: account }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Cobros' }));
    await user.type(screen.getByLabelText('Token de acceso'), 'jwt-cajero');
    await user.type(screen.getByLabelText('ID de sesión'), account.sesion_id);
    await user.click(screen.getByRole('button', { name: 'Cargar cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Mesa 4' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/api/sesiones/${account.sesion_id}/cuenta`), expect.objectContaining({
      headers: { Authorization: 'Bearer jwt-cajero' },
    }));
  });

  it('muestra el tratamiento específico de un 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({}),
    }));
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Cobros' }));
    await user.type(screen.getByLabelText('Token de acceso'), 'expirado');
    await user.type(screen.getByLabelText('ID de sesión'), account.sesion_id);
    await user.click(screen.getByRole('button', { name: 'Cargar cuenta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Error 401');
    expect(screen.getByRole('alert')).toHaveTextContent(/token no es válido/i);
  });
});
