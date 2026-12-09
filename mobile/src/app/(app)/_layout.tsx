import { Tabs } from 'expo-router';
import { Text, type ColorValue } from 'react-native';
import { ClientDataProvider } from '@/context/client-data';
import { useSession } from '@/context/session';
import { NotificationOverlay } from '@/components/NotificationOverlay';
import { PaymentSuccessModal } from '@/components/PaymentSuccessModal';
import { useNotificationNavigation } from '@/hooks/use-notification-navigation';
import { colors } from '@/theme';

function createTabIcon(value: string) {
  function TabIcon({ color }: { color: ColorValue }) {
    return <Text style={{ color, fontSize: 18 }}>{value}</Text>;
  }
  return TabIcon;
}

export default function AppLayout() {
  const { session } = useSession();
  useNotificationNavigation();
  return <ClientDataProvider key={`${session?.usuario.establecimiento_id}:${session?.usuario.id}`}><Tabs screenOptions={{
    headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
    tabBarHideOnKeyboard: true,
    tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, height: 68, paddingTop: 6 },
    tabBarLabelStyle: { fontSize: 11, fontWeight: '700', paddingBottom: 7 },
  }}>
    <Tabs.Screen name="mesa" options={{ title: 'Mi mesa', tabBarIcon: createTabIcon('●') }} />
    <Tabs.Screen name="feed" options={{ title: 'Novedades', tabBarIcon: createTabIcon('◆') }} />
    <Tabs.Screen name="chat" options={{ title: 'Chat', tabBarIcon: createTabIcon('✦') }} />
    <Tabs.Screen name="cuenta" options={{ title: 'Pre-factura', tabBarIcon: createTabIcon('$') }} />
    <Tabs.Screen name="historial" options={{ title: 'Historial', tabBarIcon: createTabIcon('≡') }} />
    <Tabs.Screen name="perfil" options={{ title: 'Perfil', tabBarIcon: createTabIcon('○') }} />
  </Tabs><NotificationOverlay /><PaymentSuccessModal /></ClientDataProvider>;
}
