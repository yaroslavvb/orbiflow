// Isolated Wave 2 unit tests for:
//   1. n-1213-082025 (+ n-1213-125451, n-1214-142406): Colour button order & no green dot; n-1224-110313: every key of the row keeps its place
//   2. n-1213-115904: Typed dot '.' -> central dot '•' across rosettes without breaking multi-digit '.' separators
//   3. n-1214-131922 (+ n-1214-132424): Conway cost '$x.xx' formatter, hover tooltip, and narrow-box fallback
//   4. n-1214-090301: Inline Poincaré-disk SVG favicon & build.mjs <link> allowlist guard
//   5. n-1214-091417: Fricke–Macbeath surface (ooooooo) in catalog, BOARDS, and info card
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { parseSignature, formatConwayCost } from '../src/signature.js';
import { formatTypedSig } from '../src/sig-pad.js';
import { sigCostFits, conwayCostTitle } from '../src/page-sig-field.js';
import { FAMOUS } from '../src/famous-data.js';
import { BOARDS } from '../src/famous-trays.js';
import { famousTree } from '../src/famous.js';
import { CARDS, cardFor } from '../src/cards.js';
import { findEsbuildBin } from '../tools/lib/esbuild.mjs';
import { uiSrc } from './support/page-src.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ------------------------------------------------------------------ 1. Colour button order & no green dot
test('n-1213-082025: #print-tc has no green dot and sits between #views-key and #info-btn, keeping printTcEl.hidden', () => {
  const html = read('src/page.template.html');
  const css = read('src/page.css');
  const ui = uiSrc();
  const bar = html.slice(html.indexOf('<div class="win-bar">'), html.indexOf('id="print-menu"'));
  const keys = [...bar.matchAll(/<button class="btn-icon[^"]*" type="button" id="([^"]+)"/g)].map((m) => m[1]);
  // (the scissors stood before the ⓘ until his note of Thu 24 Dec 2026, 11:03: "I need a better location for the cut button, so I can always activate it")
  assert.deepEqual(keys, ['dec', 'print-pick', 'views-key', 'print-tc', 'info-btn']);
  assert.doesNotMatch(css, /\.print-tc[^{]*::(before|after)/, 'no green dot pseudo-element');
  assert.doesNotMatch(ui, /printTcEl\.dataset\.on/, 'no data-on toggle');
  assert.ok(ui.includes("printTcEl.hidden = (!!m && m.kind === 'B') || !takesTc(kind);"), 'preserves hidden wiring for clocks/scrolls tests');
  assert.match(css, /^\.win-bar \.print-tc\[hidden\] \{ display: inline-grid !important; visibility: hidden; \}/m);
});

test('n-1224-110313: a key of the row that is not offered goes out of sight and leaves its place: no rule of the page takes one out of the row, nor the pencil from beside the key that pauses', () => {
  const css = read('src/page.css').replace(/\/\*[\s\S]*?\*\//g, '');
  // (the element a selector is about is its last part: "#views-key .views-q" is about a drawing in the key)
  const key = /(?:#dec|#print-pick|#views-key|#print-tc|#info-btn|#draw-btn|\.print-tc|\.btn-scissors|\.draw-toggle)(?![\w-])[^\s>+~]*$/;
  const out = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , does]) => /display:\s*none/.test(does)).flatMap(([, where]) => where.split(/,(?![^(]*\))/)).map((s) => s.trim()).filter((s) => key.test(s));
  assert.deepEqual(out, ['.jet-lab #draw-btn'], 'the Jets\' lab, which has none of the page\'s keys, is the only place without them');
  assert.match(css, /^\.stage-tools \.draw-toggle\[hidden\] \{ display: inline-grid !important; visibility: hidden; \}/m, 'the pencil that a print has not keeps its place too');
});

// ------------------------------------------------------------------ 2. Dot -> central dot •
test('n-1213-115904: typed/pasted dot becomes central dot • for all rosettes while keeping multi-digit . separators intact', () => {
  // Rosettes (sweep across trivial, cyclic, dihedral, multi-digit, shorthand s)
  const rosettes = [
    ['.', '•'],
    ['4.', '4•'],
    ['*.', '*•'],
    ['s.', '∗•'],
    ['*5.', '*5•'],
    ['s5.', '∗5•'],
    ['(12).', '(12)•'],
    ['*(17).', '*(17)•'],
    ['s(17).', '∗(17)•'],
    ['.12.', '.12•'],
    ['4. ', '4• '],
  ];
  for (const [raw, want] of rosettes) {
    const r = formatTypedSig(raw, raw.length);
    assert.equal(r.text, want, `${raw} -> ${want}`);
    assert.equal(r.caret, want.length, `${raw}: caret kept at end`);
    const p = parseSignature(r.text);
    assert.ok(p && p.rosette, `${raw} (${r.text}) parses as rosette`);
  }
  // Multi-digit '.' separators stay '.' when pasted or typed character-by-character
  for (const [raw, wantOrders] of [['2.3.13', [2, 3, 13]], ['2.3.11', [2, 3, 11]], ['o.12', [12]], ['2.3.i', [2, 3, Infinity]], ['2.(12)3', [2, 12, 3]]]) {
    const r = formatTypedSig(raw, raw.length);
    assert.equal(parseSignature(r.text).orders?.join(','), wantOrders.join(','), `paste ${raw} -> ${r.text}`);
  }
  // Keystroke-by-keystroke typing of 2.3.11: shows 2• after '2.', then recovers cleanly to '2.3.11'
  let cur = '';
  for (const ch of '2.3.11') {
    cur = formatTypedSig(cur + ch, cur.length + 1).text;
  }
  assert.equal(cur, '2.3.11');
  assert.deepEqual(parseSignature(cur).orders, [2, 3, 11]);
  // Caret inside infinity + dot stays exact
  const infDot = formatTypedSig('inf.', 4);
  assert.equal(infDot.text, '∞•');
  assert.equal(infDot.caret, 2);
  // Typing 's' at start before existing '5.' keeps caret at 1
  const pre = formatTypedSig('s5.', 1);
  assert.equal(pre.text, '∗5•');
  assert.equal(pre.caret, 1);
});

// ------------------------------------------------------------------ 3. Conway cost $x.xx & responsive fallback
test('n-1214-131922: formatConwayCost rounds exact rational Conway costs half-up to nearest cent across all orbifold classes', () => {
  const cases = [
    ['1', '$0.00', '$0', "Conway's cost: $0.00"],
    ['•', '$0.00', '$0', "Conway's cost: $0.00"],
    ['5•', '$0.80', '4/5', "Conway's cost: $0.80 (4/5)"],
    ['*5•', '$1.40', '7/5', "Conway's cost: $1.40 (7/5)"],
    ['23', '$1.17', '7/6', "Conway's cost: $1.17 (7/6)"],
    ['532', '$1.97', '59/30', "Conway's cost: $1.97 (59/30)"],
    ['*632', '$2.00', '$2', "Conway's cost: $2.00"],
    ['2222', '$2.00', '$2', "Conway's cost: $2.00"],
    ['o', '$2.00', '$2', "Conway's cost: $2.00"],
    ['22i', '$2.00', '$2', "Conway's cost: $2.00"],
    ['237', '$2.02', '85/42', "Conway's cost: $2.02 (85/42)"],
    ['3333', '$2.67', '8/3', "Conway's cost: $2.67 (8/3)"],
    ['fff', '$3.00', '$3', "Conway's cost: $3.00"],
    ['ooooooo', '$14.00', '$14', "Conway's cost: $14.00"],
    ['*3|*|*', '$2.83', '17/6', "Conway's cost: $2.83 (17/6)"],
    ['*4', '$1.38', '11/8', "Conway's cost: $1.38 (11/8)"], // exact 1.375 rounds half-up to $1.38
  ];
  for (const [sig, text, exact, title] of cases) {
    const p = parseSignature(sig);
    assert.ok(p && p.orders, sig);
    const info = formatConwayCost(p);
    assert.equal(info.text, text, `${sig} text`);
    assert.equal(info.exact, exact, `${sig} exact`);
    assert.equal(conwayCostTitle(info), title, `${sig} title`);
  }
  assert.equal(formatConwayCost(null), null);
  assert.equal(formatConwayCost({ error: 'bad' }), null);
  // Sweep all 146 famous orbifolds: every one formats cleanly to $x.xx
  for (const e of FAMOUS.entries) {
    const info = formatConwayCost(parseSignature(e.ascii));
    assert.ok(info && /^\$\d+\.\d{2}$/.test(info.text), `${e.id}: ${info && info.text}`);
  }
});

test('n-1214-132424: sigCostFits shows inline when clear of text & midpoint, and falls back to tooltip on narrow/long boxes', () => {
  // Typical laptop (192px), iPad Chrome (180px), Pixel 10 (259px) with '3333' (~36px) & '$2.67' (~41px)
  assert.equal(sigCostFits({ boxW: 192, sigW: 36, costW: 41 }), true, 'laptop fits inline');
  assert.equal(sigCostFits({ boxW: 180, sigW: 36, costW: 41 }), true, 'iPad Chrome fits inline');
  assert.equal(sigCostFits({ boxW: 259, sigW: 62, costW: 48 }), true, 'Pixel 10 fits ooooooo + $14.00 inline');
  // Tight boxes (laptop-frame 148px, 320px phone 139px): falls back to tooltip so centre tap stays clear
  assert.equal(sigCostFits({ boxW: 148, sigW: 36, costW: 41 }), false, 'laptop-frame 148px uses tooltip fallback');
  assert.equal(sigCostFits({ boxW: 139, sigW: 36, costW: 41 }), false, '320px phone uses tooltip fallback');
  // Long signature in medium box: hides inline so text is never clipped
  assert.equal(sigCostFits({ boxW: 180, sigW: 110, costW: 41 }), false, 'long signature hides inline badge');
  assert.equal(sigCostFits({ boxW: 0, sigW: 20, costW: 41 }), false, 'zero width hides inline badge');
});

// ------------------------------------------------------------------ 4. Poincaré disk SVG favicon & build.mjs allowlist
test('n-1214-090301: page template carries an inline Poincaré-disk SVG favicon and build.mjs rejects non-SVG/external <link>', (t) => {
  const html = read('src/page.template.html');
  const m = html.match(/<link\b[^>]*>/gi) || [];
  assert.equal(m.length, 1, 'exactly one <link> tag in page.template.html');
  assert.match(m[0], /\brel="icon"/);
  assert.match(m[0], /\btype="image\/svg\+xml"/);
  const hrefM = m[0].match(/\bhref="data:image\/svg\+xml,([^"]+)"/);
  assert.ok(hrefM, 'inline SVG data URI');
  const svg = decodeURIComponent(hrefM[1]);
  assert.match(svg, /^<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*viewBox="0 0 64 64"/);
  assert.ok(svg.includes('<circle') && svg.includes('<path') && svg.includes('A'), 'contains disk boundary and hyperbolic circular arcs');

  // Verify tools/build.mjs accepts the inline icon and still refuses external <link>
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-fav-build-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (rel, content) => {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  };
  const copy = (rel) => {
    const dst = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), dst);
  };
  put('package.json', '{"name":"fav-fixture","type":"module"}\n');
  put('src/page.css', 'body { margin: 0; }\n');
  put('src/page.js', 'console.log(1);\n');
  put('src/orbiflow-coi-sw.js', 'self.addEventListener("fetch", () => {});\n');
  copy('tools/build.mjs');
  copy('tools/lib/esbuild.mjs');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const esb = findEsbuildBin(ROOT);
  if (esb) env.ESBUILD_BIN = esb;

  // Good: inline SVG icon link succeeds
  put('src/page.template.html', `<!doctype html><html><head><meta charset="utf-8">${m[0]}<style>/*__INLINE_CSS__*/</style></head><body><script>/*__INLINE_JS__*/</script></body></html>\n`);
  const okRun = spawnSync(process.execPath, [path.join(dir, 'tools', 'build.mjs'), '--out-dir', path.join(dir, 'out-ok'), '--skip-gen', '--quiet'], { cwd: dir, env, encoding: 'utf8' });
  assert.equal(okRun.status, 0, okRun.stderr);
  assert.ok(fs.readFileSync(path.join(dir, 'out-ok', 'index.html'), 'utf8').includes(m[0]));

  // Bad: external stylesheet or external favicon link is still refused
  for (const badLink of [
    '<link rel="stylesheet" href="https://example.com/a.css">',
    '<link rel="icon" href="favicon.ico">',
    '<link rel="icon" href="data:image/svg+xml,https://evil.example/x">',
  ]) {
    put('src/page.template.html', `<!doctype html><html><head><meta charset="utf-8">${badLink}<style>/*__INLINE_CSS__*/</style></head><body><script>/*__INLINE_JS__*/</script></body></html>\n`);
    const badRun = spawnSync(process.execPath, [path.join(dir, 'tools', 'build.mjs'), '--out-dir', path.join(dir, 'out-bad'), '--skip-gen', '--quiet'], { cwd: dir, env, encoding: 'utf8' });
    assert.notEqual(badRun.status, 0, `must reject ${badLink}`);
    assert.match(badRun.stderr, /a <link> tag is left/);
  }
});

// ------------------------------------------------------------------ 5. Fricke–Macbeath surface (ooooooo)
test('n-1214-091417: Fricke–Macbeath surface (ooooooo) is live in catalog BOARDS and opens its dedicated info card', () => {
  const entry = FAMOUS.entries.find((e) => e.id === 'ooooooo');
  assert.ok(entry && entry.sig === 'ooooooo' && entry.cat === 'surfaces-moduli' && entry.story === true);
  assert.ok(BOARDS['surfaces-moduli'][0].lines[0].includes('ooooooo'), 'stands in the handles tray of surfaces-moduli');
  const tree = famousTree((a) => { const r = parseSignature(a); return r.orders ? { text: a } : { error: r.error }; });
  assert.equal(tree.entries.find((e) => e.id === 'ooooooo').live, true);
  const resolved = cardFor(parseSignature('ooooooo'));
  assert.deepEqual(resolved, { id: 'ooooooo', own: true });
  const card = CARDS.ooooooo;
  assert.equal(card.name, 'Fricke–Macbeath surface');
  assert.match(card.hook, /seven handles/i);
  assert.match(card.hook, /504/);
  assert.ok(card.events.some((ev) => /Fricke/.test(ev.head) && ev.y === 1899));
  assert.ok(card.events.some((ev) => /Macbeath/.test(ev.head) && ev.y === 1965));
  assert.ok(card.events.some((ev) => /Serre/.test(ev.head) && ev.y === 1990));
  assert.ok(CARDS['kind-closed'].kin.some((k) => k.id === 'ooooooo' && /Fricke–Macbeath/.test(k.why)));
});
