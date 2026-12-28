// Up a cusp the zoom window of the hyperbolic display stands aside (his note of Tue 8 Dec 2026, a still of 24 with a
// cusp: "something weird is happening with jets in this orbifold"). The picture up a cusp is the cusp's own solver's
// ink (fluid-cusp-gl.js), blended in by the display over s in [0.60, 0.95]. The window (fluid-hyp-zoom-gl.js) is fed
// by the disc's grid alone: laid over the cusp it showed the cusp's wells as flat discs, one inside another, with a
// seam where the window ended. So the display lays the window on by one minus the cusp ink's share of the pixel.
// These tests hold the shaders to that; tools/check.mjs looks at the picture itself.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CUSP_DISPLAY_GLSL, HYP_CHILD_SAMPLE_GLSL, DISPLAY_H_FS, DISPLAY_H_FAST_FS, DISPLAY_CACHED_H_FS,
} from '../src/fluid-shaders-display.js';
import { isPureCuspWell } from '../src/fluid-gl-cusps.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';

/** The body of the GLSL function that opens with `head`, braces matched. */
function bodyOf(src, head) {
  const at = src.indexOf(head);
  assert.ok(at >= 0, `no ${head}`);
  const open = src.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open + 1, i);
  }
  assert.fail(`${head} never closes`);
}

test('the cusp blend keeps count of itself: every call is counted, and its weight added where the cusp\'s ink is blended in', () => {
  assert.match(CUSP_DISPLAY_GLSL, /float gCuspWSum = 0\.0;\s*float gCuspWCount = 0\.0;/);
  const blend = bodyOf(CUSP_DISPLAY_GLSL, 'vec4 blendCuspInkH(vec4 base, vec3 q)');
  // (counted before anything can return: a pixel outside every cusp, or of a surface with none, counts with weight 0)
  const firstReturn = blend.indexOf('return'), counted = blend.indexOf('gCuspWCount += 1.0;');
  assert.ok(counted >= 0 && counted < firstReturn, 'the call is counted before the first return');
  // (the weight is the blend's own, added once, just before the blend)
  assert.match(blend, /float w = smoothstep\(0\.60, 0\.95, bestS\);\s*gCuspWSum \+= w;\s*return mix\(base, cInk, w\);/);
  assert.equal(blend.split('gCuspWSum').length - 1, 1, 'the weight is added in one place');
  const share = bodyOf(CUSP_DISPLAY_GLSL, 'float cuspInkShare()');
  assert.match(share, /return gCuspWCount > 0\.0 \? clamp\(gCuspWSum \/ gCuspWCount, 0\.0, 1\.0\) : 0\.0;/);
});

test('the zoom window is laid on by one minus the cusp ink\'s share, and not read at all where the cusp\'s ink is everything', () => {
  const child = bodyOf(HYP_CHILD_SAMPLE_GLSL, 'vec4 applyHypChild(vec4 baseDye, vec2 pos, float mag)');
  const keep = child.indexOf('float keep = 1.0 - cuspInkShare();');
  const out = child.indexOf('if (keep <= 0.002) return baseDye;');
  const read = child.indexOf('sampleDyeClamped(uHypChildDye');
  assert.ok(keep >= 0 && out > keep && read > out, 'the share is read first, the window\'s ink after the way out');
  assert.match(child, /return mix\(baseDye, childCol, edge \* uHypChildParams\.y \* keep\);/);
  // (and nowhere is the window laid on at its full weight any more)
  assert.ok(!/mix\(baseDye, childCol, edge \* uHypChildParams\.y\)/.test(child));
});

test('each hyperbolic display blends the cusps\' ink before it lays the window on, in every one of its paths', () => {
  for (const [name, fs] of [['DISPLAY_H_FS', DISPLAY_H_FS], ['DISPLAY_H_FAST_FS', DISPLAY_H_FAST_FS], ['DISPLAY_CACHED_H_FS', DISPLAY_CACHED_H_FS]]) {
    // (the share is declared before the window that reads it)
    assert.ok(fs.indexOf('float cuspInkShare()') >= 0 && fs.indexOf('float cuspInkShare()') < fs.indexOf('vec4 applyHypChild('), `${name}: the share before the window`);
    const main = bodyOf(fs, 'void main()');
    const calls = [...main.matchAll(/applyHypChild\(/g)].map((m) => m.index);
    assert.ok(calls.length >= 1, `${name} lays the window on`);
    for (const at of calls) {
      const before = main.slice(0, at);
      assert.ok(/blendCuspInkH\(|gCuspWCount = 1\.0;/.test(before), `${name}: a blend of the cusps' ink comes before the window`);
    }
  }
  // (the two that fold a pixel themselves: the still path blends and lays the window on one after the other, the ink first in the colours of its copy where walls change them, which the window's has already)
  for (const fs of [DISPLAY_H_FS, DISPLAY_H_FAST_FS]) {
    assert.match(fs, /dye = blendCuspInkH\(sampleDyeClamped(?:Lod)?\(uDye, uvDom, float\(uDyeRes\), uFilter, mag, ppt, uSimTime(?:,\s*lod,\s*uUseMip)?\), q\);\s*if \(uColorSym != 0\) dye = inkAtRest\(dye, permRest, uvDom, lod\);\s*dye = applyHypChild\(dye, pos, mag\);/);
    // (the shutter's taps: each is blended, so each is counted; the window comes after their mean)
    const main = bodyOf(fs, 'void main()');
    const taps = main.slice(0, main.indexOf('dye = applyHypChild(dye, pos, 0.0);'));
    assert.equal((taps.match(/blendCuspInkH\(tapRaw,/g) || []).length, 1);
    assert.match(taps, /vec4 tapInk = blendCuspInkH\(tapRaw, qTap\);\s*dye \+= uColorSym != 0 \? applyColorSym3\(tapInk, permTap\) : tapInk;/);
  }
  // (the cached display reads the cusp's ink itself, without blendCuspInkH: it says its share in the blend's words)
  const cached = bodyOf(DISPLAY_CACHED_H_FS, 'void main()');
  assert.match(cached, /float w = smoothstep\(0\.60, 0\.95, bestS\);\s*gCuspWSum = w;\s*gCuspWCount = 1\.0;/);
  assert.ok(!/blendCuspInkH\(/.test(cached));
  assert.ok(cached.indexOf('gCuspWCount = 1.0;') < cached.indexOf('applyHypChild('));
});

test('the share is the blend\'s own weight: nothing of the window is lost below the blend, nothing of it shows above', () => {
  // (the arithmetic the shader does, in JS: w = smoothstep(0.60, 0.95, s); keep = 1 - mean of w over the taps)
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const keepOf = (ss) => 1 - ss.reduce((acc, s) => acc + (s > 0.60 ? smooth(0.60, 0.95, s) : 0), 0) / ss.length;
  assert.equal(keepOf([-3]), 1);            // far from every cusp
  assert.equal(keepOf([0.60]), 1);          // where the blend begins
  assert.equal(keepOf([0.95]), 0);          // where the cusp's ink is everything
  assert.equal(keepOf([4.2]), 0);           // up the cusp
  assert.ok(Math.abs(keepOf([0.775]) - 0.5) < 1e-12);   // half-way up the blend
  assert.ok(Math.abs(keepOf([0.2, 4.2]) - 0.5) < 1e-12); // a shutter's taps half in, half out
  // (and the numbers in the shader are those of the blend: one place for each)
  assert.equal((CUSP_DISPLAY_GLSL.match(/smoothstep\(0\.60, 0\.95, bestS\)/g) || []).length, 1);
  assert.match(CUSP_DISPLAY_GLSL, /if \(bestC < 0 \|\| bestS <= 0\.60\) return base;/);
});

// -- the window stands in for the disc's grid: neither takes a well's ink far up a cusp

/** A point of the hyperboloid at the height y (and the place x along) of a cusp whose chart is the plain one. */
const up = (x, y) => [x / y, (1 - x * x - y * y) / (2 * y), (1 + x * x + y * y) / (2 * y)];
const PLAIN = { Finv: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
/** A cusp that sees every point as lying far below it. */
const FAR = { Finv: [1, 0, 0, 0, 40, 0, 0, 0, 40] };
const well = (ys, extra = {}) => ({ kind: 'H', inkOnly: true, deep: 1, radius: 0.1, copies: ys.map((y, i) => ({ q: up(0.1 * i, y) })), ...extra });

test('a well\'s ink is the cusp\'s solver\'s alone when every copy of it stands above s = 1 by more than its radius', () => {
  const E = Math.exp;
  // (s = ln y in the cusp's own chart; the radius 0.1: the cut is at s = 1.1)
  assert.equal(isPureCuspWell(well([E(1.5), E(2.5), E(4)]), [PLAIN], 3, 0.1), true);
  assert.equal(isPureCuspWell(well([E(1.11)]), [PLAIN], 1, 0.1), true);
  assert.equal(isPureCuspWell(well([E(1.09)]), [PLAIN], 1, 0.1), false, 'its edge would reach the blend');
  assert.equal(isPureCuspWell(well([E(1.5), E(0.4)]), [PLAIN], 2, 0.1), false, 'one copy below is enough to keep it');
  assert.equal(isPureCuspWell(well([E(1.5), E(0.4)]), [PLAIN], 1, 0.1), true, 'only the copies that are laid count');
  assert.equal(isPureCuspWell(well([E(1.5)]), [PLAIN], 1, 0.6), false, 'a wider ink reaches further down');
  // (what is not such a well)
  assert.equal(isPureCuspWell(well([E(3)], { inkOnly: false }), [PLAIN], 1, 0.1), false, 'a push is never left out');
  assert.equal(isPureCuspWell(well([E(3)], { deep: 0 }), [PLAIN], 1, 0.1), false, 'nor ink that is not a deep well\'s');
  assert.equal(isPureCuspWell(well([E(3)]), null, 1, 0.1), false);
  assert.equal(isPureCuspWell(well([E(3)]), [], 1, 0.1), false);
  assert.equal(isPureCuspWell(well([]), [PLAIN], 0, 0.1), false);
  assert.equal(isPureCuspWell(null, [PLAIN], 1, 0.1), false);
  // (the deepest of the cusps counts; and only the first four have a solver)
  assert.equal(isPureCuspWell(well([E(3)]), [FAR, PLAIN], 1, 0.1), true);
  assert.equal(isPureCuspWell(well([E(3)]), [FAR, FAR, FAR, FAR, PLAIN], 1, 0.1), false, 'a fifth cusp has no solver to draw it');
});

test('on 24 with a cusp the Jets emit throat jets without synthetic deep wells up to infinity', async () => {
  const { buildJets } = await import('../src/jets.js');
  const m = makeModel(parseSignature('24i')), d = buildFluidDomain(m);
  assert.ok(Array.isArray(d.cusps) && d.cusps.length === 1 && d.cusps[0].Finv.length === 9, 'the domain has its one cusp, with its chart');
  const set = buildJets(m, d);
  const deep = (set.wells || []).filter((w) => w.deep > 0);
  assert.equal(deep.length, 0, 'cusps never inject synthetic deep wells past the mouth');
  // Cusp display shaders fade cusp ink smoothly to zero before uCuspSRange.y rather than smearing to infinity.
  assert.match(CUSP_DISPLAY_GLSL, /bestS < uCuspSRange\.y[\s\S]*smoothstep\(uCuspSRange\.y,\s*uCuspSRange\.y - 0\.65,\s*bestS\)/);
  assert.match(DISPLAY_CACHED_H_FS, /bestS < uCuspSRange\.y[\s\S]*smoothstep\(uCuspSRange\.y,\s*uCuspSRange\.y - 0\.65,\s*bestS\)/);
  // (and no jet's packet is a pure deep cusp well)
  for (const j of set.jets || []) assert.equal(isPureCuspWell({ kind: 'H', copies: j.copies || [], radius: j.radius }, d.cusps, Math.min(12, (j.copies || []).length), j.radius), false);
});
