// The Scrolls take the colours of "Time + Color", as the Clocks do, and stand still. His note of Sat 12 Dec 2026,
// 22:00: "the scrolls view should have the color offset editor, just like I have in Clockwork. Essentially it's the
// same symbol, but ... The scrolls is just a single scroll, without animation, and it should support the colorings."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeModel, doCut } from '../src/model.js';
import { baseFluidDomain, scrollLayoutDomain, tcPlanOn, tcSigOf, tcSetRetryMs, picToPieceRaw } from '../src/fluid-domain.js';
import { scrollFrameAfter, scrollToPiece } from '../src/scroll-frame.js';
import { createClocksView } from '../src/clocks-view.js';
import { tcSet, tcClear, tcInfo, tcText, tcGet } from '../src/tc-store.js';
import { tcGroup, tcGenSets, tcRows } from '../src/tc-kernel.js';
import { offsetsWith } from '../src/tc-group.js';
import { tcSummary, inkCss as keyCss } from '../src/tc-ui.js';
import { inkCss as drawCss } from '../src/draw-paint.js';
import { clockInk } from '../src/ink-palette.js';
import { takesTc } from '../src/print-kinds.js';
import { chartGeom, project, unproject } from '../src/chart.js';
import { pageSrc, uiSrc } from './support/page-src.js';

tcSetRetryMs(0);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const W = 800, H = 640;
const ctx = { save() {}, restore() {}, setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {}, arc() {}, stroke() {} };

/** A pane of the surface's geometry, as the page's is: the plane, the globe, Poincaré's disc. */
function paneOf(m, scale) {
  const base = { rect: () => ({ width: W, height: H }), unitAt: () => 0.01, zoom: 1 };
  if (m.kind === 'H') { const G = chartGeom('disc', W, H); return { ...base, chart: 'disc', hypGeom: () => G, toScreen: (p) => project(G, p), toPoint: (x, y) => unproject(G, x, y) }; }
  if (m.kind === 'E') return { ...base, euclidChart: 'plane', toScreen: (p) => [W / 2 + scale * p[0], H / 2 - scale * p[1]], toPoint: () => null };
  const Rpx = 0.47 * H, G = { Rpx, cx: W / 2, cy: H / 2 };
  return { ...base, sphereChart: 'globe', sphereGeom: () => G, toScreen: (p) => (p[2] < 0 ? null : [G.cx + Rpx * p[0], G.cy - Rpx * p[1]]), toPoint: () => null };
}

/** The print over the surface as it stands, after one drawing of it. `still`: the Scrolls; else the Clocks at the time t. */
function drawn(t, m, base, still, at = 0) {
  const saved = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  t.after(() => { if (saved === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = saved; });
  const grp = tcGroup(base), disc = paneOf(m, 90 / Math.max(0.4, grp.scale || 1));
  const view = createClocksView({
    canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: (mm, b) => tcPlanOn(mm, b), getDisc: () => disc,
    rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece,
  });
  view.setOn(true, still);
  if (still) view.sync(); else view.seek(at);
  const s = view.state();
  assert.ok(s.at.length > 0 && !s.problem, `${s.problem}`);
  return s;
}

/** A colouring that fits the surface and moves some colour, and a timing beside it where one fits: offsets of its standard generators. */
function assign(m, base, { color = true, time = false } = {}) {
  const rows = tcRows(base, 0), k = tcGenSets(base)[0].length, none = new Array(k).fill(0);
  const find = (counts) => { for (const n of counts) for (let i = 0; i < k; i++) { const d = offsetsWith(rows, none, n, i, 1); if (d && d.some((x) => x)) return { n, d }; } return null; };
  const c = color ? find([2, 3, 4, 5]) : null, s = time ? find([3, 2, 4, 5]) : null;
  if ((color && !c) || (time && !s)) return false;
  tcSet({ sig: tcSigOf(m), set: 0, generic: false, perms: [], n: c ? c.n : 1, col: c ? c.d : none, m: s ? s.n : 1, time: s ? s.d : none });
  return true;
}
const spots = (s) => new Map(s.at.map((p) => [Math.round(p.x * 4) + ',' + Math.round(p.y * 4), p.vi]));
const beside = (map, key) => { const [x, y] = key.split(',').map(Number); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const v = map.get((x + i) + ',' + (y + j)); if (v !== undefined) return v; } return undefined; };

const SURFACES = ['2222', '333', '442', '*442', '*333', '4*2', '22x', '**', 'xx', 'o', 'ii', '*ii', '22i', '2.', '*3.', '4.', '*6.', '332', '432', '*332', '*432', '3*2', 'x', '*225', '3333', '2223', '*2223', '222x', '2*23', '*23i', '24i', 'oo'];

test('the Scrolls in a colouring: every scroll where it stood, each full, in the colour the Clocks give that copy', (t) => {
  let colored = 0, timed = 0;
  for (const sig of SURFACES) {
    const m = makeModel(sig), base = baseFluidDomain(m);
    tcClear();
    const plain = drawn(t, m, base, true);
    assert.equal(new Set(plain.classes.map((k) => k.colour)).size, 1, `${sig}: one colour as it opens`);
    for (const how of [{ color: true }, { color: true, time: true }]) {
      if (!assign(m, base, how)) continue;
      const s = drawn(t, m, base, true), c = drawn(t, m, base, false, 1.1), label = `${sig} ${tcText()}`;
      assert.equal(tcInfo().problem, '', label);
      const P = spots(plain), S = spots(s), C = spots(c);
      assert.equal(s.at.length, plain.at.length, `${label}: as many scrolls`);
      for (const [key] of S) assert.notEqual(beside(P, key), undefined, `${label}: each where one stood`);
      assert.ok(s.classes.every((k) => k.phase === 0.5), `${label}: every scroll is full, whatever its copy's offset in time`);
      assert.ok(new Set(s.classes.map((k) => k.colour)).size > 1, `${label}: in more than one colour`);
      const ink = (st, vi) => st.classes[vi].ink.join();
      for (const [key, vi] of S) { const v2 = beside(C, key); assert.ok(v2 !== undefined && ink(s, vi) === ink(c, v2), `${label}: the copy at ${key} has the Clocks' colour`); }
      if (how.time) { timed++; assert.ok(new Set(c.classes.map((k) => k.phase.toFixed(4))).size > 1, `${label}: (the Clocks do show the times)`); }
      colored++;
    }
  }
  tcClear();
  assert.ok(colored >= 40 && timed >= 16, `${colored} colourings, ${timed} of them with a timing`);
});

// (until Fri 25 Dec 2026 Draw took the palette of eight for every count: of two colours the card's second key was orange and
//  Draw's second ink violet)
test('Draw lays the colours of the card\'s keys, which the Clocks and the Scrolls have too, however many there are', () => {
  const rgb = (text) => text.match(/\d+/g).map(Number), ofClock = (n, c) => clockInk(n, c).map((x) => Math.round(255 * x));
  for (let n = 2; n <= 8; n++) {
    const all = Array.from({ length: n }, (_, c) => c), keys = all.map((c) => rgb(keyCss(n, c)));
    const tc = { n, vals: [{ p: all }, { p: all.map((c) => (c + 1) % n) }] };
    for (const c of all) {
      const ink = rgb(drawCss('c' + c, tc, 0)), far = keys.map((key) => Math.hypot(...key.map((x, i) => x - ink[i])));
      assert.deepEqual(ink, ofClock(n, c), `${n} colours: ink ${c + 1} is the Clocks'`);
      assert.equal(far.indexOf(Math.min(...far)), c, `${n} colours: and of the card's keys it is number ${c}`);
      assert.equal(drawCss('c' + c, tc, 1), drawCss('c' + ((c + 1) % n), tc, 0), `${n} colours: a copy one colour on has the next key's`);
    }
  }
  for (let c = 0; c < 8; c++) assert.deepEqual(rgb(drawCss('c' + c, null, 0)), ofClock(8, c), 'with no colours on, the page\'s eight');
});

test('a timing alone leaves the Scrolls as they are, and the key says nothing of it there', (t) => {
  for (const sig of ['333', '332', '3333']) {
    const m = makeModel(sig), base = baseFluidDomain(m);
    tcClear();
    const plain = drawn(t, m, base, true);
    assert.ok(assign(m, base, { color: false, time: true }), sig);
    const s = drawn(t, m, base, true);
    assert.deepEqual([...new Set(s.classes.map((k) => k.ink.join()))], [plain.classes[0].ink.join()], `${sig}: the one colour they open in`);
    assert.ok(s.classes.every((k) => k.phase === 0.5));
    assert.match(tcSummary(), /^period ÷ \d+$/);
    assert.equal(tcSummary(tcGet(), false), '', 'nothing of it for a print that stands still');
  }
  tcClear();
});

test('after a cut the colored Scrolls stand where the plain ones do', (t) => {
  for (const [sig, i, j] of [['3333', 0, 1], ['3333', 1, 2], ['22222', 0, 3], ['23ii', 2, 3]]) {
    const m = makeModel(sig), before = { ...m }, base0 = scrollLayoutDomain(m);
    doCut(m, { f: i }, { f: j });
    const frame = scrollFrameAfter(before, base0, m, scrollLayoutDomain(m)), base = scrollLayoutDomain(m, frame, baseFluidDomain(m));
    tcClear();
    const plain = drawn(t, m, base, true), P = spots(plain);
    assert.ok(assign(m, base), sig);
    const s = drawn(t, m, base, true);
    assert.equal(tcInfo().problem, '');
    assert.ok(new Set(s.classes.map((k) => k.colour)).size > 1);
    for (const [key] of spots(s)) assert.notEqual(beside(P, key), undefined, `${sig}, cut ${i} ${j}: each where one stood`);
  }
  tcClear();
});

test('one rule says which prints take an assignment, and the key, the address and the fluid read it', () => {
  assert.deepEqual(['jets', 'chain', 'scrolls', 'drops', 'commas', 'weave', 'kagome', 'pebbles', 'fields', 'waves', 'fluid', 'clocks'].filter(takesTc), ['jets', 'scrolls', 'fields', 'clocks']);
  const page = pageSrc(), ui = uiSrc(), addr = read('src/page-address.js');
  assert.ok(page.includes('tcSetLiveTest(() => takesTc(print.kind));'));
  assert.ok(ui.includes("printTcEl.hidden = (!!m && m.kind === 'B') || !takesTc(kind);"));
  assert.ok(addr.includes("if (takesTc(print.kind) && tc) words.push('tc=' + tc);"));
  for (const src of [page, ui, addr]) assert.doesNotMatch(src, /kind === 'jets' \|\| [\w.]*kind === 'clocks'/, 'nobody spells the list out again');
  assert.ok(page.includes("still: () => print.kind === 'scrolls',"));
});
