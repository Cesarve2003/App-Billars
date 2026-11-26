import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { StateMessage } from '@/components/StateMessage';
import { useClientData } from '@/context/client-data';
import { useSession } from '@/context/session';
import { API_URL, getFeed } from '@/lib/api';
import { colors, spacing } from '@/theme';
import type { FeedPublication } from '@/types';

const typeNames = { NOTICIA: 'NOTICIA', PROMOCION: 'PROMOCIÓN', TORNEO: 'TORNEO' };

export default function FeedScreen() {
  const { session } = useSession();
  const { feedRevision } = useClientData();
  const [records, setRecords] = useState<FeedPublication[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      setRecords((await getFeed(session.accessToken)).publicaciones);
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar el feed.');
    } finally { setLoading(false); }
  }, [session]);
  useFocusEffect(useCallback(() => { if (feedRevision >= 0) void load(); }, [load, feedRevision]));

  return <Screen title="Novedades" subtitle="Noticias, promociones y torneos del establecimiento"
    refreshing={loading} onRefresh={load}>
    {error ? <Card><StateMessage title="No se pudo cargar el feed" detail={error} /></Card>
      : loading && !records.length ? <Card><StateMessage loading title="Consultando novedades…" /></Card>
        : records.length ? records.map((publication) => {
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
            <View style={styles.footer}><Text style={styles.author}>Publicado por {publication.autor}</Text>
              <Text style={styles.validity}>Hasta {formatDate(publication.vigente_hasta)}</Text></View>
          </Card>;
        }) : <Card><StateMessage title="No hay novedades vigentes" detail="Las próximas noticias y torneos aparecerán aquí." /></Card>}
  </Screen>;
}

const formatDate = (value: string) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const styles = StyleSheet.create({
  image: { width: '100%', height: 210, borderRadius: 14, backgroundColor: colors.surfaceRaised },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  type: { color: colors.primaryDark, backgroundColor: colors.primary, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, fontSize: 11, fontWeight: '900' },
  typePROMOCION: { backgroundColor: colors.success }, typeTORNEO: { backgroundColor: '#71c7ec' },
  date: { color: colors.muted, fontSize: 11 }, title: { color: colors.text, fontSize: 22, lineHeight: 28, fontWeight: '900' },
  content: { color: colors.text, fontSize: 15, lineHeight: 23 }, more: { color: colors.primary, fontWeight: '800' },
  footer: { borderTopColor: colors.border, borderTopWidth: 1, paddingTop: spacing.sm, gap: 3 },
  author: { color: colors.muted, fontSize: 12 }, validity: { color: colors.muted, fontSize: 11 },
});
