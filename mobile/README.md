# App Billars móvil

Aplicación del cliente construida con Expo SDK 58, React Native y Expo Router.

## Incluido

- Firebase Authentication real para registro, correo verificado, ingreso y recuperación de contraseña.
- Intercambio del ID token Firebase por una sesión propia: refresh token rotatorio en `expo-secure-store` y access token solo en memoria.
- Consulta aislada de la mesa vinculada al usuario mediante `GET /api/mi-mesa`.
- Cronómetro local proyectado desde la hora canónica del servidor.
- Jugadores, consumos, saldo y pre-factura.
- Historial personal de sesiones.
- Socket.io para cambios de mesa, cuenta y pagos.
- Registro seguro del token nativo FCM, canal Android de alta prioridad y alerta sonora al restar dos minutos.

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

Las variables `EXPO_PUBLIC_FIREBASE_*` y `google-services.json` contienen configuración pública de la aplicación Firebase. Nunca coloque una cuenta de servicio o clave privada en la aplicación móvil. Para Expo Build, `GOOGLE_SERVICES_JSON` debe ser una variable de archivo que apunte a `google-services.json`; `app.config.js` usa ese archivo y conserva el fallback local ignorado por Git.

## Validación

```powershell
npm run typecheck
npm test
npx expo-doctor
npx expo export --platform android
```

## Google Sign-In, FCM y development build

Correo/contraseña, verificación y recuperación funcionan con Firebase JS SDK dentro de Expo Go. Google Sign-In usa `react-native-nitro-google-signin` y Android Credential Manager. Las notificaciones usan `expo-notifications` y `getDevicePushTokenAsync()` para entregar el token FCM al backend. Ambos flujos requieren una development build y no se validan dentro de Expo Go.

El proyecto EAS es `@cesar20/app-billars-cliente`. `google-services.json` se mantiene fuera de Git y se carga en EAS como la variable de archivo secreta `GOOGLE_SERVICES_JSON`.

```powershell
# Expo Go, solo para probar funciones sin módulos nativos
npm run start:go

# Development build instalada, incluye Google Sign-In y notificaciones FCM
npm run start:dev-client

# Crear APK de desarrollo en EAS
npx eas-cli@latest build --platform android --profile development
```
