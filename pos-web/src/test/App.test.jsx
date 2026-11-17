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
    const fetchMock = vi.fn(async (url) => {
      if (url.includes('/auth/refresh')) return {
        ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ access_token: 'jwt-cajero', usuario: {
          id: 'user-1', nombre: 'Cajero', correo: 'cajero@app.local', rol: 'CAJERO',
          establecimiento: 'App Billars', requiere_cambio_password: false,
        } }),
      };
      if (url.includes('/mesas/estado')) return {
        ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ mesas: [] }),
      };
      return {
        ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ cuenta: account }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Cobros' }));
    await user.type(screen.getByLabelText('ID de sesión'), account.sesion_id);
    await user.click(screen.getByRole('button', { name: 'Cargar cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Mesa 4' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/api/sesiones/${account.sesion_id}/cuenta`), expect.objectContaining({
      headers: { Authorization: 'Bearer jwt-cajero' },
    }));
  });

  it('muestra el tratamiento específico de un 401', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ error: { code: 'CREDENCIALES_INVALIDAS', message: 'Correo o contraseña incorrectos.' } }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByLabelText('Correo electrónico'), 'cajero@app.local');
    await user.type(screen.getByLabelText('Contraseña'), 'incorrecta-2026');
    await user.click(screen.getByRole('button', { name: 'Ingresar al POS' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/correo o contraseña incorrectos/i);
  });
});
