import { useEffect, useState } from 'react';
import {
  ApiError, createCatalogCategory, createCatalogProduct, createCatalogSupplier,
  getCatalogCategories, getCatalogProducts, getCatalogSuppliers, registerInventoryAdjustment,
  registerInventoryEntry,
  updateCatalogProduct,
} from '../api.js';
import { formatMoney } from '../payment.js';

function normalizeError(error) {
  return error instanceof ApiError ? error : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo conectar con el servidor.');
}

function moneyToCents(value) {
  return Math.round((Number.parseFloat(value) || 0) * 100);
}

export default function CatalogPage({ token }) {
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [categoryName, setCategoryName] = useState('');
  const [supplier, setSupplier] = useState({ nombre: '', contacto: '' });
  const [product, setProduct] = useState({ nombre: '', categoria_id: '', precio: '', costo: '', stock_minimo: '0' });
  const [entry, setEntry] = useState({ producto_id: '', proveedor_id: '', cantidad: '', costo: '', observaciones: '' });
  const [adjustment, setAdjustment] = useState({ producto_id: '', nuevo_stock: '', observaciones: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      if (!token) { setLoading(false); return; }
      setLoading(true);
      try {
        const [loadedCategories, loadedSuppliers, loadedProducts] = await Promise.all([
          getCatalogCategories(token), getCatalogSuppliers(token), getCatalogProducts(token),
        ]);
        if (!active) return;
        setCategories(loadedCategories);
        setSuppliers(loadedSuppliers);
        setProducts(loadedProducts);
      } catch (requestError) {
        if (active) setError(normalizeError(requestError));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [token]);

  async function perform(action, success) {
    setError(null);
    setMessage('');
    try {
      const result = await action();
      setMessage(success);
      return result;
    } catch (requestError) {
      setError(normalizeError(requestError));
      return null;
    }
  }

  async function addCategory(event) {
    event.preventDefault();
    const created = await perform(() => createCatalogCategory(token, { nombre: categoryName.trim() }), 'Categoría creada.');
    if (created) { setCategories((current) => [...current, { ...created, productos: 0 }]); setCategoryName(''); }
  }

  async function addSupplier(event) {
    event.preventDefault();
    const created = await perform(() => createCatalogSupplier(token, {
      nombre: supplier.nombre.trim(), contacto: supplier.contacto.trim() || null,
    }), 'Proveedor creado.');
    if (created) { setSuppliers((current) => [...current, created]); setSupplier({ nombre: '', contacto: '' }); }
  }

  async function addProduct(event) {
    event.preventDefault();
    const created = await perform(() => createCatalogProduct(token, {
      nombre: product.nombre.trim(), categoria_id: product.categoria_id || null,
      precio_centavos: moneyToCents(product.precio), costo_unitario_centavos: moneyToCents(product.costo),
      stock_minimo: Number.parseInt(product.stock_minimo, 10) || 0,
    }), 'Producto creado con stock inicial cero.');
    if (created) {
      const category = categories.find((item) => item.id === created.categoria_id);
      setProducts((current) => [...current, { ...created, categoria: category?.nombre ?? null, stock_bajo: true }]);
      setProduct({ nombre: '', categoria_id: '', precio: '', costo: '', stock_minimo: '0' });
    }
  }

  async function addEntry(event) {
    event.preventDefault();
    const result = await perform(() => registerInventoryEntry(token, entry.producto_id, {
      cantidad: Number.parseInt(entry.cantidad, 10), proveedor_id: entry.proveedor_id,
      costo_unitario_centavos: moneyToCents(entry.costo), observaciones: entry.observaciones.trim(),
    }), 'Entrada registrada en Kardex.');
    if (result) {
      setProducts((current) => current.map((item) => item.id === entry.producto_id
        ? { ...item, stock: result.stock_actual, stock_bajo: result.stock_actual <= item.stock_minimo } : item));
      setEntry({ producto_id: '', proveedor_id: '', cantidad: '', costo: '', observaciones: '' });
    }
  }

  async function saveProduct(productId, changes) {
    const updated = await perform(() => updateCatalogProduct(token, productId, changes), 'Producto actualizado.');
    if (updated) setProducts((current) => current.map((item) => item.id === productId ? { ...item, ...updated } : item));
  }

  async function addAdjustment(event) {
    event.preventDefault();
    const result = await perform(() => registerInventoryAdjustment(token, adjustment.producto_id, {
      nuevo_stock: Number.parseInt(adjustment.nuevo_stock, 10), observaciones: adjustment.observaciones.trim(),
    }), 'Ajuste físico registrado en Kardex.');
    if (result) {
      setProducts((current) => current.map((item) => item.id === adjustment.producto_id
        ? { ...item, stock: result.stock_actual, stock_bajo: result.stock_actual <= item.stock_minimo } : item));
      setAdjustment({ producto_id: '', nuevo_stock: '', observaciones: '' });
    }
  }

  if (!token) return <div className="card empty-state"><h2>Catálogo e inventario</h2><p>Ingrese el token de ADMIN para cargar datos reales.</p></div>;
  if (loading) return <div className="card empty-state" role="status">Cargando catálogo…</div>;

  return (
    <div className="catalog-page">
      {error && <div className="alert alert-error page-alert" role="alert"><strong>{error.status ? `Error ${error.status}` : 'Sin conexión'}</strong><span>{error.message}</span></div>}
      {message && <div className="alert alert-success page-alert" role="status">{message}</div>}
      <div className="catalog-top-grid">
        <form className="card configuration-card" onSubmit={addCategory}>
          <div className="section-heading"><div><span className="eyebrow">Organización</span><h2>Categorías</h2></div><span className="status">{categories.length}</span></div>
          <div className="inline-create"><input aria-label="Nombre de categoría" placeholder="Ej. Bebidas" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} required /><button className="secondary-button">Agregar</button></div>
          <div className="chip-list">{categories.map((item) => <span key={item.id}>{item.nombre} <small>{item.productos ?? 0}</small></span>)}</div>
        </form>
        <form className="card configuration-card" onSubmit={addSupplier}>
          <div className="section-heading"><div><span className="eyebrow">Compras</span><h2>Proveedores</h2></div><span className="status">{suppliers.length}</span></div>
          <div className="form-grid"><label>Nombre<input value={supplier.nombre} onChange={(event) => setSupplier((current) => ({ ...current, nombre: event.target.value }))} required /></label><label>Contacto<input value={supplier.contacto} onChange={(event) => setSupplier((current) => ({ ...current, contacto: event.target.value }))} /></label></div>
          <button className="secondary-button spaced-button">Agregar proveedor</button>
        </form>
      </div>

      <form className="card configuration-card" onSubmit={addProduct}>
        <div className="section-heading"><div><span className="eyebrow">Venta</span><h2>Nuevo producto</h2></div></div>
        <div className="product-form-grid">
          <label>Nombre<input value={product.nombre} onChange={(event) => setProduct((current) => ({ ...current, nombre: event.target.value }))} required /></label>
          <label>Categoría<select value={product.categoria_id} onChange={(event) => setProduct((current) => ({ ...current, categoria_id: event.target.value }))}><option value="">Sin categoría</option>{categories.filter((item) => item.activo).map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
          <label>Precio de venta<input type="number" min="0.01" step="0.01" value={product.precio} onChange={(event) => setProduct((current) => ({ ...current, precio: event.target.value }))} required /></label>
          <label>Costo referencia<input type="number" min="0" step="0.01" value={product.costo} onChange={(event) => setProduct((current) => ({ ...current, costo: event.target.value }))} required /></label>
          <label>Stock mínimo<input type="number" min="0" value={product.stock_minimo} onChange={(event) => setProduct((current) => ({ ...current, stock_minimo: event.target.value }))} required /></label>
          <button className="primary-button">Crear producto</button>
        </div>
      </form>

      <section className="card configuration-card">
        <div className="section-heading"><div><span className="eyebrow">Existencias</span><h2>Productos</h2></div><span className="status">{products.length}</span></div>
        <div className="product-list">
          {products.map((item) => <ProductRow key={item.id} product={item} onSave={saveProduct} />)}
          {!products.length && <p className="muted">Todavía no hay productos.</p>}
        </div>
      </section>

      <form className="card configuration-card" onSubmit={addEntry}>
        <div className="section-heading"><div><span className="eyebrow">Kardex</span><h2>Registrar entrada</h2></div></div>
        <div className="product-form-grid entry-grid">
          <label>Producto<select aria-label="Producto de entrada" value={entry.producto_id} onChange={(event) => setEntry((current) => ({ ...current, producto_id: event.target.value }))} required><option value="">Seleccione</option>{products.filter((item) => item.activo).map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
          <label>Proveedor<select aria-label="Proveedor de entrada" value={entry.proveedor_id} onChange={(event) => setEntry((current) => ({ ...current, proveedor_id: event.target.value }))} required><option value="">Seleccione</option>{suppliers.filter((item) => item.activo).map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
          <label>Cantidad<input type="number" min="1" value={entry.cantidad} onChange={(event) => setEntry((current) => ({ ...current, cantidad: event.target.value }))} required /></label>
          <label>Costo unitario<input type="number" min="0" step="0.01" value={entry.costo} onChange={(event) => setEntry((current) => ({ ...current, costo: event.target.value }))} required /></label>
          <label className="wide">Observaciones obligatorias<textarea value={entry.observaciones} onChange={(event) => setEntry((current) => ({ ...current, observaciones: event.target.value }))} required /></label>
          <button className="primary-button">Registrar entrada</button>
        </div>
      </form>

      <form className="card configuration-card" onSubmit={addAdjustment}>
        <div className="section-heading"><div><span className="eyebrow">Conteo físico</span><h2>Ajustar existencia</h2></div></div>
        <div className="product-form-grid adjustment-grid">
          <label>Producto<select aria-label="Producto de ajuste" value={adjustment.producto_id} onChange={(event) => setAdjustment((current) => ({ ...current, producto_id: event.target.value }))} required><option value="">Seleccione</option>{products.map((item) => <option key={item.id} value={item.id}>{item.nombre} · actual {item.stock}</option>)}</select></label>
          <label>Nuevo stock contado<input aria-label="Nuevo stock contado" type="number" min="0" value={adjustment.nuevo_stock} onChange={(event) => setAdjustment((current) => ({ ...current, nuevo_stock: event.target.value }))} required /></label>
          <label className="wide">Motivo obligatorio<textarea aria-label="Motivo del ajuste" value={adjustment.observaciones} onChange={(event) => setAdjustment((current) => ({ ...current, observaciones: event.target.value }))} required /></label>
          <button className="primary-button">Registrar ajuste</button>
        </div>
      </form>
    </div>
  );
}

function ProductRow({ product, onSave }) {
  const [form, setForm] = useState({
    precio: (product.precio_centavos / 100).toFixed(2),
    costo: (product.costo_unitario_centavos / 100).toFixed(2), stock_minimo: String(product.stock_minimo),
  });
  return (
    <article className="product-row">
      <div className="product-identity"><strong>{product.nombre}</strong><small>{product.categoria || 'Sin categoría'}</small></div>
      <div className={product.stock_bajo ? 'stock-low' : 'stock-ok'}><strong>{product.stock}</strong><small>Stock / mín. {product.stock_minimo}</small></div>
      <label>Precio<input aria-label={`Precio de ${product.nombre}`} type="number" min="0.01" step="0.01" value={form.precio} onChange={(event) => setForm((current) => ({ ...current, precio: event.target.value }))} /></label>
      <label>Costo<input aria-label={`Costo de ${product.nombre}`} type="number" min="0" step="0.01" value={form.costo} onChange={(event) => setForm((current) => ({ ...current, costo: event.target.value }))} /></label>
      <label>Mínimo<input aria-label={`Stock mínimo de ${product.nombre}`} type="number" min="0" value={form.stock_minimo} onChange={(event) => setForm((current) => ({ ...current, stock_minimo: event.target.value }))} /></label>
      <button className="compact-button" type="button" onClick={() => onSave(product.id, {
        precio_centavos: moneyToCents(form.precio), costo_unitario_centavos: moneyToCents(form.costo),
        stock_minimo: Number.parseInt(form.stock_minimo, 10) || 0,
      })}>Guardar</button>
      <button className="compact-button" type="button" onClick={() => onSave(product.id, { activo: !product.activo })}>{product.activo ? 'Desactivar' : 'Activar'}</button>
      <span className="row-total">Venta: {formatMoney(product.precio_centavos)}</span>
    </article>
  );
}
