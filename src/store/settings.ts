import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type SettingsData = {
  businessName: string;
  ownerName: string;
  phone: string;
  address: string;
  currency: string;
  onboarded: boolean;
  cardTemplate: number;
  hapticsEnabled: boolean;
  lastBackupAt: number | null;
};

export type SettingsState = SettingsData & {
  update(patch: Partial<SettingsData>): void;
  reset(): void;
};

export const defaultSettings: SettingsData = {
  businessName: '',
  ownerName: '',
  phone: '',
  address: '',
  currency: 'دج',
  onboarded: false,
  cardTemplate: 0,
  hapticsEnabled: true,
  lastBackupAt: null,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...defaultSettings,
      update: (patch) => set(patch),
      reset: () => set({ ...defaultSettings }),
    }),
    {
      name: 'daftari/settings',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

/** True once the persisted settings have been read from storage. */
export function useSettingsHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() => useSettingsStore.persist.hasHydrated());
  useEffect(() => {
    const unsub = useSettingsStore.persist.onFinishHydration(() => setHydrated(true));
    if (useSettingsStore.persist.hasHydrated()) setHydrated(true);
    return unsub;
  }, []);
  return hydrated;
}
