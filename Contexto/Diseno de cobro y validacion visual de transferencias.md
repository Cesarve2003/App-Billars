# Diseño: cobro y validación visual de transferencias

Fecha: 2026-11-04.
Estado: corte backend/frontend implementado e integrado en entorno de pruebas; validación con PostgreSQL y almacenamiento productivo pendiente.

## Evidencia de implementación del frontend

El corte React/Vite en `pos-web` incluye consulta de cuenta, cobro total/parcial, selección de minutos y unidades, jugador opcional, captura/subida con vista previa, confirmación visual, multipart, JWT, clave idempotente, progreso y errores HTTP. La liberación se muestra únicamente si la respuesta del servidor informa mesa `DISPONIBLE` y sesión `FINALIZADA`.

Verificación independiente del 2026-11-04:

- 5 archivos y 11 pruebas aprobadas.
- Build de producción exitoso.
- `npm audit --workspaces=false`: 0 vulnerabilidades reportadas.

El campo manual de JWT es un mecanismo temporal de desarrollo y será reemplazado por M01. La prueba extremo a extremo con navegador, proceso API y PostgreSQL real queda pendiente hasta disponer de Docker Desktop.

## Evidencia de implementación del backend e integración

El backend en `backend` expone:

- `GET /api/sesiones/:sessionId/cuenta`.
- `POST /api/sesiones/:sessionId/consumos`.
- `POST /api/sesiones/:sessionId/pagos/transferencia`.
- `GET /api/pagos/:paymentId/comprobante`.

Incluye JWT, comprobación de membresía ADMIN/CAJERO, aislamiento por establecimiento, transacciones de consumo/Kardex, pagos totales y parciales, idempotencia, validación real de JPEG/PNG/WebP, normalización JPEG, hash, almacenamiento protegido, auditoría y outbox Socket.io.

Durante la integración se corrigieron dos incompatibilidades detectadas entre los resultados de los agentes:

1. Se unificó el campo multipart JSON como `pago`; el backend conserva `datos` temporalmente como compatibilidad de la primera iteración.
2. El cliente ahora extrae correctamente la cuenta del sobre HTTP `{ "cuenta": ... }`.

Verificación integrada desde la raíz del proyecto:

- Backend: 5 pruebas aprobadas.
- Frontend: 5 archivos, 12 pruebas aprobadas.
- Build de producción React exitoso.
- 28 archivos JavaScript del backend superaron verificación sintáctica.
- `npm audit` de backend y frontend: 0 vulnerabilidades reportadas.

Las pruebas backend utilizan PGlite. Todavía falta ejecutar migraciones, concurrencia entre conexiones y el flujo navegador→API→PostgreSQL contra PostgreSQL real cuando Docker Desktop esté disponible. Por ello este corte no certifica M05 completo ni producción.

## Flujo acordado

1. El POS muestra la cuenta calculada por el servidor.
2. El cliente escanea el QR bancario estático del establecimiento y transfiere fuera de App Billars.
3. El cliente avisa verbalmente al cajero; no llena un formulario ni introduce una referencia en la aplicación móvil.
4. El cajero comprueba visualmente la acreditación en el medio bancario disponible.
5. En el POS selecciona cobro total o los conceptos de un cobro parcial.
6. El cajero ingresa el número del comprobante, captura o adjunta su imagen obligatoria y declara que verificó visualmente el pago.
7. El servidor vuelve a calcular la cuenta, bloquea la sesión, valida permisos, disponibilidad e idempotencia, normaliza la imagen y registra el pago.
8. El servidor publica la cuenta y el evento `pago:exitoso` mediante Socket.io después de confirmar la transacción PostgreSQL.
9. Un pago parcial mantiene la mesa y el cronómetro activos. Un pago total fija el final facturable, cubre todos los conceptos pendientes y solo libera la mesa si el saldo final es cero.

## Integridad del inventario

El producto se descuenta al registrar el consumo. Esa operación crea `detalle_consumos`, actualiza el stock y crea `kardex_movimientos` dentro de una transacción. El pago únicamente marca unidades como pagadas: no actualiza stock ni crea una segunda salida.

Por seguridad, el cobro rechaza una cuenta si encuentra un consumo sin su salida Kardex íntegra. Esto impide ocultar inconsistencias al cerrar una mesa.

## Evidencia y seguridad

- Solo ADMIN o CAJERO del establecimiento pueden registrar el pago y consultar el comprobante.
- La imagen tiene límite de tamaño y tipos admitidos; el servidor la decodifica y normaliza para no confiar solo en la extensión o el MIME declarado.
- El archivo se almacena con nombre aleatorio y no se publica como directorio estático.
- `comprobante_img_url` contiene una URL protegida de la API; la clave interna de almacenamiento se conserva separada.
- Se guarda un hash SHA-256 del archivo normalizado.
- Una clave UUID de idempotencia evita que un doble clic o reintento duplique la transferencia.
- El número de comprobante es obligatorio y único por establecimiento para impedir reutilizar una transferencia.
- El importe se calcula y valida en el servidor en centavos; el frontend no decide el total definitivo.
- La fotografía es evidencia, no una validación automática de fondos. La confirmación representa la verificación visual realizada por el cajero.

## Configuración por establecimiento

Cada local tendrá independientes:

- Código QR y datos visibles para transferencia.
- Catálogo de bebidas y productos.
- Precio de venta, costo, stock y disponibilidad.
- Mesas, tarifas y reglas operativas aprobadas.
- Pagos, comprobantes, inventario y comunicaciones en tiempo real.

Los cambios de precio solo afectan operaciones nuevas. Cada consumo conserva el nombre y precio aplicado, y cada sesión conserva la tarifa usada.

## Datos necesarios de la red Wi-Fi

No se necesitan contraseñas. Para diseñar y probar la presencia local se requiere:

1. Marca y modelo del router o equipo principal.
2. Si existe una red para clientes separada de la red administrativa.
3. Si el POS se conecta por cable o Wi-Fi y a cuál red.
4. Si los teléfonos y el POS pueden comunicarse entre sí o si existe aislamiento de clientes/AP isolation.
5. Si el router permite configuración, API, portal cautivo, lista de clientes o VLAN.
6. Si la conexión usa un solo router o repetidores/mesh y cuántos puntos de acceso existen.
7. Si hay una computadora, mini-PC o servidor local que permanezca encendido durante el horario de atención.
8. Si los clientes deben aceptar un portal cautivo antes de tener Internet.
9. Prueba desde un teléfono conectado: acceso a Internet y, si se autoriza, alcance a un servicio local del POS.

No se solicitarán claves de Wi-Fi, credenciales del router ni secretos por chat. Si se requiere configuración, se documentarán variables o pasos para que el responsable los aplique localmente.

### Información confirmada

- El POS y los teléfonos utilizarán una sola red.
- La PC del POS permanecerá encendida durante el horario de atención.
- El usuario puede conseguir la marca y el modelo del router; queda pendiente confirmar aislamiento de clientes y portal cautivo.

Esto permite proponer un servicio local mínimo en la PC del POS. La app autenticada solicitará desde la LAN una prueba de presencia de corta duración, firmada y vinculada al usuario/dispositivo; el backend verificará esa prueba y la hará caducar. La solución deberá probarse en la red real y no se considerará terminada hasta verificar que el router permite la comunicación necesaria. El secreto de firma se configurará localmente mediante variables protegidas, no se incluirá en la app móvil ni en el repositorio.

## Decisiones pendientes

- Política definitiva de redondeo del tiempo; la implementación inicial usa minuto iniciado y debe confirmarse antes de producción.
- Qué sucede exactamente cuando termina el tiempo programado.
- Retención y almacenamiento cloud definitivo de comprobantes.
- Turnos de caja requeridos antes de aceptar pagos.
- Impuestos, servicio, descuentos y factura electrónica.
