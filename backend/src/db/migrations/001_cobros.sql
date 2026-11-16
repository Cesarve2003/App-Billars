CREATE TABLE establecimientos (
  id UUID PRIMARY KEY,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 2 AND 120),
  logo_url TEXT,
  direccion TEXT,
  telefono TEXT,
  correo TEXT,
  redes JSONB NOT NULL DEFAULT '{}',
  moneda CHAR(3) NOT NULL DEFAULT 'USD' CHECK (moneda ~ '^[A-Z]{3}$'),
  zona_horaria TEXT NOT NULL DEFAULT 'America/Guayaquil',
  tarifa_hora_centavos INTEGER NOT NULL DEFAULT 600 CHECK (tarifa_hora_centavos BETWEEN 1 AND 1000000),
  abierto BOOLEAN NOT NULL DEFAULT FALSE,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE usuarios (
  id UUID PRIMARY KEY,
  nombre TEXT NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE usuarios_establecimientos (
  usuario_id UUID NOT NULL REFERENCES usuarios(id),
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  rol TEXT NOT NULL CHECK (rol IN ('ADMIN', 'CAJERO', 'CLIENTE')),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (usuario_id, establecimiento_id)
);

CREATE TABLE mesas (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  numero INTEGER NOT NULL CHECK (numero > 0),
  nombre TEXT CHECK (nombre IS NULL OR length(trim(nombre)) BETWEEN 1 AND 80),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  estado TEXT NOT NULL DEFAULT 'DISPONIBLE'
    CHECK (estado IN ('DISPONIBLE', 'OCUPADA', 'MANTENIMIENTO')),
  UNIQUE (establecimiento_id, numero),
  UNIQUE (id, establecimiento_id)
);

CREATE TABLE sesiones_juego (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  mesa_id UUID NOT NULL,
  estado TEXT NOT NULL DEFAULT 'ACTIVA'
    CHECK (estado IN ('ACTIVA', 'PAUSADA', 'AGOTADA', 'POR_COBRAR', 'FINALIZADA', 'CANCELADA')),
  modalidad TEXT NOT NULL DEFAULT 'LIBRE' CHECK (modalidad IN ('LIBRE', 'PROGRAMADA')),
  duracion_programada_segundos INTEGER CHECK (duracion_programada_segundos BETWEEN 60 AND 86400),
  hora_inicio TIMESTAMPTZ NOT NULL,
  hora_fin_facturable TIMESTAMPTZ,
  hora_cierre TIMESTAMPTZ,
  motivo_cierre TEXT,
  -- Snapshot de tarifa. Todos los importes se expresan en centavos USD.
  tarifa_hora_centavos INTEGER NOT NULL CHECK (tarifa_hora_centavos BETWEEN 1 AND 1000000),
  tiempo_pagado_centavos INTEGER NOT NULL DEFAULT 0 CHECK (tiempo_pagado_centavos >= 0),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  UNIQUE (id, establecimiento_id),
  FOREIGN KEY (mesa_id, establecimiento_id) REFERENCES mesas(id, establecimiento_id),
  CHECK (hora_fin_facturable IS NULL OR hora_fin_facturable >= hora_inicio),
  CHECK ((modalidad='LIBRE' AND duracion_programada_segundos IS NULL)
    OR (modalidad='PROGRAMADA' AND duracion_programada_segundos IS NOT NULL)),
  CHECK (estado NOT IN ('POR_COBRAR','FINALIZADA','CANCELADA') OR hora_fin_facturable IS NOT NULL),
  CHECK (estado NOT IN ('FINALIZADA','CANCELADA') OR hora_cierre IS NOT NULL)
);

CREATE UNIQUE INDEX una_sesion_abierta_por_mesa ON sesiones_juego(mesa_id)
  WHERE estado IN ('ACTIVA', 'PAUSADA', 'AGOTADA', 'POR_COBRAR');

CREATE TABLE sesion_jugadores (
  id UUID PRIMARY KEY,
  sesion_id UUID NOT NULL,
  establecimiento_id UUID NOT NULL,
  usuario_id UUID REFERENCES usuarios(id),
  alias TEXT NOT NULL CHECK (length(trim(alias)) > 0),
  entrada_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  salida_en TIMESTAMPTZ,
  UNIQUE (id, sesion_id, establecimiento_id),
  FOREIGN KEY (sesion_id, establecimiento_id) REFERENCES sesiones_juego(id, establecimiento_id),
  CHECK (salida_en IS NULL OR salida_en >= entrada_en)
);

CREATE TABLE sesion_pausas (
  id UUID PRIMARY KEY,
  sesion_id UUID NOT NULL,
  establecimiento_id UUID NOT NULL,
  inicio_en TIMESTAMPTZ NOT NULL,
  fin_en TIMESTAMPTZ,
  motivo TEXT NOT NULL CHECK (length(trim(motivo)) > 0),
  creado_por UUID NOT NULL REFERENCES usuarios(id),
  finalizado_por UUID REFERENCES usuarios(id),
  FOREIGN KEY (sesion_id, establecimiento_id) REFERENCES sesiones_juego(id, establecimiento_id),
  CHECK (fin_en IS NULL OR fin_en >= inicio_en)
);
CREATE UNIQUE INDEX una_pausa_abierta_por_sesion ON sesion_pausas(sesion_id) WHERE fin_en IS NULL;

CREATE TABLE categorias_productos (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 80),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (id, establecimiento_id)
);
CREATE UNIQUE INDEX categoria_nombre_unico
  ON categorias_productos (establecimiento_id, lower(nombre));

CREATE TABLE proveedores (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 120),
  contacto TEXT,
  telefono TEXT,
  correo TEXT,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (id, establecimiento_id)
);
CREATE UNIQUE INDEX proveedor_nombre_unico
  ON proveedores (establecimiento_id, lower(nombre));

CREATE TABLE productos (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  categoria_id UUID,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
  precio_centavos INTEGER NOT NULL CHECK (precio_centavos BETWEEN 1 AND 100000000),
  costo_unitario_centavos INTEGER NOT NULL DEFAULT 0 CHECK (costo_unitario_centavos BETWEEN 0 AND 100000000),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  stock_minimo INTEGER NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, establecimiento_id),
  FOREIGN KEY (categoria_id, establecimiento_id)
    REFERENCES categorias_productos(id, establecimiento_id)
);
CREATE UNIQUE INDEX producto_nombre_unico
  ON productos (establecimiento_id, lower(nombre));

CREATE TABLE detalle_consumos (
  id UUID PRIMARY KEY,
  sesion_id UUID NOT NULL,
  establecimiento_id UUID NOT NULL,
  producto_id UUID NOT NULL,
  nombre_producto TEXT NOT NULL,
  cantidad INTEGER NOT NULL CHECK (cantidad BETWEEN 1 AND 1000),
  cantidad_pagada INTEGER NOT NULL DEFAULT 0,
  precio_unitario_centavos INTEGER NOT NULL CHECK (precio_unitario_centavos > 0),
  creado_por UUID NOT NULL REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, sesion_id, establecimiento_id),
  CHECK (cantidad_pagada BETWEEN 0 AND cantidad),
  FOREIGN KEY (sesion_id, establecimiento_id) REFERENCES sesiones_juego(id, establecimiento_id),
  FOREIGN KEY (producto_id, establecimiento_id) REFERENCES productos(id, establecimiento_id)
);

CREATE TABLE kardex_movimientos (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL,
  producto_id UUID NOT NULL,
  consumo_id UUID,
  sesion_id UUID,
  tipo TEXT NOT NULL CHECK (tipo IN ('ENTRADA', 'SALIDA_POS', 'AJUSTE')),
  cantidad INTEGER NOT NULL CHECK (cantidad <> 0),
  saldo_anterior INTEGER NOT NULL CHECK (saldo_anterior >= 0),
  saldo_nuevo INTEGER NOT NULL CHECK (saldo_nuevo >= 0),
  costo_unitario_centavos INTEGER NOT NULL CHECK (costo_unitario_centavos >= 0),
  costo_total_centavos BIGINT NOT NULL DEFAULT 0 CHECK (costo_total_centavos >= 0),
  proveedor_id UUID,
  proveedor TEXT,
  observaciones TEXT NOT NULL CHECK (length(trim(observaciones)) > 0),
  fecha_documento DATE NOT NULL DEFAULT CURRENT_DATE,
  creado_por UUID NOT NULL REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (producto_id, establecimiento_id) REFERENCES productos(id, establecimiento_id),
  FOREIGN KEY (proveedor_id, establecimiento_id) REFERENCES proveedores(id, establecimiento_id),
  FOREIGN KEY (consumo_id, sesion_id, establecimiento_id)
    REFERENCES detalle_consumos(id, sesion_id, establecimiento_id),
  CHECK (saldo_nuevo = saldo_anterior + cantidad),
  CHECK (tipo <> 'SALIDA_POS' OR (cantidad < 0 AND consumo_id IS NOT NULL AND sesion_id IS NOT NULL)),
  CHECK (tipo <> 'ENTRADA' OR (cantidad > 0 AND proveedor IS NOT NULL AND length(trim(proveedor)) > 0))
);
CREATE UNIQUE INDEX una_salida_por_consumo ON kardex_movimientos(consumo_id) WHERE tipo = 'SALIDA_POS';

CREATE TABLE transacciones_pago (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL,
  sesion_id UUID NOT NULL,
  jugador_id UUID,
  cajero_id UUID NOT NULL REFERENCES usuarios(id),
  metodo TEXT NOT NULL CHECK (metodo = 'TRANSFERENCIA'),
  estado TEXT NOT NULL CHECK (estado = 'VALIDADO'),
  monto_centavos INTEGER NOT NULL CHECK (monto_centavos BETWEEN 1 AND 1000000000),
  comprobante_img_url TEXT NOT NULL,
  comprobante_storage_key TEXT NOT NULL UNIQUE,
  comprobante_sha256 TEXT NOT NULL,
  comprobante_mime TEXT NOT NULL CHECK (comprobante_mime = 'image/jpeg'),
  idempotency_key UUID NOT NULL,
  request_hash TEXT NOT NULL,
  resultado JSONB NOT NULL,
  verificado_visualmente BOOLEAN NOT NULL CHECK (verificado_visualmente),
  validado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (establecimiento_id, idempotency_key),
  UNIQUE (id, sesion_id, establecimiento_id),
  FOREIGN KEY (sesion_id, establecimiento_id) REFERENCES sesiones_juego(id, establecimiento_id),
  FOREIGN KEY (jugador_id, sesion_id, establecimiento_id)
    REFERENCES sesion_jugadores(id, sesion_id, establecimiento_id)
);

CREATE TABLE pagos_detalle (
  id UUID PRIMARY KEY,
  pago_id UUID NOT NULL,
  sesion_id UUID NOT NULL,
  establecimiento_id UUID NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('PRODUCTO', 'TIEMPO')),
  consumo_id UUID,
  cantidad INTEGER,
  monto_centavos INTEGER NOT NULL CHECK (monto_centavos >= 0),
  FOREIGN KEY (pago_id, sesion_id, establecimiento_id)
    REFERENCES transacciones_pago(id, sesion_id, establecimiento_id),
  FOREIGN KEY (consumo_id, sesion_id, establecimiento_id)
    REFERENCES detalle_consumos(id, sesion_id, establecimiento_id),
  CHECK ((tipo = 'PRODUCTO' AND consumo_id IS NOT NULL AND cantidad > 0)
    OR (tipo = 'TIEMPO' AND consumo_id IS NULL AND cantidad IS NULL AND monto_centavos > 0))
);

CREATE TABLE auditoria (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  usuario_id UUID NOT NULL REFERENCES usuarios(id),
  accion TEXT NOT NULL,
  entidad_id UUID NOT NULL,
  datos JSONB NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Outbox persistente: una caída posterior al COMMIT no pierde el aviso al POS.
CREATE TABLE eventos_pendientes (
  id UUID PRIMARY KEY,
  establecimiento_id UUID NOT NULL REFERENCES establecimientos(id),
  evento TEXT NOT NULL,
  payload JSONB NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  enviado_en TIMESTAMPTZ
);
CREATE INDEX eventos_sin_enviar ON eventos_pendientes(creado_en) WHERE enviado_en IS NULL;
CREATE INDEX consumos_por_sesion ON detalle_consumos(establecimiento_id, sesion_id);
CREATE INDEX pagos_por_sesion ON transacciones_pago(establecimiento_id, sesion_id);
CREATE INDEX kardex_por_producto ON kardex_movimientos(establecimiento_id, producto_id, creado_en);
CREATE INDEX eventos_por_establecimiento ON eventos_pendientes(establecimiento_id, creado_en);
