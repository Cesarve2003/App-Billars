export type NotificationUser = { id: string; establecimiento_id: string };

// Se rechazan también avisos antiguos sin destinatario: no es seguro asignarlos a la cuenta abierta.
export function isPushForUser(data: Record<string, unknown>, user: NotificationUser | null) {
  return Boolean(user && data.destinatario_usuario_id === user.id
    && data.establecimiento_id === user.establecimiento_id);
}

export function isPaymentForUser(payload: unknown, user: NotificationUser | null) {
  if (!payload || typeof payload !== 'object' || !user) return false;
  const data = payload as Record<string, unknown>;
  return data.establecimiento_id === user.establecimiento_id
    && Array.isArray(data.destinatarios_usuario_ids) && data.destinatarios_usuario_ids.includes(user.id);
}
