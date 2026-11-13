import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PaymentForm from '../components/PaymentForm.jsx';
import { account } from './fixtures.js';

describe('PaymentForm', () => {
  it('exige comprobante y verificación visual antes de habilitar el cobro', async () => {
    const user = userEvent.setup();
    render(<PaymentForm account={account} token="jwt" sessionId={account.sesion_id} onPaid={vi.fn()} />);
    const submit = screen.getByRole('button', { name: /validar y cobrar/i });
    expect(submit).toBeDisabled();

    await user.upload(screen.getByLabelText(/capturar o subir comprobante/i), new File(['img'], 'receipt.jpg', { type: 'image/jpeg' }));
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    expect(submit).toBeEnabled();
    expect(screen.getByAltText('Vista previa del comprobante')).toBeInTheDocument();
  });

  it('permite asignar un monto de tiempo y unidades para un pago parcial', async () => {
    const user = userEvent.setup();
    render(<PaymentForm account={account} token="jwt" sessionId={account.sesion_id} onPaid={vi.fn()} />);
    await user.click(screen.getByRole('radio', { name: /parcial/i }));
    await user.clear(screen.getByLabelText('Monto de tiempo'));
    await user.type(screen.getByLabelText('Monto de tiempo'), '0.50');
    await user.clear(screen.getByLabelText('Cantidad de Agua'));
    await user.type(screen.getByLabelText('Cantidad de Agua'), '2');
    expect(screen.getByText(/monto esperado/i).nextElementSibling).toHaveTextContent(/5,50/);
  });
});
