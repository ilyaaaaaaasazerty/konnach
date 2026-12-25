/**
 * Tolerant parsing of the model's reply and hand-written validation of every proposed action.
 * Pure (no React Native imports) so it can be unit-tested with Node.
 */

import { latinDigits } from './normalize';
import type { ProductRef, ProposedAction } from './types';

export const MAX_ACTIONS = 20;
const MAX_TEXT = 4000;

/* ------------------------------------------------------------------ JSON extraction */

/** Balanced {...} / [...] starting at `start`, honouring strings and escapes. */
function balancedEnd(s: string, start: number): number {
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') {
      if (stack.pop() !== c) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // common slips: BOM, trailing commas
    const repaired = text.replace(/^﻿/, '').replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(repaired);
    } catch {
      return undefined;
    }
  }
}

/**
 * Finds the JSON payload in a model reply: drops <think> blocks and ``` fences, then takes the
 * outermost object (or array) that parses. Prefers an object having "reply" or "actions".
 */
export function extractJson(raw: string): unknown {
  if (typeof raw !== 'string') return undefined;
  let s = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const unclosed = s.search(/<think>/i);
  if (unclosed >= 0) s = s.slice(0, unclosed) + s.slice(unclosed).replace(/^<think>[\s\S]*?(?=\{)/i, '');
  const sources: string[] = [];
  const fence = /```(?:json|JSON)?\s*([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = fence.exec(s))) sources.push(m[1]);
  sources.push(s);

  let fallback: unknown;
  for (const src of sources) {
    const whole = src.trim();
    if (whole.startsWith('{') || whole.startsWith('[')) {
      const v = tryParse(whole);
      if (isGood(v)) return v;
      if (v !== undefined && fallback === undefined) fallback = v;
    }
    let tries = 0;
    for (let i = 0; i < src.length && tries < 12; i++) {
      const c = src[i];
      if (c !== '{' && c !== '[') continue;
      tries++;
      const end = balancedEnd(src, i);
      if (end < 0) continue;
      const v = tryParse(src.slice(i, end + 1));
      if (isGood(v)) return v;
      if (v !== undefined && typeof v === 'object' && fallback === undefined) fallback = v;
    }
  }
  return fallback;
}

function isGood(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0 && v.every((x) => x && typeof x === 'object' && 'kind' in x);
  return !!v && typeof v === 'object' && ('reply' in (v as object) || 'actions' in (v as object));
}

/* ------------------------------------------------------------------ primitive guards */

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** Number from a number or a numeric string ("1 500", "1,500", "٥٠٠", "500 DA"). */
export function toNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string') return undefined;
  let s = latinDigits(v).replace(/[\s  ]/g, '');
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(/[,٫]/g, '.');
  const m = s.match(/-?\d+(\.\d+)?/);
  if (!m) return undefined;
  const n = parseFloat(m[0]);
  return Number.isFinite(n) ? n : undefined;
}

/** Money: clamped to >= 0, 2 decimals. */
const money = (v: unknown) => {
  const n = toNumber(v);
  return n === undefined ? undefined : round(Math.max(0, n), 2);
};
/** Quantity: clamped to >= 0, 3 decimals. */
const qty = (v: unknown) => {
  const n = toNumber(v);
  return n === undefined ? undefined : round(Math.max(0, n), 3);
};
const str = (v: unknown, max = 200): string | undefined => {
  if (typeof v === 'number' && Number.isFinite(v)) v = String(v);
  if (typeof v !== 'string') return undefined;
  const s = v.replace(/\s+/g, ' ').trim().slice(0, max);
  return s || undefined;
};
const lower = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase().replace(/[-\s]+/g, '_') : '');

function productRef(v: unknown, productIds?: Set<string>): ProductRef | null {
  let productId: string | undefined;
  let heard: string | undefined;
  if (typeof v === 'string') heard = str(v);
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    productId = str(o.productId ?? o.product_id ?? o.id, 80);
    heard = str(o.heard ?? o.name ?? o.text);
  } else return null;
  if (productId && productIds && !productIds.has(productId)) productId = undefined;
  if (!productId && !heard) return null;
  return productId ? { productId, heard: heard ?? '' } : { heard: heard! };
}

/* ------------------------------------------------------------------ actions */

/**
 * Returns a clean action or null when it cannot be executed safely.
 * `productIds`: known product ids; unknown ids are dropped (the ref then has to be picked).
 */
export function validateAction(x: unknown, productIds?: Set<string>): ProposedAction | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const kind = lower(o.kind ?? o.action);
  switch (kind) {
    case 'cash_entry': {
      const type = lower(o.type);
      const amount = money(o.amount);
      if ((type !== 'in' && type !== 'out') || !amount) return null;
      const note = str(o.note);
      return { kind, type, amount, ...(note ? { note } : null) };
    }
    case 'product_add': {
      const name = str(o.name, 120);
      if (!name) return null;
      const unit = str(o.unit, 30);
      const categoryName = str(o.categoryName ?? o.category, 80);
      const barcode = str(o.barcode, 64);
      return {
        kind,
        name,
        salePrice: money(o.salePrice ?? o.price) ?? 0,
        costPrice: money(o.costPrice) ?? 0,
        quantity: qty(o.quantity) ?? 0,
        ...(unit ? { unit } : null),
        ...(categoryName ? { categoryName } : null),
        ...(barcode ? { barcode } : null),
      };
    }
    case 'stock_add':
    case 'stock_remove': {
      const product = productRef(o.product, productIds);
      const quantity = qty(o.quantity);
      if (!product || !quantity) return null;
      return { kind, product, quantity };
    }
    case 'product_update': {
      const product = productRef(o.product, productIds);
      if (!product) return null;
      const salePrice = money(o.salePrice);
      const costPrice = money(o.costPrice);
      const name = str(o.name, 120);
      if (salePrice === undefined && costPrice === undefined && !name) return null;
      return {
        kind,
        product,
        ...(salePrice !== undefined ? { salePrice } : null),
        ...(costPrice !== undefined ? { costPrice } : null),
        ...(name ? { name } : null),
      };
    }
    case 'invoice_create': {
      if (!Array.isArray(o.lines)) return null;
      const lines: { product: ProductRef; quantity: number; unitPrice?: number }[] = [];
      for (const raw of o.lines.slice(0, 100)) {
        if (!raw || typeof raw !== 'object') continue;
        const l = raw as Record<string, unknown>;
        const product = productRef(l.product, productIds);
        const quantity = qty(l.quantity ?? 1);
        if (!product || !quantity) continue;
        const unitPrice = money(l.unitPrice);
        lines.push({ product, quantity, ...(unitPrice !== undefined ? { unitPrice } : null) });
      }
      if (!lines.length) return null;
      const discount = money(o.discount);
      const paid = money(o.paid);
      const customerName = str(o.customerName ?? o.customer, 120);
      return {
        kind,
        lines,
        ...(discount ? { discount } : null),
        ...(paid !== undefined ? { paid } : null),
        ...(customerName ? { customerName } : null),
      };
    }
    case 'credit_tx': {
      const contactName = str(o.contactName ?? o.customerName ?? o.name, 120);
      const direction = lower(o.direction);
      const amount = money(o.amount);
      if (!contactName || !amount) return null;
      if (direction !== 'customer_owes' && direction !== 'customer_paid') return null;
      const note = str(o.note);
      return { kind, contactName, direction, amount, ...(note ? { note } : null) };
    }
    default:
      return null;
  }
}

export type ParsedReply =
  | { ok: true; reply: string; actions: ProposedAction[]; dropped: number }
  | { ok: false };

/** Parses and validates a raw model reply. ok=false means "malformed, ask again". */
export function parseReply(raw: string, productIds?: Set<string>): ParsedReply {
  const v = extractJson(raw);
  let reply: string | undefined;
  let list: unknown[] = [];
  if (Array.isArray(v)) list = v;
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    reply = typeof o.reply === 'string' ? o.reply.trim().slice(0, MAX_TEXT) : undefined;
    if (Array.isArray(o.actions)) list = o.actions;
    else if (o.actions && typeof o.actions === 'object') list = [o.actions];
    else if (o.actions !== undefined && o.actions !== null) return { ok: false };
  } else return { ok: false };

  const actions: ProposedAction[] = [];
  let dropped = 0;
  for (const a of list) {
    const clean = actions.length < MAX_ACTIONS ? validateAction(a, productIds) : null;
    if (clean) actions.push(clean);
    else dropped++;
  }
  if (!reply && !actions.length) return { ok: false };
  return { ok: true, reply: reply ?? '', actions, dropped };
}
