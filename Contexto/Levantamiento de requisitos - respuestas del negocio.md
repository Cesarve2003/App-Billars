# Levantamiento de requisitos — respuestas del negocio

Última actualización: 2026-11-13.
Estado: levantamiento general completado; base aprobada para iniciar construcción.

## Datos ya confirmados anteriormente

- Nombre comercial: **App Billars**.
- Logo: en etapa de diseño; usar identidad provisional reemplazable.
- Cada establecimiento administra bebidas, productos, precios y existencias diferentes.
- El cliente transfiere mediante QR externo y avisa al cajero; no llena formularios ni referencias.
- El cajero verifica en la banca, captura/adjunta comprobante y confirma el pago.
- Un pago parcial no detiene ni libera la mesa.
- La mesa se libera únicamente al finalizar y liquidar el 100 %.
- POS y clientes usarán una sola red Wi-Fi; la PC del POS estará siempre encendida.
- Marca/modelo y configuración de aislamiento del router: pendiente.

## Bloque 1 — Operación y tarifas

| Decisión | Respuesta confirmada |
|---|---|
| Lanzamiento inicial | Un local piloto |
| Administración entre locales | Un administrador independiente por local |
| Modelo de tarifa de tiempo | Tarifa única por establecimiento |
| Cálculo de tiempo | Tiempo exacto, considerando segundos; redondear solo el dinero |

### Consecuencias técnicas

- El modelo mantendrá `establecimiento_id` desde el inicio, aunque el piloto opere un solo local.
- No se implementará por defecto un administrador global con cambio de local; cualquier acceso cruzado requerirá una decisión futura.
- Cada local tendrá una tarifa vigente única y las sesiones conservarán una instantánea de la tarifa aplicada.
- Debe reemplazarse el cálculo provisional por minuto iniciado del corte actual. El servidor calculará con duración en segundos y una regla monetaria aún por confirmar.

## Pendiente por bloques

1. Comportamiento del cronómetro, pausas, retroactividad y jugadores.
2. Catálogo, inventario, proveedores y precios.
3. Pagos, caja, comprobantes, anulaciones e impuestos.
4. Usuarios, móvil, Wi-Fi, notificaciones y comunidad.
5. Reportes, infraestructura, privacidad, seguridad y alcance académico.

## Bloque 2 — Cronómetros y ocupación

| Decisión | Respuesta confirmada |
|---|---|
| Fin de tiempo programado | Detener el tiempo facturable y emitir alertas; mantener mesa ocupada hasta extensión o cierre |
| Pausas | ADMIN y CAJERO, con motivo obligatorio y auditoría |
| Inicio retroactivo | Solo ADMIN, dentro del turno operativo, con motivo obligatorio |
| Jugadores por mesa | De 1 a 4 jugadores |

### Consecuencias técnicas

- La sesión programada captura su hora de fin; al alcanzarla el importe se congela y no se libera la mesa automáticamente.
- Una extensión crea un evento auditado y una nueva hora de fin; debe rearmar la alerta de dos minutos.
- Las pausas necesitan intervalos persistidos, no editar silenciosamente `hora_inicio`.
- La regla de 2–4 jugadores del PDF y `AGENTS.md` queda reemplazada por decisión posterior del usuario: capacidad funcional de 1–4.
- El inicio retroactivo solo puede aplicarse por ADMIN y no debe preceder la apertura del turno de caja; toda modificación conserva valor anterior, nuevo y motivo.

## Bloque 3 — Catálogo e inventario

| Decisión | Respuesta confirmada |
|---|---|
| Gestión de catálogo, precios y costos | Solo ADMIN |
| Venta sin existencias | Bloquear; stock nunca negativo |
| Unidad de inventario | Unidades enteras |
| Valoración/costo | Costo de referencia manual mantenido por ADMIN |
| Proveedores | Catálogo básico con nombre/contacto y vínculo a entradas |
| Categorías | Configurables por cada local |
| SKU/código de barras | No requerido inicialmente; búsqueda por nombre |
| Lotes y caducidad | Fuera de la primera versión |
| Diferencias de conteo | Ajuste de ADMIN con motivo y auditoría |

### Consecuencias técnicas

- CAJERO puede consultar y vender productos activos, pero no crear productos ni modificar precios/costos.
- Las salidas usan bloqueo transaccional para impedir que ventas simultáneas dejen stock negativo.
- Cantidad y saldos Kardex se almacenan como enteros.
- Cada entrada conserva su costo unitario histórico; `productos.costo_referencia` se cambia explícitamente y con auditoría, sin recalcular promedio automático.
- La entrada exige proveedor seleccionado, fecha, cantidad, costo y observaciones obligatorias.
- No se diseñarán tablas de lotes/vencimientos en v1; una ampliación futura deberá migrar stock agregado a lotes.

## Bloque 4 — Métodos de pago y caja

| Decisión | Respuesta confirmada |
|---|---|
| Métodos v1 | Efectivo y transferencia |
| Transferencia | Debe mostrarse al personal, registrar número de comprobante y aprobarse por ADMIN o CAJERO |
| Notificación al cliente | Mostrar “Pago exitoso” en tiempo real después de la aprobación |
| Pago mixto | Permitido: efectivo + transferencia en una misma liquidación |
| Split Bill del tiempo | Monto monetario libre asignado por jugador |
| Turno de caja | Obligatorio antes de cualquier cobro |
| Comprobante al cliente | Recibo digital con logo y desglose; no implica factura SRI |
| Registro de transferencia | Inmediato desde el POS después de la verificación visual del cajero |
| Número de comprobante | Obligatorio y único dentro del establecimiento |
| Imagen de evidencia | Obligatoria |
| Autorización de transferencia | ADMIN y CAJERO registran con el mismo nivel |
| Notificación móvil | “Pago exitoso” únicamente después de confirmar la transacción |

### Consecuencias técnicas

- No se crean transferencias pendientes ni reservas de conceptos: el cajero verifica la acreditación, ingresa el número y la foto, y el pago se registra como `VALIDADO` en una sola operación.
- El número de comprobante lo registra el personal, es obligatorio y no puede reutilizarse dentro del establecimiento.
- El backend emite `pago:exitoso` al móvil autorizado después del `COMMIT`; el mensaje nunca se muestra antes de confirmar PostgreSQL.
- La selección Split Bill del tiempo se modelará como cargo monetario imputado, no necesariamente como intervalo de minutos/segundos.
- Si la cuenta cambió antes de confirmar, el servidor rechaza el cobro y obliga a actualizarla; no mantiene bloqueos temporales.
- Cada pago exige turno abierto, incluido transferencia, para conservar trazabilidad por cajero.
- La fotografía, número de comprobante, verificador, fecha y auditoría son obligatorios.
- El cliente no crea solicitudes ni introduce referencias; el POS registra el pago y sincroniza el resultado con el cliente asociado a la sesión.

## Bloque 5 — Operación de caja

| Decisión | Respuesta confirmada |
|---|---|
| Fondo inicial | Opcional al abrir turno |
| Cierre/arqueo | CAJERO cuenta y cierra; ADMIN revisa diferencias |
| Egresos/retiros | Permitidos con motivo y auditoría |
| Anulación/reembolso | Solo ADMIN, con motivo y movimiento inverso |
| Descuentos | Solo ADMIN, con motivo y auditoría |

### Consecuencias técnicas

- Ningún usuario puede tener dos turnos abiertos simultáneos en el mismo establecimiento.
- La apertura admite monto inicial cero o declarado; la omisión se normaliza explícitamente a cero para poder calcular el esperado.
- El cierre conserva efectivo esperado, contado, diferencia y observación; la revisión de ADMIN no reescribe los valores declarados.
- Egresos, retiros, reembolsos y descuentos son registros inmutables/compensatorios, no eliminaciones de pagos históricos.

## Bloque 6 — Impuestos, recibos y retención

| Decisión | Respuesta confirmada |
|---|---|
| IVA/impuestos | Precio final configurado; no desglosar IVA en v1 |
| Servicio/propina | No incluidos inicialmente |
| Facturación SRI | No; emitir recibo interno digital |
| Evidencias de transferencia | Conservar seis meses |
| Acceso del cliente | Después de “Pago exitoso”, botón para ver recibo y disponibilidad en historial |

### Consecuencias técnicas

- La UI y documentos deben usar la denominación **recibo** o **comprobante interno**, no “factura electrónica”, mientras no exista autorización SRI.
- El recibo se genera solo con pagos validados y debe reflejar efectivo/transferencia en pagos mixtos.
- La política de seis meses exige job de retención, registro de eliminación y respaldo coherente; el número y metadatos financieros pueden requerir conservarse más que la imagen, pendiente de política legal final.

## Bloque 7 — Identidad del cliente

| Decisión | Respuesta confirmada |
|---|---|
| Métodos de acceso | Google OAuth y correo/contraseña |
| Datos obligatorios | Nombre y correo; teléfono y alias opcionales |
| Invitado sin aplicación | Alias temporal únicamente |
| Cuenta en futuros locales | Una cuenta global reutilizable; datos operativos aislados por local |
| Registro legal | Aceptación versionada de términos y política de privacidad |

### Consecuencias técnicas

- La identidad de usuario es global, mientras roles del personal, presencia, sesiones y permisos se relacionan con cada establecimiento.
- Un invitado usa un identificador propio de participante con `usuario_id` nulo; no se crea una cuenta falsa.
- Guardar versión, fecha, IP y tipo de consentimiento aceptado; permitir publicar nuevas versiones.
- Correo/contraseña requiere verificación de correo, recuperación, hash seguro y revocación de sesiones.

## Bloque 8 — Acceso del personal y sesiones

| Decisión | Respuesta confirmada |
|---|---|
| Login POS | Correo y contraseña; sin registro público |
| Gestión de cajeros | Solo ADMIN crea, desactiva y restablece cuentas |
| 2FA | No en la primera versión |
| Cierre por inactividad | No cerrar automáticamente |
| Avatar cliente | Puede cargar/cambiar imagen manualmente, además de Google |

### Consecuencias técnicas

- “No cerrar por inactividad” se implementará con renovación segura de sesión, no con JWT de acceso sin expiración.
- Logout, cambio de contraseña, desactivación y detección de reutilización revocan refresh tokens.
- El POS debe permitir bloqueo manual rápido y mostrar claramente el cajero activo para evitar operaciones atribuidas a otra persona.
- Avatares manuales requieren validación/normalización de imagen, límites, almacenamiento y capacidad de moderación por ADMIN.
- El POS usa access token corto solo en memoria y refresh token opaco en cookie `HttpOnly`; la renovación automática evita cierres por inactividad sin crear JWT permanentes.
- ADMIN crea, desactiva y restablece cajeros; cada clave temporal exige cambio antes de operar y la desactivación/reconfiguración revoca sesiones refresh.
- El POS mantiene una conexión Socket.io autenticada y recarga desde PostgreSQL los datos canónicos al recibir eventos; el evento no reemplaza a la base como autoridad.
- Las actualizaciones de mesas, cuentas y pagos se persisten en outbox dentro de la transacción y se emiten únicamente después del `COMMIT`.
- La aplicación móvil usa Expo Router, mantiene el access token solo en memoria y reserva SecureStore para la futura credencial de renovación emitida por el proveedor real.
- `GET /api/mi-mesa` resuelve la sesión desde `sesion_jugadores.usuario_id`; el cliente no envía ni elige un ID de sesión para consultar cuentas ajenas.
- Firebase autentica la identidad del cliente; el backend verifica el ID token, exige correo verificado y emite su propio access token corto y refresh token rotatorio almacenado por la app en SecureStore.

## Bloque 9 — Aplicación móvil

| Decisión | Respuesta confirmada |
|---|---|
| Prioridad | Android primero |
| Distribución | APK de piloto; Google Play después de validar |
| Push | Tiempo, pagos aprobados/rechazados y noticias |
| Sin conexión | Último estado en solo lectura con aviso de desactualización |
| Dispositivo de prueba | Teléfono Android físico disponible |

### Consecuencias técnicas

- El piloto no se bloqueará por publicación en tienda; se generará un APK firmado de prueba.
- FCM, permisos, cámara y Wi-Fi se validarán en el dispositivo físico, no solo en emulador/Expo Go.
- La caché móvil debe mostrar la hora de última sincronización y nunca presentar datos almacenados como estado actual.
- La preparación para Google Play incluirá identificador definitivo, firma protegida, política de privacidad y formulario de seguridad de datos.

## Bloque 10 — Presencia y continuidad de red

| Decisión | Respuesta confirmada |
|---|---|
| Detección de presencia | Automática al abrir la app y botón manual |
| Caducidad | 90 segundos sin latido |
| Alternativa | QR de respaldo; asignación siempre confirmada por cajero |
| Servicio local | Inicio manual en la PC del POS |
| Caída de Internet | El POS completo debe continuar operando localmente y sincronizar después |

### Consecuencias técnicas

- Se requiere componente local en la PC del POS, no solo backend cloud. Debe autenticar pruebas de LAN y exponer salud/estado visible.
- La operación offline completa exige cola durable, identificadores globales, idempotencia, resolución de conflictos y sincronización auditada.
- PostgreSQL local será fuente operativa durante la caída; debe definirse si nube o local será autoridad al reconectar.
- La app móvil podrá usar la LAN para presencia/estado si se diseña descubrimiento seguro; fuera del local utilizará nube.
- Si el cajero no puede verificar la acreditación bancaria, la transferencia no se registra todavía; no se crea un estado pendiente. Efectivo y operaciones locales sí pueden continuar.
- El inicio manual debe incluir un indicador claro y advertir al cajero si el servicio local no está activo.

## Bloque 11 — Noticias y chat

| Decisión | Respuesta confirmada |
|---|---|
| Ámbito del chat | Sala independiente por establecimiento |
| Publicar noticias/torneos | ADMIN y CAJERO |
| Contenido de publicaciones | Texto e imagen, con tipo y vigencia |
| Moderación | Solo ADMIN elimina/fija y silencia usuarios |
| Retención del chat | 90 días |
| Acceso al chat | Clientes registrados; no requiere presencia actual |
| Mensajes | Texto e imágenes |
| Reportes de usuarios | Sí, con motivo y cola de moderación |
| Torneos v1 | Solo publicaciones; sin inscripciones ni llaves |

### Consecuencias técnicas

- Sockets, historial, sanciones y noticias se filtran por establecimiento.
- Publicar/editar registra autor; moderar registra ADMIN, motivo y valores anteriores.
- La imagen se valida y almacena separada del contenido; las noticias expiradas dejan de mostrarse sin borrarse inmediatamente.
- Un job purga o anonimiza mensajes al cumplir 90 días, respetando reportes/moderación pendientes.
- Imágenes del chat requieren límites, normalización, moderación, retención coordinada y bloqueo de contenido no permitido.

## Bloque 12 — Reportes y respaldo

| Decisión | Respuesta confirmada |
|---|---|
| Reportes prioritarios | Ventas, caja e inventario/Kardex |
| Visibilidad CAJERO | Solo datos de su turno |
| Visibilidad ADMIN | Todo el establecimiento |
| Exportaciones | CSV y PDF |
| Cierre diario | No inicialmente; usar cierres de turno |
| Respaldo | Diario, con restauración periódica de prueba |

### Consecuencias técnicas

- Ingresos se reconocen al validar pago, no al crear solicitud pendiente.
- CSV utilizará codificación compatible con Excel, zona horaria local y dinero decimal/centavos.
- PDF incorpora branding y filtros aplicados.
- No habrá entidad de cierre diario en v1; los reportes se reconstruyen desde transacciones y turnos inmutables.
- El respaldo no se considera válido hasta comprobar una restauración en ambiente separado.

## Bloque 13 — Dimensionamiento del piloto

| Decisión | Respuesta confirmada |
|---|---|
| Mesas | Cantidad configurable; no codificar un máximo operativo fijo |
| Productos/bebidas | Los necesarios; catálogo dinámico y paginado |
| Clientes móviles simultáneos | Hasta 25 en el piloto |
| Personal simultáneo | Un operador por turno |
| Horario | Puede cruzar medianoche |

### Consecuencias técnicas

- Mesas y productos se crean desde configuración, con validaciones y paginación; ningún arreglo fijo en frontend.
- La prueba piloto cubrirá al menos 25 sockets/clientes y se dejará margen superior para crecimiento.
- Turnos, reportes y fechas usan `America/Guayaquil`; agrupar por fecha calendario no puede cortar un turno abierto a medianoche.

## Bloque 14 — Infraestructura y autoridad de datos

| Decisión | Respuesta confirmada |
|---|---|
| Presupuesto nube | Costo mínimo durante piloto |
| Dominio | Comprar después; usar URL temporal de staging |
| Fuente operativa principal | PostgreSQL en PC local; replicar/sincronizar hacia nube |
| Imágenes cloud | Supabase Storage |
| Internet | Normalmente estable; tolerar cortes |

### Consecuencias técnicas

- Se adopta arquitectura local-first: la PC confirma operaciones financieras/inventario y publica cambios a nube cuando hay conexión.
- La nube proporciona acceso remoto/móvil e imágenes, pero no debe sobrescribir silenciosamente transacciones locales confirmadas.
- La sincronización usa UUID, outbox/inbox, versiones, idempotencia y estados de conflicto; no es una copia ingenua bidireccional.
- Las imágenes pueden guardarse temporalmente cifradas/protegidas localmente y subirse a Supabase al recuperar Internet.
- El piloto puede usar URL temporal; HTTPS sigue siendo obligatorio para servicios remotos.

## Bloque 15 — Operación remota y continuidad

| Decisión | Respuesta confirmada |
|---|---|
| ADMIN remoto | Consulta y gestión desde fuera de la LAN |
| PC local apagada | Chat sigue en nube; mostrar estado abierto/cerrado; clientes pueden dejar preguntas para ADMIN |
| Respaldo local | Diario, cifrado y enviado automáticamente a nube |
| Pérdida máxima aceptable | Hasta 24 horas |
| Actualizaciones POS | Automáticas con confirmación antes de aplicar/reiniciar |

### Consecuencias técnicas

- Chat/noticias/consultas al administrador son servicios cloud y no dependen de la PC local encendida.
- El estado abierto/cerrado necesita horario configurable y posible anulación manual; detalle pendiente.
- La gestión remota que afecte catálogo/configuración debe sincronizar con la autoridad local y mostrar estado pendiente si la PC está desconectada.
- Respaldos diarios cumplen el RPO declarado de 24 horas; la sincronización frecuente puede reducirlo sin prometer cero pérdida.
- Actualizaciones firmadas, descargadas en segundo plano y aplicadas solo tras confirmación; debe existir rollback.

## Bloque 16 — Atención al cliente y estado del local

| Decisión | Respuesta confirmada |
|---|---|
| Consultas al administrador | Bandeja privada cliente–establecimiento |
| Avisos al ADMIN | Push y contador/bandeja de pendientes |
| Estado abierto/cerrado | Cambio manual por personal autorizado |
| ADMIN remoto con PC offline | Puede configurar; cambios quedan pendientes de sincronización |
| Chat público | Disponible 24 horas, incluso con local cerrado |

### Consecuencias técnicas

- La bandeja privada es distinta del chat público; cada conversación pertenece a cliente y establecimiento.
- El estado manual debe registrar quién, cuándo y desde qué estado cambió; la UI advertirá si quedó desactualizado por olvido.
- Los comandos remotos usan cola con estado `PENDIENTE`, `APLICADO`, `RECHAZADO` o `CONFLICTO`; no se presentan como aplicados antes del acuse local.
- Moderación, rate limit y reportes permanecen activos fuera del horario del local.

## Bloque 17 — Configuración comercial e identidad visual

| Decisión | Respuesta confirmada |
|---|---|
| Cuentas/QR de transferencia | Varios configurables por establecimiento |
| Datos comerciales | Nombre, dirección, teléfono, correo, logo y redes |
| Moneda y zona horaria | Configurables por establecimiento |
| Idioma v1 | Español |
| Diseño | Dark Luxury / Premium Billiards Dashboard, estilo elegante oscuro |

### Especificación visual aprobada

| Elemento | Color |
|---|---|
| Fondo principal | `#0B0B0D` |
| Barra lateral | `#111214` |
| Tarjetas | `#17191D` |
| Dorado principal | `#F5C451` |
| Dorado secundario | `#C99A32` |
| Texto principal | `#F5F5F5` |
| Texto secundario | `#A1A1AA` |
| Estado en juego | `#00E676` |
| Estado disponible | `#00BFFF` |
| Estado reservado | `#B84DFF` (preparado visualmente; reservas no son función v1 confirmada) |
| Bordes | `#3B3425` |

### Reglas visuales

- Sidebar oscuro, selección dorada, perfil inferior y navegación solo de módulos existentes.
- Encabezados con jerarquía clara y decoración de billar que no afecte legibilidad.
- Tarjetas, formularios, tablas, modales, botones y estados consistentes y responsive.
- Transiciones discretas de 150–250 ms; sin exceso de brillos/animaciones.
- No alterar lógica, API, datos, arquitectura o requisitos al aplicar el tema.
- Falta recibir la imagen de referencia citada por el usuario; la descripción y paleta quedan aprobadas mientras tanto.

### Consecuencias técnicas

- Configuración del establecimiento relaciona múltiples cuentas de pago activables/desactivables; el recibo identifica el método usado.
- Dinero y fechas se interpretan usando moneda/zona del local, con valores iniciales propuestos USD y `America/Guayaquil` para el piloto.
- Textos se centralizan para permitir internacionalización futura aunque v1 sea español.

## Bloque 18 — Restricciones del proyecto

| Decisión | Respuesta confirmada |
|---|---|
| Plazo objetivo | Tres semanas desde 2026-11-13; fecha aproximada 2026-12-04 |
| Equipo | Un desarrollador con apoyo de IA |
| Entregable académico | Software y demostración |
| Repositorio | GitHub privado |
| Aceptación | El usuario valida cada módulo |

### Evaluación de viabilidad

El alcance completo incluye local-first, sincronización cloud, POS offline, inventario, cronómetros exactos, caja, Split Bill, móvil, FCM, presencia LAN, chat cloud, noticias, reportes y producción. No es razonable prometer todo como 100 % productivo en tres semanas con un desarrollador. Debe aprobarse un corte vertical de demo/MVP para el plazo y continuar las fases restantes después, manteniendo el criterio de cierre funcional por módulo.

### Objetivo solicitado pese al riesgo

- El usuario solicita intentar el alcance completo en tres semanas de trabajo continuo.
- Flujos principales con datos locales reales, no prototipos visuales ni mocks internos.
- Revisión diaria.
- Demostración en esta PC y teléfono Android de prueba.
- El agente debe informar con transparencia estado, pruebas, bloqueos y riesgos; no declarar completo lo que no lo esté ni prometer certeza irreal.

## Bloque 19 — Operación de mesas y comandas

| Decisión | Respuesta confirmada |
|---|---|
| Jugadores durante sesión | Agregar/retirar con historial; máximo 4 activos |
| Cambio de mesa | ADMIN y CAJERO pueden trasladar a mesa disponible |
| Mantenimiento | Solo ADMIN, con motivo |
| Consumos | Cuenta general de mesa, sin propietario obligatorio |
| Reservas | Fuera de v1 |

### Consecuencias técnicas

- Participaciones conservan `entrada_en`/`salida_en`; la capacidad valida jugadores activos, no total histórico.
- El traslado bloquea ambas mesas y registra origen, destino, responsable y motivo para evitar dos sesiones activas.
- Una mesa en mantenimiento no admite apertura/traslado; volver a disponible también queda auditado.
- Split Bill selecciona unidades de consumos generales para pagarlas; no depende de asignación previa a jugador.
- No implementar estado funcional `RESERVADA` aunque exista un color preparado en el sistema visual.

## Bloque 20 — Cambios de tiempo y alertas

| Decisión | Respuesta confirmada |
|---|---|
| Extensión programada | ADMIN y CAJERO, antes o después de cero, auditada |
| Cambio libre/programado | ADMIN y CAJERO, conservando historial y cálculo |
| Unión de mesas/cuentas | Fuera de v1 |
| Alerta de dos minutos | Visual/sonora en PC POS y push FCM a jugadores |

### Consecuencias técnicas

- Cada extensión/reconversión crea evento con valores antes/después y rearma alertas sin duplicarlas.
- Cambiar modalidad no reescribe el pasado: el cálculo conserva segmentos con tarifa/duración aplicadas.
- El audio web requiere activación previa del navegador; siempre habrá alerta visual persistente de respaldo.

## Bloque 21 — Privacidad y retención

| Decisión | Respuesta confirmada |
|---|---|
| Eliminación de cuenta | Disponible en app; anonimizar transacciones necesarias |
| Portabilidad | Cliente descarga perfil, sesiones, historial y recibos propios |
| Pagos/caja/Kardex | Conservar cinco años |
| Auditoría sensible | Conservar cinco años |
| Historial operativo en POS | ADMIN y CAJERO pueden consultar todos los registros del establecimiento |
| Historial en app cliente | Solo sesiones, cobros y recibos vinculados al propio usuario |

### Consecuencias técnicas

- La imagen obligatoria de transferencia se purga a los seis meses; número, importe, responsable y demás metadatos financieros permanecen cinco años.
- Anonimizar desvincula nombre, correo, teléfono, avatar y tokens; no borra movimientos financieros ni rompe integridad referencial.
- Exportación autenticada, temporal y protegida; registrar quién la solicitó/generó.
- ADMIN y CAJERO pueden navegar el historial operativo completo desde el POS, incluidos comprobantes protegidos.
- CLIENTE usa un endpoint personal separado; el servidor exige su vínculo con `sesion_jugadores.usuario_id` y nunca confía en un identificador enviado por la app para decidir la propiedad.

## Bloque 22 — Dispositivos y servicios externos

| Decisión | Respuesta confirmada |
|---|---|
| Recibo | Solo digital; sin impresora térmica v1 |
| POS | PC y tablets, responsive |
| Navegadores | Chrome y Edge actuales |
| Cuentas existentes | Google y GitHub |
| Email/auth administrado | Supabase Auth |

### Consecuencias técnicas

- No implementar integración de hardware de impresión; PDF puede imprimirse mediante navegador si el usuario lo desea, sin soporte específico.
- E2E web se ejecuta al menos en Chromium/Chrome y Edge; diseño táctil para tablet.
- Crear proyectos separados de desarrollo/producción en Supabase y Firebase; secretos solo en variables/gestor de secretos.
- Google disponible no implica OAuth/FCM configurados: faltan clientes OAuth, proyecto Firebase, SHA de Android y políticas.

## Bloque 23 — Vigencia de precios y alertas

| Decisión | Respuesta confirmada |
|---|---|
| Stock mínimo | Configurable individualmente por producto |
| Vigencia de precios/tarifa | Inmediata para nuevas operaciones; conservar snapshots existentes |
| Cortesías | Solo ADMIN, con motivo y auditoría |
| Stock bajo | Dashboard y push al ADMIN |

### Consecuencias técnicas

- Una sesión captura tarifa vigente al abrir; un consumo captura precio al agregarse.
- Cambios no recalculan cuentas abiertas ni historial.
- Cortesía no se logra editando precio histórico: genera autorización/descuento explícito y la salida Kardex normal.
- Alertas de stock deben deduplicarse y rearmarse después de una entrada que supere el umbral.

## Bloque 24 — Carga inicial y activos pendientes

| Decisión | Respuesta confirmada |
|---|---|
| Datos iniciales | Carga manual por ADMIN; no importar archivo/sistema |
| Datos demo | No mezclar con el piloto; solo fixtures aislados de pruebas |
| QR bancarios reales | Disponibles más adelante |
| Logo | Continuar con referencia fija `logo.png`; reemplazar archivo después |

### Consecuencias técnicas

- Flujo de configuración inicial guía creación de local, mesas, tarifa, categorías, productos, proveedores y cuentas bancarias.
- Seeds de desarrollo/pruebas nunca se ejecutan en producción sin confirmación explícita.
- Definir un activo central `logo.png` y fallback visual; POS, móvil y recibo consumen la misma configuración lógica aunque su empaquetado copie el archivo.

## Bloque 25 — Cálculo exacto y correcciones de sesión

| Decisión | Respuesta confirmada |
|---|---|
| Precisión | Segundos facturables exactos |
| Redondeo monetario | Centavo más cercano, mitad hacia arriba |
| Total final a cobrar | ADMIN y CAJERO ven por defecto tiempo más consumos y pueden ingresar el total exacto a cobrar, con motivo obligatorio cuando difiera |
| Cobro mínimo | No existe |
| Apertura errónea | ADMIN y CAJERO pueden cancelar con motivo/auditoría |
| Pausa | Intervalo no facturable; ADMIN o CAJERO inicia/finaliza |

### Fórmula aprobada

`importe = redondear_half_up(tarifa_hora × segundos_facturables / 3600, 2 decimales)`.

Los cálculos usarán enteros/unidades decimales seguras, nunca `float` binario para persistencia financiera. Pausas y segmentos se conservan para reconstruir el total.

El total manual no sustituye ni altera el cálculo técnico: se conservan los segundos reales, el importe calculado original, el importe aplicado al tiempo, su diferencia, motivo, responsable y fecha. El valor ingresado representa toda la cuenta pendiente; los consumos se incluyen una sola vez y el sistema deriva internamente la porción de tiempo. Solo puede ajustarse después de detener la sesión en estado `POR_COBRAR` y nunca por debajo de los consumos pendientes ni del importe de tiempo ya pagado.

## Bloque 26 — Casos límite de cobro

| Decisión | Respuesta confirmada |
|---|---|
| Efectivo recibido/cambio | Registrar solo importe aplicado; cambio fuera del sistema |
| Transferencia | Validación y registro inmediatos después de la comprobación visual |
| Reservas/caducidad | No se utilizan |
| Transferencia excedida | Aplicar hasta liquidar cuenta y registrar diferencia |
| Rechazo | Catálogo de motivos más comentario |

### Consecuencias técnicas

- El servidor bloquea y revalida la cuenta al confirmar; si cambió, responde conflicto sin aplicar el pago.
- El índice único del número de comprobante y la idempotencia impiden registrar dos veces una misma transferencia.
- El evento móvil se persiste en outbox dentro de la transacción y se entrega después del `COMMIT`.
- El excedente se registra como diferencia de pago y requiere resolución operativa; no crea saldo a favor futuro sin autorización adicional.
- El recibo de efectivo muestra monto aplicado, no afirma cambio calculado por el sistema.

## Bloque 27 — Comandas y anulaciones

| Decisión | Respuesta confirmada |
|---|---|
| Registrar consumos | ADMIN y CAJERO desde POS |
| Corregir consumo agregado por error | ADMIN y CAJERO, motivo obligatorio y reposición automática |
| Merma por producto entregado/consumido | Flujo separado de la corrección de comanda |
| Observación de consumo | Opcional y breve |
| Pedidos móviles | Fuera de v1 |

### Consecuencias técnicas

- Corregir una bebida agregada por error siempre la retira de la cuenta y crea un movimiento compensatorio que repone stock; no se presenta un selector de reposición.
- Una bebida entregada, consumida o derramada se registrará mediante un flujo de merma separado y no mediante el botón de corrección.
- Ítems pagados no se anulan como comanda: requieren reembolso autorizado por ADMIN.
- La app cliente es de consulta de cuenta, no canal de pedidos en v1.

## Bloque 28 — Android y distribución

| Decisión | Respuesta confirmada |
|---|---|
| Package ID | `com.appbillars.mobile` |
| Android mínimo | Android 9+ |
| Actualizaciones piloto | Aviso dentro de app y descarga aprobada |
| Google Play Console | No disponible todavía; APK primero |

### Consecuencias técnicas

- El identificador no debe cambiar tras publicar; configurar variantes development/production sin alterar el paquete final.
- La firma Android se guarda fuera del repositorio y con respaldo protegido.
- Actualización fuera de Play requiere HTTPS, hash/firma y confirmación del usuario; no instalar silenciosamente.

## Bloque 29 — Observabilidad, accesibilidad y soporte

| Decisión | Respuesta confirmada |
|---|---|
| Reporte de errores | Servicio tipo Sentry, anonimizado y sin contenido sensible |
| Analítica | Solo métricas operativas; sin publicidad/rastreo comercial |
| Accesibilidad | Básica: contraste, foco, teclado, lectores y texto escalable |
| Soporte | Bandeja privada cliente–administrador |

### Consecuencias técnicas

- Aplicar filtros/redacción antes de telemetría: nunca comprobantes, referencias bancarias, tokens, chats, correos completos o contraseñas.
- Métricas operativas derivan de transacciones y eventos del negocio; no crear perfiles publicitarios.
- El tema oscuro debe cumplir contraste y no depender solo del color para estados.

## Bloque 30 — Autenticación y sincronización offline

| Decisión | Respuesta confirmada |
|---|---|
| Login POS sin Internet | Permitido para personal previamente sincronizado |
| App en LAN sin Internet | Mesa/cuenta en vivo mediante servicio local autenticado |
| Registro de clientes offline | No; usar invitado temporal |
| Estado de red/sync | Siempre visible en POS |
| Conflictos local–nube | Resolución manual por ADMIN |

### Consecuencias técnicas

- Guardar verificadores/credenciales offline de forma segura y con caducidad/revocación sincronizada; nunca contraseña reversible.
- LAN usa TLS o prueba firmada y autorización de sesión; estar en Wi-Fi no concede acceso por sí solo.
- Indicador muestra último sync, número de operaciones pendientes y acciones ante error.
- Pantalla de conflictos compara origen, fecha, autor y valores; decisión queda auditada.

## Bloque 31 — Servicios cloud y repositorio

| Decisión | Respuesta confirmada |
|---|---|
| Plataforma cloud de datos | Supabase: Auth, PostgreSQL y Storage |
| API Node.js remota | Render |
| Términos/privacidad | Preparar borradores para revisión posterior |
| Repositorio privado | `app-billars` en GitHub |
| Entornos cloud piloto | Un proyecto único |

### Consecuencias técnicas

- Pruebas y seeds demo se ejecutan solo en DB efímera/local; nunca contaminar el único proyecto Supabase del piloto.
- Separar configuraciones por entorno aunque compartan proyecto cloud; mínimo privilegio y secretos fuera del repositorio.
- Render puede suspender instancias de bajo costo; medir latencia de arranque antes de la demo.
- Los borradores legales no sustituyen revisión profesional y deben identificar al responsable real del tratamiento.

## Bloque 32 — Entrega de datos y activos reales

| Decisión | Respuesta confirmada |
|---|---|
| Carga de mesas/productos/stock | El usuario los ingresa desde Configuración/onboarding |
| Dirección/teléfono/correo/redes | Se proporcionarán más adelante; campos configurables |
| Responsable provisional legal | App Billars |
| Datos del router | Se conseguirán durante el desarrollo |
| Logo/referencia visual | El usuario los entregará al agente para ubicarlos correctamente |

### Consecuencias técnicas

- Configuración inicial debe ser utilizable sin scripts ni acceso directo a PostgreSQL.
- Mantener marcadores claros para datos comerciales y activos pendientes; no inventar información real.
- Cuando se reciba el logo, guardar fuente en `Contexto/Assets` y colocar/copiar `logo.png` en los destinos de POS, móvil y recibos según el pipeline.
- La aceptación de presencia Wi-Fi queda condicionada a probar el router real durante desarrollo.

## Estado del levantamiento

Los 32 bloques de preguntas generales están respondidos. El siguiente paso es consolidar una especificación aprobable, señalar contradicciones con PDF/AGENTS/prototipo y solicitar una sola validación global. Los valores operativos reales (tarifa, mesas, productos, QR, contactos, logo y router) se ingresarán o entregarán más adelante y no requieren nuevos bloques de requisitos.

## Confirmación transversal posterior — Configuración administrativa

El usuario confirmó que toda la operación comercial debe ser configurable por ADMIN desde la interfaz, sin editar código o PostgreSQL. Incluye como mínimo:

- Datos, estado abierto/cerrado, moneda, zona horaria, logo y contactos del establecimiento.
- Cantidad, número/nombre y estado de mesas.
- Tarifa única del local y parámetros operativos autorizados.
- Categorías, nombres de bebidas/productos, precio de venta, costo de referencia, stock mínimo y disponibilidad.
- Proveedores, entradas, ajustes y motivos autorizados.
- Métodos bancarios, QR, nombres visibles y activación/desactivación.
- Usuarios CAJERO, permisos definidos, horarios/avisos, noticias y configuraciones de retención permitidas.

### Límites de configuración

- Cambios de precios/tarifas aplican solo a operaciones nuevas; sesiones y consumos conservan snapshots históricos.
- Cada cambio sensible registra ADMIN, fecha, local, valor anterior/nuevo y motivo cuando corresponda.
- Secretos técnicos, hashes, firmas, claves cloud, migraciones y controles de seguridad no se editan desde pantallas comerciales.
- Las restricciones de integridad (stock no negativo, pagos no duplicados, aislamiento por local) no pueden deshabilitarse desde Configuración.
