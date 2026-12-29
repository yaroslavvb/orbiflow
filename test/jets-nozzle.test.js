// jets-nozzle.test.js — the size of the Jets' nozzles (src/nozzle.js) as the engine lays it. (Its row in the menu is nozzle-row.test.js's.)
//
// His word, typed Mon 28 Dec 2026, about 16:54, after Orbiflow Mini had got the very small nozzle: "Can you make this a parameter to Jets, which appears on long press? I want to
// experiment with it. Identify the relevant parameter which lets me get the old view and the new view". It is the width of a jet's ink, TUNE.ink. The flow is the same at any size: so
// fluid is under a narrow nozzle for a shorter time, and laid as fast as ever its streams were dim; and it goes several of its widths in a step, and they were strings of beads. Such a
// nozzle lays its ink as many times as fast as it is narrower, along the way that the fluid goes from one lay to the next (NARROW_INK_GLSL, fluid-shaders-common.js).
//
// Held here: at the page's own size nothing is another; at any other the jets' ink alone is laid so, by every program there is for it, each run by its own text with the numbers that
// the engine handed it; and a stream has the same ink in it at any size. What a zoom window makes of it is in stream-ink.test.js too, and the film of time that runs backwards in
// fluid-walk.test.js.
import { createFluidStep } from '../src/fluid-step.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, starterSplats, strokeSplats } from '../src/fluid-domain.js';
import { buildJets, jetPackets, setJetLook, TUNE } from '../src/jets.js';
import { JETS_NOZZLE, NOZZLE_LEAST } from '../src/nozzle.js';
import { inkKind, NARROW_INK_GLSL } from '../src/fluid-shaders-common.js';
import { encodeSplatGain } from '../src/fluid-zoom-core.js';
import { fluidSubstepsForQueue } from '../src/fluid-substeps.js';
import { INK_TILE } from '../src/fluid-gl-ink.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { fromDisc, mul, rot, tx } from '../src/hyp.js';
import { TC_PERIOD } from '../src/tc-store.js';
import { flatEngine } from './_fluid-card.js';
import { shader } from './_glsl-card.js';

const SIZES = [1, 0.5, 0.2, NOZZLE_LEAST];
/** What `go` gives with the nozzles at that size. */
function at(size, go) { const was = TUNE.ink; TUNE.ink = size; try { return go(); } finally { TUNE.ink = was; } }
const pieceOf = (sig) => { const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m); return { m, d, set: buildJets(m, d) }; };
const near = (a, b, by = 1e-12) => Math.abs(a - b) <= by * Math.max(1e-9, Math.abs(b));

test('at another size a jet lays a narrower spot as many times as fast, a well is a smaller ball that is laid as fast as ever, and nothing else of a step is another', () => {
  assert.deepEqual([JETS_NOZZLE, TUNE.ink], [1, 1], 'the page opens with the large soft ball');
  let jets = 0, wells = 0, sparks = 0;
  for (const look of ['glow', 'fill']) {
    setJetLook(look);
    // (a wallpaper, a strip, a rosette, the disc with corners, cusps and funnels, and balls)
    for (const sig of ['2222', '632', '22i', '6.', '*642', '*238', '3333', '*23i', 'oo', '432', '222']) {
      // (each size has jets of its own, for a jet keeps count of its sparks)
      const steps = SIZES.map((size) => at(size, () => { const { set } = pieceOf(sig); return Array.from({ length: 40 }, (_, k) => jetPackets(set, 1 + 0.11 * k, 1 / 60)); }));
      SIZES.forEach((size, n) => steps[n].forEach((packets, k) => {
        assert.equal(packets.length, steps[0][k].length);
        packets.forEach((pkt, i) => {
          const { radius, dyeRadius, inkRate, ...rest } = pkt, { radius: radius1, dyeRadius: dyeRadius1, inkRate: rate1, ...own } = steps[0][k][i], name = `${look}, ${sig} at ${size}`;
          assert.deepEqual(rest, own, `${name}: the pushes, the places, the colours and the sparks`);
          assert.ok(near(dyeRadius, size * dyeRadius1), `${name}: ${dyeRadius} wide, for ${dyeRadius1}`);
          if (pkt.inkOnly) { assert.ok(near(radius, size * radius1) && inkRate === undefined, `${name}: a well`); wells++; } else { assert.equal(radius, radius1, `${name}: a jet pushes as wide as ever`); assert.ok(near(inkRate, 1 / size) && rate1 === 1, `${name}: a jet's ink ${inkRate} times as fast`); jets++; }
          sparks += pkt.sparks || 0;
        });
      }));
    }
  }
  setJetLook('glow');
  assert.ok(jets > 5000 && wells > 500 && sparks > 100, `${jets} jets, ${wells} wells, ${sparks} sparks`);
  // (a jet that is narrow of itself has two steps of the fluid to a frame, and one where it is slow. How many it has is not to go by its ink)
  const steps = SIZES.map((size) => at(size, () => ['*238', '*248', '238', '*642', '2222'].flatMap((sig) => { const { d, set } = pieceOf(sig); return [0.15, 0.3, 0.6, 1].map((part) => Array.from({ length: 20 }, (_, k) => fluidSubstepsForQueue(jetPackets(set, 1 + 0.21 * k, 1 / 60, part * TUNE.speed), d)).join('')); })));
  assert.ok(steps[0].some((x) => x.includes('2')) && steps[0].some((x) => x.includes('1')), String(steps[0]));
  for (const other of steps) assert.deepEqual(other, steps[0]);
});

test('only the ink of a jet is laid faster: a stroke of the pencil, a well, and the splats of the prints that are no Jets are told to the programs as ever, whatever size the nozzles have', () => {
  const kinds = {};
  for (const size of SIZES) at(size, () => {
    for (const [sig, from, to] of [['442', { z: [0.1, 0.05] }, { z: [0.16, 0.06] }], ['*642', { z: [0.1, 0.05] }, { z: [0.13, 0.06] }], ['432', { z: [0.1, 0.2] }, { z: [0.15, 0.2] }]]) {
      const { m, d, set } = pieceOf(sig), jets = [], wells = [];
      for (let k = 0; k < 12; k++) for (const p of jetPackets(set, 1 + 0.3 * k, 1 / 60)) (p.inkOnly ? wells : jets).push(p);
      const told = (list, push = true) => [...new Set(list.map((p) => `${inkKind(p)} ${p.stream ? 'stream' : encodeSplatGain(p, push).toFixed(2)}`))];
      const strokes = [{}, { inkScale: 0.4, zoom: 6 }].flatMap((o) => strokeSplats(m, d, from, to, [0.3, 0.8, 0.8], o));
      assert.ok(strokes.length > 1 && strokes.some((p) => p.alphaGain !== 1) && wells.length && jets.length, `${sig}: strokes, wells and jets`);
      const mine = { strokes: told(strokes), starters: told(starterSplats(d, 2)), wells: told(wells, false) };
      assert.deepEqual(mine, (kinds[sig] ||= mine), `${sig} at ${size}: these are told what they are told at the page's own size`);
      assert.deepEqual(mine.wells, ['1 1.00']); for (const s of [...mine.strokes, ...mine.starters]) assert.ok(s.startsWith('0 '), `${sig}: ${s}`);
      // (a jet's: 0 at the page's own size, as a soft spot always was; and below that minus so many times as fast. On the ball its window is told so too, and in the others by a number of their own)
      const rate = 1 / size, kind = size === 1 ? 0 : -rate;
      assert.deepEqual(told(jets), [`${kind} ${d.kind === 'S' ? kind.toFixed(2) : 'stream'}`], `${sig} at ${size}`);
    }
  });
});

// ---- the law, by itself

const law = shader(`#version 300 es\n${NARROW_INK_GLSL}void main() {}`), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
/** How much of a soft spot `wide` fluid has that goes past it, `d` from its middle to the place: the mean over the way from `from` to `from + 1` of `way`, and how much where that comes nearest. Added up, and not by the shaders' own formula. */
function onWay(d, way, wide, from = -0.5) {
  const parts = 400; let sum = 0, most = 0;
  for (let i = 0; i < parts; i++) { const t = from + (i + 0.5) / parts, w = Math.exp(-d.reduce((s, x, k) => s + (x + t * way[k]) ** 2, 0) / (wide * wide)); sum += w / parts; most = Math.max(most, w); }
  return [sum, most];
}
/** How many times as fast a nozzle is laid that is `rate` times narrower than the page's own and asks to be `r` wide, where nothing is laid narrower than `least`. */
const timesOf = (rate, r, least) => (rate > 1 ? Math.max(1, (rate * r) / Math.max(r, least)) : 1);

test('a stream has the same ink in it at any size, whole along its length: what fluid gets on its way past a nozzle is one number', () => {
  // (the ink that a place y beside the middle of a stream has once it is past, laid once a step on fluid that goes `pace` of the page's own radii in one; `phase`: where in a step it comes by)
  const laid = (size, pace, y, phase) => {
    let depth = 0; const steps = Math.ceil(4 / pace) + 1, r = size, times = law.call('inkTimes', size < 1 ? -1 / size : 0, r, r);
    for (let k = -steps; k <= steps; k++) { const x = (k + phase) * pace; depth += 1.5 * times * (times > 1 ? law.call('spotOnWay', x * x + y * y, x * pace, pace * pace, 1 / (r * r)) : Math.exp(-(x * x + y * y) / (r * r))); }
    return 1 - Math.exp(-depth);
  };
  let worst = 0, uneven = 0, beads = 0;
  for (const pace of [0.2, 0.4, 0.8, 1.2, 1.6]) for (const y of [0, 0.4, 0.8, 1.2, 1.8]) {
    const phases = [0, 0.2, 0.4, 0.6, 0.8], own = phases.map((p) => laid(1, pace, y, p)), mean = own.reduce((a, b) => a + b, 0) / 5;
    for (const size of SIZES.slice(1)) {
      const mine = phases.map((p) => laid(size, pace, y * size, p));
      worst = Math.max(worst, ...mine.map((x) => Math.abs(x - mean))); uneven = Math.max(uneven, Math.max(...mine) - Math.min(...mine));
      // (as the round spots themselves would have it, laid as many times as fast)
      const round = phases.map((p) => { let depth = 0; for (let k = -30; k <= 30; k++) depth += (1.5 / size) * Math.exp(-((((k + p) * pace) / size) ** 2 + y * y)); return 1 - Math.exp(-depth); });
      beads = Math.max(beads, Math.max(...round) - Math.min(...round));
    }
  }
  assert.ok(worst < 0.02 && uneven < 0.002, `a stream's ink is off by ${worst.toFixed(4)} at the most, and by ${uneven.toFixed(4)} along its length`);
  assert.ok(beads > 0.9, `round spots at that rate are a string of beads: ${beads.toFixed(2)} from one to the gap beside it`);

  // The formula beside the sum itself, for ways short and long; what it leaves out is no ink; and fluid at rest has the round spot.
  let off = 0;
  for (const long of [0, 0.003, 0.1, 0.4, 0.63, 0.64, 1, 4, 16]) for (const x of [0, 0.4, 1.5, 6, 9, 14]) for (const y of [0, 0.6, 1.7, 3]) off = Math.max(off, Math.abs(law.call('spotOnWay', x * x + y * y, x * long, long * long, 1) - onWay([x, y], [long, 0], 1)[0]));
  assert.ok(off < 1.5e-3, `the mean is off by ${off}`);
  assert.equal(law.call('spotOnWay', 0.25, 0, 0, 4), Math.fround(Math.exp(-1)));
  // How many times as fast: by the width that is really laid, and one outright at the page's own size, whatever a card finds in a division of two like numbers.
  assert.deepEqual([[0, 1, 1], [-1, 1.0000001, 1], [1, 1, 1], [0.48, 1, 1], [-5, 1, 1], [-5, 1, 2], [-5, 1, 9]].map((a) => law.call('inkTimes', ...a)), [1, 1, 1, 1, 5, 2.5, 1]);
});

// ---- every program that lays a jet's ink, as the engine hands it its numbers

/** (the runner knows no unsigned numbers: a list of 255s is a row of -1; and no name for a call: the ball's of the table that brings a texel home) */
const plainInts = (t) => t.replace(/0xffffffffu/g, '-1').replace(/uvec4/g, 'ivec4').replace(/\buint\b/g, 'int').replace(/\b(\d+)u\b/g, '$1').replace(/^#define FETCH_FOLD.*$/m, '').replace(/FETCH_FOLD\(face, ij\)/g, 'texelFetch(uFoldFace, ij, 0)');
const rows = (f, n) => Array.from({ length: Math.floor(f.length / n) }, (_, i) => Array.from(f.slice(n * i, n * i + n))), READY = new Map();
/** A draw of the engine's, ready to run: `sh`, the text of its fragments, and `corner`, that of its corners (asked for by itself); and what it was told, the numbers of its blocks among it. */
function ready({ src, u, blocks }) {
  const [corners, text] = src.split('#version 300 es').slice(-2).map((t) => `#version 300 es${plainInts(t)}`), told = { ...u }, of = (t) => { if (!READY.has(t)) READY.set(t, shader(t)); return READY.get(t); };
  for (const [, wide, name] of text.matchAll(/uniform vec(\d) (\w+)\[\w+\]/g)) if (u[name]) told[name] = rows(u[name], +wide);
  for (const [, name] of text.matchAll(/uniform mat3 (\w+);/g)) if (u[name]) told[name] = rows(u[name], 3);
  for (const [, block, fields] of text.matchAll(/uniform (SplatBlock|InkBlock) \{([^}]*)\}/g)) {
    let from = 0;
    for (const [, name, many] of fields.matchAll(/vec4 (\w+)\[(\d+)\]/g)) { told[name] = rows(blocks[block].subarray(from, from + 4 * many), 4); from += 4 * many; }
  }
  return { sh: of(text), corner: () => of(corners), told };
}

const [R, WELL, STROKE] = [0.05, 0.06, 0.03];
/** Three splats on a piece of each kind: a jet's in its middle, and a well and a stroke of the pencil's so far off that none of its ink is there. */
function threeOf(kind, size) {
  const place = (x, y) => (kind === 'E' ? { uv: [0.5 + 1.5 * x, 0.5 + 1.5 * y] } : kind === 'H' ? { copies: [{ q: fromDisc(x, y), v: [0.4, 0.2] }] } : (() => { const n = Math.hypot(2 * x, 2 * y, 1), c = [{ p: [(2 * x) / n, (2 * y) / n, 1 / n], v: [0.4, 0.2, 0] }]; return { copies: c, splats: c }; })());
  const one = (x, y, more) => ({ kind, color: [1, 0.5, 0.2], radius: R, ...place(x, y), ...(kind === 'E' ? { v: [0.4, 0.2] } : null), ...more });
  return [
    one(0, 0, { dyeRadius: size * R, inkRate: 1 / size, ...(kind === 'S' ? null : { colorWas: [1, 0.5, 0.2], stream: true }) }),
    one(0.12, 0.02, { dyeRadius: WELL, inkOnly: true }), one(-0.02, 0.13, { dyeRadius: STROKE, alphaGain: 3 }),
  ];
}

const VIEWS = {
  'the plane, by tiles': ['o', 'plane', 1, {}], 'the plane, by a pass for all': ['o', 'plane', 1, { 'fluid.inkTiles': false }], 'the plane, by a pass for each': ['o', 'plane', 1, { 'fluid.batchSplat': false }],
  'the disc, by tiles': ['3333', 'disc', 1, {}], 'the disc, by a pass for all': ['3333', 'disc', 1, { 'fluid.inkTiles': false }], 'the disc, by a pass for each': ['3333', 'disc', 1, { 'fluid.batchSplat': false }],
  'a cusp': ['23i', 'disc', 1, {}], 'the ball': ['1', 'globe', 1, {}],
  'the plane\'s window, by tiles': ['o', 'plane', 7, {}], 'the plane\'s window, by passes': ['o', 'plane', 7, { 'fluid.inkTiles': false }],
  'the disc\'s window, by tiles': ['3333', 'disc', 6, {}], 'the disc\'s window, by passes': ['3333', 'disc', 6, { 'fluid.inkTiles': false }], 'the ball\'s window': ['1', 'globe', 4, {}],
};
const isWindow = (name) => name.includes('window');

/** The draws of a step of the engine that lay the ink of the splats `queue`, of the view of that name: those of the window where it is one's, of the cusps where it is theirs. */
function draw(name, queue) {
  const [sig, chart, zoom, flags] = VIEWS[name];
  resetFlags(); setFlags(flags);
  const { f, gl, draws, size: [W, H], wait, restore } = flatEngine('desktop'), kept = [];
  try {
    // (the numbers of a block are those that its buffer holds when it is drawn with)
    const bases = {}; let now = null;
    const { drawArrays } = gl;
    Object.assign(gl, {
      clientWaitSync: () => gl.ALREADY_SIGNALED, bindBuffer: (_t, b) => { now = b; }, bufferSubData: (_t, _at, data) => { if (now) now.data = Float32Array.from(data); }, bindBufferBase: (_t, i, b) => { bases[i] = b; },
      drawArrays: (...a) => { drawArrays(...a); if (draws.length) Object.assign(draws.at(-1), { blocks: { SplatBlock: bases[1]?.data?.slice(), InkBlock: bases[2]?.data?.slice() } }); },
    });
    const d = buildFluidDomain(makeModel(parseSignature(sig)));
    // (a view of a place near the jet's, a little aside of it and turned: a window has the jet well inside)
    const view = { W, H, dpr: 2, chart, picToDom: { E: { kind: 'E', Vi: [1, 0, 0.6, 0, 1, 0.7] }, H: { kind: 'H', M: mul(rot(0.7), tx(0.08)), flip: false }, S: null }[d.kind], zoom, playing: true };
    f.setTuning({ multiscale: false }); f.setDomain(d, { burst: false, preserve: false, chart });
    // (a window opens, and its programs come, within some frames)
    for (let i = 0; i < (isWindow(name) ? 40 : 3); i++) { wait(1000 / 60); f.render(view); for (const pkt of queue(d.kind)) f.queueSplat(pkt); draws.length = 0; f.step(1 / 60, { playing: true, gpuClass: 'desktop_high' }); }
    for (const x of draws) if ('uInkWay' in x.u || 'uInkRate' in x.u) kept.push(x);
  } finally { restore(); resetFlags(); }
  const own = kept.filter((x) => (isWindow(name) ? 'uInkRate' in x.u || 'uHalfR' in x.u : name === 'a cusp' ? 'uYRange' in x.u : !('uInkRate' in x.u) && !('uHalfR' in x.u) && !('uYRange' in x.u)));
  assert.ok(own.length > 0, `${name}: the engine lays ink`);
  return own.map(ready);
}

const line = (z, from) => { const k = Math.sqrt((2 * (1 + from[2])) / (1 - dot(z, z))); return z.map((x, i) => (x - from[i] / (1 + from[2])) * k); };   // (on the disc, as long as it is on the surface)
/**
 * How the texels of a program lie: `off(texel)`, the line from the splat of the number n to that texel, in lengths of the surface; `least(texel)`: how narrow a spot may be there. `told`: what the program was told. `sides`: how many texels it has each way.
 * (Told by the numbers alone, and by no word of the shaders.)
 */
function gridOf(name, { sh, told }, n) {
  const res = told.uRes2 || told.uSize || [told.uRes, told.uRes], uvOf = (t) => t.map((x, i) => (x + 0.5) / res[i]), wrap = (x) => x - Math.round(x);
  if (name === 'a cusp') {
    const [S0, S1] = told.uSRange, [xs, ss] = told.uSplatXS[n];
    return { res, off: (t) => { const [x, v] = uvOf(t), s = S0 + (S1 - S0) * v; return [Math.exp(-0.5 * (s + ss)) * wrap(x - xs), 2 * Math.sinh(0.5 * (s - ss))]; }, least: () => (0.85 * (S1 - S0)) / res[1] };
  }
  if (name.startsWith('the ball')) {
    const at0 = (told.uSplatPR || told.uSplatQ)[n].slice(0, 3), B = told.uBNow;
    const dir = (t) => { const st = uvOf(t).map((x) => 2 * x - 1); if (!B) return sh.call('cubeUnitPre', 4, st, 1 / Math.sqrt(1 + dot(st, st))); const w = st.map((x) => x * told.uHalfR), k = 1 + dot(w, w), p = [2 * w[0] / k, 2 * w[1] / k, (2 - k) / k]; return [0, 1, 2].map((r) => B[0][r] * p[0] + B[1][r] * p[1] + B[2][r] * p[2]); };
    return { res, off: (t) => dir(t).map((x, i) => x - at0[i]), least: (t) => { const st = uvOf(t).map((x) => 2 * x - 1); if (!B) return (1.7 / res[0]) / Math.sqrt(1 + dot(st, st)); const w = st.map((x) => x * told.uHalfR); return ((1.7 * told.uHalfR) / res[0]) * (2 / (1 + dot(w, w))); } };
  }
  const at0 = told.uInkAt ? told.uInkAt[n] : told.uBatchQ ? told.uBatchQ[n] : told.uSplatUVR ? told.uSplatUVR[n] : told.uSplatQR ? told.uSplatQR[n] : name.startsWith('the plane') ? told.uSplatUV : told.uSplatQ[0];
  if (name.startsWith('the plane')) {
    const [e1, e2] = [told.uE1, told.uE2], I = told.uInv, long = isWindow(name) ? told.uSpan : Math.max(Math.hypot(...e1), Math.hypot(...e2));
    const cell = (t) => { const uv = uvOf(t); if (!isWindow(name)) return uv; const x = uv.map((c, i) => told.uOrigin[i] + c * told.uSpan); return [I[0] * x[0] + I[1] * x[1], I[2] * x[0] + I[3] * x[1]]; };
    return { res, off: (t) => { const [u, v] = cell(t).map((x, i) => wrap(x - at0[i])); return [u * e1[0] + v * e2[0], u * e1[1] + v * e2[1]]; }, least: () => (0.85 * long) / res[0] };
  }
  const c = told.uWinCenter || told.uDomCenter, h = told.uWinHalf || told.uDomHalf, zOf = (t) => uvOf(t).map((x, i) => c[i] + (2 * x - 1) * h[i]), M = told.uMNow;
  // (the window's camera takes a place of it to one of the piece: the splat stands in the window where that comes from)
  const q = at0.slice(0, 3), from = M ? [0, 1, 2].map((i) => (i < 2 ? 1 : -1) * (M[i][0] * q[0] + M[i][1] * q[1] - M[i][2] * q[2])) : q, side = M ? Math.max((2 * h[0]) / res[0], (2 * h[1]) / res[1]) : (h[0] + h[1]) / res[0];
  return { res, off: (t) => line(zOf(t), from), least: (t) => { const z = zOf(t); return (0.85 * side * 2) / (1 - dot(z, z)); } };
}
/** The texel that is nearest to where `off` is the line d (its first two numbers). */
function texelAt({ res, off }, d) {
  let t = res.map((n) => n / 2);
  for (let i = 0; i < 12; i++) {
    const a = off(t), x = off([t[0] + 1, t[1]]), y = off([t[0], t[1] + 1]), J = [x[0] - a[0], y[0] - a[0], x[1] - a[1], y[1] - a[1]], det = J[0] * J[3] - J[1] * J[2], e = [d[0] - a[0], d[1] - a[1]];
    t = [t[0] + (J[3] * e[0] - J[1] * e[1]) / det, t[1] + (J[0] * e[1] - J[2] * e[0]) / det].map((v, k) => Math.min(res[k] - 2, Math.max(0, v)));
  }
  return t.map(Math.round);
}

const NOTHING = () => [0, 0, 0, 0], HOME = () => [-1000, 0, 1, 0];
/** The ink that the draws lay at a texel where there was none, on fluid that goes by `v` lengths a second, at every place or by a place of the picture (u, v); null: it is asked of nobody. */
function inkAt(draws, texel, v) {
  const flow = v ? Object.assign((uv) => [...(typeof v === 'function' ? v(uv) : v), 0, 0].slice(0, 4), { size: [512, 512] }) : () => { throw new Error('the flow is asked for'); };
  let most = 0;
  for (const { sh, told } of draws) {
    if (told.uFace !== undefined && told.uFace !== 4) continue;
    // (every copy that the draw has is asked, and no place is brought home: the splats stand on this piece itself)
    sh.set({ ...told, uTarget: NOTHING, uFoldDye: HOME, uWallCount: 0, uInkFlow: flow, vAll: 1 });
    const got = sh.run({ gl_FragCoord: [texel[0] + 0.5, texel[1] + 0.5, 0, 1] });
    most = Math.max(most, (got.o || got.o0)[3]);
  }
  return most;
}

test('every program lays a narrow nozzle\'s ink along the fluid\'s way, as many times as fast as it is really narrower; and at the page\'s own size the round spot that it laid, and asks for no flow', () => {
  let inked = 0; const dt = 1 / 60;
  for (const name of Object.keys(VIEWS).filter((n) => !isWindow(n))) {
    const own = draw(name, (kind) => threeOf(kind, 1)), ownGrid = gridOf(name, own[0], 0);
    for (const { told } of own) assert.equal(told.uInkWay, 0, `${name}: at the page's own size`);
    for (const x of [0, 0.5, 1.1, 1.9]) for (const y of [0, 0.7, 1.6]) {
      const t = texelAt(ownGrid, [x * R, y * R]), d = ownGrid.off(t), got = inkAt(own, t, null), want = 1 - Math.exp(-1.5 * Math.exp(-dot(d, d) / (R * R)));
      assert.ok(Math.abs(got - want) < 2e-3, `${name} at the page's own size, ${x}, ${y}: ${got} for ${want}`);
    }
    for (const size of SIZES.slice(1)) {
      const laid = draw(name, (kind) => threeOf(kind, size)), grid = gridOf(name, laid[0], 0), r = size * R;
      assert.ok(laid.some(({ told }) => near(told.uInkWay, dt, 1e-6)), `${name} at ${size}: for how long the ink is carried from one lay to the next`);
      for (const pace of [0, 0.3, 1.1]) {
        // (the fluid's way in a step, aslant to the grid)
        const way = [0.8 * pace * R, 0.6 * pace * R], v = [...way.map((c) => c / dt), ...(name === 'the ball' ? [0] : [])], long = Math.hypot(...way);
        for (const along of [-0.62, -0.5, -0.2, 0, 0.35, 0.5, 0.62]) for (const beside of [0, 0.5, -1.2]) {
          const t = texelAt(grid, [0, 1].map((i) => along * (way[i] || r) + beside * r * (i ? 0.8 : -0.6))), d = grid.off(t), least = grid.least(t), wide = Math.max(r, least);
          const times = timesOf(1 / size, r, least), want = 1 - Math.exp(-1.5 * times * Math.min(1.2, onWay(d, [...way, 0].slice(0, d.length), wide)[0])), got = inkAt(laid, t, v);
          assert.ok(Math.abs(got - want) < 0.012, `${name}, a nozzle of ${size}, the fluid ${pace} radii a step, ${along} of its way on and ${beside} widths beside: ${got.toFixed(4)} for ${want.toFixed(4)}`);
          // (under a colour symmetry the pass for all sums the copies of each colour by themselves: these are of one)
          if (name === 'the disc, by a pass for all') assert.equal(inkAt(laid.map(({ sh, told }) => ({ sh, told: { ...told, uColorSym: 1 } })), t, v), got, `${name}, by colours`);
          if (want > 0.2 && long > 0) inked++;
        }
      }
    }
  }
  assert.ok(inked > 400, `${inked} places with ink`);
});

test('in the same passes a well and a stroke of the pencil are laid as they are beside nozzles of the page\'s own size, however the fluid goes', () => {
  for (const name of Object.keys(VIEWS)) {
    const own = draw(name, (kind) => threeOf(kind, 1)), small = draw(name, (kind) => threeOf(kind, 0.2)), v = [2.4, 1.3, ...(name === 'the ball' ? [0] : [])];
    // (a pass for each: the splats are the draws' own, one to each)
    const alone = name.endsWith('for each'); let most = 0;
    for (const [n, r] of [[1, WELL], [2, STROKE]]) {
      const grid = gridOf(name, small[alone ? n : 0], alone ? 0 : n);
      for (const [x, y] of [[0, 0], [0.4, 0.3], [-0.8, 0.2], [0.1, -1.1]]) {
        const t = texelAt(grid, [x * r, y * r]), had = inkAt(own, t, v), has = inkAt(small, t, v);
        assert.equal(has, had, `${name}: ${n === 1 ? 'the well' : 'the stroke'} at ${x}, ${y}`); most = Math.max(most, has);
      }
    }
    assert.ok(most > 0.5, `${name}: there is ink`);
  }
});

test('a window lays a narrow nozzle as a ribbon as much narrower, at the same line of its spot, and one with few texels to it as a soft spot along the fluid\'s way', () => {
  const dt = 1 / 60;
  for (const name of Object.keys(VIEWS).filter(isWindow)) {
    const isBall = name.startsWith('the ball'), out = [];
    for (const size of SIZES) {
      const laid = draw(name, (kind) => threeOf(kind, size)), grid = gridOf(name, laid[0], 0), r = size * R, long = Math.hypot(...grid.off(texelAt(grid, [0, 0])).map((x, i) => x - grid.off(texelAt(grid, [0, 0]).map((c, k) => c + (k ? 0 : 1)))[i]));
      if (!isBall) {
        for (const { told } of laid) assert.ok(near(told.uInkRate, 1 / size, 1e-6), `${name}: how many times as fast`);
        // (how far out the ribbon goes across a stream of 0.6 of the page's own radii a step, in the nozzle's own radii. The texels are many to the nozzle)
        const v = [(0.6 * R) / dt, 0], ends = [1, -1].map((side) => { let y = 0; while (y < 3 * R && inkAt(laid, texelAt(grid, [0, side * y]), v) >= 0.5) y += 0.25 * long; return y; });
        out.push([size, ((ends[0] + ends[1]) / 2) / r, long / r]);
      }
      if (size === 1) continue;
      // (the same program with so few texels that the nozzle has no side to keep: its text is told another number of them)
      const few = isBall ? 200 : 60, more = isBall ? null : { uRes: few, uSize: [few, few], uRes2: [few, few] }, told = laid.map(({ sh, told }) => ({ sh, told: { ...told, ...more } })), coarse = gridOf(name, told[0], 0), softly = (w) => { const s = Math.min(1, Math.max(0, (w - 0.24) / 0.56)); return 0.42 + 1.13 * s * s * (3 - 2 * s); };
      let inked = 0;
      // (fluid that goes straight on, and fluid that turns by a part of a radian in a step: as it goes past the nozzle's middle, `pace` of the page's own radii)
      for (const turn of [0, 0.35]) for (const pace of [0.3, 1.1]) for (const along of [-0.1, 0.3, 0.5, 0.9, 1.1]) for (const beside of [0, 0.6, -1.1]) {
        const past = [0.8 * pace * R, 0.6 * pace * R], goes = ([x, y]) => [past[0] - turn * y, past[1] + turn * x], t = texelAt(coarse, [0, 1].map((i) => along * past[i] + beside * r * (i ? 0.8 : -0.6))), d = coarse.off(t), least = coarse.least(t), wide = Math.max(r, least), times = timesOf(1 / size, r, least);
        if (times <= 1.01) continue;
        // (the way is the one that the fluid has come, from the texel back by the flow in its middle, as the dye is carried; what it has at the texel tells how it bends. On the ball it is told half to either side)
        const here = goes(d), back = goes(d.map((x, i) => x - 0.5 * (here[i] || 0))).map((x) => -x), bend = back.map((x, i) => x + here[i]), [after, before] = [0.5, -0.5].map((part) => goes(d.map((x, i) => x + part * (here[i] || 0))));
        const place = isBall ? (s) => d.map((x, i) => x + (s - 0.5) * (here[i] || 0) + 0.5 * (s - 0.5) ** 2 * ((after[i] || 0) - (before[i] || 0))) : (s) => d.map((x, i) => x + s * back[i] - s * (1 - s) * bend[i]);
        let spot = 0, nearest = 0; for (let i = 0; i < 400; i++) { const p = place((i + 0.5) / 400), w = Math.exp(-dot(p, p) / (wide * wide)); spot += w / 400; nearest = Math.max(nearest, w); }
        const want = 1 - Math.exp(-Math.min(1.2, spot) * softly(0.8 * nearest) * times), got = inkAt(told, t, ([u, v]) => goes(coarse.off([u * coarse.res[0] - 0.5, v * coarse.res[1] - 0.5])).map((c) => c / dt));
        assert.ok(Math.abs(got - want) < (turn ? 0.03 : 0.02), `${name}, few texels to a nozzle of ${size}, ${pace} radii and ${turn} radians a step, ${along} of the way on and ${beside} beside: ${got.toFixed(4)} for ${want.toFixed(4)}`);
        if (want > 0.15) inked++;
      }
      assert.ok(inked > 25, `${name} at ${size}: ${inked} places with ink`);
    }
    for (const [size, far, texel] of out) assert.ok(Math.abs(far - out[0][1]) < Math.max(0.03, 0.6 * texel), `${name}: the ribbon of a nozzle of ${size} ends ${far.toFixed(3)} of its radii out, and that of the page's own ${out[0][1].toFixed(3)}`);
  }
});

test('the copies of a narrow nozzle are listed as far out as those of one of the page\'s own size: the way past it may be as long', () => {
  // (what the engine hands the programs for the jets of a step: how many copies there are, and for the tiles how wide the widest is taken. The ball has its own in fluid-sphere-splats.test.js)
  const seen = {};
  for (const size of SIZES) at(size, () => {
    for (const name of ['the disc, by tiles', 'the disc\'s window, by tiles', 'a cusp']) {
      const { set } = pieceOf(VIEWS[name][0]), jets = () => jetPackets(set, 2.3, 1 / 60).filter((p) => !p.inkOnly);
      const list = draw(name, jets).map(({ told }) => (told.uInkHow ? [told.uInkCount, told.uInkHow[0][1].toFixed(5)] : told.uPktRange.slice(0, told.uPktCount).map((x) => x.slice(0, 2))));
      assert.ok(list.flat(3).some((x) => x > 0), `${name}: some are listed`);
      assert.deepEqual(list, (seen[name] ||= list), `${name} at ${size}`);
    }
  });
});

test('a tile names a narrow nozzle wherever the fluid brings its ink in a step: by the tile\'s own list a texel has what it has when every copy is asked', () => {
  const dt = 1 / 60, SPEED = 1.2;   // (radii of the page's own nozzle in a step: about the fastest there is)
  for (const name of Object.keys(VIEWS).filter((n) => n.endsWith('by tiles'))) for (const size of SIZES.slice(1)) {
    const [{ sh, corner, told }] = draw(name, (kind) => threeOf(kind, size).slice(0, 1)), grid = gridOf(name, { sh, told }, 0), across = Math.ceil(grid.res[0] / INK_TILE), down = Math.ceil(grid.res[1] / INK_TILE);
    const v = [0.8, 0.6].map((c) => (c * SPEED * R) / dt), flow = Object.assign(() => [...v, 0, 0], { size: [512, 512] }), numbers = { ...told, uFoldDye: HOME, uWallCount: 0, uWallTex: NOTHING, uInkFlow: flow };
    corner().set(numbers); sh.set(numbers);
    const [i0, j0] = texelAt(grid, [0, 0]).map((x) => Math.floor(x / INK_TILE)), long = Math.hypot(...grid.off([(i0 + 1) * INK_TILE, j0 * INK_TILE]).map((x, i) => x - grid.off([i0 * INK_TILE, j0 * INK_TILE])[i])), far = Math.ceil((4.5 * R) / long), by = Math.ceil(far / 11);   // (a window has many tiles to a nozzle: one in so many)
    let named = 0, left = 0, most = 0;
    for (let i = -far; i <= far; i += by) for (let j = -far; j <= far; j += by) {
      const [a, b] = [i0 + i, j0 + j]; if (a < 0 || b < 0 || a >= across || b >= down) continue;
      const c = corner().run({ gl_VertexID: 6 * (b * across + a) + 2 }), isGone = c.gl_Position[0] === 2;
      if (isGone) left++; else named++;
      for (const [x, y] of [[0, 0], [15, 15], [15, 0], [0, 15], [7, 8], [3, 4], [11, 12], [4, 11], [12, 3]]) {
        const at = { gl_FragCoord: [a * INK_TILE + x + 0.5, b * INK_TILE + y + 0.5, 0, 1], ...(c.vHome ? { vHome: c.vHome, vInk: c.vInk } : null) }, whole = sh.run({ ...at, vAll: 1 }).o[3], got = isGone ? 0 : sh.run({ ...at, vAll: c.vAll, vList: c.vList }).o[3];
        assert.ok(Math.abs(got - whole) < 1 / 512, `${name} at ${size}: the tile ${i}, ${j} beside the nozzle's has ${got.toFixed(4)} there, for ${whole.toFixed(4)}`); most = Math.max(most, whole);
      }
    }
    assert.ok(named > 0 && left > 0 && most > 0.4, `${name} at ${size}: ${named} tiles name it, ${left} do not, ${most.toFixed(2)} of its ink at the most`);
  }
});

test('a print that is stopped grows on at each new size until the older ink has gone, and ends at the moment at which it stood; under Time + Color it goes on round its period, and its clock never back', () => {
  const none = () => {}, no = () => false, yes = () => true, ROUND = 360;
  for (const period of [0, TC_PERIOD]) {
    const loop = { needsSeed: false, seedRemaining: 0, jetClock: 20, brushPending: false, fluidNeedsRender: false, fluidDomain: period ? { tc: { period } } : {} }, is = { paused: true, due: false }; let steps = 0, back = 0, last = 20;
    const { run, growOn } = createFluidStep({
      loop, reqFrame: none, ensureFluidDomain: none, sideAt: none, isPrintPaused: () => is.paused, settings: { checkFeedback: none },
      ask: { isJetsOn: yes, isWaves: no, isClocksOverlay: no, engineLive: yes, turnWanted: no }, feed: { run(dt) { loop.jetClock += dt; } },
      solve: { follow: none, canBegin: no, hasFilm: no, isDue: () => is.due, left: () => 0, flowOnly: no, drive: none, told: none, took: none, frameSteps: () => 0 },
      fluidGL: { isShadersReady: yes, isFarAwaited: no, setHoldClock(t) { back += t < last; last = t; }, step: () => { steps++; return true; } },
    }), name = period ? 'Time + Color' : 'no period', idle = () => !loop.needsSeed && !loop.seedRemaining;
    // (under a slider a change comes in every picture, long before the one before it is through)
    for (let k = 0; k < 9; k++) { growOn(); run(1 / 60, {}); }
    const under = steps;
    for (let k = 0; k < 900 && loop.seedRemaining > 0; k++) run(1 / 60, {});
    assert.ok(under >= 9 && steps - under >= ROUND - 2 && steps - under <= (period ? 2 : 1) * ROUND, `${name}: ${under} steps under the slider and ${steps - under} after it`);
    const off = loop.jetClock - 20;
    assert.ok(Math.abs(off - 2 * period) < 1e-9 && back > 0 === !period, `${name}: the clock ends ${off} s on, and has gone back ${back} times`);
    const all = steps; run(1 / 60, {}); assert.equal(steps, all, `${name}: and then it stands`);
    // (one that runs has the new ink anyway; a first picture that is still to come, or a solve, has no other)
    is.paused = false; growOn(); assert.ok(idle(), `${name}: one that runs just runs on`);
    is.paused = is.due = true; growOn(); assert.ok(idle(), `${name}: with a solve to come`);
    is.due = false; loop.needsSeed = true; growOn(); assert.equal(loop.seedRemaining, 0, `${name}: with a first picture to come`);
  }
});
