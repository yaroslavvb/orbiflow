// sig-cost.test.js — where the price of a symbol comes from: what each of its features costs (costParts, src/signature.js), over every kind of feature there is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMOUS } from '../src/famous-data.js';
import { makeModel, sigOf } from '../src/model.js';
import { FRIEZES, WALLPAPERS, costOf, costParts, parseSignature, sigTextOf } from '../src/signature.js';

// ------------------------------------------------------------------------------------------------------ the lines
const gcd = (a, b) => (b ? gcd(b, a % b) : a), add = ([a, b], [c, d]) => { const n = a * d + c * b, m = b * d, g = gcd(n, m); return [n / g, m / g]; };
/** A symbol as the page writes it. (A mirror that half-funnels interrupt has a ∗ for each of its pieces there, and as many half-funnels: here it is one ∗, and a bar for each) */
const written = (sig) => { const t = sigTextOf(sig).replace(/\*/g, '∗'); return t.includes('|') ? `∗${t.replace(/[∗|]/g, '')}${'|'.repeat(t.match(/∗/g).length)}` : t; };
/** Conway's table, read off a symbol sign by sign: how many it has of each sign, one behind a ∗ told with that, and what they cost together. */
function byTheTable(text) {
  const count = new Map();
  let sum = [0n, 1n], behind = '';
  for (const s of text.match(/\(\d+\)|[2-9]|[∞of×•1∗|c]/g)) {
    if (s === 'c') continue;                                 // (∗238c: what its mirrors do to three colors, which costs nothing)
    const p = BigInt(Number(s.replace(/[()]/g, '')) || 0), half = behind && (p || /[∞|]/.test(s)) ? 2n : 1n;
    sum = add(sum, s === 'o' ? [2n, 1n] : s === '•' || s === '1' ? [0n, 1n] : p ? [p - 1n, p * half] : [1n, half]);
    if (s === '∗') behind = s;
    const key = (half > 1n ? behind : '') + s;
    count.set(key, (count.get(key) || 0) + 1);
  }
  return { count: [...count].sort(), sum: sum.map(String) };
}
const draw = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
/** Every kind of symbol that the page takes: its catalog, the flat ones, rosettes, the round ones, the bad ones, those with half-funnels; and `typed` more, at random, with every other sign there is. */
function symbols(typed = 3000) {
  const r = draw(7), some = (n) => Math.floor(r() * (n + 1)), many = (n, one) => Array.from({ length: n }, one).join(''), order = () => { const p = 2 + some(12); return p === 14 ? '∞' : p > 9 ? `(${p})` : String(p); };
  const out = ['1', ...FAMOUS.entries.map((e) => e.ascii), ...WALLPAPERS, ...Object.values(FRIEZES), '∞', '∗∞', '2∞', '∗2∞', '∗238c', '∗|∗|∗', '∗3|∗', '∗2|∗3|∗', '∗|∗|∗|∗|∗', '∗23|∗4'];
  for (const n of [2, 3, 5, 7, 12, 99]) { const p = n > 9 ? `(${n})` : n; out.push(`${p}•`, `∗${p}•`, `${p}${p}`, `∗${p}${p}`, `${p}∗`, `${p}×`, `22${p}`, `∗22${p}`, `2∗${p}`, `${p}`, `∗${p}`, `7${p}3`); }
  out.push('•', '∗•');
  for (let i = 0; i < typed; i++) out.push(many(some(2), () => 'o') + many(some(6), order) + many(some(2), () => 'f') + many(some(3), () => '∗' + many(some(4), order)) + many(some(2), () => '×'));
  return out.map((text) => [text, parseSignature(text)]).filter(([, sig]) => sig.error === undefined);
}

const sumOf = (parts) => parts.reduce((s, { n, cost: [a, b] }) => add(s, [BigInt(n * a), BigInt(b)]), [0n, 1n]).map(String);

test('the lines of the card are the features of the symbol, each of them once and with its own price, and add up to the price of the symbol exactly', () => {
  let n = 0;
  for (const [text, sig] of symbols()) {
    const want = byTheTable(written(sig)), parts = costParts(sig), got = new Map();
    for (const { sign, under, n: many } of parts) got.set((under ? '∗' : '') + sign, (got.get((under ? '∗' : '') + sign) || 0) + many);
    assert.deepEqual([...got].sort(), want.count, `${text}: every sign of it is told, as often as it stands there`);
    assert.deepEqual(sumOf(parts), want.sum, `${text}: the lines add up to the table's sum`);
    assert.deepEqual(costOf(sig).map(String), want.sum, `${text}: and that is its price`);
    n++;
  }
  assert.ok(n > 2000, `${n} symbols`);
  // (the surface that is up tells its symbol itself, where the page has it from the book or an address)
  for (const [text, sig] of symbols(60)) assert.deepEqual(sumOf(costParts(sigOf(makeModel(sig)))), byTheTable(written(sig)).sum, `${text}: as the surface that it makes`);
});
test('the corners of a mirror stand under it, and mirrors that are alike are told once', () => {
  const mirrors = (text) => [...text.matchAll(/∗([^∗×•]*)/g)].map(([, corners]) => (corners.match(/\(\d+\)|[2-9]|[∞|]/g) || []).sort().join());
  for (const [text, sig] of symbols()) {
    const told = [];
    for (const { kind, sign, n, under } of costParts(sig)) {
      if (kind === 'mirror') told.push({ n, corners: [] });
      else if (under) { const at = told.at(-1); assert.ok(at && n % at.n === 0, text); for (let i = 0; i < n / at.n; i++) at.corners.push(sign); } else if (told.length) assert.ok(/^(cross|end)$/.test(kind), `${text}: ${kind} after a mirror`);
    }
    assert.deepEqual(told.flatMap(({ n, corners }) => Array.from({ length: n }, () => corners.sort().join())).sort(), mirrors(written(sig)).sort(), text);
  }
});
