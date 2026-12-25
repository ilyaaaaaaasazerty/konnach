import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useInventoryStore, type Category, type Product } from '../store/inventory';
import { useWebsiteStore, WEBSITE_KEY_STORE, type ItemSync } from '../store/website';
import { uid } from '../utils/format';
import {
  MSG,
  WebsiteError,
  createPhoneKey,
  deleteRemote,
  fetchCatalog,
  normalizeServerUrl,
  pushCategory,
  pushProduct,
  revokeKey,
  uploadImage,
} from './api';

/* ------------------------------------------------------------ helpers */

const isRemoteUri = (uri: string) => /^https?:\/\//i.test(uri);
const errorText = (e: unknown) => (e instanceof WebsiteError ? e.message : MSG.offline);

let keyCache: string | null | undefined;

async function getKey(): Promise<string | null> {
  if (keyCache !== undefined) return keyCache;
  try {
    keyCache = await SecureStore.getItemAsync(WEBSITE_KEY_STORE);
  } catch {
    keyCache = null;
  }
  return keyCache;
}

/** A product goes to the website once it is shown there; after that it is kept up to date (hidden = draft). */
function productWanted(p: Product, st: ItemSync | undefined) {
  return p.showOnWebsite || !!st?.remoteId;
}

/** A category goes to the website when it is already there or used by a product that goes there. */
function categoryWanted(c: Category, st: ItemSync | undefined, products: Product[], pstate: Record<string, ItemSync>) {
  if (st?.remoteId) return true;
  return products.some((p) => p.categoryId === c.id && productWanted(p, pstate[p.id]));
}

const isPending = (updatedAt: number, st: ItemSync | undefined) => st?.synced !== updatedAt;

export type SyncCounts = { pending: number; failed: number; online: number };

/** Pending / failed / published counts for the settings screen. Pure: use inside useMemo. */
export function computeSyncCounts(
  inv: { products: Product[]; categories: Category[] },
  web: { products: Record<string, ItemSync>; categories: Record<string, ItemSync> },
): SyncCounts {
  let pending = 0;
  let failed = 0;
  let online = 0;
  const liveP = new Set(inv.products.map((p) => p.id));
  const liveC = new Set(inv.categories.map((c) => c.id));
  for (const p of inv.products) {
    const st = web.products[p.id];
    if (p.showOnWebsite && st?.remoteId && !isPending(p.updatedAt, st)) online++;
    if (st?.error) failed++;
    else if (productWanted(p, st) && isPending(p.updatedAt, st)) pending++;
  }
  for (const c of inv.categories) {
    const st = web.categories[c.id];
    if (st?.error) failed++;
    else if (categoryWanted(c, st, inv.products, web.products) && isPending(c.updatedAt, st)) pending++;
  }
  // Deleted on the phone, still to be removed from the website.
  for (const [id, st] of Object.entries(web.products)) if (!liveP.has(id) && st.remoteId) st.error ? failed++ : pending++;
  for (const [id, st] of Object.entries(web.categories)) if (!liveC.has(id) && st.remoteId) st.error ? failed++ : pending++;
  return { pending, failed, online };
}

/* -------------------------------------------------------------- push */

async function resolveImage(base: string, key: string, uri: string): Promise<string> {
  const known = useWebsiteStore.getState().uploads[uri];
  if (known) return known;
  if (isRemoteUri(uri)) return uri;
  const url = await uploadImage(base, key, uri);
  useWebsiteStore.getState().setUpload(uri, url);
  return url;
}

let running: Promise<{ pushed: number; failed: number }> | null = null;
let again = false;

async function runSync(): Promise<{ pushed: number; failed: number }> {
  const web = useWebsiteStore.getState();
  if (!web.linked || !web.serverUrl) return { pushed: 0, failed: 0 };
  const key = await getKey();
  if (!key) {
    web.update({ lastError: MSG.auth });
    return { pushed: 0, failed: 0 };
  }
  const base = web.serverUrl;
  let pushed = 0;
  let failed = 0;
  let lastError: string | null = null;
  let authLost = false;

  const fail = (kind: 'products' | 'categories', id: string, e: unknown) => {
    failed++;
    lastError = errorText(e);
    if (e instanceof WebsiteError && e.status === 401) authLost = true;
    useWebsiteStore.getState().setItem(kind, id, { error: lastError });
  };
  // Offline / auth errors affect every item: stop after the first one instead of waiting on each.
  const fatal = (e: unknown) => e instanceof WebsiteError && (e.status === 0 || e.status === 401);

  useWebsiteStore.getState().update({ syncing: true });
  try {
    const inv = useInventoryStore.getState();

    // 1. Categories (products reference them).
    for (const c of inv.categories) {
      const st = useWebsiteStore.getState().categories[c.id];
      if (!categoryWanted(c, st, inv.products, useWebsiteStore.getState().products)) continue;
      if (!isPending(c.updatedAt, st)) continue;
      try {
        const image = c.imageUri ? await resolveImage(base, key, c.imageUri) : null;
        const res = await pushCategory(base, key, c.id, {
          name: c.name,
          image_url: image,
          ...(st?.remoteId ? { website_id: st.remoteId } : {}),
        });
        useWebsiteStore.getState().setItem('categories', c.id, {
          remoteId: res.category.id,
          synced: c.updatedAt,
          error: undefined,
        });
        pushed++;
      } catch (e) {
        fail('categories', c.id, e);
        if (fatal(e)) return { pushed, failed };
      }
    }

    // 2. Products.
    for (const p of inv.products) {
      const st = useWebsiteStore.getState().products[p.id];
      if (!productWanted(p, st) || !isPending(p.updatedAt, st)) continue;
      try {
        const images: string[] = [];
        for (const uri of p.images ?? []) images.push(await resolveImage(base, key, uri));
        const categoryId = p.categoryId && inv.categories.some((c) => c.id === p.categoryId) ? p.categoryId : null;
        const res = await pushProduct(base, key, p.id, {
          title: p.name,
          description: p.description?.trim() || null,
          price: Math.max(0, Number(p.salePrice) || 0),
          barcode: p.barcode?.trim() || null,
          images,
          category_id: categoryId,
          visible: !!p.showOnWebsite,
          ...(st?.remoteId ? { website_id: st.remoteId } : {}),
        });
        useWebsiteStore.getState().setItem('products', p.id, {
          remoteId: res.product.id,
          synced: p.updatedAt,
          error: undefined,
        });
        pushed++;
      } catch (e) {
        fail('products', p.id, e);
        if (fatal(e)) return { pushed, failed };
      }
    }

    // 3. Deleted on the phone -> delete on the website (products first, then categories).
    const liveP = new Set(useInventoryStore.getState().products.map((p) => p.id));
    for (const [id, st] of Object.entries(useWebsiteStore.getState().products)) {
      if (liveP.has(id)) continue;
      if (!st.remoteId) {
        useWebsiteStore.getState().setItem('products', id, null);
        continue;
      }
      try {
        await deleteRemote(base, key, 'products', id);
        useWebsiteStore.getState().setItem('products', id, null);
        pushed++;
      } catch (e) {
        fail('products', id, e);
        if (fatal(e)) return { pushed, failed };
      }
    }
    const liveC = new Set(useInventoryStore.getState().categories.map((c) => c.id));
    for (const [id, st] of Object.entries(useWebsiteStore.getState().categories)) {
      if (liveC.has(id)) continue;
      if (!st.remoteId) {
        useWebsiteStore.getState().setItem('categories', id, null);
        continue;
      }
      try {
        await deleteRemote(base, key, 'categories', id);
        useWebsiteStore.getState().setItem('categories', id, null);
        pushed++;
      } catch (e) {
        fail('categories', id, e);
        if (fatal(e)) return { pushed, failed };
      }
    }
    return { pushed, failed };
  } finally {
    useWebsiteStore.getState().update({
      syncing: false,
      lastError: authLost ? MSG.auth : lastError,
      ...(failed === 0 ? { lastSyncAt: Date.now() } : null),
    });
  }
}

/** Pushes every pending change now. Never throws; resolves with what was done. */
export function syncNow(): Promise<{ pushed: number; failed: number }> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let total = { pushed: 0, failed: 0 };
    try {
      do {
        again = false;
        const r = await runSync();
        total = { pushed: total.pushed + r.pushed, failed: r.failed };
      } while (again);
    } catch (e) {
      useWebsiteStore.getState().update({ syncing: false, lastError: errorText(e) });
    } finally {
      running = null;
    }
    return total;
  })();
  return running;
}

/* -------------------------------------------------------- auto sync */

const DEBOUNCE_MS = 2500;

function whenHydrated(cb: () => void): () => void {
  const inv = useInventoryStore.persist;
  const web = useWebsiteStore.persist;
  let done = false;
  const check = () => {
    if (done || !inv.hasHydrated() || !web.hasHydrated()) return;
    done = true;
    cb();
  };
  const u1 = inv.onFinishHydration(check);
  const u2 = web.onFinishHydration(check);
  check();
  return () => {
    u1();
    u2();
  };
}

/** Called once from App.tsx. Pushes changes (debounced) while a website is linked. Returns unsubscribe. */
export function startAutoSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let ready = false;
  const schedule = (delay = DEBOUNCE_MS) => {
    if (!ready || !useWebsiteStore.getState().linked) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      syncNow().catch(() => {});
    }, delay);
  };

  const unsubInv = useInventoryStore.subscribe((s, prev) => {
    if (s.products !== prev.products || s.categories !== prev.categories) schedule();
  });
  const unsubWeb = useWebsiteStore.subscribe((s, prev) => {
    if (s.linked && !prev.linked) schedule(500);
  });
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') schedule(1000);
  });
  const unsubHydration = whenHydrated(() => {
    ready = true;
    schedule(1500); // retry anything left pending at the last run
  });

  return () => {
    if (timer) clearTimeout(timer);
    unsubInv();
    unsubWeb();
    appState.remove();
    unsubHydration();
  };
}

/* ------------------------------------------------------ link / unlink */

/** Logs in, creates this phone's secret API key and stores it. The password is never stored. */
export async function linkWebsite(serverInput: string, email: string, password: string): Promise<void> {
  const base = normalizeServerUrl(serverInput);
  if (!base) throw new WebsiteError(MSG.badUrl);
  const { token, id } = await createPhoneKey(base, email.trim(), password);
  await SecureStore.setItemAsync(WEBSITE_KEY_STORE, token);
  keyCache = token;
  const prev = useWebsiteStore.getState();
  const sameServer = prev.serverUrl === base;
  prev.update({
    serverUrl: base,
    email: email.trim(),
    keyId: id,
    linked: true,
    linkedAt: Date.now(),
    lastError: null,
    // Another server: what was synced before means nothing there.
    ...(sameServer ? null : { products: {}, categories: {}, uploads: {}, lastSyncAt: null }),
  });
}

/** Forgets the key (and revokes it on the server when reachable). Website products stay as they are. */
export async function unlinkWebsite(): Promise<void> {
  const web = useWebsiteStore.getState();
  const key = await getKey();
  if (key && web.keyId && web.serverUrl) {
    await revokeKey(web.serverUrl, key, web.keyId).catch(() => {});
  }
  await SecureStore.deleteItemAsync(WEBSITE_KEY_STORE).catch(() => {});
  keyCache = null;
  // Per-item state is kept: relinking to the same server continues where it stopped.
  useWebsiteStore.getState().update({ linked: false, keyId: null, linkedAt: null, lastError: null });
}

/* ------------------------------------------------------------ import */

/** The PC serves uploads as http://localhost:9000/static/...: the phone must use the PC's address. */
function phoneUrl(url: string, base: string): string {
  return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/i, base);
}

/** Pulls website products/categories that are not linked yet into the app. Returns the number of products added. */
export async function importFromWebsite(): Promise<number> {
  const web = useWebsiteStore.getState();
  if (!web.linked || !web.serverUrl) throw new WebsiteError(MSG.auth, 401);
  const key = await getKey();
  if (!key) throw new WebsiteError(MSG.auth, 401);
  const base = web.serverUrl;

  web.update({ syncing: true });
  let catalog: Awaited<ReturnType<typeof fetchCatalog>>;
  try {
    catalog = await fetchCatalog(base, key);
  } finally {
    useWebsiteStore.getState().update({ syncing: false });
  }

  const inv = useInventoryStore.getState();
  const state = useWebsiteStore.getState();
  const localCatIds = new Set(inv.categories.map((c) => c.id));
  const localProdIds = new Set(inv.products.map((p) => p.id));
  const knownRemoteCats = new Map<string, string>(); // remote id -> local id
  for (const [localId, st] of Object.entries(state.categories)) {
    if (st.remoteId && localCatIds.has(localId)) knownRemoteCats.set(st.remoteId, localId);
  }
  const knownRemoteProds = new Set(
    Object.entries(state.products)
      .filter(([localId, st]) => st.remoteId && localProdIds.has(localId))
      .map(([, st]) => st.remoteId!),
  );

  const now = Date.now();
  const mapImage = (url: string) => {
    const local = phoneUrl(url, base);
    if (local !== url) state.setUpload(local, url); // pushed back with the website's own URL
    return local;
  };

  const newCategories: Category[] = [];
  for (const rc of catalog.categories) {
    // Linked to an item that still exists here, or already known: nothing to import.
    if (rc.konnach_id && localCatIds.has(rc.konnach_id)) {
      knownRemoteCats.set(rc.id, rc.konnach_id);
      continue;
    }
    if (knownRemoteCats.has(rc.id)) continue;
    const id = uid();
    newCategories.push({
      id,
      name: rc.name,
      imageUri: rc.image_url ? mapImage(rc.image_url) : undefined,
      createdAt: now,
      updatedAt: now,
    });
    knownRemoteCats.set(rc.id, id);
    state.setItem('categories', id, { remoteId: rc.id });
  }

  const newProducts: Product[] = [];
  for (const rp of catalog.products) {
    if (rp.konnach_id && localProdIds.has(rp.konnach_id)) continue;
    if (knownRemoteProds.has(rp.id)) continue;
    const id = uid();
    newProducts.push({
      id,
      name: rp.title,
      salePrice: rp.price ?? 0,
      costPrice: 0,
      quantity: 0,
      createdAt: now,
      updatedAt: now,
      description: rp.description?.trim() || undefined,
      categoryId: rp.category_id ? knownRemoteCats.get(rp.category_id) : undefined,
      images: rp.images.map(mapImage),
      barcode: rp.barcode?.trim() || undefined,
      showOnWebsite: rp.status === 'published',
    });
    // Linked on the next push (website_id binds the existing website product to this app id).
    state.setItem('products', id, { remoteId: rp.id });
  }

  if (newCategories.length || newProducts.length) {
    useInventoryStore.getState().importCatalog({ categories: newCategories, products: newProducts });
    syncNow().catch(() => {});
  }
  return newProducts.length;
}
