CREATE TABLE consumo_anulaciones (
  consumo_id UUID PRIMARY KEY,
  sesion_id UUID NOT NULL,
  establecimiento_id UUID NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('NO_ENTREGADO','ENTREGADO')),
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) BETWEEN 3 AND 500),
  anulado_por UUID NOT NULL REFERENCES usuarios(id),
  anulado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (consumo_id,sesion_id,establecimiento_id)
    REFERENCES detalle_consumos(id,sesion_id,establecimiento_id)
);

ALTER TABLE kardex_movimientos DROP CONSTRAINT kardex_movimientos_tipo_check;
ALTER TABLE kardex_movimientos ADD CONSTRAINT kardex_movimientos_tipo_check
  CHECK (tipo IN ('ENTRADA','SALIDA_POS','AJUSTE','ANULACION_CONSUMO'));
CREATE UNIQUE INDEX una_reposicion_por_consumo
  ON kardex_movimientos(consumo_id) WHERE tipo='ANULACION_CONSUMO';
