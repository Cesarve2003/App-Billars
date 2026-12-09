import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StateMessage } from '@/components/StateMessage';
import { useClientData } from '@/context/client-data';
import { useSession } from '@/context/session';
import { getChatMessages, reportChatMessage, sendChatMessage } from '@/lib/api';
import { chronologicalMessages, isNearLatest } from '@/lib/chat';
import { colors, spacing } from '@/theme';
import type { ChatMessage } from '@/types';

export default function ChatScreen() {
  const { session } = useSession();
  const { chatRevision, connected } = useClientData();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showJump, setShowJump] = useState(false);
  const list = useRef<FlatList<ChatMessage>>(null);
  const followLatest = useRef(true);
  const requestSequence = useRef(0);
  const orderedMessages = useMemo(() => chronologicalMessages(messages), [messages]);
  const pinned = orderedMessages.filter((message) => message.fijado);

  const load = useCallback(async () => {
    if (!session) return;
    const sequence = ++requestSequence.current;
    setLoading(true);
    try {
      const response = await getChatMessages(session.accessToken);
      if (sequence !== requestSequence.current) return;
      setMessages(response.mensajes);
      setError(null);
    } catch (requestError) {
      if (sequence !== requestSequence.current) return;
      setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar el chat.');
    } finally { if (sequence === requestSequence.current) setLoading(false); }
  }, [session]);
  useFocusEffect(useCallback(() => {
    if (chatRevision >= 0) void load();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void load(); });
    return () => { subscription.remove(); requestSequence.current += 1; };
  }, [load, chatRevision]));

  function scrollToLatest() {
    followLatest.current = true;
    setShowJump(false);
    list.current?.scrollToEnd({ animated: false });
  }

  async function send() {
    const content = draft.trim();
    if (!session || !content || sending) return;
    setSending(true); setError(null); setNotice(null);
    const sentDraft = draft;
    try {
      await sendChatMessage(session.accessToken, content);
      setDraft((current) => current === sentDraft ? '' : current);
      followLatest.current = true;
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo enviar el mensaje.');
    } finally { setSending(false); }
  }

  async function submitReport() {
    const reason = reportReason.trim();
    if (!session || !reportingId || reason.length < 3 || sending) return;
    setSending(true); setError(null); setNotice(null);
    try {
      const result = await reportChatMessage(session.accessToken, reportingId, reason);
      setNotice(result.reporte.repetido ? 'Este mensaje ya tenía un reporte pendiente.' : 'Reporte enviado a moderación.');
      setReportingId(null); setReportReason('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo enviar el reporte.');
    } finally { setSending(false); }
  }

  return <SafeAreaView style={styles.safe} edges={['top']}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={styles.header}><View style={styles.roomIcon}><Text style={styles.roomIconText}>8</Text></View>
        <View style={styles.heading}><Text style={styles.title}>Chat global</Text>
          <View style={styles.live}><View style={[styles.dot, connected && styles.dotLive]} />
            <Text style={styles.liveText}>{connected ? 'En vivo · Sala del establecimiento' : 'Reconectando…'}</Text></View></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Actualizar chat" disabled={loading}
          style={styles.refresh} onPress={() => { void load(); }}><Text style={styles.refreshText}>↻</Text></Pressable>
      </View>
      {pinned[0] && <View style={styles.pinnedBanner}><Text style={styles.pinned}>FIJADO{pinned.length > 1 ? ` · ${pinned.length} mensajes` : ''}</Text>
        <Text style={styles.pinnedText} numberOfLines={2}>{pinned[0].autor.nombre}: {pinned[0].contenido}</Text></View>}
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {notice && <Text accessibilityLiveRegion="polite" style={styles.noticeText}>{notice}</Text>}
      <FlatList ref={list} style={styles.messages} contentContainerStyle={styles.messageList}
        data={orderedMessages} keyExtractor={(message) => message.id}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshing={loading} onRefresh={() => { void load(); }} scrollEventThrottle={100}
        onScroll={({ nativeEvent }) => {
          const near = isNearLatest(nativeEvent.contentSize.height, nativeEvent.layoutMeasurement.height, nativeEvent.contentOffset.y);
          followLatest.current = near;
          setShowJump(!near);
        }}
        onLayout={() => { if (followLatest.current) list.current?.scrollToEnd({ animated: false }); }}
        onContentSizeChange={() => { if (followLatest.current) list.current?.scrollToEnd({ animated: false }); }}
        ListEmptyComponent={<View style={styles.empty}><StateMessage loading={loading}
          title={loading ? 'Consultando mensajes…' : 'Todavía no hay mensajes'}
          detail={loading ? undefined : 'Inicia la conversación con otros jugadores.'} /></View>}
        renderItem={({ item: message }) => <View style={[styles.messageRow, message.es_propio && styles.ownRow]}>
          {!message.es_propio && (message.autor.foto_url
            ? <Image source={{ uri: message.autor.foto_url }} style={styles.avatar} />
            : <View style={styles.avatar}><Text style={styles.avatarText}>{initials(message.autor.nombre)}</Text></View>)}
          <View style={[styles.bubble, message.es_propio && styles.ownBubble]}>
            <Text style={[styles.author, message.es_propio && styles.ownAuthor]}>{message.es_propio ? 'Tú' : message.autor.nombre}</Text>
            {message.fijado && <Text style={styles.pinned}>MENSAJE FIJADO</Text>}
            <Text style={styles.content}>{message.contenido}</Text>
            <View style={styles.messageFooter}><Text style={styles.date}>{formatDate(message.creado_en)}</Text>
              {!message.es_propio && <Pressable accessibilityRole="button" accessibilityLabel={`Reportar mensaje de ${message.autor.nombre}`}
                style={styles.reportButton} onPress={() => {
                  setReportingId(message.id); setReportReason(''); setNotice(null);
                }}><Text style={styles.reportLink}>Reportar</Text></Pressable>}
            </View>
          </View>
        </View>} />
      {showJump && <Pressable accessibilityRole="button" style={styles.jump} onPress={scrollToLatest}>
        <Text style={styles.jumpText}>Ir al último mensaje ↓</Text></Pressable>}
      <View style={styles.composerDock}>
        {reportingId ? <View style={styles.reportBox}>
          <View style={styles.reportHeading}><Text style={styles.reportTitle}>Reportar mensaje</Text>
            <Pressable accessibilityRole="button" style={styles.cancelReport} disabled={sending} onPress={() => setReportingId(null)}>
              <Text style={styles.reportLink}>Cancelar</Text></Pressable></View>
          <TextInput accessibilityLabel="Motivo del reporte" style={styles.composer} multiline maxLength={500}
            placeholder="Explica el motivo del reporte…" placeholderTextColor={colors.muted}
            value={reportReason} onChangeText={setReportReason} />
          <Pressable accessibilityRole="button" disabled={sending || reportReason.trim().length < 3}
            style={[styles.secondaryButton, (sending || reportReason.trim().length < 3) && styles.disabled]}
            onPress={() => { void submitReport(); }}><Text style={styles.secondaryButtonText}>Enviar reporte</Text></Pressable>
        </View> : <>
          <View style={styles.composerRow}><TextInput accessibilityLabel="Mensaje" style={styles.composer} multiline maxLength={1000}
            placeholder="Escribe un mensaje…" placeholderTextColor={colors.muted}
            value={draft} onChangeText={setDraft} onFocus={scrollToLatest} />
            <Pressable accessibilityRole="button" accessibilityLabel={sending ? 'Enviando mensaje' : 'Enviar mensaje'}
              disabled={sending || !draft.trim()} style={[styles.sendButton, (sending || !draft.trim()) && styles.disabled]}
              onPress={() => { void send(); }}><Text style={styles.sendButtonText}>{sending ? '…' : '↑'}</Text></Pressable>
          </View><Text style={styles.counter}>Sala pública · {draft.length}/1000</Text>
        </>}
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const formatDate = (value: string) => new Intl.DateTimeFormat('es-EC', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background }, screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.md,
    paddingVertical: 12, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  roomIcon: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor: colors.primary,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryDark },
  roomIconText: { color: colors.primary, fontSize: 24, fontWeight: '900' }, heading: { flex: 1, gap: 5 },
  title: { color: colors.text, fontSize: 21, fontWeight: '900' },
  refresh: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  refreshText: { color: colors.primary, fontSize: 28 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger }, dotLive: { backgroundColor: colors.success },
  liveText: { color: colors.muted, fontSize: 11, fontWeight: '600' }, messages: { flex: 1 },
  messageList: { padding: spacing.md, gap: 12, flexGrow: 1, justifyContent: 'flex-end' },
  empty: { flex: 1, justifyContent: 'center' },
  messageRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingRight: 28 },
  ownRow: { justifyContent: 'flex-end', paddingRight: 0, paddingLeft: 42 },
  bubble: { flexShrink: 1, gap: 5, padding: 12, borderRadius: 17, borderBottomLeftRadius: 4,
    backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  ownBubble: { backgroundColor: '#243528', borderColor: '#40533d', borderBottomLeftRadius: 17, borderBottomRightRadius: 4 },
  ownAuthor: { color: colors.success },
  pinnedBanner: { paddingHorizontal: spacing.md, paddingVertical: 10, gap: 4,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: '#252113' },
  pinnedText: { color: colors.text, fontSize: 12, lineHeight: 18 },
  pinned: { color: colors.primary, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  avatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surfaceRaised,
    alignItems: 'center', justifyContent: 'center' }, avatarText: { color: colors.primary, fontWeight: '900', fontSize: 10 },
  author: { color: colors.primary, fontWeight: '800', fontSize: 12 }, date: { color: colors.muted, fontSize: 10 },
  content: { color: colors.text, fontSize: 15, lineHeight: 22 }, reportLink: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  messageFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  reportButton: { minHeight: 36, paddingHorizontal: 5, justifyContent: 'center' },
  reportBox: { gap: spacing.sm }, reportHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reportTitle: { color: colors.text, fontWeight: '800' }, cancelReport: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 10 },
  secondaryButton: { alignItems: 'center', borderColor: colors.danger, borderWidth: 1, borderRadius: 10, padding: spacing.sm },
  secondaryButtonText: { color: colors.danger, fontWeight: '800' }, noticeText: { color: colors.success, fontSize: 12, padding: 10 },
  error: { color: colors.danger, fontSize: 12, padding: 10, backgroundColor: '#291b1b' },
  composerDock: { flexShrink: 0, backgroundColor: colors.surface, padding: 12, gap: 6,
    borderTopWidth: 1, borderTopColor: colors.border }, composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  composer: { flexShrink: 1, flexGrow: 1, minHeight: 46, maxHeight: 112, backgroundColor: colors.background,
    borderColor: colors.border, borderWidth: 1, borderRadius: 22, color: colors.text,
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top', fontSize: 15 },
  counter: { color: colors.muted, fontSize: 10, marginLeft: 5 },
  sendButton: { backgroundColor: colors.primary, borderRadius: 24, width: 48, height: 48,
    alignItems: 'center', justifyContent: 'center' }, sendButtonText: { color: colors.primaryDark, fontWeight: '900', fontSize: 26 },
  jump: { alignSelf: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 18,
    paddingHorizontal: 16, paddingVertical: 9, backgroundColor: colors.surfaceRaised, marginBottom: 8 },
  jumpText: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  disabled: { opacity: 0.5 },
});
