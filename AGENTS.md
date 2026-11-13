# AGENTS.md - Directivas y Contexto de Desarrollo para App Billars

## 1. Visión General del Proyecto
- **Nombre del Sistema:** App Billars.
- **Propósito:** Sistema de gestión POS, control de tiempos en tiempo real e integración comunitaria para centros de billar, desarrollado como proyecto de desarrollo de software para la **ESPAM MFL**.
- **Arquitectura:** Sistema desacoplado multi-perspectiva:
  1. **Panel Administrador (POS Web):** Mostrador, control de mesas, caja, inventario Kardex y validación manual de pagos.
  2. **App Móvil del Cliente (React Native):** Visualización de cronómetros en vivo, consumos, chat global de jugadores, feed de noticias y pre-facturación.
  3. *Referencia contextual* Toma como referencia C:\App Billars\Contexto

## 2. Pila Tecnológica (Tech Stack)
- **Backend:** Node.js con Express (API RESTful modular).
- **Comunicación en Tiempo Real:** Socket.io (WebSockets para cronómetros, actualización de estado de mesas, comandas y chat global).
- **Notificaciones Push:** Firebase Cloud Messaging (FCM) para alertas de finalización de tiempo (ej. 2 minutos antes).
- **Frontend Administrador:** React.js (Panel Web responsivo para mostrador).
- **Frontend Cliente:** React Native / Expo (Aplicación móvil nativa para Android e iOS).
- **Base de Datos Relacional:** PostgreSQL (Persistencia de usuarios, mesas, sesiones, consumos, Kardex, transacciones y feed).
- **Caché / Volátil:** Redis (Estado en vivo de cronómetros y usuarios detectados en la red Wi-Fi local).

## 3. Reglas de Negocio Clave
1. **Capacidad por Mesa:** Cada mesa acepta de **2 a 4 jugadores** vinculados simultáneamente.
2. **Control de Tiempo Avanzado:**
   - **Tiempo Libre:** Cronómetro abierto hasta el cierre manual.
   - **Tiempo Programado:** Cuenta regresiva con alerta previa dual (pantalla/sonido en POS y notificación Push FCM al móvil al restar 2 minutos).
   - **Inicio Retroactivo:** Posibilidad de ajustar la hora de inicio (ej. revisión de cámaras) para que el cronómetro empiece a contabilizar con tiempo transcurrido.
3. **Presencia Local y Asignación:**
   - Detección de usuarios autenticados mediante la red Wi-Fi local.
   - Posibilidad de registro exprés en el POS para clientes ocasionales sin aplicación (alias temporal).
4. **Inventario (Kardex):**
   - Entradas de stock con fecha, proveedor, costo unitario, costo total y **campo obligatorio de observaciones**.
   - Salidas automáticas de inventario asociadas a comisiones y consumos de mesa.
5. **Módulo de Cobro Parcial (*Split Bill*):**
   - Selección granular de ítems (porciones de tiempo o bebidas específicas) para cobros independientes por jugador.
   - La mesa se libera únicamente al saldar el 100% de la cuenta.
6. **Validación de Pagos:**
   - Sin pasarelas automáticas de alta comisión. Flujo basado en transferencias bancarias directas (DeUna / Banco Pichincha) con **carga de captura de pantalla/foto del comprobante** en el POS por parte del cajero como respaldo contable.
7. **Social y Fidelización:**
   - Muro/Feed de noticias y torneos administrado desde el POS.
   - Chat global de jugadores en tiempo real con herramientas de moderación (silenciar/fijar mensajes).

## 4. Identidad Visual y Avatares
- **Branding Oficial:** El logo oficial del negocio debe incluirse en la cabecera del Panel POS Web, pantalla de inicio de sesión de la app móvil y encabezado de pre-facturación digital.
- **Fotografía de Perfil:** Al autenticarse mediante Google OAuth 2.0, se almacena la URL de la imagen del usuario (`foto_url`) en PostgreSQL para mostrar avatares circulares en el Chat Global, perfil de usuario y en la bandeja de asignación de jugadores en el POS.

## 5. Estándares de Código y Directrices para la IA
- Mantener una arquitectura en capas: `/controllers`, `/routes`, `/services`, `/models` y `/sockets`.
- Implementar validaciones de datos en todos los endpoints de Express.
- Asegurar transacciones atómicas (`BEGIN ... COMMIT`) en PostgreSQL al realizar modificaciones simultáneas (ej. registrar pago, actualizar Kardex y liberar mesa).
- Mantener las firmas de seguridad JWT para proteger las rutas privadas de la API.