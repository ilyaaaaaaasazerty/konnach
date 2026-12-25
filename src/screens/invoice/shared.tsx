import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../components/ui';
import type { ReceiptData } from '../../printing';
import { Invoice, invoiceTotals, lineTotal } from '../../store/invoices';
import { useSettingsStore } from '../../store/settings';
import { colors, radius, spacing } from '../../theme';
import { formatMoney } from '../../utils/format';

export type InvoiceDetailParams = { invoiceId: string };

export const formatQty = (n: number) => String(Math.round(n * 1000) / 1000);

/** What gets printed. Cost and profit are deliberately left out: they are for the shop owner only. */
export function buildReceiptData(invoice: Invoice): ReceiptData {
  const { businessName, phone, address } = useSettingsStore.getState();
  const t = invoiceTotals(invoice);
  return {
    number: invoice.number,
    date: invoice.date,
    business: { name: businessName || 'دفتري', phone: phone || undefined, address: address || undefined },
    customerName: invoice.customerName || undefined,
    lines: invoice.lines.map((l) => ({
      name: l.name,
      quantity: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice,
      total: lineTotal(l),
    })),
    subtotal: t.subtotal,
    discount: Math.min(invoice.discount, t.subtotal),
    total: t.total,
    paid: invoice.paid,
    remaining: t.remaining,
    change: t.change,
    note: invoice.note || undefined,
  };
}

/** One "label ........ amount" line of a summary card. */
export function SummaryRow({
  label,
  amount,
  color = colors.text,
  big,
  prefix = '',
}: {
  label: string;
  amount: number;
  color?: string;
  big?: boolean;
  prefix?: string;
}) {
  return (
    <View style={styles.summaryRow}>
      <AppText variant={big ? 'title' : 'body'} weight={big ? 'bold' : 'regular'} color={big ? colors.text : colors.textMuted}>
        {label}
      </AppText>
      <AppText variant={big ? 'h2' : 'body'} weight={big ? 'bold' : 'semibold'} color={color}>
        {prefix}
        {formatMoney(amount)}
      </AppText>
    </View>
  );
}

/** Paid / unpaid pill. */
export function StatusBadge({ remaining }: { remaining: number }) {
  const unpaid = remaining > 0;
  return (
    <View style={[styles.badge, { backgroundColor: unpaid ? colors.dangerSoft : colors.successSoft }]}>
      <AppText variant="caption" weight="semibold" color={unpaid ? colors.danger : colors.success}>
        {unpaid ? `باقي ${formatMoney(remaining)}` : 'مدفوعة'}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  badge: { borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
});
