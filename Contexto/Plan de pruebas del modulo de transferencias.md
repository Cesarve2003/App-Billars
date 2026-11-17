# Plan de pruebas: cobro y validación visual de transferencias

Fecha: 2026-11-04.
Estado: pruebas automatizadas iniciales aprobadas; escenarios de PostgreSQL real, navegador y producción pendientes.

## Resultado automatizado actual

- Backend: 5 pruebas de integración aprobadas con PGlite/Supertest.
- Frontend: 12 pruebas aprobadas con Vitest/Testing Library.
- Build React correcto.
- Auditorías npm sin vulnerabilidades reportadas.
- Contrato integrado: multipart `pago` + `comprobante`, cuenta en sobre `{ cuenta }`.

Este resultado cubre los caminos principales y controles unitarios/integración local. No reemplaza los escenarios enumerados abajo ni una prueba de aceptación del usuario.

## Objetivo

Comprobar que el cajero pueda validar una transferencia con evidencia sin generar cobros duplicados, alterar dos veces el inventario o liberar una mesa con deuda.

## Preparación

1. Un establecimiento, un usuario ADMIN/CAJERO activo y un cliente.
2. Una mesa OCUPADA con sesión activa y al menos dos jugadores.
3. Dos productos con stock y consumos registrados mediante salida Kardex atómica.
4. Tarifa de tiempo congelada en la sesión.
5. Dos imágenes de prueba válidas y archivos inválidos para controles de seguridad.

## Escenarios de aceptación

| ID | Escenario | Resultado esperado |
|---|---|---|
| P-01 | Consultar cuenta del local correcto | Devuelve tiempo, productos, versión y saldo calculados por servidor |
| P-02 | Consultar sesión de otro local | 404/403 sin filtrar información |
| P-03 | Registrar consumo | Descuenta una vez y crea una sola salida Kardex |
| P-04 | Pago parcial de dos unidades | Marca solo esas unidades; no cambia stock, no detiene reloj ni libera mesa |
| P-05 | Pago parcial de tiempo | Registra intervalo no solapado y mantiene sesión activa |
| P-06 | Pago total | Fija hora final, cubre todos los pendientes y libera solo con saldo cero |
| P-07 | Cliente intenta validar | 403; solo ADMIN/CAJERO autorizado |
| P-08 | Falta imagen | 400 sin pago persistido |
| P-08A | Falta número de comprobante | 400 sin pago persistido |
| P-09 | Archivo no es imagen | 400/415 y archivo descartado |
| P-10 | Imagen demasiado grande | 413 sin efectos financieros |
| P-11 | Falta confirmación visual | 400 sin pago |
| P-12 | Monto o versión cambió | 409; POS actualiza la cuenta y solicita revisión |
| P-13 | Misma clave y misma petición | Devuelve el resultado original sin duplicar pago |
| P-14 | Misma clave y petición distinta | 409 |
| P-15 | Dos cajeros cobran el mismo concepto | Solo uno confirma; el otro recibe conflicto |
| P-16 | Consumo sin salida Kardex íntegra | Rechaza el cobro y no oculta la inconsistencia |
| P-17 | Acceso directo al archivo | Requiere JWT, rol y pertenencia al local |
| P-18 | Caída posterior al COMMIT | Evento queda en outbox y se entrega al recuperar el proceso |
| P-19 | Socket autorizado | Solo las salas del local/sesión reciben la cuenta actualizada |
| P-20 | Reintento tras error de red | No duplica pago, unidades, tiempo ni liberación |
| P-21 | Número de comprobante reutilizado | 409 y no crea un segundo pago |
| P-22 | Pago confirmado para cliente vinculado | Outbox emite `pago:exitoso` al usuario después del commit |

## Verificación manual del POS

1. Abrir la cuenta y comprobar el detalle legible en móvil/tablet/PC.
2. Elegir TOTAL y verificar que los conceptos individuales queden bloqueados.
3. Elegir PARCIAL y seleccionar cantidades, minutos y jugador opcional.
4. Usar tanto el selector de archivo como la cámara de un dispositivo compatible.
5. Visualizar la imagen antes de confirmar.
6. Confirmar que el botón permanezca deshabilitado hasta ingresar número, adjuntar foto y marcar la verificación visual.
7. Dar doble clic o reenviar después de un corte simulado y verificar idempotencia.
8. Comprobar que la interfaz muestre mesa liberada únicamente cuando lo confirme el servidor.

## Pruebas no sustituibles por PostgreSQL embebido

- Dos conexiones y dos procesos intentando cobrar simultáneamente.
- Bloqueos, índices parciales y comportamiento exacto de la versión PostgreSQL objetivo.
- Migración desde una versión anterior y restauración de respaldo.
- Almacenamiento persistente/cloud y política de retención.
- Socket.io entre varias instancias si el backend se escala.

Estas pruebas se ejecutarán en PostgreSQL real antes de declarar el módulo apto para producción.
