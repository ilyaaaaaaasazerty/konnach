import type { PaperWidth } from '../store/printer';
import { money, qtyLine, R, receiptDate, receiptTime } from './receiptText';
import type { ReceiptData } from './types';

/** Paper width in PostScript points (72 per inch), as expected by expo-print's width/height. */
export const PAPER_POINTS: Record<PaperWidth, number> = { 58: 164, 80: 227 };

const esc = (s: string) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Rough page height (points) so the PDF is one long receipt page, not several A4 pages. */
export function estimateHeightPt(d: ReceiptData, paper: PaperWidth): number {
  const narrow = paper === 58;
  const perLine = narrow ? 34 : 30;
  let h = 230 + d.lines.length * perLine;
  if (d.business.phone) h += 14;
  if (d.business.address) h += narrow ? 26 : 16;
  if (d.customerName) h += 16;
  if (d.discount > 0) h += 16;
  if (d.remaining > 0 || d.change > 0) h += 18;
  if (d.note) h += 16 + Math.ceil(d.note.length / (narrow ? 28 : 42)) * 14;
  return Math.ceil(h * 1.1);
}

/** RTL Arabic receipt HTML, black on white, sized to the thermal paper width. */
export function receiptHtml(d: ReceiptData, paper: PaperWidth): string {
  const widthMm = paper === 80 ? 80 : 58;
  const b = d.business;
  const row = (label: string, value: string, cls = '') =>
    `<div class="row ${cls}"><span>${esc(label)}</span><span class="num">${esc(value)}</span></div>`;
  const lines = d.lines
    .map(
      (l) => `<div class="item"><div class="name">${esc(l.name)}</div>${row(qtyLine(l), money(l.total), 'sub')}</div>`,
    )
    .join('');
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  @page { size: ${widthMm}mm auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { width: ${widthMm}mm; padding: 2mm 2.5mm 4mm; direction: rtl;
    font-family: 'Cairo', 'Noto Naskh Arabic', 'Noto Sans Arabic', 'Droid Arabic Naskh', sans-serif;
    font-size: ${paper === 80 ? 11 : 10}pt; line-height: 1.45; }
  .c { text-align: center; }
  .biz { font-size: 1.45em; font-weight: 700; }
  .title { font-size: 1.3em; font-weight: 700; margin: 1mm 0; background: #000; color: #fff; padding: 1mm; print-color-adjust: exact; }
  .muted { font-size: 0.92em; }
  hr { border: 0; border-top: 1.2px solid #000; margin: 1.5mm 0; }
  hr.thin { border-top-width: 0.6px; }
  .row { display: flex; justify-content: space-between; gap: 2mm; align-items: baseline; }
  .row > span:first-child { flex: 1; }
  .num { white-space: nowrap; direction: ltr; unicode-bidi: isolate; }
  .head { font-weight: 700; }
  .item { margin-bottom: 1mm; }
  .name { font-weight: 700; }
  .sub { font-size: 0.95em; }
  .total { border: 1.5px solid #000; padding: 0.5mm 1.5mm; margin: 1.5mm 0; font-size: 1.35em; font-weight: 700; }
  .strong { font-weight: 700; }
  .thanks { font-weight: 700; margin-top: 1mm; }
</style></head><body>
  ${b.name ? `<div class="c biz">${esc(b.name)}</div>` : ''}
  ${b.phone ? `<div class="c">${esc(R.phone)}: <span dir="ltr">${esc(b.phone)}</span></div>` : ''}
  ${b.address ? `<div class="c muted">${esc(b.address)}</div>` : ''}
  <hr />
  <div class="c title">${esc(R.title(d.number))}</div>
  <div class="row muted"><span>${esc(R.date)}: ${esc(receiptDate(d))}</span><span>${esc(R.time)}: ${esc(receiptTime(d))}</span></div>
  ${d.customerName ? `<div>${esc(R.customer)}: ${esc(d.customerName)}</div>` : ''}
  <hr />
  <div class="row head"><span>${esc(R.item)}</span><span>${esc(R.amount)}</span></div>
  <hr class="thin" />
  ${lines}
  <hr />
  ${row(R.subtotal, money(d.subtotal))}
  ${d.discount > 0 ? row(R.discount, '-' + money(d.discount).replace('‎', '')) : ''}
  ${row(R.total, money(d.total), 'total')}
  ${row(R.paid, money(d.paid))}
  ${d.remaining > 0 ? row(R.remaining, money(d.remaining), 'strong') : ''}
  ${d.change > 0 ? row(R.change, money(d.change)) : ''}
  ${d.note ? `<hr class="thin" /><div class="muted">${esc(R.note)}: ${esc(d.note)}</div>` : ''}
  <hr />
  <div class="c thanks">${esc(R.thanks)}</div>
</body></html>`;
}
