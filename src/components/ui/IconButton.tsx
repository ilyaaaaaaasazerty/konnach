import React from 'react';
import { StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '../../theme';
import { PressableScale } from './PressableScale';
import type { IoniconName } from './types';

export type IconButtonProps = {
  icon: IoniconName;
  onPress: () => void;
  color?: string;
  size?: number;
  soft?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
};

export function IconButton({ icon, onPress, color = colors.text, size = 22, soft, disabled, accessibilityLabel }: IconButtonProps) {
  const box = Math.max(40, size + 18);
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.88}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      android_ripple={{ color: colors.border, borderless: true, radius: box / 2 }}
      style={[
        styles.base,
        { width: box, height: box },
        soft && styles.soft,
        disabled && styles.disabled,
      ]}
    >
      <Ionicons name={icon} size={size} color={color} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  soft: { backgroundColor: colors.surface2 },
  disabled: { opacity: 0.4 },
});
