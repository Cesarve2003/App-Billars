import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { API_URL } from '@/lib/api';
import { useSession } from '@/context/session';
import { colors, spacing } from '@/theme';

export default function AccessScreen() {
  const { hasStoredCredential } = useSession();
  return <SafeAreaView style={styles.safe}>
    <View style={styles.container}>
      <Image source={require('../../assets/logo.png')} style={styles.logo} />
      <View style={styles.copy}><Text style={styles.eyebrow}>APP BILLARS</Text>
        <Text style={styles.title}>Tu mesa, en tiempo real</Text>
        <Text style={styles.subtitle}>Consulta el cronómetro, los consumos y tu pre-factura directamente desde el teléfono.</Text></View>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Acceso de jugadores</Text>
        <Text style={styles.panelText}>La aplicación está preparada para autenticación segura. Google y correo se habilitarán al configurar Firebase y el servicio de verificación.</Text>
        <Pressable accessibilityRole="button" disabled style={styles.disabledButton}><Text style={styles.disabledText}>Continuar con Google · Pendiente</Text></Pressable>
        <Pressable accessibilityRole="button" disabled style={styles.disabledButton}><Text style={styles.disabledText}>Ingresar con correo · Pendiente</Text></Pressable>
        {hasStoredCredential && <Text style={styles.warning}>Existe una credencial segura pendiente de intercambio con el proveedor de identidad.</Text>}
      </View>
      <View style={styles.status}><View style={[styles.dot, API_URL ? styles.dotReady : styles.dotPending]} />
        <Text style={styles.statusText}>{API_URL ? 'API móvil configurada' : 'Falta configurar EXPO_PUBLIC_API_URL'}</Text></View>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.lg },
  logo: { width: 86, height: 86, borderRadius: 43 },
  copy: { gap: spacing.sm },
  eyebrow: { color: colors.primary, fontSize: 12, fontWeight: '900', letterSpacing: 1.8 },
  title: { color: colors.text, fontSize: 38, lineHeight: 43, fontWeight: '900' },
  subtitle: { color: colors.muted, fontSize: 16, lineHeight: 24 },
  panel: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 22, padding: spacing.md, gap: spacing.md },
  panelTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  panelText: { color: colors.muted, lineHeight: 20 },
  disabledButton: { padding: 15, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised },
  disabledText: { color: colors.muted, fontWeight: '700', textAlign: 'center' },
  warning: { color: colors.primary, fontSize: 12, lineHeight: 18 },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 9, height: 9, borderRadius: 5 }, dotReady: { backgroundColor: colors.success }, dotPending: { backgroundColor: colors.danger },
  statusText: { color: colors.muted, fontSize: 12 },
});
