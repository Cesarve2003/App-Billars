ALTER TABLE publicaciones
  ADD CONSTRAINT publicaciones_id_establecimiento_unique UNIQUE (id,establecimiento_id);

CREATE TABLE torneo_preinscripciones (
  publicacion_id UUID NOT NULL,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  usuario_id UUID NOT NULL,
  estado TEXT NOT NULL DEFAULT 'ACTIVA' CHECK (estado IN ('ACTIVA','CANCELADA')),
  preinscrito_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cancelado_en TIMESTAMPTZ,
  PRIMARY KEY (publicacion_id,usuario_id),
  FOREIGN KEY (publicacion_id,establecimiento_id)
    REFERENCES publicaciones(id,establecimiento_id),
  FOREIGN KEY (usuario_id,establecimiento_id)
    REFERENCES usuarios_establecimientos(usuario_id,establecimiento_id),
  CHECK ((estado='ACTIVA' AND cancelado_en IS NULL)
    OR (estado='CANCELADA' AND cancelado_en IS NOT NULL))
);

CREATE INDEX torneo_preinscripciones_publicas
  ON torneo_preinscripciones(establecimiento_id,publicacion_id,preinscrito_en)
  WHERE estado='ACTIVA';
