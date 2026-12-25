import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ActionCard, ChatMessage, ProposedAction } from '../assistant/types';
import { normalizeKey } from '../assistant/normalize';
import { uid } from '../utils/format';

/** Default provider: Groq's OpenAI-compatible API. Everything can be changed in the assistant settings. */
export const DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';
/** Sensible defaults at the time of writing; the settings screen lets the user pick from listModels(). */
export const DEFAULT_CHAT_MODEL = 'openai/gpt-oss-120b';
export const DEFAULT_STT_MODEL = 'whisper-large-v3';

export const MAX_MESSAGES = 200;
const MAX_CORRECTIONS = 300;

export type AssistantExample = { id: string; said: string; meaning: string };
export type AssistantCorrection = { heard: string; productId: string; count: number };

export type AssistantData = {
  baseUrl: string;
  chatModel: string;
  sttModel: string;
  /** Free text injected in the prompt ("I say prices in centimes"…). */
  speakingNotes: string;
  examples: AssistantExample[];
  /** productId -> what the owner calls it. */
  spokenNames: Record<string, string[]>;
  /** Learned when the user picks another product on a card. */
  corrections: AssistantCorrection[];
  /** Oldest first, last MAX_MESSAGES kept. */
  messages: ChatMessage[];
};

export type NewMessage = Omit<ChatMessage, 'id' | 'createdAt'> & Partial<Pick<ChatMessage, 'id' | 'createdAt'>>;

type AssistantState = AssistantData & {
  update(patch: Partial<AssistantData>): void;
  /** Adds a message (id / createdAt generated when missing) and returns it. */
  addMessage(m: NewMessage): ChatMessage;
  updateMessage(messageId: string, patch: Partial<Omit<ChatMessage, 'id'>>): void;
  removeMessage(messageId: string): void;
  updateCard(messageId: string, cardId: string, patch: Partial<Omit<ActionCard, 'id'>>): void;
  /** Replaces the proposed action of a card (edited amount, picked product…); the card goes back to pending. */
  replaceCardAction(messageId: string, cardId: string, action: ProposedAction): void;
  clearChat(): void;
  addSpokenName(productId: string, name: string): void;
  removeSpokenName(productId: string, name: string): void;
  /** Remembers that `heard` meant `productId` (count grows each time). */
  learnCorrection(heard: string, productId: string): void;
  addExample(said: string | { said: string; meaning: string }, meaning?: string): AssistantExample | null;
  removeExample(id: string): void;
  reset(): void;
};

export const defaultAssistantData: AssistantData = {
  baseUrl: DEFAULT_BASE_URL,
  chatModel: DEFAULT_CHAT_MODEL,
  sttModel: DEFAULT_STT_MODEL,
  // Starting point the owner can edit in the assistant settings: prices spoken in centimes.
  speakingNotes:
    'أقول الأسعار بالسنتيم (1 دج = 100 سنتيم). أمثلة: «ألف» = 10 دج، «عشرين ألف» = 200 دج، «خمسين ألف» = 500 دج، «ميا تلف» = 1000 دج، «ميتين ألف» = 2000 دج، «ثلث ميا تلف» = 3000 دج، «ثلث ميا وتسعين ألف» = 3900 دج، «ميتين وخمسة وخمسين ألف وخمس ميا» = 2555 دج. ' +
    'المبالغ الكبيرة: «مليون» = 10000 دج، «زوج ملاين ونص» = 25000 دج، «خمسة وعشرين مليون» = 250000 دج، «مليار» = 10000000 دج، «ثلاثة ملاير ونص» = 35000000 دج. ' +
    'المبالغ الصغيرة: «خمس ميا» = 5 دج، والدورو عندي = 1 دج: «زوج دورو» = 2 دج، «ثلاثة دورو» = 3 دج، «ربعة دورو» = 4 دج. ' +
    'أحيانا أحذف كلمة ألف: «ميا وعشرين» = 1200 دج. إذا احتمل المبلغ قراءتين فاختر ما يناسب سعر المنتج أو نوع المصروف.',
  // The owner's own way of asking; editable in the assistant settings.
  examples: [
    {
      id: 'default-add-latin',
      said: 'zid 5 hebat chargeur samsung, chrithm b settin alf w ha nbi3hm 3la mya telf',
      meaning:
        'product_add: name "chargeur samsung", quantity 5, costPrice 600, salePrice 1000. "zid" or "jebt" + N "hebat" (pieces) + product = add N units; "chrithm b" = bought at (cost price); "nbi3hm 3la" = I sell them at (sale price). If the product already exists, use stock_add for the quantity and product_update when the prices differ.',
    },
    {
      id: 'default-add-arabic',
      said: 'جبت 10 حبات كوك، شريتهم بعشرين الف وها نبيعهم على خمسين الف',
      meaning:
        'Same pattern in Arabic letters: 10 units of "كوك", costPrice 200, salePrice 500. product_add when new, otherwise stock_add (+ product_update if prices differ).',
    },
  ],
  spokenNames: {},
  corrections: [],
  messages: [],
};

/** Wraps a list of proposed actions into pending cards. */
export function makeCards(actions: ProposedAction[]): ActionCard[] {
  return actions.map((action) => ({ id: uid(), action, status: 'pending' as const }));
}

const mapCard = (
  messages: ChatMessage[],
  messageId: string,
  cardId: string,
  fn: (c: ActionCard) => ActionCard,
): ChatMessage[] =>
  messages.map((m) =>
    m.id === messageId && m.cards ? { ...m, cards: m.cards.map((c) => (c.id === cardId ? fn(c) : c)) } : m,
  );

const clean = (s: string) => String(s ?? '').replace(/\s+/g, ' ').trim();

export const useAssistantStore = create<AssistantState>()(
  persist(
    (set) => ({
      ...defaultAssistantData,

      update: (patch) => set(patch),

      addMessage(m) {
        const msg: ChatMessage = { ...m, id: m.id ?? uid(), createdAt: m.createdAt ?? Date.now() };
        set((s) => ({ messages: [...s.messages, msg].slice(-MAX_MESSAGES) }));
        return msg;
      },

      updateMessage: (messageId, patch) =>
        set((s) => ({ messages: s.messages.map((m) => (m.id === messageId ? { ...m, ...patch, id: m.id } : m)) })),

      removeMessage: (messageId) => set((s) => ({ messages: s.messages.filter((m) => m.id !== messageId) })),

      updateCard: (messageId, cardId, patch) =>
        set((s) => ({ messages: mapCard(s.messages, messageId, cardId, (c) => ({ ...c, ...patch, id: c.id })) })),

      replaceCardAction: (messageId, cardId, action) =>
        set((s) => ({
          messages: mapCard(s.messages, messageId, cardId, (c) =>
            c.status === 'done'
              ? c // an applied action is history: never rewrite it
              : { id: c.id, action, status: 'pending' },
          ),
        })),

      clearChat: () => set({ messages: [] }),

      addSpokenName(productId, name) {
        const n = clean(name);
        if (!productId || !n) return;
        set((s) => {
          const list = s.spokenNames[productId] ?? [];
          const key = normalizeKey(n);
          if (list.some((x) => normalizeKey(x) === key)) return s;
          return { spokenNames: { ...s.spokenNames, [productId]: [...list, n] } };
        });
      },

      removeSpokenName(productId, name) {
        set((s) => {
          const list = (s.spokenNames[productId] ?? []).filter((x) => x !== name);
          const spokenNames = { ...s.spokenNames };
          if (list.length) spokenNames[productId] = list;
          else delete spokenNames[productId];
          return { spokenNames };
        });
      },

      learnCorrection(heard, productId) {
        const h = clean(heard);
        const key = normalizeKey(h);
        if (!key || !productId) return;
        set((s) => {
          const same = (c: AssistantCorrection) => normalizeKey(c.heard) === key;
          const current = s.corrections.find((c) => same(c) && c.productId === productId);
          // the same words now point to this product: weaken their other targets
          const others = s.corrections
            .filter((c) => c !== current)
            .map((c) => (same(c) ? { ...c, count: c.count - 1 } : c))
            .filter((c) => c.count > 0);
          const updated: AssistantCorrection = { heard: h, productId, count: (current?.count ?? 0) + 1 };
          return { corrections: [updated, ...others].slice(0, MAX_CORRECTIONS) };
        });
      },

      addExample(said, meaning) {
        const pair = typeof said === 'string' ? { said, meaning: meaning ?? '' } : said;
        const ex: AssistantExample = { id: uid(), said: clean(pair.said), meaning: clean(pair.meaning) };
        if (!ex.said || !ex.meaning) return null;
        set((s) => ({ examples: [...s.examples, ex] }));
        return ex;
      },

      removeExample: (id) => set((s) => ({ examples: s.examples.filter((e) => e.id !== id) })),

      reset: () => set({ ...defaultAssistantData }),
    }),
    {
      name: 'daftari/assistant',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      partialize: (s) => ({
        baseUrl: s.baseUrl,
        chatModel: s.chatModel,
        sttModel: s.sttModel,
        speakingNotes: s.speakingNotes,
        examples: s.examples,
        spokenNames: s.spokenNames,
        corrections: s.corrections,
        messages: s.messages.slice(-MAX_MESSAGES),
      }),
      migrate: (persisted: any) => ({ ...defaultAssistantData, ...(persisted ?? {}) }) as any,
    },
  ),
);

/** Product removed from the catalog: forget its spoken names and corrections. Call from cleanup code if wanted. */
export function forgetProduct(productId: string) {
  useAssistantStore.setState((s) => {
    const spokenNames = { ...s.spokenNames };
    delete spokenNames[productId];
    return { spokenNames, corrections: s.corrections.filter((c) => c.productId !== productId) };
  });
}
