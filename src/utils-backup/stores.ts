import { useSettingsStore } from '../store/settings';
import { useCreditStore } from '../store/credit';
import { useCashStore } from '../store/cash';
import { useInventoryStore } from '../store/inventory';
import { useStaffStore } from '../store/staff';
import { useInvoiceStore } from '../store/invoices';
import { usePrinterStore } from '../store/printer';
import { useWebsiteStore } from '../store/website';
import { useAssistantStore } from '../store/assistant';

type PersistedStore = {
  getState: () => { reset: () => void };
  persist: { rehydrate: () => Promise<void> | void };
};

const stores = (): PersistedStore[] => [
  useSettingsStore,
  useCreditStore,
  useCashStore,
  useInventoryStore,
  useStaffStore,
  useInvoiceStore,
  usePrinterStore,
  useWebsiteStore,
  useAssistantStore,
];

/** Reload every store from AsyncStorage (after a restore). */
export async function rehydrateAllStores(): Promise<void> {
  for (const s of stores()) await s.persist.rehydrate();
}

/** Wipe every store (settings last, because it sends the user back to onboarding). */
export function resetAllStores(): void {
  const all = stores();
  for (const s of all.slice(1)) s.getState().reset();
  all[0].getState().reset();
}
