CREATE TABLE dispositivos_notificacion (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL,
  usuario_id UUID NOT NULL,
  proveedor TEXT NOT NULL CHECK (proveedor='FCM'),
  plataforma TEXT NOT NULL CHECK (plataforma='ANDROID'),
  token TEXT NOT NULL UNIQUE CHECK (length(token) BETWEEN 20 AND 4096 AND token !~ '[[:space:]]'),
  dispositivo_id TEXT CHECK (dispositivo_id IS NULL OR length(trim(dispositivo_id)) BETWEEN 1 AND 200),
  app_version TEXT CHECK (app_version IS NULL OR length(trim(app_version)) BETWEEN 1 AND 40),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  registrado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  desactivado_en TIMESTAMPTZ,
  ultimo_error_codigo TEXT,
  ultimo_error_en TIMESTAMPTZ,
  FOREIGN KEY (usuario_id,establecimiento_id)
    REFERENCES usuarios_establecimientos(usuario_id,establecimiento_id),
  CHECK ((activo=TRUE AND desactivado_en IS NULL) OR activo=FALSE)
);

CREATE INDEX dispositivos_notificacion_usuario
  ON dispositivos_notificacion(establecimiento_id,usuario_id,activo);

CREATE TABLE alertas_sesion (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL,
  sesion_id UUID NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo='DOS_MINUTOS'),
  numero_mesa INTEGER NOT NULL CHECK (numero_mesa > 0),
  segundos_restantes INTEGER NOT NULL CHECK (segundos_restantes BETWEEN 1 AND 120),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reconocido_pos_por UUID REFERENCES usuarios(id),
  reconocido_pos_en TIMESTAMPTZ,
  UNIQUE (sesion_id,tipo),
  UNIQUE (id,establecimiento_id),
  FOREIGN KEY (sesion_id,establecimiento_id)
    REFERENCES sesiones_juego(id,establecimiento_id),
  CHECK ((reconocido_pos_por IS NULL AND reconocido_pos_en IS NULL)
    OR (reconocido_pos_por IS NOT NULL AND reconocido_pos_en IS NOT NULL))
);

CREATE INDEX alertas_sesion_pos_pendientes
  ON alertas_sesion(establecimiento_id,creado_en)
  WHERE reconocido_pos_en IS NULL;

CREATE TABLE notificaciones_entregas (
  id UUID PRIMARY KEY,
  alerta_id UUID NOT NULL,
  establecimiento_id UUID NOT NULL,
  dispositivo_id UUID NOT NULL REFERENCES dispositivos_notificacion(id),
  usuario_id UUID NOT NULL REFERENCES usuarios(id),
  estado TEXT NOT NULL DEFAULT 'PENDIENTE'
    CHECK (estado IN ('PENDIENTE','ENVIANDO','REINTENTO','ENVIADA','FALLIDA')),
  intentos INTEGER NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 5),
  proximo_intento_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  bloqueo_hasta TIMESTAMPTZ,
  fcm_mensaje_id TEXT,
  ultimo_error_codigo TEXT,
  ultimo_error_mensaje TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  enviado_en TIMESTAMPTZ,
  UNIQUE (alerta_id,dispositivo_id),
  FOREIGN KEY (alerta_id,establecimiento_id)
    REFERENCES alertas_sesion(id,establecimiento_id),
  CHECK (estado<>'ENVIADA' OR (enviado_en IS NOT NULL AND fcm_mensaje_id IS NOT NULL))
);

CREATE INDEX notificaciones_entregas_pendientes
  ON notificaciones_entregas(proximo_intento_en,creado_en)
  WHERE estado IN ('PENDIENTE','REINTENTO','ENVIANDO');
