# Configuración por establecimiento

Fecha: 2026-11-04.
Estado: requisitos confirmados y propuestas pendientes de implementación.

## Principio

Cada local administra sus datos operativos. Un cambio en el local A no modifica automáticamente el catálogo, existencias, tarifas, QR o sesiones del local B. Los usuarios con acceso a varios locales deben seleccionar un contexto autorizado; la API no confiará únicamente en el identificador enviado por el navegador.

## Catálogo de bebidas y productos

Desde el apartado de configuración/inventario se podrá:

1. Agregar bebidas y otros productos.
2. Editar nombre, categoría, precio de venta, costo de compra, stock mínimo y disponibilidad.
3. Registrar entradas con proveedor, cantidad, costo y observaciones obligatorias.
4. Desactivar productos sin borrar ventas ni movimientos históricos.
5. Consultar stock y Kardex únicamente del local seleccionado.

Los precios editados aplican a nuevos consumos. Cada consumo conserva una instantánea del nombre y precio utilizado. No se reescriben cuentas anteriores.

## Tarifas de mesas

Desde configuración se podrá editar la tarifa aplicable según el modelo que se apruebe: por mesa, tipo de mesa o franja. La sesión captura la tarifa al abrirse; cambiarla no altera una sesión ya iniciada ni las sesiones históricas.

Antes de implementar el cálculo definitivo se debe decidir:

- Cobro por minuto, fracción o bloque.
- Redondeo.
- Tarifas por horario o tipo de mesa.
- Tratamiento del excedente al terminar un tiempo programado.

## Transferencias

Cada establecimiento podrá configurar:

- Imagen del QR estático.
- Nombre visible del titular y banco, sin almacenar credenciales bancarias.
- Métodos habilitados, por ejemplo DeUna o Banco Pichincha.
- Política autorizada de comprobación y conservación del comprobante.

El QR solo inicia el pago externo. App Billars no accede a la banca ni valida fondos automáticamente.

## Branding

El nombre confirmado es **App Billars**. Mientras el logo esté en diseño se usará un marcador provisional claramente reemplazable. El archivo definitivo se configurará por establecimiento si en el futuro cada local necesita identidad propia.

## Seguridad y auditoría

- ADMIN administra precios y configuraciones sensibles.
- Debe decidirse si CAJERO puede crear productos o solo operar los existentes.
- Cada cambio sensible registra valor anterior, valor nuevo, usuario, local y fecha.
- Los reportes usan precios históricos, no el valor actual del catálogo.
- No se permite borrar físicamente registros transaccionales para ocultar el historial.
