import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useClientData } from '@/context/client-data';
import { formatMoney } from '@/lib/domain';
import { colors, spacing } from '@/theme';

export function PaymentSuccessModal() {
  const { paymentNotice, dismissPaymentNotice } = useClientData();
  return <Modal visible={Boolean(paymentNotice)} transparent animationType="fade"
    onRequestClose={dismissPaymentNotice} statusBarTranslucent>
    <View style={styles.overlay}>
      <View style={styles.dialog} accessibilityViewIsModal>
        <View style={styles.icon}><Text style={styles.iconText}>✓</Text></View>
        <Text style={styles.title}>Pago exitoso</Text>
        <Text style={styles.detail}>El establecimiento confirmó tu pago.</Text>
        <Text style={styles.amount}>{formatMoney(paymentNotice?.amountCents ?? 0)}</Text>
        {paymentNotice?.receiptNumber && <Text style={styles.receipt}>Comprobante: {paymentNotice.receiptNumber}</Text>}
        <Pressable accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          onPress={dismissPaymentNotice}>
          <Text style={styles.buttonText}>Entendido</Text>
        </Pressable>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: 'rgba(0, 0, 0, 0.78)' },
  dialog: { width: '100%', maxWidth: 380, alignItems: 'center', gap: spacing.sm, padding: spacing.xl, borderRadius: 22, borderWidth: 1, borderColor: colors.success, backgroundColor: colors.surfaceRaised },
  icon: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center', borderRadius: 32, backgroundColor: colors.success },
  iconText: { color: colors.background, fontSize: 34, fontWeight: '900' },
  title: { color: colors.text, fontSize: 27, fontWeight: '900', textAlign: 'center' },
  detail: { color: colors.muted, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  amount: { color: colors.success, fontSize: 31, fontWeight: '900', marginVertical: spacing.xs },
  receipt: { color: colors.text, fontSize: 13, textAlign: 'center' },
  button: { width: '100%', minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md, borderRadius: 12, backgroundColor: colors.primary },
  buttonPressed: { opacity: 0.82 },
  buttonText: { color: colors.primaryDark, fontSize: 16, fontWeight: '900' },
});
