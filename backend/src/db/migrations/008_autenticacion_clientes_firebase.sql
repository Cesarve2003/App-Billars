ALTER TABLE usuarios
  ADD COLUMN firebase_uid TEXT,
  ADD COLUMN foto_url TEXT;

ALTER TABLE usuarios ADD CONSTRAINT usuario_firebase_uid_formato CHECK (
  firebase_uid IS NULL OR length(firebase_uid) BETWEEN 1 AND 128
);
ALTER TABLE usuarios ADD CONSTRAINT usuario_foto_url_formato CHECK (
  foto_url IS NULL OR (length(foto_url) <= 2048 AND foto_url ~ '^https://')
);

CREATE UNIQUE INDEX usuario_firebase_uid_unico
  ON usuarios (firebase_uid) WHERE firebase_uid IS NOT NULL;
