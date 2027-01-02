// sig-cost.test.js — where the price of a symbol comes from: the lines of the card at the price (src/sig-cost.js), over every kind of feature there is, and the card on the page under every hand. His note of Fri 1 Jan 2027,
// 13:43: "If the price is showing, hovering over it should give a breakdown of where the cost comes from." (In browsers, at each of his screens: tools/check/ui/the-price-says-where-it-comes-from.mjs.)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { FAMOUS } from '../src/famous-data.js';
import { makeModel, sigOf } from '../src/model.js';
import { conwayCostTitle, costRows } from '../src/sig-cost.js';
import { FRIEZES, WALLPAPERS, costOf, costParts, formatConwayCost, parseSignature, sigTextOf } from '../src/signature.js';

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
test('a line has the sign, the page\'s own name for it, what it costs as a fraction, several that are alike as a count, and dollars', () => {
  const say = (text) => costRows(parseSignature(text)).map((r) => `${r.under ? '  ' : ''}${r.sign} ${r.name} ${r.cost} ${r.money}`), all = {
    632: ['6 Cone point 5/6 $0.83', '3 Cone point 2/3 $0.67', '2 Cone point 1/2 $0.50'],
    '∗632': ['∗ Mirror 1 $1.00', '  6 Mirror corner 5/12 $0.42', '  3 Mirror corner 1/3 $0.33', '  2 Mirror corner 1/4 $0.25'],
    2222: ['2 Cone points 4 × 1/2 $2.00'], '∞∞': ['∞ Open ends 2 × 1 $2.00'], '∗∞∞': ['∗ Mirror 1 $1.00', '  ∞ Open ends 2 × 1/2 $1.00'],
    '23∞': ['2 Cone point 1/2 $0.50', '3 Cone point 2/3 $0.67', '∞ Cusp 1 $1.00'], '∗∞∞∞': ['∗ Mirror 1 $1.00', '  ∞ Ideal corners 3 × 1/2 $1.50'],
    'oo(12)': ['o Handles 2 × 2 $4.00', '(12) Cone point 11/12 $0.92'], '2ff×': ['2 Cone point 1/2 $0.50', 'f Funnels 2 × 1 $2.00', '× Crosscap 1 $1.00'],
    '∗23∗∗23∗2': ['∗ Mirrors 2 × 1 $2.00', '  2 Mirror corners 2 × 1/4 $0.50', '  3 Mirror corners 2 × 1/3 $0.67', '∗ Mirror 1 $1.00', '∗ Mirror 1 $1.00', '  2 Mirror corner 1/4 $0.25'],
    '∗|∗|∗': ['∗ Mirror 1 $1.00', '  | Half-funnels 3 × 1/2 $1.50'], '∗3|∗': ['∗ Mirror 1 $1.00', '  3 Mirror corner 1/3 $0.33', '  | Half-funnels 2 × 1/2 $1.00'],
    '5•': ['5 Cone point 4/5 $0.80', '• Open end 0 $0.00'], '•': ['• Open end 0 $0.00'], 1: ['1 Sphere 0 $0.00'],
    '∗238c': ['∗ Mirror 1 $1.00', '  2 Mirror corner 1/4 $0.25', '  3 Mirror corner 1/3 $0.33', '  8 Mirror corner 7/16 $0.44'],
  };
  for (const [text, lines] of Object.entries(all)) assert.deepEqual(say(text), lines, text);
  // (no kind of feature without a name, and a symbol's whole price is among no line's)
  for (const [text, sig] of symbols()) for (const r of costRows(sig)) assert.match(`${r.name} ${r.cost} ${r.money}`, /^[A-Z][a-z]+(-[a-z]+| [a-z]+)? (\d+ × )?\d+(\/\d+)? \$\d+\.\d\d$/, text);
});

// --------------------------------------------------------------------------------------------- the card on the page
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sig-cost-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
const rest = (ms) => Array.from({ length: Math.ceil(ms / 16) }, () => ({ act: 'rest' })), on = (act, sel, more = {}) => [{ act, on: sel, ...more }, ...rest(50)];
/** The card's lines, or '' where it is away, and what else is open; and the name, the cost beside it, where the keyboard is, and the titles that a browser would show. */
const SAYS = { act: 'run', js: `const pop = document.getElementById('cost-pop'), cost = document.getElementById('sig-cost'), f = document.getElementById('custom-in');
  return JSON.stringify({ card: pop.hidden ? '' : [...pop.querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.textContent).join(' ')).join(' | '), cost: cost.hidden ? '' : cost.textContent, name: f.value, at: document.activeElement?.id || '', caret: f.selectionStart,
    pad: !document.getElementById('sig-pad').hidden, open: cost.getAttribute('aria-expanded'), titles: [f.title, cost.title], beside: [...document.querySelectorAll('#path-pop, #centre-pop, #tc-pop, #print-menu, #views-note, #sv-board')].filter((e) => !e.hidden).map((e) => e.id) });` };
/** How wide the field is at his screens. (The twin lays nothing out: there it is 40 px, and no cost finds room in it) */
const FIELD = { laptop: 192, 'ipad-chrome': 180, 'pixel-10': 267 };
async function walk(device, address, steps) {
  const wide = { act: 'run', js: `Object.defineProperty(document.getElementById('custom-in').parentElement, 'clientWidth', { value: ${FIELD[device]} }); window.dispatchEvent(new Event('resize'));` };
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'the card at the price', device, address, theme: 'dark', brief: true, steps: [...rest(700), wide, ...rest(50), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${device}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
const S632 = '6 Cone point 5/6 $0.83 | 3 Cone point 2/3 $0.67 | 2 Cone point 1/2 $0.50 | Conway’s cost 2 $2.00', S3333 = '3 Cone points 4 × 2/3 $2.67 | Conway’s cost 8/3 $2.67';
/** A mouse, or a Pencil held over the glass: it comes to the cost, to the card, or to neither. */
const hover = (sel, type = 'mouse') => ({ act: 'over', on: sel, type }), key = (name) => [{ act: 'key', key: name }, ...rest(50)];

test('a mouse that rests on the cost has the card, and has it for as long as it is there or on the card; one that passes has none, and a click is one beside the name', async () => {
  const [still, passed, came, on_, onCard, left, gone, clicked, rests, typed, wrong, again, shut, out, press] = await walk('laptop', '#k=632&print=quotient', [
    SAYS, hover('#sig-cost'), rest(60), hover(''), rest(300), SAYS, hover('#sig-cost'), rest(250), SAYS, hover('#cost-pop'), rest(50), SAYS, rest(900), SAYS, hover(''), rest(100), SAYS, rest(500), SAYS,
    hover('#sig-cost'), rest(50), on('click', '#sig-cost'), SAYS, rest(600), SAYS, { act: 'write', on: '#custom-in', text: '3333' }, rest(50), SAYS, { act: 'write', on: '#custom-in', text: '33(' }, rest(50), SAYS,
    { act: 'write', on: '#custom-in', text: '632' }, hover(''), hover('#sig-cost'), rest(250), SAYS, key('Escape'), SAYS, key('Escape'), SAYS,
    { act: 'run', js: "const ev = new PointerEvent('click', { bubbles: true, cancelable: true }); document.getElementById('sig-cost').dispatchEvent(ev); return JSON.stringify({ isTaken: ev.defaultPrevented });" },
  ]);
  assert.deepEqual([still.cost, still.card, still.open, still.titles], ['$2.00', '', 'false', ['', '']], 'at rest the cost, and no title of the browser\'s own beside the card');
  assert.equal(passed.card, '', 'a mouse on its way to somewhere else');
  assert.deepEqual([came.card, came.open], [S632, 'true']); assert.equal(on_.card, S632); assert.equal(onCard.card, S632, 'the pointer is on the card');
  assert.deepEqual([left.card, gone.card, gone.open], [S632, '', 'false'], 'the pointer has left it');
  assert.deepEqual([clicked.at, clicked.caret, clicked.card, rests.card], ['custom-in', 3, S632, S632], 'a quick click puts the caret behind the name, and the card is there for the mouse that is');
  assert.deepEqual([typed.name, typed.card], ['3333', S3333], 'typed on under a mouse that rests there');
  assert.deepEqual([wrong.cost, wrong.card], ['', ''], 'a name that cannot be read has no cost, and no card');
  assert.equal(again.card, S632);
  assert.deepEqual([shut.card, shut.at], ['', 'custom-in'], 'Escape puts the card away, and the field keeps the keyboard'); assert.equal(out.at, '', 'the next one leaves the field');
  assert.equal(press.isTaken, true, 'the page\'s record of dead presses takes a click on it for none: a caret is no change that it would see (test/skip-log.test.js)');
});
test('the keyboard has the card at the cost, which stands between the name and the book', async () => {
  const focus = (id) => [{ act: 'run', js: `document.getElementById('${id}').focus()` }, ...rest(50)];
  const [there, on_, escaped, entered] = await walk('laptop', '#k=632&print=quotient', [focus('sig-cost'), SAYS, focus('famous-key'), SAYS, focus('sig-cost'), key('Escape'), SAYS, focus('famous-key'), focus('sig-cost'), key('Enter'), rest(600), SAYS]);
  assert.deepEqual([there.card, there.at], [S632, 'sig-cost']); assert.equal(on_.card, ''); assert.deepEqual([escaped.card, escaped.at], ['', 'sig-cost']);
  assert.deepEqual([entered.card, entered.at, entered.caret], ['', 'custom-in', 3], 'Enter goes on with the name');
  const html = fs.readFileSync(path.join(REPO, 'src', 'page.template.html'), 'utf8');
  assert.ok(html.indexOf('id="custom-in"') < html.indexOf('id="sig-cost"') && html.indexOf('id="sig-cost"') < html.indexOf('id="famous-key"') && /<button[^>]* id="sig-cost"[^>]* aria-describedby="cost-pop"/.test(html));
});
test('a finger opens the card with a tap on the cost and shuts it with the next, there or outside; he can type on beside it, and the cost takes neither the pad nor the caret from him', async () => {
  const pad = (...ids) => ids.map((id) => on('tap', `#sig-pad .sig-key[data-pad="${id}"]`)), tap = () => on('tap', '#sig-cost');
  await Promise.all(['pixel-10', 'ipad-chrome'].map(async (device) => {
    const [up, stays, pressed, away, twice, outside, beside, wrong, right, shut, done, book] = await walk(device, '#k=632&print=quotient', [
      tap(), SAYS, rest(1200), SAYS, rest(700), on('tap', '#cost-pop'), SAYS, rest(700), tap(), SAYS, rest(700), tap(), tap(), SAYS, rest(700), tap(), on('tap', '#print-pick'), SAYS, on('tap', '#print-pick'), rest(700),
      tap(), on('tap', '#custom-in'), SAYS, pad('back', '(', '1'), SAYS, pad('2', ')'), SAYS, rest(700), tap(), SAYS, rest(700), tap(), pad('done'), SAYS, on('tap', '#famous-key'), SAYS,
    ]);
    assert.deepEqual([up.card, up.at, up.pad, up.open], [S632, '', false, 'true'], `${device}: a tap on the cost`); assert.deepEqual([stays.card, pressed.card], [S632, S632], `${device}: it stays as the finger has gone, and under a tap on itself`);
    assert.deepEqual([away.card, twice.card, outside.card], ['', '', ''], `${device}: a second tap, one that comes at once, and a press on a key of the page`);
    assert.deepEqual([beside.card, beside.at, beside.pad, beside.caret], [S632, 'custom-in', true, 3], `${device}: a tap on the name brings the pad, and leaves the card`);
    assert.deepEqual([wrong.name, wrong.card, wrong.pad], ['63(1', '', true], device);
    assert.deepEqual([right.name, right.card], ['63(12)', '6 Cone point 5/6 $0.83 | 3 Cone point 2/3 $0.67 | (12) Cone point 11/12 $0.92 | Conway’s cost 29/12 $2.42'], `${device}: with a name that can be read it is back, and says what that one costs`);
    assert.deepEqual([shut.card, shut.at, shut.pad, shut.caret], ['', 'custom-in', true, 6], `${device}: a tap on the cost as he types`);
    assert.ok(done.card && !done.pad, `${device}: Done`); assert.equal(book.card, '', `${device}: the book's key`);
  }));
});
test('a Pencil has the card as a mouse has it while it is held over the cost, and as a finger by its tap', async () => {
  const tap = [{ act: 'pointerdown', on: '#sig-cost', type: 'pen' }, ...rest(50), { act: 'pointerup', type: 'pen' }, ...rest(50)];
  const [over, gone, tapped, stays, shut] = await walk('ipad-chrome', '#k=632&print=quotient', [hover('#sig-cost', 'pen'), rest(250), SAYS, hover(''), rest(600), SAYS, hover('#sig-cost', 'pen'), tap, SAYS, hover(''), rest(900), SAYS, tap, SAYS]);
  assert.deepEqual([over.card, gone.card], [S632, '']);
  assert.deepEqual([tapped.card, stays.card, shut.card], [S632, S632, ''], 'by its tap, which comes once');
});
/** Everything else that opens over the page, by its key. Play's card and Reload's list come by a hold, or by the browser's own word for one (contextmenu); the board of drawings is the Surface's. */
const OPENS = { 'print-menu': '#print-pick', 'views-note': '#views-key', 'tc-pop': '#print-tc', 'path-pop': '#go2', 'centre-pop': '#reset2', 'sv-board': '#sv-key' }, HELD = new Set(['#go2', '#reset2']);
const opened = (id, act) => [...(id === 'sv-board' ? on('click', '#tab-surface') : []), ...(HELD.has(OPENS[id]) ? [{ act: 'pointerdown', on: OPENS[id] }, ...Array.from({ length: 3 }, () => ({ act: 'rest', ms: 400 })), { act: 'pointerup' }] : [{ act, on: OPENS[id] }]), ...rest(700)];                        // (for 0.6 s a second tap at the place of a key that has opened something is that key's own, and here every key's place is given by a rule)
test('what else is open goes before a tap on the cost, as before the press of any key that opens something; under a hand that only rests there it stays, and the card comes beside it', async () => {
  const ids = Object.keys(OPENS), tap = [...on('tap', '#sig-cost'), ...rest(300)];
  const [pixel, ipad, laptop] = await Promise.all([
    ...['pixel-10', 'ipad-chrome'].map((device) => walk(device, '#k=632&print=clocks', ids.map((id) => [opened(id, 'tap'), SAYS, tap, SAYS, tap, rest(700)]))),
    walk('laptop', '#k=632&print=clocks', ids.map((id) => [opened(id, 'click'), SAYS, hover('#sig-cost'), rest(250), SAYS, hover(''), rest(600), key('Escape'), rest(200), SAYS])),
  ]);
  for (const [i, id] of ids.entries()) {
    for (const [device, all] of [['pixel-10', pixel], ['ipad-chrome', ipad]]) assert.deepEqual(all.slice(2 * i, 2 * i + 2).map((s) => [s.beside, s.card]), [[[id], ''], [[], S632]], `${device}: a tap on the cost with ${id} up`);
    assert.deepEqual(laptop.slice(3 * i, 3 * i + 3).map((s) => [s.beside, s.card]), [[[id], ''], [[id], S632], [[], '']], `a mouse that rests on the cost with ${id} up`);
  }
});
test('and the card goes as anything else opens, also where no press has come down beside it', async () => {
  // (a key pressed by the keyboard or a script, with the mouse still on the cost: a press of a hand elsewhere shuts the card by itself)
  const ids = Object.keys(OPENS).filter((id) => id !== 'sv-board'), press = (id) => [{ act: 'run', js: HELD.has(OPENS[id]) ? `document.querySelector('${OPENS[id]}').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))` : `document.querySelector('${OPENS[id]}').click()` }, ...rest(200)];
  const all = await walk('laptop', '#k=632&print=clocks', ids.map((id) => [hover('#sig-cost'), rest(250), SAYS, press(id), SAYS, hover(''), key('Escape'), rest(600)]));
  for (const [i, id] of ids.entries()) assert.deepEqual(all.slice(2 * i, 2 * i + 2).map((s) => [s.beside, s.card]), [[[], S632], [[id], '']], id);
});
test('a press that slid off the cost is over: the next Enter there is the keyboard\'s own, and goes on with the name', async () => {
  const slid = (type) => [{ act: 'pointerdown', on: '#sig-cost', type }, ...rest(50), { act: 'pointercancel', type }, ...rest(50), { act: 'run', js: "document.activeElement.blur(); document.getElementById('sig-cost').focus()" }, ...rest(50), SAYS, key('Enter'), rest(900), SAYS];
  for (const [device, type] of [['laptop', 'mouse'], ['ipad-chrome', 'touch'], ['ipad-chrome', 'pen']]) {
    const [there, entered] = await walk(device, '#k=632&print=quotient', slid(type));
    assert.deepEqual([there.card, there.at, entered.card, entered.at, entered.caret], [S632, 'sig-cost', '', 'custom-in', 3], type);
  }
});
test('a finger or a Pencil that stays on the cost is a tap as well, also on Android, where the browser takes that for a long press of its own and sends no click', async () => {
  const stays = (type) => [{ act: 'pointerdown', on: '#sig-cost', type }, ...rest(700), { act: 'pointercancel', type }, ...rest(600)];
  for (const [device, type] of [['pixel-10', 'touch'], ['ipad-chrome', 'pen']]) {
    const [up, shut] = await walk(device, '#k=632&print=quotient', [stays(type), SAYS, stays(type), SAYS]);
    assert.deepEqual([up.card, up.at === 'custom-in', shut.card], [S632, false, ''], type);
  }
});
test('a mouse that has left the cost and is back before the card has gone has it all the while', async () => {
  const look = Array.from({ length: 24 }, () => [{ act: 'rest' }, SAYS]);
  for (const ms of [150, 260, 340]) {
    const all = await walk('laptop', '#k=632&print=quotient', [hover('#sig-cost'), rest(250), SAYS, hover(''), rest(ms), hover('#sig-cost'), look, hover(''), rest(600), SAYS]);
    assert.equal(all.at(-1).card, ''); assert.deepEqual([...new Set(all.slice(0, -1).map((s) => s.card))], [S632], `away for ${ms} ms`);
  }
});
test('the field\'s own title, which tells the cost where it has no room beside the name, tells what it is the sum of', () => {
  const title = (text) => conwayCostTitle(formatConwayCost(parseSignature(text)), costRows(parseSignature(text)));
  const all = { 632: '$2.00 (5/6 + 2/3 + 1/2 = 2)', 237: '$2.02 (1/2 + 2/3 + 6/7 = 85/42)', 3333: '$2.67 (4 × 2/3 = 8/3)', '∗642': '$2.04 (1 + 5/12 + 3/8 + 1/4 = 49/24)', '5•': '$0.80 (4/5)', o: '$2.00', 1: '$0.00', '∗∗': '$2.00 (2 × 1 = 2)' };
  for (const [text, want] of Object.entries(all)) assert.equal(title(text), `Conway's cost: ${want}`, text);
});
test('where the cost finds no room beside the name there is no card, and the field\'s own title has the whole of it', async () => {
  const long = '(12)(13)(14)(15)', write = (text) => [{ act: 'write', on: '#custom-in', text }, ...rest(50)], put = (text) => [{ act: 'run', js: `const f = document.getElementById('custom-in'); f.value = '${text}'; f.dispatchEvent(new InputEvent('input', { bubbles: true }));` }, ...rest(50)];
  const [room, none, again, keys, lost, back] = await walk('laptop', '#k=632&print=quotient', [
    hover('#sig-cost'), rest(250), SAYS, write(long), SAYS, write('333'), SAYS, hover(''), rest(600), { act: 'run', js: "document.getElementById('sig-cost').focus()" }, rest(50), SAYS, put(long), SAYS, put('632'), SAYS,
  ]);
  assert.deepEqual([room.cost, room.card, room.titles[0]], ['$2.00', S632, '']);
  assert.deepEqual([none.name, none.cost, none.card, none.titles[0]], [long, '', '', "Conway's cost: $3.70 (11/12 + 12/13 + 13/14 + 14/15 = 6737/1820)"]);
  assert.deepEqual([again.cost, again.titles[0], again.card], ['$2.00', '', ''], 'with room again the cost is there, and the card for who comes to it anew');
  // (the keyboard was on it as the arrows brought another surface: it is on no cost that is gone, whether the browser says so, as Chrome does, or not)
  assert.deepEqual([keys.card, lost.card, back.cost, back.card], ['3 Cone points 3 × 2/3 $2.00 | Conway’s cost 2 $2.00', '', '$2.00', '']);
});
