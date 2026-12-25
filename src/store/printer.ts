import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type PaperWidth = 58 | 80;

export type PrinterData = {
  /** Bluetooth MAC address of the selected (paired) printer, null when none is chosen. */
  address: string | null;
  name: string | null;
  paperWidth: PaperWidth;
  barcodeAddress: string | null;
  barcodeName: string | null;
};

export type PrinterState = PrinterData & {
  selectPrinter(device: { address: string; name: string }): void;
  clearPrinter(): void;
  setPaperWidth(w: PaperWidth): void;
  selectBarcodePrinter(device: { address: string; name: string } | null): void;
  reset(): void;
};

const defaults: PrinterData = { address: null, name: null, paperWidth: 58, barcodeAddress: null, barcodeName: null };

export const usePrinterStore = create<PrinterState>()(
  persist(
    (set) => ({
      ...defaults,
      selectPrinter: ({ address, name }) => set({ address, name: name || address }),
      clearPrinter: () => set({ address: null, name: null }),
      setPaperWidth: (paperWidth) => set({ paperWidth: paperWidth === 80 ? 80 : 58 }),
      selectBarcodePrinter: (d) => set({ barcodeAddress: d?.address ?? null, barcodeName: d?.name ?? null }),
      reset: () => set({ ...defaults }),
    }),
    {
      name: 'daftari/printer',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ address: s.address, name: s.name, paperWidth: s.paperWidth, barcodeAddress: s.barcodeAddress, barcodeName: s.barcodeName }),
    },
  ),
);
