import { useEffect, useState } from 'react';
import {
  ApiError, createConfiguredTable, getConfiguredTables, getEstablishmentConfiguration,
  updateConfiguredTable, updateEstablishmentConfiguration,
} from '../api.js';
import { formatMoney } from '../payment.js';

const emptyForm = {
  nombre: '', direccion: '', telefono: '', correo: '', moneda: 'USD',
  zona_horaria: 'America/Guayaquil', tarifa: '0.00', abierto: false,
};

function normalizeError(error) {
  return error instanceof ApiError ? error : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo conectar con el servidor.');
}

export default function ConfigurationPage({ token }) {
  const [form, setForm] = useState(emptyForm);
  const [tables, setTables] = useState([]);
  const [newTable, setNewTable] = useState({ numero: '', nombre: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const [establishment, configuredTables] = await Promise.all([
          getEstablishmentConfiguration(token), getConfiguredTables(token),
        ]);
        if (!active) return;
        setForm({
          nombre: establishment.nombre ?? '', direccion: establishment.direccion ?? '',
          telefono: establishment.telefono ?? '', correo: establishment.correo ?? '',
          moneda: establishment.moneda ?? 'USD', zona_horaria: establishment.zona_horaria ?? 'America/Guayaquil',
          tarifa: ((establishment.tarifa_hora_centavos ?? 0) / 100).toFixed(2),
          abierto: Boolean(establishment.abierto),
        });
        setTables(configuredTables);
      } catch (requestError) {
        if (active) setError(normalizeError(requestError));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [token]);

  function field(name, value) {
    setMessage('');
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function saveEstablishment(event) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setMessage('');
    try {
      const saved = await updateEstablishmentConfiguration(token, {
        nombre: form.nombre.trim(), direccion: form.direccion.trim() || null,
        telefono: form.telefono.trim() || null, correo: form.correo.trim() || null,
        moneda: form.moneda.trim().toUpperCase(), zona_horaria: form.zona_horaria.trim(),
        tarifa_hora_centavos: Math.round(Number.parseFloat(form.tarifa) * 100), abierto: form.abierto,
      });
      field('tarifa', (saved.tarifa_hora_centavos / 100).toFixed(2));
      setMessage('Configuración guardada y auditada.');
    } catch (requestError) {
      setError(normalizeError(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function addTable(event) {
    event.preventDefault();
    setError(null);
    try {
      const created = await createConfiguredTable(token, {
        numero: Number.parseInt(newTable.numero, 10), nombre: newTable.nombre.trim() || null,
      });
      setTables((current) => [...current, created].sort((a, b) => a.numero - b.numero));
      setNewTable({ numero: '', nombre: '' });
      setMessage('Mesa agregada correctamente.');
    } catch (requestError) {
      setError(normalizeError(requestError));
    }
  }

  async function changeTable(table, changes) {
    setError(null);
    try {
      const updated = await updateConfiguredTable(token, table.id, changes);
      setTables((current) => current.map((item) => item.id === updated.id ? updated : item));
      setMessage(`Mesa ${updated.numero} actualizada.`);
    } catch (requestError) {
      setError(normalizeError(requestError));
    }
  }

  if (!token) return <div className="card empty-state"><h2>Configuración administrativa</h2><p>Ingrese el token de ADMIN para cargar datos reales.</p></div>;
  if (loading) return <div className="card empty-state" role="status">Cargando configuración…</div>;

  return (
    <div className="configuration-grid">
      <form className="card configuration-card" onSubmit={saveEstablishment}>
        <div className="section-heading"><div><span className="eyebrow">Administración</span><h2>Datos del establecimiento</h2></div></div>
        {error && <div className="alert alert-error" role="alert"><strong>{error.status ? `Error ${error.status}` : 'Sin conexión'}</strong><span>{error.message}</span></div>}
        {message && <div className="alert alert-success" role="status">{message}</div>}
        <div className="form-grid">
          <label>Nombre<input value={form.nombre} onChange={(event) => field('nombre', event.target.value)} required /></label>
          <label>Tarifa por hora<input type="number" min="0.01" step="0.01" value={form.tarifa} onChange={(event) => field('tarifa', event.target.value)} required /></label>
          <label>Moneda<input maxLength="3" value={form.moneda} onChange={(event) => field('moneda', event.target.value)} required /></label>
          <label>Zona horaria<input value={form.zona_horaria} onChange={(event) => field('zona_horaria', event.target.value)} required /></label>
          <label className="wide">Dirección<input value={form.direccion} onChange={(event) => field('direccion', event.target.value)} /></label>
          <label>Teléfono<input value={form.telefono} onChange={(event) => field('telefono', event.target.value)} /></label>
          <label>Correo<input type="email" value={form.correo} onChange={(event) => field('correo', event.target.value)} /></label>
        </div>
        <label className="open-toggle"><input type="checkbox" checked={form.abierto} onChange={(event) => field('abierto', event.target.checked)} /><span>Local abierto para clientes</span></label>
        <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar configuración'}</button>
      </form>

      <section className="card configuration-card" aria-labelledby="tables-title">
        <div className="section-heading"><div><span className="eyebrow">Operación</span><h2 id="tables-title">Mesas configuradas</h2></div><span className="status">{tables.length}</span></div>
        <form className="new-table-form" onSubmit={addTable}>
          <label>Número<input aria-label="Número de nueva mesa" type="number" min="1" max="9999" value={newTable.numero} onChange={(event) => setNewTable((current) => ({ ...current, numero: event.target.value }))} required /></label>
          <label>Nombre opcional<input aria-label="Nombre de nueva mesa" value={newTable.nombre} onChange={(event) => setNewTable((current) => ({ ...current, nombre: event.target.value }))} /></label>
          <button className="secondary-button" type="submit">Agregar mesa</button>
        </form>
        <div className="table-list">
          {tables.map((table) => (
            <article className="table-row" key={table.id}>
              <div><strong>{table.nombre || `Mesa ${table.numero}`}</strong><small>N.º {table.numero} · {table.estado}</small></div>
              <span className={`status ${table.estado === 'OCUPADA' ? 'status-live' : ''}`}>{table.activo ? 'ACTIVA' : 'INACTIVA'}</span>
              <button type="button" className="compact-button" disabled={table.estado === 'OCUPADA'} onClick={() => changeTable(table, { estado: table.estado === 'MANTENIMIENTO' ? 'DISPONIBLE' : 'MANTENIMIENTO' })}>
                {table.estado === 'MANTENIMIENTO' ? 'Habilitar' : 'Mantenimiento'}
              </button>
              <button type="button" className="compact-button" disabled={table.estado === 'OCUPADA'} onClick={() => changeTable(table, { activo: !table.activo })}>{table.activo ? 'Desactivar' : 'Activar'}</button>
            </article>
          ))}
          {!tables.length && <p className="muted">Todavía no hay mesas configuradas.</p>}
        </div>
        <p className="snapshot-note">Tarifa vigente: {formatMoney(Math.round(Number.parseFloat(form.tarifa || 0) * 100))} por hora. Las sesiones abiertas conservan su tarifa original.</p>
      </section>
    </div>
  );
}
