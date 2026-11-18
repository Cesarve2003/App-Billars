# App Billars móvil

Aplicación del cliente construida con Expo SDK 58, React Native y Expo Router.

## Incluido

- Navegación protegida y sesión preparada para un proveedor de identidad real.
- Refresh token preparado para almacenamiento cifrado con `expo-secure-store`; access token solo en memoria.
- Consulta aislada de la mesa vinculada al usuario mediante `GET /api/mi-mesa`.
- Cronómetro local proyectado desde la hora canónica del servidor.
- Jugadores, consumos, saldo y pre-factura.
- Historial personal de sesiones.
- Socket.io para cambios de mesa, cuenta y pagos.

## Configuración local

```powershell
Copy-Item .env.example .env.local
npm install
npm start
```

Configure `EXPO_PUBLIC_API_URL` según el dispositivo:

- Emulador Android: `http://10.0.2.2:3000`.
- Teléfono físico: IP LAN del equipo, por ejemplo `http://192.168.1.20:3000`.

La API debe escuchar en una interfaz accesible desde el dispositivo para pruebas LAN. No coloque secretos en variables `EXPO_PUBLIC_*`.

## Validación

```powershell
npm run typecheck
npm test
npx expo-doctor
npx expo export --platform android
```

## Identidad pendiente

No existe un login simulado. Las rutas de la aplicación están preparadas, pero Google OAuth, correo verificado, recuperación y renovación móvil se activarán cuando exista un proyecto Firebase y sus credenciales reales.
