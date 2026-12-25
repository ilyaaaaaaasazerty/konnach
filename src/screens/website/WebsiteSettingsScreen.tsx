import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText, Button, Card, Header, Input, Screen, confirm, toast } from '../../components/ui';
import { useInventoryStore } from '../../store/inventory';
import { useWebsiteStore } from '../../store/website';
import { colors, radius, spacing } from '../../theme';
import { formatDate, formatTime, haptic } from '../../utils/format';
import { WebsiteError } from '../../sync/api';
import { computeSyncCounts, importFromWebsite, linkWebsite, syncNow, unlinkWebsite } from '../../sync/engine';

const errText = (e: unknown) => (e instanceof WebsiteError ? e.message : 'حدث خطأ غير متوقع. حاول مرة أخرى.');

export default function WebsiteSettingsScreen() {
  const linked = useWebsiteStore((s) => s.linked);
  return (
    <Screen scroll>
      <Header title="ربط الموقع" />
      <View style={styles.body}>{linked ? <LinkedView /> : <LinkForm />}</View>
    </Screen>
  );
}

/* ------------------------------------------------------------ not linked */

function LinkForm() {
  const [server, setServer] = useState(() => useWebsiteStore.getState().serverUrl);
  const [email, setEmail] = useState(() => useWebsiteStore.getState().email);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!server.trim() || !email.trim() || !password) {
      setError('املأ العنوان والبريد الإلكتروني وكلمة المرور');
      haptic('error');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await linkWebsite(server, email, password);
      setPassword('');
      haptic('success');
      toast('تم ربط الموقع');
    } catch (e) {
      setError(errText(e));
      haptic('error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Animated.View entering={FadeInDown.duration(350)} style={styles.gap}>
      <Card style={styles.intro}>
        <View style={styles.bigIcon}>
          <Ionicons name="globe-outline" size={34} color={colors.primary} />
        </View>
        <AppText variant="title" weight="bold" center>
          اعرض منتجاتك في موقع متجرك
        </AppText>
        <AppText variant="caption" color={colors.textMuted} center>
          بعد الربط، تظهر في الموقع المنتجات التي فعّلت لها «إظهار في الموقع»، مع صورها وفئاتها وأسعارها. باقي المنتجات تبقى
          مخفية. الكمية وسعر الشراء لا يُرسلان أبداً.
        </AppText>
      </Card>

      <Input
        label="عنوان الخادم"
        placeholder="http://192.168.1.20:9000"
        value={server}
        onChangeText={setServer}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <Input
        label="البريد الإلكتروني للمدير"
        placeholder="admin@example.com"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
      />
      <Input
        label="كلمة المرور"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        error={error || undefined}
      />
      <Button title="ربط الموقع" icon="link-outline" onPress={submit} loading={busy} disabled={busy} />

      <View style={styles.hint}>
        <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
        <AppText variant="caption" color={colors.textMuted} style={styles.flex}>
          يجب أن يكون الهاتف والحاسوب الذي يشغّل الموقع على نفس شبكة الواي فاي. كلمة المرور لا تُحفظ في الهاتف: يُنشأ مفتاح
          خاص بهذا الهاتف ويُحفظ بشكل آمن.
        </AppText>
      </View>
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- linked */

function LinkedView() {
  const serverUrl = useWebsiteStore((s) => s.serverUrl);
  const email = useWebsiteStore((s) => s.email);
  const lastSyncAt = useWebsiteStore((s) => s.lastSyncAt);
  const lastError = useWebsiteStore((s) => s.lastError);
  const syncing = useWebsiteStore((s) => s.syncing);
  const productState = useWebsiteStore((s) => s.products);
  const categoryState = useWebsiteStore((s) => s.categories);
  const products = useInventoryStore((s) => s.products);
  const categories = useInventoryStore((s) => s.categories);
  const [importing, setImporting] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  const counts = useMemo(
    () => computeSyncCounts({ products, categories }, { products: productState, categories: categoryState }),
    [products, categories, productState, categoryState],
  );

  const runSync = async () => {
    haptic('light');
    const r = await syncNow();
    if (r.failed) {
      haptic('error');
      toast('تعذرت مزامنة بعض العناصر، ستتم إعادة المحاولة');
    } else {
      haptic('success');
      toast(r.pushed ? `تم إرسال ${r.pushed} تغيير إلى الموقع` : 'كل شيء محدّث');
    }
  };

  const runImport = async () => {
    setImporting(true);
    try {
      const n = await importFromWebsite();
      haptic('success');
      toast(n ? `تم استيراد ${n} منتج من الموقع` : 'لا توجد منتجات جديدة في الموقع');
    } catch (e) {
      haptic('error');
      toast(errText(e));
    } finally {
      setImporting(false);
    }
  };

  const unlink = () =>
    confirm(
      'فصل الموقع',
      'سيتوقف إرسال التغييرات إلى الموقع ويُحذف مفتاح الربط من الهاتف. المنتجات الموجودة في الموقع تبقى كما هي.',
      async () => {
        setUnlinking(true);
        try {
          await unlinkWebsite();
          haptic('success');
          toast('تم فصل الموقع');
        } finally {
          setUnlinking(false);
        }
      },
      'فصل',
    );

  return (
    <View style={styles.gap}>
      <Animated.View entering={FadeInDown.duration(350)}>
        <Card style={styles.statusCard}>
          <View style={styles.statusRow}>
            <View style={[styles.dot, { backgroundColor: lastError ? colors.warning : colors.success }]} />
            <AppText variant="title" weight="bold" style={styles.flex}>
              مرتبط بالموقع
            </AppText>
            <Ionicons name="globe-outline" size={22} color={colors.primary} />
          </View>
          <AppText variant="caption" color={colors.textMuted}>
            {serverUrl}
            {email ? `  •  ${email}` : ''}
          </AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {syncing
              ? 'جارٍ المزامنة…'
              : lastSyncAt
                ? `آخر مزامنة: ${formatDate(lastSyncAt)} ${formatTime(lastSyncAt)}`
                : 'لم تتم المزامنة بعد'}
          </AppText>
        </Card>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(80).duration(350)} style={styles.stats}>
        <Stat label="في الموقع" value={counts.online} color={colors.success} icon="eye-outline" />
        <Stat label="بانتظار الإرسال" value={counts.pending} color={colors.warning} icon="time-outline" />
        <Stat label="فشل" value={counts.failed} color={colors.danger} icon="alert-circle-outline" />
      </Animated.View>

      {lastError ? (
        <Animated.View entering={FadeInDown.duration(300)} style={styles.errorBox}>
          <Ionicons name="warning-outline" size={20} color={colors.danger} />
          <AppText variant="caption" color={colors.text} style={styles.flex}>
            {lastError}
          </AppText>
        </Animated.View>
      ) : null}

      <Animated.View entering={FadeInDown.delay(160).duration(350)} style={styles.gap}>
        <Button title="مزامنة الآن" icon="sync-outline" onPress={runSync} loading={syncing} disabled={syncing} />
        <Button
          title="استيراد منتجات الموقع"
          icon="download-outline"
          variant="soft"
          onPress={runImport}
          loading={importing}
          disabled={importing || syncing}
        />
        <AppText variant="caption" color={colors.textMuted}>
          الاستيراد يضيف إلى التطبيق منتجات الموقع وفئاته غير الموجودة فيه بعد (بكمية 0 وسعر شراء 0)، ثم تصبح مرتبطة.
        </AppText>
      </Animated.View>

      <View style={styles.hint}>
        <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
        <AppText variant="caption" color={colors.textMuted} style={styles.flex}>
          تُرسل التغييرات تلقائياً عند تعديل منتج أو فئة. إذا كان الهاتف بعيداً عن الشبكة تبقى بانتظار الإرسال وتُعاد المحاولة لاحقاً.
        </AppText>
      </View>

      <Button title="فصل الموقع" icon="unlink-outline" variant="ghost" onPress={unlink} loading={unlinking} />
    </View>
  );
}

function Stat({
  label,
  value,
  color,
  icon,
}: {
  label: string;
  value: number;
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Card style={styles.stat}>
      <Ionicons name={icon} size={20} color={color} />
      <AppText variant="h2" color={value ? color : colors.textMuted}>
        {value}
      </AppText>
      <AppText variant="caption" color={colors.textMuted} center>
        {label}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { paddingTop: spacing.md, gap: spacing.md },
  gap: { gap: spacing.md },
  flex: { flex: 1 },
  intro: { alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  bigIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', marginTop: spacing.sm },
  statusCard: { gap: spacing.xs },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: radius.pill },
  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, alignItems: 'center', gap: spacing.xs, padding: spacing.md },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
});
