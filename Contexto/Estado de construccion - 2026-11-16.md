# Estado de construcción — 2026-11-16

## Resultado del incremento

El sistema local ya opera sobre PostgreSQL 17 y Redis 8 reales mediante Docker Compose. El POS se mantiene disponible en `http://127.0.0.1:5173` y la API en `http://127.0.0.1:3000` durante las revisiones locales.

## Funcionalidad terminada

1. Configuración administrativa del establecimiento, tarifa y mesas con permisos y auditoría.
2. Catálogo por local con categorías, proveedores, productos, precios, costos y stock mínimo.
3. Kardex con entradas, proveedor, costo, fecha, observación obligatoria y ajustes físicos auditados.
4. Sesiones de mesa con modalidad libre o programada y tarifa histórica congelada.
5. Asignación de 1 a 4 jugadores activos por mesa, con entrada y salida registradas.
6. Apertura retroactiva restringida a ADMIN y limitada a 24 horas.
7. Pausa no facturable y reanudación disponibles para ADMIN y CAJERO, siempre auditadas.
8. Extensión de sesiones programadas para ADMIN y CAJERO.
9. Cálculo exacto por segundos con redondeo monetario `half-up`.
10. Alerta lógica cuando restan 2 minutos y congelación del cobro al agotarse el tiempo programado.
11. Detención de tiempo con cuenta en `POR_COBRAR`; la mesa permanece ocupada hasta saldo cero.
12. Pantalla POS de mesas con apertura, cronómetros, jugadores y acciones operativas.
13. Cambio `LIBRE ↔ PROGRAMADA` conservando segmentos históricos con modalidad, duración y tarifa.
14. Cancelación auditada por ADMIN/CAJERO, bloqueada cuando existen consumos o pagos.
15. Turno de caja único y obligatorio por usuario antes de aceptar cualquier pago.
16. Fondo inicial opcional, retiros/egresos auditados y cierre con esperado, contado y diferencia.
17. Pantalla POS de caja para apertura, movimientos y arqueo.
18. Comandas de bebidas desde cada mesa, con cierre automático del formulario tras confirmar.
19. Corrección auditada de consumos con motivo y reposición automática de inventario.
20. Movimiento compensatorio Kardex por cada bebida retirada de la cuenta; la merma queda como flujo separado pendiente.
21. Total final editable para ADMIN y CAJERO; incluye tiempo y consumos sin sumarlos nuevamente, y conserva segundos, cálculo original, diferencia, motivo, responsable y auditoría.
22. Pantalla de historiales para ADMIN/CAJERO: sesiones, cobros, consumos, inventario, caja y auditoría, con fechas y paginación.
23. Endpoint personal para CLIENTE, limitado en servidor a sesiones y cobros vinculados a su propio usuario.
24. Transferencia inmediata con número de comprobante obligatorio/único, fotografía obligatoria y evento `pago:exitoso` dirigido a clientes vinculados.
25. Autenticación POS real con correo/contraseña, refresh `HttpOnly` rotatorio, logout, renovación automática y cambio obligatorio de clave temporal.
26. Gestión ADMIN de cajeros: crear, activar/desactivar y restablecer contraseña revocando sesiones anteriores.
27. Identidad del cajero visible en la cabecera y eliminación del campo manual de JWT en el POS.
28. Socket.io autenticado en el POS con reconexión al rotar el access token y proxy WebSocket de Vite.
29. Eventos persistentes `mesas:actualizadas` para las nueve mutaciones de sesiones, emitidos después del `COMMIT`.
30. Recarga automática de mesas, cuenta activa e historiales ante cambios de mesas, cuentas y pagos.
31. Base móvil Expo SDK 58 con Expo Router, identidad protegida, SecureStore y configuración API por entorno.
32. Pantallas móviles de mesa, cronómetro, jugadores, pre-factura, historial personal y perfil.
33. Endpoint `GET /api/mi-mesa` restringido a CLIENTE y aislado en PostgreSQL por `usuario_id` y establecimiento.
34. Socket.io móvil para asignación de mesa, cambios de cuenta y confirmación de pagos en tiempo real.
35. Firebase Authentication real para registro, verificación, ingreso y recuperación por correo.
36. Intercambio seguro de ID token Firebase por JWT interno y refresh token rotatorio móvil en SecureStore.
37. Persistencia de `firebase_uid` y `foto_url` mediante migración secuencial `008_autenticacion_clientes_firebase.sql`.
38. Google Sign-In nativo preparado con Android Credential Manager, Expo Dev Client, SHA-1 registrado y proyecto EAS `@cesar20/app-billars-cliente`.
39. Selector POS de clientes Firebase por nombre/correo, vinculación segura mediante `usuario_id` y actualización inmediata de “Mi mesa”.
40. Catálogo simplificado con productos, entrada de mercancía fechada, stock visible y opciones administrativas plegadas.
41. Cierre de caja detallado con ingresos por tiempo/productos, egresos, retiros, resultado neto, arqueo, productos vendidos y consulta desde Historial.
42. Contrato completo de cuenta después de ajustes, consumos y pagos parciales; el POS conserva jugadores y evita pantallas negras ante respuestas antiguas incompletas.
43. Diálogo móvil global “Pago exitoso” con monto y comprobante, mostrado al cliente vinculado cuando el POS valida la transferencia.
44. Corrección del ajuste de cobro: el campo muestra el saldo total real y el valor editado se convierte en el total final exacto, descontando internamente los consumos antes de ajustar el tiempo.
45. Cobros en efectivo, transferencia o combinación de ambos dentro de una misma operación, con cálculo correcto del efectivo esperado en caja.
46. Pagos parciales organizados por integrante, con porciones separadas por método y botón para dividir el saldo equitativamente.
47. Cierre automático de sesiones `POR_COBRAR` al completar el saldo mediante parciales; las sesiones activas nunca se liberan por saldo momentáneamente cero.
48. Pre-factura e historial móvil detallados con tiempo, productos, jugadores, pagos, métodos y números de comprobante.
49. Feed administrable desde el POS para noticias, promociones y torneos, con imagen normalizada, programación por vigencia, edición y retiro auditado exclusivo de ADMIN.
50. Pestaña móvil “Novedades” con detalle expandible, imágenes protegidas y recarga en tiempo real mediante `feed:actualizado`.
51. Preinscripción móvil para publicaciones `TORNEO`, cancelación trazable y lista pública de nombres/avatares visible también en el POS; sin cupos, llaves ni inscripción competitiva formal.
52. Chat global de texto por establecimiento con historial de 90 días, avatares, actualización Socket.io, reportes y moderación ADMIN para fijar, retirar y silenciar.
53. Registro y renovación de tokens FCM Android por cliente autenticado, con desactivación al cerrar sesión y aislamiento por establecimiento.
54. Dispatcher idempotente de alertas a los 120 segundos, entregas con reintentos/fallos registrados y desactivación automática de tokens inválidos.
55. Alerta persistente visual/sonora en el POS y transición automática de sesiones programadas a `AGOTADA` sin liberar la mesa.

## Persistencia local

- `001_cobros.sql` fue aplicada sobre una base limpia recreada antes de existir información del negocio.
- `001_cobros.sql` está congelada. La primera evolución se aplicó como `002_segmentos_sesion.sql`, que incorpora segmentos históricos y migra sesiones preexistentes.
- `003_turnos_caja.sql` agrega turnos, movimientos y vínculo trazable desde cada pago al turno del cajero.
- `004_anulaciones_consumo.sql` conserva anulaciones sin borrar consumos ni movimientos históricos.
- `005_ajuste_importe_tiempo.sql` agrega el importe aplicado y sus metadatos de auditoría sin modificar segmentos ni tiempos existentes.
- `006_numero_comprobante_transferencia.sql` agrega la referencia bancaria y su unicidad por establecimiento, conservando pagos históricos anteriores.
- `007_autenticacion_personal.sql` agrega credenciales con hash y sesiones refresh revocables sin alterar registros operativos.
- `008_autenticacion_clientes_firebase.sql` agrega identidad Firebase, foto de perfil y refresh móvil rotatorio.
- `009_pagos_mixtos_por_jugador.sql` conserva pagos históricos y agrega asignaciones por integrante, desglose efectivo/transferencia y pagos monetarios parciales de productos.
- `010_feed_publicaciones.sql` agrega publicaciones aisladas por establecimiento, tipos, vigencia, imágenes, control de versión y retiro trazable.
- `011_preinscripciones_torneos.sql` conserva preinscripciones activas/canceladas, valida publicación, usuario y establecimiento, y soporta la lista pública sin exponer correo.
- `012_chat_global.sql` agrega mensajes, silencios temporales y reportes con aislamiento relacional por establecimiento.
- `013_notificaciones_tiempo.sql` agrega dispositivos, alertas únicas por sesión y entregas FCM trazables por dispositivo.
- El bootstrap local crea solo `App Billars` y el ADMIN técnico. No crea mesas, productos, sesiones ni transacciones ficticias.
- PostgreSQL local es la autoridad operativa prevista; la sincronización cloud se implementará posteriormente mediante outbox/inbox e idempotencia.

## Validación ejecutada

- Backend: 26 pruebas integradas aprobadas, incluida la alerta idempotente, reintento FCM y persistencia de `AGOTADA`.
- Frontend: 38 pruebas aprobadas en 13 archivos, incluido reconocimiento persistente de la alerta POS.
- Móvil: 7 pruebas de dominio, eventos y API, TypeScript estricto, lint y Expo Doctor 20/20 aprobados.
- Build Vite de producción aprobado.
- `git diff --check` sin errores de espacios; solo advertencias esperadas de conversión LF/CRLF en Windows.
- Flujo comprobado contra PostgreSQL real: crear mesa temporal, abrir sesión programada, pausar, reanudar, extender, agregar/retirar jugador y detener.
- Resultado real: sesión en `POR_COBRAR` y mesa todavía `OCUPADA`.
- Los registros temporales de la prueba real fueron eliminados; la base quedó sin mesas ni sesiones demo.
- Flujo real adicional: conversión de modalidad conservando 120 segundos previos y cancelación con saldo cero/mesa disponible.
- Caja real: fondo de 1000 centavos, retiro de 200, esperado 800, contado 750 y diferencia -50; registros temporales eliminados después.
- Comanda real: salida de 2 unidades redujo stock de 3 a 1; la corrección lo restauró a 3 y retiró el consumo de la cuenta. Datos temporales eliminados.
- Mesa 2 reconciliada de forma auditada: saldo cero confirmado, sesión finalizada, mesa liberada y acción `SESION_SALDADA_RECONCILIADA` persistida sin modificar sus pagos históricos.
- Flujo de notificaciones comprobado en PostgreSQL real con datos temporales: alerta única a 120 segundos, entrega simulada `ENVIADA` y transición persistida a `AGOTADA`; todos los registros de prueba fueron eliminados.

## Pendiente inmediato

1. Instalar la development build definitiva y probar Google Sign-In en un dispositivo Android.
2. Probar asignación de mesa con una identidad CLIENTE real.
3. Instalar la nueva development build y validar permiso, token y recepción FCM en un Android físico.
4. Imágenes dentro del chat y validación visual entre dos clientes reales.

## Riesgos y límites conocidos

- FCM está implementado y probado con transporte simulado; la recepción final aún requiere credenciales Firebase Admin válidas, la nueva development build y un dispositivo Android físico.
- El acceso por correo usa Firebase real; Google permanece deshabilitado en Expo Go porque requiere una development build nativa.
- Supabase, Render y router físico aún no están configurados; GitHub remoto ya está publicado y Firebase/Android siguen configurados para desarrollo, no para producción.
