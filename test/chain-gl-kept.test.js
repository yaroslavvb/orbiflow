// The two pictures before the one in hand, that a flick over the hyperbolic plane is averaged from as well (src/chain-gl-kept.js): the pass's own text, run in Node by the numbers that it is told, beside the charts of
// src/chart.js; which pictures are kept, and when they are let go; and that the pane's shutter asks for them in a flick and in nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FLICK_PX, KEPT_FS, KEPT_MOMENTS, createKeptPictures } from '../src/chain-gl-kept.js';
import { createChainGL } from '../src/chain-gl.js';
import { fadeZ } from '../src/chain-gl-insts.js';
import { chartGeomAt, projectInto, unproject } from '../src/chart.js';
import { UHP_ID, BAND_ID } from '../src/chart-ids.js';
import { psuToSO21Mat } from '../src/fidelity-math.js';
import { apply3, linChanToSrgb, mul3, smoothstep, srgbChanToLin } from '../src/gl-math.js';
import { genExp } from '../src/vendor/motion/motion-60hz.js';
import { TAP_PITCH_PX } from '../src/exposure-spacing.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';
import { shader } from './_glsl-card.js';

const STEP = 1 / 60;
/** Every kind of chart, and those whose plane goes on past the window: [its name, how it stands]. */
const CHARTS = [
  ['the disc', { chart: 'disc' }], ['the disc three times as large', { chart: 'disc', zoom: 3 }], ['Klein\'s disc', { chart: 'klein' }],
  ['the half-plane', { chart: 'uhp' }], ['the half-plane, turned and nearer', { chart: 'uhp', angle: 0.7, zoom: 2 }],
  ['the strip', { chart: 'band' }], ['the strip, upright', { chart: 'band', W: 620, H: 900 }],
  ...['equi', 'log', 'area', 'soft'].map((chart) => [`the ${chart} view`, { chart }]),
];
const geomOf = ({ chart, W = 900, H = 620, angle = 0, zoom = 1 }) => chartGeomAt(chart, W, H, angle, undefined, undefined, undefined, zoom);

/** The kept pictures over a card that does nothing but keep what it is told, by name. */
function made() {
  const told = {}, draws = [], names = { prog: {}, u: new Proxy({}, { get: (_, name) => name }) };
  let made = 0;
  const put = (name, ...v) => { told[name] = v.length > 1 ? v : v[0]; }, fours = (name, v) => { told[name] = Array.from({ length: v.length / 4 }, (_, i) => Array.from(v.subarray(4 * i, 4 * i + 4))); };
  const gl = {
    TEXTURE0: 0, TEXTURE_2D: 1, activeTexture() {}, bindTexture() {}, uniform1i: put, uniform1f: put, uniform2f: put, uniform3f: put, uniform4f: put,
    uniform1fv: (name, v) => put(name, Array.from(v)), uniform4fv: fours, drawArrays: () => draws.push({ ...told }),
  };
  const kept = createKeptPictures({
    gl: () => gl, programs: { ask: () => [names], forget() {} },
    begin(p, src, fbo, w, h, { gW, gH }) { Object.assign(told, { uCssSize: [gW, gH], uDstInv: [1 / w, 1 / h], into: fbo }); return p.u; },
    fit: (T, w, h) => (T && T.w === w && T.h === h ? T : { tex: {}, fbo: {}, w, h, at: ++made }),
  });
  return { kept, told, draws, made: () => made };
}

/** A plan as chain-gl-geom.js, resolveBlurPlan, gives it: a step of `px` css px, and the exposure `steps` of them long. */
const planOf = (px, steps = 2) => ({ passes: 2, span: STEP, steps, stepPx: px });
/** A step of `px` css px in the picture's middle, the way `a`, with a turn of `k` beside it. */
function motionOf(G, px, a = 0, k = 0) {
  const by = px / G.originScale / 2 / STEP;
  return { X: { k: k / STEP, br: by * Math.cos(a), bi: by * Math.sin(a) }, step: STEP };
}
const along = ({ X }, t) => psuToSO21Mat(genExp(X, t));

/** Three frames of a flick whose last two steps are `before` and `now`; and what the pass of the third is told. */
function third(G, before, now, { px = 100, pxBefore = px, steps = 2, more = {} } = {}) {
  const it = made(), seen = { key: 'one', G, W: G.W, H: G.H, ...more }, w = 2 * G.W, h = 2 * G.H, to = { fbo: null, w, h };
  it.kept.prepare(w, h);
  it.kept.keep({}, seen, before, planOf(pxBefore), w, h);
  it.kept.keep({}, seen, before, planOf(pxBefore), w, h);
  it.kept.expose(to, {}, seen, now, planOf(px, steps), 2);
  // (what it writes is read here as the light that it is, and not as the canvas keeps it)
  return { ...it, told: { ...it.told, uShown: 0 } };
}

/** How far inside of the rim a place of the chart is drawn, css px, as the pass counts it: -1 outside of the window. */
function insideOf(G, [x, y]) {
  if (!(x >= 0 && x <= G.W && y >= 0 && y <= G.H)) return -1;
  if (G.chartId === UHP_ID) return G.y0 - y;
  if (G.chartId === BAND_ID) return Math.PI / 2 * G.S - Math.abs(G.upright ? x - G.cx : y - G.cy);
  return G.Rpx - Math.hypot(x - G.cx, y - G.cy);
}

test('each moment of a flick is read from the picture that has its place about as large as it was seen, at that place, on every chart', () => {
  // (a sampler that gives the place it is read at, and which picture it is; a moment by itself has all the light)
  const picture = (which) => ([u, v]) => [u, v, which / 2, 1];
  for (const [name, how] of CHARTS) {
    // (a view with a reach shows no more of the plane than that, and 250 px are five units of it and more: there the hand goes one and a fifth)
    const G = geomOf(how), px = /equi|log|area/.test(name) ? 1.2 * G.originScale : 250, pxBefore = 0.8 * px, before = motionOf(G, pxBefore, 0.4, 0.05), now = motionOf(G, px, -0.4, -0.1);
    const steps = 1 + pxBefore / px, { told } = third(G, before, now, { px, pxBefore, steps }), sh = shader(KEPT_FS);
    assert.equal(told.uPictures, 3);
    sh.set({ ...told, uSrc: picture(0), uOne: picture(1), uTwo: picture(2) });
    // where a place of this picture stood in the one before it, and in the one before that
    const home = along(now, -STEP), homes = [[1, 0, 0, 0, 1, 0, 0, 0, 1], home, mul3(along(before, -STEP), home)];
    const from = [0, 0, 0, 0], at = [0, 0, 0];
    for (let i = 0; i < KEPT_MOMENTS; i++) {
      const t = (i + 1) / KEPT_MOMENTS * steps * STEP;
      // (past the step the way is that of the step before, at this one's pace: a hundred px in the time in which it went eighty)
      const S = t <= STEP ? along(now, t) : mul3(along(now, STEP), along(before, (t - STEP) * px / pxBefore));
      sh.set({ uLight: Array.from({ length: KEPT_MOMENTS }, (_, k) => (k === i ? 1 : 0)) });
      for (let gy = 0; gy < 9; gy++) for (let gx = 0; gx < 11; gx++) {
        const x = (gx + 0.5) / 11 * G.W, y = (gy + 0.5) / 9 * G.H, here = unproject(G, x, y);
        if (!here) continue;
        const places = homes.map((T) => { projectInto(G, apply3(T, apply3(S, here.p)), at); return [at[0], at[1]]; });
        const inside = places.map((p) => insideOf(G, p)), off = inside.map((d) => (d > 0 ? Math.abs(Math.log2(d / insideOf(G, [x, y]))) : Infinity)), nearest = off.slice().sort((a, b) => a - b);
        const k = off[0] < 0.4 ? 0 : nearest[0] < Infinity ? off.indexOf(nearest[0]) : -1;
        // (which of two it is, is a matter of rounding where they have it alike, or where it stands on the border of what one of them has)
        if (Math.abs(off[0] - 0.4) < 0.01 || (off[0] > 0.4 && nearest[1] - nearest[0] < 0.01) || inside.some((d) => Math.abs(d) < 0.1)) continue;
        const o = sh.run({ gl_FragCoord: [2 * x, 2 * (G.H - y), 0, 1] }).o;
        from[k < 0 ? 3 : k]++;
        const [wx, wy] = k < 0 ? [x, y] : places[k], what = `${name}, moment ${i}, the pixel at ${x.toFixed(0)}, ${y.toFixed(0)}`;
        assert.equal(2 * o[2], Math.max(0, k), `${what}: read from picture ${2 * o[2]}, wanted ${k} (${inside.map((d) => d.toFixed(1))} px inside)`);
        assert.ok(Math.hypot(o[0] * G.W - wx, (1 - o[1]) * G.H - wy) < 0.2, `${what}: read at ${(o[0] * G.W).toFixed(2)}, ${((1 - o[1]) * G.H).toFixed(2)}, wanted ${wx.toFixed(2)}, ${wy.toFixed(2)}`);
      }
    }
    assert.ok(from[0] > 100 && from[1] > 5, `${name}: ${from} moments from the three pictures and from none`);
    assert.ok(from[3] < 0.03 * (from[0] + from[1] + from[2]), `${name}: ${from[3]} moments had no place in any`);
  }
});

test('the light of the moments is the exposure\'s own, and what none of the pictures has is left out of the average', () => {
  const G = geomOf({ chart: 'uhp' }), now = motionOf(G, 300), { told } = third(G, now, now, { steps: 1.5 }), sum = told.uLight.reduce((a, x) => a + x, 0);
  assert.ok(Math.abs(sum - 1) < 1e-6);
  // (a step and a half: it rises over half a step, holds for half, and falls over half)
  assert.ok(told.uLight[0] < 0.2 * told.uLight[8] && told.uLight[15] < 0.2 * told.uLight[8] && Math.abs(told.uLight[7] - told.uLight[8]) < 1e-6);
  const sh = shader(KEPT_FS), even = () => [0.25, 0.5, 0.75, 1];
  sh.set({ ...told, uSrc: even, uOne: even, uTwo: even });
  for (const [x, y] of [[1, 1], [899, 5], [450, 300], [20, 600], [880, 615]]) {
    const o = sh.run({ gl_FragCoord: [2 * x, 2 * (G.H - y), 0, 1] }).o;
    o.forEach((v, i) => assert.ok(Math.abs(v - even()[i]) < 1e-5, `an even picture stays as it is at ${x}, ${y}: ${o}`));
  }
});

test('the dark ring by a disc\'s rim stays where it is in a flick, and is not drawn over the print', () => {
  // A print laid tile by tile goes out into the ground over the last of its scene (chain-gl-insts.js, fadeZ): five pixels by the rim of a disc of 1000. All of this one
  // is as light as 0.4 on a ground of 0.01, and on paper it is dark: 0.05, and the ground 0.9. The painter mixes the two as the screen keeps them, once for each of the
  // layers that lie one over another there: with four of them as much is left of the ground as the fourth power says.
  for (const [theme, print, bare] of [['dark', 0.4, 0.01], ['light', 0.05, 0.9]]) {
    const G = geomOf({ chart: 'disc', W: 1700, H: 1080 }), sceneR = 6, z = fadeZ(G, sceneR), ground = linChanToSrgb(bare);
    const cosh = (s) => (1 + s) / Math.max(1e-6, 1 - s), out = (x, y) => smoothstep(z[0], z[1], cosh(((x - G.cx) ** 2 + (y - G.cy) ** 2) / G.Rpx ** 2)) ** 4;
    const light = (x, y) => srgbChanToLin(linChanToSrgb(print) * (1 - out(x, y)) + ground * out(x, y)), picture = ([u, v]) => { const l = light(u * G.W, (1 - v) * G.H); return [l, l, l, 1]; };
    const now = motionOf(G, 350), { told } = third(G, now, now, { px: 350, more: { sceneR } });
    const kept = shader(KEPT_FS), alone = shader(KEPT_FS);
    kept.set({ ...told, uSrc: picture, uOne: picture, uTwo: picture });
    // (as it was: one picture, and nothing known of its rim)
    alone.set({ ...told, uPictures: 1, uFadeZ: [0, 0], uSrc: picture });
    let worst = 0, was = 0, ring = 0;
    for (let i = 0; i < 24; i++) for (const d of [1.5, 3, 5, 9, 20, 60, 200]) {
      const a = 2 * Math.PI * i / 24, r = G.Rpx - d, x = G.cx + r * Math.cos(a), y = G.cy + r * Math.sin(a), pixel = { gl_FragCoord: [2 * x, 2 * (G.H - y), 0, 1] };
      worst = Math.max(worst, Math.abs(kept.run(pixel).o[0] - light(x, y)));
      was = Math.max(was, Math.abs(alone.run(pixel).o[0] - light(x, y)));
      if (d < 9) ring = Math.max(ring, Math.abs(light(x, y) - print));
    }
    assert.ok(ring > 0.1 && was > 0.15, `${theme}: with its own picture alone the light is off by ${was.toFixed(3)}: this disc has the fault`);
    assert.ok(worst < 0.1 * was, `${theme}: the light is off by ${worst.toFixed(4)} at the most, and was by ${was.toFixed(4)}`);
  }
});

test('a picture is kept for the two that follow on it, and no other: rest, another print, another chart and another size let go of them', () => {
  const G = geomOf({ chart: 'disc' }), W = G.W, H = G.H, it = made(), to = { fbo: null, w: 2 * W, h: 2 * H }, m = motionOf(G, 100), seen = { key: 'one', G, W, H };
  it.kept.prepare(2 * W, 2 * H);
  assert.equal(it.made(), 2, 'room for two, made at rest');
  const frame = (what = seen) => { it.kept.expose(to, {}, what, m, planOf(100), 2); const of = it.told.uPictures; it.kept.keep({}, what, m, planOf(100), 2 * W, 2 * H); return of; };
  assert.deepEqual([frame(), frame(), frame(), frame()], [1, 2, 3, 3], 'the first frame has its own alone; then one more, and two');
  assert.equal(it.draws.filter((d) => d.uPictures === 0 && d.uShown === 0 && d.into).length, 4, 'each is kept once');
  it.kept.forget();
  assert.deepEqual([frame(), frame()], [1, 2], 'after a rest it begins anew');
  assert.deepEqual([frame({ ...seen, key: 'another' }), frame({ ...seen, key: 'another' })], [1, 2]);
  const nearer = geomOf({ chart: 'disc', zoom: 1.01 });
  assert.deepEqual([frame({ ...seen, G: nearer }), frame({ ...seen, G: nearer })], [1, 2]);
  assert.equal(it.made(), 2, 'no moving frame made any');
});

test('the pane reads the pictures before it in a flick over the hyperbolic plane, and in nothing else', () => {
  const realNow = Object.getOwnPropertyDescriptor(performance, 'now');
  let prog = null, u = {}, clock = 1000, textures = 0;
  const passes = [], keep = (n) => (loc, ...v) => { if (loc) u[loc.name] = n === 1 ? v[0] : v; }, list = (loc, v) => { if (loc) u[loc.name] = Array.from(v); };
  const { gl } = createMockGl({
    shaders: null, ext: 'parallel', without: ['getUniformBlockIndex', 'uniformBlockBinding', 'checkFramebufferStatus'],
    own: (base) => ({
      SRGB8_ALPHA8: 0x8c43, ARRAY_BUFFER: 0x8892, TRIANGLE_STRIP: 0x0005, deleteBuffer() {}, enableVertexAttribArray() {}, vertexAttribPointer() {}, vertexAttribDivisor() {}, pixelStorei() {}, scissor() {}, drawArraysInstanced() {},
      createTexture: () => { textures++; return { id: textures }; }, useProgram: (p) => { prog = p; u = {}; }, drawArrays: () => { passes.push({ prog, u: { ...u } }); },
      uniform1i: keep(1), uniform1f: keep(1), uniform2f: keep(2), uniform3f: keep(3), uniform4f: keep(4), uniform1fv: list, uniform4fv: list, checkFramebufferStatus: () => base.FRAMEBUFFER_COMPLETE ?? 0x8cd5,
    }),
  });
  const canvas = fakeCanvas({ gl, width: 1800, height: 1400, className: 'chain-gl' }), over = fakeCanvas({ width: 1800, height: 1400, parentElement: canvas.parentElement, without: ['style', 'remove'] });
  const page = swapGlobals({
    Path2D: class { moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {} },
    document: { createElement: () => canvas }, window: { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) },
  });
  try {
    performance.now = () => clock;
    const chain = createChainGL(over), target = chain.getBlurTarget(1800, 1400, 0, 2, 0);
    chain.prepareShutter('H', 'disc');
    const frame = (px, { key = 'a print', motion = {}, more = {} } = {}) => {
      clock += 1000 * STEP;
      passes.length = 0;
      const res = chain.applyBlurToFbo(target.sharpTex, null, 1800, 1400, {
        W: 900, H: 700, dpr: 2, kind: 'H', chart: 'disc', motion: { X: { k: 0, br: 1.2, bi: 0 }, open: 2 * STEP, step: STEP, frameT: STEP, tent: true, taps: 12, ...motion }, travelPx: 2 * px, pictureKey: key, ...more,
      });
      const of = (p) => ('uPictures' in p.u ? (p.u.uPictures ? 'before' : 'keep') : 'own');
      return { ways: passes.map(of).join(' '), res, passes: passes.slice() };
    };
    frame(300);
    chain.noteSharpFrame();
    const before = textures;
    // (its picture drawn out over a part of the way; the moments of the whole, from that one and those before it; and it is kept)
    const OWN = 'own own', FLICK = 'own before keep', of = ({ passes }) => passes[1].u.uPictures;
    const first = frame(300), second = frame(300), third = frame(300), out = third.passes[0].u, info = chain.blurInfo();
    assert.deepEqual([first, second, third].map((f) => [f.ways, of(f)]), [[FLICK, 1], [FLICK, 2], [FLICK, 3]]);
    // (the first pass fills a sixteenth of the exposure, from where a moment begins toward now: with the beginnings of the sixteen that is all of it, and nothing ahead of the pose)
    assert.ok(out.uLabSpan[1] === 0 && Math.abs(out.uLabSpan[0] + third.res.steps * STEP / KEPT_MOMENTS) < 1e-12);
    assert.equal(info.passes, 2);
    assert.ok(300 / info.effectiveTaps <= TAP_PITCH_PX && info.blurSteps > 1.9, `its moments stand ${(300 / info.effectiveTaps).toFixed(2)} px apart over ${info.blurSteps} steps`);
    assert.equal(frame(300, { motion: { zoomLog: 0.02 } }).ways, OWN, 'a zoom has another chart in every picture');
    assert.equal(of(frame(300)), 1);
    assert.equal(frame(FLICK_PX - 1).ways, OWN, 'a slower one has its own');
    assert.equal(of(frame(300)), 1);
    chain.noteSharpFrame();
    assert.equal(of(frame(300)), 1, 'after a picture at rest it begins anew');
    clock += 200;
    assert.equal(of(frame(300)), 1, 'and after a pause');
    assert.equal(of(frame(300, { key: 'another' })), 1, 'and with another print');
    assert.equal(frame(300, { key: '' }).ways, OWN, 'a picture that nobody named is not kept');
    assert.equal(frame(300, { more: { kind: 'E', chart: 'plane', scaleE: 200 } }).ways, OWN, 'nor is the flat plane\'s');
    assert.equal(textures, before, 'no moving frame made a picture');
  } finally {
    if (realNow) Object.defineProperty(performance, 'now', realNow); else delete performance.now;
    page.restore();
  }
});
