import React, { useState } from 'react';
import { I18nManager, StyleSheet, TextInput, TextInputProps, View } from 'react-native';
import { colors, fonts, radius, spacing } from '../../theme';
import { AppText } from './AppText';

export type InputProps = TextInputProps & { label?: string; error?: string };

export function Input({ label, error, style, onFocus, onBlur, multiline, ...rest }: InputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      {label ? (
        <AppText variant="caption" color={colors.textMuted} style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <TextInput
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        multiline={multiline}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          multiline && styles.multiline,
          focused && styles.focused,
          !!error && styles.errored,
          style,
        ]}
      />
      {error ? (
        <AppText variant="caption" color={colors.danger} style={styles.error}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  label: { marginBottom: spacing.xs, marginStart: spacing.xs },
  input: {
    minHeight: 52,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
    textAlign: I18nManager.isRTL ? 'right' : 'left',
  },
  multiline: { minHeight: 96, textAlignVertical: 'top', paddingTop: spacing.md },
  focused: { borderColor: colors.primary },
  errored: { borderColor: colors.danger },
  error: { marginTop: spacing.xs, marginStart: spacing.xs },
});
