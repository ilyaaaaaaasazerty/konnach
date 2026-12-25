import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const UPNG = require('upng-js');

const size = 1024;
const rounded = (x, y, left, top, right, bottom, r) => {
  const dx = Math.max(left + r - x, 0, x - (right - r));
  const dy = Math.max(top + r - y, 0, y - (bottom - r));
  return dx * dx + dy * dy <= r * r;
};
function mark(x, y) {
  if (!rounded(x, y, 252, 217, 772, 807, 70)) return null;
  if (!rounded(x, y, 282, 247, 742, 777, 44)) return [246, 244, 247, 255];
  if (rounded(x, y, 316, 283, 344, 741, 14)) return [225, 29, 46, 255];
  if (rounded(x, y, 386, 323, 672, 355, 16)) return [246, 244, 247, 255];
  if (rounded(x, y, 386, 425, 510, 457, 16)) return [225, 29, 46, 255];
  if (rounded(x, y, 386, 493, 578, 525, 16)) return [225, 29, 46, 255];
  if (rounded(x, y, 386, 561, 650, 593, 16)) return [225, 29, 46, 255];
  if (rounded(x, y, 386, 673, 672, 697, 12)) return [154, 154, 165, 255];
  return [36, 25, 30, 255];
}
function render(background, scale) {
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const samples = [0.25, 0.75];
    const sum = [0, 0, 0, 0];
    for (const sy of samples) for (const sx of samples) {
      const color = mark((x + sx - 512) / scale + 512, (y + sy - 512) / scale + 512);
      const glow = Math.max(0, 1 - Math.hypot(x - 500, y - 340) / 740);
      const c = color ?? (background ? [11 + 42 * glow, 11 + 6 * glow, 13 + 10 * glow, 255] : [0, 0, 0, 0]);
      for (let i = 0; i < 4; i++) sum[i] += c[i] * (i < 3 ? c[3] / 255 : 1);
    }
    const p = (y * size + x) * 4;
    const alpha = sum[3] / 4;
    for (let i = 0; i < 3; i++) pixels[p + i] = alpha ? Math.round(sum[i] / 4 * 255 / alpha) : 0;
    pixels[p + 3] = Math.round(alpha);
  }
  return UPNG.encode([pixels.buffer], size, size, 0);
}
writeFileSync('assets/ledger-icon.png', Buffer.from(render(true, 1)));
writeFileSync('assets/ledger-foreground.png', Buffer.from(render(false, 0.72)));
writeFileSync('assets/ledger-splash.png', Buffer.from(render(false, 1)));
