CREATE TABLE chat_mensajes (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  usuario_id UUID NOT NULL,
  contenido TEXT NOT NULL CHECK (length(trim(contenido)) BETWEEN 1 AND 1000),
  estado TEXT NOT NULL DEFAULT 'PUBLICADO' CHECK (estado IN ('PUBLICADO','RETIRADO')),
  fijado BOOLEAN NOT NULL DEFAULT FALSE,
  fijado_por UUID REFERENCES usuarios(id),
  fijado_en TIMESTAMPTZ,
  retirado_por UUID REFERENCES usuarios(id),
  retirado_en TIMESTAMPTZ,
  motivo_retiro TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id,establecimiento_id),
  FOREIGN KEY (usuario_id,establecimiento_id)
    REFERENCES usuarios_establecimientos(usuario_id,establecimiento_id),
  CHECK ((fijado=FALSE AND fijado_por IS NULL AND fijado_en IS NULL)
    OR (fijado=TRUE AND fijado_por IS NOT NULL AND fijado_en IS NOT NULL)),
  CHECK ((estado='PUBLICADO' AND retirado_por IS NULL AND retirado_en IS NULL AND motivo_retiro IS NULL)
    OR (estado='RETIRADO' AND retirado_por IS NOT NULL AND retirado_en IS NOT NULL
      AND length(trim(motivo_retiro)) BETWEEN 3 AND 500))
);

CREATE INDEX chat_mensajes_historial
  ON chat_mensajes(establecimiento_id,creado_en DESC,id DESC);
CREATE INDEX chat_mensajes_fijados
  ON chat_mensajes(establecimiento_id,fijado,creado_en DESC)
  WHERE estado='PUBLICADO';

CREATE TABLE chat_silencios (
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  usuario_id UUID NOT NULL,
  silenciado_por UUID NOT NULL REFERENCES usuarios(id),
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) BETWEEN 3 AND 500),
  silenciado_desde TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  silenciado_hasta TIMESTAMPTZ NOT NULL,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (establecimiento_id,usuario_id),
  FOREIGN KEY (usuario_id,establecimiento_id)
    REFERENCES usuarios_establecimientos(usuario_id,establecimiento_id),
  CHECK (silenciado_hasta > silenciado_desde)
);

CREATE INDEX chat_silencios_vigentes
  ON chat_silencios(establecimiento_id,silenciado_hasta);

CREATE TABLE chat_reportes (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  mensaje_id UUID NOT NULL,
  reportado_por UUID NOT NULL,
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) BETWEEN 3 AND 500),
  estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','ATENDIDO','DESCARTADO')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resuelto_por UUID REFERENCES usuarios(id),
  resuelto_en TIMESTAMPTZ,
  nota_resolucion TEXT,
  FOREIGN KEY (mensaje_id,establecimiento_id)
    REFERENCES chat_mensajes(id,establecimiento_id) ON DELETE CASCADE,
  FOREIGN KEY (reportado_por,establecimiento_id)
    REFERENCES usuarios_establecimientos(usuario_id,establecimiento_id),
  CHECK ((estado='PENDIENTE' AND resuelto_por IS NULL AND resuelto_en IS NULL AND nota_resolucion IS NULL)
    OR (estado<>'PENDIENTE' AND resuelto_por IS NOT NULL AND resuelto_en IS NOT NULL
      AND length(trim(nota_resolucion)) BETWEEN 3 AND 500))
);

CREATE UNIQUE INDEX chat_reportes_pendiente_unico
  ON chat_reportes(mensaje_id,reportado_por)
  WHERE estado='PENDIENTE';
CREATE INDEX chat_reportes_cola
  ON chat_reportes(establecimiento_id,estado,creado_en);
