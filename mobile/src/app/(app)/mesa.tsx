import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { StateMessage } from '@/components/StateMessage';
import { useClientData } from '@/context/client-data';
import { displayedSessionSeconds, formatDuration, formatMoney } from '@/lib/domain';
import { colors, spacing } from '@/theme';

export default function TableScreen() {
  const { current, loading, error, connected, refresh } = useClientData();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const account = current?.sesion;
  return <Screen title="Mi mesa" subtitle="Estado informado por el establecimiento" refreshing={loading} onRefresh={refresh}
    headerRight={<View style={styles.live}><View style={[styles.dot, connected && styles.dotLive]} /><Text style={styles.liveText}>{connected ? 'En vivo' : 'Reconectando'}</Text></View>}>
    {error ? <Card><StateMessage title="No se pudo actualizar" detail={error} /></Card>
      : loading && !current ? <Card><StateMessage loading title="Consultando asignación…" /></Card>
        : !account ? <Card><StateMessage title="Todavía no tienes una mesa asignada" detail="Cuando el cajero te vincule a una sesión, aparecerá aquí automáticamente." /></Card>
          : <>
            <Card><View style={styles.row}><View><Text style={styles.label}>MESA</Text><Text style={styles.tableNumber}>{account.numero_mesa}</Text></View>
              <View style={styles.state}><Text style={styles.stateText}>{account.estado_sesion}</Text></View></View>
              <Text style={styles.clock}>{formatDuration(displayedSessionSeconds(
                account, now ?? Date.parse(account.hora_servidor),
              ))}</Text>
              <View style={styles.metrics}><Metric label="Modalidad" value={account.modalidad} /><Metric label="Saldo actual" value={formatMoney(account.saldo_centavos)} /></View>
              {account.pausada && <Text style={styles.notice}>El cronómetro está pausado y no está facturando.</Text>}</Card>
            <Card><Text style={styles.sectionTitle}>Jugadores</Text><View style={styles.players}>{current.jugadores.filter((player) => !player.salida_en).map((player) =>
              <View key={player.id} style={[styles.player, player.es_usuario_actual && styles.currentPlayer]}><Text style={styles.playerText}>{player.alias}{player.es_usuario_actual ? ' · Tú' : ''}</Text></View>)}</View></Card>
          </>}
  </Screen>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={styles.label}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }, dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
  dotLive: { backgroundColor: colors.success }, liveText: { color: colors.muted, fontSize: 12 }, row: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { color: colors.muted, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1 },
  tableNumber: { color: colors.primary, fontSize: 50, lineHeight: 54, fontWeight: '900' }, state: { alignSelf: 'flex-start', backgroundColor: colors.primaryDark, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  stateText: { color: colors.primary, fontWeight: '800', fontSize: 11 }, clock: { color: colors.text, fontSize: 46, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'], paddingVertical: spacing.sm },
  metrics: { flexDirection: 'row', gap: spacing.sm }, metric: { flex: 1, backgroundColor: colors.surfaceRaised, padding: 13, borderRadius: 13, gap: 5 },
  metricValue: { color: colors.text, fontSize: 16, fontWeight: '800' }, notice: { color: colors.primary, textAlign: 'center' },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800' }, players: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  player: { backgroundColor: colors.surfaceRaised, borderRadius: 18, paddingHorizontal: 13, paddingVertical: 9 }, currentPlayer: { borderColor: colors.primary, borderWidth: 1 }, playerText: { color: colors.text, fontWeight: '700' },
});
