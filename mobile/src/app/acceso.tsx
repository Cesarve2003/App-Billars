import { useState } from 'react';
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { API_URL } from '@/lib/api';
import { firebaseConfigured } from '@/lib/firebase';
import {
  googleNativeAvailable, loginWithEmail, loginWithGoogle, registerWithEmail, requestPasswordReset,
} from '@/lib/client-auth';
import { useSession } from '@/context/session';
import { colors, spacing } from '@/theme';
import { PasswordInput } from '@/components/PasswordInput';
import { accessValidation } from '@/lib/access-validation';

type Mode = 'login' | 'register' | 'reset';

export default function AccessScreen() {
  const { completeAuthentication, hasStoredCredential } = useSession();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const submit = async () => {
    if (busy) return;
    setMessage(null);
    const validation = accessValidation(mode, { name, email, password });
    if (validation) return setMessage({ text: validation, error: true });
    setBusy(true);
    try {
      if (mode === 'login') {
        await completeAuthentication(await loginWithEmail(email, password));
      } else if (mode === 'register') {
        await registerWithEmail(name, email, password);
        setMode('login');
        setPassword('');
        setMessage({ text: 'Cuenta creada. Revisa tu correo y abre el enlace de verificación antes de ingresar.', error: false });
      } else {
        await requestPasswordReset(email);
        setMode('login');
        setMessage({ text: 'Si el correo está registrado, recibirás instrucciones para cambiar tu contraseña.', error: false });
      }
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'No se pudo completar el acceso.', error: true });
    } finally { setBusy(false); }
  };

  const changeMode = (next: Mode) => {
    setMode(next);
    setMessage(null);
    setPassword('');
  };

  const submitGoogle = async () => {
    setMessage(null);
    setBusy(true);
    try { await completeAuthentication(await loginWithGoogle()); }
    catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'No se pudo ingresar con Google.', error: true });
    } finally { setBusy(false); }
  };

  return <SafeAreaView style={styles.safe}>
    <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Image source={require('../../assets/logo-full.png')} style={styles.logo} resizeMode="contain"
          accessibilityLabel="Cue Control · Billiards App" />
        <View style={styles.copy}><Text style={styles.eyebrow}>CUE CONTROL</Text>
          <Text style={styles.title}>Tu mesa, en tiempo real</Text>
          <Text style={styles.subtitle}>Ingresa para consultar el cronómetro, consumos y saldo de tu mesa.</Text></View>

        <View style={styles.panel}>
          <View style={styles.tabs}>
            <ModeButton active={mode === 'login'} label="Ingresar" onPress={() => changeMode('login')} />
            <ModeButton active={mode === 'register'} label="Crear cuenta" onPress={() => changeMode('register')} />
          </View>
          {mode === 'register' && <TextInput accessibilityLabel="Nombre y apellido" style={styles.input} value={name} onChangeText={setName}
            maxLength={120} editable={!busy} placeholder="Nombre y apellido" placeholderTextColor={colors.muted} autoCapitalize="words" autoComplete="name" />}
          <TextInput accessibilityLabel="Correo electrónico" style={styles.input} value={email} onChangeText={setEmail} placeholder="Correo electrónico"
            maxLength={254} editable={!busy} autoCorrect={false} placeholderTextColor={colors.muted} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          {mode !== 'reset' && <PasswordInput key={mode} style={styles.input} value={password} onChangeText={setPassword}
            editable={!busy} placeholder="Contraseña" placeholderTextColor={colors.muted}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'} onSubmitEditing={submit} returnKeyType="go" />}
          {message && <Text style={[styles.message, message.error ? styles.error : styles.success]}>{message.text}</Text>}
          <Pressable accessibilityRole="button" disabled={busy || !firebaseConfigured || !API_URL}
            style={[styles.primaryButton, (busy || !firebaseConfigured || !API_URL) && styles.disabled]} onPress={submit}>
            {busy ? <ActivityIndicator color={colors.primaryDark} />
              : <Text style={styles.primaryText}>{mode === 'login' ? 'Ingresar' : mode === 'register' ? 'Crear cuenta' : 'Enviar recuperación'}</Text>}
          </Pressable>
          {mode === 'login' && <Pressable accessibilityRole="button" onPress={() => changeMode('reset')}>
            <Text style={styles.link}>¿Olvidaste tu contraseña?</Text></Pressable>}
          {mode === 'reset' && <Pressable accessibilityRole="button" onPress={() => changeMode('login')}>
            <Text style={styles.link}>Volver al ingreso</Text></Pressable>}
          <View style={styles.divider}><View style={styles.rule} /><Text style={styles.dividerText}>O</Text><View style={styles.rule} /></View>
          <Pressable accessibilityRole="button" disabled={!googleNativeAvailable || busy}
            style={[styles.googleButton, (!googleNativeAvailable || busy) && styles.disabled]} onPress={submitGoogle}>
            <Text style={styles.googleText}>{googleNativeAvailable ? 'Continuar con Google' : 'Google · requiere app de desarrollo'}</Text></Pressable>
          {!googleNativeAvailable && <Text style={styles.helper}>Expo Go no incluye el módulo nativo de Google. Instala la development build de App Billars.</Text>}
          {hasStoredCredential && <Text style={styles.helper}>La sesión guardada no pudo renovarse. Puedes ingresar nuevamente.</Text>}
        </View>

        <View style={styles.status}><StatusDot ready={Boolean(API_URL)} label="API" />
          <StatusDot ready={firebaseConfigured} label="Firebase" /></View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function ModeButton({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={onPress}
    style={[styles.tab, active && styles.tabActive]}><Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text></Pressable>;
}

function StatusDot({ ready, label }: { ready: boolean; label: string }) {
  return <View style={styles.statusItem}><View style={[styles.dot, ready ? styles.dotReady : styles.dotPending]} />
    <Text style={styles.statusText}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.lg },
  logo: { width: 168, height: 210, alignSelf: 'center', borderRadius: 12 }, copy: { gap: spacing.sm },
  eyebrow: { color: colors.primary, fontSize: 12, fontWeight: '900', letterSpacing: 1.8 },
  title: { color: colors.text, fontSize: 35, lineHeight: 40, fontWeight: '900' },
  subtitle: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  panel: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 22, padding: spacing.md, gap: spacing.md },
  tabs: { flexDirection: 'row', backgroundColor: colors.surfaceRaised, padding: 4, borderRadius: 12 },
  tab: { flex: 1, padding: 10, borderRadius: 9 }, tabActive: { backgroundColor: colors.primary },
  tabText: { color: colors.muted, textAlign: 'center', fontWeight: '800' }, tabTextActive: { color: colors.primaryDark },
  input: { color: colors.text, backgroundColor: colors.surfaceRaised, borderColor: colors.border, borderWidth: 1,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16 },
  primaryButton: { minHeight: 50, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderRadius: 12 },
  disabled: { opacity: 0.45 }, primaryText: { color: colors.primaryDark, fontWeight: '900' },
  link: { color: colors.primary, textAlign: 'center', fontWeight: '700' },
  message: { lineHeight: 19, textAlign: 'center' }, error: { color: colors.danger }, success: { color: colors.success },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, rule: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { color: colors.muted, fontSize: 11 }, googleButton: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  googleText: { color: colors.muted, fontWeight: '700', textAlign: 'center' }, helper: { color: colors.muted, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  status: { flexDirection: 'row', gap: spacing.md }, statusItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 }, dotReady: { backgroundColor: colors.success }, dotPending: { backgroundColor: colors.danger },
  statusText: { color: colors.muted, fontSize: 12 },
});
