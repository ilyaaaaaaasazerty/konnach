import React, { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing } from '../../theme';
import { AppText } from './AppText';
import type { IoniconName } from './types';

export type EmptyStateProps = {
  icon: IoniconName;
  title: string;
  subtitle?: string;
  children?: ReactNode;
};

export function EmptyState({ icon, title, subtitle, children }: EmptyStateProps) {
  return (
    <Animated.View entering={FadeInDown.duration(350)} style={styles.wrap}>
      <View style={styles.halo}>
        <View style={styles.circle}>
          <Ionicons name={icon} size={40} color={colors.primary} />
        </View>
      </View>
      <AppText variant="title" weight="bold" center>
        {title}
      </AppText>
      {subtitle ? (
        <AppText color={colors.textMuted} center style={styles.subtitle}>
          {subtitle}
        </AppText>
      ) : null}
      {children ? <View style={styles.children}>{children}</View> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.xl },
  halo: {
    width: 124,
    height: 124,
    borderRadius: 62,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  circle: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  subtitle: { marginTop: spacing.xs },
  children: { marginTop: spacing.xl, alignSelf: 'stretch', alignItems: 'center' },
});
