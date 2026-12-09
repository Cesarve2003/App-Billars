import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PaymentForm from '../components/PaymentForm.jsx';
import { account } from './fixtures.js';

describe('PaymentForm', () => {
  afterEach(() => vi.unstubAllGlobals());

  const zeroAccount = { ...account, estado_sesion: 'POR_COBRAR', segundos_facturables: 5,
    tiempo_calculado_centavos: 0, tiempo_cobrado_centavos: 0, tiempo_pagado_centavos: 0,
    tiempo_saldo_centavos: 0, total_centavos: 0, saldo_centavos: 0, consumos: [] };

  it('ofrece confirmar el cierre sin saldo y exige motivo sin registrar un pago de cero', async () => {
    const user = userEvent.setup();
    const result = { sin_cobro: true, repetido: false,
      cuenta: { ...zeroAccount, estado_sesion: 'FINALIZADA', estado_mesa: 'DISPONIBLE', version: 4 } };
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200,
      headers: new Headers({ 'content-type': 'application/json' }), json: async () => result }));
    vi.stubGlobal('fetch', fetchMock);
    const onClosed = vi.fn();
    const onPaid = vi.fn();
    render(<PaymentForm account={zeroAccount} token="jwt-cajero" sessionId={account.sesion_id}
      onPaid={onPaid} onClosed={onClosed} />);
    expect(screen.queryByRole('button', { name: /Registrar cobro/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar cuenta sin saldo' }));
    const confirm = screen.getByRole('button', { name: 'Confirmar cierre y liberar mesa' });
    expect(confirm).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Motivo del cierre sin saldo'), 'Sesión breve redondeada a cero');
    await user.click(confirm);
    expect(onClosed).toHaveBeenCalledWith(result);
    expect(onPaid).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/sesiones/${account.sesion_id}/cerrar-sin-saldo`),
      expect.objectContaining({ method: 'POST', headers: { Authorization: 'Bearer jwt-cajero', 'Content-Type': 'application/json' },
        body: JSON.stringify({ version_cuenta: 3, motivo: 'Sesión breve redondeada a cero' }) }));
  });

  it('no ofrece cierre sin saldo si hay deuda o todavía corre el tiempo', () => {
    const { rerender } = render(<PaymentForm account={account} token="jwt" sessionId={account.sesion_id} onPaid={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Cerrar cuenta sin saldo' })).not.toBeInTheDocument();
    rerender(<PaymentForm account={{ ...zeroAccount, estado_sesion: 'ACTIVA' }} token="jwt"
      sessionId={account.sesion_id} onPaid={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Cerrar cuenta sin saldo' })).not.toBeInTheDocument();
    expect(screen.getByText(/Detenga el tiempo desde Mesas/)).toBeInTheDocument();
  });

  it('no libera la mesa localmente si la cuenta cambió y permite recargar la cuenta', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 409,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ error: { code: 'CUENTA_CAMBIO', message: 'La cuenta cambió antes del cierre.' } }) })));
    const onClosed = vi.fn();
    const onConflict = vi.fn();
    render(<PaymentForm account={zeroAccount} token="jwt" sessionId={account.sesion_id}
      onPaid={vi.fn()} onClosed={onClosed} onConflict={onConflict} />);
    await user.click(screen.getByRole('button', { name: 'Cerrar cuenta sin saldo' }));
    await user.type(screen.getByLabelText('Motivo del cierre sin saldo'), 'Cierre verificado');
    await user.click(screen.getByRole('button', { name: 'Confirmar cierre y liberar mesa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('La cuenta cambió antes del cierre.');
    expect(onClosed).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Actualizar cuenta' }));
    expect(onConflict).toHaveBeenCalled();
  });

  it('permite volver de la confirmación y bloquea el cierre si se está editando un nuevo importe', async () => {
    const user = userEvent.setup();
    render(<PaymentForm account={zeroAccount} token="jwt" sessionId={account.sesion_id} onPaid={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Cerrar cuenta sin saldo' }));
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('button', { name: 'Confirmar cierre y liberar mesa' })).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Total final'));
    await user.type(screen.getByLabelText('Total final'), '2.00');
    expect(screen.getByRole('button', { name: 'Cerrar cuenta sin saldo' })).toBeDisabled();
    expect(screen.getByLabelText('Motivo obligatorio')).toBeInTheDocument();
  });

  it('permite efectivo y exige evidencia únicamente para la porción transferida', async () => {
    const user = userEvent.setup();
    render(<PaymentForm account={account} token="jwt" sessionId={account.sesion_id} onPaid={vi.fn()} />);
    const submit = screen.getByRole('button', { name: /registrar cobro/i });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText('Efectivo de Cuenta general de la mesa'), '10.00');
    expect(submit).toBeEnabled();
    await user.clear(screen.getByLabelText('Efectivo de Cuenta general de la mesa'));
    await user.type(screen.getByLabelText('Transferencia de Cuenta general de la mesa'), '10.00');
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText('Número de comprobante de Cuenta general de la mesa'), 'trf-12345');
    expect(submit).toBeDisabled();
    await user.upload(screen.getByLabelText('Comprobante de Cuenta general de la mesa'),
      new File(['img'], 'receipt.jpg', { type: 'image/jpeg' }));
    expect(screen.getByAltText('Vista previa del comprobante de Cuenta general de la mesa')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Verificar transferencia de Cuenta general de la mesa'));
    expect(submit).toBeEnabled();
  });

  it('divide el saldo por igual y permite método mixto por integrante', async () => {
    const user = userEvent.setup();
    const twoPlayers = { ...account, jugadores: [...account.jugadores,
      { id: '55555555-5555-4555-8555-555555555555', alias: 'Luis' }] };
    render(<PaymentForm account={twoPlayers} token="jwt" sessionId={account.sesion_id} onPaid={vi.fn()} />);
    await user.click(screen.getByRole('radio', { name: /por integrantes/i }));
    await user.click(screen.getByRole('button', { name: /dividir saldo por igual/i }));
    expect(screen.getByLabelText('Efectivo de Ana')).toHaveValue('5.00');
    expect(screen.getByLabelText('Efectivo de Luis')).toHaveValue('5.00');
    await user.clear(screen.getByLabelText('Efectivo de Ana'));
    await user.type(screen.getByLabelText('Efectivo de Ana'), '2.00');
    await user.type(screen.getByLabelText('Transferencia de Ana'), '3.00');
    expect(screen.getByLabelText('Número de comprobante de Ana')).toBeInTheDocument();
    expect(screen.getByText(/Saldo sin asignar:/)).toHaveTextContent(/0,00/);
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
    expect(amount).toHaveValue('10.00');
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
    expect(total).toHaveValue('0.53');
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
    expect(screen.getByRole('heading', { name: 'Cuenta general de la mesa' })).toBeInTheDocument();
    expect(screen.getByLabelText('Efectivo de Cuenta general de la mesa')).toBeInTheDocument();
  });
});
