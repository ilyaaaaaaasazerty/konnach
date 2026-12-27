import React from 'react';
import Constants from 'expo-constants';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText, Button, Screen } from '../../components/ui';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { formatDate, haptic } from '../../utils/format';

const APP_NAME = 'دفتري';
const APP_VERSION = Constants.expoConfig?.version ?? '1.1.0';

type IconName = keyof typeof Ionicons.glyphMap;

type RowProps = {
  icon: IconName;
  title: string;
  subtitle?: string;
  mark?: 'ok' | 'missing';
  onPress: () => void;
  index: number;
};

function MoreRow({ icon, title, subtitle, mark, onPress, index }: RowProps) {
  return (
    <Animated.View entering={FadeInDown.delay(80 * index).duration(350)}>
      <Pressable
        onPress={() => {
          haptic('light');
          onPress();
        }}
        android_ripple={{ color: colors.surface2 }}
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      >
        <View style={styles.rowIcon}>
          <Ionicons name={icon} size={22} color={colors.primary} />
          {mark ? (
            <View style={[styles.mark, { backgroundColor: mark === 'ok' ? colors.success : colors.warning }]}>
              <Ionicons name={mark === 'ok' ? 'checkmark' : 'alert'} size={10} color={colors.black} />
            </View>
          ) : null}
        </View>
        <View style={styles.rowText}>
          <AppText variant="title" weight="semibold">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="caption" color={colors.textMuted}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        <Ionicons name="chevron-back" size={18} color={colors.textFaint} />
      </Pressable>
    </Animated.View>
  );
}

export default function MoreHomeScreen() {
  const navigation = useNavigation<any>();
  const businessName = useSettingsStore((s) => s.businessName);
  const lastBackupAt = useSettingsStore((s) => s.lastBackupAt);

  const shareApp = () => {
    haptic('light');
    Share.share({
      message: 'أستعمل تطبيق «دفتري» لتسجيل الديون والصندوق والمخزون بدون إنترنت. جرّبه أنت أيضاً!',
    }).catch(() => {});
  };

  return (
    <Screen scroll padded>
      <View style={styles.topBar}>
        <Ionicons name="storefront-outline" size={18} color={colors.textMuted} />
        <AppText color={colors.textMuted} weight="semibold" numberOfLines={1} style={styles.business}>
          {businessName || APP_NAME}
        </AppText>
      </View>
      <AppText variant="h1" style={styles.title}>
        المزيد
      </AppText>

      <Animated.View entering={FadeInDown.duration(350)} style={styles.share}>
        <Button title="شارك التطبيق" icon="share-social-outline" variant="soft" onPress={shareApp} />
      </Animated.View>

      <View style={styles.list}>
        <MoreRow
          index={1}
          icon="card-outline"
          title="بطاقة العمل"
          subtitle="صمّم بطاقتك وشاركها مع زبائنك"
          onPress={() => navigation.navigate('MoreBusinessCard')}
        />
        <MoreRow
          index={2}
          icon="cube-outline"
          title="المخزون والأدوات"
          subtitle="السلع وحضور العمال"
          onPress={() => navigation.navigate('MoreHub')}
        />
        <MoreRow
          index={3}
          icon="settings-outline"
          title="الإعدادات"
          subtitle="بيانات النشاط والعملة"
          onPress={() => navigation.navigate('MoreSettings')}
        />
        <MoreRow
          index={4}
          icon="cloud-done-outline"
          title="النسخ الاحتياطي"
          subtitle={lastBackupAt ? `آخر نسخة: ${formatDate(lastBackupAt)}` : 'لا توجد نسخة احتياطية بعد'}
          mark={lastBackupAt ? 'ok' : 'missing'}
          onPress={() => navigation.navigate('MoreBackup')}
        />
      </View>

      <View style={styles.footer}>
        <AppText variant="title" weight="bold" color={colors.textMuted} center>
          {APP_NAME}
        </AppText>
        <AppText variant="caption" color={colors.textFaint} center>
          الإصدار {APP_VERSION}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  business: { flex: 1 },
  title: { marginTop: spacing.sm },
  share: { marginTop: spacing.lg },
  list: { marginTop: spacing.xl, gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  rowPressed: { transform: [{ scale: 0.98 }], opacity: 0.9 },
  rowIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    position: 'absolute',
    bottom: -2,
    end: -2,
    width: 16,
    height: 16,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.surface,
  },
  rowText: { flex: 1 },
  footer: { marginTop: spacing.xxl, marginBottom: spacing.xl },
});
