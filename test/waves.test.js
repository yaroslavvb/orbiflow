// waves.test.js — the Ripples print (his note of Wed 9 Dec 2026: "Add a new pattern called "Ripples" which lets me
// visualize the surfaces better. Basically, have a simulation of water ... pebbles are periodically dropped, and the
// lines spread. Also, they should drop predictably in a schedule, in a properly offset way. Instead of all the
// pebbles starting at once, have some locations, then other locations ... it should go in a loop ... Maybe the color
// should indicate what kind of generator it is"): where its pebbles fall, when, in which colour, that the rings
// drawn from a pebble's copies are the rings of the whole pattern (no copy is missing, and there is no seam at the
// edge of the fluid's ground), what the shader is handed, and how the page is wired for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildWaves, carryWaves, stepWaves, dropsAt, packWaves, waveAt, crestAt, spiralCrestAt, azimuthOf, distOf, waveStrength, groundPoint, WAVE_TUNE, WAVE_ROOM, WAVE_COPIES } from '../src/waves.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { makeModel, parseSignature, piecesOf, cutsOf, setLen, refresh } from '../src/model.js';
import { JET_INKS, JET_ENGINE } from '../src/jets.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { PRINTS, enginePrint, isFlow, jetsLike, programmeOf } from '../src/print-kinds.js';
import { build } from '../src/figure-layout.js';
import { chartGeom } from '../src/chart.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { createWavesGL } from '../src/waves-gl.js';
import { NO_END, pixelPasses } from '../src/pixel-shutter.js';
import { overWallXYGLSL } from '../src/fluid-shaders-common.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { apply, inv, mul, rot, tx } from '../src/hyp.js';
import { createProxyMockGl, mountCanvas } from './_gl-mock.js';
import { shader } from './_glsl-card.js';
import { evenTaps } from './_pixel-pane.js';
import { pageSrc, uiSrc } from './support/page-src.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

/**
 * The fluid's loop on a page that draws nothing, the Jets' print up, its programme the page's `getProgramme` (passed
 * as it is: a function, or anything else). `told`, `stepped` and `splats` count what the fluid's engine was given;
 * `stage` is the stage's dataset as the loop writes it. (The pane says how the disc lies in it, as the page's own does: without that the
 * Ripples' renderer draws nothing, since Sat 12 Dec 2026, and since Wed 16 Dec the loop says so, and asks for the frame again.)
 */
function ripplesLoop(sig, getProgramme, more = {}) {
  const gl = createProxyMockGl();
  const canvas = () => ({ style: {}, width: 0, height: 0, setAttribute() {}, getAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null) });
  const before = globalThis.document;
  globalThis.document = { createElement: () => canvas() };
  const state = { print: 'jets', m: makeModel(parseSignature(sig)), geom: chartGeom('disc', 800, 600) }, stage = {};
  const loop = createFluidLoop({
    canvas: { parentElement: { insertBefore() {} }, setAttribute() {} }, stage2: { dataset: stage }, getProgramme,
    getModel: () => state.m, getPrintKind: () => state.print, getChartKind: () => 'disc', getUhpAngle: () => 0,
    isDark: () => true, isShown2: () => true, isDecomposing: () => false, request: () => {},
    getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop: () => {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200, geom: state.geom }), toPoint: () => null }),
    ...more,
  });
  const n = { told: 0, stepped: 0, splats: 0 }, f = loop.gl;
  for (const [k, name] of [['told', 'setTuning'], ['stepped', 'step'], ['splats', 'queueSplat']]) {
    const was = f[name];
    f[name] = (...a) => { n[k]++; return was.apply(f, a); };
  }
  return { loop, state, stage, n, restore() { if (before === undefined) delete globalThis.document; else globalThis.document = before; } };
}

const setOf = (sig) => { const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m); return { m, d, set: buildWaves(m, d) }; };
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);
const SURFACES = ['237', '2223', '3333', '*237', '3*4', '23i', 'iii', '*i23', 'o33', 'o2', 'oo', 'ooo', 'f33', '2x3', '2222', '442', '632', '*632', '4*2', '22*', '**', 'xx', 'o', '22i', 'ii', '5.', '*5.', '532', '*532', '222', '3*', '*', 'x', '22', '1'];
/** A stream of numbers in [0, 1) that is the same every run. */
function dice(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
/** A point of the surface's plane, anywhere in the picture: of the hyperboloid, of the plane (in the model's own measure), of the sphere. */
function anyPoint(d, rnd) {
  if (d.kind === 'H') { const r = 0.93 * Math.sqrt(rnd()), a = 2 * Math.PI * rnd(), x = r * Math.cos(a), y = r * Math.sin(a), k = 1 / (1 - r * r); return [2 * x * k, 2 * y * k, (1 + r * r) * k]; }
  if (d.kind === 'S') { const z = 2 * rnd() - 1, a = 2 * Math.PI * rnd(), s = Math.sqrt(1 - z * z); return [s * Math.cos(a), s * Math.sin(a), z]; }
  // (a few cells either way of the lattice; a frieze's band between its edges; a rosette's plane about its middle)
  const U = d.rosette ? rnd() : 5 * rnd() - 2.5, V = d.frieze ? 0.96 * (rnd() - 0.5) : d.rosette ? rnd() : 5 * rnd() - 2.5;
  return [U * d.e1[0] + V * d.e2[0], U * d.e1[1] + V * d.e2[1], 1];
}
/** The same set with every pebble drawn from many more copies than it needs, none passed over. */
function lavish(set, d, more) {
  return { ...set, sites: set.sites.map((s) => {
    const need = s.reach + set.pad + more;
    const frame = { e1: s.e1, e2: s.e2, order: s.order, mirror: s.mirror };
    const all = d.kind === 'H' ? WAVE_COPIES.copiesH(d, s.P, need, frame) : d.kind === 'E' ? WAVE_COPIES.copiesE(d, s.P, need, frame) : WAVE_COPIES.copiesS(d, s.P, frame);
    return { ...s, copies: all.map((c) => ({ ...c, far: 0 })) };
  }) };
}
/** A flat surface's point of the model's plane as the copies are told: in the cell's plane, not brought into the cell. */
function cellPlane(d, p) {
  const [a, b, c, e] = d.inv, U = a * p[0] + b * p[1], V = c * p[0] + e * p[1] + (d.frieze ? 0.5 : 0);
  return [U * d.e1[0] + V * d.e2[0], U * d.e1[1] + V * d.e2[1], 1];
}

test('every surface has pebbles: each on the fluid\'s own ground, with its copies, its reach and its time', () => {
  for (const sig of SURFACES) {
    const { d, set } = setOf(sig), K = set.kind;
    assert.equal(K, d.kind, `${sig}: the domain's geometry`);
    assert.ok(set.waves === true && set.sites.length >= 1, `${sig} has pebbles`);
    assert.ok(set.unit > 0 && set.gap > 0 && set.width > 0 && set.width <= 0.45 * set.gap + 1e-12 && set.pad >= set.width && set.speed > 0 && set.loop > 0, `${sig}: its measures`);
    assert.ok(set.count <= WAVE_TUNE.most && WAVE_TUNE.most <= WAVE_ROOM, `${sig}: ${set.count} copies, no more than the picture has room for`);
    assert.deepEqual(set.jets, []); assert.deepEqual(set.wells, []);
    for (const s of set.sites) {
      assert.ok(s.P.every(Number.isFinite), `${sig}: a finite place`);
      if (K === 'H') { near(s.P[2] * s.P[2] - s.P[0] * s.P[0] - s.P[1] * s.P[1], 1, 1e-6 * s.P[2] * s.P[2], `${sig}: on the hyperboloid`); assert.ok(WAVE_COPIES.beyondH(d, s.P) < 1e-6, `${sig}: on the fluid's ground`); }
      if (K === 'S') near(Math.hypot(...s.P), 1, 1e-9, `${sig}: on the sphere`);
      if (K === 'E') near(s.P[2], 1, 1e-12, `${sig}: a point of the plane`);
      assert.ok(s.reach > 0 && Number.isFinite(s.reach) && s.life > 0 && Number.isFinite(s.life), `${sig}: its rings go a way and last a while`);
      near(s.life, s.reach / set.speed, 1e-9, `${sig}: all of a surface's rings go at one speed`);
      assert.ok(s.copies.length >= 1 && s.copies.length <= WAVE_ROOM / 4, `${sig}: ${s.copies.length} copies`);
      for (let i = 1; i < s.copies.length; i++) assert.ok(s.copies[i].far >= s.copies[i - 1].far, `${sig}: the nearest copies first`);
      // (the pebble itself is one of its copies, on the ground)
      const home = groundPoint(d, s.P);
      assert.ok(s.copies.some((c) => c.far < 1e-9 && distOf(K, c.p, home) < 1e-6), `${sig}: the pebble is among its own copies`);
      for (const c of s.copies) assert.ok(c.p.every(Number.isFinite) && c.far >= 0 && c.far <= s.reach + set.pad + 1e-9, `${sig}: a copy that its rings can reach from`);
    }
    // (the mean of the rings' lives is the print's own number)
    near(set.sites.reduce((n, s) => n + s.life, 0) / set.sites.length, WAVE_TUNE.life, 1e-9, `${sig}: the mean life`);
  }
});

test('a pebble falls on every feature: on a cone point or a corner, in a row along a line, in a cusp\'s mouth', () => {
  const kinds = (sig) => setOf(sig).set.sites.map((s) => `${s.kind}${s.fi}:${s.from}`);
  assert.deepEqual(kinds('237'), ['cone0:point', 'cone1:point', 'cone2:point']);
  assert.deepEqual(kinds('*237'), ['corner0:point', 'corner1:point', 'corner2:point']);
  assert.deepEqual(kinds('3333').length, 4);
  // (a handle's waist is one line with two sides, each a feature: TUNE.row pebbles for each, the second side's half way between the first's)
  { const { set } = setOf('o33'), port = set.sites.filter((s) => s.kind === 'port'), round = set.sites.filter((s) => s.kind === 'round');
    assert.equal(port.length, WAVE_TUNE.row); assert.equal(round.length, WAVE_TUNE.row);
    assert.ok(port.every((s) => s.from === 'line') && round.every((s) => s.from === 'line'));
    assert.equal(set.sites.filter((s) => s.from === 'point').length, 2, 'and its two cone points'); }
  // (a cusp: one pebble, in its mouth)
  { const { set } = setOf('23i'), cusp = set.sites.filter((s) => s.from === 'cusp');
    assert.equal(cusp.length, 1); assert.equal(cusp[0].kind, 'cusp'); }
  { const { set } = setOf('iii'); assert.equal(set.sites.filter((s) => s.from === 'cusp').length, 3); }
  // (mirrors with no corner, crosscaps: a row on each line)
  for (const [sig, k] of [['**', 'mirror'], ['xx', 'cross']]) {
    const { set } = setOf(sig);
    assert.ok(set.sites.length === 2 * WAVE_TUNE.row && set.sites.every((s) => s.kind === k && s.from === 'line'), `${sig}: ${set.sites.map((s) => s.kind + s.from)}`);
  }
  // (a cone point's pebble is on the point: every turn about it brings it back, so it has fewer copies than a place beside it would)
  { const { d, set } = setOf('442');
    for (const s of set.sites) {
      const all = WAVE_COPIES.copiesE(d, s.P, 0);
      const beside = WAVE_COPIES.copiesE(d, [s.P[0] + 0.013, s.P[1] + 0.007, 1], 0.2);
      assert.ok(beside.length > all.length, `442: the pebble of feature ${s.fi} is on a point the surface's turns keep (${all.length} copies in the cell, ${beside.length} of a place beside it)`);
    } }
});

test('the rings a pebble\'s copies draw are the rings of the whole pattern: many more copies add nothing', () => {
  const rnd = dice(7);
  for (const sig of ['237', '2223', '3333', '*237', '3*4', '23i', 'iii', 'o33', 'o2', 'oo', 'f33', '2x3', '2222', '442', '632', '*632', '4*2', '22*', '**', 'xx', 'o', '22i', 'ii', '5.', '*5.']) {
    const { d, set } = setOf(sig), big = lavish(set, d, d.kind === 'H' ? 1.0 : 2.5 * set.unit);
    let lit = 0;
    for (let i = 0; i < 260; i++) {
      const x = groundPoint(d, anyPoint(d, rnd)), t = rnd() * set.loop;
      const a = waveAt(set, t, x), b = waveAt(big, t, x);
      // (far from the middle of a hyperbolic ground a copy's place is known to six figures, and a crest is narrow)
      const eps = d.kind === 'H' ? 2e-3 : 1e-9;
      near(a.a, b.a, eps, `${sig}: the sum at a point of the ground, at ${t.toFixed(2)} s`);
      for (let c = 0; c < 3; c++) near(a.rgb[c], b.rgb[c], eps, `${sig}: and its colour`);
      if (a.a > 0.02) lit++;
    }
    assert.ok(lit > 10, `${sig}: rings pass ${lit} of 260 places`);
  }
});

test('there is no seam: at a place beyond the fluid\'s ground the rings of the whole pattern are what the fold finds', () => {
  const rnd = dice(11);
  for (const sig of ['237', '3333', '*237', '23i', 'o2', 'oo', '2x3', '2222', '442', '*632', '4*2', '22*', 'xx', 'o', '22i']) {
    const { d, set } = setOf(sig), K = d.kind, big = lavish(set, d, K === 'H' ? 1.3 : 6 * set.unit);
    let tried = 0, lit = 0;
    for (let i = 0; i < 4000 && tried < 220; i++) {
      const y = anyPoint(d, rnd);
      // (of the hyperbolic plane, places just beyond a wall; of a flat one, places in the cells next to the fluid's)
      if (K === 'H') { const out = WAVE_COPIES.beyondH(d, y); if (!(out > 1e-3 && out < 0.25)) continue; }
      const here = K === 'H' ? y : cellPlane(d, y);
      if (K === 'E' && !d.rosette) { const [a, b, c, e] = d.inv, U = a * y[0] + b * y[1], V = c * y[0] + e * y[1]; if (Math.abs(U - 0.5) > 1.4 || (!d.frieze && Math.abs(V - 0.5) > 1.4)) continue; }
      tried++;
      const t = rnd() * set.loop, whole = waveAt(big, t, here), folded = waveAt(set, t, groundPoint(d, y));
      near(folded.a, whole.a, K === 'H' ? 2e-3 : 1e-7, `${sig}: at a place beyond the ground, at ${t.toFixed(2)} s`);
      if (whole.a > 0.02) lit++;
    }
    assert.ok(tried >= 100 && lit > 5, `${sig}: ${tried} places tried, rings at ${lit}`);
  }
});

test('when: one feature at a time in the page\'s order, evenly through a loop, and round again', () => {
  for (const sig of SURFACES) {
    const { set } = setOf(sig), fis = [...new Set(set.sites.map((s) => s.fi))].sort((a, b) => a - b), n = fis.length;
    const beat = Math.min(WAVE_TUNE.beat, WAVE_TUNE.loopMost / n);
    near(set.loop, Math.max(WAVE_TUNE.loopLeast, n * beat), 1e-12, `${sig}: the loop`);
    near(set.beat, set.loop / n, 1e-12, `${sig}: the beat`);
    for (const s of set.sites) {
      assert.equal(s.slot, fis.indexOf(s.fi), `${sig}: in the page's order`);
      near(s.t0, (s.slot * set.loop) / n, 1e-12, `${sig}: evenly through the loop`);
    }
    // (no two features at one moment; the pebbles of one feature together)
    assert.equal(new Set(set.sites.map((s) => s.t0.toFixed(9))).size, n, `${sig}: ${n} moments for ${n} features`);
    // (round again: the same pebbles in the water a loop later, and the clock comes round)
    const key = (t) => dropsAt(set, t).map((dr) => `${dr.site.index}:${dr.age.toFixed(6)}`).join(' ');
    for (const t of [0.1, 0.37 * set.loop, 0.93 * set.loop]) assert.equal(key(t), key(t + set.loop), `${sig}: the loop closes`);
    set.t = 0;
    for (let i = 0; i < 100; i++) stepWaves(set, set.loop / 100);
    assert.ok(Math.min(set.t, set.loop - set.t) < 1e-6, `${sig}: a hundred steps of a hundredth of the loop come round (${set.t})`);
  }
  // (on 237: P, then Q, then R, a beat and a half... the print's own beat apart)
  const { set } = setOf('237');
  assert.deepEqual(set.sites.map((s) => s.t0), [0, WAVE_TUNE.beat, 2 * WAVE_TUNE.beat]);
  // (more than one feature's rings are in the water at once, of different ages; never all at one moment born)
  let most = 0;
  for (let i = 0; i < 90; i++) { const ds = dropsAt(set, (i / 90) * set.loop); most = Math.max(most, new Set(ds.map((x) => x.site.fi)).size); const young = ds.filter((x) => x.age < 0.3); assert.ok(new Set(young.map((x) => x.site.fi)).size <= 1, 'one feature at a time'); }
  assert.ok(most >= 2, `${most} features' rings at once`);
});

test('a ring comes up, ebbs and thins away: nothing appears or goes at a stroke', () => {
  const life = 4;
  assert.equal(waveStrength(0, life), 0); assert.equal(waveStrength(life, life), 0); assert.equal(waveStrength(-0.1, life), 0);
  assert.ok(waveStrength(2 * WAVE_TUNE.rise, life) > 0.9, 'up within the rise');
  let was = 0;
  for (let i = 0; i <= 4000; i++) { const s = waveStrength((i / 4000) * life, life); assert.ok(s >= 0 && s <= 1); assert.ok(Math.abs(s - was) < 0.03, `no leap at ${i}`); was = s; }
  assert.ok(was < 1e-6, 'gone at the end of its way');
  // (and of a whole surface, a 240th of a second apart, round the loop and over its end)
  const { set } = setOf('3333');
  const amps = (t) => { const m = new Map(); for (const dr of dropsAt(set, t)) m.set(dr.site.index, (m.get(dr.site.index) || 0) + dr.amp); return m; };
  let prev = amps(0);
  for (let i = 1; i <= 240 * set.loop + 5; i++) {
    const now = amps(i / 240);
    for (const s of set.sites) assert.ok(Math.abs((now.get(s.index) || 0) - (prev.get(s.index) || 0)) < 0.09, `pebble ${s.index} at ${(i / 240).toFixed(3)} s`);
    prev = now;
  }
});

test('a crest is a narrow line at its radius; each of a pebble\'s rings comes out of the place it fell, weaker than the one before', () => {
  const gap = 0.3, w = 0.04;
  near(crestAt(1, 1, gap, w), 1, 1e-12, 'full on the first ring');
  assert.equal(crestAt(1 + w, 1, gap, w), 0); assert.equal(crestAt(1 - w, 1, gap, w), 0);
  assert.ok(crestAt(1 + 0.5 * w, 1, gap, w) > 0 && crestAt(1 + 0.5 * w, 1, gap, w) < 1);
  near(crestAt(1 - gap, 1, gap, w), WAVE_TUNE.fall, 1e-12, 'the second ring, a gap behind');
  near(crestAt(1 - 2 * gap, 1, gap, w), WAVE_TUNE.fall ** 2, 1e-12, 'the third');
  assert.equal(crestAt(1 - 3 * gap, 1, gap, w), 0, 'and no fourth');
  assert.equal(crestAt(0.5 * gap, 1, gap, w), 0, 'nothing between two rings');
  // (a ring is not there before its radius is: the second has not come out while the first has gone less than a gap)
  assert.equal(crestAt(0, 0.4 * gap, gap, w), 0, 'where the pebble fell there is nothing once its first ring has left, until the second comes');
  assert.ok(crestAt(0.02, gap + 0.02, gap, w) < 0.05 * WAVE_TUNE.fall, 'the second ring is faint as it comes out');
  assert.ok(crestAt(0.4 * gap, 1.4 * gap, gap, w) > 0.5 * WAVE_TUNE.fall, 'and nearly whole by the time it has gone as far as the gap\'s six tenths');
  // (the three geometries' distances, each from two points)
  near(distOf('E', [0, 0, 1], [3, 4, 1]), 5, 1e-12);
  near(distOf('S', [1, 0, 0], [0, 1, 0]), Math.PI / 2, 1e-12);
  near(distOf('H', [0, 0, 1], [Math.sinh(1.3), 0, Math.cosh(1.3)]), 1.3, 1e-12);
  near(distOf('H', [Math.sinh(2), 0, Math.cosh(2)], [Math.sinh(2.000001), 0, Math.cosh(2.000001)]), 1e-6, 1e-12, 'two near points far out');
});

test('the colour is the kind\'s: features of one kind share the first one\'s ink, and `own` gives each its own', () => {
  const inks = (sig) => setOf(sig).set.sites.map((s) => s.ink);
  assert.deepEqual(inks('237'), [0, 1, 2], 'three kinds, three inks: each its own feature\'s');
  assert.deepEqual(inks('3333'), [0, 0, 0, 0], 'four points of one kind');
  assert.deepEqual(inks('2223'), [0, 0, 0, 3], 'three of order 2, one of order 3');
  assert.deepEqual([...new Set(inks('oo'))], [0], 'two handles: one kind');
  assert.deepEqual([...new Set(inks('*442'))].sort(), [0, 2], 'two corners of order 4, one of order 2');
  { const { set } = setOf('o33'), by = new Map(set.sites.map((s) => [s.cls, s.ink]));
    assert.equal(by.size, 2); assert.equal(by.get('cone:3'), 0); assert.equal(by.get('port'), 2, 'the handle has its first side\'s colour on both'); }
  for (const s of setOf('2x3').set.sites) assert.ok(s.ink >= 0 && s.ink < JET_INKS.length);
  const was = WAVE_TUNE.inks;
  try {
    WAVE_TUNE.inks = 'own';
    assert.deepEqual(inks('3333'), [0, 1, 2, 3]);
    const { set } = setOf('o33');
    for (const s of set.sites) assert.equal(s.ink, s.fi % JET_INKS.length);
  } finally { WAVE_TUNE.inks = was; }
});

test('the shader is handed the copies whose rings are on the ground now, and what it adds up is the print\'s own sum', () => {
  const rnd = dice(23);
  // (what waves-gl.js does with them, written out: the measure of the distance, the spiral crest, the wake)
  const measure = { H: (x, s) => Math.cosh(distOf('H', x, s)) - 1, E: (x, s) => distOf('E', x, s) ** 2, S: (x, s) => 1 - Math.cos(distOf('S', x, s)) };
  const dist = { H: (h) => 2 * Math.asinh(Math.sqrt(0.5 * h)), E: (h) => Math.sqrt(h), S: (h) => 2 * Math.asin(Math.min(1, Math.sqrt(0.5 * h))) };
  const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  for (const sig of ['237', '3333', '23i', 'oo', 'ooo', '442', '*632', '22i', '5.', '532', '*532', '222', '1']) {
    const { d, set } = setOf(sig), K = d.kind;
    const A = new Float64Array(4 * WAVE_ROOM), B = new Float64Array(4 * WAVE_ROOM);
    const C = new Float64Array(4 * WAVE_ROOM), D = new Float64Array(4 * WAVE_ROOM);
    let most = 0;
    for (let k = 0; k < 40; k++) {
      const t = (k / 40) * set.loop, n = packWaves(set, t, A, B, C, D);
      most = Math.max(most, n);
      assert.ok(n <= WAVE_TUNE.most, `${sig}: ${n} copies at ${t.toFixed(2)} s`);
      for (let i = 0; i < n; i++) {
        assert.ok(B[4 * i] <= B[4 * i + 1] && B[4 * i + 2] > 0 && B[4 * i + 2] <= 1 && Number.isInteger(B[4 * i + 3]) && B[4 * i + 3] >= 0 && B[4 * i + 3] < JET_INKS.length, `${sig}: a copy's numbers`);
        assert.ok(A[4 * i + 3] >= 0 && [A[4 * i], A[4 * i + 1], A[4 * i + 2]].every(Number.isFinite));
        assert.ok([C[4 * i], C[4 * i + 1], C[4 * i + 2], C[4 * i + 3]].every(Number.isFinite));
        assert.ok([D[4 * i], D[4 * i + 1], D[4 * i + 2], D[4 * i + 3]].every(Number.isFinite));
      }
      for (let j = 0; j < 40; j++) {
        const x = groundPoint(d, anyPoint(d, rnd));
        let sum = 0;
        for (let i = 0; i < n; i++) {
          const s = [A[4 * i], A[4 * i + 1], A[4 * i + 2]], r = A[4 * i + 3], h = measure[K](x, s);
          if (h < B[4 * i] || h > B[4 * i + 1]) continue;
          const dd = dist[K](h), back = r - dd;
          const e1 = [C[4 * i], C[4 * i + 1], C[4 * i + 2]], e2 = [D[4 * i], D[4 * i + 1], D[4 * i + 2]];
          const arms = C[4 * i + 3], mir = D[4 * i + 3] > 0.5;
          const th = arms > 0.5 ? azimuthOf(K, x, s, e1, e2) : 0;
          const cr = spiralCrestAt(K, dd, r, th, arms, mir, set.gap, set.width);
          sum += B[4 * i + 2] * (cr + WAVE_TUNE.wake * sm((back + set.width) / (2 * set.width)));
        }
        near(sum, waveAt(set, t, x).a, 1e-7, `${sig}: what the shader adds up at ${t.toFixed(2)} s`);
      }
    }
    assert.ok(most >= 1, `${sig}: something is in the water`);
  }
  // (with no wake the shader is not asked about the water inside a ring)
  const was = WAVE_TUNE.wake;
  try {
    const { set } = setOf('3333'), A = new Float64Array(4 * WAVE_ROOM), B = new Float64Array(4 * WAVE_ROOM);
    WAVE_TUNE.wake = 0;
    let inner = 0;
    for (let k = 0; k < 40; k++) { const n = packWaves(set, (k / 40) * set.loop, A, B); for (let i = 0; i < n; i++) if (B[4 * i] > 0) inner++; }
    assert.ok(inner > 0, 'a ring that has gone far has an inner edge');
  } finally { WAVE_TUNE.wake = was; }
});

test('spiral ripples twist with azimuth, vanish smoothly at r=0, invert chirality across mirrors, and preserve orbifold symmetry', () => {
  const gap = 0.2, w = 0.03;
  // 1. Zero pinch/singularity at d = 0 for every arm count and both chiral & on-mirror modes
  for (const arms of [2, 3, 4, 6, 7]) {
    for (const mir of [false, true]) {
      for (const th of [0, 0.7, Math.PI, -1.9]) {
        assert.equal(spiralCrestAt('H', 0, 0.4, th, arms, mir, gap, w), 0, `d=0 smooth zero (arms=${arms}, mir=${mir})`);
        assert.ok(spiralCrestAt('H', 1e-4, 0.4, th, arms, mir, gap, w) < 1e-4, `near d=0 smooth (arms=${arms})`);
      }
    }
  }
  // 2. Chiral spiral varies genuinely with azimuth theta (is not circular!) and is strictly 2*pi/m periodic with zero seam at +/-pi
  for (const arms of [2, 3, 4, 7]) {
    const r = 0.45, d = 0.28;
    const vals = [];
    for (let i = 0; i < 16; i++) vals.push(spiralCrestAt('E', d, r, (i / 16) * (2 * Math.PI / arms), arms, false, gap, w));
    assert.ok(Math.max(...vals) - Math.min(...vals) > 0.4, `arms=${arms}: strong spiral modulation with azimuth`);
    // Exact C_arms rotational invariance
    for (const th of [0.13, -1.27, Math.PI - 1e-5]) {
      const a = spiralCrestAt('H', d, r, th, arms, false, gap, w);
      const b = spiralCrestAt('H', d, r, th + (2 * Math.PI) / arms, arms, false, gap, w);
      near(a, b, 1e-12, `arms=${arms}: C_m rotation invariance`);
    }
    // Zero branch-cut seam across theta = +/- pi
    const lo = spiralCrestAt('H', d, r, Math.PI - 1e-7, arms, false, gap, w);
    const hi = spiralCrestAt('H', d, r, -Math.PI + 1e-7, arms, false, gap, w);
    near(lo, hi, 1e-5, `arms=${arms}: continuous across theta = +/- pi`);
    // Chiral sense flips under theta -> -theta (not equal in general)
    const cw = spiralCrestAt('E', d, r, 0.37, arms, false, gap, w);
    const ccw = spiralCrestAt('E', d, r, -0.37, arms, false, gap, w);
    assert.ok(Math.abs(cw - ccw) > 0.05 || Math.abs(spiralCrestAt('E', d, r, 0.71, arms, false, gap, w) - spiralCrestAt('E', d, r, -0.71, arms, false, gap, w)) > 0.05, `arms=${arms}: chiral twist`);
    // On-mirror counter-rotating spiral is strictly reflection-symmetric (theta -> -theta) AND C_arms invariant
    for (const th of [0.17, 0.63, 1.41, 2.33]) {
      near(spiralCrestAt('H', d, r, th, arms, true, gap, w), spiralCrestAt('H', d, r, -th, arms, true, gap, w), 1e-12, `arms=${arms}: on-mirror reflection symmetry`);
      near(spiralCrestAt('H', d, r, th, arms, true, gap, w), spiralCrestAt('H', d, r, th + (2 * Math.PI) / arms, arms, true, gap, w), 1e-12, `arms=${arms}: on-mirror D_m rotation`);
    }
  }
  // 3. Real orbifolds: cone arm counts, mirror-wall chiral flip, and exact reflection invariance across all 3 geometries (H, E, S)
  {
    const { set } = setOf('237');
    assert.deepEqual(set.sites.map((s) => s.arms), [2, 3, 7], '237 cones get 2, 3, 7 spiral arms');
    assert.ok(set.sites.every((s) => !s.mirror), '237 is orientation-preserving');
  }
  {
    const { set } = setOf('*237');
    assert.deepEqual(set.sites.map((s) => s.arms), [2, 3, 7], '*237 corners get 2, 3, 7 spiral arms');
    assert.ok(set.sites.every((s) => s.mirror), '*237 corners lie on mirrors');
  }
  {
    const { set } = setOf('3*4');
    const cone = set.sites.find((s) => s.kind === 'cone'), corner = set.sites.find((s) => s.kind === 'corner');
    assert.equal(cone.arms, 3); assert.equal(cone.mirror, false, '3*4 cone is chiral off-mirror');
    assert.ok(cone.copies.some((c) => c.det === 1) && cone.copies.some((c) => c.det === -1), '3*4 chiral cone has both +1 and -1 reflected copies');
    assert.equal(corner.arms, 4); assert.equal(corner.mirror, true, '3*4 corner lies on mirror');
  }
  // Exact mirror reflection symmetry on H (*237, 3*4), E (*632, 4*2, **), and S (*532, 3*)
  const rnd = dice(42);
  for (const sig of ['*237', '3*4', '*632', '4*2', '**', '*532', '3*']) {
    const { d, set } = setOf(sig);
    const big = lavish(set, d, d.kind === 'H' ? 1.2 : 5 * set.unit);
    if (d.kind === 'H') {
      const mWalls = (d.walls || []).filter((w) => w.flip);
      assert.ok(mWalls.length > 0, `${sig}: has mirror walls`);
      for (const wl of mWalls.slice(0, 3)) {
        for (let i = 0; i < 20; i++) {
          const x = groundPoint(d, anyPoint(d, rnd));
          const g = wl.g;
          const rx = [g[0] * x[0] + g[1] * x[1] + g[2] * x[2], g[3] * x[0] + g[4] * x[1] + g[5] * x[2], g[6] * x[0] + g[7] * x[1] + g[8] * x[2]];
          const t = rnd() * set.loop;
          near(waveAt(set, t, x).a, waveAt(big, t, rx).a, 2e-3, `${sig}: exact mirror reflection symmetry`);
        }
      }
    } else if (d.kind === 'S') {
      const refls = (d.group || []).filter((g) => g[0] * (g[4] * g[8] - g[5] * g[7]) - g[1] * (g[3] * g[8] - g[5] * g[6]) + g[2] * (g[3] * g[7] - g[4] * g[6]) < 0);
      assert.ok(refls.length > 0, `${sig}: has spherical reflections`);
      for (const g of refls.slice(0, 3)) {
        for (let i = 0; i < 20; i++) {
          const x = anyPoint(d, rnd);
          const rx = [g[0] * x[0] + g[1] * x[1] + g[2] * x[2], g[3] * x[0] + g[4] * x[1] + g[5] * x[2], g[6] * x[0] + g[7] * x[1] + g[8] * x[2]];
          const t = rnd() * set.loop;
          near(waveAt(set, t, x).a, waveAt(set, t, rx).a, 1e-7, `${sig}: exact spherical mirror reflection symmetry`);
        }
      }
    } else {
      const refls = (d.syms || []).filter((sy) => sy.M[0] * sy.M[3] - sy.M[1] * sy.M[2] < 0);
      assert.ok(refls.length > 0, `${sig}: has Euclidean reflections`);
      const [a, b, c, e] = d.inv;
      for (const sy of refls.slice(0, 3)) {
        for (let i = 0; i < 20; i++) {
          const x = groundPoint(d, anyPoint(d, rnd));
          const U = a * x[0] + b * x[1], V = c * x[0] + e * x[1];
          const U2 = sy.M[0] * U + sy.M[1] * V + sy.t[0], V2 = sy.M[2] * U + sy.M[3] * V + sy.t[1];
          const rx = [U2 * d.e1[0] + V2 * d.e2[0], U2 * d.e1[1] + V2 * d.e2[1], 1];
          const t = rnd() * set.loop;
          near(waveAt(set, t, x).a, waveAt(big, t, rx).a, 1e-7, `${sig}: exact Euclidean mirror reflection symmetry`);
        }
      }
    }
  }
});

test('where a surface would need more copies than there is room for, all its rings go less far, by one part', () => {
  const full = setOf('oo').set, was = WAVE_TUNE.most;
  assert.ok(full.count > 30 && full.part === 1);
  try {
    WAVE_TUNE.most = 30;
    const { set } = setOf('oo');
    assert.ok(set.count <= 30, `${set.count} copies`);
    assert.ok(set.part < 1 && set.part > 0.2, `by the part ${set.part}`);
    assert.equal(set.sites.length, full.sites.length, 'every pebble still falls');
    set.sites.forEach((s, i) => near(s.reach, set.part * full.sites[i].reach, 1e-9, 'each by the same part'));
    near(set.sites.reduce((n, s) => n + s.life, 0) / set.sites.length, WAVE_TUNE.life, 1e-9, 'and they last as long: they go slower');
  } finally { WAVE_TUNE.most = was; }
});

test('a new set under a slider goes on from the old one\'s part of the loop', () => {
  const { m, d, set } = setOf('3333');
  set.t = 0.4 * set.loop;
  const next = buildWaves(m, d, null, set);
  near(next.t, 0.4 * next.loop, 1e-12, 'the same part of the loop');
  const other = setOf('237').set;
  other.t = 1;
  near(carryWaves(set, other).t, 0.4 * other.loop, 1e-12, 'of another loop\'s length too');
  assert.equal(carryWaves(null, setOf('237').set).t, 0);
});

/** Frames until what stood before a print has gone: it stands until the print that was put on has a picture, since Wed 23 Dec 2026 (fluid-loop.js, arrive). */
function pictured(loop) {
  for (let i = 0; i < 400 && loop.isAwaited(); i++) loop.stepAndRender(1 / 60);
  assert.equal(loop.isAwaited(), false, 'the print that was put on has a picture');
}

// (the fluid's loop, driven: it runs the Ripples as a programme of the Jets, with a renderer of its own)
function ripplesInTheLoop() {
  const programme = { now: 'waves' }, tuneWas = { ...WAVE_TUNE }, engineWas = { ...JET_ENGINE };
  // (a loop puts its look on the engine's numbers, which are the module's, and a tool's tuning writes them: put back)
  const engineBack = () => { for (const k of Object.keys(JET_ENGINE)) if (!(k in engineWas)) delete JET_ENGINE[k]; Object.assign(JET_ENGINE, engineWas); };
  // which programme it is: the page's getProgramme, a function's 'waves' alone
  for (const [what, getProgramme, waves] of [['no getProgramme', undefined, false], ['a word, not a function', 'waves', false], ['the Jets', () => 'jets', false], ['the Ripples', () => 'waves', true]]) {
    const r = ripplesLoop('3333', getProgramme);
    try { assert.equal(r.loop.isWaves(), waves, `${what}: ${waves ? '' : 'not '}the Ripples`); } finally { r.restore(); }
  }
  const r = ripplesLoop('3333', () => programme.now), { loop, n, stage } = r;
  const ripples = () => loop.apiSlice().waves();
  try {
    resetFlags();
    loop.applyOnLoad();
    // one of the two engines is shown
    assert.ok(loop.isWaves() && ripples().gl.active === true && loop.gl.isActive() === false, 'the Ripples: their renderer is up, the fluid\'s is not');
    loop.syncUI();
    assert.equal(stage.programme, 'waves', 'the stage says the programme');
    // its clock waits for the frame in which its program is made, and goes on from there; and nothing is laid in the fluid
    const c0 = loop.jetsState().clock, t0 = ripples().t, was = { ...n };
    assert.ok(loop.stepAndRender(1 / 60) === true && loop.jetsState().clock === c0 && ripples().t === t0, 'the first frame of the Ripples');
    assert.equal(loop.jetsStep(6, 0.05), 6, 'the Ripples are stepped');
    r.state.geom = null;
    assert.ok(loop.stepAndRender(0) === false && loop.getNeedsRender(), 'a frame that their renderer cannot draw is told as none, and asked for again');
    r.state.geom = chartGeom('disc', 800, 600);
    for (let i = 0; i < 3; i++) assert.ok(loop.stepAndRender(1 / 60) === true && !loop.getNeedsRender(), 'a frame of the Ripples');
    const ran = 6 * 0.05 + 3 / 60, set = ripples();
    assert.ok(Math.abs(loop.jetsState().clock - c0 - ran) < 1e-9, `the clock goes on (${loop.jetsState().clock - c0})`);
    assert.ok(Math.abs((((set.t - t0 - ran) % set.loop) + set.loop + set.loop / 2) % set.loop - set.loop / 2) < 1e-9, `and the set's time with it (${set.t} from ${t0})`);
    assert.ok(n.stepped === was.stepped && n.splats === was.splats, 'nothing is laid in the fluid, and it is not stepped');
    set.hold(true);
    const held = ripples().t, c1 = loop.jetsState().clock;
    loop.jetsStep(4, 0.05);
    assert.ok(ripples().t === held && Math.abs(loop.jetsState().clock - c1 - 0.2) < 1e-9, 'held: the set stands, the clock goes on');
    set.hold(false);
    // the fluid is handed no ground under it: neither on a change of piece nor at a tool's tuning
    n.told = 0;
    const pieceWas = loop.getDomainKey();
    r.state.m = makeModel(parseSignature('2223')); loop.ensureDomain(true);
    loop.jetsTune({ engine: { viscosity: 0.4 } });
    assert.ok(loop.getDomainKey() !== pieceWas && n.told === 0, `the fluid is handed no tuning under the Ripples, on another piece and at a tool's tuning (${n.told})`);
    // a new set goes on from the old one's time: the same part of the loop, of another loop's length too
    r.state.m = makeModel(parseSignature('3333')); loop.ensureDomain(true);
    ripples().seek(0.4 * ripples().loop);
    const loopWas = ripples().loop;
    r.state.m = makeModel(parseSignature('237')); loop.ensureDomain(true);
    const after = ripples();
    assert.ok(after.loop !== loopWas && Math.abs(after.t - 0.4 * after.loop) < 1e-9, `another piece: the same part of its loop (${after.t} of ${after.loop}, from ${loopWas})`);
    loop.jetsTune({ waves: { beat: WAVE_TUNE.beat * 1.2 } });
    const tuned = ripples();
    assert.ok(Math.abs(tuned.t - 0.4 * tuned.loop) < 1e-9, `a tool's tuning: the same part of the loop (${tuned.t} of ${tuned.loop})`);
    Object.assign(WAVE_TUNE, tuneWas);
    // (and a set built in one slack turn of a slider and put up in a later one goes on from the old set's time as it is
    // then, not as it was when the new one was built)
    const slack = new Map();
    const slid = ripplesLoop('o33', () => 'waves', { later: (key, fn, budget) => { slack.set(key, { fn, budget }); return () => slack.delete(key); }, cancelLater: (key) => slack.delete(key) });
    try {
      // (a slack turn, as the page's scheduler runs one: a task that says it has more is run again in the next)
      const L = slid.loop, turn = () => {
        const e = slack.get('fluid.domain');
        if (!e) return false;
        slack.delete('fluid.domain');
        if (e.fn(e.budget) === true && !slack.has('fluid.domain')) slack.set('fluid.domain', e);
        return true;
      };
      setFlags({ 'fluid.deferSliderDomain': true, 'fluid.sliderDomainSlack': true });
      L.applyOnLoad();
      for (let i = 0; i < 4; i++) L.stepAndRender(1 / 60);
      const cid = cutsOf(slid.state.m)[0].id, before = L.getDomain(), oldPic = L.captureOldPicToDom();
      setLen(slid.state.m, cid, cutsOf(slid.state.m)[0].len * 1.15, true); refresh(slid.state.m);
      L.ensureDomain(true, oldPic);
      assert.ok(L.getDomain() === before && turn() && L.getDomain() === before && turn() && L.getDomain() === before, 'a slider: the new piece and its set are made in two slack turns');
      L.feedJets(0.15);
      const was = L.apiSlice().waves();
      assert.ok(turn() && L.getDomain() !== before, 'and put up in the third');
      const now = L.apiSlice().waves();
      assert.ok(Math.abs(now.t / now.loop - was.t / was.loop) < 1e-9, `the new set goes on from the old one's part of the loop as it stands (${now.t / now.loop} against ${was.t / was.loop})`);
    } finally {
      slid.restore();
      resetFlags();
    }
    // under the Jets: the fluid's engine is up, it is tuned, stepped and laid in, the stage says so, and a new set keeps its
    // jets as they were (each one's life so far)
    programme.now = 'jets';
    r.state.m = makeModel(parseSignature('3333'));
    loop.applyOnPrintChange('jets', true); loop.ensureDomain(true); loop.syncUI();
    assert.deepEqual([ripples().gl.active, stage.programme], loop.isAwaited() ? [true, 'waves'] : [false, 'jets'], 'the Ripples stand until the Jets have a picture');
    pictured(loop);
    assert.ok(!loop.isWaves() && loop.gl.isActive() === true && ripples().gl.active === false, 'the Jets: the fluid\'s engine is up, the Ripples\' renderer is not');
    assert.equal(stage.programme, 'jets');
    n.told = 0; n.stepped = 0;
    loop.jetsStep(1, 0.05);
    const lives = new Map(loop.jetsState().jets.map((j) => [j.name, j.live]));
    assert.ok(n.stepped === 1 && [...lives.values()].some((v) => v > 0 && v < 1), 'the Jets: the fluid is stepped, and the jets are coming up');
    loop.jetsTune({ engine: { viscosity: 0.4 } });
    assert.ok(n.told >= 1, 'and tuned');
    for (const j of loop.jetsState().jets) assert.equal(j.live, lives.get(j.name), `the jet ${j.name} goes on as it was`);
    r.state.print = 'fluid'; loop.applyOnPrintChange('fluid', true); loop.syncUI();
    assert.equal(stage.programme, '', 'another print: no programme');
  } finally {
    Object.assign(WAVE_TUNE, tuneWas);
    engineBack();
    r.restore();
    resetFlags();
  }
  // ... or neither: under a print that is neither the Jets nor the Fluid, at load and on leaving the Jets or the Ripples
  // for it, neither engine is up (the page sets its print first, then tells the loop, page-ui-input.js)
  const page = { programme: 'jets' };
  const o = ripplesLoop('3333', () => page.programme), neither = (what) => {
    assert.ok(o.loop.gl.isActive() === false && o.loop.apiSlice().waves().gl.active === false, `${what}: neither engine is up (the fluid's ${o.loop.gl.isActive()}, the Ripples' ${o.loop.apiSlice().waves().gl.active})`);
  };
  try {
    resetFlags();
    o.state.print = 'chain';
    o.loop.applyOnLoad();
    neither('another print at load');
    o.state.print = 'jets';
    o.loop.applyOnPrintChange('jets', false); pictured(o.loop);
    assert.ok(o.loop.gl.isActive() === true && o.loop.apiSlice().waves().gl.active === false, 'the Jets: the fluid\'s engine is up');
    o.state.print = 'chain';
    o.loop.applyOnPrintChange('chain', true);
    neither('the Jets left for another print');
    page.programme = 'waves'; o.state.print = 'jets';
    o.loop.applyOnPrintChange('jets', false); pictured(o.loop);
    assert.ok(o.loop.gl.isActive() === false && o.loop.apiSlice().waves().gl.active === true, 'the Ripples: their renderer is up');
    page.programme = 'jets'; o.state.print = 'chain';
    o.loop.applyOnPrintChange('chain', true);
    neither('the Ripples left for another print');
  } finally {
    engineBack();
    o.restore();
    resetFlags();
  }
  // ... and on a surface the fluid has no piece of (23: no geometry it knows), neither; the next piece puts the
  // programme's engine up again, the other not: it is shown as the piece is made, before the piece's set is (ensureDomain)
  for (const [now, what] of [['waves', 'the Ripples'], ['jets', 'the Jets']]) {
    const g = ripplesLoop('3333', () => now), shown = () => ({ fluid: g.loop.gl.isActive(), ripples: g.loop.apiSlice().waves().gl.active });
    try {
      resetFlags();
      g.loop.applyOnLoad();
      g.state.m = makeModel(parseSignature('23'));
      g.loop.ensureDomain(true);
      let s = shown();
      assert.ok(!g.loop.getDomain() && !s.fluid && !s.ripples, `${what} on 23: no piece, and neither engine is up (${JSON.stringify(s)})`);
      g.state.m = makeModel(parseSignature('237'));
      g.loop.ensureDomain(true);
      for (let i = 0; i < 3; i++) g.loop.stepAndRender(1 / 60);
      s = shown();
      assert.ok(g.loop.getDomain() && s.fluid === (now === 'jets') && s.ripples === (now === 'waves'), `${what}, 237 after 23: its engine is up again, the other not (${JSON.stringify(s)})`);
    } finally {
      engineBack();
      g.restore();
      resetFlags();
    }
  }
}

/**
 * The fragment shaders the Ripples' renderer hands to WebGL, by geometry (`{ H, E, S }`, each `{ main, blur }`), as
 * the card is given them. The renderer is made on a stand-in context that writes down every source; it offers no
 * parallel compile, so nothing is staged and prewarm(kind) builds that geometry's programs there and then, its blur
 * among them.
 */
function builtShaders() {
  const sources = [], names = new Map(), known = {
    getExtension: () => null, shaderSource: (sh, src) => { sources.push(String(src)); },
    getProgramParameter: (p, what) => (what === gl.ACTIVE_UNIFORMS ? 0 : true),
  };
  const gl = new Proxy(known, {
    get(t, k) {
      if (k in t || typeof k !== 'string') return t[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) { if (!names.has(k)) names.set(k, 0x4000 + names.size); return names.get(k); }
      return k.startsWith('create') ? () => ({}) : () => {};
    },
  });
  const before = globalThis.document;
  globalThis.document = { createElement: () => ({ style: {}, setAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null) }) };
  try {
    const w = createWavesGL({ parentElement: { insertBefore() {} } }), out = {};
    assert.ok(w.setVisible(true), 'the renderer takes the stand-in context');
    for (const kind of ['H', 'E', 'S']) {
      const from = sources.length;
      assert.ok(w.prewarm(kind), `${kind}: prewarmed`);
      const frags = sources.slice(from).filter((s) => /\bout vec4 o;/.test(s));
      const blur = frags.filter((s) => s.includes('uniform sampler2D uShutTex;'));
      const main = frags.filter((s) => !s.includes('uniform sampler2D uShutTex;'));
      assert.equal(blur.length, 1, `${kind}: one blur shader`);
      assert.equal(main.length, 1, `${kind}: one shader of the rings`);
      out[kind] = { main: main[0], blur: blur[0] };
    }
    return out;
  } finally {
    if (before === undefined) delete globalThis.document; else globalThis.document = before;
  }
}

test('saved links still open Ripples, the fluid\'s loop runs it as a programme with a renderer of its own, and an address names it', () => {
  const js = pageSrc() + '\n' + uiSrc(), html = read('src/page.template.html'), css = read('src/page.css'), gl = ['waves-gl', 'pixel-print', 'pixel-place', 'pixel-shutter'].map((f) => read(`src/${f}.js`)).join('\n');
  assert.ok(PRINTS.includes('waves'), 'a print of the page');
  assert.doesNotMatch(html, /data-print="waves"/, 'Ripples is available only through an explicit selection');
  assert.ok(enginePrint('waves') === 'jets' && jetsLike('waves') && isFlow('waves'), 'it has the Jets\' place on the page');
  assert.ok(js.includes('getProgramme: () => programmeOf(print.kind),') && programmeOf('waves') === 'waves' && programmeOf('jets') === 'jets');
  ripplesInTheLoop();
  assert.ok(css.includes('.stage:not([data-programme="waves"]) > .waves-gl, .stage:not([data-print="jets"]) > .waves-gl { visibility: hidden; pointer-events: none; }') && css.includes('.stage[data-programme="waves"] > .fluid-gl { visibility: hidden; pointer-events: none; }'), 'and the other canvas is out of sight');
  assert.ok(gl.includes("css: 'waves-gl'") && gl.includes('overlayCanvas.parentElement.insertBefore(canvas, overlayCanvas)'), 'its canvas stands under the page\'s marks');
  // (the shader has room for as many copies as waves.js may hand it)
  assert.ok(gl.includes('vec4 uSrcA[${WAVE_ROOM}];') && gl.includes('for (int i = 0; i < ${WAVE_ROOM}; i++)') && WAVE_TUNE.most <= WAVE_ROOM);

  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', print: { kind: 'waves', theta: [0, 0, 0, 0] }, marksOn: true, marksDefault: true,
    jetsLook: 'glow', jetsViscosity: 0.25, jetsMultiscale: true, waveInks: 'kind', patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const a = fullAddress(base);
  assert.match(a, /(^|&)print=waves(&|$)/, a);
  assert.doesNotMatch(a, /(^|&)(visc|multi|jets|inks)=/, 'and nothing of the Jets\' settings, nor of its own while it is as it opens');
  const opts = { prints: ['jets', 'chain', 'waves'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
  const look = lookOf('#' + a, m, opts);
  assert.equal(look.named, true); assert.equal(look.print, 'waves'); assert.equal(look.inks, null);
  const own = fullAddress({ ...base, waveInks: 'own' });
  assert.match(own, /(^|&)inks=own(&|$)/, own);
  assert.equal(lookOf('#' + own, m, opts).inks, 'own');
  assert.doesNotMatch(fullAddress({ ...base, waveInks: 'own', print: { kind: 'jets', theta: [0, 0, 0, 0] } }), /inks=/, 'said under the Ripples alone');

  // Blur shaders must mask by base.a, preserve alpha, and compute UHP with uhp.y (not uUhp.y)
  // (the three are built from one skeleton: so it is the built shaders that are read, each as the card is given it)
  const still = { uShutTex: () => [9 / 255, 17 / 255, 40 / 255, 1], ...evenTaps(9), uSize: [800, 600], uInvPxScale: [1, 1], uCenter: [400, 300], uRpx: 280, uUhp: [500, 200, 1, 0], uScaleE: 120, uSphereScale: 280,
    uPrevVi0: [1, 0, 0, 0], uPrevVi1: [0, 1, 0, 0], uPrevFromNow: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
  for (const [kind, { blur }] of Object.entries(builtShaders())) {
    assert.equal((blur.match(/if \(base\.a <= 0\.002\) discard;/g) || []).length, 1, `all 3 blur shaders discard transparent background pixels (${kind})`);
    assert.equal((blur.match(/o = vec4\(acc \* base\.a, base\.a\);/g) || []).length, 1, `all 3 blur shaders preserve disc/globe alpha (${kind})`);
    // (one pair goes into light and out of it since Thu 24 Dec 2026, d82d3f70: with the plain power that this test then asked for by its text, dark water went from 9 of 255 to 16 as a hand began to move it)
    shader(blur).run({ ...still, gl_FragCoord: [430.5, 320.5, 0, 1] }).o.forEach((v, i) => near(v, still.uShutTex()[i], 1e-4, `${kind}: a ground of one tone comes out of the shutter as it went in`));
  }
  assert.doesNotMatch(gl, /2\.0 \* uUhp\.y/, 'UHP blur shader uses uhp.y instead of uUhp.y');
  assert.ok(WAVE_TUNE.level.S <= 0.11, `spherical ripple wavelength is fine (${WAVE_TUNE.level.S})`);
  for (const sig of ['*432', '532', '2*2']) {
    const { set } = setOf(sig);
    assert.ok(set.gap < 0.032 && set.sites[0].reach <= 0.72 + 1e-9, `${sig}: fine spherical ripple gap=${set.gap} reach=${set.sites[0].reach}`);
  }
  // The shutter is one frame's real way, looked back along (Sat 12 Dec 2026; until then two passes of the whole
  // step each made a tent over two steps whose moments bunched, and the taps took what was still to come: the
  // measure, tools/perf/motion-naturalness.mjs, put the smear a frame ahead of the picture). Its two passes lay
  // n1 * n2 moments at equal distances over the one step. (Of a fast step they go on over the one before, since Thu
  // 31 Dec 2026: pixel-soft-end.test.js.) It prewarms shaders, pools FBOs, and exposes blurInfo/stats.
  assert.ok(gl.includes('const tentT = Number.isFinite(shut.exposed) ? shut.exposed : (shut.open > 1.25 ? 0.5 * shut.open : shut.open);'), 'the exposure is the part of the step the loop names, else half of an open over 1.25');
  {
    // the moments the two passes make together, as they are laid (momentsOf: open * (j + 0.5) / taps in each)
    for (const [px, isSlow] of [[8, false], [20, false], [40, false], [70, false], [100, false], [20, true], [40, true], [100, true]]) {
      const T = 1, { n1, n2, passes: [first, second] } = pixelPasses(px, T, NO_END, { isSlow }), open1 = first.open, open2 = second.open, at = [];
      assert.deepEqual([first.taps, second.taps, n2, open1], [n1, n2, n1 + 1, T], `${px} px: the two passes lay their moments evenly over the whole of one step`);
      for (let j = 0; j < n1; j++) for (let k = 0; k < n2; k++) at.push(open1 * (j + 0.5) / n1 + open2 * (k + 0.5) / n2);
      at.sort((a, b) => a - b);
      const pitch = T / (n1 * n2);
      for (let i = 1; i < at.length; i++) assert.ok(Math.abs(at[i] - at[i - 1] - pitch) < 1e-9, `n1=${n1}: moment ${i} stands a pitch from the one before`);
      // the frame before lays the same moments a step further back: its first comes one pitch after this frame's last
      assert.ok(Math.abs((at[0] + T) - at[at.length - 1] - pitch) < 1e-9, `n1=${n1}: no gap and no overlap between two frames`);
      assert.ok(at[0] > 0 && at[at.length - 1] < T + 0.5 * T / n1 + 1e-9, `n1=${n1}: nothing ahead of the picture, and the lag is half a pitch of the first pass`);
    }
  }
  assert.ok(gl.includes('stageProgramSpec') && gl.includes('shutPool') && gl.includes('shutTmpPool'), 'prewarms blur shaders and pools FBOs');
  assert.ok(gl.includes('blurInfo:') && gl.includes('shutTaps:') && gl.includes('fboPasses:') && gl.includes('compiles:'), 'reports shutter and compile telemetry');
  assert.ok((gl.match(/uSphereChart == 3/g) || []).length >= 3 && (gl.match(/uSphereChart == 4/g) || []).length >= 3, 'waves-gl FS_S and BLUR_S handle projdisc (3) and lambert (4)');
  assert.ok(gl.includes('vec3 pa = ps.z < 0.0 ? -ps : ps;'), 'waves-gl BLUR_S uses antipodal wrap for projective disc');
  assert.ok(gl.includes('Gs.chartId === PROJDISC_ID || Gs.chartId === LAMBERT_ID ? 0.5 * Gs.Rpx : Gs.S'), 'waves-gl travelPx uses 0.5 * Rpx origin scale for projdisc & lambert');
});

test('the taps walk the step from before to now, behind the picture, on all three geometries: what stood at a place a frame ago is looked for where it stands now', () => {
  // (it was read in the renderer's text until Sun 27 Dec 2026. Until Sat 12 Dec the step was told the other way round, and the smear lay a frame ahead of the picture)
  const W = 800, H = 600, flat = (a, x, y) => [Math.cos(a), -Math.sin(a), x, Math.sin(a), Math.cos(a), y, 0, 0, 1], turned = (a, b) => mul([Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)], rot(b));
  /** The place of the picture that shows a point of the surface, in a pose. (On the planes the pose takes the picture to the surface, on the ball the surface to the picture.) */
  const seen = { H: (M, p) => apply(inv(M), p), E: (V, [x, y]) => { const u = x - V[2], v = y - V[5]; return [V[0] * u + V[3] * v, V[1] * u + V[4] * v, 1]; }, S: apply };
  for (const [sig, name, then, now, point, view] of [
    ['3333', 'M', mul(rot(0.3), tx(0.4)), mul(rot(0.34), tx(0.46)), [0.3, -0.2, Math.hypot(1, 0.3, 0.2)], { chart: 'disc', geom: chartGeom('disc', W, H) }],
    ['442', 'Vi', flat(0.2, 0.5, -0.3), flat(0.26, 0.58, -0.35), [0.7, 0.4, 1], { chart: 'plane', cx: 400, cy: 300, Rpx: 280, scaleE: 120 }],
    ['532', 'view', turned(0.4, 0.1), turned(0.47, 0.15), [0.48, 0.6, 0.64], { chart: 'globe', sphereGeom: { chartId: 0, cx: 400, cy: 300, Rpx: 280, S: 280, ox: 0, oy: 0 } }],
  ]) {
    const { m, d, set } = setOf(sig), gl = createProxyMockGl(), told = {}, { overlayCanvas, restore } = mountCanvas(gl);
    gl.uniformMatrix3fv = (at, _turned, v) => { told[at?.name] = Array.from(v); };
    gl.uniform4f = (at, ...v) => { told[at?.name] = v; };
    try {
      const w = createWavesGL(overlayCanvas);
      w.setVisible(true);
      assert.equal(w.render({ W, H, dpr: 1, dark: true, set, domain: d, picToDom: { kind: m.kind, [name]: now }, view, tier: 0, shut: { open: 1, exposed: 1, taps: 16, before: { [name]: then } } }), true, sig);
    } finally { restore(); }
    // (a matrix goes to the card by its columns)
    const by = told.uPrevFromNow, step = m.kind === 'E' ? [...told.uPrevVi0.slice(0, 3), ...told.uPrevVi1.slice(0, 3), 0, 0, 1] : [0, 1, 2].flatMap((r) => [by[r], by[r + 3], by[r + 6]]);
    const found = apply(step, seen[m.kind](then, point)), stands = seen[m.kind](now, point);
    found.forEach((v, i) => near(v, stands[i], 1e-6, `${sig}: where it stands now, ${'xyz'[i]}`));
  }
});

// The step over a wall of the hyperbolic ground is the fluid's own text (fluid-shaders-common.js overWallXYGLSL), in
// the shader the card is handed, character for character (sw-33). The search for the wall and the screen's map are
// not the same text as the fluid's, and stay the Ripples' own (the head of src/waves-gl.js says why).
test('the Ripples\' hyperbolic shader steps over a wall with the fluid\'s own text', () => {
  const { H } = builtShaders();
  assert.equal((H.main.match(/\nvec3 overWall\(/g) || []).length, 1, 'one step over a wall');
  assert.equal(H.main.split(overWallXYGLSL('overWall')).length - 1, 1, 'and it is the fluid\'s overWallXYGLSL, character for character');
});
