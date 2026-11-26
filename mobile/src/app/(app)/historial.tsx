import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { StateMessage } from '@/components/StateMessage';
import { useSession } from '@/context/session';
import { getConsumptionHistory, getPaymentHistory, getSessionHistory } from '@/lib/api';
import { formatMoney } from '@/lib/domain';
import { colors, spacing } from '@/theme';
import type { HistoryConsumption, HistoryPaymentMethod, HistorySession } from '@/types';

export default function HistoryScreen() {
  const { session } = useSession();
  const [records, setRecords] = useState<HistorySession[]>([]);
  const [payments, setPayments] = useState<HistoryPaymentMethod[]>([]);
  const [consumptions, setConsumptions] = useState<HistoryConsumption[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const [sessionHistory, paymentHistory, consumptionHistory] = await Promise.all([
        getSessionHistory(session.accessToken), getPaymentHistory(session.accessToken),
        getConsumptionHistory(session.accessToken),
      ]);
      setRecords(sessionHistory.registros);
      setPayments(paymentHistory.registros);
      setConsumptions(consumptionHistory.registros);
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo consultar el historial.');
    } finally { setLoading(false); }
  }, [session]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return <Screen title="Historial" subtitle="Facturas detalladas de tus mesas" refreshing={loading} onRefresh={load}>
    {error ? <Card><StateMessage title="No se pudo consultar" detail={error} /></Card>
      : loading && !records.length ? <Card><StateMessage loading title="Consultando sesiones…" /></Card>
        : records.length ? records.map((record) => {
          const opened = expanded === record.id;
          const sessionPayments = payments.filter((payment) => payment.sesion_id === record.id);
          const sessionConsumptions = consumptions.filter((consumption) => consumption.sesion_id === record.id);
          return <Card key={record.id}>
            <Pressable accessibilityRole="button" onPress={() => setExpanded(opened ? null : record.id)}>
              <View style={styles.row}><View><Text style={styles.table}>Mesa {record.numero_mesa}</Text>
                <Text style={styles.date}>{formatDate(record.hora_inicio)}</Text></View>
                <Text style={styles.state}>{record.estado}</Text></View>
              <View style={styles.row}><Text style={styles.muted}>{record.modalidad} · {record.jugadores ?? record.alias}</Text>
                <Text style={styles.amount}>{formatMoney(record.total_pagado_centavos)}</Text></View>
              <Text style={styles.expand}>{opened ? 'Ocultar factura ▲' : 'Ver factura detallada ▼'}</Text>
            </Pressable>
            {opened && <View style={styles.detail}>
              <Text style={styles.sectionTitle}>Tiempo</Text>
              <Line label="Tiempo pagado" value={formatMoney(record.tiempo_pagado_centavos)} />
              {record.tiempo_ajuste_diferencia_centavos !== null && record.tiempo_ajuste_diferencia_centavos !== 0
                && <Text style={styles.note}>Ajuste: {record.tiempo_ajuste_motivo}</Text>}
              <Text style={styles.sectionTitle}>Productos</Text>
              {sessionConsumptions.length ? sessionConsumptions.map((item) => <Line key={item.id}
                label={`${item.cantidad} × ${item.nombre_producto}`}
                value={formatMoney(item.cantidad * item.precio_unitario_centavos)} />)
                : <Text style={styles.muted}>Sin productos.</Text>}
              <Text style={styles.sectionTitle}>Pagos por jugador y método</Text>
              {sessionPayments.length ? sessionPayments.map((payment) => <View key={payment.metodo_id} style={styles.methodRow}>
                <View style={styles.methodCopy}><Text style={styles.methodPlayer}>{payment.jugador_alias}</Text>
                  <Text style={styles.methodDetail}>{payment.metodo_detalle === 'EFECTIVO' ? 'Efectivo'
                    : `Transferencia · ${payment.numero_comprobante}`}</Text></View>
                <Text style={styles.amount}>{formatMoney(payment.metodo_monto_centavos)}</Text></View>)
                : <Text style={styles.muted}>Sin pagos registrados.</Text>}
              <View style={styles.invoiceTotal}><Text style={styles.totalLabel}>Total pagado</Text>
                <Text style={styles.totalValue}>{formatMoney(record.total_pagado_centavos)}</Text></View>
            </View>}
          </Card>;
        }) : <Card><StateMessage title="Aún no tienes sesiones" detail="Tu historial aparecerá después de que te vinculen a una mesa." /></Card>}
  </Screen>;
}

function Line({ label, value }: { label: string; value: string }) {
  return <View style={styles.line}><Text style={styles.muted}>{label}</Text><Text style={styles.amount}>{value}</Text></View>;
}
const formatDate = (value: string) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  table: { color: colors.text, fontSize: 18, fontWeight: '800' }, date: { color: colors.muted, fontSize: 12, marginTop: 3 },
  state: { color: colors.primary, fontWeight: '800', fontSize: 11 }, muted: { color: colors.muted, flex: 1 },
  amount: { color: colors.text, fontWeight: '800' }, expand: { color: colors.primary, fontSize: 12, fontWeight: '800', marginTop: spacing.sm },
  detail: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.md, paddingTop: spacing.md },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '900', marginTop: spacing.sm, marginBottom: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 4 }, note: { color: colors.primary, fontSize: 12 },
  methodRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.background, borderRadius: 10, padding: spacing.sm, marginTop: 6 },
  methodCopy: { flex: 1 }, methodPlayer: { color: colors.text, fontWeight: '800' }, methodDetail: { color: colors.muted, fontSize: 12, marginTop: 2 },
  invoiceTotal: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.primary, borderRadius: 12, padding: spacing.md, marginTop: spacing.md },
  totalLabel: { color: colors.primaryDark, fontWeight: '900' }, totalValue: { color: colors.primaryDark, fontSize: 18, fontWeight: '900' },
});
