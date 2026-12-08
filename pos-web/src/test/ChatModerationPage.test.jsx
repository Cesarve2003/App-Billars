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
    expect((await screen.findAllByText('Mensaje para los jugadores')).length).toBe(2);
    expect(screen.getByText('Contenido inapropiado')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fijar' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/chat/mensajes/${message.id}/fijar`),
      expect.objectContaining({ method: 'PATCH' })));
    expect(await screen.findByText('Mensaje fijado.')).toBeInTheDocument();
  });
});

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status,
    headers: new Headers({ 'content-type': 'application/json' }), json: async () => body };
}
