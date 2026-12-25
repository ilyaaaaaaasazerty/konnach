import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { AppText, Button, Card, Header, Screen, confirm, toast } from '../../components/ui';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { formatDate, formatTime, haptic } from '../../utils/format';
import { BackupError, applyBackup, createBackup, pickBackup } from '../../utils-backup';

export default function BackupScreen() {
  const lastBackupAt = useSettingsStore((s) => s.lastBackupAt);
  const [busy, setBusy] = useState<'create' | 'restore' | null>(null);

  const fail = (e: unknown, fallback: string) => {
    haptic('error');
    toast(e instanceof BackupError ? e.message : fallback);
  };

  const create = async () => {
    if (busy) return;
    setBusy('create');
    try {
      await createBackup();
      haptic('success');
      toast('تم إنشاء النسخة الاحتياطية');
    } catch (e) {
      fail(e, 'تعذّر إنشاء النسخة الاحتياطية');
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    if (busy) return;
    setBusy('restore');
    try {
      const backup = await pickBackup();
      if (!backup) return;
      confirm(
        'استعادة نسخة',
        `سيتم استبدال البيانات الحالية ببيانات النسخة المؤرخة في ${formatDate(backup.createdAt)}. هل تريد المتابعة؟`,
        async () => {
          setBusy('restore');
          try {
            await applyBackup(backup);
            haptic('success');
            toast('تمت استعادة البيانات بنجاح');
          } catch (e) {
            fail(e, 'تعذّرت استعادة النسخة');
          } finally {
            setBusy(null);
          }
        },
        'استعادة'
      );
    } catch (e) {
      fail(e, 'تعذّرت استعادة النسخة');
    } finally {
      setBusy(null);
    }
  };

  const has = lastBackupAt != null;

  return (
    <Screen scroll>
      <Header title="النسخ الاحتياطي" />
      <View style={styles.body}>
        <Animated.View entering={ZoomIn.duration(400)} style={styles.status}>
          <View style={[styles.badge, { backgroundColor: has ? colors.successSoft : colors.primarySoft }]}>
            <Ionicons
              name={has ? 'shield-checkmark' : 'shield-outline'}
              size={44}
              color={has ? colors.success : colors.primary}
            />
          </View>
          <AppText variant="h2" center>
            {has ? 'لديك نسخة احتياطية' : 'لا توجد نسخة احتياطية بعد'}
          </AppText>
          <AppText color={colors.textMuted} center>
            {has
              ? `آخر نسخة: ${formatDate(lastBackupAt)} - ${formatTime(lastBackupAt)}`
              : 'أنشئ نسخة الآن حتى لا تضيع بياناتك إذا ضاع الهاتف'}
          </AppText>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(350)}>
          <Card style={styles.card}>
            <AppText variant="title" weight="bold">
              إنشاء نسخة احتياطية
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              يُحفظ كل شيء في ملف واحد. اختر أين تحفظه: في ملفات الهاتف أو أرسله لنفسك.
            </AppText>
            <Button
              title="إنشاء نسخة احتياطية"
              icon="cloud-upload-outline"
              loading={busy === 'create'}
              onPress={create}
            />
          </Card>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(220).duration(350)}>
          <Card style={styles.card}>
            <AppText variant="title" weight="bold">
              استعادة نسخة
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              اختر ملف نسخة احتياطية محفوظاً سابقاً. ستُستبدل البيانات الحالية ببيانات الملف.
            </AppText>
            <Button
              title="استعادة نسخة"
              icon="cloud-download-outline"
              variant="soft"
              loading={busy === 'restore'}
              onPress={restore}
            />
          </Card>
        </Animated.View>

        <AppText variant="caption" color={colors.textFaint} center>
          النسخ الاحتياطي يعمل بدون إنترنت، وبياناتك لا تغادر هاتفك إلا إذا شاركت الملف بنفسك.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.lg },
  status: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  badge: {
    width: 96,
    height: 96,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  card: { gap: spacing.md },
});
