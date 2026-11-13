# App Billars

Plataforma multiestablecimiento para gestionar mesas de billar, tiempo de juego, consumos, inventario Kardex, cobros y experiencia móvil del cliente.

## Estado actual

La implementación comenzó por un corte vertical del módulo de cobro y validación visual de transferencias. Este corte incluye el esquema PostgreSQL, API Express y una interfaz React del POS. No representa todavía la aplicación completa ni un módulo cerrado para producción.

## Aplicaciones

- `backend`: API REST, PostgreSQL, almacenamiento protegido de comprobantes y Socket.io.
- `pos-web`: panel React para consultar la cuenta, seleccionar conceptos y validar transferencias.
- `mobile`: se añadirá en las fases de identidad, mesas y experiencia móvil.
- `Contexto`: propuesta original, análisis integral y decisiones de diseño.

## Regla principal del cobro

1. El consumo descuenta inventario y crea Kardex cuando se agrega a la mesa.
2. El pago no descuenta inventario nuevamente.
3. Un pago parcial cubre productos o tiempo seleccionados, pero mantiene la sesión y mesa activas.
4. Un pago total fija el final facturable y libera la mesa solo si no queda saldo.
5. La fotografía sirve como respaldo; el cajero confirma que verificó visualmente la acreditación bancaria.

## Desarrollo local

Requisitos previstos:

- Node.js 22 o superior.
- PostgreSQL 17 recomendado.
- Redis se incorporará al avanzar en cronómetros, presencia y escalado de Socket.io.

Pasos generales, una vez finalizada la integración actual:

```powershell
npm install
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
docker compose up -d
npm run db:migrate
npm run db:seed
npm run dev:api
npm run dev:pos
```

La contraseña de `backend/.env` dentro de `DATABASE_URL` debe coincidir con `POSTGRES_PASSWORD` de `.env`.

No utilizar secretos de ejemplo. `JWT_SECRET` debe ser aleatorio y tener al menos 32 caracteres. Las credenciales y códigos QR reales no se guardan en el repositorio.

## Documentación

- `Contexto/Analisis integral y plan de implementacion.md`
- `Contexto/Diseno de cobro y validacion visual de transferencias.md`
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
