import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { useClientData } from '@/context/client-data';
import { useSession } from '@/context/session';
import { colors, spacing } from '@/theme';

export default function ProfileScreen() {
  const { session, signOut, pushStatus, retryPushRegistration } = useSession();
  const [checkingPush, setCheckingPush] = useState(false);
  const { connected } = useClientData();
  if (!session) return null;
  return <Screen title="Perfil" subtitle="Identidad y estado de conexión">
    <Card>{session.usuario.foto_url
      ? <Image source={{ uri: session.usuario.foto_url }} style={styles.avatar} />
      : <View style={styles.avatar}><Text style={styles.avatarText}>{initials(session.usuario.nombre)}</Text></View>}
      <Text style={styles.name}>{session.usuario.nombre}</Text><Text style={styles.muted}>{session.usuario.correo ?? 'Correo no disponible'}</Text>
      <View style={styles.detail}><Text style={styles.detailLabel}>Establecimiento</Text><Text style={styles.detailValue}>{session.usuario.establecimiento}</Text></View>
      <View style={styles.detail}><Text style={styles.detailLabel}>Tiempo real</Text><Text style={[styles.detailValue, connected && styles.connected]}>{connected ? 'Conectado' : 'Reconectando'}</Text></View></Card>
    <Card><Text style={styles.securityTitle}>Notificaciones</Text>
      <Text style={[styles.pushState, pushStatus?.state === 'active' && styles.connected]}>
        {pushStatus?.state === 'active' ? 'Activadas' : checkingPush || !pushStatus ? 'Comprobando…' : 'Requieren atención'}</Text>
      {pushStatus && <Text style={styles.muted}>{pushStatus.message}</Text>}
      <Pressable accessibilityRole="button" disabled={checkingPush}
        style={styles.pushButton} onPress={async () => {
          setCheckingPush(true);
          try { await retryPushRegistration(); } finally { setCheckingPush(false); }
        }}><Text style={styles.pushButtonText}>{checkingPush ? 'Comprobando…' : 'Reintentar notificaciones'}</Text></Pressable>
      {pushStatus?.state === 'permission-denied' && <Pressable accessibilityRole="button"
        style={styles.pushButton} onPress={() => { void Linking.openSettings().catch(() => undefined); }}>
        <Text style={styles.pushButtonText}>Abrir ajustes del teléfono</Text></Pressable>}
    </Card>
    <Card><Text style={styles.securityTitle}>Sesión segura</Text><Text style={styles.muted}>El access token permanece en memoria. La credencial de renovación se almacena cifrada mediante SecureStore.</Text>
      <Pressable accessibilityRole="button" style={styles.signOut} onPress={signOut}><Text style={styles.signOutText}>Cerrar sesión</Text></Pressable></Card>
  </Screen>;
}

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
const styles = StyleSheet.create({
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.primaryDark, fontSize: 24, fontWeight: '900' }, name: { color: colors.text, fontSize: 23, fontWeight: '900' },
  muted: { color: colors.muted, lineHeight: 20 }, detail: { flexDirection: 'row', justifyContent: 'space-between', borderTopColor: colors.border, borderTopWidth: 1, paddingTop: spacing.sm, gap: spacing.md },
  detailLabel: { color: colors.muted }, detailValue: { color: colors.text, fontWeight: '700', flex: 1, textAlign: 'right' }, connected: { color: colors.success },
  securityTitle: { color: colors.text, fontSize: 18, fontWeight: '800' }, signOut: { borderColor: colors.danger, borderWidth: 1, padding: 14, borderRadius: 12, marginTop: spacing.sm },
  pushState: { color: colors.primary, fontWeight: '800', marginVertical: spacing.sm },
  pushButton: { minHeight: 48, justifyContent: 'center', alignItems: 'center', padding: spacing.sm,
    borderWidth: 1, borderColor: colors.border, borderRadius: 12, marginTop: spacing.sm },
  pushButtonText: { color: colors.primary, fontWeight: '700' },
  signOutText: { color: colors.danger, textAlign: 'center', fontWeight: '800' },
});
