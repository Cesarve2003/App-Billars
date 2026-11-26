CREATE TABLE publicaciones (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('NOTICIA','PROMOCION','TORNEO')),
  titulo TEXT NOT NULL CHECK (length(trim(titulo)) BETWEEN 3 AND 160),
  contenido TEXT NOT NULL CHECK (length(trim(contenido)) BETWEEN 3 AND 5000),
  imagen_url TEXT,
  imagen_storage_key TEXT UNIQUE,
  imagen_sha256 TEXT,
  imagen_mime TEXT CHECK (imagen_mime IS NULL OR imagen_mime='image/jpeg'),
  vigente_desde TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  vigente_hasta TIMESTAMPTZ NOT NULL,
  estado TEXT NOT NULL DEFAULT 'PUBLICADA' CHECK (estado IN ('PUBLICADA','RETIRADA')),
  creado_por UUID NOT NULL REFERENCES usuarios(id),
  actualizado_por UUID NOT NULL REFERENCES usuarios(id),
  retirado_por UUID REFERENCES usuarios(id),
  motivo_retiro TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  retirado_en TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK (vigente_hasta > vigente_desde),
  CHECK ((estado='PUBLICADA' AND retirado_por IS NULL AND motivo_retiro IS NULL AND retirado_en IS NULL)
    OR (estado='RETIRADA' AND retirado_por IS NOT NULL
      AND length(trim(motivo_retiro)) BETWEEN 3 AND 500 AND retirado_en IS NOT NULL))
);

CREATE INDEX publicaciones_feed
  ON publicaciones(establecimiento_id,estado,vigente_desde DESC,vigente_hasta);
