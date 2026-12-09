import { Image, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { StateMessage } from '@/components/StateMessage';
import { useClientData } from '@/context/client-data';
import { formatMoney } from '@/lib/domain';
import { colors, spacing } from '@/theme';

export default function AccountScreen() {
  const { current, loading, error, refresh } = useClientData();
  const account = current?.sesion;
  return <Screen title="Pre-factura" subtitle="Detalle completo actualizado por el servidor" refreshing={loading} onRefresh={refresh}>
    <View style={styles.brandHeader}>
      <Image source={require('../../../assets/logo-full.png')} style={styles.logo} resizeMode="contain"
        accessibilityLabel="Cue Control · Billiards App" />
    </View>
    {error ? <Card><StateMessage title="No se pudo consultar la cuenta" detail={error} /></Card>
      : !account ? <Card><StateMessage loading={loading} title={loading ? 'Consultando cuenta…' : 'No hay una cuenta activa'}
        detail={!loading ? 'Primero debes estar vinculado a una mesa.' : undefined} /></Card>
        : <>
          <Card><Text style={styles.sectionTitle}>Mesa {account.numero_mesa} · Jugadores</Text>
            {(current?.jugadores ?? []).map((player) => <Text key={player.id} style={styles.player}>
              {player.es_usuario_actual ? '● ' : '○ '}{player.alias}{player.es_usuario_actual ? ' (tú)' : ''}
            </Text>)}</Card>
          <Card><Text style={styles.sectionTitle}>Tiempo de mesa</Text>
            <Line label="Duración facturable" value={formatDuration(account.segundos_facturables)} />
            <Line label="Importe calculado" value={formatMoney(account.tiempo_calculado_centavos)} />
            {account.tiempo_ajuste_centavos !== 0 && <><Line label="Importe aplicado" value={formatMoney(account.tiempo_cobrado_centavos)} emphasize />
              <Text style={styles.adjustment}>Motivo del ajuste: {account.tiempo_ajuste_motivo}</Text></>}
            <Line label="Tiempo pagado" value={formatMoney(account.tiempo_pagado_centavos)} />
            <Line label="Tiempo pendiente" value={formatMoney(account.tiempo_saldo_centavos)} emphasize /></Card>
          <Card><Text style={styles.sectionTitle}>Productos</Text>
            {account.consumos.length ? account.consumos.map((item) => <View key={item.id} style={styles.item}>
              <View style={styles.itemCopy}><Text style={styles.itemName}>{item.nombre}</Text>
                <Text style={styles.itemDetail}>{item.cantidad} × {formatMoney(item.precio_unitario_centavos)} · Pagado {formatMoney(item.pagado_centavos)}</Text></View>
              <View><Text style={styles.itemValue}>{formatMoney(item.total_centavos)}</Text>
                <Text style={styles.pending}>Pendiente {formatMoney(item.saldo_centavos)}</Text></View></View>)
              : <Text style={styles.muted}>No hay productos registrados.</Text>}</Card>
          <Card><Text style={styles.sectionTitle}>Pagos registrados</Text>
            {account.pagos?.length ? account.pagos.map((payment) => <View key={payment.id} style={styles.payment}>
              <View style={styles.line}><Text style={styles.paymentDate}>{formatDate(payment.validado_en)}</Text>
                <Text style={styles.itemValue}>{formatMoney(payment.monto_centavos)}</Text></View>
              {payment.asignaciones.map((allocation) => <View key={allocation.id} style={styles.allocation}>
                <Line label={allocation.jugador} value={formatMoney(allocation.monto_centavos)} emphasize />
                {allocation.metodos.map((method) => <Text key={method.id} style={styles.method}>
                  {method.metodo === 'EFECTIVO' ? 'Efectivo' : `Transferencia · ${method.numero_comprobante}`} — {formatMoney(method.monto_centavos)}
                </Text>)}</View>)}</View>) : <Text style={styles.muted}>Todavía no se han registrado pagos.</Text>}</Card>
          <Card><Line label="Total de la sesión" value={formatMoney(account.total_centavos)} />
            <Line label="Total pagado" value={formatMoney(account.total_centavos - account.saldo_centavos)} />
            <View style={styles.total}><Text style={styles.totalLabel}>Saldo pendiente</Text>
              <Text style={styles.totalValue}>{formatMoney(account.saldo_centavos)}</Text></View>
            <Text style={styles.disclaimer}>La mesa se libera cuando la sesión está detenida y el saldo llega a cero.</Text></Card>
        </>}
  </Screen>;
}

function Line({ label, value, emphasize = false }: { label: string; value: string; emphasize?: boolean }) {
  return <View style={styles.line}><Text style={styles.lineLabel}>{label}</Text>
    <Text style={[styles.lineValue, emphasize && styles.emphasize]}>{value}</Text></View>;
}
const formatDate = (value: string) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return [hours, minutes, rest].map((value) => String(value).padStart(2, '0')).join(':');
};

const styles = StyleSheet.create({
  brandHeader: { alignItems: 'center', paddingVertical: spacing.sm },
  logo: { width: 112, height: 140, borderRadius: 8 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 5 },
  player: { color: colors.text, paddingVertical: 3 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5, gap: spacing.md },
  lineLabel: { color: colors.muted, flex: 1 }, lineValue: { color: colors.text, fontWeight: '700' }, emphasize: { color: colors.primary },
  adjustment: { color: colors.primary, fontSize: 12, lineHeight: 18 },
  item: { flexDirection: 'row', alignItems: 'center', borderTopColor: colors.border, borderTopWidth: 1, paddingVertical: spacing.sm, gap: spacing.sm },
  itemCopy: { flex: 1 }, itemName: { color: colors.text, fontWeight: '700' }, itemDetail: { color: colors.muted, fontSize: 12, marginTop: 3 },
  itemValue: { color: colors.text, fontWeight: '800', textAlign: 'right' }, pending: { color: colors.primary, fontSize: 11, marginTop: 3 },
  muted: { color: colors.muted }, payment: { borderTopColor: colors.border, borderTopWidth: 1, paddingTop: spacing.sm, marginTop: spacing.sm },
  paymentDate: { color: colors.muted, fontSize: 12 }, allocation: { backgroundColor: colors.background, borderRadius: 10, padding: spacing.sm, marginTop: 7 },
  method: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  total: { backgroundColor: colors.primary, borderRadius: 14, padding: spacing.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { color: colors.primaryDark, fontWeight: '900' }, totalValue: { color: colors.primaryDark, fontSize: 23, fontWeight: '900' },
  disclaimer: { color: colors.muted, fontSize: 12, lineHeight: 18 },
});
