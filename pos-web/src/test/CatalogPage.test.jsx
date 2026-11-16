import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CatalogPage from '../components/CatalogPage.jsx';

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
  };
}

describe('CatalogPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('carga catálogo y registra una entrada con proveedor y observación', async () => {
    const category = { id: 'cat-1', nombre: 'Bebidas', activo: true, productos: 1 };
    const supplier = { id: 'sup-1', nombre: 'Distribuidora', activo: true };
    const product = {
      id: 'prod-1', nombre: 'Agua', categoria_id: category.id, categoria: category.nombre,
      precio_centavos: 150, costo_unitario_centavos: 80, stock: 2, stock_minimo: 3,
      stock_bajo: true, activo: true,
    };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (url.endsWith('/catalogo/categorias')) return response({ categorias: [category] });
      if (url.endsWith('/catalogo/proveedores')) return response({ proveedores: [supplier] });
      if (url.endsWith('/catalogo/productos')) return response({ productos: [product] });
      if (url.endsWith('/inventario/productos/prod-1/entradas') && options.method === 'POST') {
        return response({ movimiento_id: 'mov-1', stock_anterior: 2, stock_actual: 7 }, 201);
      }
      throw new Error(`URL inesperada: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<CatalogPage token="jwt-admin" />);

    const water = await screen.findByText('Agua', { selector: 'strong' });
    const productArticle = water.closest('article');
    expect(within(productArticle).getByText('2')).toBeInTheDocument();
    expect(within(productArticle).queryByLabelText('Costo de Agua')).not.toBeInTheDocument();
    expect(screen.queryByText('Costo referencia')).not.toBeInTheDocument();
    const entryForm = screen.getByRole('heading', { name: 'Registrar entrada' }).closest('form');
    await user.selectOptions(within(entryForm).getByLabelText('Producto de entrada'), product.id);
    await user.selectOptions(within(entryForm).getByLabelText('Proveedor de entrada'), supplier.id);
    await user.type(within(entryForm).getByLabelText('Cantidad'), '5');
    await user.type(within(entryForm).getByLabelText('Costo unitario'), '0.75');
    await user.type(within(entryForm).getByLabelText('Observaciones obligatorias'), 'Reposición semanal');
    await user.click(within(entryForm).getByRole('button', { name: 'Registrar entrada' }));

    expect(await within(productArticle).findByText('7')).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url]) => url.endsWith('/inventario/productos/prod-1/entradas'));
    expect(JSON.parse(post[1].body)).toMatchObject({
      cantidad: 5, proveedor_id: supplier.id, costo_unitario_centavos: 75,
      observaciones: 'Reposición semanal',
    });
  });
});
