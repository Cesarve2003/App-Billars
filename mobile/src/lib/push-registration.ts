export type PushRegistrationStatus = {
  state: 'active' | 'permission-denied' | 'expo-go' | 'unsupported' | 'error';
  message: string;
};

type Permission = { granted: boolean; canAskAgain: boolean; status: string };
type Dependencies = {
  platform: string;
  expoGo: boolean;
  configureChannels: () => Promise<void>;
  getPermission: () => Promise<Permission>;
  requestPermission: () => Promise<Permission>;
  getToken: () => Promise<{ type: string; data: unknown }>;
  upload: (token: string) => Promise<unknown>;
};

export async function registerPushDevice(dependencies: Dependencies, prompt = false): Promise<PushRegistrationStatus> {
  if (dependencies.platform !== 'android') return { state: 'unsupported', message: 'Las notificaciones push están disponibles en Android.' };
  if (dependencies.expoGo) return { state: 'expo-go', message: 'Expo Go no recibe push. Abre la app instalada de App Billars.' };
  await dependencies.configureChannels();
  const current = await dependencies.getPermission();
  const permission = !current.granted && current.canAskAgain && (prompt || current.status === 'undetermined')
    ? await dependencies.requestPermission() : current;
  if (!permission.granted) return { state: 'permission-denied', message: 'Permiso de notificaciones desactivado. Habilítalo en los ajustes del teléfono.' };
  const token = await dependencies.getToken();
  if (token.type !== 'android' || typeof token.data !== 'string' || !token.data) {
    throw new Error('FCM_TOKEN_NO_DISPONIBLE');
  }
  await dependencies.upload(token.data);
  return { state: 'active', message: 'Este teléfono está registrado para recibir los avisos de tu cuenta.' };
}

export function pushRegistrationFailure(error: unknown): PushRegistrationStatus {
  const expired = error && typeof error === 'object' && 'status' in error && error.status === 401;
  return { state: 'error', message: expired
    ? 'Tu acceso venció. Cierra e inicia sesión para volver a registrar las notificaciones.'
    : 'No se pudo registrar este teléfono para notificaciones. Revisa la conexión y reintenta.' };
}
