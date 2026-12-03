import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FeedPage from '../components/FeedPage.jsx';

const publication = {
  id: '11111111-1111-4111-8111-111111111111', tipo: 'TORNEO', titulo: 'Torneo relámpago',
  contenido: 'Sábado a las 19:00', imagen_url: null, estado: 'PUBLICADA', vigente: true,
  vigente_desde: '2026-11-26T00:00:00.000Z', vigente_hasta: '2030-01-01T00:00:00.000Z',
  autor: 'Cajero', actualizado_por: 'Cajero', version: 1, motivo_retiro: null,
  total_preinscritos: 2, usuario_preinscrito: false, preinscripciones: [
    { nombre: 'Ana Jugadora', foto_url: 'https://example.com/ana.png', preinscrito_en: '2026-11-27T10:00:00.000Z' },
    { nombre: 'Luis Competidor', foto_url: null, preinscrito_en: '2026-11-27T11:00:00.000Z' },
  ],
};

describe('FeedPage', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('permite al cajero publicar un torneo con imagen y vigencia', async () => {
    const user = userEvent.setup();
    let saved = false;
    const fetchMock = vi.fn(async (_url, options = {}) => {
      if (options.method === 'POST') {
        saved = true;
        const input = JSON.parse(options.body.get('publicacion'));
        expect(input.tipo).toBe('TORNEO');
        expect(input.titulo).toBe('Torneo relámpago');
        expect(options.body.get('imagen')).toBeInstanceOf(File);
        return jsonResponse({ publicacion: publication }, 201);
      }
      return jsonResponse({ publicaciones: saved ? [publication] : [], paginacion: { hay_mas: false } });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<FeedPage token="jwt" role="CAJERO" />);
    await screen.findByText('No existen publicaciones.');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'TORNEO');
    await user.type(screen.getByLabelText('Título'), 'Torneo relámpago');
    await user.type(screen.getByLabelText('Contenido'), 'Sábado a las 19:00');
    await user.upload(screen.getByLabelText('Imagen de la publicación'),
      new File(['img'], 'torneo.png', { type: 'image/png' }));
    expect(screen.getByAltText('Vista previa de la publicación')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publicar en el feed' }));
    expect(await screen.findByRole('heading', { name: 'Torneo relámpago' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Preinscritos' })).toBeInTheDocument();
    expect(screen.getByText('Ana Jugadora')).toBeInTheDocument();
    expect(screen.getByText('Luis Competidor')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retirar' })).not.toBeInTheDocument();
  });

  it('permite al ADMIN retirar con motivo y conserva el registro', async () => {
    const user = userEvent.setup();
    let current = publication;
    const fetchMock = vi.fn(async (_url, options = {}) => {
      if (options.method === 'POST') {
        current = { ...publication, estado: 'RETIRADA', vigente: false, version: 2,
          motivo_retiro: 'Torneo cancelado' };
        return jsonResponse({ publicacion: current });
      }
      return jsonResponse({ publicaciones: [current], paginacion: { hay_mas: false } });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<FeedPage token="jwt" role="ADMIN" />);
    await screen.findByRole('heading', { name: 'Torneo relámpago' });
    await user.click(screen.getByRole('button', { name: 'Retirar' }));
    await user.type(screen.getByLabelText('Motivo obligatorio'), 'Torneo cancelado');
    await user.click(screen.getByRole('button', { name: 'Confirmar retiro' }));
    await waitFor(() => expect(screen.getByText(/Retirada: Torneo cancelado/)).toBeInTheDocument());
  });
});

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status,
    headers: new Headers({ 'content-type': 'application/json' }), json: async () => body };
}
