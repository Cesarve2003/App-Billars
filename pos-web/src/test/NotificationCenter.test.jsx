import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import NotificationCenter from '../components/NotificationCenter.jsx';

const ahora = new Date().toISOString();
const notificaciones = [
  {
    id: 'n-1', tipo: 'tiempo', tono: 'gold', titulo: 'Mesa 7 · quedan 2 minutos',
    descripcion: 'Avise a los jugadores.', creadoEn: ahora, leida: false,
  },
  {
    id: 'n-2', tipo: 'pago', tono: 'success', titulo: 'Pago registrado',
    descripcion: 'Comprobante REC-001.', creadoEn: ahora, leida: true,
  },
];

describe('NotificationCenter', () => {
  it('muestra el contador de no leídas y abre el panel', async () => {
    const user = userEvent.setup();
    render(<NotificationCenter notificaciones={notificaciones} onMarcarTodas={vi.fn()} onMarcarLeida={vi.fn()} />);

    const campana = screen.getByRole('button', { name: 'Notificaciones, 1 sin leer' });
    await user.click(campana);

    expect(screen.getByRole('dialog', { name: 'Centro de notificaciones' })).toBeInTheDocument();
    expect(screen.getByText('Mesa 7 · quedan 2 minutos')).toBeInTheDocument();
    expect(screen.getByText('Comprobante REC-001.')).toBeInTheDocument();
    expect(screen.getByText('1 sin leer')).toBeInTheDocument();
  });

  it('permite marcar todas como leídas y notifica el clic en una notificación', async () => {
    const user = userEvent.setup();
    const onMarcarTodas = vi.fn();
    const onMarcarLeida = vi.fn();
    render(<NotificationCenter notificaciones={notificaciones} onMarcarTodas={onMarcarTodas} onMarcarLeida={onMarcarLeida} />);

    await user.click(screen.getByRole('button', { name: 'Notificaciones, 1 sin leer' }));
    await user.click(screen.getByRole('button', { name: 'Marcar todas como leídas' }));
    expect(onMarcarTodas).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Mesa 7 · quedan 2 minutos/ }));
    expect(onMarcarLeida).toHaveBeenCalledWith('n-1');
  });

  it('se cierra con Escape y muestra el estado vacío', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<NotificationCenter notificaciones={notificaciones} onMarcarTodas={vi.fn()} onMarcarLeida={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Notificaciones, 1 sin leer' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    rerender(<NotificationCenter notificaciones={[]} onMarcarTodas={vi.fn()} onMarcarLeida={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Notificaciones' }));
    expect(screen.getByText('Sin notificaciones por ahora')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marcar todas como leídas' })).toBeDisabled();
  });
});
