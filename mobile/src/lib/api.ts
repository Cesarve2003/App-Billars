import type { CurrentTable, HistorySession } from '@/types';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function requestJson<T>(path: string, accessToken: string, signal?: AbortSignal): Promise<T> {
  if (!API_URL) throw new ApiError(0, 'API_NO_CONFIGURADA', 'Configure EXPO_PUBLIC_API_URL para conectar la aplicación.');
  const response = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }, signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, body?.error?.code ?? `HTTP_${response.status}`,
      body?.error?.message ?? 'No se pudo completar la solicitud.');
  }
  return body as T;
}

export function getCurrentTable(accessToken: string, signal?: AbortSignal) {
  return requestJson<CurrentTable>('/api/mi-mesa', accessToken, signal);
}

export function getSessionHistory(accessToken: string, signal?: AbortSignal) {
  return requestJson<{ registros: HistorySession[] }>('/api/mi-historial/sesiones?limite=20&offset=0', accessToken, signal);
}
