// Unit tests of the pure parts of the assistant engine (reply parser / validator, Arabic-Latin
// normalisation, product matching, prompt builder).
// Run from konnach/:  node src/assistant/__tests__/run-tests.mjs
// The TypeScript sources are transpiled on the fly with the project's own `typescript` package.

import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, '..');
const require = createRequire(import.meta.url);
const ts = require(path.resolve(srcDir, '../../node_modules/typescript'));

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'assistant-tests-'));
for (const f of ['types.ts', 'normalize.ts', 'parse.ts', 'prompt.ts']) {
  const code = fs.readFileSync(path.join(srcDir, f), 'utf8');
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  fs.writeFileSync(path.join(out, f.replace(/\.ts$/, '.js')), js);
}
const N = require(path.join(out, 'normalize.js'));
const P = require(path.join(out, 'parse.js'));
const PR = require(path.join(out, 'prompt.js'));

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}\n  ${e.message.split('\n').join('\n  ')}`);
  }
}

/* ------------------------------------------------------------ normalisation */

test('alef / hamza / ta marbuta / alef maqsura / tashkeel / tatweel fold', () => {
  assert.equal(N.normalizeText('أحمد'), N.normalizeText('احمد'));
  assert.equal(N.normalizeText('إبراهيم'), N.normalizeText('ابراهيم'));
  assert.equal(N.normalizeText('آلة'), N.normalizeText('الة'));
  assert.equal(N.normalizeText('قهوة'), 'قهوه');
  assert.equal(N.normalizeText('مصطفى'), N.normalizeText('مصطفي'));
  assert.equal(N.normalizeText('حَلِيبٌ'), 'حليب');
  assert.equal(N.normalizeText('حلـــيب'), 'حليب');
  assert.equal(N.normalizeText('مسؤول'), 'مسوول');
  assert.equal(N.normalizeText('شاي، بالنعناع!'), 'شاي بالنعناع');
});

test('Latin lower case, accents, Arabic-Indic digits, decimals', () => {
  assert.equal(N.normalizeText('Câble USB-C'), 'cable usb c');
  assert.equal(N.normalizeText('Éclair'), 'eclair');
  assert.equal(N.normalizeText('٢٥٠ غ'), '250 غ');
  assert.equal(N.normalizeText('1,5 L'), '1.5 l');
});

test('tokenize drops the article and handles Arabizi digits', () => {
  assert.deepEqual(N.tokenize('الحليب'), ['حليب']);
  assert.deepEqual(N.tokenize('3asir'), ['asir']);
  assert.deepEqual(N.tokenize('7lib'), ['hlib']);
  assert.deepEqual(N.tokenize('9ahwa'), ['qahwa']);
  assert.deepEqual(N.tokenize('500'), ['500']); // plain numbers are kept as numbers
});

test('cross-script skeletons', () => {
  assert.equal(N.skeleton('شارجور'), N.skeleton('chargeur'));
  assert.equal(N.skeleton('باطري'), N.skeleton('batterie'));
  assert.equal(N.skeleton('قهوه'), N.skeleton('9ahwa'));
});

test('levenshtein', () => {
  assert.equal(N.levenshtein('kitten', 'sitting'), 3);
  assert.equal(N.levenshtein('', 'abc'), 3);
  assert.equal(N.levenshtein('حليب', 'حليب'), 0);
});

test('phrase similarity basics', () => {
  assert.equal(N.phraseSimilarity('الحليب', 'حليب'), 1);
  assert.ok(N.phraseSimilarity('شارجور سامسونغ', 'شارجور سامسونج') > 0.8);
  assert.ok(N.phraseSimilarity('2 شارجور', 'شارجور') > 0.9, 'quantity words do not count');
  assert.ok(N.phraseSimilarity('chargeur', 'شارجور') > 0.7, 'Latin vs Arabic letters');
  assert.ok(N.phraseSimilarity('حليب', 'سكر') < 0.45);
});

/* ------------------------------------------------------------ ranking */

const catalog = [
  { productId: 'p1', name: 'شاحن سامسونج', spokenNames: ['شارجور سامسونغ', 'chargeur samsung'] },
  { productId: 'p2', name: 'شاحن ايفون', spokenNames: ['شارجور ايفون'] },
  { productId: 'p3', name: 'حليب كانديا 1 لتر', spokenNames: ['حليب'] },
  { productId: 'p4', name: 'قهوة فاكتو', spokenNames: [] },
  { productId: 'p5', name: 'سكر', spokenNames: [] },
  { productId: 'p6', name: 'Câble USB-C', spokenNames: ['كابل تايب سي'] },
  { productId: 'p7', name: 'خبز', spokenNames: [], corrections: [{ heard: 'كسرة', count: 2 }] },
];

test('spoken name wins over a plain name', () => {
  const r = N.rankProducts('شارجور سامسونغ', catalog, 3);
  assert.equal(r[0].productId, 'p1');
  assert.equal(r[0].score, 1);
});

test('Latin spoken form, French brand', () => {
  assert.equal(N.rankProducts('chargeur samsung', catalog, 3)[0].productId, 'p1');
  assert.equal(N.rankProducts('Chargeur Samsung', catalog, 3)[0].productId, 'p1');
});

test('cross-script name with Arabizi', () => {
  assert.equal(N.rankProducts('9ahwa facto', catalog, 3)[0].productId, 'p4');
  assert.equal(N.rankProducts('cable usb c', catalog, 3)[0].productId, 'p6');
  assert.equal(N.rankProducts('كابل تايب سي', catalog, 3)[0].productId, 'p6');
});

test('learned correction outranks', () => {
  const r = N.rankProducts('كسرة', catalog, 3);
  assert.equal(r[0].productId, 'p7');
});

test('part of a longer name, in either script', () => {
  assert.equal(N.rankProducts('كانديا', catalog, 3)[0].productId, 'p3');
  assert.equal(N.rankProducts('candia', catalog, 3)[0].productId, 'p3');
  assert.equal(N.rankProducts('facto', catalog, 3)[0].productId, 'p4');
});

test('typo tolerance and article', () => {
  assert.equal(N.rankProducts('الحليب', catalog, 3)[0].productId, 'p3');
  assert.equal(N.rankProducts('شاحن سامسنج', catalog, 3)[0].productId, 'p1');
});

test('ambiguous phrase returns several candidates, unrelated returns none', () => {
  const r = N.rankProducts('شارجور', catalog, 5).map((x) => x.productId);
  assert.ok(r.includes('p1') && r.includes('p2'));
  assert.deepEqual(N.rankProducts('طماطم', catalog, 5), []);
  assert.deepEqual(N.rankProducts('', catalog, 5), []);
});

test('scores are within 0..1 and sorted', () => {
  const r = N.rankProducts('شاحن', catalog, 7);
  for (let i = 0; i < r.length; i++) {
    assert.ok(r[i].score > 0 && r[i].score <= 1);
    if (i) assert.ok(r[i - 1].score >= r[i].score);
  }
});

/* ------------------------------------------------------------ JSON extraction */

test('plain JSON', () => {
  const r = P.parseReply('{"reply":"تم","actions":[{"kind":"cash_entry","type":"out","amount":500,"note":"كراء"}]}');
  assert.ok(r.ok);
  assert.equal(r.reply, 'تم');
  assert.deepEqual(r.actions, [{ kind: 'cash_entry', type: 'out', amount: 500, note: 'كراء' }]);
});

test('code fences, prose around, think blocks', () => {
  const raw =
    '<think>the user wants {stuff}</think>\nHere you go:\n```json\n{"reply": "حسناً", "actions": []}\n```\nanything else?';
  const r = P.parseReply(raw);
  assert.ok(r.ok);
  assert.equal(r.reply, 'حسناً');
  const r2 = P.parseReply('Sure! {"reply":"ok {not json}","actions":[]} hope it helps');
  assert.ok(r2.ok);
  assert.equal(r2.reply, 'ok {not json}');
});

test('trailing commas repaired, strings with braces and escapes', () => {
  const r = P.parseReply('{"reply":"قال \\"}\\" ثم","actions":[{"kind":"cash_entry","type":"in","amount":"1 500",},],}');
  assert.ok(r.ok);
  assert.equal(r.actions[0].amount, 1500);
});

test('bare array of actions accepted', () => {
  const r = P.parseReply('[{"kind":"cash_entry","type":"in","amount":200}]');
  assert.ok(r.ok);
  assert.equal(r.actions.length, 1);
});

test('malformed replies are reported (=> retry)', () => {
  assert.equal(P.parseReply('').ok, false);
  assert.equal(P.parseReply('I cannot do that').ok, false);
  assert.equal(P.parseReply('{"reply": "unterminated').ok, false);
  assert.equal(P.parseReply('{"foo":1}').ok, false);
  assert.equal(P.parseReply('{"reply":"","actions":[{"kind":"nope"}]}').ok, false);
  assert.equal(P.parseReply('{"reply":"x","actions":"cash"}').ok, false);
});

/* ------------------------------------------------------------ validation */

const ids = new Set(['p1', 'p2']);
const v = (a) => P.validateAction(a, ids);

test('numbers: strings, Arabic digits, thousands, clamping', () => {
  assert.equal(P.toNumber('٥٠٠'), 500);
  assert.equal(P.toNumber('1,500'), 1500);
  assert.equal(P.toNumber('2,5'), 2.5);
  assert.equal(P.toNumber('500 DA'), 500);
  assert.equal(P.toNumber('abc'), undefined);
  assert.equal(v({ kind: 'cash_entry', type: 'in', amount: -50 }), null, 'negative amount clamped to 0 => invalid');
  assert.equal(v({ kind: 'cash_entry', type: 'in', amount: 12.345 }).amount, 12.35);
  assert.equal(v({ kind: 'product_add', name: 'x', salePrice: -3, costPrice: 'abc', quantity: -1 }).salePrice, 0);
});

test('cash_entry guards', () => {
  assert.equal(v({ kind: 'cash_entry', type: 'sideways', amount: 5 }), null);
  assert.equal(v({ kind: 'cash_entry', type: 'IN', amount: 5 }).type, 'in');
  assert.equal(v({ kind: 'cash_entry', type: 'in' }), null);
  assert.equal(v({ kind: 'Cash-Entry', type: 'out', amount: 5 }).kind, 'cash_entry');
  assert.equal(v(null), null);
  assert.equal(v('cash'), null);
  assert.equal(v({ kind: 'delete_everything' }), null);
});

test('product refs: unknown ids dropped, string refs accepted', () => {
  const a = v({ kind: 'stock_add', product: { productId: 'zzz', heard: 'حليب' }, quantity: 3 });
  assert.deepEqual(a, { kind: 'stock_add', product: { heard: 'حليب' }, quantity: 3 });
  const b = v({ kind: 'stock_remove', product: { productId: 'p1', heard: 'شارجور' }, quantity: '2' });
  assert.deepEqual(b.product, { productId: 'p1', heard: 'شارجور' });
  assert.equal(b.quantity, 2);
  assert.deepEqual(v({ kind: 'stock_add', product: 'سكر', quantity: 1 }).product, { heard: 'سكر' });
  assert.equal(v({ kind: 'stock_add', product: { productId: 'zzz' }, quantity: 1 }), null);
  assert.equal(v({ kind: 'stock_add', product: { heard: 'x' }, quantity: 0 }), null);
});

test('product_update needs a change', () => {
  assert.equal(v({ kind: 'product_update', product: { productId: 'p1', heard: 'x' } }), null);
  assert.deepEqual(v({ kind: 'product_update', product: { productId: 'p1', heard: 'x' }, salePrice: '800' }), {
    kind: 'product_update',
    product: { productId: 'p1', heard: 'x' },
    salePrice: 800,
  });
});

test('invoice_create: bad lines dropped, defaults left to the engine', () => {
  const a = v({
    kind: 'invoice_create',
    lines: [
      { product: { productId: 'p1', heard: 'شارجور' }, quantity: 2 },
      { product: { heard: '' }, quantity: 1 },
      { product: { heard: 'كابل' }, quantity: -4 },
      { product: { heard: 'سكر' } },
      'junk',
    ],
    discount: 0,
    customerName: '  محمد  ',
  });
  assert.equal(a.lines.length, 2);
  assert.equal(a.lines[1].quantity, 1, 'missing quantity = 1');
  assert.equal('paid' in a, false, 'paid omitted => engine defaults it to the total');
  assert.equal('discount' in a, false);
  assert.equal(a.customerName, 'محمد');
  assert.equal(v({ kind: 'invoice_create', lines: [] }), null);
  assert.equal(v({ kind: 'invoice_create', lines: [{ product: 'x', quantity: 1 }], paid: 0 }).paid, 0, 'paid 0 kept');
});

test('credit_tx guards', () => {
  assert.equal(v({ kind: 'credit_tx', contactName: 'علي', direction: 'customer_owes', amount: 1000 }).amount, 1000);
  assert.equal(v({ kind: 'credit_tx', contactName: 'علي', direction: 'owes', amount: 1000 }), null);
  assert.equal(v({ kind: 'credit_tx', contactName: '', direction: 'customer_paid', amount: 1000 }), null);
});

test('invalid actions are dropped and counted, at most 20 kept', () => {
  const many = Array.from({ length: 25 }, () => ({ kind: 'cash_entry', type: 'in', amount: 1 }));
  const r = P.parseReply(JSON.stringify({ reply: 'x', actions: [{ kind: 'bad' }, ...many] }));
  assert.ok(r.ok);
  assert.equal(r.actions.length, 20);
  assert.equal(r.dropped, 6);
});

/* ------------------------------------------------------------ prompt */

test('system prompt contains the context and stays on one line per product', () => {
  const s = PR.buildSystemPrompt({
    now: new Date(2026, 11, 13, 10, 0),
    currency: 'دج',
    businessName: 'محل | النور',
    products: [
      { id: 'p1', name: 'شاحن\nسامسونج', spoken: ['شارجور'], salePrice: 900, costPrice: 600, quantity: 4, unit: 'قطعة' },
    ],
    productCount: 300,
    customers: [{ id: 'c1', name: 'علي', balance: 1500 }],
    customerCount: 1,
    categories: ['شواحن'],
    summary: { cashBalance: 1000, todayIn: 500, todayOut: 0, todaySales: 900, todayProfit: 300, customersOwe: 1500 },
    speakingNotes: 'نحسب بالسنتيم',
    examples: [{ said: 'عطيني زوج', meaning: '2 قطع' }],
    corrections: [{ heard: 'كسرة', productId: 'p7', productName: 'خبز' }],
  });
  assert.ok(s.includes('2026-12-13 (Sunday)'));
  assert.ok(s.includes('p1 | شاحن سامسونج | aka: شارجور | price 900 | cost 600 | stock 4 قطعة'));
  assert.ok(s.includes('Only 1 of the 300 products'));
  assert.ok(s.includes('نحسب بالسنتيم'));
  assert.ok(s.includes('"كسرة" = p7 (خبز)'));
  assert.ok(s.includes('c1 | علي | balance 1500'));
  assert.ok(s.includes('centimes'));
});

fs.rmSync(out, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
