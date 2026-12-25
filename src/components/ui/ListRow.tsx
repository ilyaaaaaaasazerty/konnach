import React, { ReactNode } from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../../theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';
import type { IoniconName } from './types';

export type ListRowProps = {
  title: string;
  subtitle?: string;
  icon?: IoniconName;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
};

export function ListRow({ title, subtitle, icon, right, onPress, chevron }: ListRowProps) {
  const content = (
    <>
      {icon ? (
        <View style={styles.iconBox}>
          <Ionicons name={icon} size={20} color={colors.primary} />
        </View>
      ) : null}
      <View style={styles.texts}>
        <AppText weight="semibold" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
      {chevron ? (
        <Ionicons
          name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'}
          size={18}
          color={colors.textFaint}
          style={styles.chevron}
        />
      ) : null}
    </>
  );

  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} style={styles.row} accessibilityRole="button">
      {content}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    marginBottom: spacing.sm,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    marginEnd: spacing.md,
  },
  texts: { flex: 1 },
  right: { marginStart: spacing.md, alignItems: 'flex-end' },
  chevron: { marginStart: spacing.sm },
});
