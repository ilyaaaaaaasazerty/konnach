/**
 * Talking to any OpenAI-compatible provider (default: Groq).
 *   POST {baseUrl}/chat/completions, POST {baseUrl}/audio/transcriptions, GET {baseUrl}/models
 * Every error thrown from here is an `AssistantError` with an Arabic message.
 * The API key lives in expo-secure-store only.
 */

import * as SecureStore from 'expo-secure-store';
import { useAssistantStore } from '../store/assistant';
import { balanceOf, totalsInRange, useCashStore } from '../store/cash';
import { contactSummaries, creditTotals, useCreditStore } from '../store/credit';
import { useInventoryStore } from '../store/inventory';
import { invoiceStats, useInvoiceStore } from '../store/invoices';
import { useSettingsStore } from '../store/settings';
import { endOfDay, startOfDay } from '../utils/format';
import { matchProducts, resolveActionRefs } from './engine';
import { normalizeKey, phraseSimilarity } from './normalize';
import { parseReply } from './parse';
import { buildSystemPrompt, PromptContext, PromptProduct } from './prompt';
import type { AssistantErrorCode, ChatMessage, ProposedAction } from './types';

/* ------------------------------------------------------------------ errors */

export const ASSISTANT_MSG: Record<AssistantErrorCode, string> = {
  no_key: 'أضف مفتاح API في إعدادات المساعد أولاً.',
  offline: 'تعذر الاتصال بالمزود. تأكد من الإنترنت ثم حاول مرة أخرى.',
  auth: 'مفتاح API غير صحيح أو منتهي الصلاحية. راجعه في إعدادات المساعد.',
  rate_limit: 'تم تجاوز حد الاستعمال عند المزود. انتظر قليلاً ثم حاول مرة أخرى.',
  provider: 'حدث خطأ عند المزود. حاول مرة أخرى.',
  bad_reply: 'لم أفهم رد النموذج. أعد صياغة طلبك أو حاول مرة أخرى.',
};

export class AssistantError extends Error {
  code: AssistantErrorCode;
  /** Raw provider detail (English, for debugging only; never shown as the message). */
  detail?: string;
  status?: number;
  constructor(code: AssistantErrorCode, message?: string, extra?: { detail?: string; status?: number }) {
    super(message ?? ASSISTANT_MSG[code]);
    this.name = 'AssistantError';
    this.code = code;
    this.detail = extra?.detail;
    this.status = extra?.status;
  }
}

/* ------------------------------------------------------------------ API key */

const KEY_STORE = 'daftari.assistant.apikey';
let keyCache: string | null | undefined;

async function getKey(): Promise<string | null> {
  if (keyCache !== undefined) return keyCache;
  try {
    keyCache = (await SecureStore.getItemAsync(KEY_STORE)) || null;
  } catch {
    keyCache = null;
  }
  return keyCache;
}

/** Saves (or with null / empty, removes) the API key in secure storage. */
export async function setApiKey(key: string | null): Promise<void> {
  const clean = (key ?? '').replace(/^\s*Bearer\s+/i, '').replace(/\s+/g, '');
  try {
    if (clean) await SecureStore.setItemAsync(KEY_STORE, clean);
    else await SecureStore.deleteItemAsync(KEY_STORE);
    keyCache = clean || null;
  } catch {
    keyCache = undefined;
    throw new AssistantError('provider', 'تعذر حفظ المفتاح على هذا الهاتف.');
  }
}

export async function hasApiKey(): Promise<boolean> {
  return !!(await getKey());
}

async function requireKey(): Promise<string> {
  const k = await getKey();
  if (!k) throw new AssistantError('no_key');
  return k;
}

/* ------------------------------------------------------------------ HTTP */

/** "api.groq.com/openai/v1/" -> "https://api.groq.com/openai/v1". Null when unusable. */
export function normalizeBaseUrl(input: string): string | null {
  let s = (input ?? '').trim().replace(/\s+/g, '');
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  s = s.replace(/[?#].*$/, '').replace(/\/+$/, '');
  s = s.replace(/\/(chat\/completions|audio\/transcriptions|models)$/i, '');
  return /^https?:\/\/[^/\s]+/i.test(s) ? s : null;
}

function baseUrl(): string {
  const b = normalizeBaseUrl(useAssistantStore.getState().baseUrl);
  if (!b) throw new AssistantError('provider', 'عنوان المزود غير صالح. راجعه في إعدادات المساعد.');
  return b;
}

type HttpResult = { status: number; json: any; text: string };

async function http(
  path: string,
  key: string,
  opts: { method?: 'GET' | 'POST'; json?: unknown; form?: FormData; timeoutMs?: number } = {},
): Promise<HttpResult> {
  const url = `${baseUrl()}${path}`;
  const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${key}` };
  // multipart: let fetch set the Content-Type with its boundary
  if (opts.json !== undefined) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? 45000);
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.form ?? (opts.json === undefined ? undefined : JSON.stringify(opts.json)),
      signal: controller.signal,
    });
  } catch {
    throw new AssistantError(
      'offline',
      timedOut ? 'انتهت مهلة الاتصال بالمزود. حاول مرة أخرى.' : ASSISTANT_MSG.offline,
    );
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text().catch(() => '');
  let json: any;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: res.status, json, text };
}

function errorDetail(r: HttpResult): { message: string; code: string } {
  const e = r.json?.error;
  const message =
    (typeof e?.message === 'string' && e.message) ||
    (typeof e === 'string' && e) ||
    (typeof r.json?.message === 'string' && r.json.message) ||
    (typeof r.json?.detail === 'string' && r.json.detail) ||
    r.text.slice(0, 300);
  const code = String(e?.code ?? e?.type ?? r.json?.code ?? '');
  return { message, code };
}

/** Maps a non-2xx response to an AssistantError. */
function httpError(r: HttpResult, what: 'chat' | 'stt' | 'models', model?: string): AssistantError {
  const { message, code } = errorDetail(r);
  const extra = { detail: `${r.status} ${code} ${message}`.trim(), status: r.status };
  const m = `${code} ${message}`.toLowerCase();
  if (r.status === 401 || r.status === 403 || /invalid.?api.?key|unauthori[sz]ed|incorrect api key/.test(m)) {
    return new AssistantError('auth', undefined, extra);
  }
  if (r.status === 429 || /rate.?limit|quota/.test(m)) return new AssistantError('rate_limit', undefined, extra);
  if (
    model &&
    (/model_not_found|model_decommissioned/.test(m) ||
      (/model/.test(m) && /not found|does not exist|decommissioned|not supported|no longer|unknown/.test(m)) ||
      (r.status === 404 && what !== 'models'))
  ) {
    return new AssistantError(
      'provider',
      `النموذج «${model}» غير متوفر عند المزود. اختر نموذجاً آخر من إعدادات المساعد.`,
      extra,
    );
  }
  if (r.status === 413 || /too large|too long|maximum.*(size|length)|context_length/.test(m)) {
    return new AssistantError(
      'provider',
      what === 'stt' ? 'التسجيل طويل أو كبير جداً. سجّل رسالة أقصر.' : 'الطلب طويل جداً. امسح المحادثة أو اختصر الطلب.',
      extra,
    );
  }
  if (what === 'stt' && /file|audio|format|decode/.test(m) && r.status === 400) {
    return new AssistantError('provider', 'لم يقبل المزود ملف الصوت. حاول التسجيل مرة أخرى.', extra);
  }
  if (r.status === 404 && what === 'models') {
    return new AssistantError('provider', 'هذا المزود لا يعرض قائمة النماذج. اكتب اسم النموذج يدوياً.', extra);
  }
  if (r.status >= 500) {
    return new AssistantError('provider', `المزود غير متاح حالياً (رمز ${r.status}). حاول بعد قليل.`, extra);
  }
  return new AssistantError('provider', `رفض المزود الطلب (رمز ${r.status}).`, extra);
}

/** True when a 400 complains about one of our optional parameters, so it can be dropped and retried. */
function rejectsParam(r: HttpResult, param: string): boolean {
  if (r.status !== 400 && r.status !== 422) return false;
  const { message, code } = errorDetail(r);
  return `${code} ${message}`.toLowerCase().includes(param);
}

/* ------------------------------------------------------------------ models */

const SPEECH_RE = /whisper|transcri|speech-to|stt|asr|audio/i;
const NOT_CHAT_RE = /whisper|transcri|tts|text-to-speech|embed|guard|moderation|rerank|dall-e|image|playai|orpheus|asr/i;
/** Helpers for the settings pickers. */
export const isSpeechModelId = (id: string) => SPEECH_RE.test(id) && !/tts|text-to-speech/i.test(id);
export const isChatModelId = (id: string) => !NOT_CHAT_RE.test(id);

/** Model ids offered by the provider, sorted. Accepts the usual list shapes; inactive ones are skipped. */
export async function listModels(): Promise<string[]> {
  const key = await requireKey();
  const r = await http('/models', key, { timeoutMs: 20000 });
  if (r.status < 200 || r.status >= 300) throw httpError(r, 'models');
  return parseModelList(r.json);
}

export function parseModelList(json: any): string[] {
  const list: unknown[] = Array.isArray(json)
    ? json
    : Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.models)
        ? json.models
        : Array.isArray(json?.data?.models)
          ? json.data.models
          : [];
  const ids = new Set<string>();
  for (const m of list) {
    if (typeof m === 'string') {
      if (m.trim()) ids.add(m.trim());
      continue;
    }
    if (!m || typeof m !== 'object') continue;
    const o = m as Record<string, unknown>;
    if (o.active === false || o.deprecated === true) continue;
    const id = o.id ?? o.name ?? o.model;
    if (typeof id === 'string' && id.trim()) ids.add(id.trim().replace(/^models\//, ''));
  }
  return [...ids].sort((a, b) => a.localeCompare(b));
}

/** Checks the key, the base URL and that the chosen models exist. Throws AssistantError. */
export async function testConnection(): Promise<void> {
  const key = await requireKey();
  const { chatModel, sttModel } = useAssistantStore.getState();
  const r = await http('/models', key, { timeoutMs: 20000 });
  if (r.status >= 200 && r.status < 300) {
    const ids = parseModelList(r.json);
    if (!ids.length) return; // nothing listed (proxy): cannot check further
    if (chatModel.trim() && !ids.includes(chatModel.trim())) {
      throw new AssistantError('provider', `الاتصال يعمل، لكن نموذج المحادثة «${chatModel}» غير موجود عند هذا المزود.`);
    }
    if (sttModel.trim() && !ids.includes(sttModel.trim())) {
      throw new AssistantError('provider', `الاتصال يعمل، لكن نموذج الصوت «${sttModel}» غير موجود عند هذا المزود.`);
    }
    return;
  }
  if (r.status !== 404) throw httpError(r, 'models');
  // no model list on this provider: a tiny chat request instead
  await complete(key, [{ role: 'user', content: 'Reply with {"reply":"ok","actions":[]}' }]);
}

/* ------------------------------------------------------------------ chat */

type WireMessage = { role: 'system' | 'user' | 'assistant'; content: string };

function messageContent(json: any): string {
  const c = json?.choices?.[0]?.message?.content ?? json?.choices?.[0]?.text;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((p) => (typeof p === 'string' ? p : typeof p?.text === 'string' ? p.text : '')).join('');
  return '';
}

/**
 * One chat completion. Asks for JSON mode and drops optional parameters the provider rejects.
 * Groq's "json_validate_failed" returns the failed generation, which the tolerant parser can still read.
 */
async function complete(key: string, messages: WireMessage[]): Promise<string> {
  const model = useAssistantStore.getState().chatModel.trim();
  if (!model) throw new AssistantError('provider', 'اختر نموذج المحادثة في إعدادات المساعد.');
  const optional: Record<string, unknown> = { response_format: { type: 'json_object' }, temperature: 0.2 };
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await http('/chat/completions', key, {
      method: 'POST',
      json: { model, messages, ...optional },
      timeoutMs: 60000,
    });
    if (r.status >= 200 && r.status < 300) return messageContent(r.json);
    const { code } = errorDetail(r);
    const failed = r.json?.error?.failed_generation;
    if (code === 'json_validate_failed' && typeof failed === 'string' && failed.trim()) return failed;
    const dropped = Object.keys(optional).find((p) => rejectsParam(r, p));
    if (dropped) {
      delete optional[dropped];
      continue;
    }
    if (code === 'json_validate_failed') return ''; // malformed: the caller retries once
    throw httpError(r, 'chat', model);
  }
  throw new AssistantError('provider');
}

const MAX_PROMPT_PRODUCTS = 250;
const MAX_LISTED_PRODUCTS = 150;
const MAX_PROMPT_CUSTOMERS = 200;
const TAIL = 8;

function bestSellerIds(days = 90): string[] {
  const since = Date.now() - days * 86400000;
  const count = new Map<string, number>();
  for (const m of useInventoryStore.getState().movements) {
    if (m.type !== 'sale' || m.date < since) continue;
    count.set(m.productId, (count.get(m.productId) ?? 0) + m.quantity);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

function gatherContext(userText: string): PromptContext {
  const inv = useInventoryStore.getState();
  const assistant = useAssistantStore.getState();
  const credit = useCreditStore.getState();
  const cash = useCashStore.getState();
  const settings = useSettingsStore.getState();
  const now = Date.now();

  // catalog: everything when small, otherwise what resembles the request + recent history + best sellers
  let chosen = inv.products;
  if (inv.products.length > MAX_PROMPT_PRODUCTS) {
    const ids = new Set<string>();
    const recentText = assistant.messages
      .slice(-4)
      .filter((m) => m.role === 'user')
      .map((m) => m.text)
      .join(' ');
    for (const m of matchProducts(userText, 60)) ids.add(m.productId);
    for (const m of matchProducts(recentText, 20)) ids.add(m.productId);
    for (const id of bestSellerIds()) {
      if (ids.size >= MAX_LISTED_PRODUCTS) break;
      ids.add(id);
    }
    chosen = inv.products.filter((p) => ids.has(p.id));
  }
  const catName = new Map(inv.categories.map((c) => [c.id, c.name]));
  const products: PromptProduct[] = chosen.map((p) => ({
    id: p.id,
    name: p.name,
    spoken: assistant.spokenNames[p.id] ?? [],
    salePrice: p.salePrice,
    costPrice: p.costPrice,
    quantity: p.quantity,
    unit: p.unit,
    category: p.categoryId ? catName.get(p.categoryId) : undefined,
  }));

  const sums = contactSummaries(credit.contacts, credit.transactions);
  let customers = credit.contacts.filter((c) => c.kind === 'customer');
  const customerCount = customers.length;
  if (customers.length > MAX_PROMPT_CUSTOMERS) {
    const said = customers.filter((c) => phraseSimilarity(userText, c.name) >= 0.75);
    const recent = [...customers]
      .sort((a, b) => (sums[b.id]?.lastActivity ?? 0) - (sums[a.id]?.lastActivity ?? 0))
      .slice(0, 100);
    customers = [...new Map([...said, ...recent].map((c) => [c.id, c])).values()];
  }

  const productName = new Map(inv.products.map((p) => [p.id, p.name]));
  const today = { from: startOfDay(now), to: endOfDay(now) };
  const cashToday = totalsInRange(cash.entries, today.from, today.to);
  const sales = invoiceStats(useInvoiceStore.getState().invoices, today.from, today.to);

  return {
    now: new Date(now),
    currency: settings.currency,
    businessName: settings.businessName,
    products,
    productCount: inv.products.length,
    customers: customers.map((c) => ({ id: c.id, name: c.name, balance: sums[c.id]?.balance ?? 0 })),
    customerCount,
    categories: inv.categories.map((c) => c.name),
    summary: {
      cashBalance: balanceOf(cash.entries),
      todayIn: cashToday.in,
      todayOut: cashToday.out,
      todaySales: sales.sales,
      todayProfit: sales.profit,
      customersOwe: creditTotals(credit.contacts, credit.transactions, 'customer').toReceive,
    },
    speakingNotes: assistant.speakingNotes,
    examples: assistant.examples,
    corrections: assistant.corrections
      .filter((c) => productName.has(c.productId))
      .slice(0, 80)
      .map((c) => ({ heard: c.heard, productId: c.productId, productName: productName.get(c.productId)! })),
  };
}

/** Last messages before the current request, in the wire format. */
function conversationTail(userText: string): WireMessage[] {
  let msgs: ChatMessage[] = useAssistantStore.getState().messages.filter(
    (m) => !m.error && (m.text.trim() !== '' || !!m.cards?.length),
  );
  const last = msgs[msgs.length - 1];
  if (last && last.role === 'user' && last.text.trim() === userText.trim()) msgs = msgs.slice(0, -1);
  return msgs.slice(-TAIL).map((m): WireMessage => {
    if (m.role === 'user') return { role: 'user', content: m.text };
    const cards = m.cards ?? [];
    return {
      role: 'assistant',
      content: JSON.stringify({
        reply: m.text,
        actions: cards.map((c) => c.action),
        ...(cards.length ? { card_status: cards.map((c) => c.status) } : null),
      }),
    };
  });
}

const RETRY_PROMPT =
  'Your previous answer was not a valid JSON object of the required shape. Answer again with ONLY the JSON object {"reply": string, "actions": [...]}, no other text.';

/**
 * Sends the conversation tail + catalog + personal context; returns the assistant's Arabic reply and the
 * validated proposed actions (invalid ones are dropped). Questions come back with no actions.
 */
export async function ask(userText: string): Promise<{ reply: string; actions: ProposedAction[] }> {
  const text = (userText ?? '').trim();
  if (!text) throw new AssistantError('bad_reply', 'اكتب طلبك أولاً.');
  const key = await requireKey();
  let system: string;
  try {
    system = buildSystemPrompt(gatherContext(text));
  } catch {
    throw new AssistantError('provider', 'تعذر تجهيز بيانات المتجر للمساعد.');
  }
  const messages: WireMessage[] = [{ role: 'system', content: system }, ...conversationTail(text), { role: 'user', content: text }];
  const productIds = new Set(useInventoryStore.getState().products.map((p) => p.id));

  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await complete(key, messages);
    const parsed = parseReply(raw, productIds);
    if (parsed.ok) {
      const actions = parsed.actions.map((a) => {
        try {
          return resolveActionRefs(a);
        } catch {
          return a;
        }
      });
      let reply = parsed.reply;
      if (!reply) reply = actions.length ? 'راجع العمليات التالية ثم أكّدها.' : 'لم أفهم الطلب جيداً، أعد صياغته من فضلك.';
      if (parsed.dropped > 0) reply += `\n(تجاهلت ${parsed.dropped} عملية غير مكتملة.)`;
      return { reply, actions };
    }
    messages.push({ role: 'assistant', content: raw.slice(0, 4000) || '(empty)' }, { role: 'user', content: RETRY_PROMPT });
  }
  throw new AssistantError('bad_reply');
}

/* ------------------------------------------------------------------ speech */

const AUDIO_MIME: Record<string, string> = {
  m4a: 'audio/m4a',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  mpga: 'audio/mpeg',
  wav: 'audio/wav',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  '3gp': 'audio/3gpp',
  amr: 'audio/amr',
};

/** Vocabulary hint for Whisper-like models (kept short: providers cap the prompt at ~224 tokens). */
function vocabularyHint(): string {
  const { spokenNames } = useAssistantStore.getState();
  const products = useInventoryStore.getState().products;
  const words: string[] = [];
  const seen = new Set<string>();
  const push = (w: string) => {
    const k = normalizeKey(w);
    if (!k || seen.has(k)) return;
    seen.add(k);
    words.push(w.trim());
  };
  for (const list of Object.values(spokenNames)) list.forEach(push);
  const best = bestSellerIds(60);
  const byId = new Map(products.map((p) => [p.id, p]));
  for (const id of best) {
    const p = byId.get(id);
    if (p) push(p.name);
  }
  for (const p of products) push(p.name);
  let hint = 'بيع، شريت، خلص، كريدي، دينار، ألف، مليون.';
  for (const w of words) {
    if (hint.length + w.length + 2 > 300) break;
    hint += ` ${w}،`;
  }
  return hint.replace(/،$/, '.');
}

/** Uploads the recorded file and returns the transcript. */
export async function transcribe(fileUri: string): Promise<string> {
  if (!fileUri) throw new AssistantError('provider', 'لم يتم العثور على التسجيل.');
  const key = await requireKey();
  const model = useAssistantStore.getState().sttModel.trim();
  if (!model) throw new AssistantError('provider', 'اختر نموذج تحويل الصوت في إعدادات المساعد.');

  const clean = fileUri.split('?')[0];
  const ext = (clean.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'm4a').toLowerCase();
  const name = `voice.${AUDIO_MIME[ext] ? ext : 'm4a'}`;
  const type = AUDIO_MIME[ext] ?? 'audio/m4a';
  let prompt: string | undefined;
  try {
    prompt = vocabularyHint();
  } catch {
    prompt = undefined;
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const form = new FormData();
    // React Native's FormData sends { uri, name, type } as a file part (read from disk natively).
    form.append('file', { uri: fileUri, name, type } as unknown as Blob);
    form.append('model', model);
    form.append('response_format', 'json');
    form.append('temperature', '0');
    if (prompt) form.append('prompt', prompt);
    const r = await http('/audio/transcriptions', key, { method: 'POST', form, timeoutMs: 90000 });
    if (r.status >= 200 && r.status < 300) {
      const text = (typeof r.json?.text === 'string' ? r.json.text : r.json === undefined ? r.text : '').trim();
      if (!text || (prompt && normalizeKey(text) === normalizeKey(prompt))) {
        throw new AssistantError('bad_reply', 'لم أسمع كلاماً واضحاً. حاول مرة أخرى وتكلم بالقرب من الهاتف.');
      }
      return text;
    }
    if (prompt && rejectsParam(r, 'prompt')) {
      prompt = undefined;
      continue;
    }
    throw httpError(r, 'stt', model);
  }
  throw new AssistantError('provider');
}
