import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../components/ui/AppText';
import type { IoniconName } from '../components/ui/types';
import { colors, radius, spacing } from '../theme';
import { haptic } from '../utils/format';
import { safeBottomInset } from '../components/ui/Screen';

export const TAB_ICONS: Record<string, { on: IoniconName; off: IoniconName }> = {
  CreditHome: { on: 'book', off: 'book-outline' },
  CashHome: { on: 'wallet', off: 'wallet-outline' },
  InvoiceHome: { on: 'receipt', off: 'receipt-outline' },
  AssistantHome: { on: 'mic', off: 'mic-outline' },
  MoreHome: { on: 'grid', off: 'grid-outline' },
};

function TabItem({
  label,
  icon,
  focused,
  onPress,
  onLongPress,
}: {
  label: string;
  icon: { on: IoniconName; off: IoniconName };
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const active = useSharedValue(focused ? 1 : 0);
  const press = useSharedValue(1);

  useEffect(() => {
    active.value = focused ? withSpring(1, { damping: 15, stiffness: 220 }) : withTiming(0, { duration: 160 });
  }, [focused, active]);

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: active.value,
    transform: [{ scaleX: 0.3 + 0.7 * active.value }],
  }));
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: press.value * (1 + 0.12 * active.value) }, { translateY: -2 * active.value }],
  }));

  const tint = focused ? colors.primary : colors.textMuted;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => {
        press.value = withTiming(0.9, { duration: 80 });
      }}
      onPressOut={() => {
        press.value = withSpring(1, { damping: 12, stiffness: 260 });
      }}
      style={styles.item}
    >
      <Animated.View style={[styles.indicator, indicatorStyle]} />
      <Animated.View style={iconStyle}>
        <Ionicons name={focused ? icon.on : icon.off} size={23} color={tint} />
      </Animated.View>
      <AppText variant="caption" weight={focused ? 'bold' : 'regular'} color={tint} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: safeBottomInset(insets.bottom) }]}>
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : options.title ?? route.name;
        const focused = state.index === index;
        return (
          <TabItem
            key={route.key}
            label={label}
            icon={TAB_ICONS[route.name] ?? { on: 'ellipse', off: 'ellipse-outline' }}
            focused={focused}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                haptic('light');
                navigation.navigate(route.name, route.params);
              }
            }}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  indicator: {
    position: 'absolute',
    top: 0,
    width: 36,
    height: 3,
    borderBottomStartRadius: radius.sm,
    borderBottomEndRadius: radius.sm,
    backgroundColor: colors.primary,
  },
});
