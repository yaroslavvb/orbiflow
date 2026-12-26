// *238c in the address: the group of the triangle 2 3 8 with three colours that its mirrors permute. A view goes with colours there (tree.js, advanceStar238cPerm), for the page tells it from whatever tile the middle is
// on. An address said the view alone, and a link made after a drag opened in other colours (found Thu 24 Dec 2026, with the hand on the open tile: src/page-open-hand.js). DESIGN_PRINCIPLES.md, 5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cutsOf, decode, doCut, encode, featuresOf, makeModel, piecesOf, rangeOf, refresh, refreshView, setLen, setTw, settle } from '../src/model.js';
import { apply, mul, rot, tx } from '../src/hyp.js';
import { tcGroup } from '../src/tc-kernel.js';
import { precoded } from '../tools/jets-list.mjs';
import { findEsbuildBin, REPO_ROOT } from '../tools/lib/esbuild.mjs';
import { rng } from './support.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { build } from '../src/figure-layout.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { foldPoint } from '../src/fluid-domain-fold.js';

const EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, OPTS = { prints: ['chain'], eye0: EYE, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
function addressOf(m, more = {}) {
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  return fullAddress({ m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', print: { kind: 'chain', theta: [] }, patZoom: 1, viewOffset: [0, 0], stageView: EYE, eye0: EYE, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, playPath: null, ...more });
}
const opened = (words) => { const m = decode(words), { colorPerm } = lookOf('#' + words, m, OPTS); if (colorPerm) m.st.colorPerm = colorPerm; return m; };       // (src/page-load.js, load)
const slide = (m, M) => { m.st.view = mul(M, m.st.view); refreshView(m); settle(m); };
/** The colour that each of eighty places of the picture has. */
function inksOf(m) { const domain = baseFluidDomain(m), T = picToDomMatrix(m, domain); return Array.from({ length: 80 }, (_, k) => foldPoint(domain, apply(mul(T.M, mul(rot(2.4 * k), tx(0.04 * k + 0.011))), [0, 0, 1]), 48, T.colorPerm).colorId).join(''); }

test('a link made after a drag opens in the same colours', () => {
  const m = makeModel('*238c'), seen = new Set();
  assert.doesNotMatch(addressOf(m), /dp=/, 'as it opens there is nothing to say');
  for (let k = 0; k < 14; k++) {
    slide(m, mul(mul(rot(k), tx(0.9)), rot(0.3)));
    const words = addressOf(m), again = opened(words);
    seen.add(m.st.colorPerm.join(''));
    assert.equal(/&dp=/.test(words), m.st.colorPerm.join('') !== '012', words);
    assert.equal(inksOf(again), inksOf(m), `${k}: ${words}`);
    assert.equal(addressOf(again), words, 'and the same words again');
  }
  assert.ok(seen.size >= 4, `${seen.size} orders of the three`);
});

test('and one made while a hand has slid the open tile has those of before it, for the view is told from there', () => {
  const m = makeModel('*238c');
  for (let k = 0; m.st.colorPerm.join('') === '012'; k++) slide(m, mul(rot(k), tx(0.8)));
  const { view, root, colorPerm: perm } = m.st, before = addressOf(m), hand = { by: tx(2.4), view: view.slice(), root, perm: perm.slice(), zoom: 1, off: [0, 0], now: { zoom: 1, off: [0, 0] } }, was = inksOf(m);
  slide(m, hand.by);
  const words = addressOf(m, { hand, unfPos: 0.62 });
  assert.equal(new URLSearchParams(words).get('dp'), perm.join(''));
  assert.equal(new URLSearchParams(words).get('v'), new URLSearchParams(before).get('v'));
  assert.equal(inksOf(opened(words)), was);
});

test('what is no order of three colours is not taken, nor any of a surface that has none', () => {
  for (const dp of ['', '012345', '011', '333', 'abc', '01']) assert.equal(lookOf(`#k=*238c&dp=${dp}`, makeModel('*238c'), OPTS).colorPerm, null, dp);
  assert.deepEqual(lookOf('#k=*238c&dp=201', makeModel('*238c'), OPTS).colorPerm, [2, 0, 1]);
  for (const sig of ['3333', '442', '532', '23']) assert.equal(lookOf(`#k=${sig}&dp=201`, makeModel(sig), OPTS).colorPerm, null, sig);
});

// ---- "Time + Color" in an address: the offsets are said by the places of the surface's generators in their list (tc-group.js, standardGens), and so that list is one and the same in the browser that
// made a link and in the one that opens it. Until Fri 25 Dec 2026 those that go equally far stood in it by their last digits: half a period on the first mirror of ∗222 was on another one on the iPad, and the
// link of the square torus, which says its side as 1.41421, had its colours turned by a quarter.

// (four handles, and seven: the far walls are off by up to 7e-4, and each browser finds another number of generators. QUEUE.md)
const LISTED = precoded().filter((sig) => !['oooo', 'ooooooo'].includes(sig));
/** The generators in their order: of what kind each is, and where it takes the piece's own point. */
const listOf = (m) => { const grp = m.kind === 'B' ? null : tcGroup(baseFluidDomain(m)); return grp ? grp.std.map((g) => [g.what.type + (g.what.order || ''), ...apply(g.M, grp.p0)]) : []; };
const alike = (a, b) => a.length === b.length && a.every((g, i) => g[0] === b[i][0] && [1, 2, 3].every((k) => Math.abs(g[k] - b[i][k]) < 1e-3 * (1 + Math.abs(g[k]))));
const told = (list) => list.map(([type, ...q]) => `${type} to ${q.map((v) => v.toFixed(3))}`).join(', ');

/** What `does()` gives where the last digit of each sine and root is another, by a step or none: always the same one for the same number, as a browser has it. */
function elsewhere(seed, does) {
  const names = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'exp', 'expm1', 'log', 'log1p', 'pow', 'hypot', 'cbrt'], was = names.map((k) => Math[k]);
  const at = new Float64Array(1), half = new Int32Array(at.buffer);
  names.forEach((k, i) => { Math[k] = (...a) => { const v = was[i](...a); at[0] = v; return Number.isInteger(v) ? v : v * (1 + ((Math.imul(half[0] ^ seed ^ i, 0x5bd1e995) >>> 13) % 3 - 1) * Number.EPSILON); }; });
  try { return does(); } finally { names.forEach((k, i) => { Math[k] = was[i]; }); }
}

test('a surface lists the same generators in the same order whatever the last digits of a browser\'s sines and roots are', () => {
  const other = [];
  let moved = 0;
  for (const sig of LISTED) {
    const here = listOf(makeModel(sig));
    for (const seed of [1, 77, 4099]) {
      const there = elsewhere(seed, () => listOf(makeModel(sig)));
      if (!alike(here, there)) other.push(`${sig}: ${told(here)}; there ${told(there)}`);
      if (there.some((g, i) => g.some((x, k) => k && here[i] && x !== here[i][k]))) moved++;
    }
  }
  assert.deepEqual(other, []);
  assert.ok(moved > 200, `the digits were others in ${moved} lists of ${3 * LISTED.length}`);
});

// (Node has Chrome's engine. A Mac has the shell of WebKit's, which every browser on the iPad runs by)
const JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc', esbuild = findEsbuildBin();
test('and WebKit\'s engine, the iPad\'s, lists the ones that Chrome\'s does', { skip: !fs.existsSync(JSC) ? 'WebKit\'s shell is on a Mac alone' : !esbuild && 'no esbuild here' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gens-in-webkit-')), file = path.join(dir, 'all.js');
  try {
    const entry = `import { makeModel } from './src/model.js'; import { baseFluidDomain } from './src/fluid-domain.js'; import { tcGroup } from './src/tc-kernel.js'; import { apply } from './src/hyp.js';
      const listOf = ${listOf}; print(JSON.stringify(${JSON.stringify(LISTED)}.map((sig) => listOf(makeModel(sig)))));`;
    execFileSync(esbuild, ['--bundle', '--format=iife', '--platform=browser', '--log-level=error', '--banner:js=globalThis.performance ??= { now: () => 0 }; globalThis.console ??= { log: print, warn: print, error: print };', `--outfile=${file}`], { cwd: REPO_ROOT, input: entry });
    const there = JSON.parse(execFileSync(JSC, [file], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n').pop());
    assert.deepEqual(LISTED.flatMap((sig, i) => { const here = listOf(makeModel(sig)); return alike(here, there[i]) ? [] : [`${sig}: ${told(here)}; there ${told(there[i])}`]; }), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the page that a surface\'s own address opens lists them so too, as it opens and with its sliders moved', () => {
  const lot = rng(20), other = [];
  let asked = 0;
  const ask = (m) => { const words = encode(m), here = listOf(m), there = listOf(decode(words)); asked++; if (!alike(here, there)) other.push(`${words}: ${told(here)}; there ${told(there)}`); };
  for (const sig of LISTED) {
    const m = makeModel(sig), cuts = cutsOf(m);
    ask(m);
    for (let k = 0; k < 3 && cuts.length; k++) {
      const { lo, hi } = rangeOf(m);
      for (const c of cuts) { setLen(m, c.id, Math.min(hi, Math.max(lo, c.len * (0.7 + 0.7 * lot()))), true); if (lot() < 0.5) setTw(m, c.id, Math.floor(8 * lot()) / 16, true); }
      refresh(m); ask(m);
    }
  }
  assert.deepEqual(other, []);
  assert.ok(asked >= 300, `${asked} addresses`);
});

// (a turn about a cusp has trace 3, and of a far one's matrix the trace was a millionth off: it was taken for a turn about a point, which
//  stands first in the list, in the page that made a link or in the one that opened it. Fri 25 Dec 2026)
test('and after a cut on a surface with cusps, whose walls lie far out: no cusp is listed as a point', () => {
  const other = [];
  let asked = 0;
  for (const sig of ['oiii', 'iiii', 'iiiii', '23ii']) {
    const ends = featuresOf(makeModel(sig)).map((f) => f.end), points = sig === '23ii' ? 2 : 0;
    for (const [i, a] of ends.entries()) for (const b of ends.slice(i + 1)) for (const len of [0, 5]) {
      const m = makeModel(sig);
      try { doCut(m, a, b); } catch { continue; }                       // (there is none round those two)
      if (len) { setLen(m, cutsOf(m).at(-1).id, len, true); refresh(m); }
      const words = encode(m), here = listOf(m), there = listOf(decode(words));
      asked++;
      if (!alike(here, there) || here.filter((g) => g[0].startsWith('turn')).length > points) other.push(`${words}: ${told(here)}; there ${told(there)}`);
    }
  }
  assert.deepEqual(other, []);
  assert.ok(asked >= 50, `${asked} cuts`);
});
