import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { playCashFlow } from '../components/CashFlowAnimation';
import { uid } from '../utils/format';
import { useCashStore } from './cash';
import { useCreditStore } from './credit';
import { InvoiceStockLine, useInventoryStore } from './inventory';

/** productId undefined = free line typed by hand. costPrice is a snapshot taken at sale time. */
export type InvoiceLine = {
  id: string;
  productId?: string;
  name: string;
  unit?: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
};

export type Invoice = {
  id: string;
  /** 1, 2, 3 … never reused. */
  number: number;
  date: number;
  createdAt: number;
  customerName?: string;
  /** A customer of the credit book. */
  contactId?: string;
  lines: InvoiceLine[];
  /** Amount, not percent. */
  discount: number;
  /** What the customer handed over; may exceed the total. */
  paid: number;
  note?: string;
  cashEntryId?: string;
  creditTxId?: string;
};

export type InvoiceInput = Omit<Invoice, 'id' | 'number' | 'createdAt' | 'cashEntryId' | 'creditTxId'>;

export type HeldInvoiceDraft = {
  id: string;
  createdAt: number;
  date: number;
  customerName?: string;
  contactId?: string;
  lines: InvoiceLine[];
  discountText: string;
  paidText: string | null;
  note: string;
};

export type InvoiceTotals = {
  subtotal: number;
  total: number;
  cost: number;
  profit: number;
  remaining: number;
  change: number;
};

export const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

/** Amount of one line, rounded to 2 decimals. */
export const lineTotal = (l: Pick<InvoiceLine, 'quantity' | 'unitPrice'>) => round2(l.quantity * l.unitPrice);

/** The single source of truth for invoice maths (screens, store side effects and the receipt). */
export function invoiceTotals(inv: Pick<Invoice, 'lines' | 'discount' | 'paid'>): InvoiceTotals {
  let subtotal = 0;
  let cost = 0;
  for (const l of inv.lines) {
    subtotal += lineTotal(l);
    cost += round2(l.quantity * l.costPrice);
  }
  subtotal = round2(subtotal);
  cost = round2(cost);
  const discount = Math.max(0, round2(inv.discount));
  const paid = Math.max(0, round2(inv.paid));
  const total = Math.max(0, round2(subtotal - discount));
  return {
    subtotal,
    total,
    cost,
    profit: round2(total - cost),
    remaining: Math.max(0, round2(total - paid)),
    change: Math.max(0, round2(paid - total)),
  };
}

export const invoiceNote = (n: number) => `فاتورة رقم ${n}`;

/** Product lines grouped per product, in the shape the inventory store expects. */
function stockLines(lines: InvoiceLine[]): InvoiceStockLine[] {
  const map = new Map<string, InvoiceStockLine>();
  for (const l of lines) {
    if (!l.productId || !(l.quantity > 0)) continue;
    const prev = map.get(l.productId);
    if (prev) prev.quantity += l.quantity;
    else map.set(l.productId, { productId: l.productId, quantity: l.quantity, unitPrice: l.unitPrice });
  }
  return [...map.values()];
}

type InvoiceState = {
  invoices: Invoice[];
  heldInvoices: HeldInvoiceDraft[];
  nextNumber: number;
  holdInvoice(draft: HeldInvoiceDraft): void;
  removeHeldInvoice(id: string): void;
  /** Returns null (and changes nothing) when stock is missing. */
  createInvoice(input: InvoiceInput): Invoice | null;
  /** Cancels the invoice: restores stock, removes its cash entry and its credit transaction. */
  removeInvoice(id: string): void;
  reset(): void;
};

export const useInvoiceStore = create<InvoiceState>()(
  persist(
    (set, get) => ({
      invoices: [],
      heldInvoices: [],
      nextNumber: 1,
      holdInvoice(draft) {
        set((s) => ({ heldInvoices: [draft, ...s.heldInvoices.filter((item) => item.id !== draft.id)] }));
      },
      removeHeldInvoice(id) {
        set((s) => ({ heldInvoices: s.heldInvoices.filter((item) => item.id !== id) }));
      },

      createInvoice(input) {
        const lines = input.lines.filter((l) => l.quantity > 0);
        if (lines.length === 0) return null;

        const state = get();
        const number = Math.max(state.nextNumber, 1 + state.invoices.reduce((m, i) => Math.max(m, i.number), 0));
        const note = invoiceNote(number);
        const discount = Math.max(0, round2(input.discount));
        const paid = Math.max(0, round2(input.paid));
        const totals = invoiceTotals({ lines, discount, paid });

        const stock = stockLines(lines);
        if (stock.length > 0 && !useInventoryStore.getState().sellForInvoice(stock, input.date, note)) {
          return null;
        }

        const invoice: Invoice = {
          ...input,
          lines,
          discount,
          paid,
          id: uid(),
          number,
          createdAt: Date.now(),
        };

        const cashAmount = Math.min(paid, totals.total);
        if (cashAmount > 0) {
          invoice.cashEntryId = useCashStore
            .getState()
            .addEntry({ type: 'in', amount: cashAmount, note, date: input.date, source: 'sale' }).id;
        }

        if (totals.remaining > 0 && input.contactId) {
          const exists = useCreditStore.getState().contacts.some((c) => c.id === input.contactId);
          if (exists) {
            // 'gave' = the contact's balance goes up: the customer owes the shop.
            invoice.creditTxId = useCreditStore
              .getState()
              .addTransaction({ contactId: input.contactId, type: 'gave', amount: totals.remaining, note, date: input.date }).id;
          } else {
            invoice.contactId = undefined;
          }
        }

        set((s) => ({ invoices: [invoice, ...s.invoices], nextNumber: number + 1 }));
        playCashFlow('in', cashAmount > 0 ? cashAmount : totals.total);
        return invoice;
      },

      removeInvoice(id) {
        const invoice = get().invoices.find((i) => i.id === id);
        if (!invoice) return;
        const stock = stockLines(invoice.lines);
        if (stock.length > 0) {
          useInventoryStore.getState().restoreForInvoice(stock, Date.now(), `إلغاء ${invoiceNote(invoice.number)}`);
        }
        if (invoice.cashEntryId) useCashStore.getState().removeEntry(invoice.cashEntryId);
        if (invoice.creditTxId) useCreditStore.getState().removeTransaction(invoice.creditTxId);
        set((s) => ({ invoices: s.invoices.filter((i) => i.id !== id) }));
      },

      reset() {
        set({ invoices: [], nextNumber: 1 });
      },
    }),
    { name: 'daftari/invoices', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/* ---------- pure helpers (pass `invoices` from the store, wrap in useMemo) ---------- */

export type InvoiceStats = { sales: number; profit: number; unpaid: number; count: number };

/** Sales, profit and unpaid totals of the invoices dated between from and to (inclusive). */
export function invoiceStats(invoices: Invoice[], from = -Infinity, to = Infinity): InvoiceStats {
  const out: InvoiceStats = { sales: 0, profit: 0, unpaid: 0, count: 0 };
  for (const inv of invoices) {
    if (inv.date < from || inv.date > to) continue;
    const t = invoiceTotals(inv);
    out.sales += t.total;
    out.profit += t.profit;
    out.unpaid += t.remaining;
    out.count += 1;
  }
  out.sales = round2(out.sales);
  out.profit = round2(out.profit);
  out.unpaid = round2(out.unpaid);
  return out;
}
