# Estado de construcción — 2026-11-13

## Resultado del inicio formal

- Repositorio Git local creado en rama `main`.
- Commit base: `0703306` (`chore: establish initial project baseline`).
- Los 32 bloques del levantamiento se consideran base aprobada para construir.
- Router diferido a M06; no bloquea F0–M05.

## Primer incremento implementado

1. Cálculo de tiempo exacto en segundos.
2. Redondeo monetario `half-up` al centavo.
3. Split Bill del tiempo por monto libre en vez de minutos seleccionados.
4. Configuración del establecimiento y tarifa desde API.
5. Escritura restringida a ADMIN y auditoría de valores anteriores/nuevos.
6. Tema Dark Luxury aplicado al corte POS existente.
7. Ruta estable `pos-web/public/logo.png` con marcador provisional reemplazable.

## Estado de pruebas

- Backend embebido PGlite: pruebas de aislamiento, configuración, cálculo, Kardex, pagos y outbox.
- Frontend Vitest: utilidades, API, cuenta, formulario y aplicación.
- Build Vite de producción.
- PostgreSQL/Redis reales continúan bloqueados hasta terminar WSL/Docker.

## Deuda conocida del prototipo

- Transferencias aún se validan inmediatamente en el corte anterior; deben pasar a `PENDIENTE` con aprobación posterior.
- Imagen todavía obligatoria en el corte anterior; debe ser opcional.
- Falta número de comprobante único por establecimiento.
- Falta turno de caja obligatorio, reservas de conceptos por 15 minutos y pagos mixtos.
- El acceso por token manual es únicamente una herramienta temporal de desarrollo.

## Próximo incremento

Completar configuración administrativa de mesas/catálogo y rediseñar transferencias pendientes antes de considerar M05 terminado.

## Incremento posterior — configuración visible

- API para listar, crear y actualizar mesas por establecimiento.
- Solo ADMIN puede crear, activar, desactivar o enviar mesas a mantenimiento.
- Se bloquean números duplicados y cambios operativos sobre mesas ocupadas.
- Toda creación/modificación queda auditada.
- Pantalla POS para editar datos comerciales, tarifa, moneda, zona horaria y estado abierto/cerrado.
- Pantalla POS para agregar mesas, activar/desactivar y administrar mantenimiento.
- POS local disponible en `http://localhost:5173` para revisión visual.

La pantalla usa la API real; mientras WSL/Docker siga pendiente no se puede guardar contra PostgreSQL real. No se añadieron datos simulados para ocultar este bloqueo.

## Incremento posterior — catálogo e inventario

- Categorías configurables por establecimiento.
- Proveedores básicos con contacto, teléfono y correo.
- Productos con categoría, precio de venta, costo de referencia, stock mínimo y estado activo.
- Edición administrativa de precio, costo, stock mínimo y disponibilidad.
- Entradas Kardex atómicas con proveedor, cantidad, costo unitario/total, fecha y observaciones obligatorias.
- Ajustes por conteo físico con diferencia, motivo y auditoría; stock negativo prohibido.
- Indicador visual de stock bajo.
- Pantalla **Catálogo** incorporada al POS local que ya se ejecuta en `http://localhost:5173`.

Estado de verificación después de este incremento: backend 9 pruebas, frontend 15 pruebas y build Vite correcto.
