import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { colors } from '@/theme';

export function PasswordInput({ style, value, onChangeText, accessibilityLabel = 'Contraseña', ...props }: TextInputProps) {
  const [visible, setVisible] = useState(false);
  return <View style={styles.container}>
    <TextInput {...props} style={[style, styles.input]} value={value} accessibilityLabel={accessibilityLabel}
      secureTextEntry={!visible} autoCorrect={false} autoCapitalize="none" maxLength={128}
      onChangeText={(text) => { if (!text) setVisible(false); onChangeText?.(text); }} />
    <Pressable accessibilityRole="button" accessibilityLabel={`${visible ? 'Ocultar' : 'Mostrar'} contraseña`}
      accessibilityState={{ checked: visible }} disabled={props.editable === false}
      onPress={() => setVisible((current) => !current)} style={styles.toggle}>
      <View style={styles.eye} pointerEvents="none"><View style={styles.pupil} /></View>
      {visible && <View style={styles.slash} pointerEvents="none" />}
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  container: { position: 'relative' }, input: { paddingRight: 56 },
  toggle: { position: 'absolute', right: 2, top: 0, bottom: 0, minWidth: 48, minHeight: 48,
    alignItems: 'center', justifyContent: 'center' },
  eye: { width: 24, height: 15, borderRadius: 12, borderWidth: 2, borderColor: colors.primary,
    alignItems: 'center', justifyContent: 'center' },
  pupil: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  slash: { position: 'absolute', width: 28, height: 2, backgroundColor: colors.primary, transform: [{ rotate: '45deg' }] },
});
