# Backend de App Billars

API para configuración, catálogo/Kardex, operación de mesas, cuenta, consumos y cobros.

## Ejecución local

Requiere Node.js 22.12 o posterior y PostgreSQL 17.

1. Copie `.env.example` a `.env`, configure `JWT_SECRET` con al menos 32 caracteres y ajuste `DATABASE_URL`.
2. Desde la raíz ejecute `npm install`, `npm run db:migrate`, `npm run db:seed` y `npm run setup:admin --workspace backend`.
3. Inicie con `npm run dev:api`; use en el POS el correo y la contraseña temporal mostrados por `setup:admin`.

El bootstrap crea únicamente estos registros técnicos, sin mesas, productos ni transacciones demo:

- establecimiento: `10000000-0000-4000-8000-000000000001`
- administrador: `20000000-0000-4000-8000-000000000001`

Las mesas y el catálogo se configuran desde el POS. No ejecute nuevamente `001_cobros.sql` sobre una base ya migrada; las evoluciones posteriores deben agregarse como migraciones `002_*`, `003_*`, etc.

## Autenticación del personal

- `POST /api/auth/login`: correo y contraseña; crea access token de 15 minutos y refresh token en cookie `HttpOnly`.
- `POST /api/auth/refresh`: rota el refresh token y renueva la sesión.
- `POST /api/auth/logout`: revoca el refresh token.
- `POST /api/auth/cambiar-clave`: cambia la contraseña, revoca sesiones anteriores y entrega una sesión nueva.
- `GET/POST/PATCH /api/personal`: gestión de cajeros exclusiva de ADMIN.

Las contraseñas usan `scrypt` con sal aleatoria. Las cuentas creadas o restablecidas deben cambiar la clave temporal antes de operar. Desactivar una membresía bloquea inmediatamente las rutas aunque exista un access token sin expirar.

## Eventos en tiempo real

Socket.io autentica cada conexión con el access token y asigna salas por establecimiento, sesión y usuario. Las mutaciones de sesiones, consumos, ajustes y pagos escriben primero en `eventos_pendientes` dentro de la misma transacción; el dispatcher emite únicamente después del `COMMIT`.

- `mesas:actualizadas`: apertura, pausa, reanudación, extensión, cambio de modalidad, jugadores, detención y cancelación.
- `cuenta:actualizada`: consumos, correcciones, ajustes del tiempo y pagos.
- `pago:exitoso`: confirmación dirigida a los usuarios vinculados al pago.
- `sesion:alerta-dos-minutos`: alerta idempotente para POS y clientes vinculados.

## API POS

Las rutas POS requieren `Authorization: Bearer <JWT>` de un `ADMIN` o `CAJERO` activo del establecimiento incluido en el token. El historial personal admite `CLIENTE`, pero usa rutas separadas y aplica el vínculo de propiedad en PostgreSQL.

### Mesas y sesiones

- `GET /api/mesas/estado`
- `POST /api/mesas/:mesaId/sesiones`
- `GET /api/sesiones/:sessionId`
- `POST /api/sesiones/:sessionId/pausar` y `/reanudar` (ADMIN/CAJERO)
- `POST /api/sesiones/:sessionId/extender`
- `POST /api/sesiones/:sessionId/cambiar-modalidad`
- `POST /api/sesiones/:sessionId/jugadores`
- `DELETE /api/sesiones/:sessionId/jugadores/:playerId`
- `POST /api/sesiones/:sessionId/detener`
- `POST /api/sesiones/:sessionId/cancelar`
- `POST /api/sesiones/:sessionId/consumos`
- `POST /api/sesiones/:sessionId/consumos/:consumptionId/anular`

Las sesiones admiten modalidad `LIBRE` o `PROGRAMADA`, entre 1 y 4 jugadores activos, pausa no facturable y tarifa histórica congelada al abrir. Cada cambio de modalidad cierra el segmento anterior y abre uno nuevo sin recalcular el pasado. Al agotarse una sesión programada, el cálculo deja de crecer sin liberar la mesa. Una apertura solo puede cancelarse si no tiene consumos ni pagos.

Un dispatcher revisa las sesiones programadas activas, crea una sola alerta al entrar en el intervalo de 120 segundos y persiste automáticamente `AGOTADA` al llegar a cero. El aviso POS se conserva hasta que ADMIN o CAJERO lo reconoce. La mesa permanece ocupada y la cuenta continúa disponible para extensión, consumos o cobro.

Corregir un consumo exige motivo, lo retira de la cuenta y repone siempre su cantidad mediante un movimiento compensatorio en Kardex. Los consumos con unidades pagadas no se anulan y requieren el futuro flujo de reembolso ADMIN. Las mermas se implementarán como una operación separada.

### Cuenta y cobros

Antes de registrar cualquier cobro, el usuario debe tener un turno propio abierto:

- `GET /api/caja/turno-actual`
- `POST /api/caja/turnos`
- `GET /api/caja/turnos/:shiftId/reporte`
- `POST /api/caja/turnos/:shiftId/movimientos`
- `POST /api/caja/turnos/:shiftId/cerrar`

El fondo inicial se normaliza a cero cuando se omite. Los movimientos `EGRESO` y `RETIRO` exigen motivo y no pueden superar el efectivo esperado. El cierre conserva esperado, contado, diferencia y observación sin reescribir el arqueo. Su reporte separa cobros por tiempo/productos, egresos y retiros; el resultado neto es cobros validados menos `EGRESO`. Un `RETIRO` reduce el efectivo físico esperado, pero no se considera gasto.

- `GET /api/sesiones/:sessionId/cuenta`
- `PATCH /api/sesiones/:sessionId/cuenta/tiempo` con `version_cuenta`, `monto_tiempo_centavos` y motivo obligatorio cuando difiere del cálculo.
- `POST /api/sesiones/:sessionId/consumos` con JSON `{ "producto_id": "...", "cantidad": 1 }`
- `POST /api/sesiones/:sessionId/pagos/transferencia` con `Idempotency-Key: <UUID>` y multipart:
  - `pago`: JSON serializado según `paymentSchema` (`modo`, `numero_comprobante`, `version_cuenta`, `monto_esperado_centavos`, `verificado_visualmente`, `items` y `monto_tiempo_centavos`).
  - `comprobante`: JPEG, PNG o WebP. El servidor valida, limita y normaliza a JPEG.
- `GET /api/pagos/:paymentId/comprobante`: descarga protegida; no existe directorio estático.
- `POST /api/sesiones/:sessionId/pagos` con `Idempotency-Key: <UUID>` y multipart:
  - `pago`: JSON con `modo`, `version_cuenta`, `monto_esperado_centavos` y `asignaciones` por jugador.
  - Cada asignación separa `efectivo_centavos` y una porción opcional `transferencia` con monto, número único, verificación e índice de fotografía.
  - `comprobantes`: cero a ocho imágenes, una por cada transferencia y en el mismo orden de sus índices.
- `GET /api/pagos/metodos/:paymentId/comprobante`: evidencia protegida de una porción transferida.

Los importes se expresan en centavos. Los pagos se aplican primero al tiempo y luego a los productos pendientes sin volver a descontar inventario. Una sesión `ACTIVA` no se libera aunque un parcial cubra su saldo momentáneo. Una sesión ya detenida en `POR_COBRAR` se finaliza y libera automáticamente cuando cualquier último pago deja el saldo en cero.

La transferencia no usa estado pendiente ni reserva conceptos: el personal la verifica en la banca y la registra inmediatamente. El número de comprobante y la fotografía son obligatorios; el número no puede repetirse dentro del establecimiento. Después del `COMMIT`, el outbox emite `pago:exitoso` a los clientes autenticados vinculados con la sesión.

ADMIN y CAJERO pueden ajustar el importe de tiempo únicamente con la sesión detenida en `POR_COBRAR`. El sistema conserva los segundos reales, el importe calculado, el aplicado, la diferencia, el motivo, el responsable y la fecha; el ajuste no modifica segmentos históricos.

La publicación `cuenta:actualizada` usa un outbox PostgreSQL que se procesa después del commit y se emite por Socket.io a la sala aislada del establecimiento.

### Feed de publicaciones

- `GET /api/feed/publicaciones`: feed vigente para cualquier usuario autenticado del establecimiento.
- `POST /api/feed/publicaciones/:publicationId/preinscripcion`: registra de forma idempotente la preinscripción del CLIENTE autenticado.
- `DELETE /api/feed/publicaciones/:publicationId/preinscripcion`: cancela su preinscripción activa sin eliminar el historial.
- `GET /api/publicaciones`: administración para ADMIN/CAJERO, incluyendo programadas, expiradas y retiradas.
- `POST /api/publicaciones`: crea noticias, promociones o torneos mediante multipart (`publicacion` e `imagen` opcional).
- `PATCH /api/publicaciones/:publicationId`: edición con control de versión y reemplazo opcional de imagen.
- `POST /api/publicaciones/:publicationId/retirar`: retiro auditado, exclusivo de ADMIN y con motivo obligatorio.
- `GET /api/publicaciones/:publicationId/imagen`: imagen protegida y aislada por establecimiento.

Las publicaciones usan una vigencia inicial/final. El cliente solo recibe contenido `PUBLICADA` dentro de esa vigencia; las expiradas o retiradas se conservan para administración y auditoría. Los torneos vigentes admiten preinscripción de CLIENTES y publican en la misma tarjeta únicamente nombre, avatar y fecha de los participantes. ADMIN y CAJERO ven esa lista desde el POS. No existen todavía cupos, inscripción formal, llaves ni gestión competitiva. Cada alta, cancelación o cambio del feed genera `feed:actualizado` mediante el outbox.

### Chat global

- `GET /api/chat/mensajes`: historial de los últimos 90 días, aislado por establecimiento.
- `POST /api/chat/mensajes`: envío de texto para CLIENTES registrados, con límite de frecuencia.
- `POST /api/chat/mensajes/:messageId/reportar`: reporte idempotente con motivo.
- `GET /api/chat/reportes`: cola de moderación exclusiva de ADMIN.
- `PATCH /api/chat/mensajes/:messageId/fijar`: fija o desfija contenido.
- `POST /api/chat/mensajes/:messageId/retirar`: retiro auditado con motivo.
- `POST` y `DELETE /api/chat/usuarios/:userId/silenciar`: aplica o revoca silencios temporales.
- `POST /api/chat/reportes/:reportId/resolver`: atiende o descarta un reporte.

El chat no exige una mesa activa. Los mensajes y cambios de moderación se distribuyen mediante `chat:actualizado` y `chat:moderacion`. Solo ADMIN modera; CAJERO no puede fijar, retirar, silenciar ni resolver reportes. Los mensajes vencidos se eliminan después de 90 días, salvo que tengan un reporte pendiente. Este primer corte admite texto; las imágenes se incorporarán en el siguiente incremento.

### Notificaciones FCM

- `POST /api/notificaciones/dispositivos`: registra o renueva el token FCM Android del CLIENTE autenticado.
- `POST /api/notificaciones/dispositivos/desactivar`: desactiva el dispositivo al cerrar sesión.
- `GET /api/notificaciones/alertas-pos`: recupera alertas de tiempo aún no reconocidas por el personal.
- `POST /api/notificaciones/alertas-pos/:alertId/reconocer`: reconoce el aviso visual del POS.

La migración `013_notificaciones_tiempo.sql` separa alertas lógicas, dispositivos y entregas. Cada combinación alerta/dispositivo es única. Los envíos FCM ocurren después de confirmar la transacción PostgreSQL, registran el ID de mensaje, hasta cinco intentos y el error final. Los tokens rechazados por FCM se desactivan automáticamente. Configure `FIREBASE_PROJECT_ID` y una cuenta de servicio mediante `GOOGLE_APPLICATION_CREDENTIALS`; no almacene el JSON privado en el repositorio.

### Historiales

- `GET /api/historial/:tipo`: ADMIN y CAJERO; tipos `sesiones`, `cobros`, `consumos`, `inventario`, `caja` y `auditoria`.
- `GET /api/mi-historial/:tipo`: solo CLIENTE; tipos `sesiones`, `cobros` y `consumos` vinculados mediante `sesion_jugadores.usuario_id`.
- Filtros comunes: `desde`, `hasta`, `limite` (máximo 100) y `offset`.

Un CLIENTE no puede acceder a `/api/historial`, aunque manipule la URL o la interfaz. Su historial no incluye otros jugadores, caja, Kardex ni auditoría interna.

## Pruebas

`npm test --workspace backend`

Las pruebas de integración usan PGlite en memoria y Supertest; no modifican PostgreSQL local ni escriben comprobantes al disco.
