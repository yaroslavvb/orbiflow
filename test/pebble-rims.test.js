// pebble-rims.test.js: every pebble has its own rim (chain-gl-ribbons.js, drawRibbonsLayer).
// His notes of Fri 11 Dec 2026: 22:04, "the outline of the thing just appears and disappears"; 10:14, "I'm scrolling
// Pebbles at 632, and I … have some jerks". A pebble's fill and its rim go up to the card by one buffer, and the list
// of the copies with a fill is longer than the list with a rim wherever a pebble stands at the picture's edge. The rims
// were laid out first and drawn last, by what the fills had left in the buffer.

import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel, parseSignature, featuresOf } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { CHARTS, chartGeom } from '../src/chart.js';
import { drawRibbonsLayer } from '../src/chain-gl-ribbons.js';
import { parseHexRgb } from '../src/gl-math.js';

/** A card that remembers: its buffers, and by which copies each band and each fill is drawn. */
function card() {
  const bufs = new Map(), drawn = [];
  let bound = null, prog = null, inst = null;
  const comma = { prog: { id: 'fill' }, u: {} }, ribbon = { prog: { id: 'band' }, u: {} };
  const gl = {
    ARRAY_BUFFER: 1, TRIANGLES: 4, TRIANGLE_STRIP: 5, DYNAMIC_DRAW: 2,
    bindBuffer(_t, b) { bound = b; },
    bufferData(_t, d) { if (typeof d !== 'number') bufs.set(bound, Float32Array.from(d)); },
    bufferSubData(_t, off, d, from = 0, n = d.length) {
      const had = bufs.get(bound) || new Float32Array(0), part = d.subarray(from, from + (n || d.length)), need = off / 4 + part.length;
      const to = had.length >= need ? had : new Float32Array(need); if (to !== had) to.set(had); to.set(part, off / 4); bufs.set(bound, to);
    },
    useProgram(p) { prog = p.id; }, bindVertexArray() {}, uniform1f() {}, uniform2f() {}, uniform3f() {}, uniform4f() {},
    drawArraysInstanced(_m, _f, _c, n) { const b = bufs.get(inst.vbo), at = inst.off / 4; drawn.push({ prog, poly: inst.slot.poly, copies: Array.from(b.subarray(at, at + 9 * n)).map((v) => v.toFixed(4)) }); },
  };
  const vbo = { a: {}, b: {}, c: {}, d: {} };
  const ctx = {
    gl, commaP: comma, ribbonP: ribbon, dotP: ribbon, instVbo: vbo.a, loInstVbo: vbo.b, midInstVbo: vbo.c, tinyInstVbo: vbo.d,
    instBuf: new Float32Array(9), loInstBuf: new Float32Array(9), midInstBuf: new Float32Array(9), tinyInstBuf: new Float32Array(9),
    _strandCounts: {}, ensureInstCap(n) { for (const k of ['instBuf', 'loInstBuf', 'midInstBuf', 'tinyInstBuf']) if (this[k].length < 9 * n) this[k] = new Float32Array(9 * n); },
    setChartUniforms() {}, bindCommaInstAttrib(slot, b, off) { inst = { slot, vbo: b, off }; }, bindInstAttrib(slot, b, off) { inst = { slot, vbo: b, off }; },
    ribbonWmax: (poly, z) => (poly.wmax || 11) * z, strandWmaxPad: (poly, z) => (poly.wmax || 11) * z,
    entryOf(poly, isEuclid) {
      if (isEuclid) return { maxExtent: Math.max(...poly.map((p) => Math.hypot(p[0], p[1]))) };
      const maxR = Math.acosh(Math.max(1, ...poly.map((p) => p[2]))), m = Math.exp(maxR);
      return { maxR, maxScaleMul: m, sinhMaxR: Math.sinh(maxR), expNegMaxR: 1 / m, maxExtent: 2 * Math.cosh(maxR) };
    },
    getFillPolyEntry(poly, e) { return { ...this.entryOf(poly, e), slot: { vertCount: 12, poly } }; },
    getPolyEntry(poly, e) { return { ...this.entryOf(poly, e), collapsed: false, tiny: null, mid: null, lo: { vertCount: 12, poly }, hi: { vertCount: 24, poly }, hiFactor: 1 }; },
  };
  return { ctx, drawn };
}

const W = 798, H = 717;
function paint(m, collar, sc, { chart = 'disc', zoom = 1, at = [0, 0], selected = false } = {}) {
  const isEuclid = m.kind === 'E', { ctx, drawn } = card(), feats = featuresOf(m), n = collar.length;
  const G = isEuclid ? { chartId: 0, cx: W / 2 + at[0], cy: H / 2 + at[1], Rpx: 340 * zoom } : chartGeom(chart, W, H, 0, zoom);
  const byF = Array.from({ length: n }, () => []);
  for (const c of sc.cones) if (c.f < n) byF[c.f].push(c);
  drawRibbonsLayer(ctx, {
    collar, n, byF, rimByF: null, isEuclid, isDisc: !isEuclid && G.chartId === 0, isUhp: !isEuclid && G.chartId === 1, isKlein: !isEuclid && G.chartId === 2,
    lod: 0, useBlur: false, useCull: true, colors: feats.map((x) => x.color), sharpLinear: false, edgeRgb: parseHexRgb('#1d1d24'),
    selC: new Set(selected ? collar.map((_, i) => i) : []), hiCol: [1, 0.8, 0, 0.95], W, H, G, chartRpx: 100, fboDpr: 1, scaleE: 110 * zoom, pen: 1, zWmax: 1, ribbon: 0.075, levelGap: 0, sceneR: 5,
  });
  return drawn;
}
/** The same print with its fills left out: what each rim is to be drawn by. */
const rimsAlone = (collar) => collar.map((c) => { if (!c) return c; const r = c.filter((p) => (p.look || 'mail') !== 'fill'); return Object.assign(r, { strands: c.strands, reach: c.reach, flipColor: c.flipColor, cosetColors: c.cosetColors, outlineOnly: c.outlineOnly }); });
const bands = (drawn) => drawn.filter((d) => d.prog === 'band');

test('a pebble\'s rim is drawn by the rim\'s own copies, wherever the picture stands and whatever is chosen', () => {
  let looked = 0, unlike = 0;
  const same = (m, sc, o, what) => {
    const feats = featuresOf(m), print = printOf(m, m.kind === 'H' ? {} : null, 'pebbles'), collar = Array.isArray(print) ? print : feats.map((x) => print[x.key]);
    assert.ok(collar.some((c) => c && c.strands), `${what}: it has pebbles`);
    const all = paint(m, collar, sc, o), want = bands(paint(m, rimsAlone(collar), sc, o)), got = bands(all);
    assert.equal(got.length, want.length, `${what}: as many rims`);
    for (let i = 0; i < got.length; i++) assert.deepEqual(got[i].copies, want[i].copies, `${what}: rim ${i} stands at its own pebbles`);
    looked++;
    const fills = all.filter((d) => d.prog === 'fill').reduce((s, d) => s + d.copies.length, 0); if (fills !== got.reduce((s, d) => s + d.copies.length, 0)) unlike++;
  };
  for (const sig of ['o', '2222', '333', '442', '632', '*442', '*632', '3*3', '2*22', '4*2', '22x']) {
    const m = makeModel(parseSignature(sig)), sc = scene(m, 9);
    for (const zoom of [0.47, 1, 2.5]) for (const x of [0, 17, 41, 66]) same(m, sc, { zoom, at: [x, x / 2] }, `${sig} at zoom ${zoom}, moved by ${x}`);
    same(m, sc, { zoom: 0.47, at: [17, 5], selected: true }, `${sig}, chosen`);
  }
  for (const sig of ['237', '*2345', '2345', '23oo', '*237', 'oo', '222i']) {
    const m = makeModel(parseSignature(sig)), sc = scene(m, 5.2);
    for (const chart of CHARTS) for (const zoom of [1, 1.7, 2.5]) same(m, sc, { chart, zoom }, `${sig} in the ${chart} at zoom ${zoom}`);
  }
  assert.ok(looked > 150 && unlike > 60, `the two lists differ in many of the pictures looked at (${unlike} of ${looked})`);
});
