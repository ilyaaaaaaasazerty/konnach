import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { uid } from '../utils/format';

export type ContactKind = 'customer' | 'supplier';
export type CreditTxType = 'gave' | 'got';

export type Contact = {
  id: string;
  kind: ContactKind;
  name: string;
  phone?: string;
  note?: string;
  createdAt: number;
};

export type CreditTx = {
  id: string;
  contactId: string;
  type: CreditTxType; // gave: balance goes up (contact owes us); got: balance goes down
  amount: number;
  note?: string;
  date: number;
  createdAt: number;
};

type CreditState = {
  contacts: Contact[];
  transactions: CreditTx[];
  addContact(c: Omit<Contact, 'id' | 'createdAt'>): Contact;
  updateContact(id: string, patch: Partial<Omit<Contact, 'id'>>): void;
  removeContact(id: string): void;
  addTransaction(t: Omit<CreditTx, 'id' | 'createdAt'>): CreditTx;
  updateTransaction(id: string, patch: Partial<Omit<CreditTx, 'id'>>): void;
  removeTransaction(id: string): void;
  reset(): void;
};

export const useCreditStore = create<CreditState>()(
  persist(
    (set) => ({
      contacts: [],
      transactions: [],
      addContact: (c) => {
        const contact: Contact = { ...c, id: uid(), createdAt: Date.now() };
        set((s) => ({ contacts: [contact, ...s.contacts] }));
        return contact;
      },
      updateContact: (id, patch) =>
        set((s) => ({ contacts: s.contacts.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
      removeContact: (id) =>
        set((s) => ({
          contacts: s.contacts.filter((c) => c.id !== id),
          transactions: s.transactions.filter((t) => t.contactId !== id),
        })),
      addTransaction: (t) => {
        const tx: CreditTx = { ...t, id: uid(), createdAt: Date.now() };
        set((s) => ({ transactions: [tx, ...s.transactions] }));
        return tx;
      },
      updateTransaction: (id, patch) =>
        set((s) => ({ transactions: s.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      removeTransaction: (id) => set((s) => ({ transactions: s.transactions.filter((t) => t.id !== id) })),
      reset: () => set({ contacts: [], transactions: [] }),
    }),
    { name: 'daftari/credit', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

// ---- Selectors (pure helpers; pass store slices in, memoize in components) ----

const signed = (t: CreditTx) => (t.type === 'gave' ? t.amount : -t.amount);

/** Positive: the contact owes the shop. Negative: the shop owes the contact. */
export function contactBalance(transactions: CreditTx[], contactId: string): number {
  let b = 0;
  for (const t of transactions) if (t.contactId === contactId) b += signed(t);
  return b;
}

export type ContactSummary = { balance: number; lastActivity: number };

/** Balance and latest activity for every contact, in one pass. */
export function contactSummaries(contacts: Contact[], transactions: CreditTx[]): Record<string, ContactSummary> {
  const map: Record<string, ContactSummary> = {};
  for (const c of contacts) map[c.id] = { balance: 0, lastActivity: c.createdAt };
  for (const t of transactions) {
    const m = map[t.contactId];
    if (!m) continue;
    m.balance += signed(t);
    if (t.date > m.lastActivity) m.lastActivity = t.date;
  }
  return map;
}

/** toReceive: sum of what contacts owe the shop. toPay: sum of what the shop owes. */
export function creditTotals(contacts: Contact[], transactions: CreditTx[], kind?: ContactKind) {
  const sums = contactSummaries(contacts, transactions);
  let toReceive = 0;
  let toPay = 0;
  for (const c of contacts) {
    if (kind && c.kind !== kind) continue;
    const b = sums[c.id].balance;
    if (b > 0) toReceive += b;
    else toPay -= b;
  }
  return { toReceive, toPay };
}

/** A contact's transactions oldest-first, each with the running balance after it. */
export function contactHistory(transactions: CreditTx[], contactId: string): { tx: CreditTx; running: number }[] {
  const list = transactions
    .filter((t) => t.contactId === contactId)
    .sort((a, b) => a.date - b.date || a.createdAt - b.createdAt);
  let running = 0;
  return list.map((tx) => {
    running += signed(tx);
    return { tx, running };
  });
}
