import type {
  ClientSessionResponse, CurrentTable, HistoryConsumption, HistoryPaymentMethod, HistorySession,
  ChatMessage, ChatReport, FeedPublication, TournamentRegistration,
} from '@/types';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function requestJson<T>(path: string, accessToken: string, signal?: AbortSignal,
  method: 'GET' | 'POST' | 'DELETE' = 'GET', inputBody?: object): Promise<T> {
  if (!API_URL) throw new ApiError(0, 'API_NO_CONFIGURADA', 'Configure EXPO_PUBLIC_API_URL para conectar la aplicación.');
  const response = await fetch(`${API_URL}${path}`, {
    method, headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json',
      ...(inputBody ? { 'Content-Type': 'application/json' } : {}) },
    ...(inputBody ? { body: JSON.stringify(inputBody) } : {}), signal,
  });
  const responseBody = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, responseBody?.error?.code ?? `HTTP_${response.status}`,
      responseBody?.error?.message ?? 'No se pudo completar la solicitud.');
  }
  return responseBody as T;
}

async function postJson<T>(path: string, body: object): Promise<T> {
  if (!API_URL) throw new ApiError(0, 'API_NO_CONFIGURADA', 'Configure EXPO_PUBLIC_API_URL para conectar la aplicación.');
  const response = await fetch(`${API_URL}${path}`, {
    method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const responseBody = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, responseBody?.error?.code ?? `HTTP_${response.status}`,
      responseBody?.error?.message ?? 'No se pudo completar la solicitud.');
  }
  return responseBody as T;
}

export function exchangeFirebaseToken(idToken: string) {
  return postJson<ClientSessionResponse>('/api/auth/cliente/firebase', { id_token: idToken });
}

export function refreshClientSession(refreshToken: string) {
  return postJson<ClientSessionResponse>('/api/auth/cliente/refresh', { refresh_token: refreshToken });
}

export function logoutClientSession(refreshToken: string, notificationToken?: string) {
  return postJson<null>('/api/auth/cliente/logout', {
    refresh_token: refreshToken, ...(notificationToken ? { token_notificacion: notificationToken } : {}),
  });
}

export function getCurrentTable(accessToken: string, signal?: AbortSignal) {
  return requestJson<CurrentTable>('/api/mi-mesa', accessToken, signal);
}

export function getSessionHistory(accessToken: string, signal?: AbortSignal) {
  return requestJson<{ registros: HistorySession[] }>('/api/mi-historial/sesiones?limite=20&offset=0', accessToken, signal);
}

export function getPaymentHistory(accessToken: string, signal?: AbortSignal) {
  return requestJson<{ registros: HistoryPaymentMethod[] }>('/api/mi-historial/cobros?limite=100&offset=0', accessToken, signal);
}

export function getConsumptionHistory(accessToken: string, signal?: AbortSignal) {
  return requestJson<{ registros: HistoryConsumption[] }>('/api/mi-historial/consumos?limite=100&offset=0', accessToken, signal);
}

export function getFeed(accessToken: string, signal?: AbortSignal) {
  return requestJson<{ publicaciones: FeedPublication[]; paginacion: { hay_mas: boolean }; hora_servidor?: string }>(
    '/api/feed/publicaciones?limite=50&offset=0', accessToken, signal,
  );
}

export function registerTournament(accessToken: string, publicationId: string) {
  return requestJson<{ preinscripcion: TournamentRegistration }>(
    `/api/feed/publicaciones/${encodeURIComponent(publicationId)}/preinscripcion`,
    accessToken, undefined, 'POST',
  );
}

export function cancelTournamentRegistration(accessToken: string, publicationId: string) {
  return requestJson<{ preinscripcion: TournamentRegistration }>(
    `/api/feed/publicaciones/${encodeURIComponent(publicationId)}/preinscripcion`,
    accessToken, undefined, 'DELETE',
  );
}

export function getChatMessages(accessToken: string, signal?: AbortSignal) {
  return requestJson<{ mensajes: ChatMessage[]; paginacion: { hay_mas: boolean } }>(
    '/api/chat/mensajes?limite=100&offset=0', accessToken, signal,
  );
}

export function sendChatMessage(accessToken: string, contenido: string) {
  return requestJson<{ mensaje: ChatMessage }>('/api/chat/mensajes', accessToken, undefined, 'POST', { contenido });
}

export function reportChatMessage(accessToken: string, messageId: string, motivo: string) {
  return requestJson<{ reporte: ChatReport }>(
    `/api/chat/mensajes/${encodeURIComponent(messageId)}/reportar`, accessToken, undefined, 'POST', { motivo },
  );
}

export function registerNotificationDevice(accessToken: string, input: {
  token: string;
  proveedor: 'FCM';
  plataforma: 'ANDROID';
  dispositivo_id?: string | null;
  app_version?: string | null;
}) {
  return requestJson<{ dispositivo: { id: string; activo: boolean } }>(
    '/api/notificaciones/dispositivos', accessToken, undefined, 'POST', input,
  );
}

export function deactivateNotificationDevice(accessToken: string, token: string) {
  return requestJson<{ dispositivo: { id: string | null; activo: false } }>(
    '/api/notificaciones/dispositivos/desactivar', accessToken, undefined, 'POST', { token },
  );
}
