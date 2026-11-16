CREATE TABLE sesion_segmentos_tiempo (
  id UUID PRIMARY KEY,
  sesion_id UUID NOT NULL,
  establecimiento_id UUID NOT NULL,
  modalidad TEXT NOT NULL CHECK (modalidad IN ('LIBRE', 'PROGRAMADA')),
  inicio_en TIMESTAMPTZ NOT NULL,
  fin_en TIMESTAMPTZ,
  duracion_programada_segundos INTEGER CHECK (duracion_programada_segundos BETWEEN 60 AND 86400),
  tarifa_hora_centavos INTEGER NOT NULL CHECK (tarifa_hora_centavos BETWEEN 1 AND 1000000),
  creado_por UUID REFERENCES usuarios(id),
  motivo TEXT,
  FOREIGN KEY (sesion_id, establecimiento_id) REFERENCES sesiones_juego(id, establecimiento_id),
  CHECK (fin_en IS NULL OR fin_en >= inicio_en),
  CHECK ((modalidad='LIBRE' AND duracion_programada_segundos IS NULL)
    OR (modalidad='PROGRAMADA' AND duracion_programada_segundos IS NOT NULL))
);

CREATE UNIQUE INDEX un_segmento_abierto_por_sesion
  ON sesion_segmentos_tiempo(sesion_id) WHERE fin_en IS NULL;
CREATE INDEX segmentos_sesion_orden
  ON sesion_segmentos_tiempo(sesion_id, inicio_en);

-- Compatibilidad para bases que ya tuvieran sesiones antes de esta migración.
INSERT INTO sesion_segmentos_tiempo
  (id,sesion_id,establecimiento_id,modalidad,inicio_en,fin_en,
   duracion_programada_segundos,tarifa_hora_centavos,motivo)
SELECT gen_random_uuid(),id,establecimiento_id,modalidad,hora_inicio,
  CASE WHEN estado IN ('POR_COBRAR','FINALIZADA','CANCELADA') THEN hora_fin_facturable ELSE NULL END,
  duracion_programada_segundos,tarifa_hora_centavos,'Migración de sesión existente'
FROM sesiones_juego;
