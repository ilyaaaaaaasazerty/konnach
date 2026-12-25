export type ReceiptLine = { name: string; quantity: number; unit?: string; unitPrice: number; total: number };

export type ReceiptData = {
  number: number;
  date: number;
  business: { name: string; phone?: string; address?: string };
  customerName?: string;
  lines: ReceiptLine[];
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  remaining: number;
  change: number;
  note?: string;
};

export type PrintMethod = 'bluetooth' | 'system';
