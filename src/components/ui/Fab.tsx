import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../../theme';
import { haptic } from '../../utils/format';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';
import { useBottomInset } from './Screen';
import type { IoniconName } from './types';

export type FabProps = {
  icon?: IoniconName;
  label?: string;
  onPress: () => void;
};

/** Floating action button pinned to the bottom-end corner of its parent screen. */
export function Fab({ icon = 'add', label, onPress }: FabProps) {
  const bottom = useBottomInset();
  return (
    <Animated.View
      entering={ZoomIn.duration(250)}
      pointerEvents="box-none"
      style={[styles.holder, { bottom: spacing.xl + bottom }]}
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={label}
        scaleTo={0.92}
        onPress={() => {
          haptic('medium');
          onPress();
        }}
        style={[styles.fab, label ? styles.extended : styles.round]}
      >
        <Ionicons name={icon} size={26} color={colors.white} />
        {label ? (
          <AppText weight="bold" color={colors.white} style={styles.label}>
            {label}
          </AppText>
        ) : null}
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  holder: { position: 'absolute', end: spacing.lg, zIndex: 10 },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 58,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    elevation: 8,
    shadowColor: colors.primary,
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  round: { width: 58 },
  extended: { paddingHorizontal: spacing.xl },
  label: { marginStart: spacing.sm },
});
