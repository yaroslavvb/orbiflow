// The two pictures before the one in hand, that a flick over the hyperbolic plane is averaged from as well (src/chain-gl-kept.js): the pass's own text, run in Node by the numbers that it is told, beside the charts of
// src/chart.js; which pictures are kept, and when they are let go; that the pane's shutter asks for them in a flick and in nothing else; and all of that shutter's passes, one after another, over a pattern that a
// formula tells: the last picture of a flick beside the mean of the pattern along the way that it came.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FLICK_PX, KEPT_FS, KEPT_MOMENTS, STAYS_PX, createKeptPictures, layMoments, tapsOut } from '../src/chain-gl-kept.js';
import { createChainGL } from '../src/chain-gl.js';
import { fadeZ } from '../src/chain-gl-insts.js';
import { bandMotion, chartGeomAt, projectInto, uhpBorelMotion, unproject } from '../src/chart.js';
import { UHP_ID, BAND_ID } from '../src/chart-ids.js';
import { psuToSO21Mat } from '../src/fidelity-math.js';
import { makeModel, featuresOf } from '../src/model.js';
import { rimsMapToCollar } from '../src/page-scene.js';
import { rims } from '../src/pattern.js';
import { parseSignature } from '../src/signature.js';
import { apply3, linChanToSrgb, mul3, smoothstep, srgbChanToLin } from '../src/gl-math.js';
import { genExp, genLog, so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { exposureWeights } from '../src/exposure.js';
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

/** The kept pictures over a card that does nothing but keep what it is told, by name; `draws`, what each draw was told, and `from`, the four pictures that it reads. */
function made() {
  const told = {}, draws = [], bound = [], names = { prog: {}, u: new Proxy({}, { get: (_, name) => name }) };
  let made = 0, unit = 0;
  const put = (name, ...v) => { told[name] = v.length > 1 ? v : v[0]; }, fours = (name, v) => { told[name] = Array.from({ length: v.length / 4 }, (_, i) => Array.from(v.subarray(4 * i, 4 * i + 4))); };
  const gl = {
    TEXTURE0: 0, TEXTURE_2D: 1, activeTexture: (n) => { unit = n; }, bindTexture: (_, tex) => { bound[unit] = tex; }, uniform1i: put, uniform1f: put, uniform2f: put, uniform3f: put, uniform4f: put,
    uniform1fv: (name, v) => put(name, Array.from(v)), uniform4fv: fours, drawArrays: () => draws.push({ ...told, from: [told.uSrc, told.uBegun, told.uEnded, told.uBefore].map((n) => bound[n]) }),
  };
  const kept = createKeptPictures({
    gl: () => gl, programs: { ask: () => [names], forget() {} },
    begin(p, src, fbo, w, h, { gW, gH }) { Object.assign(told, { uCssSize: [gW, gH], uDstInv: [1 / w, 1 / h], into: fbo }); return p.u; },
    fit: (T, w, h) => { if (T && T.w === w && T.h === h) return T; const tex = { at: ++made }; return { tex, fbo: { tex }, w, h }; },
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

/** Three frames of a flick whose last two steps are `before` and `now`; and what the pass that lays the moments of the third is told. (`alone`: the third without the two before it.) */
function third(G, before, now, { px = 100, pxBefore = px, steps = 2, more = {}, alone = false } = {}) {
  const it = made(), seen = { key: 'one', G, W: G.W, H: G.H, ...more }, to = { fbo: null, w: 2 * G.W, h: 2 * G.H };
  for (let i = 0; i < (alone ? 0 : 2); i++) it.kept.expose(to, { tex: {}, flip: 0 }, seen, before, planOf(pxBefore), 2, () => {});
  it.kept.expose(to, { tex: {}, flip: 0 }, seen, now, planOf(px, steps), 2, () => {});
  return { ...it, told: it.draws.filter((d) => d.uPictures > 0).pop() };
}

/** How large a point of the plane is drawn, px to its unit, by the chart's own measure (src/chart.js), and where; 0 past the rim, and outside of the window. `near`: it stands by the border of the two. */
function sizeOf(G, p) {
  const [x, y, k] = projectInto(G, p, [0, 0, 0]), room = Math.min(x, y, G.W - x, G.H - y, G.chartId === UHP_ID || G.chartId === BAND_ID ? Infinity : G.Rpx - Math.hypot(x - G.cx, y - G.cy));
  return { x, y, size: room > 0 ? k : 0, near: Math.abs(room) < 0.1 };
}

test('each moment of a flick is read from that one of its step\'s two pictures which has its place about as large as it was seen, at that place, on every chart', () => {
  // (a sampler that gives the place it is read at, and which picture it is; a moment by itself has all the light)
  const picture = (which) => ([u, v]) => [u, v, which / 4, 1];
  for (const [name, how] of CHARTS) {
    // (a view with a reach shows no more of the plane than that, and 250 px are five units of it and more: there the hand goes one and a fifth)
    const G = geomOf(how), px = /equi|log|area/.test(name) ? 1.2 * G.originScale : 250, pxBefore = 0.8 * px, before = motionOf(G, pxBefore, 0.4, 0.05), now = motionOf(G, px, -0.4, -0.1);
    const steps = 1 + pxBefore / px, { told } = third(G, before, now, { px, pxBefore, steps }), sh = shader(KEPT_FS);
    assert.equal(told.uPictures, 3);
    sh.set({ ...told, uSrc: picture(0), uBegun: picture(1), uEnded: picture(2), uBefore: picture(3) });
    // where a place of this picture stood in the one before it, and in the one before that
    const home = along(now, -STEP), homes = [[1, 0, 0, 0, 1, 0, 0, 0, 1], home, mul3(along(before, -STEP), home)];
    const from = [0, 0, 0, 0, 0];
    for (let i = 0; i < KEPT_MOMENTS; i++) {
      const t = (i + 1) / KEPT_MOMENTS * steps * STEP, past = t > STEP * (1 + 1e-9), pair = past ? homes.slice(1) : homes.slice(0, 2);
      // (past the step the way is that of the step before, as it came)
      const S = t <= STEP ? along(now, t) : mul3(along(now, STEP), along(before, t - STEP));
      sh.set({ uLight: Array.from({ length: KEPT_MOMENTS }, (_, k) => (k === i ? 1 : 0)) });
      for (let gy = 0; gy < 9; gy++) for (let gx = 0; gx < 11; gx++) {
        const x = (gx + 0.5) / 11 * G.W, y = (gy + 0.5) / 9 * G.H, here = unproject(G, x, y);
        if (!here) continue;
        const own = sizeOf(G, here.p).size, places = pair.map((T) => sizeOf(G, apply3(T, apply3(S, here.p))));
        const off = places.map(({ size }) => (size > 0 ? Math.abs(Math.log2(size / own)) : Infinity)), good = off.findIndex((d) => d < Math.log2(1.32)), nearest = off.slice().sort((a, b) => a - b);
        const k = good >= 0 ? good : nearest[0] < Infinity ? off.indexOf(nearest[0]) : -1;
        // (which of two it is, is a matter of rounding where they have it alike, or where it stands on the border of what one of them has)
        if (off.some((d) => Math.abs(d - Math.log2(1.32)) < 0.01) || (good < 0 && nearest[1] - nearest[0] < 0.01) || places.some((p) => p.near)) continue;
        const o = sh.run({ gl_FragCoord: [x, G.H - y, 0, 1] }).o;
        from[k < 0 ? 4 : k + (past ? 2 : 0)]++;
        const { x: wx, y: wy } = k < 0 ? { x, y } : places[k], what = `${name}, moment ${i}, the pixel at ${x.toFixed(0)}, ${y.toFixed(0)}`;
        if (k >= 0) assert.equal(4 * o[2], k + (past ? 2 : 0), `${what}: read from picture ${4 * o[2]}, wanted ${k + (past ? 2 : 0)} (as large as it was seen but for ${off.map((d) => d.toFixed(2))} doublings)`);
        assert.ok(Math.hypot(o[0] * G.W - wx, (1 - o[1]) * G.H - wy) < 0.2, `${what}: read at ${(o[0] * G.W).toFixed(2)}, ${((1 - o[1]) * G.H).toFixed(2)}, wanted ${wx.toFixed(2)}, ${wy.toFixed(2)}`);
      }
    }
    assert.ok(from[0] > 100 && from[1] > 5 && from[2] > 100, `${name}: ${from} moments from the two pictures of this step, the two of the step before, and from none`);
    assert.ok(from[4] < 0.03 * (from[0] + from[1] + from[2] + from[3]), `${name}: ${from[4]} moments had no place in either`);
  }
});

test('the light of the moments is the exposure\'s own, and what none of the pictures has is left out of the average', () => {
  const G = geomOf({ chart: 'uhp' }), now = motionOf(G, 300), { told } = third(G, now, now, { steps: 1.5 }), sum = told.uLight.reduce((a, x) => a + x, 0);
  assert.ok(Math.abs(sum - 1) < 1e-6);
  // (a step and a half: it rises over half a step, holds for half, and falls over half)
  assert.ok(told.uLight[0] < 0.2 * told.uLight[8] && told.uLight[15] < 0.2 * told.uLight[8] && Math.abs(told.uLight[7] - told.uLight[8]) < 1e-6);
  const sh = shader(KEPT_FS), even = () => [0.25, 0.5, 0.75, 1];
  sh.set({ ...told, uSrc: even, uBegun: even, uEnded: even, uBefore: even });
  for (const [x, y] of [[1, 1], [899, 5], [450, 300], [20, 600], [880, 615]]) {
    const o = sh.run({ gl_FragCoord: [x, G.H - y, 0, 1] }).o;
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
    const now = motionOf(G, 350), { told } = third(G, now, now, { px: 350, more: { sceneR } }), first = third(G, now, now, { px: 350, alone: true }).told;
    const kept = shader(KEPT_FS), alone = shader(KEPT_FS);
    kept.set({ ...told, uSrc: picture, uBegun: picture, uEnded: picture, uBefore: picture });
    // (as it was: one picture, and nothing known of its rim)
    alone.set({ ...first, uSrc: picture });
    let worst = 0, was = 0, ring = 0;
    for (let i = 0; i < 24; i++) for (const d of [1.5, 3, 5, 9, 20, 60, 200]) {
      const a = 2 * Math.PI * i / 24, r = G.Rpx - d, x = G.cx + r * Math.cos(a), y = G.cy + r * Math.sin(a), pixel = { gl_FragCoord: [x, G.H - y, 0, 1] };
      worst = Math.max(worst, Math.abs(kept.run(pixel).o[0] - light(x, y)));
      was = Math.max(was, Math.abs(alone.run(pixel).o[0] - light(x, y)));
      if (d < 9) ring = Math.max(ring, Math.abs(light(x, y) - print));
    }
    assert.ok(ring > 0.1 && was > 0.15, `${theme}: with its own picture alone the light is off by ${was.toFixed(3)}: this disc has the fault`);
    assert.ok(worst < 0.1 * was, `${theme}: the light is off by ${worst.toFixed(4)} at the most, and was by ${was.toFixed(4)}`);
  }
});

test('past its own step a flick goes back along the one before it as that came, and no two moments stand further apart than that one\'s pictures are drawn out, nor behind where it began', () => {
  const G = geomOf({ chart: 'disc' }), whole = 2 * STEP / KEPT_MOMENTS, back = (px, before) => {
    const go = new Float32Array(8 * KEPT_MOMENTS), light = new Float32Array(KEPT_MOMENTS), past = layMoments(G, motionOf(G, px), planOf(px), before, { go, light });
    // (how far the last moment's place stands from where this step began, px in the middle: a motion by d there has the hyperbolic sine of d / 2 in it)
    const [, , br, bi] = go.subarray(8 * (KEPT_MOMENTS - 1));
    return [past, 2 * Math.asinh(Math.hypot(br, bi)) * G.originScale];
  };
  for (const [what, px, pxBefore, more, want] of [
    ['a hand that goes on', 200, 200, { part: whole }, 200], ['one that meets a wall', 80, 240, { part: whole }, 240], ['one that comes from a wall', 240, 80, { part: whole }, 80],
    ['one whose last picture had an exposure of one step', 80, 240, { part: whole / 2 }, 120], ['one whose last step was half as long', 200, 200, { part: whole, step: STEP / 2 }, 100],
  ]) {
    const [past, went] = back(px, { ...motionOf(G, pxBefore), ...more });
    assert.equal(past, KEPT_MOMENTS / 2, what);
    assert.ok(Math.abs(went - want) < 0.01 * want, `${what}: its last moment stands ${went.toFixed(1)} px back in the step before it, wanted ${want}`);
  }
});

test('a picture is drawn out in two short passes whose taps stand evenly, and near enough to one another where a place goes twice as far as the plan tells', () => {
  for (const px of [24, 100, 350, 600, 1100, 3000]) for (const steps of [1, 1.6, 2]) {
    const [n, m] = tapsOut({ stepPx: px, steps });
    assert.ok(2 * px * steps / KEPT_MOMENTS / (n * m) <= TAP_PITCH_PX, `${px} px, ${steps} steps: ${n} and ${m} taps`);
    assert.ok(n + m <= 2 * Math.sqrt(2 * px * steps / KEPT_MOMENTS / TAP_PITCH_PX) + 4, `${px} px, ${steps} steps: ${n} + ${m} reads for each of its pixels`);
  }
});

test('a picture is kept for the two that follow on it, and no other: rest, another print, another chart and another size let go of them', () => {
  const G = geomOf({ chart: 'disc' }), W = G.W, H = G.H, it = made(), to = { fbo: null, w: 2 * W, h: 2 * H }, seen = { key: 'one', G, W, H }, shows = new Map([['sharp', '']]);
  it.kept.prepare(2 * W, 2 * H, 2);
  assert.equal(it.made(), 6, 'room for them, made at rest');
  // What each room shows, in words: a picture by its number, and by the step that it is drawn out along.
  let k = 0;
  const frame = (what = seen, dpr = 2) => {
    const n = it.draws.length, m = motionOf(G, 100), said = [];
    shows.set('sharp', `${++k}`);
    const tell = () => { for (const d of it.draws.splice(n)) { const from = d.from.map((tex) => shows.get(tex)); said.push({ ...d, from }); assert.ok(!d.into || !d.from.includes(d.into.tex), 'no pass reads what it writes'); if (d.into) shows.set(d.into.tex, d.uPictures ? 'moments' : from[0]); } };
    it.kept.expose({ ...to, w: dpr * W, h: dpr * H }, { tex: 'sharp', flip: 1 }, what, m, planOf(100), dpr, (tex, room, back, taps, phase) => {
      tell();
      assert.notEqual(tex, room.tex, 'no pass reads what it writes');
      const was = shows.get(tex), [n1, n2] = tapsOut(planOf(100)), part = 2 * STEP / KEPT_MOMENTS, first = !/ by/.test(was);
      assert.deepEqual([back, taps, phase], first ? [part / n2, n1, 0.5] : [part, n2, 0], 'a part of the way: its last bit, and then so many of those');
      shows.set(room.tex, first ? `${was} by` : `${was} ${k}`);
    });
    tell();
    return said;
  };
  const of = (draws) => draws.find((d) => d.uPictures > 0), many = (draws) => of(draws).uPictures, frames = [frame(), frame(), frame(), frame()];
  // (it is kept as it was drawn, the right way up; its moments are laid, as light; and those are brought to the canvas)
  for (const draws of frames) assert.deepEqual(draws.map((d) => [d.uPictures > 0, d.uFlip, d.uShown, !!d.into]), [[false, 1, 0, true], [true, 0, 0, true], [false, 0, 2, false]]);
  assert.deepEqual(frames.map(many), [1, 2, 3, 3], 'the first has its own alone; then one more, and two');
  // (the two of its step, each drawn out along that; and the two of the step before, along that one)
  assert.deepEqual(frames.map((draws) => of(draws).from.slice(0, [0, 1, 3, 4][many(draws)])), [['1 by 1'], ['2 by 2', '1 by 2', '1 by 1'], ['3 by 3', '2 by 3', '2 by 2', '1 by 2'], ['4 by 4', '3 by 4', '3 by 3', '2 by 3']]);
  it.kept.forget();
  assert.deepEqual([frame(), frame()].map(many), [1, 2], 'after a rest it begins anew');
  assert.deepEqual([frame({ ...seen, key: 'another' }), frame({ ...seen, key: 'another' })].map(many), [1, 2]);
  const nearer = geomOf({ chart: 'disc', zoom: 1.01 });
  assert.deepEqual([frame({ ...seen, G: nearer }), frame({ ...seen, G: nearer })].map(many), [1, 2]);
  assert.equal(it.made(), 6, 'no moving frame made any');
  // (one px to a css px, whatever the canvas has; and where it has fewer, as many)
  const sizeAt = (dpr) => { const { uDstInv, uCssSize } = frame(seen, dpr)[0]; return uDstInv.map((x, i) => 1 / x / uCssSize[i]); };
  for (const [dpr, want] of [[1, 1], [1.4, 1], [2, 1], [3, 1], [0.8, 0.8]]) sizeAt(dpr).forEach((x) => assert.ok(Math.abs(x - want) < 1e-9, `${x} px to a css px on a canvas that has ${dpr}`));
});

/**
 * The pane's shutter over a card that keeps what each draw was told: `passes`, the draws since they were emptied; `made()`, how many pictures were made; `light(x, y)`, what stands at a
 * place of the window, css px, worked out by the shaders' own words when it is asked for. `draw(light, ...)`: a frame of its own, whose sharp picture has the light that a function of [u, v] tells.
 */
function paneOf(W, H) {
  const realNow = Object.getOwnPropertyDescriptor(performance, 'now'), passes = [], bound = [];
  let prog = null, u = {}, unit = 0, into = null, size = [1, 1], shown = null, made = 0, clock = 1000;
  const keep = (n) => (loc, ...v) => { if (loc) u[loc.name] = n === 1 ? v[0] : v; }, list = (loc, v) => { if (loc) u[loc.name] = Array.from(v); }, black = () => [0, 0, 0, 1];
  /** What a draw leaves, as a function of [u, v]: from the pictures as they are now. */
  const pictureOf = (text) => {
    const told = { ...u }, [w, h] = size;
    for (const [, name] of text.matchAll(/uniform sampler2D (\w+);/g)) told[name] = bound[told[name] || 0]?.light || black;
    for (const [, name] of text.matchAll(/uniform vec4 (\w+)\[/g)) told[name] = Array.from({ length: (told[name] || []).length / 4 }, (_, i) => told[name].slice(4 * i, 4 * i + 4));
    let sh = null;
    return Object.assign((at) => { if (!sh) { sh = shader(text); sh.set(told); } return sh.run({ gl_FragCoord: [at[0] * w, at[1] * h, 0, 1] })?.o || [0, 0, 0, 0]; }, { size });
  };
  const { gl } = createMockGl({
    shaders: null, ext: 'parallel', without: ['getUniformBlockIndex', 'uniformBlockBinding', 'checkFramebufferStatus'],
    own: (base) => {
      const { shaderSource, attachShader } = base;
      return {
        SRGB8_ALPHA8: 0x8c43, ARRAY_BUFFER: 0x8892, TRIANGLE_STRIP: 0x0005, deleteBuffer() {}, enableVertexAttribArray() {}, vertexAttribPointer() {}, vertexAttribDivisor() {}, pixelStorei() {}, scissor() {}, drawArraysInstanced() {},
        shaderSource: (s, text) => { s.text = text; shaderSource(s, text); }, attachShader: (p, s) => { (p.shaders ||= []).push(s); attachShader(p, s); }, useProgram: (p) => { prog = p; u = {}; },
        createTexture: () => ({ id: ++made }), activeTexture: (n) => { unit = n - base.TEXTURE0; }, bindTexture: (_, tex) => { bound[unit] = tex; },
        createFramebuffer: () => ({}), bindFramebuffer: (_, f) => { into = f; }, framebufferTexture2D: (_, at, kind, tex) => { if (into) into.tex = tex; }, viewport: (x, y, w, h) => { size = [w, h]; },
        drawArrays: () => {
          passes.push({ u: { ...u } });
          const text = (prog?.shaders || []).map((s) => s.text).find((t) => /out vec4 o;/.test(t)), picture = text ? pictureOf(text) : null;
          if (!into) shown = picture; else if (into.tex) into.tex.light = picture;
        },
        uniform1i: keep(1), uniform1f: keep(1), uniform2f: keep(2), uniform3f: keep(3), uniform4f: keep(4), uniform1fv: list, uniform4fv: list, checkFramebufferStatus: () => base.FRAMEBUFFER_COMPLETE,
      };
    },
  });
  const canvas = fakeCanvas({ gl, width: 2 * W, height: 2 * H, className: 'chain-gl' }), over = fakeCanvas({ width: 2 * W, height: 2 * H, parentElement: canvas.parentElement, without: ['style', 'remove'] });
  const page = swapGlobals({
    Path2D: class { moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {} },
    document: { createElement: () => canvas }, window: { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) },
  });
  performance.now = () => clock;
  const chain = createChainGL(over), { sharpTex } = chain.getBlurTarget(2 * W, 2 * H, 0, 2, 0);
  return {
    chain, passes, made: () => made, wait: (ms) => { clock += ms; }, light: (x, y) => srgbChanToLin(shown([x / W, 1 - y / H])[0]),
    draw(light, more) {
      clock += 1000 * STEP;
      passes.length = 0;
      sharpTex.light = Object.assign((at) => { const l = light(at); return [l, l, l, 1]; }, { size: [2 * W, 2 * H] });
      return chain.applyBlurToFbo(sharpTex, null, 2 * W, 2 * H, { W, H, dpr: 2, kind: 'H', ...more, motion: { open: 2 * STEP, step: STEP, frameT: STEP, tent: true, taps: 12, ...more.motion } });
    },
    restore() { if (realNow) Object.defineProperty(performance, 'now', realNow); else delete performance.now; page.restore(); },
  };
}

test('the pane reads the pictures before it in a flick over the hyperbolic plane, and in nothing else', () => {
  const pane = paneOf(900, 700), { chain } = pane, disc = geomOf({ chart: 'disc', W: 900, H: 700 });
  try {
    chain.prepareShutter('H', 'disc');
    const frame = (px, { key = 'a print', motion = {}, more = {} } = {}) => {
      const res = pane.draw(() => 0.5, { chart: 'disc', motion: { ...motionOf(disc, px), ...motion }, travelPx: 2 * px, pictureKey: key, ...more });
      const of = (p) => ('uPictures' in p.u ? (p.u.uPictures ? 'before' : 'copy') : 'own');
      return { ways: pane.passes.map(of).join(' '), res, passes: pane.passes.slice() };
    };
    frame(300);
    chain.noteSharpFrame();
    const before = pane.made();
    // (the last picture drawn out over a part of the way, in two short passes; this one, kept as it was drawn, and drawn out as well; the moments of the whole, from those and the two of the step before; and what they come to, brought to the canvas)
    const OWN = 'own own', FLICK = 'own own copy own own before copy', of = ({ passes }) => passes.find((p) => p.u.uPictures).u.uPictures;
    const first = frame(300), second = frame(300), third = frame(300), info = chain.blurInfo(), outs = third.passes.map((p) => p.u).filter((u) => !('uPictures' in u)), part = third.res.steps * STEP / KEPT_MOMENTS;
    assert.deepEqual([first, second, third].map((f) => [f.ways, of(f)]), [['copy own own before copy', 1], [FLICK, 2], [FLICK, 3]]);
    // (they fill a sixteenth of the exposure, from now back to where a moment began: with the beginnings of the sixteen that is all of it, and nothing ahead of the pose)
    for (const [fill, lay] of [outs.slice(0, 2), outs.slice(2)]) assert.ok(fill.uLabSpan[0] === 0 && lay.uLabSpan[0] === 0 && Math.abs(lay.uLabSpan[1] + part) < 1e-12 && Math.abs(fill.uLabSpan[1] * lay.uTaps + part) < 1e-12, `${fill.uLabSpan} and ${lay.uLabSpan}`);
    assert.equal(info.passes, 2);
    assert.ok(300 / info.effectiveTaps <= TAP_PITCH_PX && info.blurSteps > 1.9, `its moments stand ${(300 / info.effectiveTaps).toFixed(2)} px apart over ${info.blurSteps} steps`);
    assert.equal(frame(300, { motion: { zoomLog: 0.02 } }).ways, OWN, 'a zoom has another chart in every picture');
    assert.equal(of(frame(300)), 1);
    // (a hand at about the pace at which a flick begins has steps on either side of it, and the flick stays one until it is a good deal slower. With four steps of 27 px and one of 21 by turns, and no such room, the light in the 20 px by the
    //  half-plane's edges was off by 4 to 21 % of white at each slower step, by 5 to 12 and by 3 in the two pictures after it, and by 0.2 in the others; so it is by 0.9 at the most)
    assert.deepEqual([FLICK_PX - 1, FLICK_PX + 1, STAYS_PX, STAYS_PX - 1].map((px) => frame(px).ways), [FLICK, FLICK, FLICK, OWN], 'one that slows down stays a flick, and a slow one has its own');
    assert.equal(frame(FLICK_PX - 1).ways, OWN, 'as one has that has not come to that pace');
    assert.equal(of(frame(300)), 1);
    chain.noteSharpFrame();
    assert.equal(of(frame(300)), 1, 'after a picture at rest it begins anew');
    pane.wait(200);
    assert.equal(of(frame(300)), 1, 'and after a pause');
    assert.equal(of(frame(300, { key: 'another' })), 1, 'and with another print');
    assert.equal(frame(300, { key: '' }).ways, OWN, 'a picture that nobody named is not kept');
    assert.equal(frame(300, { more: { kind: 'E', chart: 'plane', scaleE: 200 } }).ways, OWN, 'nor is the flat plane\'s');
    assert.equal(pane.made(), before, 'no moving frame made a picture');
  } finally { pane.restore(); }
});

// (Two lanes met here on Sun 27 Dec 2026: the flick, for which the ring by the rim is no part of the print, and the light of the print that the strands' painter has had in that ring since the same day. src/chain-gl-rim.js, isBareByRim)
test('a flick of the disc leaves out the ring by its rim where that is the bare ground, and reads it where it has the print\'s own light', () => {
  const W = 900, H = 700, pane = paneOf(W, H), G = geomOf({ chart: 'disc', W, H }), base = { W, H, dpr: 2, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: 100, kind: 'H', chart: 'disc', ground: '#000000', edge: '#111817', dark: true, ink: '#dddddd', ribbon: 0.075, selC: new Set(), selK: new Set(), mark: new Set(), rims: [], sceneR: 5 };
  /** From where to where the ring of its last picture is left out, by what the pass is told in the third picture of a flick; and from how many pictures it was read. */
  const ringOf = (sig, byTile = false) => {
    const m = makeModel(parseSignature(sig)), feats = featuresOf(m), collar = byTile ? Object.assign([], { byTile: true }) : rimsMapToCollar(rims(m, Object.fromEntries(feats.map((f) => [f.key, 0]))), feats);
    pane.chain.noteSharpFrame();
    for (let i = 0; i < 3; i++) { pane.passes.length = 0; pane.wait(1000 * STEP); assert.ok(pane.chain.render({ ...base, model: m, collar, byF: feats.map(() => []), colors: feats.map((f) => f.color), n: feats.length, orders: feats.map((f) => f.order || 0), cones: [], pictureKey: sig + byTile, motion: { ...motionOf(G, 300), kind: 'H', open: 2 * STEP, frameT: STEP, tent: true, taps: 12 } })); }
    const told = pane.passes.map((p) => p.u).find((u) => u.uPictures); return [told.uPictures, told.uFadeZ];
  };
  try {
    pane.chain.prepareShutter('H', 'disc');
    const ring = fadeZ(G, 5), bare = [3, ring], lit = [3, [0, 0]], near = ([n, z], [n2, z2], what) => { assert.equal(n, n2, what); z.forEach((v, i) => assert.ok(Math.abs(v - z2[i]) < 1e-3 * (1 + z2[i]), `${what}: ${z}, for ${z2}`)); };
    near(ringOf('3333'), lit, 'Voronoi');
    near(ringOf('oo'), lit, 'bands along the cuts alone, which go to the rim');
    near(ringOf('3333', true), bare, 'a print laid tile by tile');
    near(ringOf('of'), bare, 'Voronoi beside a funnel');
    // (the folding painter says it of its own picture, which goes out there with its widths: test/domain-gl.test.js)
    for (const [from, want] of [[0, lit], [5, bare]]) {
      let last = null; pane.chain.noteSharpFrame();
      for (let i = 0; i < 3; i++) { pane.draw(() => 0.5, { chart: 'disc', motion: motionOf(G, 300), travelPx: 600, pictureKey: 'folded', bareFrom: from }); last = pane.passes.map((p) => p.u).find((u) => u.uPictures); }
      near([last.uPictures, last.uFadeZ], want, `the folding painter's, from ${from}`);
    }
  } finally { pane.restore(); }
});

/** A pattern of triangles, dark and light by turns, with the angles of a half, a quarter and a sixth of pi: the light at a point of the plane. */
const triangles = (() => {
  const mirrors = [[1, 0, 0], [0, 1, 0], [-Math.SQRT1_2, -Math.sqrt(0.75), -0.5]];
  return (point) => {
    let p = point, light = true, n;
    while ((n = mirrors.find((m) => m[0] * p[0] + m[1] * p[1] - m[2] * p[2] < -1e-9))) { const d = 2 * (n[0] * p[0] + n[1] * p[1] - n[2] * p[2]); p = p.map((x, i) => x - d * n[i]); light = !light; }
    return light ? 0.7 : 0.1;
  };
})();

/** The hand's steps on the strip, `px` a picture, where the picture stays upright: each of them is a motion of its own. */
const level = (G, px) => { let depth = 1.9; return () => { const step = bandMotion(depth, [0, 0], [0.87 * px / G.S, Math.atan(Math.sinh(0.5 * px / G.S))]); depth = step.depth; return step.S; }; };

test('the last picture of a flick is the mean of what it went through, from edge to edge of the window, and when no two steps of the hand are alike', () => {
  const W = 900, H = 620, pane = paneOf(W, H), away = [], N = 200, CELLS = [8, 6], SPOTS = [[0.25, 0.3], [0.7, 0.75]];
  // The hand's steps: a slide in the half-plane; on the strip, where the picture stays upright, by which each of them is a motion of its own; and one that goes faster, and turns its way by so much at each step.
  const slide = (G, px) => () => uhpBorelMotion(0, [0, 1], [0.87 * px / G.S, 1 + 0.5 * px / G.S]).S;
  const free = (turn) => (G, px) => (i) => along(motionOf(G, px * (0.6 + 0.1 * i), 0.5 + turn * i, 0.02 * i), STEP);
  // (one that meets a wall, as a cusp's is: its last step is a third of those before)
  const wall = (G, px) => (i) => along(motionOf(G, i < 4 ? px : px / 3, 0.5), STEP);
  // (`edge`: the share of the window that stood wrong for want of the pictures before. The radial views are read in the first test: far out on them a triangle is narrower than a pixel)
  for (const [name, how, px, steps, edge = 0] of [
    ['the half-plane', { chart: 'uhp' }, 200, slide, 0.2], ['the strip', { chart: 'band' }, 200, level], ['the disc', { chart: 'disc' }, 200, free(0.1)], ['the disc three times as large', { chart: 'disc', zoom: 3 }, 200, free(0.1), 0.1],
    ['the half-plane under a hand that turns', { chart: 'uhp' }, 120, free(0.9), 0.2], ['the disc under a hand that meets a wall', { chart: 'disc' }, 200, wall],
  ]) {
    const G = geomOf({ ...how, W, H }), off = {};
    for (const key of ['a print', '']) {
      pane.chain.prepareShutter('H', how.chart);
      pane.chain.noteSharpFrame();
      let shown = [1, 0, 0, 0, 1, 0, 0, 0, 1], res = null;                     // (from a place of the window to the point of the pattern that it shows)
      const step = steps(G, px), motions = [];
      for (let i = 0; i < 5; i++) {
        const X = genLog(so21StepToPSU(step(i)), STEP), V = shown = mul3(shown, along({ X }, -STEP));
        motions.unshift({ X });
        res = pane.draw(([u, v]) => { const at = unproject(G, u * W, (1 - v) * H); return at ? triangles(apply3(V, at.p)) : 0; }, { ...how, motion: { X }, pictureKey: key });
      }
      const share = new Float32Array(N), poses = Array.from(share, (_, i) => { const t = (i + 0.5) / N * res.steps * STEP; return mul3(shown, t <= STEP ? along(motions[0], t) : mul3(along(motions[0], STEP), along(motions[1], t - STEP))); });
      exposureWeights(N, res.steps - 1, 1, share);
      const errors = [];
      for (let c = 0; c < CELLS[0] * CELLS[1]; c++) {
        const places = SPOTS.map(([a, b]) => [(c % CELLS[0] + a) / CELLS[0] * W, (Math.floor(c / CELLS[0]) + b) / CELLS[1] * H]).filter(([x, y]) => how.chart === 'uhp' || how.chart === 'band' || Math.hypot(x - G.cx, y - G.cy) < G.Rpx - 4);
        if (places.length) errors.push(Math.abs(places.reduce((sum, [x, y]) => sum + pane.light(x, y) - poses.reduce((a, T, i) => a + share[i] * triangles(apply3(T, unproject(G, x, y).p)), 0), 0)) / places.length);
      }
      off[key] = { mean: errors.reduce((a, e) => a + e, 0) / errors.length, over: errors.filter((e) => e > 0.05).length / errors.length };
    }
    const { 'a print': now, '': was } = off, line = `${name}: off by ${(100 * now.mean).toFixed(2)} % of white, over 5 % in ${(100 * now.over).toFixed(0)} of 100 cells; from its own picture alone ${(100 * was.mean).toFixed(2)} and ${(100 * was.over).toFixed(0)}`;
    if (!(now.mean < 0.012 && now.over <= 0.05 && was.mean > 1.5 * now.mean && was.over >= edge)) away.push(line);
  }
  pane.restore();
  assert.deepEqual(away, []);
});

test('a thin line is drawn out evenly in a flick on the strip, where a place goes six times as far as the hand', () => {
  // (each moment of it was a line by itself there: in one pass of 44 taps, all that a pass has, they stood 5 px apart)
  const W = 1700, H = 1080, pane = paneOf(W, H), G = geomOf({ chart: 'band', W, H }), step = level(G, 350), way = (p, X, t) => apply3(along({ X }, t), p);
  try {
    pane.chain.prepareShutter('H', 'band');
    pane.chain.noteSharpFrame();
    let shown = [1, 0, 0, 0, 1, 0, 0, 0, 1], poses = [], X = null;
    for (let i = 0; i < 4; i++) { X = genLog(so21StepToPSU(step(i)), STEP); shown = mul3(shown, along({ X }, -STEP)); poses.push({ X, shown }); }
    // A place that goes that far in the last step, and where it stood half a step ago; there the line lies across its way.
    const at = (x, y) => unproject(G, x, y).p, put = (p) => projectInto(G, p, [0, 0, 0]), places = [];
    for (let y = 60; y < H; y += 60) for (let x = 60; x < W; x += 60) { const p = at(x, y), a = put(way(p, X, 0.495 * STEP)), b = put(way(p, X, 0.505 * STEP)); places.push({ x, y, px: 100 * Math.hypot(a[0] - b[0], a[1] - b[1]), p }); }
    const { x, y, px, p } = places.sort((a, b) => a.px - b.px)[Math.floor(0.99 * places.length)], times = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
    const mid = apply3(shown, way(p, X, 0.5 * STEP)), on = apply3(shown, way(p, X, 0.51 * STEP)), cosh = -times(mid, on), n = on.map((v, i) => (v - cosh * mid[i]) / Math.sqrt(cosh * cosh - 1));
    // (it is two css px wide there, and light by its middle)
    const a = put(p), next = way(p, X, 1e-3 * STEP), b = put(next), go = Math.hypot(b[0] - a[0], b[1] - a[1]), perUnit = go / Math.acosh(-times(p, next));
    for (const pose of poses) pane.draw(([u, v]) => { const here = unproject(G, u * W, (1 - v) * H); return here ? Math.max(0, 1 - Math.abs(Math.asinh(times(n, apply3(pose.shown, here.p)))) * perUnit) : 0; }, { chart: 'band', motion: { X: pose.X }, pictureKey: 'a line' });
    const light = Array.from({ length: 41 }, (_, i) => { const s = (i - 20) / 2 / go; return pane.light(x + s * (b[0] - a[0]), y + s * (b[1] - a[1])); });
    const mean = light.reduce((sum, l) => sum + l, 0) / light.length;
    assert.ok(px > 5.5 * 350 && mean > 1e-4, `the place at ${x}, ${y} goes ${px.toFixed(0)} px, and the line's light there is ${mean}`);
    assert.ok(Math.max(...light) < 1.5 * mean && Math.min(...light) > 0.5 * mean, `over 20 px of its way the line has from ${(Math.min(...light) / mean).toFixed(2)} to ${(Math.max(...light) / mean).toFixed(2)} times its mean light`);
  } finally { pane.restore(); }
});
