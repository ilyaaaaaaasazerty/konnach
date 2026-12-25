import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText, Button, Card, Header, IconButton, ListRow, Screen, SegmentedControl, toast } from '../../components/ui';
import { usePrinterStore, type PaperWidth } from '../../store/printer';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { haptic } from '../../utils/format';
import { disconnectPrinter, ensureConnected, refreshConnection, useConnectionStore, usePrinterStatus } from '../../printing/connection';
import { connectErrorMessage, printReceiptBluetooth } from '../../printing/print';
import { ReceiptView } from '../../printing/ReceiptView';
import { sampleReceipt } from '../../printing/receiptText';
import { ensureBluetoothPermissions, hasBluetoothPermissions, transport, type PairedDevice } from '../../printing/transport';

const PAPER_OPTIONS = [
  { key: '58', label: '58 مم (صغيرة)' },
  { key: '80', label: '80 مم (كبيرة)' },
];

export default function PrinterSettingsScreen() {
  const address = usePrinterStore((s) => s.address);
  const paperWidth = usePrinterStore((s) => s.paperWidth);
  const selectPrinter = usePrinterStore((s) => s.selectPrinter);
  const clearPrinter = usePrinterStore((s) => s.clearPrinter);
  const setPaperWidth = usePrinterStore((s) => s.setPaperWidth);
  const barcodeAddress = usePrinterStore((s) => s.barcodeAddress);
  const barcodeName = usePrinterStore((s) => s.barcodeName);
  const selectBarcodePrinter = usePrinterStore((s) => s.selectBarcodePrinter);
  const status = usePrinterStatus();
  const connecting = useConnectionStore((s) => s.connecting);
  const printing = useConnectionStore((s) => s.printing);
  const bizName = useSettingsStore((s) => s.businessName);
  const bizPhone = useSettingsStore((s) => s.phone);
  const bizAddress = useSettingsStore((s) => s.address);
  const business = { name: bizName, phone: bizPhone, address: bizAddress };

  const [granted, setGranted] = useState<boolean | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [loading, setLoading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const available = transport.available;

  const loadDevices = useCallback(async (ask: boolean) => {
    if (!available) return;
    setLoading(true);
    try {
      let ok = await hasBluetoothPermissions();
      if (!ok && ask) ok = await ensureBluetoothPermissions();
      setGranted(ok);
      if (!ok) return;
      const on = await transport.isEnabled();
      setEnabled(on);
      if (!on) {
        setDevices([]);
        return;
      }
      setDevices(await transport.listPaired());
      await refreshConnection();
    } catch {
      toast('تعذّر قراءة الأجهزة المقترنة');
    } finally {
      setLoading(false);
    }
  }, [available]);

  // Refresh on every focus (the user may come back from the phone's Bluetooth settings);
  // the first time, ask for the permissions right away.
  const askedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      loadDevices(!askedOnce.current);
      askedOnce.current = true;
    }, [loadDevices]),
  );

  const connect = async (addr: string) => {
    const r = await ensureConnected(addr, { askEnable: true });
    if (r === 'ok') {
      haptic('success');
      toast('تم الاتصال بالطابعة');
    } else {
      haptic('error');
      toast(connectErrorMessage(r));
    }
  };

  const choose = async (d: PairedDevice) => {
    if (d.address !== address) {
      await disconnectPrinter();
      selectPrinter(d);
    }
    haptic('light');
    await connect(d.address);
  };

  const enableBluetooth = async () => {
    const ok = await transport.requestEnable();
    setEnabled(ok);
    if (ok) loadDevices(false);
  };

  const testPrint = async () => {
    try {
      await printReceiptBluetooth(sampleReceipt(business));
      haptic('success');
      toast('تم إرسال ورقة التجربة إلى الطابعة');
    } catch (e) {
      haptic('error');
      toast(e instanceof Error ? e.message : 'تعذّرت الطباعة');
    }
  };

  const stateLabel = connecting ? 'جارٍ الاتصال…' : status.connected ? 'متصلة' : 'غير متصلة';
  const stateColor = connecting ? colors.warning : status.connected ? colors.success : colors.textMuted;

  return (
    <Screen padded={false}>
      <Header title="الطابعة" />
      <Animated.ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* hint */}
        <Animated.View entering={FadeInDown.duration(300)}>
          <Card style={styles.hint}>
            <Ionicons name="information-circle" size={22} color={colors.primary} />
            <View style={styles.flex}>
              <AppText variant="body" weight="semibold">
                اقرن الطابعة أولًا من إعدادات البلوتوث في الهاتف
              </AppText>
              <AppText variant="caption" color={colors.textMuted}>
                شغّل الطابعة، افتح إعدادات البلوتوث في الهاتف وأقرنها (الرمز غالبًا 0000 أو 1234)، ثم ارجع واخترها من القائمة أدناه.
              </AppText>
              {available ? (
                <Button
                  title="فتح إعدادات البلوتوث"
                  icon="bluetooth"
                  variant="ghost"
                  small
                  onPress={() => transport.openSettings()}
                  style={styles.hintBtn}
                />
              ) : null}
            </View>
          </Card>
        </Animated.View>

        {!available ? (
          <Card style={styles.warn}>
            <Ionicons name="alert-circle" size={22} color={colors.warning} />
            <AppText variant="body" style={styles.flex}>
              البلوتوث غير متاح في هذه النسخة من التطبيق. ستتم الطباعة عبر نافذة الطباعة في النظام، ويمكنك دائمًا مشاركة الفاتورة كملف PDF.
            </AppText>
          </Card>
        ) : null}

        {available && granted === false ? (
          <Card style={styles.warn}>
            <Ionicons name="lock-closed" size={22} color={colors.warning} />
            <View style={styles.flex}>
              <AppText variant="body">يحتاج التطبيق إذن البلوتوث لرؤية الطابعات المقترنة والاتصال بها.</AppText>
              <Button title="السماح باستخدام البلوتوث" icon="key" small onPress={() => loadDevices(true)} style={styles.hintBtn} />
            </View>
          </Card>
        ) : null}

        {available && granted && enabled === false ? (
          <Card style={styles.warn}>
            <Ionicons name="bluetooth" size={22} color={colors.warning} />
            <View style={styles.flex}>
              <AppText variant="body">البلوتوث مُطفأ في الهاتف.</AppText>
              <Button title="تشغيل البلوتوث" icon="power" small onPress={enableBluetooth} style={styles.hintBtn} />
            </View>
          </Card>
        ) : null}

        {/* selected printer */}
        <AppText variant="title" style={styles.section}>
          الطابعة المختارة
        </AppText>
        <Card>
          {status.configured ? (
            <>
              <View style={styles.selRow}>
                <View style={styles.printerIcon}>
                  <Ionicons name="print" size={24} color={colors.primary} />
                </View>
                <View style={styles.flex}>
                  <AppText weight="bold" numberOfLines={1}>
                    {status.name}
                  </AppText>
                  <View style={styles.stateRow}>
                    {connecting ? (
                      <ActivityIndicator size="small" color={stateColor} />
                    ) : (
                      <View style={[styles.dot, { backgroundColor: stateColor }]} />
                    )}
                    <AppText variant="caption" color={stateColor}>
                      {stateLabel}
                    </AppText>
                  </View>
                </View>
                <IconButton
                  icon="trash-outline"
                  color={colors.danger}
                  onPress={async () => {
                    await disconnectPrinter();
                    clearPrinter();
                    haptic('light');
                  }}
                  accessibilityLabel="إزالة الطابعة"
                />
              </View>
              <View style={styles.actions}>
                {status.connected ? (
                  <Button title="قطع الاتصال" variant="ghost" small icon="close-circle-outline" onPress={() => disconnectPrinter()} style={styles.flex} />
                ) : (
                  <Button
                    title="اتصال"
                    variant="soft"
                    small
                    icon="bluetooth"
                    loading={connecting}
                    disabled={!available}
                    onPress={() => address && connect(address)}
                    style={styles.flex}
                  />
                )}
                <Button
                  title="طباعة تجريبية"
                  small
                  icon="print-outline"
                  loading={printing}
                  disabled={!available || connecting}
                  onPress={testPrint}
                  style={styles.flex}
                />
              </View>
            </>
          ) : (
            <AppText color={colors.textMuted}>
              لم تختر طابعة بعد. بدون طابعة بلوتوث تُفتح نافذة الطباعة في النظام.
            </AppText>
          )}
        </Card>

        {/* paper width */}
        <AppText variant="title" style={styles.section}>
          عرض الورق
        </AppText>
        <SegmentedControl
          options={PAPER_OPTIONS}
          value={String(paperWidth)}
          onChange={(k) => setPaperWidth(Number(k) as PaperWidth)}
        />

        <AppText variant="title" style={styles.section}>طابعة الباركود</AppText>
        <Card>
          <AppText color={colors.textMuted}>
            {barcodeName || 'تُستخدم طابعة الفواتير تلقائيًا'}
          </AppText>
          {devices.map((d) => (
            <ListRow key={d.address} title={d.name} subtitle={d.address} icon="print-outline"
              onPress={() => selectBarcodePrinter(d)}
              right={barcodeAddress === d.address ? <Ionicons name="checkmark-circle" size={24} color={colors.success} /> : undefined}
            />
          ))}
          {barcodeAddress ? <Button title="استخدام طابعة الفواتير" variant="ghost" small onPress={() => selectBarcodePrinter(null)} /> : null}
        </Card>

        {/* paired devices */}
        {available ? (
          <>
            <View style={styles.sectionRow}>
              <AppText variant="title" style={styles.flex}>
                الأجهزة المقترنة
              </AppText>
              {loading ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <IconButton icon="refresh" soft onPress={() => loadDevices(true)} accessibilityLabel="تحديث" />
              )}
            </View>
            {devices.length === 0 && !loading ? (
              <Card>
                <AppText color={colors.textMuted} center>
                  {granted && enabled !== false
                    ? 'لا توجد أجهزة مقترنة. اقرن الطابعة من إعدادات البلوتوث ثم اضغط تحديث.'
                    : 'ستظهر الأجهزة المقترنة هنا بعد السماح بالبلوتوث وتشغيله.'}
                </AppText>
              </Card>
            ) : null}
            {devices.map((d, i) => {
              const selected = d.address === address;
              return (
                <Animated.View key={d.address} entering={FadeInDown.delay(i * 40).duration(260)} style={styles.deviceWrap}>
                  <ListRow
                    title={d.name}
                    subtitle={d.address}
                    icon={selected ? 'print' : 'print-outline'}
                    onPress={() => choose(d)}
                    right={
                      selected ? (
                        <Ionicons name="checkmark-circle" size={24} color={colors.success} />
                      ) : (
                        <AppText variant="caption" color={colors.primary}>
                          اختيار
                        </AppText>
                      )
                    }
                  />
                </Animated.View>
              );
            })}
          </>
        ) : null}

        {/* preview */}
        <View style={styles.sectionRow}>
          <AppText variant="title" style={styles.flex}>
            معاينة الفاتورة
          </AppText>
          <Button
            title={showPreview ? 'إخفاء' : 'عرض'}
            variant="ghost"
            small
            icon={showPreview ? 'eye-off-outline' : 'eye-outline'}
            onPress={() => setShowPreview((v) => !v)}
          />
        </View>
        {showPreview ? (
          <Animated.View entering={FadeInDown.duration(260)} style={styles.preview}>
            <ReceiptView data={sampleReceipt(business)} widthPx={paperWidth === 80 ? 300 : 230} paperWidth={paperWidth} />
          </Animated.View>
        ) : null}
      </Animated.ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  flex: { flex: 1 },
  hint: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  hintBtn: { alignSelf: 'flex-start', marginTop: spacing.sm },
  warn: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start', borderColor: colors.warning },
  section: { marginTop: spacing.md },
  sectionRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
  selRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  printerIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  deviceWrap: {},
  preview: {
    alignSelf: 'center',
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
});
