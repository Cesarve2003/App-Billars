import { useEffect, useState } from 'react';
import { ApiError, getPaymentReceipt, getStaffHistory } from '../api.js';
import { formatMoney } from '../payment.js';

const TYPES = [
  ['sesiones', 'Sesiones'], ['cobros', 'Cobros'], ['consumos', 'Consumos'],
  ['inventario', 'Inventario'], ['caja', 'Caja'], ['auditoria', 'Auditoría'],
];

const formatDate = (value) => value ? new Intl.DateTimeFormat('es-EC', {
  dateStyle: 'short', timeStyle: 'short',
}).format(new Date(value)) : '—';

const actionName = (value = '') => value.toLowerCase().replaceAll('_', ' ')
  .replace(/^./, (letter) => letter.toUpperCase());

export default function HistoryPage({ token, refreshKey = 0 }) {
  const [type, setType] = useState('sesiones');
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({ limite: 25, offset: 0, hay_mas: false });
  const [dates, setDates] = useState({ desde: '', hasta: '' });
  const [filters, setFilters] = useState({ desde: '', hasta: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function load() {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const response = await getStaffHistory(token, type, {
        ...filters, limite: pagination.limite, offset: pagination.offset,
      });
      setRecords(response.registros);
      setPagination(response.paginacion);
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError
        : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo consultar el historial.'));
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [token, type, filters, pagination.offset, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function selectType(nextType) {
    setType(nextType);
    setPagination((current) => ({ ...current, offset: 0, hay_mas: false }));
  }

  function applyFilters(event) {
    event.preventDefault();
    setPagination((current) => ({ ...current, offset: 0 }));
    setFilters(dates);
  }

  async function openReceipt(paymentId) {
    try {
      const blob = await getPaymentReceipt(token, paymentId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.target = '_blank'; link.rel = 'noopener'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError
        : new ApiError(0, 'COMPROBANTE_NO_DISPONIBLE', 'No se pudo abrir el comprobante.'));
    }
  }

  if (!token) return <div className="card empty-state"><h2>Historiales</h2><p>Ingrese un token de personal para consultar los registros.</p></div>;

  return (
    <div className="history-page">
      <nav className="history-tabs card" aria-label="Tipos de historial">
        {TYPES.map(([value, label]) => <button key={value} type="button"
          className={type === value ? 'active' : ''} onClick={() => selectType(value)}>{label}</button>)}
      </nav>

      <form className="card history-filters" onSubmit={applyFilters}>
        <label>Desde<input aria-label="Historial desde" type="date" value={dates.desde}
          onChange={(event) => setDates((current) => ({ ...current, desde: event.target.value }))} /></label>
        <label>Hasta<input aria-label="Historial hasta" type="date" value={dates.hasta}
          onChange={(event) => setDates((current) => ({ ...current, hasta: event.target.value }))} /></label>
        <button className="secondary-button">Aplicar fechas</button>
        <button className="compact-button" type="button" onClick={() => {
          setDates({ desde: '', hasta: '' }); setFilters({ desde: '', hasta: '' });
          setPagination((current) => ({ ...current, offset: 0 }));
        }}>Limpiar</button>
      </form>

      {error && <div className="alert alert-error page-alert" role="alert"><strong>Error al consultar</strong><span>{error.message}</span></div>}

      <section className="card history-card">
        <div className="section-heading"><div><span className="eyebrow">Registro operativo</span><h2>{TYPES.find(([value]) => value === type)?.[1]}</h2></div><span className="status">{records.length ? pagination.offset + 1 : 0}–{pagination.offset + records.length}</span></div>
        {loading ? <div className="empty-state">Consultando registros…</div>
          : records.length ? <HistoryTable type={type} records={records} onReceipt={openReceipt} />
            : <div className="empty-state">No existen registros para este período.</div>}
        <div className="history-pagination">
          <button className="compact-button" type="button" disabled={pagination.offset === 0 || loading}
            onClick={() => setPagination((current) => ({ ...current, offset: Math.max(0, current.offset - current.limite) }))}>Anterior</button>
          <span>Página {Math.floor(pagination.offset / pagination.limite) + 1}</span>
          <button className="compact-button" type="button" disabled={!pagination.hay_mas || loading}
            onClick={() => setPagination((current) => ({ ...current, offset: current.offset + current.limite }))}>Siguiente</button>
        </div>
      </section>
    </div>
  );
}

function HistoryTable({ type, records, onReceipt }) {
  const definitions = columns(type, onReceipt);
  return <div className="history-table-wrap"><table className="history-table"><thead><tr>
    {definitions.map((column) => <th key={column.label}>{column.label}</th>)}
  </tr></thead><tbody>{records.map((record) => <tr key={record.id}>
    {definitions.map((column) => <td key={column.label}>{column.render(record)}</td>)}
  </tr>)}</tbody></table></div>;
}

function columns(type, onReceipt) {
  if (type === 'sesiones') return [
    { label: 'Inicio', render: (row) => formatDate(row.hora_inicio) },
    { label: 'Mesa', render: (row) => `Mesa ${row.numero_mesa}` },
    { label: 'Estado', render: (row) => <span className="status">{row.estado}</span> },
    { label: 'Modalidad', render: (row) => row.modalidad },
    { label: 'Jugadores', render: (row) => row.jugadores_alias || 'Sin alias' },
    { label: 'Tiempo pagado', render: (row) => formatMoney(row.tiempo_pagado_centavos) },
    { label: 'Ajuste', render: (row) => row.tiempo_aplicado_centavos === null ? '—'
      : <span title={row.tiempo_ajuste_motivo}>{formatMoney(row.tiempo_calculado_ajuste_centavos)} → {formatMoney(row.tiempo_aplicado_centavos)}</span> },
    { label: 'Total pagado', render: (row) => formatMoney(row.total_pagado_centavos) },
  ];
  if (type === 'cobros') return [
    { label: 'Fecha', render: (row) => formatDate(row.validado_en) },
    { label: 'Mesa', render: (row) => `Mesa ${row.numero_mesa}` },
    { label: 'Monto', render: (row) => <strong>{formatMoney(row.monto_centavos)}</strong> },
    { label: 'N.º comprobante', render: (row) => row.numero_comprobante || 'Registro anterior' },
    { label: 'Detalle', render: (row) => `Tiempo ${formatMoney(row.tiempo_centavos)} · Productos ${formatMoney(row.productos_centavos)}` },
    { label: 'Responsable', render: (row) => row.cajero },
    { label: 'Jugador', render: (row) => row.jugador || 'Cuenta general' },
    { label: 'Comprobante', render: (row) => <button className="compact-button" type="button" onClick={() => onReceipt(row.id)}>Ver</button> },
  ];
  if (type === 'consumos') return [
    { label: 'Fecha', render: (row) => formatDate(row.creado_en) },
    { label: 'Mesa', render: (row) => `Mesa ${row.numero_mesa}` },
    { label: 'Producto', render: (row) => row.nombre_producto },
    { label: 'Cantidad', render: (row) => row.cantidad },
    { label: 'Total', render: (row) => formatMoney(row.cantidad * row.precio_unitario_centavos) },
    { label: 'Estado', render: (row) => row.anulado_en ? <span title={row.anulacion_motivo}>Corregido</span> : 'Registrado' },
    { label: 'Responsable', render: (row) => row.registrado_por },
  ];
  if (type === 'inventario') return [
    { label: 'Fecha', render: (row) => formatDate(row.creado_en) },
    { label: 'Producto', render: (row) => row.producto },
    { label: 'Movimiento', render: (row) => actionName(row.tipo) },
    { label: 'Cantidad', render: (row) => row.cantidad > 0 ? `+${row.cantidad}` : row.cantidad },
    { label: 'Existencia', render: (row) => `${row.saldo_anterior} → ${row.saldo_nuevo}` },
    { label: 'Costo total', render: (row) => formatMoney(row.costo_total_centavos) },
    { label: 'Detalle', render: (row) => row.observaciones },
    { label: 'Responsable', render: (row) => row.registrado_por },
  ];
  if (type === 'caja') return [
    { label: 'Apertura', render: (row) => formatDate(row.abierto_en) },
    { label: 'Responsable', render: (row) => row.responsable },
    { label: 'Estado', render: (row) => <span className="status">{row.estado}</span> },
    { label: 'Fondo', render: (row) => formatMoney(row.fondo_inicial_centavos) },
    { label: 'Movimientos', render: (row) => `${row.movimientos} · ${formatMoney(row.salidas_centavos)}` },
    { label: 'Esperado', render: (row) => row.efectivo_esperado_centavos === null ? '—' : formatMoney(row.efectivo_esperado_centavos) },
    { label: 'Contado', render: (row) => row.efectivo_contado_centavos === null ? '—' : formatMoney(row.efectivo_contado_centavos) },
    { label: 'Diferencia', render: (row) => row.diferencia_centavos === null ? '—' : formatMoney(row.diferencia_centavos) },
  ];
  return [
    { label: 'Fecha', render: (row) => formatDate(row.creado_en) },
    { label: 'Responsable', render: (row) => row.responsable },
    { label: 'Acción', render: (row) => actionName(row.accion) },
    { label: 'Entidad', render: (row) => row.entidad_id },
    { label: 'Datos', render: (row) => <details><summary>Ver detalle</summary><pre>{JSON.stringify(row.datos, null, 2)}</pre></details> },
  ];
}
