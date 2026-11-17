ALTER TABLE transacciones_pago
  ADD COLUMN numero_comprobante TEXT;

ALTER TABLE transacciones_pago
  ADD CONSTRAINT numero_comprobante_formato CHECK (
    numero_comprobante IS NULL
    OR (length(trim(numero_comprobante)) BETWEEN 3 AND 80
      AND numero_comprobante !~ '[\r\n\t]')
  );

CREATE UNIQUE INDEX numero_comprobante_transferencia_unico
  ON transacciones_pago (establecimiento_id, lower(numero_comprobante))
  WHERE numero_comprobante IS NOT NULL;
