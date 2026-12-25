import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText, Card, Header, Screen } from '../../components/ui';
import { colors, radius, spacing } from '../../theme';
import { haptic } from '../../utils/format';

type IconName = keyof typeof Ionicons.glyphMap;

const items: { route: string; icon: IconName; title: string; subtitle: string }[] = [
  { route: 'InventoryHome', icon: 'cube-outline', title: 'المخزون', subtitle: 'سلعك وكمياتها وأسعارها والمبيعات' },
  { route: 'StaffHome', icon: 'people-outline', title: 'حضور الموظفين', subtitle: 'سجّل الحضور والغياب وادفع الرواتب' },
  { route: 'PrinterSettings', icon: 'print-outline', title: 'الطابعة', subtitle: 'اربط طابعة الفواتير المحمولة عبر البلوتوث' },
  { route: 'WebsiteSettings', icon: 'globe-outline', title: 'ربط الموقع', subtitle: 'اعرض منتجاتك في موقعك أو أخفها' },
];

export default function MoreHubScreen() {
  const navigation = useNavigation<any>();
  return (
    <Screen>
      <Header title="المخزون والأدوات" />
      <View style={styles.body}>
        {items.map((item, i) => (
          <Animated.View key={item.route} entering={FadeInDown.delay(100 * i).duration(350)}>
            <Card
              style={styles.card}
              onPress={() => {
                haptic('light');
                navigation.navigate(item.route);
              }}
            >
              <View style={styles.icon}>
                <Ionicons name={item.icon} size={30} color={colors.primary} />
              </View>
              <View style={styles.text}>
                <AppText variant="h2">{item.title}</AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  {item.subtitle}
                </AppText>
              </View>
              <Ionicons name="chevron-back" size={20} color={colors.textFaint} />
            </Card>
          </Animated.View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.xl },
  icon: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
});
