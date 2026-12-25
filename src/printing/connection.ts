import { useEffect } from 'react';
import { create } from 'zustand';
import { usePrinterStore } from '../store/printer';
import { ensureBluetoothPermissions, hasBluetoothPermissions, transport } from './transport';

/** Live (not persisted) Bluetooth connection state. */
type ConnectionState = {
  connectedAddress: string | null;
  connecting: boolean;
  printing: boolean;
};

export const useConnectionStore = create<ConnectionState>()(() => ({
  connectedAddress: null,
  connecting: false,
  printing: false,
}));

let listening = false;
function listenForDisconnects() {
  if (listening || !transport.available) return;
  listening = true;
  transport.onDisconnected((address) => {
    const cur = useConnectionStore.getState().connectedAddress;
    if (!address || address === cur) useConnectionStore.setState({ connectedAddress: null });
  });
}

/** Reads the real socket state of the selected printer. */
export async function refreshConnection(): Promise<boolean> {
  listenForDisconnects();
  const { address } = usePrinterStore.getState();
  if (!address || !transport.available) {
    useConnectionStore.setState({ connectedAddress: null });
    return false;
  }
  if (!(await hasBluetoothPermissions())) {
    useConnectionStore.setState({ connectedAddress: null });
    return false;
  }
  const ok = await transport.isConnected(address);
  useConnectionStore.setState({ connectedAddress: ok ? address : null });
  return ok;
}

export type ConnectResult = 'ok' | 'unavailable' | 'no-permission' | 'disabled' | 'failed';

/** Makes sure the selected printer has an open socket. Never throws. */
export async function ensureConnected(address: string, opts: { askEnable?: boolean } = {}): Promise<ConnectResult> {
  listenForDisconnects();
  if (!transport.available) return 'unavailable';
  if (!(await hasBluetoothPermissions()) && !(await ensureBluetoothPermissions())) return 'no-permission';
  if (!(await transport.isEnabled())) {
    if (!opts.askEnable || !(await transport.requestEnable())) return 'disabled';
  }
  if (await transport.isConnected(address)) {
    useConnectionStore.setState({ connectedAddress: address });
    return 'ok';
  }
  useConnectionStore.setState({ connecting: true });
  try {
    // A socket to a previously selected printer may still be open: close it first.
    const prev = useConnectionStore.getState().connectedAddress;
    if (prev && prev !== address) await transport.disconnect(prev);
    await transport.connect(address);
    useConnectionStore.setState({ connectedAddress: address });
    return 'ok';
  } catch {
    useConnectionStore.setState({ connectedAddress: null });
    return 'failed';
  } finally {
    useConnectionStore.setState({ connecting: false });
  }
}

export async function disconnectPrinter(): Promise<void> {
  const cur = useConnectionStore.getState().connectedAddress ?? usePrinterStore.getState().address;
  if (cur) await transport.disconnect(cur);
  useConnectionStore.setState({ connectedAddress: null });
}

/** `{ configured, connected, name }` for the selected printer. */
export function usePrinterStatus(): { configured: boolean; connected: boolean; name?: string } {
  const address = usePrinterStore((s) => s.address);
  const name = usePrinterStore((s) => s.name);
  const connectedAddress = useConnectionStore((s) => s.connectedAddress);

  useEffect(() => {
    refreshConnection().catch(() => {});
  }, [address]);

  return {
    configured: !!address,
    connected: !!address && connectedAddress === address,
    name: name ?? undefined,
  };
}
