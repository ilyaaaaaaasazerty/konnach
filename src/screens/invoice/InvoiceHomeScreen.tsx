import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { AppText, Button, Card, Fab, MoneyText, Screen, SearchBar } from '../../components/ui';
import { HeldInvoiceDraft, Invoice, invoiceStats, invoiceTotals, useInvoiceStore } from '../../store/invoices';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { endOfDay, formatDate, formatMoney, formatTime, haptic, normalizeDigits, startOfDay } from '../../utils/format';
import { StatusBadge } from './shared';

function EmptyArt() {
  return (
    <Animated.View entering={ZoomIn.duration(400)} style={styles.art}>
      <View style={styles.artCore}>
        <Ionicons name="receipt" size={58} color={colors.primary} />
      </View>
      <View style={[styles.artChip, { top: 4, end: 6, backgroundColor: colors.surface2 }]}>
        <Ionicons name="barcode-outline" size={20} color={colors.text} />
      </View>
      <View style={[styles.artChip, { bottom: 8, start: 2, backgroundColor: colors.successSoft }]}>
        <Ionicons name="cash-outline" size={20} color={colors.success} />
      </View>
      <View style={[styles.artChip, { bottom: 0, end: 20, backgroundColor: colors.surface2 }]}>
        <Ionicons name="print-outline" size={20} color={colors.textMuted} />
      </View>
    </Animated.View>
  );
}

function InvoiceRow({ invoice, index, onPress }: { invoice: Invoice; index: number; onPress: () => void }) {
  const t = invoiceTotals(invoice);
  const count = invoice.lines.length;
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 40).duration(250)}>
      <Pressable onPress={onPress} android_ripple={{ color: colors.surface2 }} style={styles.row}>
        <View style={styles.rowNumber}>
          <AppText variant="caption" color={colors.textMuted}>
            رقم
          </AppText>
          <AppText weight="bold" color={colors.primary}>
            {invoice.number}
          </AppText>
        </View>
        <View style={styles.rowText}>
          <AppText weight="semibold" numberOfLines={1}>
            {invoice.customerName || 'زبون عابر'}
          </AppText>
          <AppText variant="caption" color={colors.textMuted} numberOfLines={1}>
            {formatDate(invoice.date)} · {formatTime(invoice.date)} · {count} {count > 10 || count === 1 ? 'صنف' : 'أصناف'}
          </AppText>
        </View>
        <View style={styles.rowEnd}>
          <MoneyText amount={t.total} weight="bold" />
          <StatusBadge remaining={t.remaining} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

function HeldDraftCard({ drafts, onResume }: { drafts: HeldInvoiceDraft[]; onResume: (draft: HeldInvoiceDraft) => void }) {
  if (!drafts.length) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText weight="bold">فواتير معلّقة</AppText>
      {drafts.map((draft) => (
        <Card key={draft.id} style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={styles.rowText}>
              <AppText weight="semibold">{draft.customerName || 'فاتورة بدون اسم زبون'}</AppText>
              <AppText variant="caption" color={colors.textMuted}>{draft.lines.length} منتج · {formatDate(draft.createdAt)}</AppText>
            </View>
            <Button title="استكمال" icon="return-up-forward" small onPress={() => onResume(draft)} />
          </View>
        </Card>
      ))}
    </View>
  );
}

export default function InvoiceHomeScreen() {
  const navigation = useNavigation<any>();
  const businessName = useSettingsStore((s) => s.businessName);
  const invoices = useInvoiceStore((s) => s.invoices);
  const heldInvoices = useInvoiceStore((s) => s.heldInvoices);
  const [query, setQuery] = useState('');

  const stats = useMemo(() => {
    const now = Date.now();
    const d = new Date(now);
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    return {
      today: invoiceStats(invoices, startOfDay(now), endOfDay(now)),
      month: invoiceStats(invoices, monthStart, endOfDay(now)),
      all: invoiceStats(invoices),
    };
  }, [invoices]);

  const list = useMemo(() => {
    const q = normalizeDigits(query).trim().toLowerCase();
    const sorted = [...invoices].sort((a, b) => b.date - a.date || b.number - a.number);
    if (!q) return sorted;
    return sorted.filter(
      (i) =>
        String(i.number) === q.replace(/^#/, '') ||
        (i.customerName ?? '').toLowerCase().includes(q) ||
        (i.note ?? '').toLowerCase().includes(q) ||
        i.lines.some((l) => l.name.toLowerCase().includes(q)),
    );
  }, [invoices, query]);

  const create = () => {
    haptic('light');
    navigation.navigate('InvoiceCreate');
  };
  const resume = (draft: HeldInvoiceDraft) => navigation.navigate('InvoiceCreate', { draft });

  const topBar = (
    <View style={styles.topBar}>
      <View style={styles.logo}>
        <Ionicons name="storefront" size={20} color={colors.primary} />
      </View>
      <View style={styles.rowText}>
        <AppText variant="title" weight="bold" numberOfLines={1}>
          {businessName || 'دفتري'}
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          الفواتير
        </AppText>
      </View>
    </View>
  );

  if (invoices.length === 0) {
    return (
      <Screen padded={false}>
        {topBar}
        <HeldDraftCard drafts={heldInvoices} onResume={resume} />
        <View style={styles.empty}>
          <EmptyArt />
          <AppText variant="h2" weight="bold" center>
            لا توجد فواتير بعد
          </AppText>
          <AppText color={colors.textMuted} center style={styles.emptySub}>
            امسح المنتجات أو أضفها يدوياً، والتطبيق يحسب المجموع والباقي والربح ويطبع الفاتورة
          </AppText>
          <Button title="فاتورة جديدة" icon="add" onPress={create} style={styles.emptyButton} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      {topBar}
      <FlatList
        data={list}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.header}>
            <HeldDraftCard drafts={heldInvoices} onResume={resume} />
            <View style={styles.statsRow}>
              <Card style={styles.statCard}>
                <AppText variant="caption" color={colors.textMuted}>
                  مبيعات اليوم
                </AppText>
                <MoneyText amount={stats.today.sales} animated size={19} weight="bold" />
                <AppText variant="caption" color={stats.today.profit < 0 ? colors.danger : colors.success}>
                  الربح: {formatMoney(stats.today.profit)}
                </AppText>
              </Card>
              <Card style={styles.statCard}>
                <AppText variant="caption" color={colors.textMuted}>
                  مبيعات هذا الشهر
                </AppText>
                <MoneyText amount={stats.month.sales} animated size={19} weight="bold" />
                <AppText variant="caption" color={stats.month.profit < 0 ? colors.danger : colors.success}>
                  الربح: {formatMoney(stats.month.profit)}
                </AppText>
              </Card>
            </View>
            <Card style={styles.unpaid}>
              <View style={[styles.unpaidIcon, { backgroundColor: stats.all.unpaid > 0 ? colors.dangerSoft : colors.successSoft }]}>
                <Ionicons
                  name={stats.all.unpaid > 0 ? 'time-outline' : 'checkmark-circle-outline'}
                  size={20}
                  color={stats.all.unpaid > 0 ? colors.danger : colors.success}
                />
              </View>
              <View style={styles.rowText}>
                <AppText weight="semibold">غير مدفوع</AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  مجموع الباقي على الزبائن في كل الفواتير
                </AppText>
              </View>
              <MoneyText amount={stats.all.unpaid} type={stats.all.unpaid > 0 ? 'out' : 'neutral'} animated size={18} weight="bold" />
            </Card>
            <SearchBar value={query} onChangeText={setQuery} placeholder="ابحث برقم الفاتورة أو الزبون أو المنتج" />
          </View>
        }
        ListEmptyComponent={
          <View style={styles.noResults}>
            <Ionicons name="search" size={36} color={colors.textFaint} />
            <AppText color={colors.textMuted} center>
              لا توجد فواتير مطابقة
            </AppText>
          </View>
        }
        renderItem={({ item, index }) => (
          <InvoiceRow
            invoice={item}
            index={index}
            onPress={() => navigation.navigate('InvoiceDetail', { invoiceId: item.id })}
          />
        )}
      />
      <Fab icon="add" label="فاتورة جديدة" onPress={() => navigation.navigate('InvoiceCreate')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  logo: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  emptySub: { marginTop: spacing.sm },
  emptyButton: { marginTop: spacing.xl, alignSelf: 'stretch' },
  art: { width: 180, height: 170, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xl },
  artCore: {
    width: 124,
    height: 124,
    borderRadius: 62,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artChip: {
    position: 'absolute',
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  // room for the Fab
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: 120 },
  header: { gap: spacing.md, marginBottom: spacing.md },
  statsRow: { flexDirection: 'row', gap: spacing.md },
  statCard: { flex: 1, gap: 2 },
  unpaid: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  unpaidIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  rowNumber: {
    minWidth: 46,
    paddingHorizontal: spacing.xs,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1 },
  rowEnd: { alignItems: 'flex-end', gap: 2 },
  noResults: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl },
});
