import { render, screen, waitFor } from '@testing-library/react';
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
    const realtime = createRealtimeHarness();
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
      if (url.includes('/notificaciones/alertas-pos')) return jsonResponse({ alertas: [] });
      return {
        ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ cuenta: account }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<App socketFactory={realtime.factory} />);
    await user.click(await screen.findByRole('button', { name: 'Cobros' }));
    await user.type(screen.getByLabelText('ID de sesión'), account.sesion_id);
    await user.click(screen.getByRole('button', { name: 'Cargar cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Mesa 4' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/api/sesiones/${account.sesion_id}/cuenta`), expect.objectContaining({
      headers: { Authorization: 'Bearer jwt-cajero' },
    }));
    expect(realtime.factory).toHaveBeenCalledWith('jwt-cajero');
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
    render(<App socketFactory={createRealtimeHarness().factory} />);
    await user.type(await screen.findByLabelText('Correo electrónico'), 'cajero@app.local');
    await user.type(screen.getByLabelText('Contraseña'), 'incorrecta-2026');
    await user.click(screen.getByRole('button', { name: 'Ingresar al POS' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/correo o contraseña incorrectos/i);
  });

  it('recarga mesas y la cuenta activa al recibir eventos Socket.io', async () => {
    const realtime = createRealtimeHarness();
    const fetchMock = vi.fn(async (url) => {
      if (url.includes('/auth/refresh')) return jsonResponse({ access_token: 'jwt-live', usuario: {
        id: 'user-live', nombre: 'Cajero', correo: 'cajero@app.local', rol: 'CAJERO',
        establecimiento: 'App Billars', requiere_cambio_password: false,
      } });
      if (url.includes('/mesas/estado')) return jsonResponse({ mesas: [] });
      if (url.includes('/notificaciones/alertas-pos')) return jsonResponse({ alertas: [] });
      if (url.includes(`/sesiones/${account.sesion_id}/cuenta`)) return jsonResponse({ cuenta: account });
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<App socketFactory={realtime.factory} />);
    expect(await screen.findByText('0 mesas activas')).toBeInTheDocument();
    realtime.emit('mesas:actualizadas', { sesion_id: 'otra-sesion' });
    await waitFor(() => expect(callsTo(fetchMock, '/mesas/estado')).toBe(2));

    await user.click(screen.getByRole('button', { name: 'Cobros' }));
    await user.type(screen.getByLabelText('ID de sesión'), account.sesion_id);
    await user.click(screen.getByRole('button', { name: 'Cargar cuenta' }));
    await screen.findByRole('heading', { name: 'Mesa 4' });
    realtime.emit('cuenta:actualizada', { sesion_id: account.sesion_id });
    await waitFor(() => expect(callsTo(fetchMock, `/sesiones/${account.sesion_id}/cuenta`)).toBe(2));
  });

  it('mantiene visible la alerta de dos minutos hasta que el cajero la reconoce', async () => {
    const realtime = createRealtimeHarness();
    const alertId = '90000000-0000-4000-8000-000000000001';
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url.includes('/auth/refresh')) return jsonResponse({ access_token: 'jwt-alerta', usuario: {
        id: 'user-live', nombre: 'Cajero', correo: 'cajero@app.local', rol: 'CAJERO',
        establecimiento: 'App Billars', requiere_cambio_password: false,
      } });
      if (url.endsWith('/notificaciones/alertas-pos')) return jsonResponse({ alertas: [] });
      if (url.includes(`/notificaciones/alertas-pos/${alertId}/reconocer`) && options.method === 'POST') {
        return jsonResponse({ alerta: { id: alertId } });
      }
      if (url.includes('/mesas/estado')) return jsonResponse({ mesas: [] });
      if (url.includes('/clientes')) return jsonResponse({ clientes: [] });
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<App socketFactory={realtime.factory} />);
    expect(await screen.findByText('0 mesas activas')).toBeInTheDocument();
    realtime.emit('sesion:alerta-dos-minutos', {
      alerta_id: alertId, sesion_id: 'sesion-alerta', numero_mesa: 7, segundos_restantes: 120,
    });
    expect(await screen.findByText('Quedan 2 minutos en Mesa 7')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Entendido' }));
    await waitFor(() => expect(screen.queryByText('Quedan 2 minutos en Mesa 7')).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/${alertId}/reconocer`),
      expect.objectContaining({ method: 'POST' }));
  });

  it('convierte un pago en vivo en toast y actualiza el contador de la campana', async () => {
    const realtime = createRealtimeHarness();
    const fetchMock = vi.fn(async (url) => {
      if (url.includes('/auth/refresh')) return jsonResponse({ access_token: 'jwt-notif', usuario: {
        id: 'user-notif', nombre: 'Cajero', correo: 'cajero@app.local', rol: 'CAJERO',
        establecimiento: 'App Billars', requiere_cambio_password: false,
      } });
      if (url.includes('/mesas/estado')) return jsonResponse({ mesas: [] });
      if (url.includes('/notificaciones/alertas-pos')) return jsonResponse({ alertas: [] });
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<App socketFactory={realtime.factory} />);
    expect(await screen.findByText('0 mesas activas')).toBeInTheDocument();

    realtime.emit('pago:exitoso', {
      evento_id: 'evento-pago-1', pago_id: 'pago-1', numero_comprobante: 'REC-020',
      monto_centavos: 500, sesion_id: 'sesion-x',
    });

    expect(await screen.findByText('Pago registrado')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Notificaciones, 1 sin leer' }));
    await user.click(screen.getByRole('button', { name: 'Marcar todas como leídas' }));
    expect(screen.getByRole('button', { name: 'Notificaciones' })).toBeInTheDocument();
  });
});

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status,
    headers: new Headers({ 'content-type': 'application/json' }), json: async () => body };
}

function callsTo(mock, path) {
  return mock.mock.calls.filter(([url]) => url.includes(path)).length;
}

function createRealtimeHarness() {
  const listeners = new Map();
  const socket = {
    on: vi.fn((event, listener) => {
      const current = listeners.get(event) ?? [];
      listeners.set(event, [...current, listener]);
      return socket;
    }),
    disconnect: vi.fn(),
  };
  return {
    socket,
    factory: vi.fn(() => socket),
    emit(event, payload) {
      for (const listener of listeners.get(event) ?? []) listener(payload);
    },
  };
}
