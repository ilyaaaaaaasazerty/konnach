import { formatDate, formatMoney, formatNumber, formatTime } from '../utils/format';
import { useSettingsStore } from '../store/settings';
import type { ReceiptData, ReceiptLine } from './types';

/** Every string printed on a receipt, shared by the picture (ReceiptView) and the HTML fallback. */
export const R = {
  title: (n: number) => `فاتورة رقم ${n}`,
  date: 'التاريخ',
  time: 'الوقت',
  customer: 'الزبون',
  item: 'الصنف',
  amount: 'المبلغ',
  subtotal: 'المجموع الفرعي',
  discount: 'التخفيض',
  total: 'الإجمالي',
  paid: 'المدفوع',
  remaining: 'المتبقي على الزبون',
  change: 'الباقي المُرجَع للزبون',
  note: 'ملاحظة',
  thanks: 'شكرًا لتعاملكم معنا',
  phone: 'الهاتف',
};

export const ltr = (s: string) => `\u2066${s}\u2069`;
export const money = (n: number) => `${ltr(useSettingsStore.getState().currency || 'دج')} ${ltr(formatNumber(n))}`;

/** "2 كغ × 150" — LRM keeps the numbers in reading order inside RTL text. */
export function qtyLine(l: ReceiptLine): string {
  const unit = l.unit ? ` ${l.unit}` : '';
  return `${ltr(formatNumber(l.quantity))}${unit} × ${ltr(formatMoney(l.unitPrice, false))}`;
}

export function receiptDate(d: ReceiptData): string {
  return formatDate(d.date);
}

export function receiptTime(d: ReceiptData): string {
  return formatTime(d.date);
}

/** Sample receipt for the test print and the settings preview. */
export function sampleReceipt(business: { name: string; phone?: string; address?: string }): ReceiptData {
  const lines: ReceiptLine[] = [
    { name: 'حليب 1 لتر', quantity: 2, unitPrice: 120, total: 240 },
    { name: 'خبز', quantity: 5, unitPrice: 15, total: 75 },
    { name: 'قهوة مطحونة 250 غ', quantity: 1, unitPrice: 450, total: 450 },
  ];
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const discount = 15;
  const total = subtotal - discount;
  return {
    number: 0,
    date: Date.now(),
    business: { name: business.name || 'متجري', phone: business.phone, address: business.address },
    customerName: 'تجربة طباعة',
    lines,
    subtotal,
    discount,
    total,
    paid: 1000,
    remaining: 0,
    change: 1000 - total,
    note: 'هذه ورقة تجربة للطابعة',
  };
}
