# App Billars

Plataforma multiestablecimiento para gestionar mesas de billar, tiempo de juego, consumos, inventario Kardex, cobros y experiencia móvil del cliente.

## Estado actual

Construcción formal iniciada desde F0/M01. Existe un corte vertical anterior de cobros que se está adaptando a los requisitos finales; no representa todavía un módulo cerrado para producción.

Implementado y probado actualmente:

- Base Git local en rama `main`.
- API Express con aislamiento por establecimiento y roles ADMIN/CAJERO.
- Login POS con correo/contraseña, access token corto, refresh `HttpOnly`, rotación, logout y cambio obligatorio de claves temporales.
- Gestión de cajeros por ADMIN: creación, activación/desactivación y restablecimiento de contraseña con revocación de sesiones.
- Actualización en tiempo real mediante Socket.io para mesas, cuentas, pagos e historiales del POS.
- Configuración del establecimiento y tarifa editable solo por ADMIN, con auditoría.
- Configuración de mesas: creación, activación y mantenimiento con protección de mesas ocupadas.
- Catálogo configurable: categorías, proveedores, productos, precios, costos y stock mínimo.
- Inventario Kardex: entradas con proveedor/costo/observación y ajustes físicos auditados.
- Operación de mesas con sesiones libres o programadas, jugadores activos y cronómetros en segundos.
- Pausas no facturables para ADMIN/CAJERO y aperturas retroactivas restringidas a ADMIN.
- Conversión `LIBRE ↔ PROGRAMADA` mediante segmentos históricos; cada tramo conserva modalidad, duración y tarifa.
- Cancelación auditada de aperturas erróneas por ADMIN/CAJERO, únicamente sin consumos ni pagos.
- Turnos de caja obligatorios por usuario, con fondo inicial, retiros/egresos, arqueo y cierre detallado.
- Todo nuevo pago queda vinculado al turno abierto del personal que lo registra.
- Cobros en `EFECTIVO`, `TRANSFERENCIA` o combinación de ambos, con desglose por integrante y evidencia bancaria independiente por transferencia.
- División equitativa de la cuenta entre jugadores desde el POS, conservando el centavo sobrante de forma determinista.
- Comandas desde la tarjeta de mesa con descuento atómico de stock y salida Kardex.
- Corrección auditada de consumos: retira de la cuenta y repone siempre el stock; las mermas usan un flujo separado.
- El tiempo programado se congela al agotarse y la mesa continúa ocupada hasta saldar la cuenta.
- Cálculo de tiempo exacto en segundos y redondeo monetario `half-up` al centavo.
- Total final editable para ADMIN/CAJERO: muestra tiempo más consumos, cobra exactamente el valor ingresado y audita el ajuste aplicado al tiempo con motivo y responsable.
- Historiales paginados de sesiones, cobros, consumos, inventario, caja y auditoría para ADMIN/CAJERO; Caja muestra ingresos, egresos, retiros, resultado neto y detalle de cada cierre.
- Contrato de historial móvil aislado: CLIENTE consulta sesiones, productos y cobros vinculados a su propio usuario, con factura detallada por jugador y método.
- Base móvil Expo/React Native para Android con “Mi mesa”, cronómetro, jugadores, pre-factura, historial, perfil y confirmación visible de pagos por Socket.io.
- Feed móvil de noticias, promociones y torneos administrado desde el POS, con imágenes protegidas, vigencia automática, preinscripción pública a torneos y actualización por Socket.io.
- Chat público por establecimiento con mensajes de texto en vivo, avatares, reportes y moderación exclusiva de ADMIN.
- Alertas de sesiones programadas al restar dos minutos: aviso persistente con sonido en el POS y entrega FCM a los dispositivos Android de clientes vinculados.
- Endpoint `GET /api/mi-mesa` aislado por `usuario_id`; una cuenta CLIENTE nunca puede consultar la mesa de otro usuario.
- Autenticación móvil Firebase con correo verificado, recuperación y sesión backend rotatoria almacenada en SecureStore.
- Split Bill monetario por integrante, con importes libres o reparto equitativo.
- Catálogo/consumo/Kardex y corte de cobro anterior como base evolutiva.
- Tema visual Dark Luxury y contrato reemplazable `pos-web/public/logo.png`.
- Pantallas React de mesas, configuración, catálogo/Kardex y corte inicial de cobros conectadas a la API.
- PostgreSQL 17 y Redis 8 disponibles localmente mediante Docker Compose.

## Aplicaciones

- `backend`: API REST, PostgreSQL, almacenamiento protegido de comprobantes y Socket.io.
- `pos-web`: panel React para operar mesas, administrar catálogo/configuración y gestionar cobros.
- `mobile`: aplicación Expo SDK 58 para clientes, preparada para autenticación Firebase y operación en tiempo real.
- `Contexto`: propuesta original, análisis integral y decisiones de diseño.

## Regla principal del cobro

1. El consumo descuenta inventario y crea Kardex cuando se agrega a la mesa.
2. El pago no descuenta inventario nuevamente.
3. Un pago parcial se distribuye automáticamente entre tiempo y productos pendientes, y puede asignarse a uno o varios integrantes.
4. Una sesión activa nunca se libera solo porque su saldo momentáneo llegue a cero; una sesión detenida en `POR_COBRAR` se finaliza automáticamente cuando el último pago cubre el saldo.
5. La mesa permanece ocupada mientras exista deuda.
6. Cada porción transferida se valida inmediatamente por ADMIN/CAJERO, exige número único y fotografía, y notifica “Pago exitoso” al cliente después del `COMMIT`.

## Desarrollo local

Requisitos previstos:

- Node.js 22 o superior.
- PostgreSQL 17 recomendado.
- Docker Desktop con PostgreSQL 17 y Redis 8.

Pasos generales:

```powershell
npm install
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
docker compose up -d
npm run db:migrate
npm run db:seed
npm run setup:admin --workspace backend
npm run dev:api
npm run dev:pos
```

Para preparar la aplicación móvil:

```powershell
npm --prefix mobile install
Copy-Item mobile/.env.example mobile/.env.local
npm run dev:mobile
```

Para continuar usando Expo Go sin módulos nativos: `npm run dev:mobile:go`. La development build Android usa el perfil `development` de `mobile/eas.json`.

En un teléfono físico, `EXPO_PUBLIC_API_URL` debe usar la IP LAN del equipo que ejecuta la API. En el emulador Android puede utilizar `http://10.0.2.2:3000`.

La contraseña de `backend/.env` dentro de `DATABASE_URL` debe coincidir con `POSTGRES_PASSWORD` de `.env`.

El bootstrap local crea únicamente el establecimiento `App Billars` y un ADMIN técnico. `setup:admin` asigna el correo y genera una contraseña temporal que debe cambiarse en el primer acceso. Las mesas, productos y transacciones se crean desde el POS; no se insertan datos demo.

No utilizar secretos de ejemplo. `JWT_SECRET` debe ser aleatorio y tener al menos 32 caracteres. Las credenciales y códigos QR reales no se guardan en el repositorio.

La app móvil no ofrece accesos ficticios. Firebase gestiona registro, verificación y recuperación por correo; Google Sign-In y notificaciones remotas requieren una development build Android por depender de código nativo. El backend usa Firebase Admin mediante `GOOGLE_APPLICATION_CREDENTIALS`; esa cuenta de servicio nunca debe copiarse a `mobile` ni guardarse en Git.

## Documentación

- `Contexto/Analisis integral y plan de implementacion.md`
- `Contexto/Diseno de cobro y validacion visual de transferencias.md`
- `Contexto/Estado de construccion - 2026-11-16.md`
- `Contexto/Propuesta de Desarrollo y Arquitectura de Software.md.pdf`

## Orden de implementación

1. Fundamentos técnicos.
2. Identidad, roles y branding.
3. Catálogo por local e inventario Kardex.
4. Mesas, jugadores, cronómetros y tarifas.
5. POS y comandas.
6. Pagos parciales, transferencias y caja.
7. Experiencia móvil y presencia local.
8. Noticias y chat.
9. Reportes, auditoría y administración.
10. Operación multiestablecimiento y producción.

Cada entrega debe integrar base de datos, API, interfaz, permisos, pruebas y documentación, conservando la funcionalidad de las fases anteriores.
