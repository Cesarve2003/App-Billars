import type { ClientAccount } from '@/types';

export function formatMoney(cents: number) {
  return new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [hours, minutes, seconds % 60].map((value) => String(value).padStart(2, '0')).join(':');
}

export function displayedSessionSeconds(account: ClientAccount, now = Date.now()) {
  const base = account.modalidad === 'PROGRAMADA'
    ? Number(account.segundos_restantes ?? 0) : Number(account.segundos_facturables);
  if (account.estado_sesion !== 'ACTIVA') return Math.max(0, base);
  const serverTime = Date.parse(account.hora_servidor);
  const delta = Number.isFinite(serverTime) ? Math.max(0, Math.floor((now - serverTime) / 1000)) : 0;
  return account.modalidad === 'PROGRAMADA' ? Math.max(0, base - delta) : base + delta;
}
