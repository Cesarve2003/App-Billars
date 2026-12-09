const configuredBaseUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export const apiConfig = Object.freeze({ baseUrl: configuredBaseUrl });

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function errorMessage(status) {
  const messages = {
    401: 'La sesión de acceso venció o el token no es válido. Ingrese nuevamente sus credenciales.',
    403: 'No tiene permisos para realizar esta operación.',
    409: 'La cuenta cambió o existe un conflicto. Actualice la cuenta antes de volver a cobrar.',
    413: 'El comprobante supera el tamaño permitido por el servidor.',
  };
  return messages[status] ?? 'No fue posible completar la solicitud.';
}

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function toApiError(status, body) {
  const source = body?.error ?? body;
  return new ApiError(
    status,
    source?.code ?? `HTTP_${status}`,
    source?.message ?? errorMessage(status),
    body,
  );
}

async function authorizedJson(path, token, options = {}) {
  const response = await fetch(`${apiConfig.baseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const body = await parseResponse(response);
  if (!response.ok) throw toApiError(response.status, body);
  return body;
}

export async function loginStaff(input) {
  return authorizedJson('/api/auth/login', '', {
    method: 'POST', body: JSON.stringify(input),
  });
}

let refreshPromise;
export async function refreshStaffSession() {
  if (!refreshPromise) {
    refreshPromise = authorizedJson('/api/auth/refresh', '', { method: 'POST' })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

export async function logoutStaff() {
  await authorizedJson('/api/auth/logout', '', {
    method: 'POST',
  });
}

export async function changeOwnPassword(token, input) {
  return authorizedJson('/api/auth/cambiar-clave', token, {
    method: 'POST', body: JSON.stringify(input),
  });
}

export async function getStaffUsers(token) {
  return (await authorizedJson('/api/personal', token))?.personal ?? [];
}

export async function createStaffUser(token, input) {
  return (await authorizedJson('/api/personal', token, {
    method: 'POST', body: JSON.stringify(input),
  })).usuario;
}

export async function updateStaffUser(token, userId, input) {
  return (await authorizedJson(`/api/personal/${encodeURIComponent(userId)}`, token, {
    method: 'PATCH', body: JSON.stringify(input),
  })).usuario;
}

export async function resetStaffUserPassword(token, userId, input) {
  return authorizedJson(`/api/personal/${encodeURIComponent(userId)}/restablecer-clave`, token, {
    method: 'POST', body: JSON.stringify(input),
  });
}

export async function getEstablishmentConfiguration(token) {
  const body = await authorizedJson('/api/configuracion/establecimiento', token);
  if (!body?.establecimiento) throw new ApiError(502, 'RESPUESTA_INVALIDA', 'El servidor no devolvió la configuración.');
  return body.establecimiento;
}

export async function updateEstablishmentConfiguration(token, changes) {
  const body = await authorizedJson('/api/configuracion/establecimiento', token, {
    method: 'PATCH', body: JSON.stringify(changes),
  });
  return body.establecimiento;
}

export async function getConfiguredTables(token) {
  const body = await authorizedJson('/api/configuracion/mesas', token);
  return body?.mesas ?? [];
}

export async function createConfiguredTable(token, input) {
  const body = await authorizedJson('/api/configuracion/mesas', token, {
    method: 'POST', body: JSON.stringify(input),
  });
  return body.mesa;
}

export async function updateConfiguredTable(token, tableId, changes) {
  const body = await authorizedJson(`/api/configuracion/mesas/${encodeURIComponent(tableId)}`, token, {
    method: 'PATCH', body: JSON.stringify(changes),
  });
  return body.mesa;
}

export async function getCatalogCategories(token) {
  return (await authorizedJson('/api/catalogo/categorias', token))?.categorias ?? [];
}

export async function createCatalogCategory(token, input) {
  return (await authorizedJson('/api/catalogo/categorias', token, {
    method: 'POST', body: JSON.stringify(input),
  })).categoria;
}

export async function getCatalogSuppliers(token) {
  return (await authorizedJson('/api/catalogo/proveedores', token))?.proveedores ?? [];
}

export async function createCatalogSupplier(token, input) {
  return (await authorizedJson('/api/catalogo/proveedores', token, {
    method: 'POST', body: JSON.stringify(input),
  })).proveedor;
}

export async function getCatalogProducts(token) {
  return (await authorizedJson('/api/catalogo/productos', token))?.productos ?? [];
}

export async function createCatalogProduct(token, input) {
  return (await authorizedJson('/api/catalogo/productos', token, {
    method: 'POST', body: JSON.stringify(input),
  })).producto;
}

export async function updateCatalogProduct(token, productId, changes) {
  return (await authorizedJson(`/api/catalogo/productos/${encodeURIComponent(productId)}`, token, {
    method: 'PATCH', body: JSON.stringify(changes),
  })).producto;
}

export async function registerInventoryEntry(token, productId, input) {
  return authorizedJson(`/api/inventario/productos/${encodeURIComponent(productId)}/entradas`, token, {
    method: 'POST', body: JSON.stringify(input),
  });
}

export async function registerInventoryAdjustment(token, productId, input) {
  return authorizedJson(`/api/inventario/productos/${encodeURIComponent(productId)}/ajustes`, token, {
    method: 'POST', body: JSON.stringify(input),
  });
}

export async function getOperationalTables(token) {
  return (await authorizedJson('/api/mesas/estado', token))?.mesas ?? [];
}

export async function getRegisteredClients(token, search = '') {
  const query = new URLSearchParams({ limite: '100' });
  if (search.trim()) query.set('busqueda', search.trim());
  return (await authorizedJson(`/api/clientes?${query}`, token))?.clientes ?? [];
}

export async function getPublications(token, filters = {}) {
  const query = new URLSearchParams({
    limite: String(filters.limite ?? 100), offset: String(filters.offset ?? 0),
    estado: filters.estado ?? 'TODAS',
  });
  return authorizedJson(`/api/publicaciones?${query}`, token);
}

export function getConnectedClients(token, signal) {
  return authorizedJson('/api/clientes/conectados', token, { signal, cache: 'no-store' });
}

export async function createPublication(token, input, image) {
  return publicationMultipart('/api/publicaciones', token, 'POST', input, image);
}

export async function updatePublication(token, publicationId, input, image) {
  return publicationMultipart(`/api/publicaciones/${encodeURIComponent(publicationId)}`, token, 'PATCH', input, image);
}

export async function withdrawPublication(token, publicationId, input) {
  return (await authorizedJson(`/api/publicaciones/${encodeURIComponent(publicationId)}/retirar`, token, {
    method: 'POST', body: JSON.stringify(input),
  })).publicacion;
}

export async function getPublicationImage(token, publicationId) {
  const response = await fetch(`${apiConfig.baseUrl}/api/publicaciones/${encodeURIComponent(publicationId)}/imagen`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw toApiError(response.status, await parseResponse(response));
  return response.blob();
}

export async function getChatMessages(token) {
  return authorizedJson('/api/chat/mensajes?limite=100&offset=0', token);
}

export async function sendChatMessage(token, contenido) {
  return (await authorizedJson('/api/chat/mensajes', token, {
    method: 'POST', body: JSON.stringify({ contenido }),
  })).mensaje;
}

export async function getChatReports(token, estado = 'PENDIENTE') {
  const query = new URLSearchParams({ estado, limite: '100', offset: '0' });
  return authorizedJson(`/api/chat/reportes?${query}`, token);
}

export async function pinChatMessage(token, messageId, fijado) {
  return (await authorizedJson(`/api/chat/mensajes/${encodeURIComponent(messageId)}/fijar`, token, {
    method: 'PATCH', body: JSON.stringify({ fijado }),
  })).mensaje;
}

export async function withdrawChatMessage(token, messageId, motivo) {
  return (await authorizedJson(`/api/chat/mensajes/${encodeURIComponent(messageId)}/retirar`, token, {
    method: 'POST', body: JSON.stringify({ motivo }),
  })).mensaje;
}

export async function silenceChatUser(token, userId, input) {
  return (await authorizedJson(`/api/chat/usuarios/${encodeURIComponent(userId)}/silenciar`, token, {
    method: 'POST', body: JSON.stringify(input),
  })).silencio;
}

export async function unsilenceChatUser(token, userId) {
  return (await authorizedJson(`/api/chat/usuarios/${encodeURIComponent(userId)}/silenciar`, token, {
    method: 'DELETE',
  })).silencio;
}

export async function resolveChatReport(token, reportId, input) {
  return (await authorizedJson(`/api/chat/reportes/${encodeURIComponent(reportId)}/resolver`, token, {
    method: 'POST', body: JSON.stringify(input),
  })).reporte;
}

export async function getPendingTimeAlerts(token) {
  return (await authorizedJson('/api/notificaciones/alertas-pos', token))?.alertas ?? [];
}

export async function acknowledgeTimeAlert(token, alertId) {
  return (await authorizedJson(`/api/notificaciones/alertas-pos/${encodeURIComponent(alertId)}/reconocer`, token, {
    method: 'POST', body: JSON.stringify({}),
  }))?.alerta;
}

async function publicationMultipart(path, token, method, input, image) {
  const formData = new FormData();
  formData.append('publicacion', JSON.stringify(input));
  if (image) formData.append('imagen', image);
  const response = await fetch(`${apiConfig.baseUrl}${path}`, {
    method, credentials: 'include', headers: { Authorization: `Bearer ${token}` }, body: formData,
  });
  const body = await parseResponse(response);
  if (!response.ok) throw toApiError(response.status, body);
  return body.publicacion;
}

export async function openTableSession(token, tableId, input) {
  return (await authorizedJson(`/api/mesas/${encodeURIComponent(tableId)}/sesiones`, token, {
    method: 'POST', body: JSON.stringify(input),
  })).sesion;
}

export async function pauseTableSession(token, sessionId, motivo) {
  return sessionAction(token, sessionId, 'pausar', { motivo });
}

export async function resumeTableSession(token, sessionId) {
  return sessionAction(token, sessionId, 'reanudar');
}

export async function extendTableSession(token, sessionId, input) {
  return sessionAction(token, sessionId, 'extender', input);
}

export async function changeTableSessionModality(token, sessionId, input) {
  return sessionAction(token, sessionId, 'cambiar-modalidad', input);
}

export async function stopTableSession(token, sessionId) {
  return sessionAction(token, sessionId, 'detener');
}

export async function cancelTableSession(token, sessionId, motivo) {
  return sessionAction(token, sessionId, 'cancelar', { motivo });
}

export function closeAccountWithoutBalance(token, sessionId, input) {
  return authorizedJson(`/api/sesiones/${encodeURIComponent(sessionId)}/cerrar-sin-saldo`, token, {
    method: 'POST', body: JSON.stringify(input),
  });
}

export async function addTablePlayer(token, sessionId, input) {
  return (await authorizedJson(`/api/sesiones/${encodeURIComponent(sessionId)}/jugadores`, token, {
    method: 'POST', body: JSON.stringify(input),
  })).sesion;
}

export async function removeTablePlayer(token, sessionId, playerId) {
  return (await authorizedJson(`/api/sesiones/${encodeURIComponent(sessionId)}/jugadores/${encodeURIComponent(playerId)}`, token, {
    method: 'DELETE',
  })).sesion;
}

export async function registerSessionConsumption(token, sessionId, input) {
  return authorizedJson(`/api/sesiones/${encodeURIComponent(sessionId)}/consumos`, token, {
    method: 'POST', body: JSON.stringify(input),
  });
}

export async function cancelSessionConsumption(token, sessionId, consumptionId, input) {
  return authorizedJson(`/api/sesiones/${encodeURIComponent(sessionId)}/consumos/${encodeURIComponent(consumptionId)}/anular`, token, {
    method: 'POST', body: JSON.stringify(input),
  });
}

async function sessionAction(token, sessionId, action, body) {
  return (await authorizedJson(`/api/sesiones/${encodeURIComponent(sessionId)}/${action}`, token, {
    method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}),
  })).sesion;
}

export async function getCurrentCashShift(token) {
  return (await authorizedJson('/api/caja/turno-actual', token))?.turno ?? null;
}

export async function getCashShiftReport(token, shiftId) {
  return (await authorizedJson(`/api/caja/turnos/${encodeURIComponent(shiftId)}/reporte`, token)).turno;
}

export async function getStaffHistory(token, type, filters = {}) {
  const query = new URLSearchParams();
  if (filters.desde) query.set('desde', filters.desde);
  if (filters.hasta) query.set('hasta', filters.hasta);
  query.set('limite', String(filters.limite ?? 25));
  query.set('offset', String(filters.offset ?? 0));
  return authorizedJson(`/api/historial/${encodeURIComponent(type)}?${query}`, token);
}

export async function getPaymentReceipt(token, paymentId) {
  const response = await fetch(`${apiConfig.baseUrl}/api/pagos/${encodeURIComponent(paymentId)}/comprobante`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw toApiError(response.status, await parseResponse(response));
  return response.blob();
}

export async function openCashShift(token, fondoInicialCentavos) {
  return (await authorizedJson('/api/caja/turnos', token, {
    method: 'POST', body: JSON.stringify({ fondo_inicial_centavos: fondoInicialCentavos }),
  })).turno;
}

export async function registerCashMovement(token, shiftId, input) {
  return (await authorizedJson(`/api/caja/turnos/${encodeURIComponent(shiftId)}/movimientos`, token, {
    method: 'POST', body: JSON.stringify(input),
  })).movimiento;
}

export async function closeCashShift(token, shiftId, input) {
  return (await authorizedJson(`/api/caja/turnos/${encodeURIComponent(shiftId)}/cerrar`, token, {
    method: 'POST', body: JSON.stringify(input),
  })).turno;
}

export async function getAccount(sessionId, token, signal) {
  const response = await fetch(`${apiConfig.baseUrl}/api/sesiones/${encodeURIComponent(sessionId)}/cuenta`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  const body = await parseResponse(response);
  if (!response.ok) throw toApiError(response.status, body);
  if (!body?.cuenta) throw new ApiError(502, 'RESPUESTA_INVALIDA', 'El servidor no devolvió una cuenta válida.');
  return body.cuenta;
}

export async function adjustAccountTimeCharge(token, sessionId, input) {
  const body = await authorizedJson(
    `/api/sesiones/${encodeURIComponent(sessionId)}/cuenta/tiempo`, token,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
  return body.cuenta;
}

export function submitTransfer({ sessionId, token, idempotencyKey, payment, receipt, onProgress }) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${apiConfig.baseUrl}/api/sesiones/${encodeURIComponent(sessionId)}/pagos/transferencia`);
    request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.setRequestHeader('Idempotency-Key', idempotencyKey);
    request.responseType = 'json';

    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener('load', () => {
      const body = request.response ?? tryParseJson(request.responseText);
      if (request.status >= 200 && request.status < 300) resolve(body);
      else reject(toApiError(request.status, body));
    });
    request.addEventListener('error', () => reject(new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo conectar con el servidor. Puede reintentar de forma segura.')));
    request.addEventListener('abort', () => reject(new ApiError(0, 'SOLICITUD_CANCELADA', 'La solicitud fue cancelada.')));

    const formData = new FormData();
    formData.append('comprobante', receipt);
    formData.append('pago', JSON.stringify(payment));
    request.send(formData);
  });
}

export function submitPayment({ sessionId, token, idempotencyKey, payment, receipts = [], onProgress }) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${apiConfig.baseUrl}/api/sesiones/${encodeURIComponent(sessionId)}/pagos`);
    request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.setRequestHeader('Idempotency-Key', idempotencyKey);
    request.responseType = 'json';
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener('load', () => {
      const body = request.response ?? tryParseJson(request.responseText);
      if (request.status >= 200 && request.status < 300) resolve(body);
      else reject(toApiError(request.status, body));
    });
    request.addEventListener('error', () => reject(new ApiError(0, 'RED_INDISPONIBLE',
      'No se pudo conectar con el servidor. Puede reintentar de forma segura.')));
    request.addEventListener('abort', () => reject(new ApiError(0, 'SOLICITUD_CANCELADA', 'La solicitud fue cancelada.')));
    const formData = new FormData();
    formData.append('pago', JSON.stringify(payment));
    receipts.forEach((receipt) => formData.append('comprobantes', receipt));
    request.send(formData);
  });
}

function tryParseJson(value) {
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}
