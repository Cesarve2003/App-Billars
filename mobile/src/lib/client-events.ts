export type PaymentSuccessNotice = {
  eventId: string;
  paymentId: string;
  receiptNumber: string | null;
  amountCents: number;
  validatedAt: string;
};

export function paymentSuccessNotice(payload: unknown): PaymentSuccessNotice | null {
  if (!payload || typeof payload !== 'object') return null;
  const value = payload as Record<string, unknown>;
  if (typeof value.evento_id !== 'string' || typeof value.pago_id !== 'string'
    || !Number.isSafeInteger(value.monto_centavos) || Number(value.monto_centavos) <= 0
    || typeof value.validado_en !== 'string') return null;
  return {
    eventId: value.evento_id,
    paymentId: value.pago_id,
    receiptNumber: typeof value.numero_comprobante === 'string' ? value.numero_comprobante : null,
    amountCents: Number(value.monto_centavos),
    validatedAt: value.validado_en,
  };
}
