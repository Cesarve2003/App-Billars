ALTER TABLE notificaciones_entregas ALTER COLUMN alerta_id DROP NOT NULL;

ALTER TABLE notificaciones_entregas ADD COLUMN tipo TEXT;
UPDATE notificaciones_entregas SET tipo='DOS_MINUTOS' WHERE tipo IS NULL;
ALTER TABLE notificaciones_entregas ALTER COLUMN tipo SET NOT NULL;
ALTER TABLE notificaciones_entregas ALTER COLUMN tipo SET DEFAULT 'DOS_MINUTOS';

ALTER TABLE notificaciones_entregas
  ADD COLUMN titulo TEXT,
  ADD COLUMN cuerpo TEXT,
  ADD COLUMN datos JSONB,
  ADD COLUMN tag TEXT,
  ADD COLUMN clave_evento TEXT;

ALTER TABLE notificaciones_entregas
  ADD CONSTRAINT notificaciones_entregas_tipo_valido CHECK (tipo IN (
    'DOS_MINUTOS',
    'CONSUMO_AGREGADO',
    'CONSUMO_ANULADO',
    'SESION_POR_COBRAR',
    'TIEMPO_AGOTADO',
    'TIEMPO_EXTENDIDO',
    'JUGADOR_AGREGADO',
    'PAGO_REGISTRADO',
    'PUBLICACION_PUBLICADA'
  ));

ALTER TABLE notificaciones_entregas
  ADD CONSTRAINT notificaciones_entregas_contenido CHECK (
    tipo='DOS_MINUTOS' OR (titulo IS NOT NULL AND cuerpo IS NOT NULL)
  );

ALTER TABLE notificaciones_entregas
  ADD CONSTRAINT notificaciones_entregas_alerta CHECK (
    (tipo='DOS_MINUTOS') = (alerta_id IS NOT NULL)
  );

CREATE UNIQUE INDEX notificaciones_entregas_evento_dispositivo
  ON notificaciones_entregas(clave_evento,dispositivo_id)
  WHERE clave_evento IS NOT NULL;

ALTER TABLE publicaciones ADD COLUMN push_anunciada_en TIMESTAMPTZ;

-- No reenviar publicaciones antiguas al desplegar el nuevo sistema.
UPDATE publicaciones SET push_anunciada_en=NOW() WHERE vigente_desde<=NOW();

CREATE INDEX publicaciones_push_pendientes ON publicaciones(vigente_desde,id)
  WHERE push_anunciada_en IS NULL AND estado='PUBLICADA';
