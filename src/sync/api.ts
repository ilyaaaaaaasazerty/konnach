/**
 * HTTP client for the website (Medusa backend). The only network code of the app.
 * Every error thrown from here is a `WebsiteError` with an Arabic message for the owner.
 */

export class WebsiteError extends Error {
  constructor(
    message: string,
    public status: number = 0,
    public code?: string,
  ) {
    super(message);
  }
}

export const MSG = {
  offline: 'تعذر الاتصال بالموقع. تأكد أن الحاسوب يعمل وأن الهاتف على نفس شبكة الواي فاي.',
  timeout: 'انتهت مهلة الاتصال بالموقع. حاول مرة أخرى.',
  auth: 'انتهت صلاحية الربط. افصل الموقع ثم اربطه من جديد.',
  login: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  notSupported: 'الخادم لا يدعم ربط التطبيق. تأكد من العنوان ومن تحديث الموقع.',
  badUrl: 'عنوان الخادم غير صالح. مثال: http://192.168.1.20:9000',
  category: 'الفئة لم تُرسل إلى الموقع بعد. ستتم إعادة المحاولة.',
  upload: 'تعذر رفع الصورة إلى الموقع.',
  server: (status: number) => `رفض الموقع الطلب (رمز ${status}).`,
};

/**
 * "192.168.1.20" -> "http://192.168.1.20:9000"; keeps an explicit protocol/port, drops any path.
 * Returns null when it cannot be understood.
 */
export function normalizeServerUrl(input: string): string | null {
  let s = input.trim().replace(/\s+/g, '');
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  const m = s.match(/^(https?):\/\/([^/:?#]+)(?::(\d{1,5}))?/i);
  if (!m) return null;
  const protocol = m[1].toLowerCase();
  const host = m[2].toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(host)) return null;
  const port = m[3] ?? (protocol === 'http' ? '9000' : '');
  return `${protocol}://${host}${port ? `:${port}` : ''}`;
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  form?: FormData;
  /** Secret API key (HTTP Basic, as Medusa expects) or a user JWT (Bearer). */
  apiKey?: string;
  bearer?: string;
  timeoutMs?: number;
};

export async function request<T>(base: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, form, apiKey, bearer, timeoutMs = 15000 } = opts;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (apiKey) headers.Authorization = `Basic ${apiKey}`;
  else if (bearer) headers.Authorization = `Bearer ${bearer}`;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal: controller.signal,
    });
  } catch {
    throw new WebsiteError(timedOut ? MSG.timeout : MSG.offline);
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text().catch(() => '');
  let json: any = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }

  if (!res.ok) {
    const serverMsg: string = typeof json?.message === 'string' ? json.message : '';
    if (res.status === 401) throw new WebsiteError(MSG.auth, 401);
    if (res.status === 404) throw new WebsiteError(MSG.notSupported, 404);
    if (serverMsg.startsWith('category_not_linked')) {
      throw new WebsiteError(MSG.category, res.status, 'category_not_linked');
    }
    throw new WebsiteError(MSG.server(res.status), res.status);
  }
  return json as T;
}

/* ------------------------------------------------------------- linking */

/** Logs in with the admin email/password, creates a secret API key for this phone and checks it. */
export async function createPhoneKey(
  base: string,
  email: string,
  password: string,
): Promise<{ token: string; id: string }> {
  let jwt: string;
  try {
    const res = await request<{ token?: string }>(base, '/auth/user/emailpass', {
      method: 'POST',
      body: { email, password },
    });
    if (!res?.token) throw new WebsiteError(MSG.login, 401);
    jwt = res.token;
  } catch (e) {
    if (e instanceof WebsiteError && (e.status === 401 || e.status === 400)) {
      throw new WebsiteError(MSG.login, 401);
    }
    throw e;
  }

  const { api_key } = await request<{ api_key: { id: string; token: string } }>(base, '/admin/api-keys', {
    method: 'POST',
    bearer: jwt,
    body: { title: `تطبيق دفتري (هاتف) ${new Date().toISOString().slice(0, 10)}`, type: 'secret' },
  });
  if (!api_key?.token?.startsWith('sk_')) throw new WebsiteError(MSG.notSupported);

  // Makes sure the backend has the app routes and that the key works.
  await request(base, '/admin/konnach', { apiKey: api_key.token });
  return { token: api_key.token, id: api_key.id };
}

/** Best effort: the key revokes itself so it stops working on the server. */
export async function revokeKey(base: string, apiKey: string, keyId: string): Promise<void> {
  await request(base, `/admin/api-keys/${encodeURIComponent(keyId)}/revoke`, {
    method: 'POST',
    apiKey,
    body: {},
    timeoutMs: 6000,
  });
}

/* ------------------------------------------------------------- catalog */

export type RemoteCategory = {
  id: string;
  name: string;
  handle: string;
  image_url: string | null;
  konnach_id: string | null;
};

export type RemoteProduct = {
  id: string;
  title: string;
  handle: string;
  description: string | null;
  status: string;
  images: string[];
  price: number | null;
  barcode: string | null;
  variant_count: number;
  category_id: string | null;
  konnach_id: string | null;
};

export function fetchCatalog(base: string, apiKey: string) {
  return request<{ categories: RemoteCategory[]; products: RemoteProduct[] }>(base, '/admin/konnach/catalog', {
    apiKey,
    timeoutMs: 30000,
  });
}

export function pushCategory(
  base: string,
  apiKey: string,
  id: string,
  body: { name: string; image_url: string | null; website_id?: string },
) {
  return request<{ category: { id: string } }>(base, `/admin/konnach/categories/${encodeURIComponent(id)}`, {
    method: 'POST',
    apiKey,
    body,
  });
}

export function pushProduct(
  base: string,
  apiKey: string,
  id: string,
  body: {
    title: string;
    description: string | null;
    price: number;
    barcode: string | null;
    images: string[];
    category_id: string | null;
    visible: boolean;
    website_id?: string;
  },
) {
  return request<{ product: { id: string }; barcode_conflict?: boolean }>(
    base,
    `/admin/konnach/products/${encodeURIComponent(id)}`,
    { method: 'POST', apiKey, body, timeoutMs: 30000 },
  );
}

export function deleteRemote(base: string, apiKey: string, kind: 'products' | 'categories', id: string) {
  return request(base, `/admin/konnach/${kind}/${encodeURIComponent(id)}`, { method: 'DELETE', apiKey });
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** Uploads one local picture through Medusa's standard upload route; returns its public URL. */
export async function uploadImage(base: string, apiKey: string, localUri: string): Promise<string> {
  const clean = localUri.split('?')[0];
  const ext = (clean.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'jpg').toLowerCase();
  const name = clean.split('/').pop() || `image.${ext}`;
  const form = new FormData();
  // React Native's FormData accepts { uri, name, type } file parts.
  form.append('files', { uri: localUri, name, type: MIME[ext] ?? 'image/jpeg' } as unknown as Blob);
  let res: { files?: { url: string }[] };
  try {
    res = await request(base, '/admin/uploads', { method: 'POST', apiKey, form, timeoutMs: 60000 });
  } catch (e) {
    if (e instanceof WebsiteError && (e.status === 401 || e.status === 0)) throw e;
    throw new WebsiteError(MSG.upload, e instanceof WebsiteError ? e.status : 0);
  }
  const url = res?.files?.[0]?.url;
  if (!url) throw new WebsiteError(MSG.upload);
  return url;
}
