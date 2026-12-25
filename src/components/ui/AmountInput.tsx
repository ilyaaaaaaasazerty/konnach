import React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors, fonts, spacing } from '../../theme';
import { useSettingsStore } from '../../store/settings';
import { normalizeDigits } from '../../utils/format';
import { AppText } from './AppText';

export type AmountInputProps = {
  value: string;
  onChangeText: (v: string) => void;
  color?: string;
  autoFocus?: boolean;
};

/** Keeps Latin digits and a single decimal point with at most 2 decimals. */
function sanitize(raw: string): string {
  let s = normalizeDigits(raw).replace(/[^0-9.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) {
    s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '').slice(0, 2);
    if (dot === 0) s = `0${s}`;
  }
  if (s.length > 1 && s[0] === '0' && s[1] !== '.') s = s.replace(/^0+(?=\d)/, '');
  return s.slice(0, 12);
}

export function AmountInput({ value, onChangeText, color = colors.text, autoFocus }: AmountInputProps) {
  const currency = useSettingsStore((s) => s.currency);
  return (
    <View style={styles.row}>
      <TextInput
        value={value}
        onChangeText={(t) => onChangeText(sanitize(t))}
        keyboardType="decimal-pad"
        autoFocus={autoFocus}
        placeholder="0"
        placeholderTextColor={colors.textFaint}
        selectionColor={color}
        cursorColor={color}
        maxLength={14}
        style={[styles.input, { color }]}
      />
      <AppText variant="title" color={colors.textMuted} style={styles.currency}>
        {currency}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
  },
  input: {
    minWidth: 80,
    height: 76,
    padding: 0,
    fontFamily: fonts.bold,
    fontSize: 42,
    textAlign: 'center',
    includeFontPadding: false,
  },
  currency: { marginStart: spacing.sm },
});
