import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TablesPage, { displayedSessionSeconds } from '../components/TablesPage.jsx';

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
      if (url.includes('/clientes?')) return response({ clientes: [] });
      if (url.endsWith('/mesas/table-1/sesiones') && options.method === 'POST') {
        return response({ sesion: session }, 201);
      }
      if (url.endsWith('/sesiones/session-1/jugadores') && options.method === 'POST') {
        return response({ sesion: { ...session, jugadores: [
          ...session.jugadores, { id: 'player-2', alias: 'Luis', salida_en: null },
        ] } }, 201);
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
    await user.type(within(form).getByLabelText(/Otros jugadores ocasionales/), 'Ana');
    await user.click(within(form).getByRole('button', { name: 'Iniciar sesión' }));
    expect(await screen.findByText('01:00:00')).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url]) => url.endsWith('/mesas/table-1/sesiones'));
    expect(JSON.parse(post[1].body)).toEqual({
      modalidad: 'PROGRAMADA', duracion_programada_segundos: 3600,
      jugadores: [{ alias: 'Ana' }],
    });
    expect(screen.queryByRole('heading', { name: 'Opciones para mesas activas' })).not.toBeInTheDocument();
    const playersSection = screen.getByRole('heading', { name: 'Agregar jugador a una mesa' }).closest('section');
    await user.type(within(playersSection).getByLabelText('Nuevo jugador'), 'Luis');
    await user.click(within(playersSection).getByRole('button', { name: 'Agregar ocasional' }));
    expect(await screen.findByText('Luis')).toBeInTheDocument();
    const playerCall = fetchMock.mock.calls.find(([url]) => url.endsWith('/sesiones/session-1/jugadores'));
    expect(JSON.parse(playerCall[1].body)).toEqual({ alias: 'Luis' });
  });

  it('hace avanzar el tiempo libre y descender el programado entre lecturas del servidor', () => {
    const serverTime = '2026-11-16T12:00:00.000Z';
    const fiveSecondsLater = Date.parse(serverTime) + 5000;
    expect(displayedSessionSeconds({
      modalidad: 'LIBRE', estado_sesion: 'ACTIVA', segundos_facturables: 30, hora_servidor: serverTime,
    }, fiveSecondsLater)).toBe(35);
    expect(displayedSessionSeconds({
      modalidad: 'PROGRAMADA', estado_sesion: 'ACTIVA', segundos_restantes: 4, hora_servidor: serverTime,
    }, fiveSecondsLater)).toBe(0);
    expect(displayedSessionSeconds({
      modalidad: 'LIBRE', estado_sesion: 'PAUSADA', segundos_facturables: 30, hora_servidor: serverTime,
    }, fiveSecondsLater)).toBe(30);
  });

  it('cambia modalidad y retira una apertura cancelada del tablero', async () => {
    const session = {
      sesion_id: 'session-2', mesa_id: 'table-2', numero_mesa: 2, estado_sesion: 'ACTIVA',
      estado_mesa: 'OCUPADA', modalidad: 'LIBRE', duracion_programada_segundos: null,
      segundos_facturables: 120, segundos_restantes: null, tiempo_saldo_centavos: 20,
      jugadores: [{ id: 'player-2', alias: 'Luis', salida_en: null }],
    };
    const table = { id: 'table-2', numero: 2, nombre: null, activo: true, estado: 'OCUPADA', sesion: session };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url.endsWith('/mesas/estado')) return response({ mesas: [table] });
      if (url.includes('/clientes?')) return response({ clientes: [] });
      if (url.endsWith('/sesiones/session-2/cambiar-modalidad')) {
        return response({ sesion: { ...session, modalidad: 'PROGRAMADA', duracion_programada_segundos: 3600, segundos_restantes: 3600 } });
      }
      if (url.endsWith('/sesiones/session-2/cancelar')) {
        return response({ sesion: { ...session, estado_sesion: 'CANCELADA', estado_mesa: 'DISPONIBLE', tiempo_saldo_centavos: 0 } });
      }
      throw new Error(`URL inesperada: ${url} ${options.method ?? 'GET'}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<TablesPage token="jwt-cajero" />);

    await user.click(await screen.findByRole('button', { name: 'A programado' }));
    const modeForm = (await screen.findByRole('heading', { name: 'Cambiar modalidad' })).closest('form');
    await user.type(within(modeForm).getByLabelText('Motivo de la acción'), 'Solicitud de los jugadores');
    await user.click(within(modeForm).getByRole('button', { name: 'Confirmar acción' }));
    expect(await screen.findByText('Modalidad cambiada a tiempo programado.')).toBeInTheDocument();
    const changeCall = fetchMock.mock.calls.find(([url]) => url.endsWith('/cambiar-modalidad'));
    expect(JSON.parse(changeCall[1].body)).toEqual({
      modalidad: 'PROGRAMADA', duracion_programada_segundos: 3600,
      motivo: 'Solicitud de los jugadores',
    });

    await user.click(screen.getByRole('button', { name: 'Cancelar apertura' }));
    const cancelForm = (await screen.findByRole('heading', { name: 'Cancelar apertura' })).closest('form');
    await user.type(within(cancelForm).getByLabelText('Motivo de la acción'), 'Apertura equivocada');
    await user.click(within(cancelForm).getByRole('button', { name: 'Confirmar acción' }));
    expect(await screen.findByText('Apertura cancelada y mesa liberada.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir mesa' })).toBeInTheDocument();
  });

  it('envía la sesión de la mesa directamente al flujo de cobro', async () => {
    const onCharge = vi.fn();
    const session = {
      sesion_id: 'session-charge', mesa_id: 'table-charge', estado_sesion: 'POR_COBRAR',
      estado_mesa: 'OCUPADA', modalidad: 'LIBRE', segundos_facturables: 300,
      tiempo_saldo_centavos: 50, jugadores: [{ id: 'player-charge', alias: 'Cliente', salida_en: null }],
    };
    vi.stubGlobal('fetch', vi.fn(async () => response({ mesas: [{
      id: 'table-charge', numero: 3, nombre: null, activo: true, estado: 'OCUPADA', sesion: session,
    }] })));
    const user = userEvent.setup();
    render(<TablesPage token="jwt-cajero" onCharge={onCharge} />);
    await user.click(await screen.findByRole('button', { name: 'Ir a cobrar' }));
    expect(onCharge).toHaveBeenCalledWith('session-charge');
  });

  it('detiene el tiempo antes de abrir el cobro de una mesa activa', async () => {
    const onCharge = vi.fn();
    const session = {
      sesion_id: 'session-live-charge', mesa_id: 'table-live-charge', estado_sesion: 'ACTIVA',
      estado_mesa: 'OCUPADA', modalidad: 'LIBRE', segundos_facturables: 90,
      tiempo_saldo_centavos: 15, consumos: [],
      jugadores: [{ id: 'player-live', alias: 'Cliente', salida_en: null }],
    };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url.endsWith('/mesas/estado')) return response({ mesas: [{
        id: 'table-live-charge', numero: 5, activo: true, estado: 'OCUPADA', sesion: session,
      }] });
      if (url.includes('/clientes?')) return response({ clientes: [] });
      if (url.endsWith('/sesiones/session-live-charge/detener') && options.method === 'POST') {
        return response({ sesion: { ...session, estado_sesion: 'POR_COBRAR' } });
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<TablesPage token="jwt-cajero" onCharge={onCharge} />);
    await user.click(await screen.findByRole('button', { name: 'Detener e ir a cobrar' }));
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/detener'))).toBe(true);
    expect(onCharge).toHaveBeenCalledWith('session-live-charge');
    expect(screen.queryByRole('heading', { name: 'Detener tiempo' })).not.toBeInTheDocument();
  });

  it('agrega una bebida a la mesa y descuenta su stock', async () => {
    const session = {
      sesion_id: 'session-order', mesa_id: 'table-order', estado_sesion: 'ACTIVA',
      estado_mesa: 'OCUPADA', modalidad: 'LIBRE', segundos_facturables: 60,
      tiempo_saldo_centavos: 10, consumos: [],
      jugadores: [{ id: 'player-order', alias: 'Cliente', salida_en: null }],
    };
    const product = { id: 'product-cola', nombre: 'Cola', precio_centavos: 150, stock: 5, activo: true };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url.endsWith('/mesas/estado')) return response({ mesas: [{
        id: 'table-order', numero: 4, activo: true, estado: 'OCUPADA', sesion: session,
      }] });
      if (url.includes('/clientes?')) return response({ clientes: [] });
      if (url.endsWith('/catalogo/productos')) return response({ productos: [product] });
      if (url.endsWith('/sesiones/session-order/consumos') && options.method === 'POST') {
        return response({
          stock_actual: 3,
          cuenta: { ...session, version: 2, consumos: [{
            id: 'consumption-1', producto_id: product.id, nombre: 'Cola', cantidad: 2, cantidad_pagada: 0, pendiente: 2,
            precio_unitario_centavos: 150, saldo_centavos: 300,
          }] },
        }, 201);
      }
      if (url.endsWith('/sesiones/session-order/consumos/consumption-1/anular') && options.method === 'POST') {
        return response({
          producto_id: product.id, stock_actual: 5,
          cuenta: { ...session, version: 3, consumos: [] },
          anulacion: { consumo_id: 'consumption-1', tipo: 'NO_ENTREGADO' },
        });
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<TablesPage token="jwt-cajero" />);

    await user.click(await screen.findByRole('button', { name: 'Agregar bebida' }));
    const form = await screen.findByRole('heading', { name: 'Agregar bebida a Mesa 4' }).then((heading) => heading.closest('form'));
    await user.selectOptions(within(form).getByLabelText('Producto para la mesa'), product.id);
    await user.clear(within(form).getByLabelText('Cantidad para la mesa'));
    await user.type(within(form).getByLabelText('Cantidad para la mesa'), '2');
    await user.click(within(form).getByRole('button', { name: 'Agregar a la cuenta' }));
    expect(await screen.findByText('Bebida agregada a la cuenta y descontada del inventario.')).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url]) => url.endsWith('/sesiones/session-order/consumos'));
    expect(JSON.parse(post[1].body)).toEqual({ producto_id: product.id, cantidad: 2 });
    expect(screen.queryByRole('heading', { name: 'Agregar bebida a Mesa 4' })).not.toBeInTheDocument();
    expect(screen.getByText('2 × Cola')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Corregir' }));
    const cancellationForm = (await screen.findByRole('heading', { name: 'Retirar Cola de Mesa 4' })).closest('form');
    await user.type(within(cancellationForm).getByLabelText('Motivo de anulación del consumo'), 'Se agregó por equivocación');
    await user.click(within(cancellationForm).getByRole('button', { name: 'Anular consumo' }));
    expect(await screen.findByText('Consumo anulado y stock repuesto.')).toBeInTheDocument();
    expect(screen.queryByText('2 × Cola')).not.toBeInTheDocument();
    const cancellationCall = fetchMock.mock.calls.find(([url]) => url.endsWith('/consumption-1/anular'));
    expect(JSON.parse(cancellationCall[1].body)).toEqual({
      motivo: 'Se agregó por equivocación',
    });
  });

  it('vincula un cliente registrado con una mesa activa', async () => {
    const client = {
      id: 'client-mobile', nombre: 'Cliente Móvil', correo: 'movil@example.com', disponible: true,
    };
    const session = {
      sesion_id: 'session-client', mesa_id: 'table-client', estado_sesion: 'ACTIVA',
      estado_mesa: 'OCUPADA', modalidad: 'LIBRE', segundos_facturables: 60,
      tiempo_saldo_centavos: 10, consumos: [],
      jugadores: [{ id: 'player-guest', alias: 'Invitado', salida_en: null }],
    };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url.endsWith('/mesas/estado')) return response({ mesas: [{
        id: 'table-client', numero: 6, activo: true, estado: 'OCUPADA', sesion: session,
      }] });
      if (url.includes('/clientes?')) return response({ clientes: [client] });
      if (url.endsWith('/sesiones/session-client/jugadores') && options.method === 'POST') {
        return response({ sesion: { ...session, jugadores: [
          ...session.jugadores, { id: 'player-mobile', usuario_id: client.id, alias: client.nombre, salida_en: null },
        ] } }, 201);
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<TablesPage token="jwt-cajero" />);

    const section = (await screen.findByRole('heading', { name: 'Agregar jugador a una mesa' })).closest('section');
    await user.selectOptions(within(section).getByLabelText('Cliente registrado'), client.id);
    await user.click(within(section).getByRole('button', { name: 'Asignar cliente' }));
    expect(await screen.findByText('Cliente Móvil fue vinculado con la mesa.')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/sesiones/session-client/jugadores'));
    expect(JSON.parse(call[1].body)).toEqual({ usuario_id: client.id, alias: client.nombre });
  });
});
