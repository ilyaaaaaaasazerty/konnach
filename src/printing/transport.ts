/**
 * The ONLY file that talks to react-native-bluetooth-classic. Swap the implementation here to
 * change the Bluetooth library; the rest of the printing module only sees `PrinterTransport`.
 *
 * Writes are sent as base64 strings (`encoding: 'base64'`): the library turns them into a
 * Buffer and base64 again, and the native side decodes them straight to byte[] and writes them
 * to the RFCOMM socket, so bytes >= 0x80 are never passed through a text charset.
 */
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { bytesToBase64 } from './escpos';

export type PairedDevice = { name: string; address: string };

export interface PrinterTransport {
  /** False when the native module is missing (not linked / not built into this binary). */
  readonly available: boolean;
  isEnabled(): Promise<boolean>;
  requestEnable(): Promise<boolean>;
  listPaired(): Promise<PairedDevice[]>;
  connect(address: string): Promise<void>;
  disconnect(address: string): Promise<void>;
  isConnected(address: string): Promise<boolean>;
  write(address: string, bytes: Uint8Array): Promise<void>;
  onDisconnected(listener: (address: string) => void): () => void;
  openSettings(): void;
}

/* ---------- defensive import ---------- */

type RNBCModule = {
  isBluetoothEnabled(): Promise<boolean>;
  requestBluetoothEnabled(): Promise<boolean>;
  getBondedDevices(): Promise<{ name: string; address: string; type?: string }[]>;
  connectToDevice(address: string, options?: Record<string, unknown>): Promise<unknown>;
  disconnectFromDevice(address: string): Promise<boolean>;
  isDeviceConnected(address: string): Promise<boolean>;
  writeToDevice(address: string, message: string, encoding?: 'base64'): Promise<boolean>;
  onDeviceDisconnected(listener: (e: { device?: { address?: string } }) => void): { remove(): void };
  openBluetoothSettings(): void;
};

let RNBC: RNBCModule | null = null;
if (Platform.OS === 'android') {
  try {
    // The JS wrapper does not check for the native side; only load it when the module exists.
    if (NativeModules.RNBluetoothClassic) {
      const mod = require('react-native-bluetooth-classic');
      RNBC = (mod?.default ?? mod) as RNBCModule;
    }
  } catch {
    RNBC = null;
  }
}

const CONNECT_TIMEOUT_MS = 12000;

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(`${label} timeout`)), ms);
    p.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e) => {
        clearTimeout(id);
        reject(e);
      },
    );
  });
}

function need(): RNBCModule {
  if (!RNBC) throw new Error('bluetooth module unavailable');
  return RNBC;
}

export const transport: PrinterTransport = {
  available: RNBC !== null,

  async isEnabled() {
    if (!RNBC) return false;
    try {
      return !!(await RNBC.isBluetoothEnabled());
    } catch {
      return false;
    }
  },

  async requestEnable() {
    if (!RNBC) return false;
    try {
      return !!(await RNBC.requestBluetoothEnabled());
    } catch {
      return false;
    }
  },

  async listPaired() {
    const devices = await need().getBondedDevices();
    return (devices ?? [])
      .filter((d) => d && d.address)
      .map((d) => ({ address: String(d.address), name: String(d.name || d.address) }));
  },

  async connect(address) {
    const bt = need();
    // Secure RFCOMM first; some cheap printers only accept an insecure socket.
    try {
      await withTimeout(bt.connectToDevice(address, { connectionType: 'binary', secure: true }), CONNECT_TIMEOUT_MS, 'connect');
    } catch (e) {
      // A timeout means the printer is off or out of range: do not wait a second time.
      if (e instanceof Error && e.message === 'connect timeout') throw e;
      await withTimeout(bt.connectToDevice(address, { connectionType: 'binary', secure: false }), CONNECT_TIMEOUT_MS, 'connect');
    }
  },

  async disconnect(address) {
    if (!RNBC) return;
    try {
      await RNBC.disconnectFromDevice(address);
    } catch {
      // already closed
    }
  },

  async isConnected(address) {
    if (!RNBC) return false;
    try {
      return !!(await RNBC.isDeviceConnected(address));
    } catch {
      return false;
    }
  },

  async write(address, bytes) {
    const ok = await need().writeToDevice(address, bytesToBase64(bytes), 'base64');
    if (ok === false) throw new Error('write failed');
  },

  onDisconnected(listener) {
    if (!RNBC) return () => {};
    try {
      const sub = RNBC.onDeviceDisconnected((e) => listener(e?.device?.address ?? ''));
      return () => sub.remove();
    } catch {
      return () => {};
    }
  },

  openSettings() {
    try {
      RNBC?.openBluetoothSettings();
    } catch {
      // ignore
    }
  },
};

/* ---------- runtime permissions ---------- */

/**
 * Android 12+ (API 31): BLUETOOTH_CONNECT (paired list, connect) and BLUETOOTH_SCAN.
 * Older versions: the Bluetooth permissions are granted at install; location is only needed for
 * discovery, so it is asked for but not required to list paired devices and print.
 */
export async function ensureBluetoothPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const api = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
  try {
    if (api >= 31) {
      const P = PermissionsAndroid.PERMISSIONS;
      const res = await PermissionsAndroid.requestMultiple([P.BLUETOOTH_CONNECT, P.BLUETOOTH_SCAN]);
      return res[P.BLUETOOTH_CONNECT] === PermissionsAndroid.RESULTS.GRANTED;
    }
    const loc = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
    if (!(await PermissionsAndroid.check(loc))) await PermissionsAndroid.request(loc).catch(() => null);
    return true;
  } catch {
    return false;
  }
}

/** Checks without prompting. */
export async function hasBluetoothPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const api = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
  if (api < 31) return true;
  try {
    return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
  } catch {
    return false;
  }
}
