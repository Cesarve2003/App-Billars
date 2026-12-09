import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import { deactivateNotificationDevice, logoutClientSession, registerNotificationDevice } from './api';
import { isPushForUser, type NotificationUser } from './notification-identity';
import { createPushDeviceRegistry } from './push-device-registry';
import { notificationBehavior, pushNotice, type ClientNotice } from './notification-presentation';
import { pushRegistrationFailure, registerPushDevice, type PushRegistrationStatus } from './push-registration';

const TOKEN_STORAGE_KEY = 'app-billars-fcm-token';
const CHANNEL_ID = 'tiempo-mesa-v2';

// expo-notifications eliminó las push remotas en Expo Go para Android desde SDK 53.
// Solo el development build o una app instalada pueden obtener el token FCM.
// El manifiesto servido por Metro puede incluir extra.expoGo incluso en una development build.
// Solo el módulo nativo ExpoGo identifica de forma fiable la aplicación anfitriona.
const EXPO_GO = isRunningInExpoGo();

if (EXPO_GO && __DEV__) {
  console.warn('[push] Expo Go no admite notificaciones push en Android. Abra el development build de App Billars.');
}

type ForegroundPresenter = (notice: ClientNotice) => void;
let foregroundPresenter: ForegroundPresenter | null = null;
let notificationUser: NotificationUser | null = null;

export function setNotificationUser(user: NotificationUser | null) {
  notificationUser = user;
}

export function isCurrentNotificationUser(user: NotificationUser) {
  return user.id === notificationUser?.id && user.establecimiento_id === notificationUser.establecimiento_id;
}

export function registerForegroundPresenter(presenter: ForegroundPresenter) {
  foregroundPresenter = presenter;
  return () => { if (foregroundPresenter === presenter) foregroundPresenter = null; };
}

export function presentForegroundNotice(notice: ClientNotice) {
  if (AppState.currentState !== 'active' || !foregroundPresenter) return false;
  foregroundPresenter(notice);
  return true;
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data ?? {};
    if (!isPushForUser(data, notificationUser)) return notificationBehavior(false, false, false);
    const notice = pushNotice(notification.request.identifier, notification.request.content);
    const handled = Boolean(notice && presentForegroundNotice(notice));
    return notificationBehavior(handled, notification.request.content.data?.tipo === 'DOS_MINUTOS');
  },
});

const deviceRegistry = createPushDeviceRegistry({
  readToken: () => SecureStore.getItemAsync(TOKEN_STORAGE_KEY),
  saveToken: (token) => SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token),
  register: (accessToken, token) => registerNotificationDevice(accessToken, {
    token, proveedor: 'FCM', plataforma: 'ANDROID', app_version: Constants.expoConfig?.version ?? null,
  }),
  close: (accessToken, token, refreshToken) => refreshToken
    ? logoutClientSession(refreshToken, token ?? undefined)
    : token ? deactivateNotificationDevice(accessToken, token) : Promise.resolve(),
});

export function startPushDeviceSession(accessToken: string, onStatus?: (status: PushRegistrationStatus) => void) {
  const registration = deviceRegistry.open(accessToken);
  let active = true;
  let inFlight: Promise<void> | null = null;
  const synchronize = (prompt = false): Promise<void> => {
    if (!active) return Promise.resolve();
    if (inFlight) return inFlight;
    inFlight = registerPushDevice({
      platform: Platform.OS, expoGo: EXPO_GO, configureChannels: configureAndroidChannel,
      getPermission: Notifications.getPermissionsAsync, requestPermission: Notifications.requestPermissionsAsync,
      getToken: Notifications.getDevicePushTokenAsync,
      upload: async (token) => { if (active) await registration.register(token); },
    }, prompt).then((status) => { if (active) onStatus?.(status); })
      .catch((error: unknown) => { if (active) onStatus?.(pushRegistrationFailure(error)); })
      .finally(() => { inFlight = null; });
    return inFlight;
  };
  const subscription = Platform.OS === 'android' && !EXPO_GO
    ? Notifications.addPushTokenListener((nativeToken) => {
      if (active && nativeToken.type === 'android' && typeof nativeToken.data === 'string') {
        void registration.register(nativeToken.data).then(() => {
          if (active) onStatus?.({ state: 'active', message: 'Este teléfono está registrado para recibir los avisos de tu cuenta.' });
        }).catch((error: unknown) => { if (active) onStatus?.(pushRegistrationFailure(error)); });
      }
    }) : null;
  return {
    synchronize,
    stop() {
      if (!active) return;
      active = false; registration.stop(); subscription?.remove();
    },
    close(refreshToken?: string) { return registration.close(refreshToken); },
  };
}

export async function clearSessionNotifications() {
  if (EXPO_GO || Platform.OS === 'web') return;
  Notifications.clearLastNotificationResponse();
  await Notifications.dismissAllNotificationsAsync();
}

async function configureAndroidChannel() {
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Alertas de tiempo de mesa',
    description: 'Avisos urgentes cuando una sesión programada está por terminar.',
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 300, 180, 300],
    lightColor: '#F5C451',
  });
  await Notifications.setNotificationChannelAsync('avisos-v1', {
    name: 'Consumos, pagos y novedades',
    description: 'Cambios importantes de tu mesa y publicaciones del establecimiento.',
    importance: AndroidImportance.HIGH,
    // Omitir sound conserva el sonido del sistema; 'default' se interpreta como un archivo en SDK 58.
    vibrationPattern: [0, 200],
    lightColor: '#F5C451',
  });
}
