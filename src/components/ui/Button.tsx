import React from 'react';
import { ActivityIndicator, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../../theme';
import { haptic } from '../../utils/format';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';
import type { IoniconName } from './types';

export type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'success' | 'danger' | 'soft' | 'ghost';
  icon?: IoniconName;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: ViewStyle;
};

const VARIANTS: Record<NonNullable<ButtonProps['variant']>, { bg: string; fg: string; border?: string }> = {
  primary: { bg: colors.primary, fg: colors.white },
  success: { bg: colors.success, fg: colors.black },
  danger: { bg: colors.danger, fg: colors.black },
  soft: { bg: colors.primarySoft, fg: colors.primary },
  ghost: { bg: 'transparent', fg: colors.text, border: colors.border },
};

export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, small, style }: ButtonProps) {
  const v = VARIANTS[variant];
  const inactive = disabled || loading;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={[
        styles.base,
        small ? styles.small : styles.regular,
        { backgroundColor: v.bg },
        v.border ? { borderWidth: 1, borderColor: v.border } : null,
        disabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={small ? 16 : 20} color={v.fg} style={styles.icon} /> : null}
          <AppText weight="bold" color={v.fg} numberOfLines={1} style={{ fontSize: small ? 13 : 16 }}>
            {title}
          </AppText>
        </>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  regular: { minHeight: 52, paddingHorizontal: spacing.xl, borderRadius: radius.lg },
  small: { minHeight: 38, paddingHorizontal: spacing.lg, borderRadius: radius.md },
  icon: { marginEnd: spacing.sm },
  disabled: { opacity: 0.45 },
});
