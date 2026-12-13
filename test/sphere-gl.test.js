import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mulSO3,
  transpSO3,
  rodriguesSO3,
  logSO3,
  sphereDeltaOmega,
  chooseSphereBlurPlan,
  directSphereTaps,
  directSphereRotations,
  sphereTurnBank,
  traceSphereRibbonOnFace,
  buildDashedRibbons,
} from '../src/sphere-gl.js';
import { makeModel, parseSignature } from '../src/model.js';
import { collarsSphere, sceneSphere } from '../src/sphere.js';

function gcd(a, b) {
  let x = Math.abs(a), y = Math.abs(b);
  while (y) { const t = x % y; x = y; y = t; }
  return x;
}

test('sphere-gl: rodriguesSO3 / logSO3 round-trip across axes and angles', () => {
  const vectors = [
    [0, 0, 0],
    [0.3, 0, 0],
    [0, -0.75, 0],
    [0, 0, 1.1],
    [0.4, -0.6, 0.25],
    [-1.2, 0.8, -0.5],
  ];
  for (const w of vectors) {
    const R = rodriguesSO3(w[0], w[1], w[2]);
    // Verify R^T R = I
    const I = mulSO3(transpSO3(R), R);
    for (let i = 0; i < 9; i++) {
      const want = (i === 0 || i === 4 || i === 8) ? 1 : 0;
      assert.ok(Math.abs(I[i] - want) < 1e-12, `orthogonality failed at ${i}`);
    }
    const back = logSO3(R);
    for (let k = 0; k < 3; k++) {
      assert.ok(Math.abs(back[k] - w[k]) < 1e-10, `logSO3 mismatch on axis ${k}: got ${back[k]} want ${w[k]}`);
    }
  }
});

test('sphere-gl: sphereDeltaOmega recovers exact screen-space angular velocity and shutter direction', () => {
  const prev = rodriguesSO3(0.2, -0.3, 0.1);
  const dt = 1 / 60;
  const omegaTrue = [0.5, 2.4, -0.8];
  const Rstep = rodriguesSO3(omegaTrue[0] * dt, omegaTrue[1] * dt, omegaTrue[2] * dt);
  const cur = mulSO3(Rstep, prev);

  const est = sphereDeltaOmega(prev, cur, dt);
  assert.ok(est);
  assert.ok(Math.abs(est.wx - omegaTrue[0]) < 1e-8);
  assert.ok(Math.abs(est.wy - omegaTrue[1]) < 1e-8);
  assert.ok(Math.abs(est.wz - omegaTrue[2]) < 1e-8);
  assert.ok(Math.abs(est.radPerSec - Math.hypot(...omegaTrue)) < 1e-8);

  // Zero motion returns null
  assert.equal(sphereDeltaOmega(prev, prev, dt), null);
});

// The exposure of a moving frame (Sat 12 Dec 2026): the even average of the picture along the step, from the pose of
// the frame before to this one. Until then pass 1 ran over the whole step centred on this pose and pass 2 over the
// whole step behind it: a tent over [-0.5T, 1.5T], half a step of it ahead of the picture, its ends in clusters.
test('sphere-gl: the moving globe\'s two passes lay n1 * n2 moments at equal distances over exactly the one step back', async () => {
  const { sphereShutterMoments } = await import('../src/sphere-gl.js');
  const T = 1 / 60;
  for (const lowTier of [false, true]) {
    for (const travel of [0.8, 3, 5, 12, 25, 60, 400]) {
      const p = chooseSphereBlurPlan(travel, { lowTier });
      const m = sphereShutterMoments(T, p.n1, p.n2);
      const all = [];
      for (let k = 0; k < p.n1; k++) for (let j = 0; j < p.n2; j++) all.push(m.tau0_1 + k * m.dt1 + m.tau0_2 + j * m.dt2);
      all.sort((a, b) => a - b);
      assert.equal(all.length, p.effective);
      for (let i = 0; i < all.length; i++) {
        const want = (i + 0.5) * T / all.length;
        assert.ok(Math.abs(all[i] - want) < 1e-12, `travel ${travel}${lowTier ? ', low tier' : ''}: moment ${i} of ${all.length} at ${(all[i] / T).toFixed(5)} of the step, not ${(want / T).toFixed(5)}`);
      }
    }
  }
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/sphere-gl.js', import.meta.url), 'utf8');
  assert.ok(src.includes('sphereShutterMoments(T, plan.n1, plan.n2)'), 'the globe\'s two passes take their moments from it');
  // the step is the real one (omega was taken over motion.step), not half of what the pacer calls `open`: the pane's
  // own rule, which a late frame's whole way and a shutter of two frames both read as one step
  assert.ok(src.includes('const tentT = hasMotion ? exposureSpan(motion) : 0;'), 'the exposure is the step the pose made');
  const { exposureSpan } = await import('../src/chain-gl-geom.js');
  assert.equal(exposureSpan({ open: 2 / 60, step: 1 / 60, frameT: 1 / 60 }), 1 / 60, 'Play: a shutter of two frames is the one step');
  assert.equal(exposureSpan({ open: 2 / 60, step: 2 / 60, frameT: 1 / 60 }), 2 / 60, 'a late frame: the whole of its real step');
  assert.equal(exposureSpan({ open: 3 / 60, step: 1 / 60, frameT: 1 / 60 }), 1 / 60, 'and never beyond the pose it came from');
  // the stereographic and Peirce views' one pass: a moment in each of uTaps equal parts of the step, none ahead of it
  assert.ok(src.includes('float u = (float(j) + ph) * invT;'), 'the one-pass views lay their moments over [0, 1] of the step');
  assert.ok(!src.includes('float u = -0.5 + 2.0 * s;') && !src.includes('1.0 - abs(u - 0.5)'), 'and no longer a tent over [-0.5, 1.5]');
});

test('the shutter reuses angular steps without reusing a pose or accumulating roundoff', () => {
  const turn = sphereTurnBank();
  for (const n of [8, 16, 24, 12, 5]) {
    const omega = { wx: 1, wy: -0.4, wz: -0.1 };
    for (let i = 0; i < 4; i++) {
      const dt = (i + 0.5) / (60 * n);
      const a = turn(i, omega, dt);
      assert.equal(a, turn(i, { ...omega }, dt));
      // Individual increments are smaller than the reuse tolerance. Taken
      // together they must still produce a new rotation.
      for (let k = 1; k <= 8; k++) {
        const next = { ...omega, wx: omega.wx + 3e-14 * k / dt };
        const actual = turn(i, next, dt), expected = rodriguesSO3(next.wx * dt, next.wy * dt, next.wz * dt);
        assert.ok(actual.every((x, j) => Math.abs(x - expected[j]) < 1e-13));
        if (k === 8) assert.notEqual(a, actual);
      }
      assert.notEqual(a, turn(i, omega, -dt));
    }
    for (const theta of [0.1, -1.2, 0.55]) {
      const view = rodriguesSO3(theta, 1, 0), T = transpSO3(view);
      assert.deepEqual(directSphereRotations(view, T, omega, 1 / 60, n, turn), directSphereRotations(view, T, omega, 1 / 60, n));
    }
  }
});

test('sphere-gl: a direct turn covers the step at half-pixel pitch with all four spatial samples', () => {
  const view = rodriguesSO3(0.71, -0.62, 0.1), viewT = transpSO3(view);
  const omega = { wx: -1.1, wy: 0.77, wz: -0.19 };
  for (const dpr of [1, 2, 2.25, 2.44, 3]) {
    assert.equal(directSphereTaps(0.749, dpr), 0);
    assert.equal(directSphereTaps(12.01 / dpr, dpr), 0);
    for (const travel of [0.75, 1.2, 3.0879, 4.01 / dpr, 7 / dpr, 10 / dpr, 12 / dpr]) {
      const taps = directSphereTaps(travel, dpr);
      assert.ok(taps >= 8 && taps <= 24 && taps % 4 === 0);
      assert.ok(travel * dpr / taps <= 0.5);
      for (const T of [0, 1 / 120, 1 / 60, 2 / 60]) {
        const { first, stride } = directSphereRotations(view, viewT, omega, T, taps);
        for (let i = 0; i < taps; i++) {
          const t = (i + 0.5) * T / taps;
          const exact = mulSO3(viewT, rodriguesSO3(omega.wx * t, omega.wy * t, omega.wz * t));
          const j = i % 4;
          assert.ok(exact.every((x, k) => Math.abs(first[j][k] - x) < 1e-12));
          first[j] = mulSO3(stride, first[j]);
        }
      }
    }
  }
});

test('sphere-gl: chooseSphereBlurPlan always produces coprime 2-pass tap pairs (n1, n1 + 1) with 30..132 effective moments', () => {
  assert.equal(chooseSphereBlurPlan(0).passes, 0);
  assert.equal(chooseSphereBlurPlan(0.2).passes, 0);
  for (const lowTier of [false, true]) {
    for (const travel of [1, 5, 12, 25, 60]) {
      const p = chooseSphereBlurPlan(travel, { lowTier });
      assert.equal(p.passes, 2);
      assert.equal(gcd(p.n1, p.n2), 1, `n1=${p.n1}, n2=${p.n2} must be coprime`);
      assert.equal(p.effective, p.n1 * p.n2);
      assert.ok(p.effective >= 30);
      assert.ok(p.n1 <= 12 && p.n2 <= 12);
    }
  }
  assert.equal(chooseSphereBlurPlan(30, { lowTier: false }).effective, 132);
  assert.equal(chooseSphereBlurPlan(30, { lowTier: true }).effective, 56);
});

// His note of Fri 11 Dec 2026, 11:24, of ∗532 on the iPad: "I rotated and there was some jitteriness in the beginning".
// The first pass painted a stereographic map, four times as fine at the rim as in the middle, into a texture made anew
// at each frame's own size. The map keeps areas now, and the texture is kept.
test('sphere-gl: the moving globe\'s map holds every point the view shows and where it was a step before, as fine as the screen in the middle of the ball, and takes under half the points it took', async () => {
  const { globeMapWindow } = await import('../src/sphere-gl.js');
  const at = (x, y, z) => { const m = Math.sqrt(2 / (1 + z)); return [x * m, y * m]; };
  const R = 400, dpr = 2;
  let views = 0;
  for (const z of [0.4, 0.7, 1, 1.5, 2.5, 4, 8]) for (const [ox, oy] of [[0, 0], [0.4, -0.2], [-0.9, 0.5]]) for (const turn of [0, 0.02, 0.08, 0.25]) {
    const W = 1376, H = 894, Rpx = R * z, cx = W / 2 + ox * Rpx, cy = H / 2 + oy * Rpx;
    const v = { qx0: Math.max(-1, -cx / Rpx), qx1: Math.min(1, (W - cx) / Rpx), qy0: Math.max(-1, -cy / Rpx), qy1: Math.min(1, (H - cy) / Rpx) };
    const across = Math.max(1536, 2 * Rpx * dpr), w = globeMapWindow({ ...v, turn, across, most: 4096 });
    views++;
    assert.ok(w.side <= 4096 && w.side >= 384 && w.half > 0, `zoom ${z}: a side of ${w.side}`);
    for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) {
      const x = v.qx0 + (v.qx1 - v.qx0) * i / 24, y = v.qy0 + (v.qy1 - v.qy0) * j / 24, r2 = x * x + y * y;
      if (r2 > 1) continue;
      const p = [x, y, Math.sqrt(1 - r2)], s = at(...p), name = `zoom ${z}, at ${x.toFixed(2)}, ${y.toFixed(2)}`;
      assert.ok(Math.abs(s[0] - w.x) <= w.half + 1e-9 && Math.abs(s[1] - w.y) <= w.half + 1e-9, `${name}: in the window`);
      // (the last of the second pass's moments is short of a whole step back, at most 11/12 of it; turned four ways)
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const R3 = rodriguesSO3(ax * turn * 11 / 12, ay * turn * 11 / 12, 0), q = [0, 1, 2].map((k) => R3[3 * k] * p[0] + R3[3 * k + 1] * p[1] + R3[3 * k + 2] * p[2]);
        if (q[2] < -0.44) continue;
        const t = at(...q);
        assert.ok(Math.hypot(...t) <= w.reach + 1e-9, `${name}: the first pass works out what the second one reads`);
        if (w.half < 1.6) assert.ok(Math.abs(t[0] - w.x) <= w.half + 1e-9 && Math.abs(t[1] - w.y) <= w.half + 1e-9, `${name}: in the window a step of ${turn} before`);
      }
    }
    // as fine as the screen: texels to a pixel in the middle of the ball, where the map is as large as the ball
    const fine = w.side / (2 * w.half) / (Rpx * dpr);
    if (w.side < 4096 && w.side > 384) assert.ok(fine >= 1.1, `zoom ${z}: ${fine.toFixed(2)} texels to a pixel in the middle`);
  }
  assert.equal(views, 7 * 3 * 4);
  // (the whole ball, turning: the square the map took, and what of it was worked out)
  const now = globeMapWindow({ qx0: -1, qx1: 1, qy0: -1, qy1: 1, turn: 0.04, across: 1600, most: 4096 }), was = 2 * (1 + 0.7 * 0.04 + 0.03) * 1600 * 1.12;
  const share = Math.PI * (now.reach / now.half * now.side / 2) ** 2 / was ** 2;
  assert.ok(share < 0.45, `the first pass works out ${(100 * share).toFixed(0)} % of the points it worked out`);
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/sphere-gl.js', import.meta.url), 'utf8');
  assert.ok(src.includes('vec3 pScreen = vec3(s * sqrt(max(0.0, 1.0 - 0.25 * r2)), 1.0 - 0.5 * r2);'), 'pass 1 reads the map back to the ball');
  assert.ok(src.includes('vec2 s = pj.xy * sqrt(2.0 / den);'), 'and pass 2 the ball to the same map');
});

test('sphere-gl: straddling cubemap ribbons never clobber scratch buffers and preserve winding under reflections', () => {
  // Record polygons traced onto cubemap faces and verify finite vertices, no wild diagonal spikes,
  // and identical winding sign for proper vs improper O(3) reflections (det < 0).
  const recordPolys = (fn) => {
    const polys = [];
    let cur = null;
    const path = {
      moveTo(x, y) { cur = [[x, y]]; polys.push(cur); },
      lineTo(x, y) { if (cur) cur.push([x, y]); },
      quadraticCurveTo(_cx, _cy, x, y) { if (cur) cur.push([x, y]); },
      closePath() { cur = null; },
    };
    fn(path);
    return polys;
  };
  const signedArea = (poly) => {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return 0.5 * a;
  };

  for (const sig of ['222', '*222', '*432']) {
    const m = makeModel(parseSignature(sig));
    const cols = collarsSphere(m.st);
    const sc = sceneSphere(m.st);
    const S = 512;
    let totalPolys = 0;
    for (let faceIdx = 0; faceIdx < 6; faceIdx++) {
      for (const c of sc.cones) {
        const col = cols[c.f];
        if (!Array.isArray(col) || col.length < 3) continue;
        const polys = recordPolys((path) => {
          traceSphereRibbonOnFace(col, c.T, true, 0.04, faceIdx, S, path, false);
        });
        totalPolys += polys.length;
        for (const poly of polys) {
          assert.ok(poly.length >= 3, `${sig} face ${faceIdx}: degenerate poly`);
          for (const [x, y] of poly) {
            assert.ok(Number.isFinite(x) && Number.isFinite(y), `${sig} face ${faceIdx}: non-finite vertex`);
          }
          // Every edge in a traced cubemap ribbon strip/clipped quad should stay local (no cross-canvas slash)
          for (let i = 0; i < poly.length; i++) {
            const p = poly[i], q = poly[(i + 1) % poly.length];
            const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
            assert.ok(d < S * 2.6, `${sig} face ${faceIdx}: suspicious cross-face slash edge len=${d.toFixed(1)}`);
          }
        }
      }
    }
    assert.ok(totalPolys > 0, `${sig}: expected traced cubemap ribbon polygons`);
  }

  // Improper reflection (det = -1) of a small cap inside face +Z must match proper orientation's rail winding
  const ring = [];
  for (let i = 0; i < 24; i++) {
    const a = (2 * Math.PI * i) / 24;
    const r = 0.25;
    ring.push([Math.sin(r) * Math.cos(a), Math.sin(r) * Math.sin(a), Math.cos(r)]);
  }
  const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const ReflX = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
  const pId = recordPolys((path) => traceSphereRibbonOnFace(ring, I3, true, 0.03, 4, 512, path, false));
  const pRefl = recordPolys((path) => traceSphereRibbonOnFace(ring, ReflX, true, 0.03, 4, 512, path, false));
  assert.equal(pId.length, 2);
  assert.equal(pRefl.length, 2);
  assert.equal(Math.sign(signedArea(pId[0])), Math.sign(signedArea(pRefl[0])), 'outer rail winding must match under reflection');
  assert.equal(Math.sign(signedArea(pId[1])), Math.sign(signedArea(pRefl[1])), 'inner rail winding must match under reflection');
  assert.equal(Math.sign(signedArea(pId[0])), -Math.sign(signedArea(pId[1])), 'outer & inner rails must oppose to carve ring hole');
});

test('sphere-gl: buildDashedRibbons emits open mirror dashes without wraparound and traces cleanly onto cubemap faces', () => {
  const m = makeModel(parseSignature('*432'));
  const sc = sceneSphere(m.st);
  assert.ok(sc.segs && sc.segs.length > 0, 'expected *432 mirror segments');
  const openSeg = sc.segs[0];
  const dashes = buildDashedRibbons(openSeg, 0.03, 0.02, false);
  assert.ok(dashes.length >= 2, 'open mirror segment splits into multiple dashes');
  // Every dash must remain bounded near the original open arc (never emit a closing chord connecting last -> first)
  const pStart = openSeg[0], pEnd = openSeg[openSeg.length - 1];
  const chord = Math.hypot(pStart[0] - pEnd[0], pStart[1] - pEnd[1], pStart[2] - pEnd[2]);
  assert.ok(chord > 0.1, 'open mirror arc endpoints are separated');
  for (const d of dashes) {
    assert.ok(d.boundAng < 0.08, `dash angular bound=${d.boundAng} must stay small (no wraparound chord)`);
  }
  // Verify cubemap tracing of open mirror dashes stays finite with no cross-face slash
  let drewAny = false;
  for (let faceIdx = 0; faceIdx < 6; faceIdx++) {
    const polys = [];
    let cur = null;
    const path = {
      moveTo(x, y) { cur = [[x, y]]; polys.push(cur); },
      lineTo(x, y) { if (cur) cur.push([x, y]); },
      closePath() { cur = null; },
    };
    if (traceSphereRibbonOnFace(openSeg, null, false, 0.006, faceIdx, 512, path, false)) drewAny = true;
    for (const poly of polys) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        assert.ok(Number.isFinite(a[0] + a[1]) && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1200);
      }
    }
  }
  assert.ok(drewAny, 'open mirror arc traced onto at least one cubemap face');
});

test('A3: sphere-gl raises non-phone faceSize >= 1024, removes 768 tmpFbo cap, and exposes marksInTex deferral & warmMarks', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/sphere-gl.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('Math.min(768, Math.round(side))'), '768 tmpFbo hard clamp removed');
  assert.ok(src.includes('uniform float uRmax;'), 'SPHERE_TENT_PASS1_FS uses uRmax');
  assert.ok(src.includes('uniform float uInvSpan;'), 'SPHERE_TENT_PASS2_FS uses uInvSpan');
  assert.ok(src.includes('function warmMarks('), 'sphere-gl exposes off-tick warmMarks');
  assert.ok(src.includes('marksInTex,'), 'sphere-gl returns marksInTex flag for m0 fallback frame');
  assert.ok(src.includes('renderZoomPatch('), 'sphere-gl renders 4x-MSAA GPU gnomonic zoom-window FBO at deep zoom');
  assert.ok(src.includes('uniform vec4 uBox;') && src.includes('uniform vec4 uInvBox;'), 'SPHERE_TENT passes use view-centered stereographic blur window at deep zoom');
  assert.ok(src.includes('effectiveFaceSize') && src.includes('ppt: effPpt'), 'sphere-gl reports accurate effectiveFaceSize and ppt at deep zoom');
});

test('sphere-gl: non-phone keeps >= 1024/1536 cubemap on lowTier, tmpFbo allows 3072/4096, 4-corner tanCorner, and zoomPatch gated to globe', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/sphere-gl.js', import.meta.url), 'utf8');
  assert.ok(src.includes('const s = Math.max(64, Math.min(Math.min(4096, maxTexSize), Math.round(side)));'), 'ensureTmpFbo raises cap to 4096');
  // (above 960 px across on the screen or at zoom 1, whichever is more: a zoom out bakes nothing in the gesture)
  assert.ok(src.includes('const wantFace = isPhone ? 512 : ((2 * Math.max(Rpx, refBase) * dpr > 960) ? 1536 : 1024);'), 'non-phone cubemap ignores lowTier 512 collapse and uses 1536 above 960px');
  assert.ok(src.includes('const wantZoomPatch = !!(chartId === 0 && zoomPatchP && pxDiam > 1.05 * faceSize && tanCorner < 1.15);'), 'zoomPatch gated to globe (chartId === 0) so peirce/stereo report honest ppt');
  assert.ok(src.includes('isPhone\n      ? Math.min(1536, maxTexSize)\n      : (lowTier ? Math.min(3072, maxTexSize) : Math.min(4096, maxTexSize))'), 'tmpFbo blur ceiling scales to 3072/4096 on non-phones');
  assert.ok(src.includes('for (const cxQ of [qx0, qx1]) {') && src.includes('for (const cyQ of [qy0, qy1]) {'), '4-corner gnomonic projection bound checks exact minDot');
});

test('Peirce chart Play pan preserves finite S^2 mapping and conformal scale across all spherical orbifolds', async () => {
  const { PEIRCE_PERIOD, peirceToS2, peirceConformalScale, wrapPeircePan } = await import('../src/sphere-chart.js');
  const { panPeirce } = await import('../src/sphere.js');
  for (const sig of ['*225', '532', '*432', '222', '*332', '332', '2*3', '55']) {
    const m = makeModel(parseSignature(sig));
    assert.equal(m.kind, 'S', `${sig} is spherical`);
    for (let i = 0; i < 16; i++) {
      panPeirce(m.st, -PEIRCE_PERIOD / 16, 0);
      const wrapped = wrapPeircePan(m.st.peircePan);
      const p = peirceToS2(-wrapped[0], -wrapped[1]);
      const norm = Math.hypot(p[0], p[1], p[2]);
      const sc = peirceConformalScale(p, 1e-2);
      assert.ok(Math.abs(norm - 1) < 1e-6, `${sig} step ${i}: unit sphere norm=${norm}`);
      assert.ok(Number.isFinite(sc) && sc > 0.5 && sc < 10, `${sig} step ${i}: finite conformal scale=${sc}`);
    }
  }
});

test('sphere-gl: SPHERE_CHART_REST_FS, SPHERE_CHART_BLUR_FS, and render() support projdisc (3) and lambert (4)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/sphere-gl.js', import.meta.url), 'utf8');
  assert.ok(src.includes('uniform vec3 uRimColLin;'), 'chart shaders declare uRimColLin');
  assert.ok(src.includes('sampleProjDiscAt(') && src.includes('sampleLambertAt('), 'SPHERE_CHART_REST_FS defines RGSSAA samplers for projdisc & lambert');
  assert.ok(src.includes('uSphereChart == 3 || uSphereChart == 4'), 'chart shaders handle chartId 3 and 4 with AA rimCov/rimLine');
  assert.ok(src.includes('else if (chartId === 3)') && src.includes('else if (chartId === 4)'), 'render() explicitly handles chartId 3 and 4 without falling through to Peirce');
  assert.ok(src.includes('if (chartId === 3 || chartId === 4) {\n      gl.clearColor(0, 0, 0, 0);'), 'render() clears transparent before drawChartQuad for disc charts 3 and 4');
});
