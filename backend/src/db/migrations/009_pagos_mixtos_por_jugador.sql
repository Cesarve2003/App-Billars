ALTER TABLE detalle_consumos
  ADD COLUMN monto_pagado_centavos INTEGER NOT NULL DEFAULT 0
    CHECK (monto_pagado_centavos >= 0);

UPDATE detalle_consumos
SET monto_pagado_centavos = cantidad_pagada * precio_unitario_centavos;

ALTER TABLE detalle_consumos
  ADD CONSTRAINT detalle_consumos_monto_pagado_valido
  CHECK (monto_pagado_centavos <= cantidad * precio_unitario_centavos);

ALTER TABLE transacciones_pago DROP CONSTRAINT transacciones_pago_metodo_check;
ALTER TABLE transacciones_pago
  ADD CONSTRAINT transacciones_pago_metodo_check
  CHECK (metodo IN ('EFECTIVO','TRANSFERENCIA','MIXTO'));
ALTER TABLE transacciones_pago ALTER COLUMN comprobante_img_url DROP NOT NULL;
ALTER TABLE transacciones_pago ALTER COLUMN comprobante_storage_key DROP NOT NULL;
ALTER TABLE transacciones_pago ALTER COLUMN comprobante_sha256 DROP NOT NULL;
ALTER TABLE transacciones_pago ALTER COLUMN comprobante_mime DROP NOT NULL;
ALTER TABLE transacciones_pago ALTER COLUMN verificado_visualmente DROP NOT NULL;
ALTER TABLE transacciones_pago DROP CONSTRAINT transacciones_pago_comprobante_mime_check;
ALTER TABLE transacciones_pago
  ADD CONSTRAINT transacciones_pago_comprobante_mime_check
  CHECK (comprobante_mime IS NULL OR comprobante_mime='image/jpeg');
ALTER TABLE transacciones_pago DROP CONSTRAINT transacciones_pago_verificado_visualmente_check;
ALTER TABLE transacciones_pago
  ADD CONSTRAINT transacciones_pago_verificado_visualmente_check
  CHECK (verificado_visualmente IS NULL OR verificado_visualmente);

ALTER TABLE pagos_detalle DROP CONSTRAINT pagos_detalle_check;
ALTER TABLE pagos_detalle
  ADD CONSTRAINT pagos_detalle_check CHECK (
    (tipo='PRODUCTO' AND consumo_id IS NOT NULL
      AND (cantidad IS NULL OR cantidad > 0) AND monto_centavos > 0)
    OR (tipo='TIEMPO' AND consumo_id IS NULL AND cantidad IS NULL AND monto_centavos > 0)
  );

CREATE TABLE pagos_asignaciones (
  id UUID PRIMARY KEY,
  pago_id UUID NOT NULL,
  sesion_id UUID NOT NULL,
  establecimiento_id UUID NOT NULL,
  jugador_id UUID,
  jugador_alias TEXT NOT NULL,
  monto_centavos INTEGER NOT NULL CHECK (monto_centavos BETWEEN 1 AND 1000000000),
  FOREIGN KEY (pago_id,sesion_id,establecimiento_id)
    REFERENCES transacciones_pago(id,sesion_id,establecimiento_id),
  FOREIGN KEY (jugador_id,sesion_id,establecimiento_id)
    REFERENCES sesion_jugadores(id,sesion_id,establecimiento_id)
);

CREATE TABLE pagos_metodos (
  id UUID PRIMARY KEY,
  asignacion_id UUID NOT NULL REFERENCES pagos_asignaciones(id),
  pago_id UUID NOT NULL REFERENCES transacciones_pago(id),
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  metodo TEXT NOT NULL CHECK (metodo IN ('EFECTIVO','TRANSFERENCIA')),
  monto_centavos INTEGER NOT NULL CHECK (monto_centavos BETWEEN 1 AND 1000000000),
  numero_comprobante TEXT,
  comprobante_img_url TEXT,
  comprobante_storage_key TEXT UNIQUE,
  comprobante_sha256 TEXT,
  comprobante_mime TEXT,
  verificado_visualmente BOOLEAN,
  CHECK (
    (metodo='EFECTIVO' AND numero_comprobante IS NULL
      AND comprobante_img_url IS NULL AND comprobante_storage_key IS NULL
      AND comprobante_sha256 IS NULL AND comprobante_mime IS NULL
      AND verificado_visualmente IS NULL)
    OR
    (metodo='TRANSFERENCIA' AND length(trim(numero_comprobante)) BETWEEN 3 AND 80
      AND numero_comprobante !~ '[\r\n\t]'
      AND comprobante_img_url IS NOT NULL AND comprobante_storage_key IS NOT NULL
      AND comprobante_sha256 IS NOT NULL AND comprobante_mime='image/jpeg'
      AND verificado_visualmente=TRUE)
  ),
  UNIQUE (asignacion_id,metodo)
);

CREATE UNIQUE INDEX pagos_metodos_comprobante_unico
  ON pagos_metodos (establecimiento_id,lower(numero_comprobante))
  WHERE metodo='TRANSFERENCIA';
CREATE INDEX pagos_asignaciones_por_pago ON pagos_asignaciones(pago_id);
CREATE INDEX pagos_metodos_por_pago ON pagos_metodos(pago_id);

INSERT INTO pagos_asignaciones
  (id,pago_id,sesion_id,establecimiento_id,jugador_id,jugador_alias,monto_centavos)
SELECT p.id,p.id,p.sesion_id,p.establecimiento_id,p.jugador_id,
  COALESCE(j.alias,'Cuenta general de la mesa'),p.monto_centavos
FROM transacciones_pago p
LEFT JOIN sesion_jugadores j ON j.id=p.jugador_id;

INSERT INTO pagos_metodos
  (id,asignacion_id,pago_id,establecimiento_id,metodo,monto_centavos,
   numero_comprobante,comprobante_img_url,comprobante_storage_key,
   comprobante_sha256,comprobante_mime,verificado_visualmente)
SELECT p.id,p.id,p.id,p.establecimiento_id,'TRANSFERENCIA',p.monto_centavos,
  p.numero_comprobante,p.comprobante_img_url,p.comprobante_storage_key,
  p.comprobante_sha256,p.comprobante_mime,p.verificado_visualmente
FROM transacciones_pago p;
