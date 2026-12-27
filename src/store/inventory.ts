import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { uid } from '../utils/format';
import { useCashStore } from './cash';

export type Product = {
  id: string;
  name: string;
  salePrice: number;
  costPrice: number;
  quantity: number;
  unit?: string;
  lowStockAt?: number;
  createdAt: number;
  description?: string;
  categoryId?: string;
  /** URIs: file:// inside the document directory, or http(s) for website imports. First = main image. */
  images: string[];
  barcode?: string;
  showOnWebsite: boolean;
  /** Bumped on every change except pure quantity changes. */
  updatedAt: number;
};

export type Category = {
  id: string;
  name: string;
  imageUri?: string;
  createdAt: number;
  updatedAt: number;
};

export type InvoiceStockLine = { productId: string; quantity: number; unitPrice: number };

export type StockMovement = {
  id: string;
  productId: string;
  type: 'in' | 'out' | 'sale';
  quantity: number;
  unitPrice?: number;
  note?: string;
  date: number;
  createdAt: number;
};

export type ProductInput = Omit<Product, 'id' | 'createdAt' | 'updatedAt'>;

type InventoryState = {
  products: Product[];
  movements: StockMovement[];
  categories: Category[];
  addProduct(input: ProductInput): Product;
  updateProduct(
    id: string,
    patch: Partial<Omit<Product, 'id' | 'createdAt' | 'quantity' | 'updatedAt'>>,
  ): void;
  addCategory(input: { name: string; imageUri?: string }): Category;
  updateCategory(id: string, patch: { name?: string; imageUri?: string }): void;
  /** Products of that category get categoryId undefined (and updatedAt bumped). */
  removeCategory(id: string): void;
  /** One 'sale' movement per line, decrements stock, no cash entry. Returns false and changes nothing if any line lacks stock. */
  sellForInvoice(lines: InvoiceStockLine[], date: number, note: string): boolean;
  /** Puts the quantities back ('in' movements). Lines whose product no longer exists are skipped. */
  restoreForInvoice(lines: InvoiceStockLine[], date: number, note: string): void;
  /** Used by the website import. Adds products/categories as given. */
  importCatalog(data: { categories: Category[]; products: Product[] }): void;
  removeProduct(id: string): void;
  /** Returns false when the product does not exist or the quantity is invalid. */
  addStock(productId: string, quantity: number, note?: string, date?: number): boolean;
  /** Returns false when there is not enough stock. */
  removeStock(productId: string, quantity: number, note?: string, date?: number): boolean;
  /** Decrements stock, records a movement and a cash book entry. Returns the amount, or null if blocked. */
  sell(productId: string, quantity: number, unitPrice: number, date: number): number | null;
  reset(): void;
};

const movement = (
  productId: string,
  type: StockMovement['type'],
  quantity: number,
  date: number,
  extra?: { unitPrice?: number; note?: string },
): StockMovement => ({
  id: uid(),
  productId,
  type,
  quantity,
  date,
  createdAt: Date.now(),
  ...extra,
});

export const useInventoryStore = create<InventoryState>()(
  persist(
    (set, get) => {
      const change = (productId: string, delta: number, m: StockMovement) =>
        set((s) => ({
          products: s.products.map((p) =>
            p.id === productId ? { ...p, quantity: Math.max(0, p.quantity + delta) } : p,
          ),
          movements: [m, ...s.movements],
        }));

      return {
        products: [],
        movements: [],
        categories: [],

        addProduct(input) {
          const now = Date.now();
          const product: Product = { ...input, id: uid(), createdAt: now, updatedAt: now };
          set((s) => ({
            products: [product, ...s.products],
            movements:
              product.quantity > 0
                ? [
                    movement(product.id, 'in', product.quantity, product.createdAt, {
                      note: 'رصيد افتتاحي',
                    }),
                    ...s.movements,
                  ]
                : s.movements,
          }));
          return product;
        },

        updateProduct(id, patch) {
          const now = Date.now();
          set((s) => ({
            products: s.products.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: now } : p)),
          }));
        },

        addCategory(input) {
          const now = Date.now();
          const category: Category = {
            id: uid(),
            name: input.name.trim(),
            imageUri: input.imageUri,
            createdAt: now,
            updatedAt: now,
          };
          set((s) => ({ categories: [...s.categories, category] }));
          return category;
        },

        updateCategory(id, patch) {
          const now = Date.now();
          set((s) => ({
            categories: s.categories.map((c) =>
              c.id === id
                ? {
                    ...c,
                    ...(patch.name !== undefined ? { name: patch.name.trim() } : null),
                    ...('imageUri' in patch ? { imageUri: patch.imageUri } : null),
                    updatedAt: now,
                  }
                : c,
            ),
          }));
        },

        removeCategory(id) {
          const now = Date.now();
          set((s) => ({
            categories: s.categories.filter((c) => c.id !== id),
            products: s.products.map((p) =>
              p.categoryId === id ? { ...p, categoryId: undefined, updatedAt: now } : p,
            ),
          }));
        },

        sellForInvoice(lines, date, note) {
          const need = new Map<string, number>();
          for (const l of lines) {
            if (!(l.quantity > 0)) continue;
            need.set(l.productId, (need.get(l.productId) ?? 0) + l.quantity);
          }
          const products = get().products;
          for (const [id, qty] of need) {
            const p = products.find((x) => x.id === id);
            if (!p || qty > p.quantity) return false;
          }
          const created = Date.now();
          const moves: StockMovement[] = [];
          const delta = new Map<string, number>();
          for (const l of lines) {
            if (!(l.quantity > 0)) continue;
            moves.push({
              ...movement(l.productId, 'sale', l.quantity, date, { unitPrice: l.unitPrice, note }),
              createdAt: created,
            });
            delta.set(l.productId, (delta.get(l.productId) ?? 0) - l.quantity);
          }
          set((s) => ({
            products: s.products.map((p) =>
              delta.has(p.id) ? { ...p, quantity: Math.max(0, p.quantity + delta.get(p.id)!) } : p,
            ),
            movements: [...moves.reverse(), ...s.movements],
          }));
          return true;
        },

        restoreForInvoice(lines, date, note) {
          const exists = new Set(get().products.map((p) => p.id));
          const moves: StockMovement[] = [];
          const delta = new Map<string, number>();
          for (const l of lines) {
            if (!exists.has(l.productId) || !(l.quantity > 0)) continue;
            moves.push(movement(l.productId, 'in', l.quantity, date, { note }));
            delta.set(l.productId, (delta.get(l.productId) ?? 0) + l.quantity);
          }
          if (!moves.length) return;
          set((s) => ({
            products: s.products.map((p) =>
              delta.has(p.id) ? { ...p, quantity: p.quantity + delta.get(p.id)! } : p,
            ),
            movements: [...moves.reverse(), ...s.movements],
          }));
        },

        importCatalog(data) {
          set((s) => {
            const catIds = new Set(s.categories.map((c) => c.id));
            const prodIds = new Set(s.products.map((p) => p.id));
            const newProducts = data.products.filter((p) => !prodIds.has(p.id));
            const opening = newProducts
              .filter((p) => p.quantity > 0)
              .map((p) => movement(p.id, 'in', p.quantity, p.createdAt, { note: 'رصيد افتتاحي' }));
            return {
              categories: [...s.categories, ...data.categories.filter((c) => !catIds.has(c.id))],
              products: [...newProducts, ...s.products],
              movements: [...opening, ...s.movements],
            };
          });
        },

        removeProduct(id) {
          set((s) => ({
            products: s.products.filter((p) => p.id !== id),
            movements: s.movements.filter((m) => m.productId !== id),
          }));
        },

        addStock(productId, quantity, note, date = Date.now()) {
          const product = get().products.find((p) => p.id === productId);
          if (!product || !(quantity > 0)) return false;
          change(productId, quantity, movement(productId, 'in', quantity, date, { note }));
          return true;
        },

        removeStock(productId, quantity, note, date = Date.now()) {
          const product = get().products.find((p) => p.id === productId);
          if (!product || !(quantity > 0) || quantity > product.quantity) return false;
          change(productId, -quantity, movement(productId, 'out', quantity, date, { note }));
          return true;
        },

        sell(productId, quantity, unitPrice, date) {
          const product = get().products.find((p) => p.id === productId);
          if (!product || !(quantity > 0) || quantity > product.quantity || !(unitPrice >= 0)) {
            return null;
          }
          const amount = Math.round(quantity * unitPrice * 100) / 100;
          change(productId, -quantity, movement(productId, 'sale', quantity, date, { unitPrice }));
          if (amount > 0) {
            useCashStore.getState().addEntry({
              type: 'in',
              amount,
              note: `بيع: ${product.name} × ${quantity}`,
              date,
              source: 'sale',
            });
          }
          return amount;
        },

        reset() {
          set({ products: [], movements: [], categories: [] });
        },
      };
    },
    {
      name: 'daftari/inventory',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      migrate: (persisted: any) => {
        const old = persisted ?? {};
        return {
          ...old,
          categories: Array.isArray(old.categories) ? old.categories : [],
          movements: Array.isArray(old.movements) ? old.movements : [],
          products: (Array.isArray(old.products) ? old.products : []).map((p: any) => ({
            ...p,
            images: Array.isArray(p.images) ? p.images : [],
            showOnWebsite: p.showOnWebsite ?? false,
            updatedAt: p.updatedAt ?? p.createdAt ?? Date.now(),
          })),
        } as any;
      },
    },
  ),
);

/** Canonicalize camera output so Code 39 wrappers, bidi marks and digit scripts do not break lookup. */
function normalizeBarcode(code: string): string {
  return code
    .trim()
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/^\*+|\*+$/g, '')
    .replace(/[٠-٩۰-۹]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10))
    .toUpperCase();
}

export function findProductByBarcode(products: Product[], code: string): Product | undefined {
  const c = normalizeBarcode(code);
  if (!c) return undefined;
  return products.find((p) => {
    const stored = normalizeBarcode(p.barcode ?? '');
    if (stored === c) return true;
    return (stored.length === 12 && `0${stored}` === c) || (c.length === 12 && `0${c}` === stored);
  });
}

/** Product counts as low when at or under its threshold (0 = only when out of stock). */
export const isLowStock = (p: Product) => p.quantity <= (p.lowStockAt ?? 0);

/** Total stock value at cost price. Safe as a zustand selector (returns a number). */
export const selectStockValue = (s: Pick<InventoryState, 'products'>) =>
  s.products.reduce((sum, p) => sum + p.quantity * p.costPrice, 0);

/** Returns a new array each call: use inside useMemo, not directly as a zustand selector. */
export const selectLowStock = (s: Pick<InventoryState, 'products'>) => s.products.filter(isLowStock);

export const selectLowStockCount = (s: Pick<InventoryState, 'products'>) =>
  s.products.reduce((n, p) => n + (isLowStock(p) ? 1 : 0), 0);

export const formatQty = (n: number) => String(Math.round(n * 1000) / 1000);
