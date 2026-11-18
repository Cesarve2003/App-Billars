import * as SecureStore from 'expo-secure-store';

const REFRESH_TOKEN_KEY = 'app_billars_mobile_refresh';

export const refreshTokenStore = {
  read: () => SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  save: (token: string) => SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  }),
  clear: () => SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
};
