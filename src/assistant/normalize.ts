/**
 * Arabic / Latin / Arabizi text normalisation and fuzzy product ranking.
 * Pure (no React Native imports) so it can be unit-tested with Node.
 */

import type { ProductMatch } from './types';

/* ------------------------------------------------------------------ normalisation */

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL = /\u0640/g;
const LATIN_MARKS = /[\u0300-\u036F]/g;

/** Arabic-Indic and Persian digits to Latin. */
export function latinDigits(s: string): string {
  return String(s ?? '')
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
}

/**
 * Folds spelling variants: strips tashkeel and tatweel, unifies alef/hamza forms, ta marbuta -> ha,
 * alef maqsura -> ya, Persian letters, Latin to lower case without accents, digits to Latin,
 * punctuation to spaces.
 */
export function normalizeText(input: string): string {
  let s = latinDigits(String(input ?? ''));
  try {
    s = s.normalize('NFD').replace(LATIN_MARKS, '').normalize('NFC');
  } catch {
    // no Unicode normalisation in this JS engine: accents stay, matching is a bit weaker
  }
  s = s
    .replace(TASHKEEL, '')
    .replace(TATWEEL, '')
    .replace(/[\u0623\u0625\u0622\u0671]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ء/g, '')
    .replace(/ة/g, 'ه')
    .replace(/[\u0649\u06CC]/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/[\u06A4]/g, 'ف')
    .replace(/[\u067E]/g, 'ب')
    .replace(/[\u0686]/g, 'ج')
    .replace(/[\u06AF]/g, 'ق')
    .toLowerCase()
    // keep letters, digits and the decimal point between digits
    .replace(/(\d)[.,](\d)/g, '$1\u0001$2')
    // (explicit ranges rather than \p{L}: safer on Hermes)
    .replace(/[^a-z0-9\u00DF-\u00FF\u0621-\u064A\u0671-\u06D3\u0001]+/g, ' ')
    .replace(/\u0001/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

const ARABIC = /[\u0600-\u06FF]/;
const isNumber = (t: string) => /^\d+(\.\d+)?$/.test(t);

/** Arabizi digits used as letters inside Latin words ("3asir", "7lib", "9ahwa"). */
function deArabizi(t: string): string {
  if (!/[a-z]/.test(t) || !/\d/.test(t)) return t;
  return t
    .replace(/[23]/g, '')
    .replace(/7/g, 'h')
    .replace(/9/g, 'q')
    .replace(/5/g, 'kh')
    .replace(/8/g, 'gh')
    .replace(/6/g, 't');
}

/** Normalised tokens; the Arabic article "ال" is dropped from longer words. */
export function tokenize(input: string): string[] {
  const out: string[] = [];
  for (let t of normalizeText(input).split(' ')) {
    if (!t) continue;
    if (ARABIC.test(t)) {
      if (t.length > 4 && t.startsWith('ال')) t = t.slice(2);
      else if (t.length > 5 && (t.startsWith('وال') || t.startsWith('بال'))) t = t.slice(3);
    } else {
      t = deArabizi(t);
    }
    if (t) out.push(t);
  }
  return out;
}

/** Canonical key of a phrase, for exact comparisons (names, corrections, contacts). */
export const normalizeKey = (s: string) => tokenize(s).join(' ');

const AR_SKELETON: Record<string, string> = {
  ب: 'b', ت: 't', ث: 't', ج: 'j', ح: 'h', خ: 'X', د: 'd', ذ: 'd', ر: 'r', ز: 'z', س: 's', ش: 'S',
  ص: 's', ض: 'd', ط: 't', ظ: 'd', ع: '', غ: 'g', ف: 'f', ق: 'k', ك: 'k', ل: 'l', م: 'm', ن: 'n',
  ه: 'h', و: '', ي: '', ا: '',
};

/**
 * Script-independent consonant skeleton so that "شارجور" ~ "chargeur", "باطري" ~ "batterie",
 * "9ahwa" ~ "قهوة". Rough on purpose.
 */
export function skeleton(token: string): string {
  let s: string;
  if (ARABIC.test(token)) {
    const t = token.length > 2 ? token.replace(/ه$/, '') : token; // final ta marbuta
    s = '';
    for (const ch of t) s += AR_SKELETON[ch] ?? (/[0-9a-z]/.test(ch) ? ch : '');
  } else {
    s = deArabizi(token)
      .replace(/sch|ch|sh/g, 'S')
      .replace(/kh/g, 'X')
      .replace(/gh/g, 'g')
      .replace(/ph/g, 'f')
      .replace(/th/g, 't')
      .replace(/dj/g, 'j')
      .replace(/qu/g, 'k')
      .replace(/ck/g, 'k')
      .replace(/x/g, 'ks')
      .replace(/g(?=[eiy])/g, 'j')
      .replace(/c(?=[eiy])/g, 's')
      .replace(/[cq]/g, 'k')
      .replace(/p/g, 'b')
      .replace(/v/g, 'f')
      .replace(/[aeiouyw]/g, '');
  }
  return s.replace(/(.)\1+/g, '$1');
}

/* ------------------------------------------------------------------ similarity */

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

const levSim = (a: string, b: string) => {
  const m = Math.max(a.length, b.length);
  return m === 0 ? 0 : 1 - levenshtein(a, b) / m;
};

type Tok = { n: string; k: string; ar: boolean; num: boolean };

const toTok = (t: string): Tok => ({ n: t, k: skeleton(t), ar: ARABIC.test(t), num: isNumber(t) });

function tokSim(a: Tok, b: Tok): number {
  if (a.n === b.n) return 1;
  if (a.num || b.num) return 0; // numbers only match exactly
  let s = 0;
  if (a.ar === b.ar) {
    s = levSim(a.n, b.n);
    const [short, long] = a.n.length <= b.n.length ? [a.n, b.n] : [b.n, a.n];
    if (short.length >= 3 && long.startsWith(short)) s = Math.max(s, 0.85);
  }
  if (a.k.length >= 2 && b.k.length >= 2) {
    const k = a.k === b.k ? 0.9 : levSim(a.k, b.k) * 0.85;
    s = Math.max(s, k);
  }
  return s;
}

/** 0..1 similarity of a heard phrase and a candidate name. */
export function phraseSimilarity(heard: string, candidate: string): number {
  const hk = normalizeKey(heard);
  const ck = normalizeKey(candidate);
  if (!hk || !ck) return 0;
  if (hk === ck) return 1;
  let H = hk.split(' ').map(toTok);
  const S = ck.split(' ').map(toTok);
  // "2 chargeur" vs "chargeur": quantities said with the name do not count against it
  if (!S.some((t) => t.num)) {
    const words = H.filter((t) => !t.num);
    if (words.length) H = words;
  }
  const best = (x: Tok, ys: Tok[]) => {
    let m = 0;
    for (const y of ys) m = Math.max(m, tokSim(x, y));
    return m < 0.5 ? 0 : m;
  };
  const recall = H.reduce((sum, h) => sum + best(h, S), 0) / H.length;
  const precision = S.reduce((sum, s) => sum + best(s, H), 0) / S.length;
  const overlap = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;
  const hJoined = H.map((t) => t.n).join('');
  const sJoined = S.map((t) => t.n).join('');
  let whole = levSim(hJoined, sJoined);
  const hK = H.map((t) => t.k).join('');
  const sK = S.map((t) => t.k).join('');
  if (hK.length >= 3 && sK.length >= 3) whole = Math.max(whole, levSim(hK, sK) * 0.85);
  let sim = Math.max(overlap, whole);
  // every word of the candidate was said (plus some extra words)
  if (precision >= 0.85) sim = Math.max(sim, 0.75 + 0.2 * recall);
  // every word said is in the candidate ("حليب" for "حليب كانديا 1 لتر"): a plausible, weaker match
  if (recall >= 0.85) sim = Math.max(sim, 0.55 + 0.3 * precision);
  return Math.min(1, sim);
}

/* ------------------------------------------------------------------ ranking */

export type MatchCandidate = {
  productId: string;
  name: string;
  spokenNames?: string[];
  corrections?: { heard: string; count: number }[];
};

const W_NAME = 1;
const W_SPOKEN = 1.08;
const W_CORRECTION = 1.15;
const MIN_SIM = 0.45;

/**
 * Best first. Spoken names and learned corrections outrank plain names at equal similarity.
 * Returned scores are capped at 1 (the sort uses the uncapped weighted value).
 */
export function rankProducts(heard: string, items: MatchCandidate[], limit = 5): ProductMatch[] {
  if (!normalizeKey(heard)) return [];
  const scored: { m: ProductMatch; key: number }[] = [];
  for (const it of items) {
    let raw = 0;
    let bestSim = 0;
    const consider = (text: string, weight: number) => {
      const sim = phraseSimilarity(heard, text);
      if (sim < MIN_SIM) return;
      bestSim = Math.max(bestSim, sim);
      raw = Math.max(raw, sim * weight);
    };
    consider(it.name, W_NAME);
    for (const s of it.spokenNames ?? []) consider(s, W_SPOKEN);
    for (const c of it.corrections ?? []) consider(c.heard, W_CORRECTION + 0.01 * Math.min(c.count, 5));
    if (raw > 0) {
      scored.push({
        m: { productId: it.productId, name: it.name, score: Math.round(Math.min(1, raw) * 1000) / 1000 },
        key: raw + bestSim * 1e-3,
      });
    }
  }
  scored.sort((a, b) => b.key - a.key);
  return scored.slice(0, Math.max(0, limit)).map((x) => x.m);
}
