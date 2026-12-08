import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { deactivateNotificationDevice, registerNotificationDevice } from './api';

const TOKEN_STORAGE_KEY = 'app-billars-fcm-token';
const CHANNEL_ID = 'tiempo-mesa';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function synchronizePushDevice(accessToken: string) {
  if (Platform.OS !== 'android') return null;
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
    sound: 'default',
  });
}

async function uploadToken(accessToken: string, token: string) {
  await registerNotificationDevice(accessToken, {
    token, proveedor: 'FCM', plataforma: 'ANDROID',
    app_version: Constants.expoConfig?.version ?? null,
  });
  await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token);
}
