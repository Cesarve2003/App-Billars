import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { deactivateNotificationDevice, registerNotificationDevice } from './api';

const TOKEN_STORAGE_KEY = 'app-billars-fcm-token';
const CHANNEL_ID = 'tiempo-mesa-v2';

// expo-notifications eliminó las push remotas en Expo Go para Android desde SDK 53.
// Solo el development build o una app instalada pueden obtener el token FCM.
const EXPO_GO = Platform.OS === 'android'
  && (Constants.appOwnership === 'expo' || Constants.expoGoConfig != null);

if (EXPO_GO && __DEV__) {
  console.warn('[push] Expo Go no admite notificaciones push en Android. Abra el development build de App Billars.');
}

const NOOP_SUBSCRIPTION = { remove: () => undefined };

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function synchronizePushDevice(accessToken: string) {
  if (Platform.OS !== 'android' || EXPO_GO) return null;
  await configureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
  if (!permission.granted) return null;
  const nativeToken = await Notifications.getDevicePushTokenAsync();
  if (nativeToken.type !== 'android' || typeof nativeToken.data !== 'string') return null;
  await uploadToken(accessToken, nativeToken.data);
  return nativeToken.data;
}

export function listenForPushTokenChanges(accessToken: string) {
  if (Platform.OS !== 'android' || EXPO_GO) return NOOP_SUBSCRIPTION;
  return Notifications.addPushTokenListener((nativeToken) => {
    if (nativeToken.type === 'android' && typeof nativeToken.data === 'string') {
      void uploadToken(accessToken, nativeToken.data).catch(() => undefined);
    }
  });
}

export async function deactivateCurrentPushDevice(accessToken: string) {
  if (Platform.OS !== 'android') return;
  const token = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
  if (!token) return;
  await deactivateNotificationDevice(accessToken, token);
  await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY);
}

async function configureAndroidChannel() {
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Alertas de tiempo de mesa',
    description: 'Avisos urgentes cuando una sesión programada está por terminar.',
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 300, 180, 300],
    lightColor: '#F5C451',
  });
}

async function uploadToken(accessToken: string, token: string) {
  await registerNotificationDevice(accessToken, {
    token, proveedor: 'FCM', plataforma: 'ANDROID',
    app_version: Constants.expoConfig?.version ?? null,
  });
  await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token);
}
