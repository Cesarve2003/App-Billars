# App Billars: análisis integral y plan de implementación

Fecha de revisión: 2026-11-04.
Estado: análisis y propuesta de implementación; ningún módulo implementado o probado todavía.

Actualización 2026-11-04: el nombre comercial **App Billars** quedó confirmado. El logo continúa en diseño y se utilizará una identidad provisional hasta recibir el archivo definitivo. Se inició una primera implementación del módulo de transferencias; su estado se documentará después de ejecutar las pruebas.

## 1. Fuentes y estado verificado

1. `C:\App Billars\AGENTS.md`, leído completo: reglas de negocio, tecnologías, seguridad y arquitectura en capas.
2. `C:\App Billars\Contexto\Propuesta de Desarrollo y Arquitectura de Software.md.pdf`, leído completo, siete páginas. Es el único PDF encontrado y se interpreta como `[PDF 1]`, pendiente de corrección si el usuario se refería a otro documento.
3. Engram, bóveda `My Vault`: índice, visión, arquitectura, modelo de datos, roadmap, riesgos y nueve notas de módulos preexistentes.

En el directorio local no se encontró código de aplicación, dependencias, migraciones, pruebas ni repositorio Git. Las notas de Engram son planificación, no evidencia de software desarrollado. Sus etiquetas de aprobación no constituyen por sí solas una confirmación actual de las decisiones del negocio.

### Convenciones de este análisis

- **Base:** requisito explícito del PDF o de `AGENTS.md`.
- **Soporte:** capacidad técnica o funcional propuesta para cumplir la base de forma íntegra y segura.
- **Por confirmar:** decisión de negocio que las fuentes no resuelven.
- El orden de módulos conserva el esquema M01–M09 ya registrado en Engram, con ajustes explícitos de dependencias.

## 2. De qué se trata la aplicación

App Billars es una plataforma para administrar centros de billar, desarrollada como proyecto de software para la ESPAM MFL. Integra el tiempo de uso de las mesas, los consumos, el inventario y los pagos, y permite que el cliente consulte su sesión desde una aplicación móvil.

Tiene dos interfaces conectadas al mismo backend:

1. **Panel POS web:** el administrador o cajero configura mesas y tarifas, asigna jugadores, inicia sesiones, registra productos, controla el Kardex, cobra y valida comprobantes. También administra noticias y modera el chat.
2. **Aplicación móvil Android/iOS:** el cliente se autentica, consulta el tiempo y la cuenta de su mesa, recibe avisos, visualiza noticias y participa en el chat con nombre y avatar.

El flujo objetivo es: acceso del personal → caja según política aprobada → identificación de jugadores → apertura de mesa → tiempo y consumos en vivo → pago total o parcial → validación → cierre de sesión y liberación de mesa → consulta de caja e informes.

El modelo debe contemplar varios establecimientos: el título del PDF lo incluye. Se propone pilotar primero un local, manteniendo separación de datos desde el inicio; el alcance comercial exacto necesita confirmación.

## 3. Reglas explícitas que deben preservarse

1. Cada mesa admite entre dos y cuatro jugadores vinculados simultáneamente, incluidos los invitados con alias temporal.
2. Hay tiempo libre, tiempo programado e inicio retroactivo.
3. Cuando faltan dos minutos del tiempo programado debe generarse una alerta visual/sonora en el POS y una notificación móvil mediante FCM.
4. Los clientes autenticados presentes en la red local deben poder identificarse visualmente y asignarse a una mesa.
5. Las entradas de inventario incluyen fecha, proveedor, cantidades, costos y observaciones obligatorias.
6. El stock se descuenta al registrar el consumo, no al cobrarlo. El pago no debe descontarlo nuevamente.
7. El cobro parcial permite seleccionar productos y porciones de tiempo, no solamente abonar un importe sin desglose.
8. La mesa no se libera hasta saldar el 100 % de la cuenta. Además, se debe finalizar la sesión: un saldo cero transitorio mientras el tiempo sigue corriendo no basta para liberarla.
9. Las transferencias se verifican manualmente con comprobante cargado por el cajero; no hay pasarela automática prevista.
10. El POS administra el muro de noticias y el chat incorpora moderación para silenciar y fijar mensajes.
11. El logo aparece en POS, acceso/inicio móvil y pre-facturación o recibos; `foto_url` se conserva para avatares.
12. Las rutas privadas usan JWT, todos los endpoints validan entradas y las operaciones relacionadas se ejecutan en transacciones PostgreSQL.

La expresión «comisiones y consumos» de `AGENTS.md` no define un proceso de comisiones. El PDF especifica salidas por consumos POS: no se añadirá una deducción extra por comisiones sin aclaración.

## 4. Arquitectura de referencia

| Responsabilidad | Tecnología indicada | Criterio de implementación propuesto |
|---|---|---|
| API y negocio | Node.js + Express | Separar `/routes`, `/controllers`, `/services`, `/models`, `/sockets` |
| Panel POS | React.js | Interfaces conectadas a datos reales, con permisos y estados de error |
| Móvil | React Native / Expo | Entregas instalables y validación en dispositivos reales |
| Persistencia | PostgreSQL | Fuente de verdad para sesiones, inventario, pagos y auditoría |
| Estado volátil | Redis | Presencia con caducidad y caché reconstruible |
| Tiempo real | Socket.io | Autenticación, autorización por sesión/local y resincronización |
| Notificaciones | Firebase Cloud Messaging | Registro de dispositivos, reintentos y fallos observables |
| Comprobantes y logo | Almacenamiento por seleccionar | Persistencia, acceso autorizado y respaldo |

### Garantías técnicas necesarias

- Persistir marcas de inicio y fin; calcular los cronómetros respecto a la hora del servidor. No usar un contador Redis o un temporizador del navegador como único registro del tiempo.
- Congelar la tarifa aplicada y los precios de los productos para no alterar cuentas históricas al cambiar el catálogo.
- Usar `NUMERIC` o centavos enteros para dinero, evitando aritmética binaria de punto flotante en los totales.
- Ejecutar consumo + salida de stock + Kardex en una transacción. Ejecutar pago + imputaciones + caja + cierre, cuando corresponda, en otra transacción coherente.
- Controlar operaciones simultáneas con bloqueos o actualizaciones condicionales, restricciones e idempotencia.
- Emitir eventos después del `COMMIT`; prever recuperación si el proceso cae después de confirmar la transacción y antes de publicar el evento, por ejemplo con un registro persistente de eventos pendientes.
- No existe una transacción SQL única que incluya almacenamiento de archivos o FCM. Usar estados de operación, reintentos y limpieza de archivos huérfanos.
- Incorporar separación por establecimiento en consultas, relaciones, permisos, archivos, claves Redis y salas Socket.io desde los módulos iniciales.
- Registrar auditoría desde cada operación sensible; M08 añade su consulta consolidada, no su captura inicial.
- Preparar despliegue de prueba y respaldos desde las primeras entregas con datos; M09 consolida la operación productiva.

## 5. Hallazgos y vacíos del modelo del PDF

El PDF presenta ocho tablas útiles como boceto, no como esquema suficiente para producción.

| Hallazgo | Consecuencia | Solución a diseñar |
|---|---|---|
| No existe establecimiento ni membresía por local | No hay separación multiestablecimiento | Entidad de establecimiento, contexto autorizado y relación de usuarios con roles por local |
| `numero_mesa` es único globalmente | Dos locales no pueden tener mesa 1 | Unicidad por establecimiento |
| `sesion_jugadores` exige usuario y usa su identificador en la clave primaria | No representa invitados sin cuenta | Identificador propio del participante; usuario opcional o alias invitado, con restricciones |
| No hay tarifa ni política de redondeo | No puede calcularse el tiempo de forma reproducible | Tarifas y captura histórica de la regla aplicada |
| Solo hay estado pendiente/pagado por consumo | Una línea con varias unidades no admite pago parcial correcto | Detalle de cantidades/importes imputados y saldo de cada concepto |
| `pagos` no se vincula con conceptos | No hay Split Bill verificable | Detalles de pago ligados a consumos y tramos o cargos de tiempo |
| No se modelan tramos de tiempo ya pagados | Puede cobrarse dos veces el mismo tiempo | Identidad de cargo o intervalo facturable y límites de imputación |
| No hay validación del pago ni cajero responsable | No distingue evidencia recibida de dinero confirmado | Estados, validador, referencia, fechas y evidencia protegida |
| No existen caja ni movimientos financieros | No puede hacerse arqueo | Turnos y movimientos si se aprueba este alcance de soporte |
| Kardex sin referencia operativa completa | Auditoría incompleta | Responsable, proveedor, saldos y vínculo al consumo o ajuste |
| No existen dispositivos, noticias, mensajes ni sanciones | Parte del alcance no tiene persistencia | Tablas específicas al implementar cada módulo |
| Faltan restricciones de concurrencia y capacidad | Posibles sesiones duplicadas o cinco jugadores | Transacciones y restricciones apropiadas; validar capacidad dentro del bloqueo de sesión |
| `TIMESTAMP` sin zona y URLs limitadas a 255 caracteres | Ambigüedad temporal y posibles URLs truncadas | `TIMESTAMPTZ` y campos adecuados para referencias de archivos y avatares |

### Precisión sobre las extensiones previas de Engram

Agregar `es_invitado` y `alias_invitado` a `sesion_jugadores` no resuelve el problema mientras `id_usuario` siga siendo obligatorio por la clave primaria. Asimismo, `pagos_detalle` necesita distinguir cantidades parciales y cargos de tiempo sin solapamiento; tener solo `minutos` o un importe no evita duplicidades por sí mismo. Estas propuestas deben rediseñarse antes de convertirse en migraciones.

No deben copiarse sin revisión los borrados en cascada de evidencias o detalles financieros: la conservación y las anulaciones deben respetar la trazabilidad.

## 6. Qué significa una entrega 100 % funcional

Cada módulo se entrega como una capacidad completa: datos + API + interfaz + permisos + pruebas + documentación + ejecución reproducible.

«100 % funcional» se refiere al alcance aprobado de esa entrega y a la conservación de los módulos anteriores. No significa que M01 ya incluya inventario, cobros y chat, ni equivale a garantizar ausencia absoluta de defectos.

Para evitar ciclos incompletos:

- M01 incluye una aplicación móvil mínima con acceso y perfil, no solo una API.
- M02 permite operar compras, stock y Kardex desde el POS; las salidas por consumo se integran en M04 y se prueban internamente antes.
- M03 incorpora un **cobro total básico** de tiempo en efectivo, con registro persistente, recibo y cierre seguro. Es una parte adelantada de M05, no un botón de «marcar pagado» sin respaldo.
- M03 también incorpora la vista móvil mínima de mesa y el receptor de notificaciones, para verificar allí la alerta dual. M06 amplía la experiencia móvil y la presencia.
- M04 reutiliza el cobro total básico para cerrar cuentas de tiempo y productos. M05 amplía el sistema a pagos parciales, transferencias y caja completa.
- Si la política exige turno abierto para cualquier cobro, la apertura y el registro mínimo de caja también deben adelantarse a M03. No puede declararse M03 cerrado con esta dependencia pendiente.
- Un proveedor externo pendiente de credenciales se informa como bloqueo: una simulación no acredita Google OAuth, FCM o transferencias reales.

## 7. Fases y requisitos por orden de implementación

Todos los módulos siguientes están **pendientes**. Los identificadores enumeran el alcance propuesto de esta revisión, no certifican implementación.

### Fase 0 — Fundamentos técnicos

**Objetivo:** disponer de una base ejecutable para API, POS y móvil.

- F0-01 [Soporte]: estructura separada para backend, POS, móvil, contratos y documentación.
- F0-02 [Soporte]: PostgreSQL, Redis, configuración por entorno y migraciones versionadas.
- F0-03 [Soporte]: base de establecimiento y estrategia de separación de datos.
- F0-04 [Soporte]: validación, errores uniformes, registros, protección HTTP y gestión de secretos.
- F0-05 [Soporte]: pruebas automatizadas, compilación, comprobación de servicios y despliegue de prueba.
- F0-06 [Soporte]: datos iniciales reproducibles e instrucciones de instalación.

**Aceptación:** desde una instalación limpia se levantan los servicios; POS y móvil alcanzan la API; las comprobaciones de base de datos, Redis, pruebas y compilación pasan. No es todavía un POS de negocio.

### Fase 1 — M01: identidad, roles y branding

**Dependencia:** F0.

- M01-01 [Base]: registro e inicio de sesión por correo/contraseña y Google OAuth 2.0.
- M01-02 [Base]: proteger API y sockets con JWT y permisos de ADMIN, CAJERO y CLIENTE.
- M01-03 [Base]: almacenar `foto_url` y mostrar nombre/avatar en perfil y superficies disponibles.
- M01-04 [Base]: configurar y mostrar el logo del establecimiento en POS y acceso/inicio móvil.
- M01-05 [Soporte]: cerrar sesión, renovar/revocar sesiones y bloquear usuarios desactivados.
- M01-06 [Soporte]: permitir al administrador gestionar usuarios y roles sin autoelevación de privilegios.
- M01-07 [Soporte]: recuperar y cambiar contraseña de forma segura; registrar accesos sensibles.
- M01-08 [Soporte]: asociar permisos al establecimiento autorizado, preparando usuarios con participación en varios locales.

**Entrega funcional:** un administrador utiliza el POS y un cliente utiliza la app móvil para autenticarse y consultar su perfil.

**Aceptación:** acceso real por ambos métodos, avatar Google, logo configurado, cierre de sesión y rechazo de accesos de un cliente a funciones administrativas. El logo en recibos/chat se valida también cuando esas superficies existan, no se finge su disponibilidad en M01.

### Fase 2 — M02: catálogo, proveedores e inventario Kardex

**Dependencia:** M01.

- M02-01 [Base]: administrar productos con precio, costo, stock y umbral mínimo.
- M02-01A [Base confirmada]: cada establecimiento administra su propio catálogo de bebidas y productos; altas, precios, costos, stock, disponibilidad y movimientos no se comparten automáticamente con otros locales.
- M02-02 [Base]: registrar entradas con proveedor, fecha, cantidad, costo unitario y total calculado.
- M02-03 [Base]: exigir observaciones con contenido, no solamente un campo no nulo.
- M02-04 [Base]: crear el movimiento Kardex y actualizar stock de manera atómica.
- M02-05 [Soporte]: consultar movimientos, saldos y stock por producto y fechas.
- M02-06 [Soporte]: registrar mermas, correcciones y devoluciones mediante movimientos compensatorios auditados.
- M02-07 [Soporte]: impedir stock negativo y detectar existencias bajas según política aprobada.
- M02-08 [Base/Soporte]: preparar y probar el servicio de salida por consumo, cuya interfaz operativa se integra en M04.

**Entrega funcional:** el personal administra inventario real desde el POS sin editar SQL.

**Aceptación:** una compra incrementa stock y genera Kardex; una entrada sin observaciones se rechaza; un fallo revierte toda la operación; dos solicitudes concurrentes no consumen dos veces la última unidad. No declarar una venta de mesa disponible antes de M04.

### Fase 3 — M03: mesas, jugadores, sesiones y tarifario

**Dependencia:** M01 y F0; secuencia prevista después de M02. Incluye la base mínima de cobro y móvil descrita en la sección 6.

- M03-01 [Base]: crear mesas y gestionar sus estados disponible, ocupada y mantenimiento.
- M03-02 [Base]: abrir sesiones de tiempo libre o programado.
- M03-03 [Base]: admitir inicio retroactivo con validación y trazabilidad.
- M03-04 [Base]: asignar de dos a cuatro participantes, registrados o invitados con alias.
- M03-05 [Soporte]: impedir sesiones simultáneas de la misma mesa y asignaciones incompatibles.
- M03-06 [Base/Soporte]: calcular tiempo e importe con la tarifa y política de redondeo aprobadas y conservadas históricamente.
- M03-07 [Base]: sincronizar cronómetro y estado por Socket.io, recuperándolos al reconectar.
- M03-08 [Base]: emitir la alerta visual/sonora POS y FCM a dos minutos del fin programado.
- M03-09 [Soporte]: ofrecer en móvil la vista mínima de mesa y registrar el dispositivo para verificar FCM.
- M03-10 [Soporte]: detener/finalizar el tiempo facturable, cobrar el total básico, emitir recibo con logo y liberar solo al cerrar con saldo cero.

**Entrega funcional:** ciclo completo de alquiler de mesa por tiempo, sin productos ni Split Bill todavía.

**Aceptación:** abrir con dos jugadores, recuperar el reloj tras reinicio, verificar inicio retroactivo, rechazar quinto jugador, recibir la alerta en dispositivo real y cobrar/cerrar sin perder trazabilidad. Resolver antes la regla de vencimiento y del redondeo.

### Fase 4 — M04: POS, comandas y pre-facturación

**Dependencias:** M02 y M03.

- M04-01 [Base]: buscar productos y agregarlos con cantidades a una sesión activa.
- M04-02 [Base]: registrar consumo, salida de stock y Kardex en la misma transacción.
- M04-03 [Soporte]: conservar el precio aplicado y la persona que tomó la comanda.
- M04-04 [Base]: actualizar cuenta y consumos en vivo en POS y vista móvil disponible.
- M04-05 [Base]: mostrar cuenta consolidada de tiempo y productos.
- M04-06 [Base]: generar pre-factura digital con logo, mesa, conceptos y totales.
- M04-07 [Soporte]: corregir o anular consumos con permisos y motivo; devolver stock solo si la mercancía efectivamente regresa al inventario.
- M04-08 [Soporte]: reutilizar el cobro total básico para liquidar la cuenta completa.
- M04-09 [Soporte]: evitar duplicados por reintentos y rechazar productos inactivos o sin disponibilidad.

**Entrega funcional:** una mesa acumula tiempo y productos y puede liquidarse totalmente.

**Aceptación:** agregar tres productos, observar el descuento de stock y la actualización móvil, corregir un pedido con trazabilidad y liquidar la cuenta. Anular una bebida consumida no repone físicamente el stock: debe existir un tratamiento de merma o corrección autorizado.

### Fase 5 — M05: pagos parciales, transferencias y caja

**Dependencias:** M03 y M04. Amplía la base de pagos ya utilizada.

- M05-01 [Base]: seleccionar productos, unidades o porciones de tiempo para cobro parcial por jugador.
- M05-02 [Base]: conservar la imputación exacta de cada pago y el saldo pendiente global.
- M05-03 [Base]: presentar los datos o QR bancario estático para transferencia directa.
- M05-04 [Base]: permitir al cajero capturar o adjuntar fotografía del comprobante desde el POS.
- M05-05 [Base/Soporte]: validar o rechazar manualmente la transferencia, conservando evidencia y responsable; solo lo validado reduce el saldo.
- M05-06 [Base]: mantener la mesa ocupada mientras exista deuda o la sesión siga abierta y facturando.
- M05-07 [Soporte]: impedir doble cobro, doble imputación de unidades/tramos y sobrepagos ante concurrencia o reintentos.
- M05-08 [Soporte]: completar apertura de caja, movimientos, efectivo, cambio, cierre y arqueo según alcance aprobado.
- M05-09 [Soporte]: gestionar anulaciones o reembolsos autorizados sin borrar el historial ni alterar indebidamente el stock.
- M05-10 [Base/Soporte]: emitir recibos internos con logo, detalle y método de pago; permitir consultar evidencias solo a personal autorizado.

**Entrega funcional:** POS con tiempo, productos, pagos divididos y transferencias respaldadas; primer alcance operativo financiero completo propuesto.

**Aceptación:** dos jugadores pagan unidades y tiempo distintos; la mesa permanece ocupada tras el primer pago y solo se libera al finalizar y validar el total. Un reintento no duplica cargos; caja y saldo cuadran al centavo; la transferencia sin evidencia no puede validarse.

### Fase 6 — M06: experiencia móvil completa y presencia local

**Dependencias:** M01, M03, M04 y M05. No reinicia la app: amplía las pantallas mínimas previas.

- M06-01 [Base]: mostrar mesa asignada, participantes, cronómetro y desglose de cuenta en vivo.
- M06-02 [Base]: visualizar pre-factura con logo y estado de pagos.
- M06-03 [Base]: completar recepción de alertas FCM y tratamiento de permisos/dispositivos.
- M06-04 [Base]: detectar presencia autenticada en la red del local y mostrar nombre/foto en la bandeja POS.
- M06-05 [Base]: permitir que el personal confirme la asignación del cliente presente a una mesa.
- M06-06 [Base]: mantener el flujo de invitados sin app mediante alias temporal.
- M06-07 [Soporte]: expirar presencia obsoleta, informar desconexión y resincronizar al regresar.
- M06-08 [Soporte]: ofrecer confirmación manual o QR como alternativa, sin confundirlo con prueba automática de presencia Wi-Fi.
- M06-09 [Soporte]: limitar consultas e historial a las sesiones y datos autorizados del cliente.

**Entrega funcional:** el cliente acompaña desde su teléfono un ciclo real de visita, asignación, juego, cuenta y pago validado por el cajero.

**Aceptación:** probar en la red real del local y en dispositivos Android/iOS; verificar caducidad de presencia y bloqueo de acceso a cuentas ajenas. Documentar limitaciones de segundo plano y no presentar información almacenada sin conexión como estado actual.

### Fase 7 — M07: comunidad, noticias y chat

**Dependencias:** M01 y M06, reutilizando Socket.io.

- M07-01 [Base]: publicar y administrar noticias, promociones y torneos desde el POS.
- M07-02 [Base]: mostrar el muro y detalle de publicaciones en móvil.
- M07-03 [Base]: intercambiar mensajes en vivo con nombre y avatar.
- M07-04 [Base]: silenciar usuarios y fijar mensajes desde herramientas de moderación.
- M07-05 [Soporte]: consultar historial paginado y recuperar mensajes al reconectar.
- M07-06 [Soporte]: retirar contenido con trazabilidad y controlar permisos de publicación/moderación.
- M07-07 [Soporte]: limitar abuso y frecuencia, validar contenido y tratarlo sin ejecución de código.
- M07-08 [Por confirmar]: definir si el chat es global por local o compartido entre establecimientos; por seguridad se propone separación por local.

**Entrega funcional:** comunidad administrable sin intervenir directamente la base de datos.

**Aceptación:** publicar un torneo, visualizarlo en móvil, conversar entre dos clientes y aplicar un silencio que impida nuevos mensajes desde el servidor.

### Fase 8 — M08: reportes, auditoría y administración

**Dependencias:** datos de M02–M07. Es alcance de soporte propuesto; no todos estos informes están detallados en el PDF.

- M08-01 [Soporte]: mostrar mesas activas, cuentas pendientes e ingresos confirmados.
- M08-02 [Soporte]: consultar ventas, tiempo y productos por fechas, mesa, cajero y método de pago.
- M08-03 [Soporte]: consultar Kardex, existencias y movimientos de caja.
- M08-04 [Soporte]: consultar auditoría ya registrada por los módulos anteriores.
- M08-05 [Soporte]: centralizar configuración de logo, tarifas, datos bancarios y alertas, sin retrasar su configuración básica hasta esta fase.
- M08-06 [Soporte]: exportar informes aprobados y respetar zona horaria y precios históricos.
- M08-07 [Soporte]: restringir datos financieros y evidencias según rol y establecimiento.
- M08-08 [Soporte]: verificar respaldos mediante restauración y documentar retención.

**Entrega funcional:** el responsable puede explicar y conciliar la operación con datos verificables.

**Aceptación:** reportes coinciden con pagos, sesiones y movimientos persistidos; reembolsos y ventas pendientes no se confunden con ingresos confirmados; restauración de prueba exitosa.

### Fase 9 — M09: multiestablecimiento operativo y salida a producción

**Dependencias:** módulos anteriores y estrategia de aislamiento aplicada desde F0/M01.

- M09-01 [Base/Soporte]: completar alta y configuración de varios establecimientos según alcance confirmado.
- M09-02 [Soporte]: asignar usuarios y roles por local y permitir selección autorizada.
- M09-03 [Base/Soporte]: comprobar separación de mesas, stock, sesiones, pagos, archivos, sockets y comunidad.
- M09-04 [Soporte]: completar despliegue seguro, monitoreo, respaldos y recuperación documentada.
- M09-05 [Soporte]: validar carga, concurrencia, permisos y fallos de servicios con objetivos acordados.
- M09-06 [Soporte]: entregar manuales, instalación móvil, capacitación y piloto real.
- M09-07 [Por confirmar]: publicación en tiendas e informes consolidados entre locales; no asumirlos obligatorios ni excluidos sin acuerdo.

**Entrega funcional:** plataforma integrada y validada para el alcance final acordado, con operación reproducible y recuperación comprobada.

**Aceptación:** un segundo local no puede acceder a datos del primero; el personal completa el flujo real; se restaura un respaldo y se prueba recuperación de un despliegue fallido. No añadir aislamiento recién en esta fase.

## 8. Límites y correcciones importantes de la propuesta

### Presencia Wi-Fi

Una API pública alojada en la nube suele recibir la IP pública del router, no la subred privada del teléfono. Por eso, el heartbeat más una comparación con un rango privado no demuestra presencia local en ese despliegue.

Antes de cerrar el diseño se debe probar una solución compatible con la red real: servicio/agente local que autentique el acceso desde la LAN y emita una prueba de corta duración, infraestructura del router si existe, u otra alternativa justificada. Un QR estático puede compartirse remotamente y no demuestra presencia física por sí solo. No incorporar exploración ARP o seguimiento de MAC como requisito nuevo sin autorización y análisis de privacidad.

La conexión Wi-Fi por sí sola no identifica a una persona ni obliga a Android/iOS a mantener activa su aplicación en segundo plano. La presencia requiere autenticación, consentimiento, caducidad y señalización de sus límites.

### Notificaciones y avisos POS

FCM permite notificaciones, pero no garantiza recepción puntual en todos los dispositivos: influyen permisos, conectividad, batería y restricciones del sistema. Se debe medir la recepción, registrar fallos y mantener el aviso POS independiente. En iOS se requiere configurar el transporte APNs correspondiente.

Probar FCM y Google en compilaciones y dispositivos adecuados; no dar por válidas las integraciones solo por una simulación o por una sesión de Expo Go. En el POS, el sonido también depende de permisos/interacción del navegador: prever activación y un aviso visual persistente.

### Dinero y comprobantes

Evitar una pasarela elimina las comisiones de esa pasarela, pero no garantiza ausencia de costos bancarios, hosting, almacenamiento o publicación móvil. Una captura puede falsificarse: el cajero debe contrastar la acreditación por el procedimiento bancario acordado. El sistema no debe presentar la foto como validación automática de fondos.

La pre-factura y el recibo interno no equivalen automáticamente a factura electrónica autorizada por el SRI. Ese alcance debe confirmarse, no prometerse como implementado.

### Tiempo y cierre

Las fuentes no indican si al finalizar el tiempo programado se deja de cobrar, se acumula excedente o se exige una extensión. También hay que resolver cómo se liquida el tiempo parcialmente pagado mientras la sesión sigue activa. No implementar una política definitiva sin confirmación.

### Anulaciones e inventario

Cancelar un cobro no devuelve automáticamente un producto al almacén. Anular una comanda por error con producto no entregado puede devolver stock; una bebida ya consumida, una merma o un reembolso requieren movimientos y motivos distintos.

## 9. Decisiones pendientes y cuándo resolverlas

| Decisión | Resolver antes de |
|---|---|
| Un local piloto o varios operativos desde el primer despliegue; usuarios y roles por local | F0/M01 |
| Logo real y cuentas de Google/Firebase; el nombre comercial App Billars ya está confirmado | M01 y prueba de alertas M03 |
| Tarifas, fracciones, redondeo, retroactividad y tratamiento del tiempo agotado | M03 |
| Si un jugador puede participar en dos mesas simultáneas y qué pasa cuando abandona la sesión | M03 |
| Política mínima de caja necesaria para el primer cobro | M03 |
| Cantidades/unidades, stock negativo, costos de muestras y valoración de inventario | M02 |
| Impuestos, servicio, descuentos y su aplicación sobre tiempo o productos | Antes de calcular la cuenta facturable M03/M04 |
| Reparto del tiempo en curso y cantidades parciales; pagos mixtos, anulaciones y reembolsos | M05 |
| Verificación bancaria real, protección y conservación de comprobantes | M05 |
| Red del local, agente o infraestructura disponible, consentimiento y alternativa de presencia | M06; realizar prueba técnica anticipada |
| Chat por local o global entre locales, permisos y conservación de mensajes | M07 |
| Facturación electrónica, reservas, membresías y gestión competitiva de torneos | Antes de prometer el alcance final; no están detallados en las fuentes |
| Proveedor, presupuesto, dispositivos y objetivos de carga/disponibilidad | Antes del despliegue afectado |

Las estimaciones de 20–25 semanas encontradas en Engram son antecedentes orientativos, no un compromiso validado. Deben revisarse con el equipo, alcance, disponibilidad de dispositivos y servicios externos.

## 10. Criterio obligatorio de cierre de cada módulo

1. Requisitos del módulo acordados y decisiones bloqueantes resueltas.
2. Migraciones revisadas y aplicadas sobre una instalación limpia y sobre la versión anterior.
3. API e interfaces conectadas a datos reales; sin botones ficticios ni operaciones que solo simulan éxito.
4. Validaciones, permisos por rol/local y protección de datos comprobados.
5. Pruebas unitarias, de integración y del flujo completo aprobadas; regresión de entregas previas.
6. Pruebas de concurrencia, reintentos y reversión de operaciones cuando corresponda.
7. Tratamiento de errores de red, reconexión y reinicio; datos financieros e inventario sin pérdida.
8. Servicios externos verificados en el entorno real pertinente o módulo marcado como bloqueado.
9. Documentación, instalación, evidencias y limitaciones actualizadas.
10. Copia de respaldo y estrategia de recuperación acordes con los datos tratados. No usar una migración destructiva inversa como sustituto automático de recuperación productiva.
11. Demostración reproducible de punta a punta y validación del usuario.
12. Actualización en Engram del estado real, resultados de pruebas y siguiente paso.

## 11. Forma de trabajo solicitada

- Explicar en español los pasos relevantes, hallazgos, decisiones, cambios y comprobaciones.
- Consultar las fuentes y Engram al retomar el proyecto; registrar contexto, decisiones, riesgos y cierres sin exponer secretos o comprobantes personales.
- Al finalizar cada entrega, describir qué es App Billars, el orden de fases, los requisitos de los módulos, sus estados y el siguiente paso.
- No marcar un módulo como terminado por tener solo backend, una interfaz sin conexión o pruebas no ejecutadas.
- No iniciar una implementación ajena al alcance aprobado ni convertir propuestas en requisitos confirmados.

## 12. Resultado de esta revisión

Se completó el análisis documental y el contraste con la memoria existente. Se propone comenzar por F0, después resolver identidad, inventario, ciclo completo de mesa, comandas, cobros avanzados, experiencia móvil, comunidad, informes y producción multiestablecimiento.

No se escribió código de aplicación ni se ejecutaron pruebas de software: todavía no existe una base ejecutable en el directorio revisado. Este documento es la línea de trabajo propuesta, no una certificación de funcionalidad.
