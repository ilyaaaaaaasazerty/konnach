/**
 * Pure ESC/POS helpers: no React Native imports, so this file can be tested with plain Node.
 *
 * Thermal printers cannot shape Arabic, so receipts are printed as a 1-bit picture with
 * `GS v 0` (print raster bit image). Bit layout: one bit per dot, MSB = left-most dot,
 * 1 = black (burnt), rows padded to a whole number of bytes.
 */

export type RgbaImage = { width: number; height: number; data: Uint8Array };
export type MonoBitmap = { width: number; height: number; bytesPerRow: number; bits: Uint8Array };

/** Dots per line for the two common paper widths at 203 dpi. */
export const PAPER_DOTS: Record<58 | 80, number> = { 58: 384, 80: 576 };

/* ---------------- base64 (no atob / Buffer dependency) ---------------- */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = (() => {
  const t = new Int16Array(256).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  t['-'.charCodeAt(0)] = 62; // url-safe variants
  t['_'.charCodeAt(0)] = 63;
  return t;
})();

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const n = bytes.length;
  let i = 0;
  for (; i + 2 < n; i += 3) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(v >> 18) & 63] + B64[(v >> 12) & 63] + B64[(v >> 6) & 63] + B64[v & 63];
  }
  if (i < n) {
    const a = bytes[i];
    const b = i + 1 < n ? bytes[i + 1] : 0;
    const v = (a << 16) | (b << 8);
    out += B64[(v >> 18) & 63] + B64[(v >> 12) & 63];
    out += i + 1 < n ? B64[(v >> 6) & 63] : '=';
    out += '=';
  }
  return out;
}

/** Decodes base64, ignoring whitespace, padding and an optional `data:...;base64,` prefix. */
export function base64ToBytes(input: string): Uint8Array {
  const comma = input.indexOf(',');
  const s = input.startsWith('data:') && comma !== -1 ? input.slice(comma + 1) : input;
  const out = new Uint8Array(Math.floor((s.length * 3) / 4) + 3);
  let acc = 0;
  let bits = 0;
  let o = 0;
  for (let i = 0; i < s.length; i++) {
    const v = B64_LOOKUP[s.charCodeAt(i) & 255];
    if (v < 0) continue; // '=', whitespace, line breaks
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 255;
    }
  }
  return out.subarray(0, o);
}

/* ---------------- image -> 1-bit ---------------- */

/**
 * Resizes an RGBA image to `targetWidth` (box average when shrinking, nearest when enlarging),
 * keeping the aspect ratio. Returns the input unchanged when it already has that width.
 */
export function resizeToWidth(img: RgbaImage, targetWidth: number): RgbaImage {
  const { width: w, height: h, data } = img;
  if (w === targetWidth || w <= 0 || h <= 0) return img;
  const scale = targetWidth / w;
  const th = Math.max(1, Math.round(h * scale));
  const out = new Uint8Array(targetWidth * th * 4);
  const fx = w / targetWidth;
  const fy = h / th;
  for (let y = 0; y < th; y++) {
    const y0 = Math.floor(y * fy);
    const y1 = Math.max(y0 + 1, Math.min(h, Math.floor((y + 1) * fy)));
    for (let x = 0; x < targetWidth; x++) {
      const x0 = Math.floor(x * fx);
      const x1 = Math.max(x0 + 1, Math.min(w, Math.floor((x + 1) * fx)));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        let p = (yy * w + x0) * 4;
        for (let xx = x0; xx < x1; xx++, p += 4) {
          r += data[p]; g += data[p + 1]; b += data[p + 2]; a += data[p + 3]; n++;
        }
      }
      const q = (y * targetWidth + x) * 4;
      out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n; out[q + 3] = a / n;
    }
  }
  return { width: targetWidth, height: th, data: out };
}

/**
 * Converts RGBA pixels to a packed 1-bit bitmap. Transparent pixels count as white paper.
 * A dot is black when its luminance is below `threshold` (0-255). A slightly high threshold
 * keeps the anti-aliased edges of thin Arabic strokes, which reads better on thermal paper.
 */
export function rgbaToMono(img: RgbaImage, threshold = 160): MonoBitmap {
  const { width, height, data } = img;
  const bytesPerRow = (width + 7) >> 3;
  const bits = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    const rowOut = y * bytesPerRow;
    let p = y * width * 4;
    for (let x = 0; x < width; x++, p += 4) {
      const a = data[p + 3] / 255;
      const lum = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) * a + 255 * (1 - a);
      if (lum < threshold) bits[rowOut + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { width, height, bytesPerRow, bits };
}

/** Removes white rows at the bottom (keeps at least one row). */
export function trimBottom(bmp: MonoBitmap): MonoBitmap {
  let last = bmp.height - 1;
  outer: for (; last > 0; last--) {
    const start = last * bmp.bytesPerRow;
    for (let i = 0; i < bmp.bytesPerRow; i++) if (bmp.bits[start + i] !== 0) break outer;
  }
  const height = last + 1;
  if (height === bmp.height) return bmp;
  return { ...bmp, height, bits: bmp.bits.subarray(0, height * bmp.bytesPerRow) };
}

/* ---------------- ESC/POS commands ---------------- */

export const ESC_INIT = Uint8Array.of(0x1b, 0x40); // ESC @
/** ESC d n: print and feed n lines. */
export const escFeedLines = (n: number) => Uint8Array.of(0x1b, 0x64, Math.max(0, Math.min(255, n | 0)));
/** GS V 66 n: feed n dots then partial cut. Printers without a cutter ignore it. */
export const gsCut = (feedDots = 0) => Uint8Array.of(0x1d, 0x56, 66, Math.max(0, Math.min(255, feedDots | 0)));

/** `GS v 0 m xL xH yL yH` header for a band of `rows` rows of `bytesPerRow` bytes (m = 0, normal size). */
export function rasterHeader(bytesPerRow: number, rows: number): Uint8Array {
  return Uint8Array.of(0x1d, 0x76, 0x30, 0x00, bytesPerRow & 255, (bytesPerRow >> 8) & 255, rows & 255, (rows >> 8) & 255);
}

/** Splits the bitmap into `GS v 0` bands of at most `bandHeight` rows (header + data each). */
export function rasterBands(bmp: MonoBitmap, bandHeight = 128): Uint8Array[] {
  const bands: Uint8Array[] = [];
  const bh = Math.max(1, Math.min(bandHeight, 2047));
  for (let y = 0; y < bmp.height; y += bh) {
    const rows = Math.min(bh, bmp.height - y);
    const header = rasterHeader(bmp.bytesPerRow, rows);
    const band = new Uint8Array(header.length + rows * bmp.bytesPerRow);
    band.set(header, 0);
    band.set(bmp.bits.subarray(y * bmp.bytesPerRow, (y + rows) * bmp.bytesPerRow), header.length);
    bands.push(band);
  }
  return bands;
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Cuts a byte array into pieces of at most `size` bytes (for small Bluetooth writes). */
export function chunkBytes(bytes: Uint8Array, size: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  const s = Math.max(1, size | 0);
  for (let i = 0; i < bytes.length; i += s) out.push(bytes.subarray(i, Math.min(bytes.length, i + s)));
  return out;
}

export type RasterJobOptions = {
  /** Printer dot width (384 for 58 mm, 576 for 80 mm). The image is resized to it. */
  dots: number;
  bandHeight?: number;
  threshold?: number;
  feedLines?: number;
  cut?: boolean;
};

/**
 * Full print job for an RGBA picture: init, raster bands, feed, cut.
 * Returned as a list of segments (one per band) so the caller can pace the writes.
 */
export function buildRasterJob(img: RgbaImage, opts: RasterJobOptions): Uint8Array[] {
  const sized = resizeToWidth(img, opts.dots);
  const mono = trimBottom(rgbaToMono(sized, opts.threshold));
  const segments: Uint8Array[] = [ESC_INIT, ...rasterBands(mono, opts.bandHeight ?? 128)];
  const tail = [escFeedLines(opts.feedLines ?? 4)];
  if (opts.cut !== false) tail.push(gsCut(0));
  segments.push(concatBytes(tail));
  return segments;
}
