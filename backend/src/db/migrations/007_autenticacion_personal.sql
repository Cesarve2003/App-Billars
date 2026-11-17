ALTER TABLE usuarios
  ADD COLUMN correo TEXT,
  ADD COLUMN password_hash TEXT,
  ADD COLUMN requiere_cambio_password BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN password_actualizado_en TIMESTAMPTZ;

ALTER TABLE usuarios ADD CONSTRAINT usuario_correo_formato CHECK (
  correo IS NULL OR (length(trim(correo)) BETWEEN 5 AND 254 AND correo = lower(trim(correo)))
);
CREATE UNIQUE INDEX usuario_correo_unico ON usuarios (lower(correo)) WHERE correo IS NOT NULL;

CREATE TABLE sesiones_refresh (
  id UUID PRIMARY KEY,
  usuario_id UUID NOT NULL REFERENCES usuarios(id),
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  token_hash TEXT NOT NULL UNIQUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expira_en TIMESTAMPTZ NOT NULL,
  usado_en TIMESTAMPTZ,
  revocado_en TIMESTAMPTZ,
  motivo_revocacion TEXT,
  reemplazada_por UUID REFERENCES sesiones_refresh(id),
  ip TEXT,
  user_agent TEXT,
  CHECK (expira_en > creado_en)
);
CREATE INDEX sesiones_refresh_usuario ON sesiones_refresh(usuario_id,establecimiento_id,expira_en);
