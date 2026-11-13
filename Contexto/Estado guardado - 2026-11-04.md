# Punto de control de App Billars

Fecha: 2026-11-04.
Estado: trabajo guardado antes de reiniciar Windows.

## Implementación disponible

- Backend Express en `backend`.
- POS React/Vite en `pos-web`.
- Esquema PostgreSQL y migraciones en `backend/src/db/migrations`.
- Cobro total y parcial por productos/minutos.
- Comprobantes protegidos, JWT, aislamiento por local, Kardex, idempotencia, auditoría y outbox Socket.io.
- Catálogo y precios independientes por establecimiento definidos como requisito.
- Documentación técnica y planificación en `Contexto` y Engram.

## Última verificación aprobada

- Backend: 5 pruebas aprobadas.
- Frontend: 12 pruebas aprobadas.
- Build React: exitoso.
- Sintaxis backend: 28 archivos JavaScript verificados.
- Auditorías npm: 0 vulnerabilidades reportadas.
- Contrato integrado: multipart `pago` + `comprobante`; respuesta de cuenta `{ cuenta }`.

## Entorno instalado

- Docker Desktop 4.98.0.
- Docker CLI 29.9.2.
- Docker Compose 5.6.1.
- `Microsoft-Windows-Subsystem-Linux`: habilitado.
- `VirtualMachinePlatform`: habilitado.
- Virtualización del firmware: habilitada.

Windows necesita reiniciarse antes de iniciar Docker. El agente no realizó el reinicio.

## Retomar después del reinicio

1. Verificar `wsl --status`, `docker --version`, `docker compose version` y `docker info`.
2. Actualizar WSL si Windows lo requiere.
3. Crear `.env` desde `.env.example` y `backend/.env` desde `backend/.env.example`, usando claves locales seguras y coincidentes.
4. Ejecutar `docker compose up -d` para PostgreSQL y Redis.
5. Ejecutar `npm run db:migrate` y `npm run db:seed`.
6. Generar JWT local con `npm run dev:token`.
7. Iniciar API y POS.
8. Ejecutar prueba navegador → API → PostgreSQL real, concurrencia y regresión.

## Limitaciones pendientes

- PostgreSQL real y concurrencia multiconexión no probados todavía.
- Turnos completos de caja pendientes.
- Política definitiva de redondeo y finalización del tiempo pendiente.
- Almacenamiento cloud y retención de comprobantes pendientes.
- M01–M04 no están terminados; el corte M05 no constituye el módulo completo.

## Orden de trabajo

F0 fundamentos → M01 identidad → M02 catálogo/Kardex → M03 mesas/tiempo → M04 comandas → M05 pagos/caja → M06 móvil/presencia → M07 comunidad → M08 reportes → M09 producción multiestablecimiento.
