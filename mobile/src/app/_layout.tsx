import { router, Stack } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SessionProvider, useSession } from '@/context/session';
import { colors } from '@/theme';

export default function RootLayout() {
  useNotificationNavigation();
  return <SessionProvider><StatusBar style="light" /><RootNavigator /></SessionProvider>;
}

function useNotificationNavigation() {
  useEffect(() => {
    function openNotification(notification: Notifications.Notification) {
      if (notification.request.content.data?.tipo === 'DOS_MINUTOS') router.push('/(app)/mesa');
    }
    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse?.notification) {
      openNotification(lastResponse.notification);
      Notifications.clearLastNotificationResponse();
    }
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      openNotification(response.notification);
      Notifications.clearLastNotificationResponse();
    });
    return () => subscription.remove();
  }, []);
}

function RootNavigator() {
  const { session, loading } = useSession();
  if (loading) return <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /></View>;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
    <Stack.Screen name="index" />
    <Stack.Protected guard={Boolean(session)}><Stack.Screen name="(app)" /></Stack.Protected>
    <Stack.Protected guard={!session}><Stack.Screen name="acceso" /></Stack.Protected>
  </Stack>;
}

const styles = StyleSheet.create({ loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background } });
