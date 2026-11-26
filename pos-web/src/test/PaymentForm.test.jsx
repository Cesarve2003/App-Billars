import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PaymentForm from '../components/PaymentForm.jsx';
import { account } from './fixtures.js';

describe('PaymentForm', () => {
  it('exige número, foto y verificación visual antes de habilitar el cobro', async () => {
    const user = userEvent.setup();
    render(<PaymentForm account={account} token="jwt" sessionId={account.sesion_id} onPaid={vi.fn()} />);
    const submit = screen.getByRole('button', { name: /validar y cobrar/i });
    expect(submit).toBeDisabled();

    await user.upload(screen.getByLabelText(/capturar o subir comprobante/i), new File(['img'], 'receipt.jpg', { type: 'image/jpeg' }));
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText(/número de comprobante/i), 'trf-12345');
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

  it('guarda un monto manual de tiempo con motivo antes del cobro', async () => {
    const user = userEvent.setup();
    const adjustedAccount = {
      ...account, estado_sesion: 'POR_COBRAR', version: 4,
      tiempo_cobrado_centavos: 500, tiempo_ajuste_centavos: -100,
      tiempo_ajuste_motivo: 'Se cobran cincuenta minutos', saldo_centavos: 900,
    };
    const fetchMock = vi.fn(async (_url, options) => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ cuenta: adjustedAccount }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const onAccountUpdated = vi.fn();
    render(<PaymentForm account={{ ...account, estado_sesion: 'POR_COBRAR' }} token="jwt"
      sessionId={account.sesion_id} onPaid={vi.fn()} onAccountUpdated={onAccountUpdated} />);

    const amount = screen.getByLabelText('Total final');
    expect(amount).toHaveValue(10);
    await user.clear(amount);
    await user.type(amount, '9.00');
    await user.type(screen.getByLabelText('Motivo obligatorio'), 'Se cobran cincuenta minutos');
    await user.click(screen.getByRole('button', { name: 'Guardar total a cobrar' }));

    expect(onAccountUpdated).toHaveBeenCalledWith(adjustedAccount);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({
      version_cuenta: 3, monto_tiempo_centavos: 500,
      motivo: 'Se cobran cincuenta minutos',
    });
  });

  it('interpreta el valor editado como total final sin volver a sumar productos', async () => {
    const user = userEvent.setup();
    const stoppedAccount = {
      ...account, estado_sesion: 'POR_COBRAR', tiempo_calculado_centavos: 3,
      tiempo_cobrado_centavos: 3, tiempo_pagado_centavos: 0, tiempo_saldo_centavos: 3,
      saldo_centavos: 53,
      consumos: [{ ...account.consumos[0], cantidad: 1, cantidad_pagada: 0, pendiente: 1,
        precio_unitario_centavos: 50, saldo_centavos: 50 }],
    };
    const fetchMock = vi.fn(async (_url, options) => ({
      ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ cuenta: { ...stoppedAccount, version: 4, tiempo_cobrado_centavos: 105,
        tiempo_saldo_centavos: 105, tiempo_ajuste_centavos: 102, saldo_centavos: 155 } }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(<PaymentForm account={stoppedAccount} token="jwt" sessionId={account.sesion_id}
      onPaid={vi.fn()} onAccountUpdated={vi.fn()} />);

    const total = screen.getByLabelText('Total final');
    expect(total).toHaveValue(0.53);
    await user.clear(total);
    await user.type(total, '1.55');
    expect(screen.getByText(/Tiempo incluido:/).closest('span')).toHaveTextContent(/1,05/);
    expect(screen.getByText(/Consumos incluidos:/).closest('span')).toHaveTextContent(/0,50/);
    await user.type(screen.getByLabelText('Motivo obligatorio'), 'Valor acordado con el cliente');
    await user.click(screen.getByRole('button', { name: 'Guardar total a cobrar' }));

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      version_cuenta: 3, monto_tiempo_centavos: 105, motivo: 'Valor acordado con el cliente',
    });
  });

  it('no derriba la pantalla si una actualización anterior omite jugadores', () => {
    const { jugadores: _players, ...accountWithoutPlayers } = account;
    render(<PaymentForm account={accountWithoutPlayers} token="jwt" sessionId={account.sesion_id}
      onPaid={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: /Jugador asociado/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Cuenta general de la mesa' })).toBeInTheDocument();
  });
});
