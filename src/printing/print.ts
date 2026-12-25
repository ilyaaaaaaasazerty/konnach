import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { usePrinterStore, type PaperWidth } from '../store/printer';
import { ensureConnected, useConnectionStore, type ConnectResult } from './connection';
import { buildRasterJob, chunkBytes, ESC_INIT, PAPER_DOTS } from './escpos';
import { estimateHeightPt, PAPER_POINTS, receiptHtml } from './html';
import { decodePngBase64 } from './png';
import { captureLabelPng, captureReceiptPng } from './ReceiptPrintHost';
import { labelHtml, type LabelData } from './barcode';
import { transport } from './transport';
import type { PrintMethod, ReceiptData } from './types';

/* Small writes with short pauses so cheap printers' input buffers never overflow. */
const CHUNK_BYTES = 512;
const CHUNK_PAUSE_MS = 20;
const BAND_ROWS = 96;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const arabicError = (message: string) => new Error(message);

export const MSG = {
  capture: 'تعذّر تجهيز صورة الفاتورة للطباعة. أعد المحاولة.',
  lost: 'انقطع الاتصال بالطابعة أثناء الطباعة. تأكد أنها مشغّلة وقريبة ثم أعد المحاولة.',
  system: 'تعذّر فتح نافذة الطباعة.',
  pdf: 'تعذّر إنشاء ملف PDF للفاتورة.',
  share: 'المشاركة غير متاحة على هذا الجهاز.',
  busy: 'الطابعة مشغولة بطباعة أخرى، انتظر قليلًا.',
  noPrinter: 'لم يتم اختيار طابعة بلوتوث بعد.',
  unavailable: 'البلوتوث غير متاح في هذه النسخة من التطبيق.',
  permission: 'يجب السماح للتطبيق باستخدام البلوتوث للاتصال بالطابعة.',
  disabled: 'البلوتوث مُطفأ. شغّله ثم أعد المحاولة.',
  connect: 'تعذّر الاتصال بالطابعة. تأكد أنها مشغّلة وقريبة ومقترنة بالهاتف.',
};

export function connectErrorMessage(r: ConnectResult): string {
  switch (r) {
    case 'unavailable':
      return MSG.unavailable;
    case 'no-permission':
      return MSG.permission;
    case 'disabled':
      return MSG.disabled;
    default:
      return MSG.connect;
  }
}

/** Renders, rasterizes and sends a receipt to an already connected printer. Throws Arabic errors. */
async function printViaBluetooth(capture: () => Promise<string>, address: string, paper: PaperWidth): Promise<void> {
  if (useConnectionStore.getState().printing) throw arabicError(MSG.busy);
  useConnectionStore.setState({ printing: true });
  try {
    let segments: Uint8Array[];
    try {
      const png = await capture();
      segments = buildRasterJob(decodePngBase64(png), { dots: PAPER_DOTS[paper] ?? 384, bandHeight: BAND_ROWS });
    } catch {
      throw arabicError(MSG.capture);
    }

    // The first write tells us if a "connected" socket is actually stale (printer slept):
    // nothing has been printed yet, so reconnecting and retrying is safe.
    try {
      await transport.write(address, ESC_INIT);
    } catch {
      useConnectionStore.setState({ connectedAddress: null });
      await transport.disconnect(address);
      const r = await ensureConnected(address);
      if (r !== 'ok') throw arabicError(connectErrorMessage(r));
      try {
        await transport.write(address, ESC_INIT);
      } catch {
        throw arabicError(MSG.lost);
      }
    }

    try {
      for (const seg of segments) {
        for (const chunk of chunkBytes(seg, CHUNK_BYTES)) {
          await transport.write(address, chunk);
          await sleep(CHUNK_PAUSE_MS);
        }
      }
    } catch {
      useConnectionStore.setState({ connectedAddress: null });
      throw arabicError(MSG.lost);
    }
  } finally {
    useConnectionStore.setState({ printing: false });
  }
}

async function printViaSystem(data: ReceiptData, paper: PaperWidth): Promise<void> {
  try {
    await Print.printAsync({
      html: receiptHtml(data, paper),
      width: PAPER_POINTS[paper],
      height: estimateHeightPt(data, paper),
    });
  } catch {
    throw arabicError(MSG.system);
  }
}

/**
 * Bluetooth printer when one is selected and reachable, otherwise the Android system print
 * dialog (expo-print, HTML). Throws an Error with an Arabic message on failure.
 */
export async function printReceipt(data: ReceiptData): Promise<PrintMethod> {
  const { address, paperWidth } = usePrinterStore.getState();
  if (address && transport.available) {
    const r = await ensureConnected(address);
    if (r === 'ok') {
      await printViaBluetooth(() => captureReceiptPng(data, paperWidth), address, paperWidth);
      return 'bluetooth';
    }
  }
  await printViaSystem(data, paperWidth);
  return 'system';
}

/** Bluetooth only (settings screen test print): connects if needed, never falls back. */
export async function printReceiptBluetooth(data: ReceiptData): Promise<void> {
  const { address, paperWidth } = usePrinterStore.getState();
  if (!address) throw arabicError(MSG.noPrinter);
  const r = await ensureConnected(address, { askEnable: true });
  if (r !== 'ok') throw arabicError(connectErrorMessage(r));
  await printViaBluetooth(() => captureReceiptPng(data, paperWidth), address, paperWidth);
}

/** Uses the label printer when configured, then the invoice printer or system dialog. */
export async function printBarcodeLabel(data: LabelData): Promise<void> {
  const { barcodeAddress, address, paperWidth } = usePrinterStore.getState();
  const target = barcodeAddress || address;
  if (target && transport.available) {
    const result = await ensureConnected(target, { askEnable: true });
    if (result !== 'ok') throw arabicError(connectErrorMessage(result));
    await printViaBluetooth(() => captureLabelPng(data, paperWidth), target, paperWidth);
    return;
  }
  try {
    await Print.printAsync({ html: labelHtml(data, paperWidth), width: PAPER_POINTS[paperWidth], height: 110 });
  } catch {
    throw arabicError(MSG.system);
  }
}

/** Creates a receipt-sized PDF with expo-print and opens the share sheet. */
export async function shareReceiptPdf(data: ReceiptData): Promise<void> {
  const paper = usePrinterStore.getState().paperWidth;
  let uri: string;
  try {
    const res = await Print.printToFileAsync({
      html: receiptHtml(data, paper),
      width: PAPER_POINTS[paper],
      height: estimateHeightPt(data, paper),
    });
    uri = res.uri;
  } catch {
    throw arabicError(MSG.pdf);
  }
  // Give the file a readable name (invoice-12.pdf); keep the original if that fails.
  try {
    const dest = new File(Paths.cache, `invoice-${data.number}.pdf`);
    if (dest.exists) dest.delete();
    await new File(uri).copy(dest);
    uri = dest.uri;
  } catch {
    // keep the generated name
  }
  if (!(await Sharing.isAvailableAsync())) throw arabicError(MSG.share);
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `فاتورة رقم ${data.number}` });
}
