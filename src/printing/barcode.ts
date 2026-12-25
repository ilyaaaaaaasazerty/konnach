import { formatMoney } from '../utils/format';

// Code 39 patterns, with the most significant bit representing the first element.
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
const patterns = [
  0x034,0x121,0x061,0x160,0x031,0x130,0x070,0x025,0x124,0x064,
  0x109,0x049,0x148,0x019,0x118,0x058,0x00D,0x10C,0x04C,0x01C,
  0x103,0x043,0x142,0x013,0x112,0x052,0x007,0x106,0x046,0x016,
  0x181,0x0C1,0x1C0,0x091,0x190,0x0D0,0x085,0x184,0x0C4,0x0A8,
  0x0A2,0x08A,0x02A,
];

export type LabelData = { name: string; price: number; code: string };

export function validBarcode(code: string): boolean {
  return code.length > 0 && code.length <= 16 && [...code].every((c) => alphabet.includes(c));
}

/** Bars and spaces in narrow modules, including the start/stop symbols and quiet zones. */
export function barcodeBars(code: string): { width: number; bars: { x: number; width: number }[] } {
  if (!validBarcode(code)) throw new Error('الباركود غير صالح للطباعة');
  let x = 10;
  const bars: { x: number; width: number }[] = [];
  const symbols = ['*', ...code, '*'];
  symbols.forEach((c, index) => {
    const pattern = c === '*' ? 0x094 : patterns[alphabet.indexOf(c)];
    for (let i = 0; i < 9; i++) {
      const width = (pattern & (1 << (8 - i))) ? 3 : 1;
      if (i % 2 === 0) bars.push({ x, width });
      x += width;
    }
    if (index < symbols.length - 1) x++;
  });
  return { width: x + 10, bars };
}

export function generateBarcode(existing: string[]): string {
  const used = new Set(existing);
  for (let i = 0; i < 100; i++) {
    const code = String(Math.floor(10000000 + Math.random() * 90000000));
    if (!used.has(code)) return code;
  }
  throw new Error('تعذّر إنشاء باركود جديد');
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function labelHtml(data: LabelData, paper: number): string {
  const { width, bars } = barcodeBars(data.code);
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/>
  <style>@page{size:${paper}mm auto;margin:0}body{width:${paper}mm;margin:0;padding:3mm;box-sizing:border-box;text-align:center;font-family:sans-serif;color:#000}svg{width:100%;height:15mm}b{font-size:14pt}p{margin:1mm 0}</style></head><body>
  <b>${escapeHtml(data.name)}</b><p><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 40" preserveAspectRatio="none">${bars.map((b) => `<rect x="${b.x}" width="${b.width}" height="40"/>`).join('')}</svg></p>
  <p dir="ltr">${escapeHtml(data.code)}</p><b>${escapeHtml(formatMoney(data.price))}</b></body></html>`;
}
