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
- Las tarjetas del feed se ocultan al llegar a `vigente_hasta`, incluso si ya estaban abiertas en el móvil. Se usa la hora del servidor, se actualiza al volver a primer plano y se resincroniza cada 30 segundos mientras el feed está abierto.
- ADMIN puede usar «Eliminar del feed» con confirmación desde cada publicación. Se reutiliza el retiro auditado: los clientes dejan de verla y el respaldo se consulta en «Mostrar historial (expiradas y eliminadas)» del POS. No se borran físicamente las preinscripciones ni la auditoría.
- Chat público por establecimiento con mensajes de texto en vivo, avatares, reportes y moderación exclusiva de ADMIN.
- Chat móvil con cabecera y barra de escritura fijas, lista virtualizada de burbujas cronológicas y adaptación al teclado. Los mensajes nuevos no interrumpen la lectura del historial; se ofrece «Ir al último mensaje».
- El módulo Chat del POS permite a ADMIN y CAJERO leer y escribir en la misma conversación en tiempo real que los clientes. La barra de escritura permanece fija; Enter envía y Shift + Enter agrega una línea. Se conservan la validación de hasta 1000 caracteres y el límite de 8 mensajes por minuto. ADMIN mantiene en exclusiva la vista de moderación con mensajes retirados, reportes, fijación y silencios.
- Apartado «Conectados» del POS, de solo lectura para ADMIN/CAJERO: nombre, avatar, hora de conexión y cantidad de conexiones por cliente, sin duplicar usuarios con varios dispositivos. Usa conexiones Socket.io autenticadas del establecimiento, no sesiones guardadas ni tokens FCM. Se actualiza al conectar/desconectar y verifica cada 15 segundos mientras el apartado está abierto; no confirma presencia física ni Wi-Fi local. La ruta `GET /api/clientes/conectados` no expone correos, tokens ni direcciones IP y no permite acceso a CLIENTE.
- Alertas de sesiones programadas al restar dos minutos: aviso persistente con sonido en el POS y entrega FCM a los dispositivos Android de clientes vinculados.
- Push móviles de consumos agregados/anulados, asignación personal de mesa, extensión/agotamiento de tiempo, cuenta lista para cobrar y pagos registrados.
- Push de nuevas noticias, promociones y torneos al entrar en vigencia, una sola vez por publicación y dispositivo, sin avisos masivos por ediciones o mensajes del chat.
- Endpoint `GET /api/mi-mesa` aislado por `usuario_id`; una cuenta CLIENTE nunca puede consultar la mesa de otro usuario.
- Autenticación móvil Firebase con correo verificado, recuperación y sesión backend rotatoria almacenada en SecureStore.
- Split Bill monetario por integrante, con importes libres o reparto equitativo.
- Catálogo/consumo/Kardex y corte de cobro anterior como base evolutiva.
- Identidad visual Cue Control sobre el tema Dark Luxury: logo completo en el acceso POS/móvil y la pre-factura digital; emblema compacto en la cabecera POS y las notificaciones. `pos-web/public/logo-full.png` y `mobile/assets/logo-full.png` conservan el nombre y las proporciones del diseño; los respectivos `logo.png` contienen el emblema sin texto para tamaños pequeños. Los recursos se incluyen localmente, sin depender de una URL externa.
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
   Si la sesión ya detenida tiene saldo cero (por redondeo de una sesión breve, ajuste auditado o pagos previos), ADMIN/CAJERO puede usar «Cerrar cuenta sin saldo». Exige confirmación, motivo y versión vigente; `POST /api/sesiones/:sessionId/cerrar-sin-saldo` comprueba el saldo real y finaliza/libera en una transacción auditada, sin crear pagos, alterar Kardex ni requerir turno de caja. Los reintentos no duplican el cierre ni liberan una mesa reabierta.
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

### Notificaciones móviles

Aplicar las migraciones con `npm run db:migrate` antes de iniciar la API. La migración `014_notificaciones_generales.sql` reutiliza la cola de entregas FCM existente; las publicaciones antiguas no se reenvían al desplegarla. Las publicaciones programadas se anuncian cuando son visibles y se omiten las retiradas o vencidas antes del envío.

Los avisos de mesa/consumos van a clientes vinculados; la asignación es personal y los pagos respetan el integrante o la cuenta general del cobro. El feed se anuncia a dispositivos activos de clientes del mismo establecimiento. El envío a Firebase ocurre después del `COMMIT`, con los reintentos y la desactivación de tokens inválidos existentes.

Android mantiene `tiempo-mesa-v2` para la alerta urgente de dos minutos y usa `avisos-v1` para los demás eventos. Tocar un aviso abre la mesa, pre-factura, novedades o historial según corresponda. Expo Go Android no recibe push remotas.

El bloqueo de Expo Go usa `isRunningInExpoGo()` y no `Constants.expoGoConfig`: el manifiesto de Metro también puede incluir esos metadatos en una development build. En Perfil → Notificaciones se muestra si el teléfono quedó registrado, si faltan permisos o si hubo un error; permite reintentar y abrir los ajustes de Android. La creación de canales omite `sound` para conservar el sonido predeterminado del sistema sin buscar un archivo nativo llamado `default`.

Con la app abierta, los avisos conocidos se presentan como tarjetas Dark Luxury con logo, iconos por evento, acentos dorados/verdes/rojos y acceso directo al detalle. Sustituyen el banner nativo; los pagos de Socket.io se integran en las mismas tarjetas y comparten con FCM la identidad del evento para no duplicarse. El modal de pago anterior queda solo como respaldo si el presentador todavía no está montado. La alerta de dos minutos conserva el sonido y permanece hasta cerrarla. Los avisos comunes se cierran a los nueve segundos, salvo cuando se usa lector de pantalla. La cola se limpia al pasar a segundo plano y se desmonta al cerrar sesión.

Al cambiar de cuenta en el mismo teléfono, el registro FCM y su baja se serializan para impedir que una operación de la identidad anterior reactive el dispositivo. El cierre móvil envía `token_notificacion` junto al `refresh_token` y desactiva ese dispositivo y sus avisos pendientes en una sola transacción, incluso si el JWT de acceso venció; no desactiva los otros teléfonos del cliente. Cada push lleva `destinatario_usuario_id` y `establecimiento_id`, que la app valida antes de mostrar o abrir el aviso; los pagos de Socket.io también se filtran por destinatario. El envío revalida la identidad de cada entrega antes de contactar FCM. Cerrar sesión no elimina deudas ni cambia la titularidad del historial.

### Campos y contraseñas

- El POS distingue cantidades enteras (mesas, stock, minutos y horas) de importes con hasta dos decimales. Los campos numéricos bloquean letras, signos, exponentes y pegados inválidos; los importes aceptan punto o coma y validan mínimos/máximos antes de enviar. Las conversiones monetarias no interpretan parcialmente textos como `12abc`.
- Correos, teléfonos, fechas, identificadores y longitudes de texto se validan según su uso. Los teléfonos conservan prefijo internacional y formato legible; nombres, productos y referencias bancarias no se restringen indebidamente a solo letras o números. La API rechaza tipos JSON incorrectos, fechas inexistentes y zonas horarias inválidas, y exige dígitos en los parámetros de paginación.
- El acceso del POS y de la app móvil incluye un ojo accesible para mostrar/ocultar la contraseña, sin modificar su contenido ni enviar el formulario. El POS también lo incluye en cambio y restablecimiento de claves. Las claves permanecen ocultas inicialmente y conservan los límites de 10 a 128 caracteres.

Fuera de la app, Android muestra su notificación nativa con colores por evento. `mobile/app.json` configura el icono monocromático propio (`notification-icon.png`), el logo grande y el canal general. **Estos cambios de recursos nativos requieren generar e instalar una APK nueva**; las tarjetas interiores y los colores enviados por FCM funcionan al recargar la development build existente. No se publican imágenes protegidas del feed ni credenciales para decorar los avisos.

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
