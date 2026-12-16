import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeModel, shift, cuspDepth, funnelDepth, CUSP_DEPTH_MAX, FUNNEL_DEPTH_MAX } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { dist, ORIGIN } from '../src/hyp.js';
import { specialPointsOf, findSpecialTarget } from '../src/centre-pop.js';

const read = (rel) => fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('n-1216-102217: specialPointsOf enumerates Origin + distinct special points across H, E, S, and B', () => {
  const cases = [
    ['3333', ['origin', 'P3', 'Q3', 'R3', 'S3']],
    ['*642', ['origin', '∗6', '∗4', '∗2']],
    ['23i', ['origin', 'P2', 'Q3', 'R∞']],
    ['*23i', ['origin', '∗2', '∗3', '∗∞']],
    ['o33', ['origin', 'P3', 'Q3', 'o⁻', 'o⁺']],
    ['2*34', ['origin', 'P2', '∗3', '∗4']],
    ['o*23', ['origin', 'o⁻', 'o⁺', '∗2', '∗3']],
    ['23f', ['origin', 'P2', 'Q3', 'f']],
    ['*|*|*', ['origin', '∗|₁', '∗|₂', '∗|₃'].map((x) => x.replace('∗', ''))],
    ['2222', ['origin', 'P2', 'Q2', 'R2', 'S2']],
    ['*632', ['origin', '∗6', '∗3', '∗2']],
    ['o', ['origin', 'o⁻', 'o⁺']],
    ['*532', ['origin', '∗5', '∗3', '∗2']],
    ['332', ['origin', 'P3', 'Q3', 'R2']],
    ['x', ['origin', '×']],
    ['23', ['origin']],
  ];
  for (const [sig, want] of cases) {
    const m = makeModel(sig);
    const pts = specialPointsOf(m);
    assert.equal(pts[0].kind, 'origin', `${sig}: first item is Origin`);
    const got = [pts[0].kind, ...pts.slice(1).map((p) => p.label)];
    assert.deepEqual(got, want, `${sig}: special points match`);
  }
});

test('n-1216-102217: findSpecialTarget resolves concrete H/E/S points within depth limits', () => {
  for (const sig of ['3333', '*642', '23i', '*23i', 'o33', '2*34', '23f', '2222', '*632', 'o', 'xx', '*532', '332', 'x']) {
    const m = makeModel(sig);
    const sc = scene(m, 8, { cache: false });
    const pts = specialPointsOf(m).filter((p) => p.kind !== 'origin');
    assert.ok(pts.length > 0, `${sig}: has special points`);
    for (const pt of pts) {
      const target = findSpecialTarget(m, pt, sc);
      assert.ok(target, `${sig} -> ${pt.label}: target found`);
      assert.equal(target.kind, m.kind, `${sig} -> ${pt.label}: geometry matches`);
      if (m.kind === 'H') {
        assert.ok(target.S && target.S.length === 9 && target.S.every(Number.isFinite), `${sig} -> ${pt.label}: finite slide`);
        const probe = makeModel(sig);
        shift(probe, target.S);
        assert.ok(cuspDepth(probe) <= CUSP_DEPTH_MAX + 1e-6, `${sig} -> ${pt.label}: within CUSP_DEPTH_MAX`);
        assert.ok(funnelDepth(probe) <= FUNNEL_DEPTH_MAX + 1e-6, `${sig} -> ${pt.label}: within FUNNEL_DEPTH_MAX`);
      } else if (m.kind === 'S') {
        const norm = Math.hypot(target.p[0], target.p[1], target.p[2]);
        assert.ok(Math.abs(norm - 1) < 1e-6, `${sig} -> ${pt.label}: unit sphere point`);
      } else if (m.kind === 'E') {
        assert.ok(Number.isFinite(target.p[0]) && Number.isFinite(target.p[1]), `${sig} -> ${pt.label}: finite Euclidean point`);
      }
    }
  }
  // Check that shifting by target.S on 3333 places the target cone at ORIGIN
  const m3 = makeModel('3333');
  const q3 = specialPointsOf(m3).find((p) => p.label === 'Q3');
  const tgt = findSpecialTarget(m3, q3, scene(m3, 8, { cache: false }));
  shift(m3, tgt.S);
  const scAfter = scene(m3, 4, { cache: false });
  const nearest = scAfter.cones.filter((c) => c.f === q3.f).sort((a, b) => a.p[2] - b.p[2])[0];
  assert.ok(nearest && dist(ORIGIN, nearest.p) < 1e-5, '3333 Q3 sits at ORIGIN after centering');
});

test('n-1216-093511: print-pair unifies Scrolls + Clocks into one segmented card with divider', () => {
  const css = read('src/page.css');
  assert.match(css, /\.print-pair\s*\{\s*display:\s*flex;\s*align-items:\s*stretch;\s*gap:\s*0;/);
  assert.match(css, /\.print-pair\s*>\s*\[data-print="scrolls"\]:not\(\[hidden\]\)\s*\+\s*\[data-print="clocks"\]\s*\{\s*border-left:\s*1px solid var\(--hairline\);/);
  assert.match(css, /\.print-menu\.tuning\s+\.print-pair\s*\{\s*visibility:\s*hidden;/);
});

test('n-1216-101756: pen-ring avoids layout thrash and installPenHover uses pointerrawupdate + getCoalescedEvents + translate3d', () => {
  const css = read('src/page.css');
  const ui = read('src/page-ui-input.js');
  assert.match(css, /\.pen-ring\s*\{[^}]*contain:\s*layout style size;/);
  assert.doesNotMatch(css, /\.pen-ring\[data-act="(?:tap|draw)"\][^}]*\b(?:width|height|margin)\s*:/);
  assert.match(ui, /addEventListener\('pointerrawupdate'/);
  assert.match(ui, /getCoalescedEvents/);
  assert.match(ui, /translate3d\(/);
});

test('n-1216-110419: unfoldview exposes toggle() and both guest views + page-ui-input handle Space', () => {
  const unf = read('src/unfoldview.js');
  const zip = read('src/zipview.js');
  const ui = read('src/page-ui-input.js');
  assert.match(unf, /toggle\(\)\s*\{\s*if\s*\(open\)\s*toggle\(\);\s*\}/);
  assert.match(unf, /ev\.code === 'Space'/);
  assert.match(zip, /ev\.code === 'Space'/);
  assert.match(ui, /unfNow\.toggle\(\)/);
  assert.match(ui, /guestKinds\.press\(\)/);
});
