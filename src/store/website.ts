import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Key under which the website's secret API key is kept in expo-secure-store (never in AsyncStorage). */
export const WEBSITE_KEY_STORE = 'daftari.website.apikey';

/** Sync state of one product or category. */
export type ItemSync = {
  /** Id of the matching product/category on the website (Medusa id), once known. */
  remoteId?: string;
  /** The item's `updatedAt` that was last pushed successfully. Different (or missing) = pending. */
  synced?: number;
  /** Arabic message of the last failure, cleared on success. */
  error?: string;
};

export type WebsiteData = {
  /** Normalized origin, e.g. "http://192.168.1.20:9000". Kept after unlinking to prefill the form. */
  serverUrl: string;
  /** Admin email used to link (not secret, shown on the settings screen). */
  email: string;
  linked: boolean;
  /** Id of the secret API key created for this phone (the key itself is in secure storage). */
  keyId: string | null;
  linkedAt: number | null;
  lastSyncAt: number | null;
  lastError: string | null;
  products: Record<string, ItemSync>;
  categories: Record<string, ItemSync>;
  /** Local picture URI (or rewritten imported URL) -> URL stored on the website. */
  uploads: Record<string, string>;
};

type WebsiteState = WebsiteData & {
  /** Not persisted: true while a sync or an import runs. */
  syncing: boolean;
  update(patch: Partial<WebsiteData & { syncing: boolean }>): void;
  setItem(kind: 'products' | 'categories', id: string, patch: Partial<ItemSync> | null): void;
  setUpload(localUri: string, remoteUrl: string): void;
  reset(): void;
};

const initial: WebsiteData = {
  serverUrl: '',
  email: '',
  linked: false,
  keyId: null,
  linkedAt: null,
  lastSyncAt: null,
  lastError: null,
  products: {},
  categories: {},
  uploads: {},
};

export const useWebsiteStore = create<WebsiteState>()(
  persist(
    (set) => ({
      ...initial,
      syncing: false,

      update: (patch) => set(patch),

      setItem(kind, id, patch) {
        set((s) => {
          const next = { ...s[kind] };
          if (patch === null) delete next[id];
          else next[id] = { ...next[id], ...patch };
          return { [kind]: next } as Pick<WebsiteData, typeof kind>;
        });
      },

      setUpload(localUri, remoteUrl) {
        set((s) => ({ uploads: { ...s.uploads, [localUri]: remoteUrl } }));
      },

      reset() {
        set({ ...initial, syncing: false });
        SecureStore.deleteItemAsync(WEBSITE_KEY_STORE).catch(() => {});
      },
    }),
    {
      name: 'daftari/website',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      partialize: ({ syncing, update, setItem, setUpload, reset, ...data }) => data,
    },
  ),
);
