import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { StateMessage } from '@/components/StateMessage';
import { useClientData } from '@/context/client-data';
import { useSession } from '@/context/session';
import { API_URL, cancelTournamentRegistration, getFeed, registerTournament } from '@/lib/api';
import { isPublicationVisible, nextPublicationBoundary } from '@/lib/feed';
import { colors, spacing } from '@/theme';
import type { FeedPublication } from '@/types';

const typeNames = { NOTICIA: 'NOTICIA', PROMOCION: 'PROMOCIÓN', TORNEO: 'TORNEO' };

export default function FeedScreen() {
  const { session } = useSession();
  const { feedRevision } = useClientData();
  const [records, setRecords] = useState<FeedPublication[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [serverOffset, setServerOffset] = useState(0);
  const requestSequence = useRef(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ publicationId: string; error: boolean; message: string } | null>(null);
  const load = useCallback(async () => {
    if (!session) return;
    const sequence = ++requestSequence.current;
    setLoading(true);
    setNow(Date.now());
    try {
      const response = await getFeed(session.accessToken);
      if (sequence !== requestSequence.current) return;
      const receivedAt = Date.now();
      const serverTime = Date.parse(response.hora_servidor ?? '');
      setServerOffset(Number.isFinite(serverTime) ? serverTime - receivedAt : 0);
      setNow(receivedAt);
      setRecords(response.publicaciones);
      setError(null);
    } catch (requestError) {
      if (sequence !== requestSequence.current) return;
      setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar el feed.');
    } finally { if (sequence === requestSequence.current) setLoading(false); }
  }, [session]);
  useFocusEffect(useCallback(() => {
    if (feedRevision >= 0) void load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    // Respaldo si se perdió el evento de retiro o una publicación programada entra en vigencia.
    const timer = setInterval(() => { if (AppState.currentState === 'active') void load(); }, 30_000);
    return () => { subscription.remove(); clearInterval(timer); requestSequence.current += 1; };
  }, [load, feedRevision]));

  useEffect(() => {
    const delay = nextPublicationBoundary(records, now + serverOffset);
    if (delay === null) return;
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [records, now, serverOffset]);

  const visibleRecords = records.filter((publication) => isPublicationVisible(publication, now + serverOffset));

  async function toggleRegistration(publication: FeedPublication) {
    if (!session || actionId) return;
    setActionId(publication.id);
    setFeedback(null);
    try {
      if (publication.usuario_preinscrito) {
        await cancelTournamentRegistration(session.accessToken, publication.id);
      } else {
        await registerTournament(session.accessToken, publication.id);
      }
      await load();
      setFeedback({ publicationId: publication.id, error: false,
        message: publication.usuario_preinscrito ? 'Preinscripción cancelada.' : 'Tu preinscripción quedó registrada.' });
    } catch (requestError) {
      setFeedback({ publicationId: publication.id, error: true,
        message: requestError instanceof Error ? requestError.message : 'No se pudo actualizar la preinscripción.' });
    } finally { setActionId(null); }
  }

  return <Screen title="Novedades" subtitle="Noticias, promociones y torneos del establecimiento"
    refreshing={loading} onRefresh={load}>
    {error ? <Card><StateMessage title="No se pudo cargar el feed" detail={error} /></Card>
      : loading && !records.length ? <Card><StateMessage loading title="Consultando novedades…" /></Card>
        : visibleRecords.length ? visibleRecords.map((publication) => {
          const opened = expanded === publication.id;
          const canExpand = publication.contenido.length > 180;
          const content = opened || !canExpand ? publication.contenido : `${publication.contenido.slice(0, 180).trim()}…`;
          return <Card key={publication.id}>
            {publication.imagen_url && API_URL ? <Image style={styles.image} resizeMode="cover"
              source={{ uri: `${API_URL}${publication.imagen_url}`, headers: { Authorization: `Bearer ${session?.accessToken ?? ''}` } }} /> : null}
            <View style={styles.heading}><Text style={[styles.type,
              publication.tipo === 'PROMOCION' ? styles.typePROMOCION
                : publication.tipo === 'TORNEO' ? styles.typeTORNEO : null]}>{typeNames[publication.tipo]}</Text>
              <Text style={styles.date}>{formatDate(publication.vigente_desde)}</Text></View>
            <Text style={styles.title}>{publication.titulo}</Text>
            <Text style={styles.content}>{content}</Text>
            {canExpand && <Pressable accessibilityRole="button" onPress={() => setExpanded(opened ? null : publication.id)}>
              <Text style={styles.more}>{opened ? 'Ver menos' : 'Ver detalle'}</Text></Pressable>}
            {publication.tipo === 'TORNEO' && <View style={styles.registrationBlock}>
              <View style={styles.registrationHeading}>
                <Text style={styles.registrationTitle}>Preinscritos</Text>
                <Text style={styles.registrationCount}>{publication.total_preinscritos}</Text>
              </View>
              {publication.preinscripciones.length ? <View style={styles.participantList}>
                {publication.preinscripciones.map((participant) => <View style={styles.participant}
                  key={`${participant.nombre}-${participant.preinscrito_en}`}>
                  {participant.foto_url
                    ? <Image source={{ uri: participant.foto_url }} style={styles.avatar} />
                    : <View style={styles.avatar}><Text style={styles.avatarText}>{initials(participant.nombre)}</Text></View>}
                  <View style={styles.participantText}><Text style={styles.participantName}>{participant.nombre}</Text>
                    <Text style={styles.participantDate}>Desde {formatDate(participant.preinscrito_en)}</Text></View>
                </View>)}</View>
                : <Text style={styles.emptyParticipants}>Sé la primera persona en preinscribirse.</Text>}
              {feedback?.publicationId === publication.id && <Text accessibilityLiveRegion="polite"
                style={feedback.error ? styles.feedbackError : styles.feedbackSuccess}>{feedback.message}</Text>}
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: actionId !== null,
                selected: publication.usuario_preinscrito }} disabled={actionId !== null}
                style={[styles.registrationButton, publication.usuario_preinscrito && styles.cancelButton,
                  actionId !== null && styles.disabledButton]}
                onPress={() => { void toggleRegistration(publication); }}>
                <Text style={[styles.registrationButtonText,
                  publication.usuario_preinscrito && styles.cancelButtonText]}>{actionId === publication.id
                    ? 'Procesando…' : publication.usuario_preinscrito ? 'Cancelar preinscripción' : 'Preinscribirme'}</Text>
              </Pressable>
            </View>}
            <View style={styles.footer}><Text style={styles.author}>Publicado por {publication.autor}</Text>
              <Text style={styles.validity}>Hasta {formatDate(publication.vigente_hasta)}</Text></View>
          </Card>;
        }) : <Card><StateMessage title="No hay novedades vigentes" detail="Las próximas noticias y torneos aparecerán aquí." /></Card>}
  </Screen>;
}

const formatDate = (value: string) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const styles = StyleSheet.create({
  image: { width: '100%', height: 210, borderRadius: 14, backgroundColor: colors.surfaceRaised },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  type: { color: colors.primaryDark, backgroundColor: colors.primary, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, fontSize: 11, fontWeight: '900' },
  typePROMOCION: { backgroundColor: colors.success }, typeTORNEO: { backgroundColor: '#71c7ec' },
  date: { color: colors.muted, fontSize: 11 }, title: { color: colors.text, fontSize: 22, lineHeight: 28, fontWeight: '900' },
  content: { color: colors.text, fontSize: 15, lineHeight: 23 }, more: { color: colors.primary, fontWeight: '800' },
  registrationBlock: { borderTopColor: colors.border, borderTopWidth: 1, paddingTop: spacing.md, gap: spacing.sm },
  registrationHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  registrationTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
  registrationCount: { minWidth: 30, textAlign: 'center', color: colors.primaryDark, backgroundColor: colors.primary,
    borderRadius: 15, paddingHorizontal: 8, paddingVertical: 4, fontWeight: '900' },
  participantList: { gap: spacing.sm }, participant: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceRaised,
    alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.primary, fontSize: 12, fontWeight: '900' }, participantText: { flex: 1 },
  participantName: { color: colors.text, fontWeight: '800' }, participantDate: { color: colors.muted, fontSize: 10, marginTop: 2 },
  emptyParticipants: { color: colors.muted, fontSize: 13 },
  registrationButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 12,
    backgroundColor: colors.primary, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  registrationButtonText: { color: colors.primaryDark, fontWeight: '900' },
  cancelButton: { backgroundColor: 'transparent', borderColor: colors.danger, borderWidth: 1 },
  cancelButtonText: { color: colors.danger }, disabledButton: { opacity: 0.55 },
  feedbackSuccess: { color: colors.success, fontSize: 12, fontWeight: '700' },
  feedbackError: { color: colors.danger, fontSize: 12, fontWeight: '700' },
  footer: { borderTopColor: colors.border, borderTopWidth: 1, paddingTop: spacing.sm, gap: 3 },
  author: { color: colors.muted, fontSize: 12 }, validity: { color: colors.muted, fontSize: 11 },
});
