// Wave 5 UI / layout / Time+Color unit tests:
// 1. n-1214-151148 (+ n-1214-205654): Any permutation compact horizontal colour-cycle selector (no numbers).
// 2. n-1214-095558: On iPad Chrome, lift Unfold/Zip/bottom-stage controls higher so they are not cut off.
// 3. n-1213-091651 (+ 09:20:49): Keep Orbiflow control pane strictly above the picture with solid opaque backing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { tcValidPerms, tcGenSets, tcCheck, tcMend } from '../src/tc-kernel.js';
import { permCycleGroups } from '../src/tc-ui.js';
import { tcClear } from '../src/tc-store.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { makeModel } from '../src/model.js';
import { permId, permCycles, permShift } from '../src/tc-group.js';
import { tcSrc } from './support/page-src.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const baseOf = (sig) => { tcClear(); return baseFluidDomain(makeModel(sig)); };
const allPerms = (n) => {
  const out = [];
  const go = (p, rest) => {
    if (!rest.length) { out.push(p); return; }
    rest.forEach((x, i) => go([...p, x], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  go([], permId(n));
  return out;
};
const tuples = (list, r) => {
  let out = [[]];
  for (let i = 0; i < r; i++) out = out.flatMap((t) => list.map((p) => [...t, p]));
  return out;
};

test('n-1214-151148: permCycleGroups extracts disjoint non-trivial 0-based cycles for coloured cycle chips', () => {
  assert.deepEqual(permCycleGroups([0, 1, 2]), []);
  assert.deepEqual(permCycleGroups([1, 0, 2]), [[0, 1]]);
  assert.deepEqual(permCycleGroups([1, 2, 0]), [[0, 1, 2]]);
  assert.deepEqual(permCycleGroups([2, 0, 1]), [[0, 2, 1]]);
  assert.deepEqual(permCycleGroups([1, 0, 3, 4, 2]), [[0, 1], [2, 3, 4]]);
  assert.deepEqual(permCycleGroups([0, 2, 1, 4, 3]), [[1, 2], [3, 4]]);
});

test('n-1214-151148: tcValidPerms matches exact brute-force homomorphism truth for n = 2, 3 across surfaces and sets', () => {
  const cases = [
    ['*238', 0], ['*238', 1],
    ['22x', 0],
    ['*632', 0], ['*632', 1],
    ['333', 0],
    ['532', 0],
    ['*532', 1],
    ['o', 0],
    ['2223', 0],
    ['23i', 0],
  ];
  for (const [sig, set] of cases) {
    const base = baseOf(sig);
    const gens = tcGenSets(base)[set];
    assert.ok(gens && gens.length > 0, `${sig} set ${set} has generators`);
    for (const n of [2, 3]) {
      const S = allPerms(n);
      const fits = tuples(S, gens.length).filter((t) => tcCheck(base, set, t.map((p) => ({ p, t: 0 })), 1).ok);
      for (let gi = 0; gi < gens.length; gi++) {
        const expectedKeys = new Set(fits.map((t) => t[gi].join('.')));
        const got = tcValidPerms(base, set, n, gi);
        const gotKeys = new Set(got.map((p) => p.join('.')));
        assert.equal(got.length, gotKeys.size, `${sig} set ${set} n=${n} gen ${gi}: no duplicate permutations`);
        assert.deepEqual(got[0], permId(n), `${sig} set ${set} n=${n} gen ${gi}: identity first`);
        assert.deepEqual([...gotKeys].sort(), [...expectedKeys].sort(),
          `${sig} set ${set} n=${n} gen ${gi} (${gens[gi].what.type}): exact valid set`);
      }
    }
  }
});

test('n-1214-151148: tcValidPerms matches exact truth for n = 4 on 2-generator surfaces and non-abelian 532 (n = 5)', () => {
  for (const [sig, set] of [['22x', 0], ['o', 0], ['333', 0], ['*632', 1], ['*238', 1], ['23i', 0]]) {
    const base = baseOf(sig);
    const gens = tcGenSets(base)[set];
    const S = allPerms(4);
    const fits = tuples(S, gens.length).filter((t) => tcCheck(base, set, t.map((p) => ({ p, t: 0 })), 1).ok);
    for (let gi = 0; gi < gens.length; gi++) {
      const expected = new Set(fits.map((t) => t[gi].join('.')));
      const got = tcValidPerms(base, set, 4, gi);
      assert.deepEqual(got.map((p) => p.join('.')).sort(), [...expected].sort(), `${sig} set ${set} n=4 gen ${gi}`);
    }
  }
  // 532 (icosahedral A5) on 5 colors: even-only non-abelian action!
  const b532 = baseOf('532');
  const g532 = tcGenSets(b532)[0];
  const a5 = tcValidPerms(b532, 0, 5, 0);
  const b5 = tcValidPerms(b532, 0, 5, 1);
  assert.equal(a5.length, 25, '532 turn-5 on 5 colors: e + 24 five-cycles');
  assert.equal(b5.length, 21, '532 turn-3 on 5 colors: e + 20 three-cycles');
  // Every returned permutation on 532 must actually mend to a valid homomorphism!
  for (const [gi, list] of [[0, a5.slice(0, 5)], [1, b5.slice(0, 5)]]) {
    for (const p of list) {
      const imgs = g532.map((_, i) => ({ p: i === gi ? p : permId(5), t: 0 }));
      const m = tcMend(b532, 0, imgs, 1, gi);
      assert.equal(m.ok, true, `532 gen ${gi} ${permCycles(p)} extends to valid homomorphism`);
    }
  }
});

test('n-1214-151148: tcValidPerms stays fast, memoized, and includes valid cyclic shifts up to n = 8', () => {
  const b = baseOf('*238');
  const t0 = performance.now();
  const list8 = tcValidPerms(b, 0, 8, 0);
  const dt1 = performance.now() - t0;
  const t1 = performance.now();
  const again = tcValidPerms(b, 0, 8, 0);
  const dt2 = performance.now() - t1;
  assert.ok(list8.length >= 28 && list8.length <= 48, `*238 n=8 valid strip bounded: ${list8.length}`);
  assert.ok(dt1 < 150, `*238 n=8 cold compute fast (${dt1.toFixed(1)} ms)`);
  assert.ok(dt2 < 5, `*238 n=8 memoized read instant (${dt2.toFixed(2)} ms)`);
  assert.deepEqual(again, list8);
  // Torus o on 8 colors: all 7 non-identity cyclic shifts are included
  const bo = baseOf('o');
  const o8 = tcValidPerms(bo, 0, 8, 0);
  const o8Keys = new Set(o8.map((p) => p.join('.')));
  for (let d = 1; d < 8; d++) {
    assert.ok(o8Keys.has(permShift(8, d).join('.')), `o n=8 includes cyclic shift +${d}`);
  }
});

test('n-1214-151148: tc-ui.js & page.css render compact horizontal colour-cycle strips with no digits and no wire picker', () => {
  const ui = tcSrc();
  const css = read('src/page.css');
  assert.match(read('src/tc-group.js'), /export function permCycleGroups\(/);
  assert.match(ui, /function permStripHtml\(/);
  assert.match(ui, /class="tc-perm-strip"/);
  assert.match(ui, /class="tc-chip tc-pchip"/);
  assert.match(ui, /class="tc-pdot"/);
  assert.match(ui, /data-act="perm"/);
  assert.doesNotMatch(ui, /tc-wires|wiresHtml|class="tc-cyc"/, 'bulky wire diagram and numbered cycle input are removed');
  assert.match(css, /\.tc-perm-strip \{[^}]*display:\s*flex;[^}]*flex-wrap:\s*nowrap;[^}]*overflow-x:\s*auto;[^}]*touch-action:\s*pan-x;/);
  assert.match(css, /\.tc-pchip \{[^}]*flex:\s*none;/);
  assert.match(css, /\.tc-pdot \{[^}]*border-radius:\s*50%;/);
  assert.doesNotMatch(css, /\.tc-wires\b|\.tc-cyc\b/, 'obsolete wire and cycle input styles removed');
});

test('n-1214-095558: page.css lifts Unfold/Zip/bottom-stage controls on wide touch screens (iPad) in both normal and fullscreen modes', () => {
  const css = read('src/page.css');
  assert.match(css, /--touch-foot:\s*0px;/, 'default --touch-foot is 0px on desktop/phone');
  assert.match(css, /@media \(min-width: 700px\) and \(pointer: coarse\) \{\s*:root \{ --touch-foot: 28px; \}/, 'iPad/tablet coarse-pointer lifts bottom stage floor by 28px');
  assert.match(css, /--lift:\s*max\(0px,\s*max\(env\(safe-area-inset-bottom,\s*0px\),\s*var\(--touch-foot,\s*0px\)\)\s*-\s*var\(--host-foot,\s*0px\)\);/, 'bleed --lift incorporates --touch-foot without double-lifting over --host-foot');
  assert.match(css, /html\.full \.slot-main > \.stage > \.guest > \.jbar \{ bottom: calc\(8px \+ max\(0px, max\(env\(safe-area-inset-bottom, 0px\), var\(--touch-foot, 0px\)\) - var\(--host-foot, 0px\)\)\); \}/, 'fullscreen .jbar also lifts cleanly on iPad');
  assert.match(css, /html\.full \.slot-main > \.stage > \.guest > \.jpop \{ bottom: calc\(50px \+ max\(0px, max\(env\(safe-area-inset-bottom, 0px\), var\(--touch-foot, 0px\)\) - var\(--host-foot, 0px\)\)\); \}/, 'fullscreen .jpop lifts in step with .jbar');
  assert.match(css, /html\.bleed:not\(\.toy\) \.about-sheet \{ max-height: min\(800px, calc\(100% - 128px - 2 \* var\(--touch-foot, 0px\)\)\); \}/, 'about-sheet stays clear of lifted bottom bar on iPad');
});

test('n-1213-091651: page.css isolates .slot-main canvases and keeps opaque control pane strictly above the picture', () => {
  const css = read('src/page.css');
  assert.match(css, /\.slot-main \{[^}]*isolation:\s*isolate;/, 'base .slot-main isolates internal canvases');
  assert.match(css, /html\.bleed:not\(\.toy\):not\(\.full\) \.app \.slot-main \{[^}]*z-index:\s*0;[^}]*isolation:\s*isolate;/, 'bleed fixed .slot-main isolates canvases at z-index 0');
  const cardMatch = css.match(/html\.bleed:not\(\.toy\) \.app:has\(> \.work\[data-dec="0"\]\)::after \{([^}]*)\}/);
  assert.ok(cardMatch, 'bleed control pane card backing rule exists');
  assert.doesNotMatch(cardMatch[1], /opacity:\s*0\./, 'control pane backing drops opacity translucency (09:20 note)');
  assert.match(cardMatch[1], /z-index:\s*10;/, 'card backing stacks cleanly above isolated .slot-main');
  assert.match(cardMatch[1], /transform:\s*translateZ\(0\);/, 'card backing promotes GPU layer above fixed WebGL canvas on WebKit');
  assert.match(css, /html\.bleed:not\(\.toy\) \.app > \.top, html\.bleed:not\(\.toy\) \.app \.work > \.win > \.bench, html\.bleed:not\(\.toy\) \.app \.work > \.side \{ position: relative; z-index: 11; \}/);
  assert.match(css, /html\.bleed:not\(\.toy\) \.app > \.ctrl-bar \{ position: relative; z-index: 13; \}/);
  assert.match(css, /html\.bleed:not\(\.toy\) \.app \.win-foot \{ position: relative; z-index: 12;/);
});
