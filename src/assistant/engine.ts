/**
 * Resolving, describing and executing proposed actions against the existing stores.
 * Executing goes through the same store actions as the manual screens.
 */

import { playCashFlow } from '../components/CashFlowAnimation';
import { useAssistantStore } from '../store/assistant';
import { useCashStore } from '../store/cash';
import { Contact, contactBalance, useCreditStore } from '../store/credit';
import { findProductByBarcode, formatQty, Product, useInventoryStore } from '../store/inventory';
import { InvoiceLine, invoiceTotals, lineTotal, round2, useInvoiceStore } from '../store/invoices';
import { formatMoney, uid } from '../utils/format';
import { MatchCandidate, normalizeKey, rankProducts } from './normalize';
import type { ActionView, ExecuteResult, ProductMatch, ProductRef, ProposedAction } from './types';

const STOCK_NOTE = 'عن طريق المساعد';

/* ------------------------------------------------------------------ lookups */

const products = () => useInventoryStore.getState().products;
const getProduct = (id?: string): Product | undefined => (id ? products().find((p) => p.id === id) : undefined);

function candidates(): MatchCandidate[] {
  const { spokenNames, corrections } = useAssistantStore.getState();
  const byProduct = new Map<string, { heard: string; count: number }[]>();
  for (const c of corrections) {
    const list = byProduct.get(c.productId) ?? [];
    list.push({ heard: c.heard, count: c.count });
    byProduct.set(c.productId, list);
  }
  return products().map((p) => ({
    productId: p.id,
    name: p.name,
    spokenNames: spokenNames[p.id] ?? [],
    corrections: byProduct.get(p.id) ?? [],
  }));
}

/** Fuzzy match of a heard phrase against product names + spoken names + learned corrections. Best first. */
export function matchProducts(heard: string, limit = 5): ProductMatch[] {
  try {
    return rankProducts(heard, candidates(), limit);
  } catch {
    return [];
  }
}

/** Credit-book contact with the same name (spelling variants folded); customers first. */
export function findContactByName(name: string | undefined): Contact | undefined {
  const key = normalizeKey(name ?? '');
  if (!key) return undefined;
  const same = useCreditStore.getState().contacts.filter((c) => normalizeKey(c.name) === key);
  return same.find((c) => c.kind === 'customer') ?? same[0];
}

function findCategoryByName(name: string | undefined) {
  const key = normalizeKey(name ?? '');
  if (!key) return undefined;
  return useInventoryStore.getState().categories.find((c) => normalizeKey(c.name) === key);
}

/* ------------------------------------------------------------------ product refs */

/**
 * Cleans the product refs of an action: drops unknown ids, applies the owner's learned corrections
 * (they win over the model) and fills an id when the heard words are exactly one product's name or
 * spoken name. Used on every action returned by `ask`.
 */
export function resolveActionRefs(a: ProposedAction): ProposedAction {
  const fix = (ref: ProductRef): ProductRef => {
    const key = normalizeKey(ref.heard);
    let productId = getProduct(ref.productId) ? ref.productId : undefined;
    if (key) {
      const { corrections, spokenNames } = useAssistantStore.getState();
      const learned = corrections
        .filter((c) => normalizeKey(c.heard) === key && getProduct(c.productId))
        .sort((x, y) => y.count - x.count)[0];
      if (learned) productId = learned.productId;
      else if (!productId) {
        const exact = products().filter(
          (p) => normalizeKey(p.name) === key || (spokenNames[p.id] ?? []).some((s) => normalizeKey(s) === key),
        );
        if (exact.length === 1) productId = exact[0].id;
      }
    }
    return productId ? { productId, heard: ref.heard } : { heard: ref.heard };
  };
  switch (a.kind) {
    case 'stock_add':
    case 'stock_remove':
    case 'product_update':
      return { ...a, product: fix(a.product) };
    case 'invoice_create':
      return { ...a, lines: a.lines.map((l) => ({ ...l, product: fix(l.product) })) };
    default:
      return a;
  }
}

/**
 * Returns a copy of the action with the product at `path` ("product" or "lines.<i>.product",
 * as given in `describeAction(...).unresolved`) set to `productId`.
 */
export function setActionProduct(a: ProposedAction, path: string, productId: string): ProposedAction {
  const set = (ref: ProductRef): ProductRef => ({ heard: ref.heard, productId });
  if (path === 'product' && (a.kind === 'stock_add' || a.kind === 'stock_remove' || a.kind === 'product_update')) {
    return { ...a, product: set(a.product) };
  }
  const m = path.match(/^lines\.(\d+)\.product$/);
  if (m && a.kind === 'invoice_create') {
    const i = Number(m[1]);
    return { ...a, lines: a.lines.map((l, j) => (j === i ? { ...l, product: set(l.product) } : l)) };
  }
  return a;
}

/* ------------------------------------------------------------------ shared checks */

type Unresolved = ActionView['unresolved'][number];

const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const positive = (n: unknown): n is number => ok(n) && n > 0;
const qtyText = (q: number, unit?: string) => `${formatQty(q)}${unit ? ` ${unit}` : ''}`;
const unresolvedProblem = (heard: string) =>
  heard ? `لم أتعرف على المنتج «${heard}»: اختره من القائمة` : 'اختر المنتج من القائمة';

function resolveRef(ref: ProductRef, path: string, unresolved: Unresolved[], problems: string[]): Product | undefined {
  const p = getProduct(ref.productId);
  if (p) return p;
  unresolved.push({
    path,
    heard: ref.heard,
    candidates: matchProducts(ref.heard, 6).map(({ productId, name }) => ({ productId, name })),
  });
  problems.push(unresolvedProblem(ref.heard));
  return undefined;
}

type PreparedInvoice = {
  lines: InvoiceLine[];
  discount: number;
  paid: number;
  contact?: Contact;
  customerName?: string;
  totals: ReturnType<typeof invoiceTotals>;
  problems: string[];
  unresolved: Unresolved[];
};

function prepareInvoice(a: Extract<ProposedAction, { kind: 'invoice_create' }>): PreparedInvoice {
  const problems: string[] = [];
  const unresolved: Unresolved[] = [];
  const lines: InvoiceLine[] = [];
  const need = new Map<string, number>();
  (a.lines ?? []).forEach((l, i) => {
    const p = resolveRef(l.product, `lines.${i}.product`, unresolved, problems);
    if (!positive(l.quantity)) problems.push(`كمية غير صالحة في السطر ${i + 1}`);
    if (l.unitPrice !== undefined && !(ok(l.unitPrice) && l.unitPrice >= 0)) problems.push(`سعر غير صالح في السطر ${i + 1}`);
    if (!p) return;
    const quantity = positive(l.quantity) ? l.quantity : 0;
    const unitPrice = ok(l.unitPrice) && l.unitPrice >= 0 ? round2(l.unitPrice) : p.salePrice;
    lines.push({ id: uid(), productId: p.id, name: p.name, unit: p.unit, quantity, unitPrice, costPrice: p.costPrice });
    need.set(p.id, (need.get(p.id) ?? 0) + quantity);
  });
  if (!a.lines?.length) problems.push('الفاتورة لا تحتوي على أي منتج');
  for (const [id, q] of need) {
    const p = getProduct(id)!;
    if (q > p.quantity) {
      problems.push(`الكمية غير كافية من «${p.name}»: المتوفر ${qtyText(p.quantity, p.unit)}، المطلوب ${qtyText(q, p.unit)}`);
    }
  }
  const discount = ok(a.discount) ? Math.max(0, round2(a.discount)) : 0;
  const subtotalOnly = invoiceTotals({ lines, discount, paid: 0 });
  const paid = ok(a.paid) ? Math.max(0, round2(a.paid)) : subtotalOnly.total;
  const totals = invoiceTotals({ lines, discount, paid });
  if (discount > totals.subtotal && lines.length) problems.push('الخصم أكبر من مجموع الفاتورة');
  const contact = findContactByName(a.customerName);
  const customerName = contact?.name ?? (a.customerName?.trim() || undefined);
  return { lines, discount, paid, contact, customerName, totals, problems, unresolved };
}

/* ------------------------------------------------------------------ describe */

/** Human-readable, fully resolved view of an action for its card. Pure: reads the stores, changes nothing. */
export function describeAction(a: ProposedAction): ActionView {
  try {
    return describeUnsafe(a);
  } catch {
    return { title: 'عملية غير مفهومة', icon: 'help-circle-outline', rows: [], problems: ['تعذر فهم هذه العملية'], unresolved: [] };
  }
}

function describeUnsafe(a: ProposedAction): ActionView {
  const problems: string[] = [];
  const unresolved: Unresolved[] = [];
  const rows: { label: string; value: string }[] = [];

  switch (a.kind) {
    case 'cash_entry': {
      const isIn = a.type === 'in';
      if (!positive(a.amount)) problems.push('المبلغ يجب أن يكون أكبر من صفر');
      rows.push({ label: 'العملية', value: isIn ? 'دخل إلى الصندوق' : 'خروج من الصندوق' });
      rows.push({ label: 'المبلغ', value: formatMoney(ok(a.amount) ? a.amount : 0) });
      if (a.note) rows.push({ label: 'ملاحظة', value: a.note });
      const balance = useCashStore.getState().entries.reduce((s, e) => s + (e.type === 'in' ? e.amount : -e.amount), 0);
      if (positive(a.amount)) {
        rows.push({ label: 'رصيد الصندوق بعدها', value: formatMoney(balance + (isIn ? a.amount : -a.amount)) });
      }
      return {
        title: isIn ? 'دخل إلى الصندوق' : 'مصروف من الصندوق',
        icon: isIn ? 'arrow-down-circle' : 'arrow-up-circle',
        rows,
        total: ok(a.amount) ? a.amount : undefined,
        problems,
        unresolved,
      };
    }

    case 'product_add': {
      const name = (a.name ?? '').trim();
      if (!name) problems.push('اسم المنتج فارغ');
      if (!(ok(a.salePrice) && a.salePrice >= 0)) problems.push('سعر البيع غير صالح');
      if (!(ok(a.costPrice) && a.costPrice >= 0)) problems.push('سعر الشراء غير صالح');
      if (!(ok(a.quantity) && a.quantity >= 0)) problems.push('الكمية غير صالحة');
      rows.push({ label: 'الاسم', value: name || '—' });
      rows.push({ label: 'سعر البيع', value: formatMoney(a.salePrice || 0) });
      rows.push({ label: 'سعر الشراء', value: a.costPrice ? formatMoney(a.costPrice) : 'غير محدد' });
      rows.push({ label: 'الكمية', value: qtyText(a.quantity || 0, a.unit) });
      if (a.categoryName) {
        const cat = findCategoryByName(a.categoryName);
        rows.push({ label: 'الفئة', value: cat ? cat.name : `${a.categoryName} (فئة جديدة)` });
      }
      if (a.barcode) {
        rows.push({ label: 'الباركود', value: a.barcode });
        const other = findProductByBarcode(products(), a.barcode);
        if (other) problems.push(`الباركود مستعمل في منتج آخر: «${other.name}»`);
      }
      const key = normalizeKey(name);
      const twin = key ? products().find((p) => normalizeKey(p.name) === key) : undefined;
      if (twin) rows.push({ label: 'تنبيه', value: `يوجد منتج بنفس الاسم (المخزون ${qtyText(twin.quantity, twin.unit)})` });
      if (a.costPrice > 0 && a.salePrice > 0 && a.salePrice < a.costPrice) {
        rows.push({ label: 'تنبيه', value: 'سعر البيع أقل من سعر الشراء' });
      }
      return { title: 'منتج جديد', icon: 'cube-outline', rows, problems, unresolved };
    }

    case 'stock_add':
    case 'stock_remove': {
      const adding = a.kind === 'stock_add';
      const p = resolveRef(a.product, 'product', unresolved, problems);
      if (!positive(a.quantity)) problems.push('الكمية يجب أن تكون أكبر من صفر');
      rows.push({ label: 'المنتج', value: p ? p.name : a.product.heard || '—' });
      rows.push({ label: adding ? 'الكمية المضافة' : 'الكمية المخرجة', value: qtyText(ok(a.quantity) ? a.quantity : 0, p?.unit) });
      if (p && positive(a.quantity)) {
        if (!adding && a.quantity > p.quantity) {
          problems.push(`الكمية غير كافية: المتوفر ${qtyText(p.quantity, p.unit)}`);
        }
        const after = adding ? p.quantity + a.quantity : Math.max(0, p.quantity - a.quantity);
        rows.push({ label: 'المخزون', value: `${qtyText(p.quantity, p.unit)} ← ${qtyText(after, p.unit)}` });
      }
      return {
        title: adding ? 'إضافة إلى المخزون' : 'إخراج من المخزون',
        icon: adding ? 'add-circle-outline' : 'remove-circle-outline',
        rows,
        problems,
        unresolved,
      };
    }

    case 'product_update': {
      const p = resolveRef(a.product, 'product', unresolved, problems);
      rows.push({ label: 'المنتج', value: p ? p.name : a.product.heard || '—' });
      const hasName = !!a.name?.trim();
      if (a.salePrice === undefined && a.costPrice === undefined && !hasName) problems.push('لا يوجد ما يتغير');
      if (a.salePrice !== undefined) {
        if (!(ok(a.salePrice) && a.salePrice >= 0)) problems.push('سعر البيع غير صالح');
        rows.push({ label: 'سعر البيع', value: p ? `${formatMoney(p.salePrice)} ← ${formatMoney(a.salePrice || 0)}` : formatMoney(a.salePrice || 0) });
      }
      if (a.costPrice !== undefined) {
        if (!(ok(a.costPrice) && a.costPrice >= 0)) problems.push('سعر الشراء غير صالح');
        rows.push({ label: 'سعر الشراء', value: p ? `${formatMoney(p.costPrice)} ← ${formatMoney(a.costPrice || 0)}` : formatMoney(a.costPrice || 0) });
      }
      if (hasName) rows.push({ label: 'الاسم الجديد', value: a.name!.trim() });
      return { title: 'تعديل منتج', icon: 'create-outline', rows, problems, unresolved };
    }

    case 'invoice_create': {
      const inv = prepareInvoice(a);
      for (const l of inv.lines) {
        rows.push({
          label: l.name,
          value: `${qtyText(l.quantity, l.unit)} × ${formatMoney(l.unitPrice)} = ${formatMoney(lineTotal(l))}`,
        });
      }
      for (const u of inv.unresolved) rows.push({ label: u.heard || 'منتج', value: 'غير محدد' });
      const t = inv.totals;
      if (inv.discount > 0) {
        rows.push({ label: 'المجموع', value: formatMoney(t.subtotal) });
        rows.push({ label: 'الخصم', value: formatMoney(inv.discount) });
      }
      rows.push({ label: 'الإجمالي', value: formatMoney(t.total) });
      rows.push({ label: 'المدفوع', value: formatMoney(inv.paid) });
      if (t.remaining > 0) rows.push({ label: 'الباقي (دين)', value: formatMoney(t.remaining) });
      if (t.change > 0) rows.push({ label: 'الباقي للزبون', value: formatMoney(t.change) });
      if (inv.customerName) {
        rows.push({ label: 'الزبون', value: inv.contact ? `${inv.customerName} (دفتر الديون)` : inv.customerName });
      }
      if (t.remaining > 0) {
        rows.push({
          label: 'دفتر الديون',
          value: inv.contact
            ? `يُسجل على ${inv.contact.name} دين ${formatMoney(t.remaining)}`
            : 'الباقي لن يُسجل في دفتر الديون (الزبون غير موجود فيه)',
        });
      }
      return { title: 'فاتورة جديدة', icon: 'receipt-outline', rows, total: t.total, problems: inv.problems, unresolved: inv.unresolved };
    }

    case 'credit_tx': {
      const owes = a.direction === 'customer_owes';
      const name = (a.contactName ?? '').trim();
      if (!name) problems.push('اسم الزبون فارغ');
      if (!positive(a.amount)) problems.push('المبلغ يجب أن يكون أكبر من صفر');
      const contact = findContactByName(name);
      rows.push({ label: 'الزبون', value: contact ? contact.name : name ? `${name} (زبون جديد)` : '—' });
      rows.push({ label: owes ? 'دين جديد' : 'تسديد', value: formatMoney(ok(a.amount) ? a.amount : 0) });
      if (a.note) rows.push({ label: 'ملاحظة', value: a.note });
      const before = contact ? contactBalance(useCreditStore.getState().transactions, contact.id) : 0;
      if (positive(a.amount)) {
        const after = before + (owes ? a.amount : -a.amount);
        rows.push({ label: 'الرصيد', value: `${formatMoney(before)} ← ${formatMoney(after)}` });
        if (!owes && after < 0) rows.push({ label: 'تنبيه', value: 'المبلغ أكبر من دين الزبون' });
      }
      return {
        title: owes ? 'دين على زبون' : 'تسديد دين',
        icon: owes ? 'person-add-outline' : 'cash-outline',
        rows,
        total: ok(a.amount) ? a.amount : undefined,
        problems,
        unresolved,
      };
    }

    default:
      return { title: 'عملية غير معروفة', icon: 'help-circle-outline', rows, problems: ['عملية غير معروفة'], unresolved };
  }
}

/* ------------------------------------------------------------------ execute */

const fail = (resultText: string): ExecuteResult => ({ ok: false, resultText });

/** Applies ONE confirmed action through the existing stores. Never throws. */
export function executeAction(a: ProposedAction): ExecuteResult {
  try {
    const view = describeAction(a);
    if (view.problems.length) return fail(view.problems[0]);
    return executeUnsafe(a);
  } catch {
    return fail('تعذر تنفيذ العملية. حاول مرة أخرى.');
  }
}

function executeUnsafe(a: ProposedAction): ExecuteResult {
  const now = Date.now();
  switch (a.kind) {
    case 'cash_entry': {
      const amount = round2(a.amount);
      useCashStore.getState().addEntry({ type: a.type, amount, note: a.note?.trim() || undefined, date: now, source: 'manual' });
      playCashFlow(a.type, amount);
      return {
        ok: true,
        resultText: a.type === 'in' ? `تم تسجيل دخل ${formatMoney(amount)} في الصندوق` : `تم تسجيل مصروف ${formatMoney(amount)} من الصندوق`,
        resultRoute: { name: 'CashHome' },
      };
    }

    case 'product_add': {
      const inv = useInventoryStore.getState();
      let categoryId: string | undefined;
      if (a.categoryName?.trim()) {
        categoryId = (findCategoryByName(a.categoryName) ?? inv.addCategory({ name: a.categoryName.trim() })).id;
      }
      const p = inv.addProduct({
        name: a.name.trim(),
        salePrice: round2(a.salePrice || 0),
        costPrice: round2(a.costPrice || 0),
        quantity: a.quantity || 0,
        unit: a.unit?.trim() || undefined,
        categoryId,
        barcode: a.barcode?.trim() || undefined,
        images: [],
        showOnWebsite: false,
      });
      return {
        ok: true,
        resultText: `تمت إضافة المنتج «${p.name}»`,
        resultRoute: { name: 'InventoryProductDetail', params: { productId: p.id } },
      };
    }

    case 'stock_add':
    case 'stock_remove': {
      const p = getProduct(a.product.productId)!;
      const inv = useInventoryStore.getState();
      const done =
        a.kind === 'stock_add'
          ? inv.addStock(p.id, a.quantity, STOCK_NOTE, now)
          : inv.removeStock(p.id, a.quantity, STOCK_NOTE, now);
      if (!done) return fail(a.kind === 'stock_add' ? 'تعذر تحديث المخزون' : 'الكمية غير كافية في المخزون');
      const after = getProduct(p.id)?.quantity ?? 0;
      return {
        ok: true,
        resultText: `${a.kind === 'stock_add' ? 'تمت إضافة' : 'تم إخراج'} ${qtyText(a.quantity, p.unit)} من «${p.name}». المخزون الآن ${qtyText(after, p.unit)}`,
        resultRoute: { name: 'InventoryProductDetail', params: { productId: p.id } },
      };
    }

    case 'product_update': {
      const p = getProduct(a.product.productId)!;
      const patch: { salePrice?: number; costPrice?: number; name?: string } = {};
      if (a.salePrice !== undefined) patch.salePrice = round2(a.salePrice);
      if (a.costPrice !== undefined) patch.costPrice = round2(a.costPrice);
      if (a.name?.trim()) patch.name = a.name.trim();
      useInventoryStore.getState().updateProduct(p.id, patch);
      return {
        ok: true,
        resultText: `تم تعديل المنتج «${patch.name ?? p.name}»`,
        resultRoute: { name: 'InventoryProductDetail', params: { productId: p.id } },
      };
    }

    case 'invoice_create': {
      const prep = prepareInvoice(a);
      const invoice = useInvoiceStore.getState().createInvoice({
        date: now,
        customerName: prep.customerName,
        contactId: prep.contact?.id,
        lines: prep.lines,
        discount: prep.discount,
        paid: prep.paid,
      });
      if (!invoice) return fail('الكمية غير كافية في المخزون');
      const t = invoiceTotals(invoice);
      let text = `تم إنشاء فاتورة رقم ${invoice.number} بمبلغ ${formatMoney(t.total)}`;
      if (t.remaining > 0) text += `، الباقي ${formatMoney(t.remaining)}`;
      if (t.change > 0) text += `، يُرد للزبون ${formatMoney(t.change)}`;
      return { ok: true, resultText: text, resultRoute: { name: 'InvoiceDetail', params: { invoiceId: invoice.id } } };
    }

    case 'credit_tx': {
      const credit = useCreditStore.getState();
      const name = a.contactName.trim();
      const contact = findContactByName(name) ?? credit.addContact({ kind: 'customer', name });
      const amount = round2(a.amount);
      const owes = a.direction === 'customer_owes';
      credit.addTransaction({ contactId: contact.id, type: owes ? 'gave' : 'got', amount, note: a.note?.trim() || undefined, date: now });
      playCashFlow(owes ? 'out' : 'in', amount);
      const balance = contactBalance(useCreditStore.getState().transactions, contact.id);
      return {
        ok: true,
        resultText: `${owes ? 'تم تسجيل دين' : 'تم تسجيل تسديد'} ${formatMoney(amount)} لـ ${contact.name}. الرصيد الآن ${formatMoney(balance)}`,
        resultRoute: { name: 'CreditContactDetail', params: { id: contact.id } },
      };
    }

    default:
      return fail('عملية غير معروفة');
  }
}
