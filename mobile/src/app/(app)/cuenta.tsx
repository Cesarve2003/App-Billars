import { StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { StateMessage } from '@/components/StateMessage';
import { useClientData } from '@/context/client-data';
import { formatMoney } from '@/lib/domain';
import { colors, spacing } from '@/theme';

export default function AccountScreen() {
  const { current, loading, error, refresh } = useClientData();
  const account = current?.sesion;
  return <Screen title="Pre-factura" subtitle="Valores actualizados por el servidor" refreshing={loading} onRefresh={refresh}>
    {error ? <Card><StateMessage title="No se pudo consultar la cuenta" detail={error} /></Card>
      : !account ? <Card><StateMessage loading={loading} title={loading ? 'Consultando cuenta…' : 'No hay una cuenta activa'} detail={!loading ? 'Primero debes estar vinculado a una mesa.' : undefined} /></Card>
        : <>
          <Card><Text style={styles.sectionTitle}>Tiempo de mesa</Text>
            <Line label="Importe calculado" value={formatMoney(account.tiempo_calculado_centavos)} />
            {account.tiempo_ajuste_centavos !== 0 && <><Line label="Importe aplicado" value={formatMoney(account.tiempo_cobrado_centavos)} emphasize />
              <Text style={styles.adjustment}>Ajuste del establecimiento: {account.tiempo_ajuste_motivo}</Text></>}
            <Line label="Tiempo ya pagado" value={formatMoney(account.tiempo_pagado_centavos)} />
            <Line label="Tiempo pendiente" value={formatMoney(account.tiempo_saldo_centavos)} emphasize /></Card>
          <Card><Text style={styles.sectionTitle}>Consumos</Text>
            {account.consumos.length ? account.consumos.map((item) => <View key={item.id} style={styles.item}>
              <View style={styles.itemCopy}><Text style={styles.itemName}>{item.nombre}</Text><Text style={styles.itemDetail}>{item.pendiente} pendiente(s) de {item.cantidad}</Text></View>
              <Text style={styles.itemValue}>{formatMoney(item.saldo_centavos)}</Text></View>)
              : <Text style={styles.muted}>Todavía no hay consumos registrados.</Text>}</Card>
          <Card><Line label="Total de la sesión" value={formatMoney(account.total_centavos)} />
            <View style={styles.total}><Text style={styles.totalLabel}>Saldo pendiente</Text><Text style={styles.totalValue}>{formatMoney(account.saldo_centavos)}</Text></View>
            <Text style={styles.disclaimer}>Esta pre-factura es informativa. El cajero valida cada transferencia y libera la mesa únicamente cuando el saldo llega a cero.</Text></Card>
        </>}
  </Screen>;
}

function Line({ label, value, emphasize = false }: { label: string; value: string; emphasize?: boolean }) {
  return <View style={styles.line}><Text style={styles.lineLabel}>{label}</Text><Text style={[styles.lineValue, emphasize && styles.emphasize]}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 3 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5, gap: spacing.md },
  lineLabel: { color: colors.muted, flex: 1 }, lineValue: { color: colors.text, fontWeight: '700' }, emphasize: { color: colors.primary },
  adjustment: { color: colors.primary, fontSize: 12, lineHeight: 18 }, item: { flexDirection: 'row', alignItems: 'center', borderTopColor: colors.border, borderTopWidth: 1, paddingTop: spacing.sm },
  itemCopy: { flex: 1 }, itemName: { color: colors.text, fontWeight: '700' }, itemDetail: { color: colors.muted, fontSize: 12, marginTop: 3 },
  itemValue: { color: colors.text, fontWeight: '800' }, muted: { color: colors.muted },
  total: { backgroundColor: colors.primary, borderRadius: 14, padding: spacing.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { color: colors.primaryDark, fontWeight: '900' }, totalValue: { color: colors.primaryDark, fontSize: 23, fontWeight: '900' },
  disclaimer: { color: colors.muted, fontSize: 12, lineHeight: 18 },
});
