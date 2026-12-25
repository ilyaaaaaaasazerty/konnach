import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText, Button, Card, confirm, EmptyState, Header, IconButton, Screen, toast } from '../../components/ui';
import { printReceipt, ReceiptView, shareReceiptPdf, usePrinterStatus } from '../../printing';
import { invoiceTotals, lineTotal, useInvoiceStore } from '../../store/invoices';
import { colors, radius, spacing } from '../../theme';
import { formatDate, formatMoney, formatTime, haptic } from '../../utils/format';
import { buildReceiptData, formatQty, InvoiceDetailParams, StatusBadge, SummaryRow } from './shared';

const errorMessage = (e: unknown, fallback: string) =>
  e instanceof Error && e.message ? e.message : fallback;

export default function InvoiceDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { invoiceId } = (route.params ?? {}) as Partial<InvoiceDetailParams>;
  const invoice = useInvoiceStore((s) => s.invoices.find((i) => i.id === invoiceId));
  const removeInvoice = useInvoiceStore((s) => s.removeInvoice);
  const printer = usePrinterStatus();
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState<'print' | 'share' | null>(null);

  const totals = useMemo(() => (invoice ? invoiceTotals(invoice) : null), [invoice]);
  const receipt = useMemo(() => (invoice ? buildReceiptData(invoice) : null), [invoice]);

  if (!invoice || !totals || !receipt) {
    return (
      <Screen padded={false}>
        <Header title="الفاتورة" />
        <EmptyState icon="receipt-outline" title="هذه الفاتورة غير موجودة" subtitle="ربما تم حذفها" />
      </Screen>
    );
  }

  const print = async () => {
    if (busy) return;
    setBusy('print');
    try {
      const how = await printReceipt(receipt);
      haptic('success');
      if (how === 'bluetooth') toast('تم إرسال الفاتورة إلى الطابعة');
    } catch (e) {
      haptic('error');
      toast(errorMessage(e, 'تعذّرت الطباعة'));
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    if (busy) return;
    setBusy('share');
    try {
      await shareReceiptPdf(receipt);
    } catch (e) {
      haptic('error');
      toast(errorMessage(e, 'تعذّرت مشاركة الفاتورة'));
    } finally {
      setBusy(null);
    }
  };

  const remove = () => {
    const effects = ['ستُعاد كميات المنتجات إلى المخزون'];
    if (invoice.cashEntryId) effects.push('ستُحذف عملية الدخل المرتبطة بها من دفتر الصندوق');
    if (invoice.creditTxId) effects.push('سيُحذف الدين المسجَّل على الزبون في دفتر الديون');
    confirm(
      `حذف الفاتورة رقم ${invoice.number}`,
      `عند الحذف:\n• ${effects.join('\n• ')}\n\nلا يمكن التراجع عن هذه العملية.`,
      () => {
        removeInvoice(invoice.id);
        haptic('medium');
        toast('تم حذف الفاتورة');
        navigation.goBack();
      },
    );
  };

  const previewWidth = Math.min(384, width - spacing.lg * 2);

  return (
    <Screen scroll padded={false} style={styles.content}>
      <Header
        title={`فاتورة رقم ${invoice.number}`}
        right={<IconButton icon="trash-outline" color={colors.danger} onPress={remove} accessibilityLabel="حذف الفاتورة" />}
      />

      <View style={styles.body}>
        <Animated.View entering={FadeInDown.duration(280)}>
          <Card style={styles.hero}>
            <AppText variant="caption" color={colors.textMuted}>
              المجموع
            </AppText>
            <AppText variant="h1" weight="bold">
              {formatMoney(totals.total)}
            </AppText>
            <StatusBadge remaining={totals.remaining} />
            <View style={styles.meta}>
              <View style={styles.metaItem}>
                <Ionicons name="calendar-outline" size={15} color={colors.textMuted} />
                <AppText variant="caption" color={colors.textMuted}>
                  {formatDate(invoice.date)} · {formatTime(invoice.date)}
                </AppText>
              </View>
              <View style={styles.metaItem}>
                <Ionicons name="person-outline" size={15} color={colors.textMuted} />
                <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
                  {invoice.customerName || 'زبون عابر'}
                </AppText>
              </View>
            </View>
          </Card>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(60).duration(280)} style={styles.highlights}>
          <View
            style={[
              styles.highlight,
              { backgroundColor: totals.remaining > 0 ? colors.dangerSoft : colors.surface, borderColor: colors.border },
            ]}
          >
            <AppText variant="caption" color={colors.textMuted}>
              {totals.remaining > 0 ? 'الباقي على الزبون' : 'الباقي للزبون (الصرف)'}
            </AppText>
            <AppText
              variant="title"
              weight="bold"
              color={totals.remaining > 0 ? colors.danger : totals.change > 0 ? colors.warning : colors.text}
            >
              {formatMoney(totals.remaining > 0 ? totals.remaining : totals.change)}
            </AppText>
          </View>
          <View style={[styles.highlight, { backgroundColor: totals.profit < 0 ? colors.dangerSoft : colors.successSoft }]}>
            <AppText variant="caption" color={colors.textMuted}>
              الربح (لا يُطبع)
            </AppText>
            <AppText variant="title" weight="bold" color={totals.profit < 0 ? colors.danger : colors.success}>
              {formatMoney(totals.profit)}
            </AppText>
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(280)}>
          <Card style={styles.card}>
            <AppText weight="bold">المنتجات</AppText>
            {invoice.lines.map((l) => (
              <View key={l.id} style={styles.line}>
                <View style={styles.flex}>
                  <AppText weight="semibold" numberOfLines={2}>
                    {l.name}
                  </AppText>
                  <AppText variant="caption" color={colors.textMuted}>
                    {formatQty(l.quantity)}
                    {l.unit ? ` ${l.unit}` : ''} × {formatMoney(l.unitPrice)}
                  </AppText>
                </View>
                <AppText weight="bold">{formatMoney(lineTotal(l))}</AppText>
              </View>
            ))}
          </Card>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(180).duration(280)}>
          <Card style={styles.card}>
            <SummaryRow label="المجموع الفرعي" amount={totals.subtotal} />
            {invoice.discount > 0 ? <SummaryRow label="الخصم" amount={receipt.discount} prefix="- " color={colors.warning} /> : null}
            <SummaryRow label="المجموع" amount={totals.total} big />
            <View style={styles.divider} />
            <SummaryRow label="المدفوع" amount={invoice.paid} color={colors.success} />
            {totals.remaining > 0 ? <SummaryRow label="الباقي على الزبون" amount={totals.remaining} color={colors.danger} /> : null}
            {totals.change > 0 ? <SummaryRow label="الباقي للزبون (الصرف)" amount={totals.change} color={colors.warning} /> : null}
            <View style={styles.divider} />
            <SummaryRow label="تكلفة البضاعة" amount={totals.cost} />
            <SummaryRow label="الربح" amount={totals.profit} color={totals.profit < 0 ? colors.danger : colors.success} />
            {totals.remaining > 0 && !invoice.creditTxId ? (
              <AppText variant="caption" color={colors.textFaint}>
                الباقي غير مسجَّل في دفتر الديون لأن الفاتورة غير مرتبطة بزبون من الدفتر.
              </AppText>
            ) : null}
          </Card>
        </Animated.View>

        {invoice.note ? (
          <Card style={styles.card}>
            <AppText variant="caption" color={colors.textMuted}>
              ملاحظة
            </AppText>
            <AppText>{invoice.note}</AppText>
          </Card>
        ) : null}

        <View style={styles.actions}>
          <Button title="طباعة" icon="print-outline" onPress={print} loading={busy === 'print'} disabled={busy === 'share'} style={styles.flex} />
          <Button
            title="مشاركة PDF"
            icon="share-social-outline"
            variant="soft"
            onPress={share}
            loading={busy === 'share'}
            disabled={busy === 'print'}
            style={styles.flex}
          />
        </View>

        {printer.configured ? (
          <View style={styles.printerLine}>
            <Ionicons name="bluetooth" size={15} color={printer.connected ? colors.success : colors.textMuted} />
            <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
              {printer.name ? `الطابعة: ${printer.name}` : 'طابعة البلوتوث'} · {printer.connected ? 'متصلة' : 'غير متصلة'}
            </AppText>
          </View>
        ) : (
          <Pressable
            onPress={() => navigation.navigate('PrinterSettings')}
            android_ripple={{ color: colors.surface2 }}
            style={styles.printerLink}
          >
            <Ionicons name="print-outline" size={20} color={colors.primary} />
            <View style={styles.flex}>
              <AppText weight="semibold">لم تُضبط طابعة البلوتوث بعد</AppText>
              <AppText variant="caption" color={colors.textMuted}>
                اضغط هنا لاختيار الطابعة المحمولة. بدونها تُفتح نافذة الطباعة العادية.
              </AppText>
            </View>
            {/* Ionicons do not mirror in RTL: "back" points to the end side here. */}
            <Ionicons name="chevron-back" size={18} color={colors.textMuted} />
          </Pressable>
        )}

        <AppText variant="caption" color={colors.textMuted} style={styles.previewLabel}>
          معاينة الفاتورة المطبوعة
        </AppText>
        <View style={styles.preview}>
          <ReceiptView data={receipt} widthPx={previewWidth} />
        </View>

        <Button title="حذف الفاتورة" icon="trash-outline" variant="ghost" onPress={remove} style={styles.delete} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.md },
  flex: { flex: 1 },
  hero: { alignItems: 'center', gap: spacing.xs },
  meta: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.lg, marginTop: spacing.sm },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, maxWidth: '100%' },
  highlights: { flexDirection: 'row', gap: spacing.md },
  highlight: {
    flex: 1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 2,
  },
  card: { gap: spacing.sm },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
  printerLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  printerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  previewLabel: { marginTop: spacing.sm, marginStart: spacing.xs },
  preview: { alignItems: 'center', borderRadius: radius.md, overflow: 'hidden' },
  delete: { marginTop: spacing.sm },
});
