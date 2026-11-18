import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { StateMessage } from '@/components/StateMessage';
import { useSession } from '@/context/session';
import { getSessionHistory } from '@/lib/api';
import { formatMoney } from '@/lib/domain';
import { colors, spacing } from '@/theme';
import type { HistorySession } from '@/types';

export default function HistoryScreen() {
  const { session } = useSession();
  const [records, setRecords] = useState<HistorySession[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try { setRecords((await getSessionHistory(session.accessToken)).registros); setError(null); }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar el historial.'); }
    finally { setLoading(false); }
  }, [session]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return <Screen title="Historial" subtitle="Solo aparecen sesiones vinculadas a tu usuario" refreshing={loading} onRefresh={load}>
    {error ? <Card><StateMessage title="No se pudo consultar" detail={error} /></Card>
      : loading && !records.length ? <Card><StateMessage loading title="Consultando sesiones…" /></Card>
        : records.length ? records.map((record) => <Card key={record.id}><View style={styles.row}>
          <View><Text style={styles.table}>Mesa {record.numero_mesa}</Text><Text style={styles.date}>{formatDate(record.hora_inicio)}</Text></View>
          <Text style={styles.state}>{record.estado}</Text></View>
          <View style={styles.row}><Text style={styles.muted}>{record.modalidad} · {record.alias}</Text>
            <Text style={styles.amount}>{formatMoney(record.tiempo_pagado_centavos)}</Text></View></Card>)
          : <Card><StateMessage title="Aún no tienes sesiones" detail="Tu historial aparecerá después de que te vinculen a una mesa." /></Card>}
  </Screen>;
}

const formatDate = (value: string) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  table: { color: colors.text, fontSize: 18, fontWeight: '800' }, date: { color: colors.muted, fontSize: 12, marginTop: 3 },
  state: { color: colors.primary, fontWeight: '800', fontSize: 11 }, muted: { color: colors.muted, flex: 1 }, amount: { color: colors.text, fontWeight: '800' },
});
