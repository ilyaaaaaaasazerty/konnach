/** Shared types of the assistant engine (see CONTRACT-3.md). No runtime imports: safe for Node tests. */

export type ProductRef = {
  /** Set when the model (or a learned correction / the user on the card) matched a product. */
  productId?: string;
  /** The words the user used for the product. */
  heard: string;
};

export type ProposedAction =
  | { kind: 'cash_entry'; type: 'in' | 'out'; amount: number; note?: string }
  | {
      kind: 'product_add';
      name: string;
      salePrice: number;
      costPrice: number;
      quantity: number;
      unit?: string;
      categoryName?: string;
      barcode?: string;
    }
  | { kind: 'stock_add'; product: ProductRef; quantity: number }
  | { kind: 'stock_remove'; product: ProductRef; quantity: number }
  | { kind: 'product_update'; product: ProductRef; salePrice?: number; costPrice?: number; name?: string }
  | {
      kind: 'invoice_create';
      lines: { product: ProductRef; quantity: number; unitPrice?: number }[];
      discount?: number;
      paid?: number;
      customerName?: string;
    }
  | {
      kind: 'credit_tx';
      contactName: string;
      direction: 'customer_owes' | 'customer_paid';
      amount: number;
      note?: string;
    };

export type ActionKind = ProposedAction['kind'];

export type ActionCard = {
  id: string;
  action: ProposedAction;
  status: 'pending' | 'done' | 'cancelled' | 'failed';
  /** Arabic, set after execute (e.g. "تم إنشاء فاتورة رقم 12") or the failure reason. */
  resultText?: string;
  /** e.g. InvoiceDetail of the created invoice. */
  resultRoute?: { name: string; params?: object };
};

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  viaVoice?: boolean;
  cards?: ActionCard[];
  error?: boolean;
};

export type AssistantErrorCode = 'no_key' | 'offline' | 'auth' | 'rate_limit' | 'provider' | 'bad_reply';

export type ActionView = {
  title: string;
  /** Ionicons name. */
  icon: string;
  rows: { label: string; value: string }[];
  total?: number;
  /** Non-empty => confirm is disabled. */
  problems: string[];
  /** Product refs still to pick. `path` is "product" or "lines.<i>.product". */
  unresolved: { path: string; heard: string; candidates: { productId: string; name: string }[] }[];
};

export type ExecuteResult = { ok: boolean; resultText: string; resultRoute?: { name: string; params?: object } };

export type ProductMatch = { productId: string; name: string; score: number };
