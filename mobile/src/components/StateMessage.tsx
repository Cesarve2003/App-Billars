import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '@/theme';

export function StateMessage({ loading, title, detail }: { loading?: boolean; title: string; detail?: string }) {
  return <View style={styles.container}>{loading && <ActivityIndicator color={colors.primary} />}
    <Text style={styles.title}>{title}</Text>{detail && <Text style={styles.detail}>{detail}</Text>}</View>;
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.md, gap: spacing.sm },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  detail: { color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
