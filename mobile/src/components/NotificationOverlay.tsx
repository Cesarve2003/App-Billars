import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useClientData } from '@/context/client-data';
import { registerForegroundPresenter } from '@/lib/notifications';
import { EMPTY_NOTICE_QUEUE, enqueueNotice, type ClientNotice } from '@/lib/notification-presentation';
import { colors, spacing } from '@/theme';
import { NotificationIcon } from './NotificationIcon';

const accents = { gold: colors.primary, success: colors.success, danger: colors.danger, info: '#89c8e8' };

export function NotificationOverlay() {
  const { refresh } = useClientData();
  const [queue, setQueue] = useState(EMPTY_NOTICE_QUEUE);
  const add = useCallback((notice: ClientNotice) => setQueue((current) => enqueueNotice(current, notice)), []);
  const dismiss = useCallback(() => setQueue((current) => ({ ...current, items: current.items.slice(1) })), []);

  useEffect(() => registerForegroundPresenter((notice) => {
    add(notice);
    if (notice.kind !== 'news') void refresh();
  }), [add, refresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setQueue((current) => ({ ...current, items: [] }));
    });
    return () => subscription.remove();
  }, []);

  const notice = queue.items[0];
  if (!notice) return null;
  return <SafeAreaView pointerEvents="box-none" edges={['top', 'left', 'right']} style={styles.overlay}>
    <NotificationCard key={notice.id} notice={notice} remaining={queue.items.length - 1} onDismiss={dismiss} />
  </SafeAreaView>;
}

function NotificationCard({ notice, remaining, onDismiss }: {
  notice: ClientNotice; remaining: number; onDismiss: () => void;
}) {
  const [progress] = useState(() => new Animated.Value(0));
  const [screenReader, setScreenReader] = useState<boolean | null>(null);
  const accent = accents[notice.tone];

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((enabled) => { if (mounted) setScreenReader(enabled); })
      .catch(() => { if (mounted) setScreenReader(true); });
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    void AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (!mounted) return;
      Animated.timing(progress, { toValue: 1, duration: reduceMotion ? 0 : 220, useNativeDriver: true }).start();
    }).catch(() => { if (mounted) progress.setValue(1); });
    return () => { mounted = false; subscription.remove(); progress.stopAnimation(); };
  }, [progress]);

  useEffect(() => {
    // Los avisos urgentes y los lectores de pantalla no pierden la tarjeta por un temporizador.
    if (notice.urgent || screenReader !== false) return;
    const timer = setTimeout(onDismiss, 9000);
    return () => clearTimeout(timer);
  }, [notice.urgent, screenReader, onDismiss]);

  function open() {
    onDismiss();
    router.push(notice.destination);
  }

  return <Animated.View accessibilityLiveRegion={notice.urgent ? 'assertive' : 'polite'}
    style={[styles.card, { borderColor: `${accent}66`, opacity: progress,
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-22, 0] }) }] }]}>
    <View style={[styles.accent, { backgroundColor: accent }]} />
    <View style={styles.header}>
      <Image source={require('../../assets/logo.png')} style={styles.logo} resizeMode="contain" accessibilityLabel="Cue Control" />
      <Text style={styles.brand}>CUE CONTROL</Text>
      <Text style={styles.now}>{remaining ? `+${remaining} AVISOS` : 'AHORA'}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar notificación" onPress={onDismiss}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}><Text style={styles.closeText}>×</Text></Pressable>
    </View>
    <View style={styles.content}>
      <View style={[styles.icon, { backgroundColor: `${accent}14`, borderColor: `${accent}33` }]}>
        <NotificationIcon kind={notice.kind} color={accent} />
      </View>
      <View style={styles.copy}><Text style={[styles.label, { color: accent }]}>{notice.label}</Text>
        <Text style={styles.title}>{notice.title}</Text><Text style={styles.body} numberOfLines={4}>{notice.body}</Text>
      </View>
    </View>
    <View style={styles.footer}>
      <View style={styles.status}><View style={[styles.dot, { backgroundColor: accent }]} />
        <Text style={styles.statusText}>{notice.urgent ? 'Requiere tu atención' : 'Información del establecimiento'}</Text></View>
      <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => [styles.action,
        { backgroundColor: `${accent}18`, borderColor: `${accent}44` }, pressed && styles.pressed]}>
        <Text style={[styles.actionText, { color: accent }]}>{notice.action}  →</Text>
      </Pressable>
    </View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 100, padding: spacing.sm, alignItems: 'center' },
  card: { width: '100%', maxWidth: 520, backgroundColor: '#151b17', borderWidth: 1, borderRadius: 22,
    paddingHorizontal: spacing.md, paddingBottom: spacing.md, overflow: 'hidden',
    boxShadow: '0px 12px 32px rgba(0, 0, 0, 0.45)' },
  accent: { position: 'absolute', top: 20, left: 0, width: 3, bottom: 20, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 5 },
  logo: { width: 28, height: 28, borderRadius: 6 },
  brand: { color: colors.muted, fontSize: 10, letterSpacing: 1.5, fontWeight: '800', flex: 1 },
  now: { color: colors.muted, fontSize: 9, fontWeight: '700', letterSpacing: 0.6 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  closeText: { color: colors.muted, fontSize: 25, lineHeight: 28 },
  pressed: { opacity: 0.65 },
  content: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  icon: { width: 52, height: 52, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 4 },
  label: { fontSize: 9, letterSpacing: 1.1, fontWeight: '900' },
  title: { color: colors.text, fontSize: 19, lineHeight: 24, fontWeight: '900' },
  body: { color: '#bcc5bd', fontSize: 13, lineHeight: 19 },
  footer: { marginTop: spacing.md, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#ffffff0d',
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  statusText: { color: colors.muted, fontSize: 10 },
  action: { minHeight: 44, paddingHorizontal: 13, borderRadius: 12, borderWidth: 1, justifyContent: 'center' },
  actionText: { fontSize: 12, fontWeight: '800' },
});
