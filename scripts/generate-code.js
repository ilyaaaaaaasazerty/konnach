#!/usr/bin/env node
/**
 * Generate offline activation codes for Daftari.
 * Usage: node scripts/generate-code.js [count]
 */
const crypto = require('crypto');

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 chars (must match src/utils/activationCode.ts)
const SECRET_KEY = 'DAFTARI-KONNACH-2026-SECRET';

function computeTag(payload) {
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

  const combined = ((h1 ^ h2) >>> 0) & 0xfffff;
  let tag = '';
  for (let i = 0; i < 4; i++) {
    const idx = (combined >>> (i * 5)) & 0x1f;
    tag += ALPHABET[idx];
  }
  return tag;
}

function generateCode() {
  const bytes = crypto.randomBytes(8);
  let payload = '';
  for (let i = 0; i < 8; i++) {
    payload += ALPHABET[bytes[i] % ALPHABET.length];
  }
  const full = payload + computeTag(payload);
  return `${full.slice(0, 4)}-${full.slice(4, 8)}-${full.slice(8, 12)}`;
}

const count = Math.max(1, parseInt(process.argv[2] || '1', 10) || 1);
for (let i = 0; i < count; i++) {
  console.log(generateCode());
}
