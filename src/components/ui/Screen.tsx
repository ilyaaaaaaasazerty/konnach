import React, { ReactNode, useContext } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '../../theme';

export type ScreenProps = {
  children?: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  style?: ViewStyle;
};

/** Returns the bottom inset a screen must leave free (0 inside the tab navigator, which pads itself). */
export function useBottomInset(): number {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useContext(BottomTabBarHeightContext);
  return tabBarHeight != null ? 0 : safeBottomInset(insets.bottom);
}

/** Keep tappable content clear of Android's gesture or three-button system navigation area. */
export function safeBottomInset(inset: number): number {
  return Platform.OS === 'android' ? Math.max(inset, 24) : inset;
}

export function Screen({ children, scroll = false, padded = true, style }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useContext(BottomTabBarHeightContext);
  const pad = padded ? spacing.lg : 0;
  const edges = tabBarHeight != null ? ['top'] as const : ['top', 'bottom'] as const;
  const extraBottom = tabBarHeight != null ? 0 : Math.max(0, safeBottomInset(insets.bottom) - insets.bottom);

  return (
    <SafeAreaView edges={edges} style={[styles.root, { paddingBottom: extraBottom }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        {scroll ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[{ paddingHorizontal: pad, paddingBottom: spacing.xxl }, style]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.flex, { paddingHorizontal: pad }, style]}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
});
