import React, { ReactNode } from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors, spacing } from '../../theme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';

export type HeaderProps = {
  title: string;
  onBack?: () => void;
  hideBack?: boolean;
  right?: ReactNode;
};

export function Header({ title, onBack, hideBack, right }: HeaderProps) {
  const navigation = useNavigation<any>();
  const goBack = onBack ?? (() => navigation.canGoBack() && navigation.goBack());
  return (
    <View style={styles.row}>
      {!hideBack && (
        <IconButton
          // In RTL the "back" direction is towards the right edge.
          icon={I18nManager.isRTL ? 'arrow-forward' : 'arrow-back'}
          onPress={goBack}
          accessibilityLabel="رجوع"
        />
      )}
      <AppText variant="title" weight="bold" numberOfLines={1} style={[styles.title, hideBack && styles.titleNoBack]}>
        {title}
      </AppText>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.bg,
  },
  title: { flex: 1, marginStart: spacing.xs, fontSize: 18 },
  titleNoBack: { marginStart: spacing.sm },
  right: { flexDirection: 'row', alignItems: 'center', marginStart: spacing.sm },
});
