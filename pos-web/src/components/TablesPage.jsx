import { useEffect, useState } from 'react';
import {
  addTablePlayer, ApiError, cancelSessionConsumption, cancelTableSession, changeTableSessionModality, extendTableSession,
  getCatalogProducts, getOperationalTables, getRegisteredClients, openTableSession, pauseTableSession, removeTablePlayer,
  registerSessionConsumption, resumeTableSession, stopTableSession,
} from '../api.js';
import { formatDuration, formatMoney } from '../payment.js';
import NumericInput from './NumericInput.jsx';

function normalizeError(error) {
  return error instanceof ApiError ? error : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo conectar con el servidor.');
}

export default function TablesPage({ token, onCharge = () => {}, refreshKey = 0 }) {
  const [tables, setTables] = useState([]);
  const [opening, setOpening] = useState(null);
  const [openForm, setOpenForm] = useState({ modalidad: 'LIBRE', minutos: '60', jugadores: '', clienteId: '' });
  const [pendingAction, setPendingAction] = useState(null);
  const [actionForm, setActionForm] = useState({ motivo: '', minutos: '15' });
  const [newPlayer, setNewPlayer] = useState('');
  const [registeredClients, setRegisteredClients] = useState([]);
  const [clientQuery, setClientQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [playerTableId, setPlayerTableId] = useState('');
  const [orderingTableId, setOrderingTableId] = useState('');
  const [products, setProducts] = useState([]);
  const [order, setOrder] = useState({ producto_id: '', cantidad: '1' });
  const [cancelingConsumption, setCancelingConsumption] = useState(null);
  const [cancelConsumptionReason, setCancelConsumptionReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  const [clockNow, setClockNow] = useState(() => Date.now());

  async function load() {
    if (!token) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const [loaded, clients] = await Promise.all([
        getOperationalTables(token), getRegisteredClients(token),
      ]);
      setTables(loaded);
      setRegisteredClients(clients);
      setPlayerTableId((current) => current || loaded.find((table) => table.sesion)?.id || '');
    }
    catch (requestError) { setError(normalizeError(requestError)); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [token, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  async function perform(action, success) {
    setError(null); setMessage('');
    try { const result = await action(); setMessage(success); return result; }
    catch (requestError) { setError(normalizeError(requestError)); return null; }
  }

  function replaceSession(session) {
    setTables((current) => current.map((table) => table.id === session.mesa_id
      ? { ...table, estado: session.estado_mesa, sesion: session.estado_sesion === 'CANCELADA' ? null : session } : table));
  }

  async function submitOpening(event) {
    event.preventDefault();
    const aliases = openForm.jugadores.split(',').map((alias) => alias.trim()).filter(Boolean);
    if (aliases.some((alias) => alias.length > 60)) {
      setError(new ApiError(400, 'ALIAS_INVALIDO', 'Cada alias admite hasta 60 caracteres.'));
      return;
    }
    const registeredClient = registeredClients.find((client) => client.id === openForm.clienteId);
    const players = [
      ...(registeredClient ? [{ usuario_id: registeredClient.id, alias: registeredClient.nombre }] : []),
      ...aliases.map((alias) => ({ alias })),
    ];
    if (!players.length || players.length > 4) {
      setError(new ApiError(400, 'CANTIDAD_JUGADORES_INVALIDA', 'Seleccione entre uno y cuatro jugadores.'));
      return;
    }
    const session = await perform(() => openTableSession(token, opening.id, {
      modalidad: openForm.modalidad,
      duracion_programada_segundos: openForm.modalidad === 'PROGRAMADA'
        ? Number.parseInt(openForm.minutos, 10) * 60 : null,
      jugadores: players,
    }), `Mesa ${opening.numero} iniciada.`);
    if (session) {
      replaceSession(session); setOpening(null);
      setPlayerTableId(session.mesa_id);
      if (registeredClient) markClientOccupied(registeredClient.id, opening.numero, session.sesion_id);
      setOpenForm({ modalidad: 'LIBRE', minutos: '60', jugadores: '', clienteId: '' });
    }
  }

  async function action(table, type, input = {}) {
    const sessionId = table.sesion.sesion_id;
    let updated;
    if (type === 'pause') updated = await perform(() => pauseTableSession(token, sessionId, input.motivo), 'Sesión pausada sin facturación.');
    if (type === 'resume') updated = await perform(() => resumeTableSession(token, sessionId), 'Sesión reanudada.');
    if (type === 'extend') updated = await perform(() => extendTableSession(token, sessionId, {
      segundos: Number.parseInt(input.minutos, 10) * 60, motivo: input.motivo,
    }), 'Tiempo programado extendido.');
    if (type === 'mode') {
      const target = table.sesion.modalidad === 'LIBRE' ? 'PROGRAMADA' : 'LIBRE';
      updated = await perform(() => changeTableSessionModality(token, sessionId, {
        modalidad: target,
        duracion_programada_segundos: target === 'PROGRAMADA'
          ? Number.parseInt(input.minutos, 10) * 60 : null,
        motivo: input.motivo,
      }), `Modalidad cambiada a ${target === 'LIBRE' ? 'tiempo libre' : 'tiempo programado'}.`);
    }
    if (type === 'stop') updated = await perform(() => stopTableSession(token, sessionId), 'Tiempo detenido; cuenta pendiente de cobro.');
    if (type === 'cancel') updated = await perform(() => cancelTableSession(token, sessionId, input.motivo), 'Apertura cancelada y mesa liberada.');
    if (updated) {
      replaceSession(updated);
      setPendingAction(null);
      setActionForm({ motivo: '', minutos: '15' });
    }
    return updated;
  }

  function requestAction(table, type) {
    if (['resume', 'stop'].includes(type)) { action(table, type); return; }
    setPendingAction({ tableId: table.id, type });
    setActionForm({ motivo: '', minutos: type === 'mode' && table.sesion.modalidad === 'LIBRE' ? '60' : '15' });
  }

  async function submitAction(event) {
    event.preventDefault();
    const table = tables.find((item) => item.id === pendingAction?.tableId);
    if (table) await action(table, pendingAction.type, actionForm);
  }

  async function chargeTable(table) {
    if (table.sesion.estado_sesion === 'POR_COBRAR') {
      onCharge(table.sesion.sesion_id);
      return;
    }
    const stopped = await action(table, 'stop');
    if (stopped) onCharge(stopped.sesion_id);
  }

  function markClientOccupied(userId, tableNumber, sessionId) {
    setRegisteredClients((current) => current.map((client) => client.id === userId
      ? { ...client, disponible: false, numero_mesa: tableNumber, sesion_id: sessionId } : client));
  }

  async function addOccasionalPlayer(table) {
    const updated = await perform(() => addTablePlayer(token, table.sesion.sesion_id, { alias: newPlayer.trim() }), 'Jugador agregado.');
    if (updated) { replaceSession(updated); setNewPlayer(''); }
  }

  async function addRegisteredPlayer(table) {
    const client = registeredClients.find((item) => item.id === selectedClientId);
    if (!client) return;
    const updated = await perform(() => addTablePlayer(token, table.sesion.sesion_id, {
      usuario_id: client.id, alias: client.nombre,
    }), `${client.nombre} fue vinculado con la mesa.`);
    if (updated) {
      replaceSession(updated);
      markClientOccupied(client.id, table.numero, table.sesion.sesion_id);
      setSelectedClientId('');
    }
  }

  async function removePlayer(table, playerId) {
    const updated = await perform(() => removeTablePlayer(token, table.sesion.sesion_id, playerId), 'Jugador retirado.');
    if (updated) replaceSession(updated);
  }

  async function startOrder(table) {
    setOrderingTableId(table.id);
    setError(null); setMessage('');
    if (products.length) return;
    try {
      const loaded = await getCatalogProducts(token);
      setProducts(loaded);
      setOrder((current) => ({ ...current,
        producto_id: current.producto_id || loaded.find((product) => product.activo && product.stock > 0)?.id || '',
      }));
    } catch (requestError) { setError(normalizeError(requestError)); }
  }

  async function submitOrder(event) {
    event.preventDefault();
    const table = tables.find((item) => item.id === orderingTableId);
    if (!table?.sesion) return;
    const result = await perform(() => registerSessionConsumption(token, table.sesion.sesion_id, {
      producto_id: order.producto_id, cantidad: Number.parseInt(order.cantidad, 10),
    }), 'Bebida agregada a la cuenta y descontada del inventario.');
    if (!result) return;
    replaceSession({ ...result.cuenta, jugadores: table.sesion.jugadores });
    setProducts((current) => current.map((product) => product.id === order.producto_id
      ? { ...product, stock: result.stock_actual } : product));
    setOrder((current) => ({ ...current, cantidad: '1' }));
    setOrderingTableId('');
  }

  async function submitConsumptionCancellation(event) {
    event.preventDefault();
    const table = tables.find((item) => item.id === cancelingConsumption?.tableId);
    if (!table?.sesion) return;
    const result = await perform(() => cancelSessionConsumption(
      token, table.sesion.sesion_id, cancelingConsumption.item.id, { motivo: cancelConsumptionReason },
    ), 'Consumo anulado y stock repuesto.');
    if (!result) return;
    replaceSession({ ...result.cuenta, jugadores: table.sesion.jugadores });
    if (result.stock_actual !== null) {
      setProducts((current) => current.map((product) => product.id === result.producto_id
        ? { ...product, stock: result.stock_actual } : product));
    }
    setCancelingConsumption(null);
    setCancelConsumptionReason('');
  }

  if (!token) return <div className="card empty-state"><h2>Control de mesas</h2><p>Ingrese un token de personal para cargar la operación real.</p></div>;

  const operableTables = tables.filter((table) => table.sesion && table.sesion.estado_sesion !== 'POR_COBRAR');
  const playerTables = operableTables.filter((table) =>
    table.sesion.jugadores.filter((player) => !player.salida_en).length < 4);
  const selectedPlayerTableId = playerTables.some((table) => table.id === playerTableId)
    ? playerTableId : playerTables[0]?.id ?? '';
  const availableClients = registeredClients.filter((client) => client.disponible);
  const normalizedClientQuery = clientQuery.trim().toLocaleLowerCase('es');
  const visibleClients = availableClients.filter((client) => !normalizedClientQuery
    || client.nombre.toLocaleLowerCase('es').includes(normalizedClientQuery)
    || client.correo.toLocaleLowerCase('es').includes(normalizedClientQuery));

  return (
    <div className="tables-page">
      <div className="tables-toolbar">
        <div><strong>{tables.length} mesas activas</strong><small>Estado informado por el servidor local</small></div>
        <button className="secondary-button" type="button" onClick={load} disabled={loading}>{loading ? 'Actualizando…' : 'Actualizar'}</button>
      </div>
      {error && <div className="alert alert-error page-alert" role="alert"><strong>{error.status ? `Error ${error.status}` : 'Sin conexión'}</strong><span>{error.message}</span></div>}
      {message && <div className="alert alert-success page-alert" role="status">{message}</div>}
      <div className="tables-board">
        {tables.map((table) => <TableCard key={table.id} table={table} onOpen={() => setOpening(table)}
          now={clockNow} onCharge={() => chargeTable(table)}
          onOrder={() => startOrder(table)}
          onCancelConsumption={(item) => setCancelingConsumption({ tableId: table.id, item })}
          onAction={(type) => requestAction(table, type)} onRemovePlayer={(id) => removePlayer(table, id)} />)}
        {!tables.length && !loading && <div className="card empty-state">Cree y active mesas desde Configuración.</div>}
      </div>

      {opening && (
        <form className="card operation-panel" onSubmit={submitOpening}>
          <div className="section-heading"><div><span className="eyebrow">Nueva sesión</span><h2>Abrir mesa {opening.numero}</h2></div><button className="compact-button" type="button" onClick={() => setOpening(null)}>Cerrar</button></div>
          <div className="form-grid">
            <label>Modalidad<select value={openForm.modalidad} onChange={(event) => setOpenForm((current) => ({ ...current, modalidad: event.target.value }))}><option value="LIBRE">Tiempo libre</option><option value="PROGRAMADA">Tiempo programado</option></select></label>
            {openForm.modalidad === 'PROGRAMADA' && <label>Duración en minutos<NumericInput min="1" max="1440" value={openForm.minutos} onChange={(event) => setOpenForm((current) => ({ ...current, minutos: event.target.value }))} required /></label>}
            <label>Cliente con aplicación<select aria-label="Cliente registrado para abrir mesa" value={openForm.clienteId} onChange={(event) => setOpenForm((current) => ({ ...current, clienteId: event.target.value }))}><option value="">Ninguno</option>{availableClients.map((client) => <option key={client.id} value={client.id}>{client.nombre} · {client.correo}</option>)}</select></label>
            <label className="wide">Otros jugadores ocasionales (separados por coma)<input maxLength={246} value={openForm.jugadores} onChange={(event) => setOpenForm((current) => ({ ...current, jugadores: event.target.value }))} placeholder="Ana, Luis" /></label>
          </div>
          <button className="primary-button" disabled={!openForm.clienteId && !openForm.jugadores.trim()}>Iniciar sesión</button>
        </form>
      )}

      {orderingTableId && (() => {
        const table = tables.find((item) => item.id === orderingTableId);
        const availableProducts = products.filter((product) => product.activo && product.stock > 0);
        const selectedProduct = products.find((product) => product.id === order.producto_id);
        return (
          <form className="card operation-panel order-panel" onSubmit={submitOrder}>
            <div className="section-heading"><div><span className="eyebrow">Comanda</span><h2>Agregar bebida a Mesa {table?.numero}</h2></div><button className="compact-button" type="button" onClick={() => setOrderingTableId('')}>Cerrar</button></div>
            {availableProducts.length ? <div className="form-grid">
              <label>Producto<select aria-label="Producto para la mesa" value={order.producto_id} onChange={(event) => setOrder((current) => ({ ...current, producto_id: event.target.value }))} required><option value="">Seleccione</option>{availableProducts.map((product) => <option key={product.id} value={product.id}>{product.nombre} · {formatMoney(product.precio_centavos)} · stock {product.stock}</option>)}</select></label>
              <label>Cantidad<NumericInput aria-label="Cantidad para la mesa" min="1" max={Math.min(selectedProduct?.stock ?? 1, 1000)} value={order.cantidad} onChange={(event) => setOrder((current) => ({ ...current, cantidad: event.target.value }))} required /></label>
              <button className="primary-button" disabled={!order.producto_id}>Agregar a la cuenta</button>
            </div> : <p className="muted">No hay productos activos con stock. Registre una entrada desde Catálogo.</p>}
          </form>
        );
      })()}

      {cancelingConsumption && (() => {
        const table = tables.find((item) => item.id === cancelingConsumption.tableId);
        return (
          <form className="card operation-panel cancellation-panel" onSubmit={submitConsumptionCancellation}>
            <div className="section-heading"><div><span className="eyebrow">Corrección auditada</span><h2>Retirar {cancelingConsumption.item.nombre} de Mesa {table?.numero}</h2></div><button className="compact-button" type="button" onClick={() => setCancelingConsumption(null)}>Cerrar</button></div>
            <p className="operation-help">El consumo desaparecerá de la cuenta y su cantidad regresará automáticamente al inventario. La corrección conservará su historial y motivo.</p>
            <div className="form-grid">
              <label className="wide">Motivo obligatorio<textarea aria-label="Motivo de anulación del consumo" minLength="3" maxLength="500" value={cancelConsumptionReason} onChange={(event) => setCancelConsumptionReason(event.target.value)} required /></label>
            </div>
            <button className="danger-button" type="submit">Anular consumo</button>
          </form>
        );
      })()}

      {pendingAction && (() => {
        const table = tables.find((item) => item.id === pendingAction.tableId);
        const needsMinutes = pendingAction.type === 'extend'
          || (pendingAction.type === 'mode' && table?.sesion.modalidad === 'LIBRE');
        const titles = {
          pause: 'Pausar sesión', extend: 'Extender tiempo programado', mode: 'Cambiar modalidad',
          cancel: 'Cancelar apertura',
        };
        return (
          <form className="card operation-panel action-dialog" onSubmit={submitAction}>
            <div className="section-heading"><div><span className="eyebrow">Acción de Mesa {table?.numero}</span><h2>{titles[pendingAction.type]}</h2></div><button className="compact-button" type="button" onClick={() => setPendingAction(null)}>Cerrar</button></div>
            <div className="form-grid">
              {needsMinutes && <label>{pendingAction.type === 'extend' ? 'Minutos para extender' : 'Duración programada en minutos'}<NumericInput aria-label="Minutos de la acción" min="1" max="1440" value={actionForm.minutos} onChange={(event) => setActionForm((current) => ({ ...current, minutos: event.target.value }))} required /></label>}
              <label className="wide">Motivo obligatorio<textarea aria-label="Motivo de la acción" minLength="3" maxLength="500" value={actionForm.motivo} onChange={(event) => setActionForm((current) => ({ ...current, motivo: event.target.value }))} required /></label>
            </div>
            <button className={pendingAction.type === 'cancel' ? 'danger-button' : 'primary-button'} type="submit">Confirmar acción</button>
          </form>
        );
      })()}

      {playerTables.length > 0 && (
        <section className="card operation-panel compact-operations">
          <div className="section-heading"><div><span className="eyebrow">Jugadores</span><h2>Agregar jugador a una mesa</h2></div></div>
          <div className="form-grid">
            <label>Mesa<select value={selectedPlayerTableId} onChange={(event) => setPlayerTableId(event.target.value)}>{playerTables.map((table) => <option key={table.id} value={table.id}>Mesa {table.numero}</option>)}</select></label>
            <label>Buscar cliente con aplicación<input type="search" maxLength={120} value={clientQuery} onChange={(event) => setClientQuery(event.target.value)} placeholder="Nombre o correo" /></label>
            <label>Cliente registrado<select aria-label="Cliente registrado" value={selectedClientId} onChange={(event) => setSelectedClientId(event.target.value)}><option value="">Seleccione</option>{visibleClients.map((client) => <option key={client.id} value={client.id}>{client.nombre} · {client.correo}</option>)}</select><button className="compact-button nested-button" type="button" disabled={!selectedClientId || !selectedPlayerTableId} onClick={() => addRegisteredPlayer(tables.find((table) => table.id === selectedPlayerTableId))}>Asignar cliente</button></label>
            <label>Nombre o alias ocasional<input aria-label="Nuevo jugador" minLength={1} maxLength={60} value={newPlayer} onChange={(event) => setNewPlayer(event.target.value)} /><button className="compact-button nested-button" type="button" disabled={!newPlayer.trim() || !selectedPlayerTableId} onClick={() => addOccasionalPlayer(tables.find((table) => table.id === selectedPlayerTableId))}>Agregar ocasional</button></label>
          </div>
        </section>
      )}
    </div>
  );
}

function TableCard({ table, now, onOpen, onCharge, onOrder, onCancelConsumption, onAction, onRemovePlayer }) {
  const session = table.sesion;
  if (!session) return (
    <article className="card billiard-table available-table">
      <div className="table-number">{table.numero}</div><span className="status status-available">DISPONIBLE</span>
      <h2>{table.nombre || `Mesa ${table.numero}`}</h2><p>Lista para iniciar una sesión.</p>
      <button className="primary-button" type="button" onClick={onOpen}>Abrir mesa</button>
    </article>
  );
  const activePlayers = session.jugadores.filter((player) => !player.salida_en);
  const seconds = displayedSessionSeconds(session, now);
  const visibleState = displayedSessionState(session, seconds);
  return (
    <article className={`card billiard-table session-${visibleState.toLowerCase()}`}>
      <div className="table-card-head"><div className="table-number">{table.numero}</div><span className="status status-live">{visibleState}</span></div>
      <h2>{table.nombre || `Mesa ${table.numero}`}</h2>
      <div className="clock-display">{formatDuration(seconds)}</div>
      <div className="table-metrics"><span>{session.modalidad}</span><strong>{formatMoney(session.tiempo_saldo_centavos)}</strong></div>
      <div className="consumption-summary"><span>Consumos</span><strong>{formatMoney((session.consumos ?? []).reduce((sum, item) => sum + item.saldo_centavos, 0))}</strong></div>
      {(session.consumos ?? []).length > 0 && <div className="table-consumptions">{session.consumos.map((item) => <div key={item.id}><span>{item.cantidad} × {item.nombre}</span><strong>{formatMoney(item.saldo_centavos)}</strong><button type="button" onClick={() => onCancelConsumption(item)} disabled={item.cantidad_pagada > 0}>Corregir</button></div>)}</div>}
      <div className="player-list">{activePlayers.map((player) => <span key={player.id}>{player.alias}{activePlayers.length > 1 && <button type="button" aria-label={`Retirar a ${player.alias}`} onClick={() => onRemovePlayer(player.id)}>×</button>}</span>)}</div>
      <div className="table-actions">
        {session.estado_sesion === 'PAUSADA' ? <button type="button" onClick={() => onAction('resume')}>Reanudar</button> : session.estado_sesion !== 'POR_COBRAR' && <button type="button" onClick={() => onAction('pause')}>Pausar</button>}
        {session.modalidad === 'PROGRAMADA' && session.estado_sesion !== 'POR_COBRAR' && <button type="button" onClick={() => onAction('extend')}>Extender</button>}
        {session.estado_sesion !== 'POR_COBRAR' && <button type="button" onClick={() => onAction('mode')}>{session.modalidad === 'LIBRE' ? 'A programado' : 'A libre'}</button>}
        {session.estado_sesion !== 'POR_COBRAR' && <button type="button" onClick={() => onAction('stop')}>Detener</button>}
        {session.estado_sesion !== 'POR_COBRAR' && <button className="danger-action" type="button" onClick={() => onAction('cancel')}>Cancelar apertura</button>}
        {['ACTIVA', 'AGOTADA'].includes(visibleState) && <button type="button" onClick={onOrder}>Agregar bebida</button>}
        <button className="charge-action" type="button" onClick={onCharge}>{session.estado_sesion === 'POR_COBRAR' ? 'Ir a cobrar' : 'Detener e ir a cobrar'}</button>
      </div>
    </article>
  );
}

export function displayedSessionSeconds(session, now = Date.now()) {
  const base = session.modalidad === 'PROGRAMADA'
    ? Number(session.segundos_restantes ?? 0) : Number(session.segundos_facturables ?? 0);
  if (session.estado_sesion !== 'ACTIVA') return Math.max(0, base);
  const serverTime = Date.parse(session.hora_servidor);
  const delta = Number.isFinite(serverTime) ? Math.max(0, Math.floor((now - serverTime) / 1000)) : 0;
  return session.modalidad === 'PROGRAMADA' ? Math.max(0, base - delta) : Math.max(0, base + delta);
}

function displayedSessionState(session, displayedSeconds) {
  return session.modalidad === 'PROGRAMADA' && session.estado_sesion === 'ACTIVA' && displayedSeconds === 0
    ? 'AGOTADA' : session.estado_sesion;
}
