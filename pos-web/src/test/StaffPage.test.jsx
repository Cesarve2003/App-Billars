import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StaffPage from '../components/StaffPage.jsx';

const response = (body, status = 200) => ({
  ok: status >= 200 && status < 300, status,
  headers: new Headers({ 'content-type': 'application/json' }), json: async () => body,
});

describe('StaffPage', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('crea y muestra cuentas de cajero administradas', async () => {
    let users = [{ id: 'admin-1', nombre: 'Admin', correo: 'admin@app.local', rol: 'ADMIN', activo: true }];
    const fetchMock = vi.fn(async (_url, options = {}) => {
      if (options.method === 'POST') {
        const input = JSON.parse(options.body);
        const created = { id: 'cashier-1', ...input, rol: 'CAJERO', activo: true };
        users = [...users, created];
        return response({ usuario: created }, 201);
      }
      return response({ personal: users });
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<StaffPage token="jwt-admin" />);
    expect(await screen.findByText('Admin')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nombre'), 'Cajera Uno');
    await user.type(screen.getByLabelText('Correo'), 'cajera@app.local');
    await user.type(screen.getByLabelText('Contraseña temporal'), 'Temporal-2026!');
    await user.click(screen.getByRole('button', { name: 'Crear cajero' }));
    expect(await screen.findByText('Cajera Uno')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, options]) => options?.headers?.Authorization === 'Bearer jwt-admin')).toBe(true);
  });
});
