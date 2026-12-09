import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChatModerationPage from '../components/ChatModerationPage.jsx';

const message = {
  id: '11111111-1111-4111-8111-111111111111', contenido: 'Mensaje para los jugadores',
  estado: 'PUBLICADO', fijado: false, creado_en: '2026-12-07T20:00:00.000Z',
  autor: { nombre: 'Cliente Uno', foto_url: null }, autor_id: '22222222-2222-4222-8222-222222222222',
  reportes_pendientes: 1,
};
const report = {
  id: '33333333-3333-4333-8333-333333333333', mensaje_id: message.id,
  motivo: 'Contenido inapropiado', estado: 'PENDIENTE', creado_en: '2026-12-07T20:01:00.000Z',
  reportado_por: 'Cliente Dos', autor: 'Cliente Uno', autor_id: message.autor_id,
  contenido: message.contenido, mensaje_estado: 'PUBLICADO', nota_resolucion: null,
};

describe('ChatModerationPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('muestra mensajes y permite fijarlos desde la moderación ADMIN', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (options.method === 'PATCH') return jsonResponse({ mensaje: { ...message, fijado: true } });
      if (String(url).includes('/chat/reportes')) return jsonResponse({ reportes: [report], paginacion: { hay_mas: false } });
      return jsonResponse({ mensajes: [message], paginacion: { hay_mas: false } });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<ChatModerationPage token="jwt-admin" />);
    await user.click(await screen.findByRole('button', { name: /Moderación/ }));
    expect((await screen.findAllByText('Mensaje para los jugadores')).length).toBe(2);
    expect(screen.getByText('Contenido inapropiado')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fijar' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/chat/mensajes/${message.id}/fijar`),
      expect.objectContaining({ method: 'PATCH' })));
    expect(await screen.findByText('Mensaje fijado.')).toBeInTheDocument();
  });

  it('permite al CAJERO ver el chat sin consultar reportes ni ofrecer acciones de ADMIN', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ mensajes: [message] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ChatModerationPage token="jwt-cajero" role="CAJERO" connected />);
    expect(await screen.findByText(message.contenido)).toBeInTheDocument();
    expect(screen.getByRole('log', { name: 'Mensajes del chat global' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Moderación/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fijar' })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/chat/mensajes');
  });

  it('refresca la conversación al recibir una revisión de Socket.io', async () => {
    let messages = [message];
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ mensajes: messages })));
    const { rerender } = render(<ChatModerationPage token="jwt-cajero" role="CAJERO" refreshKey={0} />);
    await screen.findByText(message.contenido);
    messages = [...messages, { ...message, id: 'message-2', contenido: 'Mensaje desde el celular' }];
    rerender(<ChatModerationPage token="jwt-cajero" role="CAJERO" refreshKey={1} />);
    expect(await screen.findByText('Mensaje desde el celular')).toBeInTheDocument();
  });

  it('el cajero envía con su sesión autenticada y ve el mensaje confirmado sin acceder a moderación', async () => {
    const user = userEvent.setup();
    let messages = [];
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (options.method === 'POST') {
        expect(url).toContain('/chat/mensajes');
        expect(options.headers.Authorization).toBe('Bearer jwt-cajero');
        expect(JSON.parse(options.body)).toEqual({ contenido: 'Hola desde caja' });
        const sent = { ...message, autor: { nombre: 'Cajero', foto_url: null }, es_propio: true, contenido: 'Hola desde caja' };
        messages = [sent];
        return jsonResponse({ mensaje: sent }, 201);
      }
      return jsonResponse({ mensajes: messages });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<ChatModerationPage token="jwt-cajero" role="CAJERO" connected />);
    await screen.findByText(/Todavía no hay mensajes/);
    await user.type(screen.getByRole('textbox', { name: 'Mensaje al chat global' }), 'Hola desde caja');
    await user.click(screen.getByRole('button', { name: 'Enviar', exact: true }));
    expect(await screen.findByText('Hola desde caja')).toBeInTheDocument();
    expect(screen.getByText('Cajero · Tú')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/chat/reportes'))).toBe(false);
  });
});

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status,
    headers: new Headers({ 'content-type': 'application/json' }), json: async () => body };
}
