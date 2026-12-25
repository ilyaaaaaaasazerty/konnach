import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { dayKey, startOfDay, uid } from '../utils/format';

export type CashEntry = {
  id: string;
  type: 'in' | 'out';
  amount: number;
  note?: string;
  date: number;
  createdAt: number;
  source?: 'manual' | 'sale' | 'salary';
};

type CashState = {
  entries: CashEntry[];
  addEntry(e: Omit<CashEntry, 'id' | 'createdAt'>): CashEntry;
  updateEntry(id: string, patch: Partial<CashEntry>): void;
  removeEntry(id: string): void;
  reset(): void;
};

export const useCashStore = create<CashState>()(
  persist(
    (set) => ({
      entries: [],
      addEntry: (e) => {
        const entry: CashEntry = { source: 'manual', ...e, id: uid(), createdAt: Date.now() };
        set((s) => ({ entries: [entry, ...s.entries] }));
        return entry;
      },
      updateEntry: (id, patch) =>
        set((s) => ({
          entries: s.entries.map((x) => (x.id === id ? { ...x, ...patch, id: x.id } : x)),
        })),
      removeEntry: (id) => set((s) => ({ entries: s.entries.filter((x) => x.id !== id) })),
      reset: () => set({ entries: [] }),
    }),
    { name: 'daftari/cash', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/* ---------- pure helpers (pass `entries` from the store, wrap in useMemo) ---------- */

export type CashTotals = { in: number; out: number; net: number };

export function sumEntries(entries: CashEntry[]): CashTotals {
  let i = 0;
  let o = 0;
  for (const e of entries) {
    if (e.type === 'in') i += e.amount;
    else o += e.amount;
  }
  return { in: i, out: o, net: i - o };
}

/** Entries with from <= date <= to, newest first. */
export function entriesInRange(entries: CashEntry[], from: number, to: number): CashEntry[] {
  return entries
    .filter((e) => e.date >= from && e.date <= to)
    .sort((a, b) => b.date - a.date || b.createdAt - a.createdAt);
}

export function totalsInRange(entries: CashEntry[], from: number, to: number): CashTotals {
  return sumEntries(entries.filter((e) => e.date >= from && e.date <= to));
}

/** Overall balance (all "in" minus all "out"), optionally only up to a moment. */
export function balanceOf(entries: CashEntry[], upTo?: number): number {
  return sumEntries(upTo == null ? entries : entries.filter((e) => e.date <= upTo)).net;
}

export type DayTotals = { day: number; in: number; out: number };

/** One row per calendar day between from and to (inclusive), oldest first, zero-filled. */
export function dailyTotals(entries: CashEntry[], from: number, to: number): DayTotals[] {
  const map = new Map<string, DayTotals>();
  const days: DayTotals[] = [];
  const d = new Date(startOfDay(from));
  let guard = 0;
  while (d.getTime() <= to && guard++ < 3700) {
    const row = { day: d.getTime(), in: 0, out: 0 };
    map.set(dayKey(row.day), row);
    days.push(row);
    d.setDate(d.getDate() + 1);
  }
  for (const e of entries) {
    if (e.date < from || e.date > to) continue;
    const row = map.get(dayKey(e.date));
    if (row) row[e.type] += e.amount;
  }
  return days;
}
