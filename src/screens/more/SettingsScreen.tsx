import React, { useState } from 'react';
import * as Updates from 'expo-updates';
import { StyleSheet, Switch, View } from 'react-native';
import { AppText, Button, Card, Header, Input, Screen, confirm, toast } from '../../components/ui';
import { useSettingsStore } from '../../store/settings';
import { colors, spacing } from '../../theme';
import { haptic } from '../../utils/format';
import { resetAllStores } from '../../utils-backup';
import { ProfileFields, cleanProfile, type Profile } from './ProfileFields';

export default function SettingsScreen() {
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const update = useSettingsStore((s) => s.update);

  const [profile, setProfile] = useState<Profile>(() => {
    const s = useSettingsStore.getState();
    return { businessName: s.businessName, ownerName: s.ownerName, phone: s.phone, address: s.address };
  });
  const [currency, setCurrency] = useState(() => useSettingsStore.getState().currency);
  const [nameError, setNameError] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);

  const checkUpdate = async () => {
    if (!Updates.isEnabled) {
      toast('فحص التحديثات غير متاح في هذه النسخة');
      return;
    }
    setCheckingUpdate(true);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) {
        setUpdateReady(false);
        toast('التطبيق محدّث');
        return;
      }
      await Updates.fetchUpdateAsync();
      setUpdateReady(true);
      toast('تم تنزيل تحديث. اضغط تطبيق التحديث الآن');
    } catch {
      toast('تعذّر فحص التحديث. تحقق من الاتصال بالإنترنت');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const applyUpdate = async () => {
    try { await Updates.reloadAsync(); }
    catch { toast('تعذّر تشغيل التحديث'); }
  };

  const save = () => {
    const clean = cleanProfile(profile);
    if (!clean.businessName) {
      setNameError('اسم النشاط مطلوب');
      haptic('error');
      return;
    }
    update({ ...clean, currency: currency.trim() || 'دج' });
    haptic('success');
    toast('تم حفظ الإعدادات');
  };

  const wipe = () =>
    confirm(
      'مسح كل البيانات',
      'سيتم حذف كل الديون وحركات الصندوق والمخزون والموظفين والإعدادات نهائياً. لا يمكن التراجع عن هذا الإجراء.',
      () => {
        resetAllStores();
        haptic('success');
        toast('تم مسح كل البيانات');
      },
      'مسح الكل'
    );

  return (
    <Screen scroll>
      <Header title="الإعدادات" />
      <View style={styles.body}>
        <AppText variant="title" weight="bold">
          بيانات النشاط
        </AppText>
        <ProfileFields
          value={profile}
          nameError={nameError || undefined}
          onChange={(patch) => {
            setProfile((p) => ({ ...p, ...patch }));
            if (patch.businessName !== undefined) setNameError('');
          }}
        />
        <Input
          label="العملة"
          placeholder="دج"
          value={currency}
          onChangeText={setCurrency}
          maxLength={8}
        />
        <Button title="حفظ" icon="checkmark" onPress={save} />
        <Card style={{ gap: spacing.md }}>
          <AppText variant="title" weight="bold">تحديث التطبيق</AppText>
          <AppText variant="caption" color={colors.textMuted}>
            افحص وجود تحديث منشور، ثم طبّقه لإعادة تشغيل التطبيق بالإصدار الجديد.
          </AppText>
          {updateReady ? (
            <Button title="تطبيق التحديث الآن" icon="refresh" onPress={applyUpdate} />
          ) : (
            <Button title="التحقق من التحديثات" icon="cloud-download-outline" loading={checkingUpdate} disabled={checkingUpdate} onPress={checkUpdate} />
          )}
        </Card>

        <Card style={styles.toggle}>
          <View style={styles.toggleText}>
            <AppText variant="title" weight="semibold">
              الاهتزاز عند اللمس
            </AppText>
            <AppText variant="caption" color={colors.textMuted}>
              اهتزاز خفيف عند تنفيذ العمليات
            </AppText>
          </View>
          <Switch
            value={hapticsEnabled}
            onValueChange={(v) => update({ hapticsEnabled: v })}
            trackColor={{ false: colors.border, true: colors.primaryDark }}
            thumbColor={hapticsEnabled ? colors.primary : colors.textMuted}
          />
        </Card>

        <View style={styles.danger}>
          <AppText variant="title" weight="bold" color={colors.danger}>
            منطقة الخطر
          </AppText>
          <AppText variant="caption" color={colors.textMuted}>
            ننصحك بإنشاء نسخة احتياطية قبل مسح البيانات.
          </AppText>
          <Button title="مسح كل البيانات" icon="trash-outline" variant="danger" onPress={wipe} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: spacing.md },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  toggleText: { flex: 1 },
  danger: { marginTop: spacing.xl, marginBottom: spacing.xl, gap: spacing.sm },
});
