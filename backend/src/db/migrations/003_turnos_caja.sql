CREATE TABLE turnos_caja (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  usuario_id UUID NOT NULL REFERENCES usuarios(id),
  estado TEXT NOT NULL DEFAULT 'ABIERTO' CHECK (estado IN ('ABIERTO','CERRADO')),
  fondo_inicial_centavos INTEGER NOT NULL DEFAULT 0 CHECK (fondo_inicial_centavos BETWEEN 0 AND 1000000000),
  abierto_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cerrado_en TIMESTAMPTZ,
  efectivo_esperado_centavos INTEGER CHECK (efectivo_esperado_centavos BETWEEN 0 AND 1000000000),
  efectivo_contado_centavos INTEGER CHECK (efectivo_contado_centavos BETWEEN 0 AND 1000000000),
  diferencia_centavos INTEGER,
  observacion_cierre TEXT,
  CHECK ((estado='ABIERTO' AND cerrado_en IS NULL AND efectivo_esperado_centavos IS NULL
      AND efectivo_contado_centavos IS NULL AND diferencia_centavos IS NULL)
    OR (estado='CERRADO' AND cerrado_en IS NOT NULL AND efectivo_esperado_centavos IS NOT NULL
      AND efectivo_contado_centavos IS NOT NULL AND diferencia_centavos IS NOT NULL))
);

CREATE UNIQUE INDEX un_turno_abierto_por_usuario
  ON turnos_caja(establecimiento_id,usuario_id) WHERE estado='ABIERTO';
CREATE INDEX turnos_caja_historial
  ON turnos_caja(establecimiento_id,abierto_en DESC);

CREATE TABLE movimientos_caja (
  id UUID PRIMARY KEY,
  turno_caja_id UUID NOT NULL REFERENCES turnos_caja(id),
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  usuario_id UUID NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('EGRESO','RETIRO')),
  monto_centavos INTEGER NOT NULL CHECK (monto_centavos BETWEEN 1 AND 1000000000),
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) BETWEEN 3 AND 500),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX movimientos_por_turno ON movimientos_caja(turno_caja_id,creado_en);

ALTER TABLE transacciones_pago
  ADD COLUMN turno_caja_id UUID REFERENCES turnos_caja(id);
CREATE INDEX pagos_por_turno ON transacciones_pago(turno_caja_id,validado_en);
