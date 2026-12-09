import { StyleSheet, Text, View } from 'react-native';
import type { NoticeKind } from '@/lib/notification-presentation';

export function NotificationIcon({ kind, color }: { kind: NoticeKind; color: string }) {
  const stroke = { borderColor: color };
  return <View style={styles.frame} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {kind === 'table' ? <View style={[styles.ball, stroke]}><Text style={[styles.eight, { color }]}>8</Text></View>
      : kind === 'clock' ? <View style={[styles.clock, stroke]}>
        <View style={[styles.hand, { backgroundColor: color }]} /><View style={[styles.minute, { backgroundColor: color }]} />
      </View>
        : kind === 'drink' ? <View style={styles.drink}>
          <View style={[styles.straw, { backgroundColor: color }]} />
          <View style={[styles.glass, stroke]}><View style={[styles.liquid, { backgroundColor: color }]} /></View>
        </View>
          : kind === 'payment' ? <View style={[styles.receipt, stroke]}>
            <Text style={[styles.check, { color }]}>✓</Text><View style={[styles.rule, { backgroundColor: color }]} />
          </View>
            : <View style={[styles.news, stroke]}><View style={[styles.headline, { backgroundColor: color }]} />
              <View style={[styles.rule, { backgroundColor: color }]} /><View style={[styles.rule, { backgroundColor: color }]} />
            </View>}
  </View>;
}

const styles = StyleSheet.create({
  frame: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  ball: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  eight: { fontSize: 18, lineHeight: 22, fontWeight: '900' },
  clock: { width: 27, height: 27, borderRadius: 14, borderWidth: 2 },
  hand: { position: 'absolute', width: 2, height: 8, top: 4, left: 11, borderRadius: 2 },
  minute: { position: 'absolute', width: 8, height: 2, top: 11, left: 11, borderRadius: 2 },
  drink: { height: 30, width: 25, justifyContent: 'flex-end' },
  straw: { position: 'absolute', width: 2, height: 14, right: 5, top: 0, transform: [{ rotate: '15deg' }] },
  glass: { height: 23, borderWidth: 2, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, paddingTop: 8 },
  liquid: { height: 2, opacity: 0.6 },
  receipt: { width: 23, height: 29, borderWidth: 2, borderRadius: 4, alignItems: 'center', gap: 1, paddingHorizontal: 4 },
  check: { fontSize: 18, lineHeight: 20, fontWeight: '900' },
  rule: { height: 2, width: '100%', borderRadius: 1, opacity: 0.6 },
  news: { width: 28, height: 25, borderWidth: 2, borderRadius: 4, padding: 4, gap: 3 },
  headline: { height: 4, borderRadius: 1, width: '80%' },
});
