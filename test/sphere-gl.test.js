import test from 'node:test';
import assert from 'node:assert/strict';

import { mulSO3, transpSO3, rodriguesSO3, logSO3, sphereDeltaOmega, chooseSphereBlurPlan, directSphereTaps, directSphereRotations, sphereTurnBank, globeMapWindow, chooseChartBlurTaps, sphereShutterMoments, SPHERE_MAX_TAPS, SPHERE_CHART_MAX_TAPS } from '../src/sphere-shutter.js';
import { traceSphereRibbonOnFace, buildDashedRibbons, emitSpherePolyTris, subdivideSphereSmooth } from '../src/sphere-cube-faces.js';
import { createSphereCubemapPass, sheetInk, ballInk } from '../src/sphere-gl.js';
import { makeModel, parseSignature } from '../src/model.js';
import { printOf } from '../src/prints.js';
import { collarsSphere, sceneSphere } from '../src/sphere.js';
import { sphereChartGeom, sphereScaleAt, sheetOf, isSheetChart, unprojectSphere, onKnot } from '../src/sphere-chart.js';
import { standSphere } from '../src/sphere.js';
import { chartMarkSize, globeMarkRadius } from '../src/sphere-marks.js';
import { MARK_FILL, dashPen, glideInk, markMost, markRefScale, mirrorInk, themeOf } from '../src/marks.js';
import { apply3 } from '../src/gl-math.js';
import { DEVICES } from '../tools/lib/devices.mjs';
import { exposureSpan } from '../src/chain-gl-geom.js';
import { CUBE_FACES } from '../src/sphere-cube-faces.js';
import { softEnd } from '../src/exposure.js';
import { parseHexRgb, rgbToLin, toColMajor3 } from '../src/gl-math.js';
import { weave } from '../src/weave.js';
import { weaveStrands } from '../src/weave-strands.js';
import { createTape, createTapeGL, readShaderInterface } from '../tools/lib/gl-tape.mjs';
import { shaderCompile } from '../src/shader-compile.js';
import { firstBusy } from '../src/shader-progress-ui.js';

function gcd(a, b) {
  let x = Math.abs(a), y = Math.abs(b);
  while (y) { const t = x % y; x = y; y = t; }
  return x;
}

// ---- the pass, as the card is asked ----
// createSphereCubemapPass played in Node on the GL tape's recording WebGL2 (tools/lib/gl-tape.mjs: it compiles nothing
// and draws nothing, and writes down every call), with a face canvas and paths that paint nothing and a clock of the
// test's own. A frame gives what render() said and what it handed the card: each draw, with the uniforms its program
// held then and where it landed; each clear; and how many of the cube's faces it painted. Each program's fragment
// shader is kept as it was compiled. (Until Mon 14 Dec 2026 the tests below read lines of src/sphere-gl.js as text,
// so that a rename failed them and a wrong number did not: the take-outs' row g3d-14.)
const NOOP = () => {};
const PAINTS_NOTHING = { get: (t, k) => (k in t ? t[k] : NOOP), set: (t, k, v) => { t[k] = v; return true; } };
globalThis.document ??= {
  createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, PAINTS_NOTHING), __tapeSource() { return `canvas[${this.width}x${this.height}]`; } }),
};
globalThis.Path2D ??= function Path2D() { return new Proxy({}, PAINTS_NOTHING); };

const STAR532 = makeModel(parseSignature('*532'));
const SCENE = sceneSphere(STAR532.st);
const PRINT = { collar: collarsSphere(STAR532.st) };
const VIEW = rodriguesSO3(0.3, -0.2, 0.1);
// his laptop's window: the ball at zoom 1 has a radius of 0.94 of the shorter side, halved (sphereChartGeom)
const LAPTOP = { W: 1280, H: 900, dpr: 2, cx: 640, cy: 450, Rpx: 423, RpxBase: 423 };
// a program by a uniform it alone declares (the zoom window's by its vertex shader, the Peirce table's by none)
const KINDS = [['pass2', 'uTmp'], ['pass1', 'uStartCan'], ['rest', 'uFirstCan'], ['chartBlur', 'uSoft'], ['chartRest', 'uSphereChart'], ['zoomPatch', 'uZoomBasis']];
const MAP_RMAX = 1.61;   // (GLOBE_MAP_RMAX: how far the first pass's map reaches, 107 degrees)

function cardPass(caps = {}) {
  const tape = createTape({ keep: true });
  const gl = createTapeGL({ tape, caps });
  const programs = new Map(), held = new Map();
  const faceTargets = new Set([0, 1, 2, 3, 4, 5].map((i) => gl.TEXTURE_CUBE_MAP_POSITIVE_X + i));
  let events = [], prog = null, cube = null, color = [0, 0, 0, 0];
  const wrap = (name, after) => {
    const f = gl[name];
    gl[name] = function (...a) { const r = f.apply(this, a); after(a); return r; };
  };
  // where the call just written down landed: the screen, or a target and its side; the viewport; a 1 x 1 scissor (a warm-up)
  const landing = () => {
    const line = tape.lines[tape.lines.length - 1], at = line.slice(line.indexOf(' => ') + 4), [target] = at.split(' vp ');
    const side = /(\d+)x\d+/.exec(target), vp = /vp (\d+)x(\d+)/.exec(at), sc = / scissor \d+,\d+,(\d+),(\d+)/.exec(at);
    return { screen: target.startsWith('screen'), side: side ? Number(side[1]) : 0, vp: [Number(vp[1]), Number(vp[2])], warm: !!sc && sc[1] === '1' && sc[2] === '1' };
  };
  wrap('linkProgram', ([p]) => {
    const names = new Set(p.shaders.flatMap((s) => readShaderInterface(s.src).uniforms.map((u) => u.name)));
    const fs = p.shaders.find((s) => s.type === gl.FRAGMENT_SHADER);
    programs.set(p, { kind: (KINDS.find(([, u]) => names.has(u)) || ['other'])[0], fs: fs ? fs.src : '' });
  });
  wrap('useProgram', ([p]) => { prog = p; });
  wrap('bindTexture', ([target, tex]) => { if (target === gl.TEXTURE_CUBE_MAP && tex) cube = tex; });
  wrap('clearColor', (a) => { color = a; });
  wrap('clear', () => events.push({ clear: color, ...landing() }));
  wrap('drawArrays', () => events.push({ kind: programs.get(prog).kind, u: new Map(held.get(prog)), cube, stale: !!cubes.get(cube)?.stale, ...landing() }));
  // (the faces that a cube has been given, by their side, and whether it has its smaller pictures since the last of them: a card
  //  makes those of six faces of one size alone, and refuses the call where one is wanting)
  const cubes = new Map();
  wrap('texImage2D', (a) => {
    if (!faceTargets.has(a[0])) return;
    if (!cubes.has(cube)) cubes.set(cube, { sides: new Array(6).fill(0), stale: false });
    const of = cubes.get(cube);
    of.sides[a[0] - gl.TEXTURE_CUBE_MAP_POSITIVE_X] = a.length > 6 ? a[3] : a[5].width; of.stale = true;
    events.push({ face: true });
  });
  wrap('generateMipmap', ([target]) => {
    if (target !== gl.TEXTURE_CUBE_MAP) return;
    const of = cubes.get(cube), whole = !!of && of.sides[0] > 0 && of.sides.every((x) => x === of.sides[0]);
    if (whole) of.stale = false; else events.push({ refused: true });
  });
  for (const k of Object.keys(gl)) {
    if (!/^uniform(Matrix)?[1-4]/.test(k)) continue;
    wrap(k, ([loc, ...a]) => {
      if (!loc) return;
      if (!held.has(loc.prog)) held.set(loc.prog, new Map());
      held.get(loc.prog).set(loc.name, /Matrix/.test(k) ? Array.from(a[1]) : /v$/.test(k) ? Array.from(a[0]) : a.length === 1 ? a[0] : a);
    });
  }
  const pass = createSphereCubemapPass(gl, gl.createVertexArray());
  const args = (more) => ({ o: PRINT, canonScene: SCENE, viewS: VIEW, ...LAPTOP, ...more });
  const at = (ms, fn) => {
    events = [];
    performance.now = () => ms;
    try { return fn(); } finally { delete performance.now; }
  };
  return {
    pass,
    /** A program's fragment shader as it was compiled (the flat charts' are compiled when a chart is first drawn). */
    fragment: (kind) => [...programs.values()].find((p) => p.kind === kind)?.fs ?? '',
    /** One frame at `ms` on the test's clock: what render() said, the draws (no warm-up), the clears, the faces painted. */
    frame: (more = {}, ms = 1000) => at(ms, () => {
      const info = pass.render(args(more));
      return { info, events, draws: events.filter((e) => e.kind && !e.warm), faces: events.filter((e) => e.face).length };
    }),
    warmMarks: (more = {}, ms = 1000) => at(ms, () => pass.warmMarks(args(more))),
    /** The same, with how many faces it painted. */
    warm: (more = {}, ms = 1000) => at(ms, () => { const said = pass.warmMarks(args(more)); return { said, events, faces: events.filter((e) => e.face).length }; }),
  };
}
const turnOf = (wx, wy, wz) => ({ wx, wy, wz, radPerSec: Math.hypot(wx, wy, wz) });
const colMajor = (M) => Array.from(toColMajor3(M, new Float32Array(9)));
const padded = (w, n) => { const out = new Float32Array(n); out.set(w); return Array.from(out); };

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
test('sphere-gl: the moving globe\'s two passes lay n1 * n2 moments at equal distances over exactly the one step back', () => {
  const T = 1 / 60;
  for (const lowTier of [false, true]) {
    for (const travel of [0.8, 3, 5, 12, 25, 60, 400]) {
      const p = chooseSphereBlurPlan(travel, { lowTier });
      const m = sphereShutterMoments(T, p.n1, p.n2);
      assert.equal(p.soft, 0); assert.equal(p.steps, 1);
      for (let j = 0; j < p.n2; j++) assert.ok(Math.abs(m.w2[j] - 1 / p.n2) < 1e-7, 'an even step: every moment of pass 2 weighs alike');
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
  // the step is the real one (omega was taken over motion.step), not half of what the pacer calls `open`: the pane's
  // own rule, which a late frame's whole way and a shutter of two frames both read as one step
  assert.equal(exposureSpan({ open: 2 / 60, step: 1 / 60, frameT: 1 / 60 }), 1 / 60, 'Play: a shutter of two frames is the one step');
  assert.equal(exposureSpan({ open: 2 / 60, step: 2 / 60, frameT: 1 / 60 }), 2 / 60, 'a late frame: the whole of its real step');
  assert.equal(exposureSpan({ open: 3 / 60, step: 1 / 60, frameT: 1 / 60 }), 1 / 60, 'and never beyond the pose it came from');

  // and the globe's two passes are handed those moments: the plan's n1 and n2, the light of each of pass 2's, and the
  // turns to the first moment and between moments, over exactly the step the pose made
  const omega = turnOf(0.5, 2.4, -0.8), viewT = transpSO3(VIEW);
  const turnBy = (t) => rodriguesSO3(omega.wx * t, omega.wy * t, omega.wz * t);
  for (const lowTier of [false, true]) {
    for (const [open, step, span] of [[2 / 60, 1 / 60, 1 / 60], [2 / 60, 2 / 60, 2 / 60], [3 / 60, 1 / 60, 1 / 60], [1 / 120, 1 / 60, 1 / 120]]) {
      const label = `a shutter of ${open * 60} frames over a step of ${step * 60}${lowTier ? ', low tier' : ''}`;
      const { info, draws } = cardPass().frame({ lowTier, motion: { kind: 'S', omega, open, step, frameT: 1 / 60, shutter: 1 } });
      const p = chooseSphereBlurPlan(omega.radPerSec * span * LAPTOP.Rpx, { lowTier });
      const m = sphereShutterMoments(span, p.n1, p.n2, p.soft);
      const one = draws.find((d) => d.kind === 'pass1'), two = draws.find((d) => d.kind === 'pass2');
      assert.ok(one && two, `${label}: the globe's two passes drew`);
      assert.deepEqual([one.u.get('uTaps'), two.u.get('uTaps')], [p.n1, p.n2], `${label}: the plan's moments`);
      assert.deepEqual(two.u.get('uW'), padded(m.w2, SPHERE_MAX_TAPS), `${label}: pass 2's light`);
      assert.deepEqual(two.u.get('uStartRot'), colMajor(turnBy(m.tau0_2)), `${label}: pass 2 begins half its pitch back`);
      assert.deepEqual(two.u.get('uStepRot'), colMajor(turnBy(m.dt2)), `${label}: and steps a pitch of the exposure`);
      assert.deepEqual(one.u.get('uStartCan'), colMajor(mulSO3(viewT, turnBy(m.tau0_1))), `${label}: pass 1 begins at its first moment`);
      assert.deepEqual(one.u.get('uStepCan'), colMajor(mulSO3(mulSO3(viewT, turnBy(m.dt1)), VIEW)), `${label}: and steps its own`);
      assert.deepEqual([info.blurPasses, info.blurTaps, info.effectiveTaps, info.blurSteps], [2, p.n2, p.effective, p.steps], label);
    }
  }
  // the stereographic and Peirce views' one pass: a moment in each of uTaps equal parts of the step, none ahead of it;
  // and no shader keeps the tent over [-0.5, 1.5]
  const card = cardPass();
  card.frame({ sphereChart: 'stereo' });
  assert.equal(card.fragment('chartBlur').split('float u = (float(j) + ph) * invT,').length - 1, 6, 'the one-pass views lay their moments over [0, 1] of the step, in every chart\'s loop (plain + fluidMarks)');
  for (const kind of ['rest', 'pass1', 'pass2', 'chartRest', 'chartBlur']) {
    const fs = card.fragment(kind);
    assert.ok(fs && !fs.includes('float u = -0.5 + 2.0 * s;') && !fs.includes('1.0 - abs(u - 0.5)'), `${kind}: no longer a tent over [-0.5, 1.5]`);
  }
});

// (until Thu 24 Dec 2026 a zoom had no exposure on a ball, and beside a turn the turn alone was exposed, which smeared the place under the hand)
test('a ball that is zoomed is exposed over the zoom in every view, as long as its farthest thing goes, and with a turn beside it over both', () => {
  const still = { kind: 'S', omega: null, open: 2 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 2 }, zoom = { ...still, zoomLog: 0.03 };
  for (const sphereChart of ['globe', 'stereo', 'projdisc', 'lambert', 'mercator', 'peirce', 'lee']) {
    const card = cardPass(), step = (motion, ms) => { const { info, draws } = card.frame({ sphereChart, motion }, ms); return { info, last: draws.at(-1) }; };
    card.frame({ sphereChart });
    assert.ok(!step(still, 1017).info.blurActive, `${sphereChart}: nothing moved`);
    const grew = step(zoom, 1033), shrank = step({ ...zoom, zoomLog: -0.03 }, 1050), both = step({ ...zoom, omega: turnOf(0, 1.5, 0) }, 1067), half = step({ ...zoom, open: 1 / 120 }, 1083);
    for (const [what, { info, last }, log] of [['larger', grew, 0.03], ['smaller', shrank, -0.03], ['larger and turned', both, 0.03], ['a shutter of half a frame', half, 0.015]]) {
      assert.ok(info.blurActive && info.blurTaps >= 8 && last.screen, `${sphereChart}, ${what}: ${info.blurTaps} moments`);
      assert.ok(Math.abs(last.u.get('uGrown') - log) < 1e-12, `${sphereChart}, ${what}: grown by ${last.u.get('uGrown')}`);
    }
    assert.ok(!step({ ...zoom, zoomLog: 0.0005 }, 1100).info.blurActive, `${sphereChart}: a third of a pixel is no motion`);
  }
  // two fingers that slide the globe zoom it a little too, in and out by turns: the turn keeps its two passes and their soft end; and a quick zoom has moments enough
  const card = cardPass(), of = (motion, ms) => card.frame({ motion: { ...still, ...motion } }, ms).info, slide = turnOf(0, 3.2, 0);
  const passes = [0, 0.003, -0.002, 0, 0.004, -0.0035].map((zoomLog, i) => of({ omega: slide, zoomLog }, 2000 + 17 * i)).map((x) => [x.blurPasses, x.blurSteps > 1.2]);
  assert.deepEqual(passes.slice(1), Array(5).fill([2, true]), 'under the tremble of two fingers');
  // (and a quick pinch fades at both ends, as on every other chart of the ball: by the page's own model of the eye it is a ghost else)
  const pinch = [0.06, 0.06, 0.06].map((zoomLog, i) => of({ zoomLog }, 2500 + 17 * i)); assert.ok(pinch[0].blurSteps === 1 && pinch[2].blurSteps > 1.5 && pinch[2].blurTaps > pinch[0].blurTaps, `${pinch.map((x) => x.blurSteps.toFixed(2))} steps`);
  for (const zoomLog of [0.05, 0.1, 0.13]) { const { blurPasses, blurTaps } = of({ zoomLog }, 3000 + 1e4 * zoomLog); assert.ok(blurPasses === 1 && (423 * zoomLog) / blurTaps < 1.25, `a zoom by ${zoomLog}: ${blurTaps} moments`); }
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

// The soft end of a fast frame's exposure (src/exposure.js), on the sphere. His note, Sat 12 Dec 2026, of the Voronoi
// on the *532 globe at Play x16, on the iPad and the laptop: "I'm seeing ghosting there, but the ghosting detector
// isn't logging them". Its frames were an even step to the pixel (tools/perf/motion-naturalness.mjs: 12.6 jnd of
// detail too fast for the frame rate, an ideal even step 12.3, a tent of two steps 2.2), and the globe's shutter had
// no soft end: the pane's alone had one.
test('sphere-gl: a fast globe frame gets its soft end: the moments stand evenly over 1 + e steps behind the pose and weigh as the trapezoid does', async () => {
  const { TAP_PITCH_PX } = await import('../src/chain-gl-geom.js');
  const T = 1 / 60;
  // the light of the exposure from this pose back to x steps: the even step averaged once more over e of a step
  const lightUpTo = (x, e) => (x <= e ? (x * x) / (2 * e) : x <= 1 ? x - 0.5 * e : 1 - ((1 + e - x) ** 2) / (2 * e));
  for (const lowTier of [false, true]) {
    for (const travel of [0.8, 3, 13, 18, 24, 29.55, 30, 48.73, 60, 89, 100, 162, 200, 400]) {
      for (const asked of [0.1, 0.25, 0.5, 0.75, 1]) {
        const p = chooseSphereBlurPlan(travel, { lowTier, soft: asked }), N = p.n1 * p.n2;
        const label = `${travel} px a step, a soft end of ${asked}${lowTier ? ', low tier' : ''}`;
        assert.equal(p.passes, 2);
        assert.equal(p.n2, p.n1 + 1);
        assert.ok(p.n1 <= SPHERE_MAX_TAPS && p.n2 <= SPHERE_MAX_TAPS, `${label}: ${p.n1} and ${p.n2} taps fit the shaders' loops`);
        assert.ok(p.soft >= 0 && p.soft <= asked + 1e-12, `${label}: never longer than the rule asks (${p.soft})`);
        assert.equal(p.steps, 1 + p.soft);
        assert.equal(p.effective, p.soft > 0 ? Math.max(1, Math.floor(N / (1 + p.soft))) : N, `${label}: the meter is told the moments of one step`);
        // as long as asked wherever the moments carry it: they never stand further apart than a thin line's copies show
        if (travel * (1 + asked) <= N * TAP_PITCH_PX + 1e-9) assert.equal(p.soft, asked, `${label}: the whole of it`);
        if (p.soft > 0) assert.ok(travel * (1 + p.soft) / N <= TAP_PITCH_PX + 1e-9, `${label}: moments ${(travel * (1 + p.soft) / N).toFixed(3)} px apart`);

        const m = sphereShutterMoments(T, p.n1, p.n2, p.soft), e = p.soft, len = (1 + e) * T;
        const all = [];
        for (let k = 0; k < p.n1; k++) for (let j = 0; j < p.n2; j++) all.push([m.tau0_1 + k * m.dt1 + m.tau0_2 + j * m.dt2, m.w2[j] / p.n1]);
        all.sort((a, b) => a[0] - b[0]);
        // every moment in a place of its own, at equal distances over exactly the exposure: none ahead of this pose
        for (let i = 0; i < N; i++) {
          const want = (i + 0.5) * len / N;
          assert.ok(Math.abs(all[i][0] - want) < 1e-12, `${label}: moment ${i} of ${N} at ${(all[i][0] / T).toFixed(5)} steps, not ${(want / T).toFixed(5)}`);
        }
        assert.ok(all[0][0] > 0 && all[N - 1][0] < len);
        // the light: all of it, and up to the end of each of pass 2's parts exactly what the exposure's shape holds
        let sum = 0, mean = 0;
        for (let j = 0; j < p.n2; j++) {
          assert.ok(m.w2[j] > 0, `${label}: every moment carries light`);
          sum += m.w2[j];
          mean += m.w2[j] * (m.tau0_2 + j * m.dt2);
          const want = e > 0 ? lightUpTo((j + 1) * (1 + e) / p.n2, e) : (j + 1) / p.n2;
          assert.ok(Math.abs(sum - want) < 2e-6, `${label}: the light up to part ${j + 1} of ${p.n2} is ${sum}, the exposure's ${want}`);
        }
        assert.ok(Math.abs(sum - 1) < 2e-6, `${label}: the weights are all the light (${sum})`);
        assert.ok(Math.abs(mean - 0.5 * len) < 2e-6 * T, `${label}: its middle is ${(mean / T).toFixed(5)} steps back, half of ${1 + e}`);
        for (let j = 0; j < p.n2; j++) assert.ok(Math.abs(m.w2[j] - m.w2[p.n2 - 1 - j]) < 2e-7, `${label}: the same shape from either end`);
      }
    }
  }
  // his view of that note: Play x16 steps 48.73 px a frame on the iPad and 29.55 on the laptop's window; both get
  // the tent of two steps, 132 moments under 0.75 px apart, and the meter is told 66 a step
  for (const travel of [48.73, 29.55]) {
    assert.deepEqual(chooseSphereBlurPlan(travel, { soft: 1 }), { passes: 2, n1: 11, n2: 12, effective: 66, soft: 1, steps: 2 });
  }
  // the lower tier, which the page takes the iPad down to under skips (his episodes of 17:58 that day): a tablet's
  // keeps the whole tent at his x16, with the fewest moments that carry it; a phone's keeps its 7 by 8, and its own
  // x16 (25 px a frame in a picture 443 px wide) is carried whole by them
  assert.deepEqual(chooseSphereBlurPlan(48.73, { lowTier: true, soft: 1 }), { passes: 2, n1: 9, n2: 10, effective: 45, soft: 1, steps: 2 });
  assert.deepEqual(chooseSphereBlurPlan(29.55, { lowTier: true, soft: 1 }), { passes: 2, n1: 7, n2: 8, effective: 28, soft: 1, steps: 2 });
  assert.deepEqual(chooseSphereBlurPlan(70, { lowTier: true, soft: 1 }), { passes: 2, n1: 11, n2: 12, effective: 66, soft: 1, steps: 2 });
  assert.deepEqual(chooseSphereBlurPlan(25, { lowTier: true, soft: 1, phone: true }), { passes: 2, n1: 7, n2: 8, effective: 28, soft: 1, steps: 2 });
  {
    const cut = chooseSphereBlurPlan(48.73, { lowTier: true, soft: 1, phone: true });
    assert.equal(cut.n1, 7);
    assert.ok(Math.abs(cut.soft - (56 * TAP_PITCH_PX / 48.73 - 1)) < 1e-12 && cut.soft > 0.5 && cut.soft < 0.56, `a phone's 56 moments carry ${cut.soft} of a step`);
  }
  for (const travel of [0.8, 3, 13, 18, 24, 29.55, 30, 48.73, 60, 89, 100, 162, 200, 400]) {
    for (const asked of [0, 0.1, 0.25, 0.5, 0.75, 1]) {
      const low = chooseSphereBlurPlan(travel, { lowTier: true, soft: asked }), high = chooseSphereBlurPlan(travel, { soft: asked });
      const phone = chooseSphereBlurPlan(travel, { lowTier: true, soft: asked, phone: true });
      assert.ok(low.n1 <= high.n1 || low.n1 <= 7, `${travel} px, soft ${asked}: the lower tier never takes more moments than the upper (${low.n1} and ${high.n1})`);
      assert.ok(low.n1 <= 11 && phone.n1 <= 7);
      assert.ok(low.soft >= phone.soft - 1e-12, 'a tablet carries no less of the soft end than a phone');
      if (!(asked > 0)) assert.deepEqual(low, phone, 'an even step: the lower tier as it was, on every screen');
    }
  }
  // a tent of two steps over twelve parts: 1, 3, 5, 7, 9, 11 parts of 72 and back
  const tent = sphereShutterMoments(T, 11, 12, 1);
  [1, 3, 5, 7, 9, 11, 11, 9, 7, 5, 3, 1].forEach((k, j) => assert.ok(Math.abs(tent.w2[j] - k / 72) < 1e-7, `part ${j}: ${tent.w2[j]} of the light`));
  // the most the taps carry: a tent of two steps up to 162 px a frame, less of a soft end beyond, none from 324
  assert.equal(chooseSphereBlurPlan(162, { soft: 1 }).soft, 1);
  assert.ok(Math.abs(chooseSphereBlurPlan(200, { soft: 1 }).soft - 0.62) < 1e-9);
  assert.equal(chooseSphereBlurPlan(324, { soft: 1 }).soft, 0);
  assert.equal(chooseSphereBlurPlan(400, { soft: 1 }).soft, 0);
  assert.equal(chooseSphereBlurPlan(400, { soft: 1 }).effective, 240);
  // an even step keeps the plans it had up to 150 px a frame, and takes more moments beyond
  for (const lowTier of [false, true]) {
    for (const travel of [1, 5, 12, 25, 60, 149]) {
      const a = chooseSphereBlurPlan(travel, { lowTier }), b = chooseSphereBlurPlan(travel, { lowTier, soft: 0 });
      assert.deepEqual(a, b);
      assert.ok(a.n1 <= 11);
    }
  }
  assert.equal(chooseSphereBlurPlan(150).effective, 13 * 14);
  assert.equal(chooseSphereBlurPlan(220).effective, 15 * 16);

  // the shader and the page: pass 2 weighs each of its moments by the light it is handed, and the frame's soft end is
  // the rule's (softEnd: by this step, the shutter, the step of the frame before if it came within 60 ms, and the
  // picture's shorter side), handed to the plan with the tier and whether the screen is a phone's
  const first = cardPass();
  assert.ok(first.fragment('pass2').includes(`uniform float uW[${SPHERE_MAX_TAPS}];`) && first.fragment('pass2').includes('acc += uW[j] * got;'), 'pass 2 weighs its moments');
  for (const [lowTier, isPhone] of [[false, false], [true, false], [true, true]]) {
    const card = cardPass();
    let prev = 0, t = 1000, softs = 0;
    // (radians a second about the view's x axis; ms since the frame before; the shutter, in frames, or none said: open
    // over the frame's time)
    for (const [rad, gap, shutter] of [[4, 0, 2], [10, 16, 2], [10, 16, undefined], [7, 90, 2], [7, 16, 2], [12, 16, 1], [2.55, 16, 2]]) {
      t += gap;
      const omega = turnOf(rad, 0, 0), motion = { kind: 'S', omega, open: 2 / 60, step: 1 / 60, frameT: 1 / 60, ...(shutter === undefined ? {} : { shutter }) };
      const { info, draws } = card.frame({ lowTier, isPhone, motion }, t);
      const travel = omega.radPerSec * exposureSpan(motion) * LAPTOP.Rpx;
      const soft = softEnd(travel, shutter === undefined ? 2 : shutter, gap <= 60 ? prev : 0, Math.min(LAPTOP.W, LAPTOP.H));
      const p = chooseSphereBlurPlan(travel, { lowTier, soft, phone: isPhone });
      const label = `${travel.toFixed(1)} px after ${gap} ms, shutter ${shutter}${lowTier ? ', low tier' : ''}${isPhone ? ', a phone' : ''}`;
      assert.deepEqual([info.blurTaps, info.effectiveTaps, info.blurSteps], [p.n2, p.effective, p.steps], `${label}: the plan of the rule's soft end (${soft})`);
      assert.deepEqual(draws.find((d) => d.kind === 'pass2').u.get('uW'), padded(sphereShutterMoments(exposureSpan(motion), p.n1, p.n2, p.soft).w2, SPHERE_MAX_TAPS), `${label}: and its light`);
      if (p.soft > 0) softs++;
      prev = travel;
    }
    assert.ok(softs >= 3, 'frames with a soft end, to be handed on');
  }
});

test('sphere-gl: the flat sphere charts\' one pass takes the soft end too: weighed moments over 1 + e steps, as many in a step as before', () => {
  for (const lowTier of [false, true]) {
    for (const travel of [0.8, 3, 6, 10, 16, 30, 48.73, 100, 400]) {
      const even = chooseChartBlurTaps(travel, { lowTier });
      // (the same at every quality, since his note of Fri 11 Dec 2026, 17:57: a lower one took six where there are ten)
      assert.deepEqual(even, { taps: travel >= 16 ? 10 : travel >= 6 ? 8 : 6, effective: even.taps, steps: 1 }, 'an even step: the taps it had, at either quality');
      for (const soft of [0.25, 0.5, 1]) {
        const p = chooseChartBlurTaps(travel, { lowTier, soft });
        assert.ok(p.taps <= SPHERE_CHART_MAX_TAPS);
        assert.equal(p.steps, 1 + soft);
        assert.ok(p.taps >= even.taps * (1 + soft) - 1e-9, `${travel} px, soft ${soft}: ${p.taps} moments over ${1 + soft} steps are no thinner than ${even.taps} over one`);
        assert.equal(p.effective, Math.floor(p.taps / (1 + soft)));
        assert.ok(p.effective >= even.taps - 1 && p.effective <= even.taps, 'and the meter is told the moments of one step');
      }
    }
  }
  assert.deepEqual(chooseChartBlurTaps(48.73, { soft: 1 }), { taps: 20, effective: 10, steps: 2 });
  // the page: each chart's one pass is handed the taps and the soft end of its own travel (the turn at the chart's
  // scale, and on Peirce's square the slide too), and the frame tells them
  for (const sphereChart of ['stereo', 'peirce', 'projdisc', 'lambert']) {
    const card = cardPass(), G = sphereChartGeom(sphereChart, LAPTOP.W, LAPTOP.H, null, 1);
    let prev = 0, t = 1000, softs = 0;
    for (const [rad, gap] of [[3, 0], [9, 16], [9, 16], [6, 120], [5, 16]]) {
      t += gap;
      const omega = turnOf(0.2 * rad, rad, 0), peirceVel = sphereChart === 'peirce' ? [0.4 * rad, -0.1 * rad] : null;
      const motion = { kind: 'S', omega, peirceVel, open: 2 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 2 };
      const { info, draws } = card.frame({ sphereChart, motion }, t);
      const span = exposureSpan(motion);
      const travel = omega.radPerSec * span * (G.originScale || 0.5 * LAPTOP.Rpx) + (peirceVel ? Math.hypot(peirceVel[0], peirceVel[1]) * span * G.S : 0);
      const soft = softEnd(travel, 2, gap <= 60 ? prev : 0, Math.min(LAPTOP.W, LAPTOP.H)), c = chooseChartBlurTaps(travel, { soft });
      const d = draws.find((e) => e.kind === 'chartBlur'), label = `${sphereChart}, ${travel.toFixed(1)} px after ${gap} ms`;
      assert.ok(d, `${label}: the one pass drew`);
      assert.deepEqual([d.u.get('uTaps'), d.u.get('uSoft')], [c.taps, soft], `${label}: its taps and its soft end`);
      assert.deepEqual([info.blurTaps, info.effectiveTaps, info.blurSteps], [c.taps, c.effective, 1 + soft], label);
      if (soft > 0) softs++;
      prev = travel;
    }
    assert.ok(softs >= 2, `${sphereChart}: frames with a soft end`);
  }
  // the shader, as compiled: the moments lie over 1 + uSoft steps, weighed by the exposure's shape, in every chart's loop
  const card = cardPass();
  card.frame({ sphereChart: 'stereo' });
  const fs = card.fragment('chartBlur');
  assert.ok(fs.includes('uniform float uSoft;'));
  assert.ok(fs.includes('float invT = (1.0 + uSoft) / float(uTaps);'), 'the moments lie over 1 + uSoft steps');
  assert.ok(fs.includes('return uSoft > 1e-4 ? clamp(min(u, 1.0 + uSoft - u) / uSoft, 0.0, 1.0) : 1.0;'), 'weighed by the exposure\'s shape');
  // every chart's loop: the stereographic, Peirce's, and the two discs (one loop for both, in plain + fluidMarks paths)
  assert.equal(fs.split(`for (int j = 0; j < ${SPHERE_CHART_MAX_TAPS}; j++) {`).length - 1, 6);
  assert.equal(fs.split('float w = shutW(u);').length - 1, 6);
  assert.equal(fs.split('acc += w * sampleSphere(uViewT * pRot);').length - 1, 3);
  assert.equal(fs.split('acc4 += w * sampleSphere4(uViewT * pRot);').length - 1, 3);
  assert.equal(fs.split('wSum += w;').length - 1, 6);
  assert.ok(!/for \(int j = 0; j < 12; j\+\+\)/.test(fs), 'no loop is left that stops at twelve');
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
test('sphere-gl: the moving globe\'s map holds every point the view shows and where it was a step before, as fine as the screen in the middle of the ball, and takes under half the points it took', () => {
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

  // the shaders, as compiled: pass 1 reads the map back to the ball, pass 2 the ball to the same map
  const shaders = cardPass();
  assert.ok(shaders.fragment('pass1').includes('vec3 pScreen = vec3(s * sqrt(max(0.0, 1.0 - 0.25 * r2)), 1.0 - 0.5 * r2);'), 'pass 1 reads the map back to the ball');
  assert.ok(shaders.fragment('pass2').includes('vec2 s = pj.xy * sqrt(2.0 / den);'), 'and pass 2 the ball to the same map');
  // and the page hands both passes the window this view and this turn need, over the whole exposure (its soft end
  // too): pass 1 paints that window, as large as it says, and works out nothing past what pass 2 reads; pass 2 reads it
  // back. (Views where no deep zoom's window is drawn: across is then the larger of the faces and the ball.)
  for (const [Rpx, cx, cy] of [[423, 640, 450], [423, 300, 640], [254, 640, 450], [254, 1100, 200]]) {
    const card = cardPass();
    let prev = 0, t = 1000;
    for (const [rad, gap] of [[1.5, 0], [6, 16], [3, 16]]) {
      t += gap;
      const omega = turnOf(0.6 * rad, rad, 0.2 * rad), motion = { kind: 'S', omega, open: 2 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 2 };
      const { info, draws } = card.frame({ Rpx, cx, cy, motion }, t);
      const span = exposureSpan(motion), travel = omega.radPerSec * span * Rpx;
      const p = chooseSphereBlurPlan(travel, { soft: softEnd(travel, 2, gap <= 60 ? prev : 0, Math.min(LAPTOP.W, LAPTOP.H)) });
      const r = Math.max(1, Rpx), cyUp = LAPTOP.H - cy;
      const w = globeMapWindow({ qx0: Math.max(-1, -cx / r), qx1: Math.min(1, (LAPTOP.W - cx) / r), qy0: Math.max(-1, -cyUp / r), qy1: Math.min(1, (LAPTOP.H - cyUp) / r), turn: omega.radPerSec * (span * (1 + p.soft)), across: Math.max(info.faceSize, 2 * Rpx * LAPTOP.dpr), most: 4096 });
      const one = draws.find((d) => d.kind === 'pass1'), two = draws.find((d) => d.kind === 'pass2'), label = `a ball of ${Rpx} px at ${cx}, ${cy}, ${travel.toFixed(1)} px a step`;
      assert.deepEqual([one.u.get('uBox'), one.u.get('uReach'), one.u.get('uRmax')], [[w.x, w.y, w.half, w.half], w.reach, MAP_RMAX], `${label}: pass 1 paints the window`);
      assert.deepEqual(one.vp, [w.side, w.side], `${label}: as large as it says`);
      assert.deepEqual([two.u.get('uInvBox'), two.u.get('uInvSpan')], [[w.x, w.y, 0.5 / w.half, 0.5 / w.half], 0.5 / MAP_RMAX], `${label}: pass 2 reads it back`);
      assert.equal(info.effectiveFaceSize, Math.min(info.faceSize, Math.round(w.side / w.half)), `${label}: and the frame is as fine as the map that took it`);
      prev = travel;
    }
  }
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

// (A3 of the audit of Fri 11 Dec 2026, and the sizes that followed it: the faces at least 1024 away from a phone at
// any tier, the first pass's map no longer held under 768, the marked texture made off the frame.)
test('sphere-gl: the cube\'s faces are as fine as the ball is large on the screen, by device, and the first pass\'s map as large as a turn asks, under its tier\'s most', () => {
  const face = (more, caps) => cardPass(caps).frame(more).info.faceSize;
  // the faces: 512 on a phone; elsewhere 1536 above 960 px across (the ball's own size, or at zoom 1 where the view is
  // zoomed out: a zoom out bakes nothing in the gesture) and 1024 up to it, at either tier; never over the card's most
  assert.equal(face({ isPhone: true }), 512);
  assert.equal(face({ isPhone: true, lowTier: true }), 512);
  for (const lowTier of [false, true]) {
    assert.equal(face({ lowTier }), 1536, '2 x 423 x 2 = 1692 px across');
    assert.equal(face({ lowTier, dpr: 1, Rpx: 481, RpxBase: 481 }), 1536, '962 px across');
    assert.equal(face({ lowTier, dpr: 1, Rpx: 480, RpxBase: 480 }), 1024, '960: not above');
    assert.equal(face({ lowTier, dpr: 1, Rpx: 200, RpxBase: 481 }), 1536, 'zoomed out: the ball at zoom 1');
    assert.equal(face({ lowTier, dpr: 1, Rpx: 600, RpxBase: 400 }), 1536, 'zoomed in: the ball on the screen');
  }
  assert.equal(face({}, { maxTextureSize: 1024, maxCubeMapTextureSize: 1024 }), 1024);

  // the first pass's map: as large as the turn's window asks, under the tier's most (4096, the lower tier's 3072, a
  // phone's 1536) and the card's; and it is no longer held under 768 (a fast turn at zoom 4, and a slow one at zoom 1)
  const fast = { kind: 'S', omega: turnOf(0, 30, 0), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 };
  const map = (more, caps) => cardPass(caps).frame({ Rpx: 423 * 4, motion: fast, ...more }).draws.find((d) => d.kind === 'pass1').vp[0];
  assert.equal(map({}), 4096);
  assert.equal(map({ lowTier: true }), 3072);
  assert.equal(map({ isPhone: true }), 1536);
  assert.equal(map({}, { maxTextureSize: 2048 }), 2048);
  const slow = cardPass().frame({ motion: { ...fast, omega: turnOf(0, 1.2, 0) } }).draws.find((d) => d.kind === 'pass1');
  assert.ok(slow.vp[0] > 768 && slow.side >= slow.vp[0], `a turn at zoom 1 paints a map of ${slow.vp[0]} in a texture of ${slow.side}`);
});

test('sphere-gl: a turn\'s marked texture is made at rest, off the frame (warmMarks), so that the first moving frame paints no face; the frame says whether its marks were in the texture', () => {
  const turning = { kind: 'S', omega: turnOf(0, 2, 0), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 };
  const warm = cardPass();
  assert.equal(warm.frame().faces, 6, 'at rest: the bare texture, painted once');
  assert.equal(warm.frame().faces, 0, 'and kept');
  assert.equal(warm.warmMarks(), true);
  const moved = warm.frame({ motion: turning });
  assert.equal(moved.faces, 0, 'the turn finds its marked texture made');
  assert.equal(moved.info.marksInTex, true);
  // asked before the ball's first picture, which waits for its programs: that picture finds its faces painted too
  const early = cardPass();
  assert.equal(early.warmMarks(), true);
  assert.deepEqual([early.frame().faces, early.frame({ motion: turning }).faces], [0, 0]);
  const cold = cardPass();
  cold.frame();
  const first = cold.frame({ motion: turning });
  assert.equal(first.faces, 6, 'without the warm-up the first moving frame paints the six faces itself');
  assert.equal(first.info.marksInTex, true);
  // at rest the marks are drawn over the picture, and with no marks there is nothing to put in it
  assert.equal(cold.frame().info.marksInTex, false);
  const bare = cardPass();
  bare.frame({ o: { ...PRINT, marks: false } });
  const plain = bare.frame({ o: { ...PRINT, marks: false }, motion: turning });
  assert.deepEqual([plain.info.marksInTex, plain.faces], [false, 0]);
});

test('sphere-gl: a weave with one colour to a strand, as the closed shape wears it, is another set of faces than the Pattern\'s own; and asked with no marks, the set that is not worn is made ahead', () => {
  const W = weave(STAR532, null), own = { sphereWeave: W, marks: false }, strands = { sphereWeave: weaveStrands(STAR532, W), marks: false }, p = cardPass();
  assert.deepEqual([own, strands, own, strands].map((o) => p.frame({ o }).faces), [6, 6, 0, 0], 'each is painted once, and none is taken for the other');
  const ahead = cardPass();
  ahead.frame({ o: own });
  const made = ahead.warm({ o: strands });
  assert.deepEqual([made.said, made.faces, ahead.frame({ o: strands }).faces, ahead.frame({ o: own }).faces], [true, 6, 0, 0]);
});

// The marks of Lee's triangle and of Mercator's strip (his note of Sat 12 Dec 2026, 21:42; the maps of Tue 22 Dec). At rest a
// mark has its size in pixels of the picture; the moving picture reads the marks off the ball, and at one size on the ball a
// mark near the end of the strip was 13 px in radius for 5, one on its middle line 2 for 4, one on a knot of Lee's 29.
test('sphere-gl: on Lee\'s triangle and Mercator\'s strip a mark of the moving picture is as large as the one at rest, at each of his screens, and one on a knot is a dot', () => {
  for (const chart of ['lee', 'mercator']) for (const { viewport: v } of DEVICES) for (const zoom of [0.6, 1, 3]) {
    const G = sphereChartGeom(chart, v.width, v.height, [0, 0], zoom), T = sheetOf(chart), texel = 2 / 1024;
    for (const sig of ['532', '*432', '3*2', '222', '22']) {
      const m = makeModel(parseSignature(sig));
      standSphere(m.st, chart);
      const ink = sheetInk(G, m.st.view, texel);
      for (const c of sceneSphere({ ...m.st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] }).cones) {
        const p = apply3(m.st.view, c.p), at = ink.mark(c), knot = T.knots.some((k) => k[0] * p[0] + k[1] * p[1] + k[2] * p[2] > 1 - 1e-5);
        if (knot && chart === 'mercator') { assert.equal(at, null, 'an end of the strip is nowhere on it'); continue; }
        const { r } = chartMarkSize(G.S * T.scaleAt(p), markRefScale('S', G), markMost(v.width, v.height));
        assert.equal(at.dot, knot);
        // (its angle goes as the square of its size on the sheet: with marks twice as large, since Mon 28 Dec 2026, up to six points of a face for one and a half)
        if (knot) assert.ok(at.ang >= 0.6 * texel && at.ang < 8 * texel && at.fade > 0 && at.fade <= MARK_FILL);
        else assert.ok(Math.abs(at.ang * G.S * T.scaleAt(p) / r - 1) < 1e-6, `${sig} on ${chart} at ${v.width}: ${at.ang * G.S * T.scaleAt(p)} px for ${r}`);
      }
    }
  }
  for (const chart of ['globe', 'stereo', 'projdisc', 'lambert', 'peirce']) assert.equal(sheetInk(sphereChartGeom(chart, 1705, 1082, [0, 0], 1), VIEW, 2 / 1024), null, chart);
});

// The other charts of the ball: a mark goes all over the picture as the ball turns, and there is one size for all. It was that of
// zoom 1 at every zoom: on a globe at zoom 4 a mark of 5 px was one of 19 in every picture of a turn (his note of Wed 23 Dec
// 2026, 12:51: the marks are to stay as they are "when I'm moving"; found beside it).
test('sphere-gl: on the globe and the other charts of the ball a mark of the moving picture is as large as the one at rest at every zoom, and so is the pen of the dashes', () => {
  const said = [];
  for (const chart of ['globe', 'projdisc', 'lambert', 'stereo']) for (const { viewport: v } of DEVICES) for (const zoom of [0.6, 1, 1.5, 2.5, 4]) for (const fluid of [true, false]) {
    const G = sphereChartGeom(chart, v.width, v.height, [0, 0], zoom), ink = ballInk(G), large = markMost(v.width, v.height), { ang, dot } = ink.mark(null);
    const off = [];
    for (let i = 0; i < 20; i++) for (let j = 0; j < 14; j++) {
      const at = unprojectSphere(G, ((i + 0.5) * v.width) / 20, ((j + 0.5) * v.height) / 14);
      if (!at) continue;
      const k = sphereScaleAt(G, at.p), { r } = chart === 'globe' ? { r: globeMarkRadius(G.Rpx, large) } : chartMarkSize(k, markRefScale('S', G), large);
      off.push((ang * k) / r);
    }
    assert.equal(dot, false);
    const mean = Math.exp(off.reduce((a, x) => a + Math.log(x), 0) / off.length), most = Math.max(...off), least = Math.min(...off);
    if (Math.abs(mean - 1) > 0.05) said.push(`${chart} at ${v.width}, zoom ${zoom}: ${mean.toFixed(2)} of its size on the average`);
    if (chart !== 'stereo' && !(most < 1.05 && least > 0.95)) said.push(`${chart} at ${v.width}, zoom ${zoom}: ${least.toFixed(2)} to ${most.toFixed(2)} of its size`);
  }
  assert.deepEqual(said, []);
});

// The dashes of the ball's lines (Fri 25 Dec 2026). A dash is as thin as the chart is large where it lies, and a point of the faces is not so fine: what is laid wider than the pen is to be as much paler for
// it. A sheet's dashes were none of them paler, and on Mercator's strip an upright mirror of *22 was 2.6 times as bright toward the strip's ends in every picture of a drag as at rest.
test('sphere-gl: a dash of the moving picture gives as much light across it as the pen of the rest, wherever it lies on the chart, at every zoom, by night and by day', () => {
  const was = { document: globalThis.document, Path2D: globalThis.Path2D };
  let faces = [];                                                              // each face: { S, fills: [{ alpha, ink, rows }] }, a row the outline of a dash in the points of the face, which is S of them wide
  const anew = (x, y, S) => { faces.push({ S, fills: [] }); };
  const page = { globalAlpha: 1, fillStyle: '', clearRect: anew, fillRect: anew, fill(path) { if (path?.rows) faces.at(-1).fills.push({ alpha: this.globalAlpha, ink: this.fillStyle, rows: path.rows }); } };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy(page, PAINTS_NOTHING), __tapeSource: () => 'canvas' }) };
  globalThis.Path2D = function Path2D() { return new Proxy({ rows: [], moveTo(x, y) { this.rows.push([[x, y]]); }, lineTo(x, y) { this.rows.at(-1).push([x, y]); } }, PAINTS_NOTHING); };
  const rgba = (css) => /rgba?\(([^)]+)\)/.exec(css)[1].split(',').map(Number);
  const off = [];
  let dashes = 0;
  try {
    for (const chart of ['mercator', 'lee', 'globe', 'lambert', 'projdisc', 'stereo']) for (const zoom of [1, 4]) for (const [dark, fluid] of [[true, false], [false, false], [true, true]]) for (const sig of ['*22', '2x']) {
      const G = sphereChartGeom(chart, LAPTOP.W, LAPTOP.H, [0, 0], zoom), { ground } = themeOf(dark), m = makeModel(parseSignature(sig));
      faces = [];
      cardPass().frame({
        sphereChart: chart, zoom, cx: G.cx, cy: G.cy, Rpx: G.Rpx, RpxBase: G.RpxBase, canonScene: sceneSphere(m.st),
        o: { collar: [], dark, ground, fluidMarks: fluid }, motion: { kind: 'S', ...(isSheetChart(chart) ? { peirceVel: [1.5, 0] } : { omega: turnOf(0, 2, 0) }), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 },
      });
      assert.equal(faces.length, 6, `${sig} on ${chart} at ${zoom}${fluid ? ', over a fluid' : ''}: the six faces, once`);
      const pens = [mirrorInk(dark, fluid || chart !== 'globe'), glideInk(dark, fluid || chart !== 'globe')], ofAll = ballInk(G), large = markMost(LAPTOP.W, LAPTOP.H);
      faces.forEach(({ S, fills }, f) => fills.filter((x) => pens.includes(x.ink)).forEach(({ alpha, ink, rows }) => {
        // (its light: over a fluid the faces hold the ink alone, and the page mixes it as a canvas mixes a line; elsewhere the ground is on them, and the moments are averaged in light)
        const [r, g, b, a] = rgba(ink), bare = parseHexRgb(ground), of = (own) => rgbToLin(bare.map((x, i) => x + ([r, g, b][i] / 255 - x) * a * own)).reduce((s, x) => s + x), lin = (own) => of(own) - of(0);
        const light = fluid ? alpha : lin(alpha) / lin(1);
        for (const row of rows) {
          const at = row.map(([x, y]) => { const u = (2 * x) / S - 1, v = (2 * y) / S - 1, { F, R, D } = CUBE_FACES[f]; const p = [0, 1, 2].map((i) => F[i] + u * R[i] + v * D[i]); return Math.max(Math.abs(u), Math.abs(v)) < 1 && p.map((c) => c / Math.hypot(...p)); });
          if (at.some((p) => !p)) continue;
          const mid = [0, 1, 2].map((i) => at.reduce((s, p) => s + p[i], 0)), n = Math.hypot(...mid), wide = Math.hypot(...at[0].map((x, i) => x - at.at(-1)[i]));
          const place = apply3(VIEW, mid.map((x) => x / n)), px = isSheetChart(chart) ? sphereScaleAt(G, place) : ofAll.px();
          dashes++;
          off.push([wide * px * light / dashPen(fluid || chart !== 'globe', large), `${sig} on ${chart} at ${zoom}, ${dark ? 'night' : 'day'}${fluid ? ', over a fluid' : ''}: ${(wide * px).toFixed(1)} px wide at ${light.toFixed(2)} of its light`]);
        }
      }));
    }
  } finally { Object.assign(globalThis, was); }
  off.sort((a, b) => a[0] - b[0]);
  assert.ok(dashes > 3000, `${dashes} dashes`);
  assert.ok(off[0][0] > 0.88, `${off[0][0].toFixed(2)} of its light, ${off[0][1]}`);
  assert.ok(off.at(-1)[0] < 1.12, `${off.at(-1)[0].toFixed(2)} of its light, ${off.at(-1)[1]}`);
});

test('sphere-gl: on Peirce\'s square one size does for all the marks, wherever the ball has turned to, but for one hard by a knot', () => {
  const off = [];
  for (const { viewport: v } of DEVICES) for (const zoom of [0.6, 1, 2.5]) for (const sig of ['532', '*332', '*432', '3*2']) {
    const G = sphereChartGeom('peirce', v.width, v.height, [0, 0], zoom), { ang } = ballInk(G).mark(null), cones = sceneSphere({ ...makeModel(parseSignature(sig)).st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] }).cones;
    for (const a of [0, 0.5, 1, 1.5]) for (const c of cones) { const p = apply3(rodriguesSO3(0.6 * a, 0.7 * a, 0.39 * a), c.p), k = sphereScaleAt(G, p); if (!onKnot('peirce', p, 0.25)) off.push((ang * k) / chartMarkSize(k, markRefScale('S', G), markMost(v.width, v.height)).r); }
  }
  off.sort((a, b) => a - b);
  const [few, half, most] = [0.05, 0.5, 0.95].map((u) => off[Math.floor(u * off.length)]);
  assert.ok(few > 0.75 && Math.abs(half - 1) < 0.15 && most < 1.4, `${off.length} marks: ${few.toFixed(2)}, ${half.toFixed(2)}, ${most.toFixed(2)} of their size at rest`);
});

// The first form of this, of 24 Dec 2026, laid them in the first picture of the next turn: 77 to 200 ms of it in WebKit, after every zoom of a twentieth, where the page before took 1 to 3.
test('sphere-gl: the marks of a zoom are laid into the faces at the next rest, over a fluid one face at a time, and no picture of a turn paints a face for it, however soon it begins', () => {
  const turning = { kind: 'S', omega: turnOf(0, 2, 0), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 };
  for (const sphereChart of ['globe', 'stereo', 'lambert', 'projdisc', 'peirce']) for (const fluidMarks of [false, true]) {
    const c = cardPass(), o = { ...PRINT, fluidMarks }, name = `${sphereChart}${fluidMarks ? ' over a fluid' : ''}`;
    let ms = 1000;
    const at = (zoom) => ({ sphereChart, o, zoom, Rpx: sphereChart === 'globe' ? LAPTOP.Rpx * zoom : LAPTOP.Rpx }), rest = (zoom) => { if (!fluidMarks) c.frame(at(zoom), (ms += 500)); };
    const warm = (zoom) => { const by = []; for (let i = 0; i < 9; i++) { const { said, faces } = c.warm(at(zoom), (ms += 16)); by.push(faces); if (said !== 'more') break; } return by; };
    const turn = (zoom) => { const f = [c.frame({ ...at(zoom), motion: turning }, (ms += 500))]; for (let i = 0; i < 5; i++) f.push(c.frame({ ...at(zoom), motion: turning }, (ms += 16))); return f.map((x) => x.faces); };
    rest(1);
    assert.deepEqual(warm(1), fluidMarks ? [1, 1, 1, 1, 1, 1] : [6], `${name}: the first rest`);
    assert.deepEqual(turn(1), [0, 0, 0, 0, 0, 0], name);
    // (in the stereographic chart a larger ball is also seen less far out, and its marks may come to the same size again)
    const size = (zoom) => ballInk(sphereChartGeom(sphereChart, LAPTOP.W, LAPTOP.H, null, zoom)).key;
    let was = 1;
    for (const zoom of [1.15, 1, 1.12, 1.4]) {
      const anew = size(zoom) !== size(was);
      was = zoom;
      rest(zoom);
      assert.deepEqual(turn(zoom), [0, 0, 0, 0, 0, 0], `${name}, zoom ${zoom}: a turn that begins at once has the faces that are there`);
      rest(zoom);
      assert.deepEqual(warm(zoom), !anew ? [0] : fluidMarks ? [1, 1, 1, 1, 1, 1] : [6], `${name}, zoom ${zoom}: its own at the next rest, in the place of those`);
      assert.deepEqual(turn(zoom), [0, 0, 0, 0, 0, 0], `${name}, zoom ${zoom}: and the turn after that has them`);
      assert.deepEqual(warm(zoom), [0], `${name}: they are kept`);
    }
    // (a pinch within a turn: they stay as they were when it began)
    let painted = 0;
    c.frame({ ...at(1.4), motion: turning }, (ms += 500));
    for (let i = 1; i <= 20; i++) painted += c.frame({ ...at(1.4 * 1.01 ** i), motion: turning }, (ms += 16)).faces;
    assert.equal(painted, 0, name);
  }
});

test('sphere-gl: a turn that comes while a fluid\'s faces are being laid: a set that never was whole is finished in its first picture, and one that had its marks at another size goes on a face a picture', () => {
  const turning = { kind: 'S', omega: turnOf(0, 2, 0), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 }, c = cardPass(), o = { ...PRINT, fluidMarks: true };
  const at = (zoom, more = {}) => ({ o, zoom, Rpx: LAPTOP.Rpx * zoom, ...more });
  let ms = 1000;
  assert.equal(c.warm(at(1), (ms += 16)).said, 'more'); c.warm(at(1), (ms += 16));
  assert.deepEqual([1, 2, 3].map(() => c.frame(at(1, { motion: turning }), (ms += 16)).faces), [4, 0, 0]);
  c.warm(at(1.5), (ms += 500)); c.warm(at(1.5), (ms += 16));
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(() => c.frame(at(1.5, { motion: turning }), (ms += 16)).faces), [1, 1, 1, 1, 0, 0]);
  assert.equal(c.warm(at(1.5), (ms += 500)).said, true);
});

// (Chrome said so in its console five times a visit, on every ball under the Fluid and the Ripples, and under the Jets with the
// marks shown: they were asked for after each face. Fri 25 Dec 2026)
test('sphere-gl: the smaller pictures of the cube with the marks are made once it has its six faces, and no picture is drawn from a cube that lacks them', () => {
  const turning = { kind: 'S', omega: turnOf(0, 2, 0), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 };
  let drawn = 0;
  for (const sphereChart of ['globe', 'stereo', 'peirce', 'projdisc', 'lambert', 'lee', 'mercator']) for (const fluidMarks of [false, true]) for (const laid of sphereChart === 'globe' ? [0, 1, 2, 3, 4, 5, 6] : [2]) {
    const c = cardPass(), o = { ...PRINT, fluidMarks }, name = `${sphereChart}${fluidMarks ? ' over a fluid' : ''}, a turn that begins at ${laid} faces`;
    let ms = 1000;
    // (at the second zoom the marks have another size, and are painted over the faces that are there and shown meanwhile)
    for (const zoom of [1, 1.4]) {
      const at = { sphereChart, o, zoom, Rpx: sphereChart === 'globe' ? LAPTOP.Rpx * zoom : LAPTOP.Rpx }, seen = [];
      ms += 500;
      for (let i = 0; i < laid; i++) seen.push(...c.warm(at, (ms += 16)).events);
      for (let i = 0; i < 7; i++) seen.push(...c.frame({ ...at, motion: turning }, (ms += 16)).events);
      const draws = seen.filter((e) => e.kind && !e.warm);
      assert.equal(seen.filter((e) => e.refused).length, 0, `${name}, zoom ${zoom}: calls that a card refuses`);
      assert.equal(draws.filter((e) => e.stale).length, 0, `${name}, zoom ${zoom}: pictures from a cube without its smaller ones`);
      drawn += draws.length;
    }
  }
  assert.ok(drawn > 400, `${drawn} pictures were drawn`);
});

// (the class of the case above. Until Thu 24 Dec 2026 a mark on Lambert's disc was half as large in motion as at rest, and on it, on
// the projective disc, on Peirce's square and on the stereographic chart it had the ink of the globe's, .5 of it for .78)
test('sphere-gl: on the ball\'s flat charts a mark has the ink that it has at rest, under every print, and on the round ones its size wherever the ball is turned', () => {
  // (one ink for all of them since Mon 28 Dec 2026, and under every print. Until then the globe's was .5 of it over a print of its own colours)
  for (const chart of ['globe', 'lambert', 'projdisc', 'stereo', 'peirce']) assert.equal(ballInk(sphereChartGeom(chart, 1376, 894, [0, 0], 1)).mark(null).fade, MARK_FILL, chart);
  for (const chart of ['lambert', 'projdisc', 'stereo']) for (const { viewport: v } of DEVICES) for (const zoom of [0.6, 1, 3]) for (const view of [VIEW, rodriguesSO3(0.9, -0.6, 0.4)]) {
    const G = sphereChartGeom(chart, v.width, v.height, [0, 0], zoom), ink = ballInk(G);
    for (const c of sceneSphere({ ...makeModel(parseSignature('*532')).st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] }).cones) {
      const p = apply3(view, c.p), k = sphereScaleAt(G, p), at = ink.mark(c), { r } = chartMarkSize(k, markRefScale('S', G), markMost(v.width, v.height));
      assert.deepEqual([at.dot, at.fade], [false, MARK_FILL]);
      // (the stereographic chart's scale goes with the place, and a turn takes a mark through all of them)
      if (chart !== 'stereo' && !(chart === 'projdisc' && p[2] < 0)) assert.ok(Math.abs((at.ang * k) / r - 1) < 1e-9, `${chart} at ${v.width}, zoom ${zoom}: ${at.ang * k} px for ${r}`);
    }
  }
});

test('sphere-gl: a flat chart\'s marks are made at rest for the place and the zoom it stands at, and a drag, Play, a pinch and a turn of the ball paint no face again', () => {
  for (const sphereChart of ['lee', 'mercator', 'peirce', 'lambert', 'projdisc', 'stereo']) {
    const slid = { kind: 'S', ...(isSheetChart(sphereChart) ? { peirceVel: [1.5, 0] } : { omega: turnOf(0, 0, 3) }), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 };
    const c = cardPass(), S = sphereChart;
    assert.equal(c.frame({ sphereChart: S }).faces, 6);
    assert.equal(c.warmMarks({ sphereChart: S }), true);
    let ms = 1000, painted = 0;
    for (let i = 0; i < 30; i++) { const f = c.frame({ sphereChart: S, motion: slid, peircePan: [0.025 * i, 0] }, (ms += 16)); painted += f.faces; assert.equal(f.info.marksInTex, true); }
    for (let i = 0; i < 30; i++) painted += c.frame({ sphereChart: S, motion: slid, zoom: 1.03 ** i }, (ms += 16)).faces;
    for (let i = 0; i < 30; i++) painted += c.frame({ sphereChart: S, motion: { ...slid, omega: turnOf(0, 0, 3) }, viewS: rodriguesSO3(0.3, -0.2, 0.1 + 0.05 * i) }, (ms += 16)).faces;
    assert.equal(painted, 0, `${S}: ${painted} faces painted in the hand`);
    // (it stands elsewhere, larger: its marks are made for that, at rest again)
    c.frame({ sphereChart: S, zoom: 2.4 }, (ms += 500));
    c.warmMarks({ sphereChart: S, zoom: 2.4 }, (ms += 20));
    assert.equal(c.frame({ sphereChart: S, zoom: 2.4, motion: slid }, (ms += 200)).faces, 0);
    // (a hand that goes on before that rest, a drag at once after a zoom or a pinch whose blur goes and comes, has the marks there are, up to
    // a quarter off: six faces in its first moving picture took 79 ms of the page's thread in WebKit on the mini, for 17 without them)
    const go = (zoom, more) => { c.frame({ sphereChart: S, zoom }, (ms += 16)); return c.frame({ sphereChart: S, zoom, motion: slid, ...more }, (ms += 16)); };
    assert.equal(go(2.4 * 1.2).faces, 0, `${S}: a fifth larger`);
    assert.equal(go(2.4 / 1.2).faces, 0, `${S}: a fifth smaller`);
    // (after the rest it has the right ones, laid in the place of those)
    assert.equal(c.warm({ sphereChart: S, zoom: 2.4 * 1.2 }, (ms += 200)).faces, 6, `${S}: the marks made at rest`);
    assert.equal(go(2.4 * 1.2).faces, 0, `${S}: and found by the hand`);
    // (half as large again: on Lee's triangle and Mercator's strip, whose marks have each the size of its place, they are made at once, and once. The other
    // charts have one size for all, and wait for the rest with those there are)
    const placed = S === 'lee' || S === 'mercator';
    assert.equal(go(2.4 * 1.8).faces, placed ? 6 : 0, `${S}: half as large again`);
    assert.equal(go(2.4 * 1.8).faces, 0, `${S}: and are there`);
    if (placed) assert.equal(go(2.4 * 1.8, { viewS: rodriguesSO3(0.5, -0.2, 0.1) }).faces, 6, `${S}: a turned ball has other sizes in other places`);
  }
  // Lambert's disc and the projective one are fitted to the width that the controls leave (`fitW`): their marks are made at rest for that size too.
  for (const sphereChart of ['lambert', 'projdisc']) {
    const R = 0.47 * 640, beside = { sphereChart, fitW: 640, cx: 320, Rpx: R, RpxBase: R }, c = cardPass();
    c.frame(beside);
    c.warmMarks(beside);
    assert.equal(c.frame({ ...beside, motion: { kind: 'S', omega: turnOf(0, 0, 3), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 } }, 1016).faces, 0, sphereChart);
  }
});

test('sphere-gl: deep in a globe the picture comes from a window of its own, cut to the view\'s four corners; the flat charts never take one, and every frame says how fine it is', () => {
  const { W, H, dpr } = LAPTOP;
  // zoom 1: the cube alone, as fine as its faces
  const one = cardPass().frame();
  assert.ok(!one.draws.some((d) => d.kind === 'zoomPatch'));
  assert.equal(one.draws.find((d) => d.kind === 'rest').u.get('uZoomOn'), 0);
  assert.equal(one.info.effectiveFaceSize, one.info.faceSize);
  assert.equal(one.info.ppt, +(2 * LAPTOP.Rpx * dpr / one.info.faceSize).toFixed(3));
  // zoom 6: a window of 2560 (1536 on the lower tier and on a phone) drawn from the pattern's own triangles, which the
  // globe reads, and the frame tells the finer sharpness
  for (const [more, side] of [[{}, 2560], [{ lowTier: true }, 1536], [{ isPhone: true }, 1536]]) {
    const Rpx = LAPTOP.Rpx * 6, f = cardPass().frame({ Rpx, ...more });
    const zp = f.draws.find((d) => d.kind === 'zoomPatch');
    assert.ok(zp && zp.side === side, `${JSON.stringify(more)}: a window of ${zp && zp.side}`);
    assert.equal(f.draws.find((d) => d.kind === 'rest').u.get('uZoomOn'), 1);
    assert.ok(f.info.effectiveFaceSize > f.info.faceSize);
    assert.equal(f.info.ppt, +(2 * Rpx * dpr / f.info.effectiveFaceSize).toFixed(3));
  }
  // the window is cut to the farthest of the view's four corners from its middle, on the ball, and 6 % more (as fine as
  // the window's side allows): whichever corner that is. (Its middle is the third row of its basis.)
  for (const [cx, cy] of [[640 + 250, 450 + 200], [640 - 250, 450 + 200], [640 + 250, 450 - 200], [640 - 250, 450 - 200]]) {
    const Rpx = LAPTOP.Rpx * 4, rest = cardPass().frame({ Rpx, cx, cy }).draws.find((d) => d.kind === 'rest');
    const b = rest.u.get('uZoomBasis'), mid = [b[2], b[5], b[8]], viewT = transpSO3(VIEW), cyUp = H - cy;
    let far = 0;
    for (const qx of [-cx / Rpx, (W - cx) / Rpx]) for (const qy of [-cyUp / Rpx, (H - cyUp) / Rpx]) {
      const p = [qx, qy, Math.sqrt(1 - qx * qx - qy * qy)], q = [0, 1, 2].map((k) => viewT[3 * k] * p[0] + viewT[3 * k + 1] * p[1] + viewT[3 * k + 2] * p[2]);
      far = Math.max(far, Math.acos(Math.min(1, q[0] * mid[0] + q[1] * mid[1] + q[2] * mid[2])));
    }
    const tan = 1 / rest.u.get('uZoomInvTan');
    assert.ok(Math.abs(tan / (1.06 * Math.tan(far)) - 1) < 1e-5, `the ball at ${cx}, ${cy}: a window of ${tan.toFixed(5)}, its farthest corner ${(1.06 * Math.tan(far)).toFixed(5)}`);
  }
  // the flat charts at the same zoom: the cube alone, and their sharpness is told as it is
  for (const sphereChart of ['stereo', 'peirce', 'projdisc', 'lambert']) {
    const f = cardPass().frame({ sphereChart, zoom: 6, Rpx: LAPTOP.Rpx * 6 });
    assert.ok(!f.draws.some((d) => d.kind === 'zoomPatch'), sphereChart);
    assert.equal(f.info.effectiveFaceSize, f.info.faceSize, sphereChart);
  }
});

test('sphere-gl: what the Surface wears of a ball, and a finer part of it, comes from such a window too: it holds all of the ball that the picture shows, and is as fine as the picture', () => {
  // (read off the cube, whose faces have 512 px, a part of 532 that a hand had brought near had one of theirs for twenty of its own: the parts were there, and nothing was sharper for them. No test asked that until Fri 25 Dec 2026)
  const { W, H, dpr } = LAPTOP, R = LAPTOP.Rpx;
  for (const sphereChart of ['projdisc', 'lambert']) for (const [k, dx, dy] of [[5, 0, 0], [8, 1.2, -0.9], [12, -4.5, 3], [16, 0, 6]]) {
    const Rpx = R * k, cx = W / 2 + dx * R, cy = H / 2 + dy * R, f = cardPass().frame({ sphereChart, zoom: k, Rpx, cx, cy, worn: true }), says = `${sphereChart}, ${k} times as large, its middle ${dx}, ${dy} beside`;
    assert.ok(f.draws.some((d) => d.kind === 'zoomPatch'), says); const drawn = f.draws.find((d) => d.kind === 'chartRest' || d.kind === 'rest'), b = drawn.u.get('uZoomBasis'), mid = [b[2], b[5], b[8]], tan = 1 / drawn.u.get('uZoomInvTan'), viewT = transpSO3(VIEW), cyUp = H - cy;
    assert.equal(drawn.u.get('uZoomOn'), 1, says);
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const u = ((i / 8) * W - cx) / Rpx, v = ((j / 8) * H - cyUp) / Rpx, r = u * u + v * v, p = sphereChart === 'projdisc' ? [2 * u, 2 * v, 1 - r].map((c) => c / (1 + r)) : [2 * u * Math.sqrt(Math.max(0, 1 - r)), 2 * v * Math.sqrt(Math.max(0, 1 - r)), 1 - 2 * r]; if (r > 1) continue;
      const q = [0, 1, 2].map((c) => viewT[3 * c] * p[0] + viewT[3 * c + 1] * p[1] + viewT[3 * c + 2] * p[2]), far = Math.acos(Math.min(1, q[0] * mid[0] + q[1] * mid[1] + q[2] * mid[2]));
      assert.ok(Math.tan(far) <= tan * (1 + 1e-6), `${says}: the place ${i}, ${j} of it lies ${far} from the window's middle, and that goes ${Math.atan(tan)} round`);
    }
    // (px of the picture to the ball's radian in its middle, and px of the window there)
    const has = (Rpx * dpr) / 2, window = f.info.effectiveFaceSize / 2; assert.ok(window > 0.55 * has, `${says}: ${window.toFixed(0)} px to the radius, and the picture has ${has.toFixed(0)}`);
  }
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

test('sphere-gl: the projective (3) and equal-area (4) discs are drawn as discs of their own, on a cleared ground, with the rim\'s ink', () => {
  const turning = { kind: 'S', omega: turnOf(0.4, 3, 0), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 };
  for (const [sphereChart, id] of [['projdisc', 3], ['lambert', 4]]) {
    for (const dark of [false, true]) {
      const card = cardPass();
      for (const motion of [null, turning]) {
        const { info, events, draws } = card.frame({ o: { ...PRINT, dark }, sphereChart, motion });
        const label = `${sphereChart}${dark ? ', dark' : ''}${motion ? ', turning' : ''}`;
        const d = draws.find((e) => e.kind === (motion ? 'chartBlur' : 'chartRest'));
        assert.ok(d && d.screen, `${label}: drawn`);
        assert.equal(d.u.get('uSphereChart'), id, label);
        assert.deepEqual(d.u.get('uRimColLin'), rgbToLin(parseHexRgb(dark ? '#5d6b68' : '#7d8a87')), `${label}: the rim's ink`);
        // a disc of its own: its radius is the ball's, and so is the sharpness the frame tells (not Peirce's square's)
        assert.equal(d.u.get('uSphereScale'), sphereChartGeom(sphereChart, LAPTOP.W, LAPTOP.H, null, 1).S, label);
        assert.equal(info.ppt, +(2 * (0.5 * LAPTOP.Rpx) * LAPTOP.dpr / info.effectiveFaceSize).toFixed(3), label);
        // and the ground round the disc is cleared to nothing before it is drawn
        const before = events.slice(0, events.indexOf(d)).reverse(), clear = before.findIndex((e) => e.clear && e.screen);
        assert.ok(clear >= 0 && before[clear].clear.every((x) => x === 0) && !before.slice(0, clear).some((e) => e.kind && e.screen && !e.warm), `${label}: on a cleared ground`);
      }
    }
  }
  // the shaders, as compiled: both of the charts' programs cut the discs with an anti-aliased rim in the rim's ink, the
  // still one by samplers of their own
  const card = cardPass();
  card.frame({ sphereChart: 'projdisc' });
  for (const kind of ['chartRest', 'chartBlur']) {
    const fs = card.fragment(kind);
    assert.ok(fs.includes('uniform vec3 uRimColLin;') && fs.includes('uSphereChart == 3 || uSphereChart == 4'), kind);
  }
  assert.ok(card.fragment('chartRest').includes('sampleProjDiscAt(') && card.fragment('chartRest').includes('sampleLambertAt('));
});

test('sphere-gl: warmPipelines and z=1 render pre-allocate zoom and motion targets with zero mid-zoom allocations and no per-frame rebake under Play', () => {
  const tape = createTape({ keep: true });
  const gl = createTapeGL({ tape });
  let createdTex = 0, createdFbo = 0, createdRb = 0, createdBuf = 0, createdProg = 0, drawZoomCalls = 0, drawn = 0;
  const count = (name, fn) => {
    const orig = gl[name];
    gl[name] = function (...a) { fn(a); return orig.apply(this, a); };
  };
  count('createTexture', () => { createdTex++; });
  count('createFramebuffer', () => { createdFbo++; });
  count('createRenderbuffer', () => { createdRb++; });
  count('createBuffer', () => { createdBuf++; });
  count('linkProgram', () => { createdProg++; });
  count('drawArrays', () => { drawn++; });

  const pass = createSphereCubemapPass(gl, gl.createVertexArray());
  assert.equal(createdProg, 4, 'rest, pass1, pass2, zoomPatch compiled up front');
  // Pre-warm pipelines while idle before switching onto sphere, and the flat charts' programs once a ball is up
  assert.equal(pass.warmPipelines({ ...LAPTOP }), true);
  assert.deepEqual([createdProg, drawn], [4, 0], 'a flat chart of the ball is two presses away from another surface, and so is a hand that turns it');
  assert.deepEqual([pass.warmStep(), drawn > 0], [true, true], 'while that page rests they are made, the turn\'s and then the deep zoom\'s: a finger may take the ball that a press brings at once');
  assert.deepEqual([pass.warmStep(), createdProg], [false, 4]);
  const ahead = drawn;
  assert.deepEqual([pass.warmStep(), drawn], [false, ahead], 'once');
  assert.equal(pass.warmPipelines({ ...LAPTOP, onBall: true }), true);
  assert.equal(createdProg, 10, 'adds the flat charts\' two and Peirce\'s table, the two sheets\' and Lee\'s, at idle');

  const at = (ms, fn) => {
    performance.now = () => ms;
    try { return fn(); } finally { delete performance.now; }
  };
  const args = (more) => ({ o: PRINT, canonScene: SCENE, viewS: VIEW, ...LAPTOP, ...more });

  // Switch frame at z=1: 0 programs, builds bare cubemap without building zoomVbo yet
  const progBeforeSwitch = createdProg;
  at(1000, () => pass.render(args()));
  assert.equal(createdProg, progBeforeSwitch, 'switch compiles 0 programs after warmPipelines');
  assert.equal(pass.warmMarks(args()), true);

  // Zoom 1 -> 6 after warm: 0 new textures, 0 FBOs, 0 renderbuffers, 0 buffers
  const snapTex = createdTex, snapFbo = createdFbo, snapRb = createdRb, snapBuf = createdBuf;
  for (let z = 1.5; z <= 6.0; z += 0.5) {
    at(1050 + z * 16, () => pass.render(args({ zoom: z, Rpx: LAPTOP.Rpx * z })));
  }
  assert.deepEqual(
    [createdTex - snapTex, createdFbo - snapFbo, createdRb - snapRb],
    [0, 0, 0],
    'zooming 1 -> 6 allocates zero textures, FBOs, or renderbuffers mid-gesture',
  );
  assert.equal(createdBuf - snapBuf, 0, 'zooming 1 -> 6 uses zoomVbo prepared in warmMarks without creating buffers mid-gesture');

  // Deep-zoom stationary and small Play turns keep zoomPatch valid across frames instead of rebaking every frame
  const origDrawArrays = gl.drawArrays;
  gl.drawArrays = function (mode, first, cnt) {
    if (cnt > 100) drawZoomCalls++;
    return origDrawArrays.call(this, mode, first, cnt);
  };
  // Static redraws at z=4 must not rebake
  drawZoomCalls = 0;
  at(2000, () => pass.render(args({ zoom: 4, Rpx: LAPTOP.Rpx * 4 })));
  at(2016, () => pass.render(args({ zoom: 4, Rpx: LAPTOP.Rpx * 4 })));
  assert.equal(drawZoomCalls, 1, 'stationary deep zoom bakes zoomPatch once and reuses it across idle redraws');

  // Small Play rotation at z=3.5: warmMarks pre-populates marksZoomVbo cleanly and small rotation steps do not rebake every frame
  const turning = { kind: 'S', omega: turnOf(0, 0.35, 0), open: 1 / 60, step: 1 / 60, frameT: 1 / 60, shutter: 1 };
  at(2100, () => pass.render(args({ zoom: 3.5, Rpx: LAPTOP.Rpx * 3.5 })));
  at(2120, () => pass.warmMarks(args({ zoom: 3.5, Rpx: LAPTOP.Rpx * 3.5 })));
  const bufBeforeTurn = createdBuf;
  drawZoomCalls = 0;
  let v = VIEW;
  for (let k = 0; k < 4; k++) {
    v = mulSO3(rodriguesSO3(0, 0.008, 0), v);
    at(2200 + k * 16, () => pass.render(args({ viewS: v, zoom: 3.5, Rpx: LAPTOP.Rpx * 3.5, motion: turning })));
  }
  assert.equal(createdBuf - bufBeforeTurn, 0, 'deep-zoom Play reuses marksZoomVbo warmed by warmMarks');
  assert.equal(drawZoomCalls, 2, 'deep-zoom Play rebakes only on first motion marks transition, not every rotating frame');
});

// Mon 28 Dec 2026: with the painter of the pattern opened by a press of the Weave, "Compiling sphere pattern shaders… 0 / 4 · 0%" stood over ∗642 in the disc, on the live page too.
test('sphere-gl: the page\'s bar tells of the ball\'s programs where a ball is up, and says nothing of them where they are made beside another surface', () => {
  const bar = firstBusy(shaderCompile);
  for (const isBall of [true, false]) {
    const pass = createSphereCubemapPass(createTapeGL({ tape: createTape() }), {}, { asyncCompile: true, isNext: () => isBall });
    assert.deepEqual([shaderCompile.getState().active, bar.getState().active], [true, isBall], isBall ? 'a ball' : 'another surface');
    pass.dispose();
    assert.equal(shaderCompile.getState().active, false);
  }
});

test('sphere-gl: the triangles that a stone of a ball is filled with meet side to side, so no ground shows between two of them', () => {
  let halved = 0;
  for (const sig of ['532', '*532', '432', '*432', '332', '3*2', '222', '33', 'x']) for (const poly of Object.values(printOf(makeModel(sig), {}, 'pebbles')).flatMap((g) => (g?.strands ? [...g] : [])).filter((p) => p.look === 'fill')) {
    const line = subdivideSphereSmooth(poly, true, 0.02), arr = [], once = new Map(), nameOf = (p) => p.map((v) => v.toFixed(9)).join();
    emitSpherePolyTris(arr, line, null, [1, 1, 1, 1]);
    const corners = Array.from({ length: arr.length / 7 }, (_, i) => nameOf(arr.slice(7 * i, 7 * i + 3)));
    halved += corners.length / 3 - (line.length - 2);
    // (a side of a triangle is that of its neighbour the other way round, or a piece of the outline)
    corners.forEach((a, i) => { const b = corners[i % 3 === 2 ? i - 2 : i + 1]; if (!once.delete(`${b} ${a}`)) once.set(`${a} ${b}`, 1); });
    const own = line.map(nameOf), outline = new Set(own.flatMap((a, i) => { const b = own[(i + 1) % own.length]; return [`${a} ${b}`, `${b} ${a}`]; }));
    assert.equal([...once.keys()].filter((side) => !outline.has(side)).length, 0, `${sig}: sides that no other triangle has, of ${corners.length / 3} triangles`);
  }
  assert.ok(halved > 100, `${halved} more triangles than the outlines ask`);
});
