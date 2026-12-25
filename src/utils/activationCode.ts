/**
 * Offline activation code validation for new installations.
 *
 * Format: XXXX-XXXX-XXXX (12 characters from ALPHABET, dashes optional).
 * First 8 characters are the payload; last 4 characters are a keyed tag
 * derived from the payload + SECRET_KEY.
 */

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 chars (no 0/O/1/I)
const SECRET_KEY = 'DAFTARI-KONNACH-2026-SECRET';

/**
 * Computes a 20-bit keyed hash (4 base-32 characters) for a given payload.
 */
function computeTag(payload: string): string {
  const input = `${SECRET_KEY}:${payload}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (h1 & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }

  const combined = ((h1 ^ h2) >>> 0) & 0xfffff; // 20 bits = 4 * 5 bits
  let tag = '';
  for (let i = 0; i < 4; i++) {
    const idx = (combined >>> (i * 5)) & 0x1f;
    tag += ALPHABET[idx];
  }
  return tag;
}

/**
 * Normalizes user input by removing spaces/dashes and uppercasing.
 */
export function normalizeActivationCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

/**
 * Returns true if the given activation code has a valid format and signature.
 */
export function isValidActivationCode(raw: string): boolean {
  const clean = normalizeActivationCode(raw);
  if (clean.length !== 12) return false;

  for (let i = 0; i < clean.length; i++) {
    if (!ALPHABET.includes(clean[i])) return false;
  }

  const payload = clean.slice(0, 8);
  const tag = clean.slice(8, 12);
  return computeTag(payload) === tag;
}
