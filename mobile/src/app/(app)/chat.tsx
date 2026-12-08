import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { StateMessage } from '@/components/StateMessage';
import { useClientData } from '@/context/client-data';
import { useSession } from '@/context/session';
import { getChatMessages, reportChatMessage, sendChatMessage } from '@/lib/api';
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

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      setMessages((await getChatMessages(session.accessToken)).mensajes);
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar el chat.');
    } finally { setLoading(false); }
  }, [session]);
  useFocusEffect(useCallback(() => { if (chatRevision >= 0) void load(); }, [load, chatRevision]));

  async function send() {
    const content = draft.trim();
    if (!session || !content || sending) return;
    setSending(true); setError(null); setNotice(null);
    try {
      await sendChatMessage(session.accessToken, content);
      setDraft('');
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

  return <Screen title="Chat de jugadores" subtitle="Sala pública de este establecimiento"
    refreshing={loading} onRefresh={load} headerRight={<View style={styles.live}><View
      style={[styles.dot, connected && styles.dotLive]} /><Text style={styles.liveText}>{connected ? 'En vivo' : 'Reconectando'}</Text></View>}>
    {error && <Card><StateMessage title="No se pudo completar la operación" detail={error} /></Card>}
    {notice && <View style={styles.notice}><Text style={styles.noticeText}>{notice}</Text></View>}
    {loading && !messages.length ? <Card><StateMessage loading title="Consultando mensajes…" /></Card>
      : messages.length ? <View style={styles.messages}>{messages.map((message) => <Card key={message.id}>
        {message.fijado && <Text style={styles.pinned}>MENSAJE FIJADO</Text>}
        <View style={styles.messageHeading}>
          {message.autor.foto_url ? <Image source={{ uri: message.autor.foto_url }} style={styles.avatar} />
            : <View style={styles.avatar}><Text style={styles.avatarText}>{initials(message.autor.nombre)}</Text></View>}
          <View style={styles.authorBlock}><Text style={styles.author}>{message.autor.nombre}{message.es_propio ? ' · Tú' : ''}</Text>
            <Text style={styles.date}>{formatDate(message.creado_en)}</Text></View>
        </View>
        <Text style={styles.content}>{message.contenido}</Text>
        {!message.es_propio && <Pressable accessibilityRole="button" onPress={() => {
          setReportingId(reportingId === message.id ? null : message.id); setReportReason(''); setNotice(null);
        }}><Text style={styles.reportLink}>{reportingId === message.id ? 'Cancelar reporte' : 'Reportar'}</Text></Pressable>}
        {reportingId === message.id && <View style={styles.reportBox}>
          <TextInput accessibilityLabel="Motivo del reporte" style={styles.input} multiline maxLength={500}
            placeholder="Explique el motivo" placeholderTextColor={colors.muted}
            value={reportReason} onChangeText={setReportReason} />
          <Pressable accessibilityRole="button" disabled={sending || reportReason.trim().length < 3}
            style={[styles.secondaryButton, (sending || reportReason.trim().length < 3) && styles.disabled]}
            onPress={() => { void submitReport(); }}><Text style={styles.secondaryButtonText}>Enviar reporte</Text></Pressable>
        </View>}
      </Card>)}</View> : <Card><StateMessage title="Todavía no hay mensajes"
        detail="Inicia la conversación con otros jugadores del establecimiento." /></Card>}
    <Card><Text style={styles.composerTitle}>Nuevo mensaje</Text>
      <TextInput accessibilityLabel="Mensaje" style={styles.composer} multiline maxLength={1000}
        placeholder="Escribe algo para los jugadores…" placeholderTextColor={colors.muted}
        value={draft} onChangeText={setDraft} />
      <View style={styles.counterRow}><Text style={styles.counter}>{draft.length}/1000</Text>
        <Pressable accessibilityRole="button" disabled={sending || !draft.trim()}
          style={[styles.sendButton, (sending || !draft.trim()) && styles.disabled]}
          onPress={() => { void send(); }}><Text style={styles.sendButtonText}>{sending ? 'Enviando…' : 'Enviar'}</Text></Pressable></View>
    </Card>
  </Screen>;
}

const formatDate = (value: string) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const styles = StyleSheet.create({
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger }, dotLive: { backgroundColor: colors.success },
  liveText: { color: colors.muted, fontSize: 11, fontWeight: '700' }, messages: { gap: spacing.sm },
  pinned: { color: colors.primary, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  messageHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surfaceRaised,
    alignItems: 'center', justifyContent: 'center' }, avatarText: { color: colors.primary, fontWeight: '900' },
  authorBlock: { flex: 1 }, author: { color: colors.text, fontWeight: '900' }, date: { color: colors.muted, fontSize: 10, marginTop: 2 },
  content: { color: colors.text, fontSize: 15, lineHeight: 22 }, reportLink: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  reportBox: { gap: spacing.sm }, input: { minHeight: 72, borderColor: colors.border, borderWidth: 1,
    borderRadius: 12, color: colors.text, padding: spacing.sm, textAlignVertical: 'top' },
  secondaryButton: { alignItems: 'center', borderColor: colors.danger, borderWidth: 1, borderRadius: 10, padding: spacing.sm },
  secondaryButtonText: { color: colors.danger, fontWeight: '800' }, notice: { borderColor: colors.success,
    borderWidth: 1, borderRadius: 12, padding: spacing.sm }, noticeText: { color: colors.success, fontWeight: '700' },
  composerTitle: { color: colors.text, fontSize: 17, fontWeight: '900' }, composer: { minHeight: 90,
    borderColor: colors.border, borderWidth: 1, borderRadius: 12, color: colors.text, padding: spacing.sm, textAlignVertical: 'top' },
  counterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  counter: { color: colors.muted, fontSize: 11 }, sendButton: { backgroundColor: colors.primary, borderRadius: 10,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }, sendButtonText: { color: colors.primaryDark, fontWeight: '900' },
  disabled: { opacity: 0.5 },
});
