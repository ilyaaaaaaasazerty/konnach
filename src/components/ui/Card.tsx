import React from 'react';
import { StyleSheet, View, ViewProps } from 'react-native';
import { colors, radius, spacing } from '../../theme';
import { PressableScale } from './PressableScale';

export type CardProps = ViewProps & { onPress?: () => void };

export function Card({ onPress, style, children, ...rest }: CardProps) {
  if (onPress) {
    return (
      <PressableScale {...rest} onPress={onPress} scaleTo={0.98} style={[styles.card, style]}>
        {children}
      </PressableScale>
    );
  }
  return (
    <View {...rest} style={[styles.card, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
});
