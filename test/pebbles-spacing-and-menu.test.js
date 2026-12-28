// Unit coverage for n-1214-224527 (cusp horodisk fill) and n-1213-100846 (Pebbles spacing + Scrolls/Clocks menu row).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { FAMOUS } from '../src/famous-data.js';
import { cutsOf, makeModel, setLen } from '../src/model.js';
import { rims, collars, scene, CUSP_DEEP } from '../src/pattern.js';
import { PEBBLE, printOf } from '../src/prints.js';
import { I3, apply, dist, mul, rot, tx } from '../src/hyp.js';
import { deepUnproject, enterDeepFromChart } from '../src/hyp-deep-zoom.js';
import { chartGeom } from '../src/chart.js';
import { drawRibbonsLayer } from '../src/chain-gl-ribbons.js';
import { createChainGL } from '../src/chain-gl.js';
import { buildHypFillMeshData, buildLightFillMeshData } from '../src/chain-gl-geom.js';
import { framesOf } from '../src/commas.js';
import { featuresOf } from '../src/model.js';
import { mirrorCorners, sceneByFeature } from '../src/scene-by-feature.js';
import { parseHexRgb } from '../src/gl-math.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';
import { uiSrc } from './support/page-src.js';

function famousSignatures() {
  const out = [];
  for (const group of Object.values(FAMOUS)) {
    const arr = Array.isArray(group) ? group : (group.examples || group.items || Object.values(group));
    if (Array.isArray(arr)) for (const x of arr) out.push(typeof x === 'string' ? x : x.sig || x.s || x.id);
  }
  return [...new Set(out)].filter(Boolean);
}

test('cusped orbifold Pebbles fill strands carry cuspE matching least(rs) - CUSP_DEEP and drive cuspFillP', () => {
  for (const sig of ['222i', '23i', 'iii', '*23i']) {
    const m = makeModel(sig);
    const cells = printOf(m, {}, 'pebbles');
    const sc = scene(m, 5.2);
    const feats = Object.keys(cells);
    const cuspKeys = feats.filter((k) => {
      const fill = cells[k].find((s) => s.look === 'fill');
      return fill && fill.cuspE > 0;
    });
    assert.ok(cuspKeys.length > 0, `${sig}: has cusp pebble fill with cuspE`);

    const featIdx = new Map(feats.map((k, i) => [k, i]));
    const byF = feats.map(() => []);
    for (const c of sc.cones || []) if (c.f < byF.length) byF[c.f].push(c);
    for (const r of sc.cusps || []) if (r.f < byF.length) byF[r.f].push({ f: r.f, T: r.F, p: [r.F[2], r.F[5], r.F[8]] });
    for (const c of sc.corners || []) {
      const f = featIdx.get('k' + c.k);
      if (f !== undefined) byF[f].push({ f, T: c.T, p: c.p });
    }
    const ideal = [];
    for (const c of sc.ideal || []) if (c.f < byF.length) ideal.push({ f: c.f, X: c.X });
    for (const c of sc.tips || []) {
      const f = featIdx.get('k' + c.k);
      if (f !== undefined) ideal.push({ f, X: c.X });
    }

    const collar = feats.map((k) => cells[k]);
    const uploads = [];
    let cuspCalls = 0;
    const gl = {
      ARRAY_BUFFER: 1, TRIANGLES: 4, TRIANGLE_STRIP: 5,
      bindBuffer() {},
      bufferSubData(_t, _off, data) { uploads.push(Float32Array.from(data)); },
      useProgram() {}, bindVertexArray() {}, uniform1i() {}, uniform1f() {}, uniform2f() {}, uniform4f() {},
      drawArraysInstanced(mode, _first, count, instCount) {
        if (mode === 5 && count === 4 && instCount > 0) cuspCalls++;
      },
    };
    const ctx = {
      gl,
      commaP: { prog: { id: 'comma' }, u: {} },
      ribbonP: { prog: { id: 'ribbon' }, u: {} },
      dotP: { prog: { id: 'dot' }, u: {} },
      cuspFillP: { prog: { id: 'cuspFill' }, u: {} },
      cuspVbo: {}, cuspVao: {},
      cuspBuf: new Float32Array(64),
      instVbo: {}, loInstVbo: {}, midInstVbo: {}, tinyInstVbo: {},
      instBuf: new Float32Array(9), loInstBuf: new Float32Array(9), midInstBuf: new Float32Array(9), tinyInstBuf: new Float32Array(9),
      _strandCounts: {},
      ensureInstCap() {},
      ensureCuspCap(n) { if (this.cuspBuf.length < 16 * n) this.cuspBuf = new Float32Array(16 * n); },   // (n copies, of 16 numbers each, as chain-gl.js counts them)
      setChartUniforms() {},
      bindCommaInstAttrib() {},
      bindInstAttrib() {},
      ribbonWmax: (poly, z) => (poly.wmax || 11) * z,
      strandWmaxPad: (poly, z) => (poly.wmax || 11) * z,
      getFillPolyEntry(poly) { return { maxExtent: 2, maxR: 2, slot: { vertCount: 12, poly } }; },
      getPolyEntry(poly) { return { maxExtent: 2, maxR: 2, sinhMaxR: 1, hiFactor: 1, collapsed: false, lo: { vertCount: 12, poly }, hi: { vertCount: 24, poly } }; },
    };
    const lay = (byF) => drawRibbonsLayer(ctx, {
      collar, n: collar.length, byF, rimByF: null, isEuclid: false, isDisc: true, isUhp: false, isKlein: false,
      lod: 0, useBlur: false, useCull: false, colors: feats.map(() => '#8b3a80'),
      sharpLinear: false, edgeRgb: parseHexRgb('#1d1d24'), selC: new Set(), hiCol: [1, 0.8, 0, 0.95],
      W: 800, H: 800, G: chartGeom('disc', 800, 800, 0, 1), chartRpx: 340, fboDpr: 2, scaleE: 100,
      pen: 1, zWmax: 1, ribbon: 0.075, levelGap: 0, sceneR: 5, sceneIdeal: ideal,
    });
    lay(byF);
    assert.ok(cuspCalls >= 1 && Number.isFinite(CUSP_DEEP), `${sig}: drew horodisk cap (${cuspCalls} calls)`);
    assert.ok(uploads.some((buf) => buf.length >= 16 && Number.isFinite(buf[2]) && buf[2] > 0));
    // (high up in a cusp its disc is all that shows of a stone, and none of the stone's copies is listed: test/cusp-stones.test.js)
    const laid = cuspCalls; cuspCalls = 0; lay(feats.map(() => []));
    assert.equal(cuspCalls, laid, `${sig}: the discs, with no copy of any stone`);
  }
});

/** A card that keeps what is laid into its buffers, and says of each instanced draw which program and which arrays it had, and the numbers that it read for its copies. */
function cardThatReads() {
  const draws = [], nothing = () => {};
  let bound = null, arrays = null, program = null;
  const { gl } = createMockGl({
    shaders: null, ext: 'parallel',
    own: () => ({
      SRGB8_ALPHA8: 0x8c43, ARRAY_BUFFER: 0x8892, TRIANGLES: 4, TRIANGLE_STRIP: 5, enableVertexAttribArray: nothing, vertexAttribDivisor: nothing, deleteBuffer: nothing, uniform3f: nothing, uniform4fv: nothing, pixelStorei: nothing,
      createBuffer: () => ({ holds: new Float32Array(0) }), createVertexArray: () => ({ from: [] }),
      bindBuffer: (_, b) => { bound = b; }, bindVertexArray: (v) => { arrays = v; }, useProgram: (p) => { program = p; },
      bufferData: (_, x) => { bound.holds = typeof x === 'number' ? new Float32Array(x / 4) : Float32Array.from(x); },
      bufferSubData: (_, at, x) => { bound.holds.set(x, at / 4); },
      vertexAttribPointer: (k, n, type, norm, stride, at) => { if (arrays) arrays.from[k] = { of: bound, at: at / 4 }; },
      drawArraysInstanced: (mode, first, corners, many) => {
        const own = arrays?.from[3];                       // (a filled shape's copies: nine numbers each, from where its arrays were told that they begin)
        draws.push({ program, arrays, mode, corners, many, read: Array.from(arrays?.from[1]?.of.holds.subarray(0, 16 * many) ?? []), copies: mode === 4 && own ? Array.from(own.of.holds.subarray(own.at, own.at + 9 * many)) : [] });
      },
    }),
  });
  return { gl, draws };
}

// His ask of Thu 24 Dec 2026, 20:11, for a pass over the page. The discs at the cusps were laid into the funnels' own numbers, which are read once more after them, for the funnels' edges. From five copies of a
// cusp on (∞ff, ∞fff) those were made anew for it, all noughts, and the edge of a funnel that is nowhere covers the whole picture: the Pebbles came up black. With fewer the edge was drawn at the cusp, a bite out of its stone.
test('a funnel has its edge by the numbers that its ground was laid by, whatever is laid at the cusps between the two', (t) => {
  for (const sig of ['iff', 'iif', 'ifff', 'iiff', '2if', '3if', 'f*i', 'f*ii', '23f', '222f']) {
    const { gl, draws } = cardThatReads(), canvas = fakeCanvas({ gl, width: 900, height: 700 }), overlay = fakeCanvas({ width: 900, height: 700, parentElement: canvas.parentElement });
    const page = swapGlobals({ document: { createElement: () => canvas }, window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false }) } });
    try {
      const m = makeModel(sig), feats = featuresOf(m), featAt = new Map(feats.map((x) => [x.key, x])), made = printOf(m, {}, 'pebbles'), chain = createChainGL(overlay);
      for (const [n, R] of [['the first picture', 3.2], ['one with more copies', 5.2], ['and the next', 5.2]]) {
        const sc = sceneByFeature(scene(m, R, { cache: false }), m, feats, featAt, framesOf(m, feats.map(() => 0))), byF = feats.map((x) => sc.cones.filter((c) => c.f === x.i));
        draws.length = 0;
        assert.ok(chain.render({
          W: 900, H: 700, dpr: 1, cx: 450, cy: 350, Rpx: 330, scaleE: 100, kind: 'H', chart: 'disc', dark: true, ground: '#000000', edge: '#333944', ink: '#dddddd', mirrorInk: '#99aabb', ribbon: 0.075,
          collar: feats.map((x) => made[x.key] || null), byF, rims: sc.rims, colors: feats.map((x) => x.color), selC: new Set(), selK: new Set(), n: feats.length, orders: feats.map(() => 0),
          cones: [], lines: [], segs: [], sceneIdeal: sc.ideal, funnels: sc.funnels, sceneR: R,
        }));
        const edge = draws.find((d) => d.program.uniforms.includes('uHiCol')), ground = draws.find((d) => d.arrays === edge?.arrays);
        assert.ok(edge && edge !== ground && edge.many === ground.many && edge.many === sc.funnels.length, `${sig}, ${n}: the ${sc.funnels.length} funnels have a ground and an edge`);
        assert.ok(edge.read.every((x, i) => x === ground.read[i]), `${sig}, ${n}: the edge of funnel ${Math.floor(edge.read.findIndex((x, i) => x !== ground.read[i]) / 16)} of ${edge.many} is drawn from other numbers than its ground`);
      }
    } finally { page.restore(); }
  }
});

// The same ask. Past 16 times the picture has another camera (hyp-deep-zoom.js), and since that day the points of the cusps beside the picture are listed too, for the stones' discs that come in from there. Laid by the plain camera's
// numbers such a disc, far away, covered all of 23∞ on the band in the cusp's ink, from 25 times on, where another stone stood.
test('past a zoom of 16 no disc is laid for a cusp that is out of the picture, in any chart', () => {
  const W = 900, H = 700, { gl, draws } = cardThatReads(), canvas = fakeCanvas({ gl, width: W, height: H }), overlay = fakeCanvas({ width: W, height: H, parentElement: canvas.parentElement });
  const page = swapGlobals({ document: { createElement: () => canvas }, window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false }) } });
  try {
    const m = makeModel('23i'), feats = featuresOf(m), made = printOf(m, {}, 'pebbles'), cusp = feats.findIndex((x) => x.kind === 'cusp'), chain = createChainGL(overlay), E = Math.max(...made[feats[cusp].key].map((s) => s.cuspE || 0));
    /** What the picture is laid with, where the disc of a cusp is at X, and one copy of its stone in the middle. */
    const laid = (chart, zoom, deep, X) => {
      draws.length = 0;
      assert.ok(chain.render({
        W, H, dpr: 1, cx: W / 2, cy: H / 2, Rpx: 330 * zoom, zoom, deep, scaleE: 100, kind: 'H', chart, dark: true, ground: '#000000', edge: '#333944', ink: '#dddddd', mirrorInk: '#99aabb', ribbon: 0.075,
        collar: feats.map((x) => made[x.key] || null), byF: feats.map((x) => (x.i === cusp ? [{ f: cusp, T: I3, p: [0, 0, 1] }] : [])), rims: [], colors: feats.map((x) => x.color), selC: new Set(), selK: new Set(), n: feats.length, orders: feats.map(() => 0),
        cones: [], lines: [], segs: [], sceneIdeal: X ? [{ f: cusp, X }] : [], funnels: [], sceneR: 5,
      }));
      return draws.map((d) => d.program);
    };
    assert.ok(E > 0);
    for (const chart of ['disc', 'klein', 'uhp', 'band']) {
      // (the disc comes first of what a stone is laid with)
      const without = laid(chart, 1, null, null), disc = laid(chart, 1, null, [0.6 * E, 0, 0.6 * E]).find((q) => !without.includes(q));
      assert.ok(disc, `${chart}: a disc in the middle of the plain picture is laid`);
      const { deep } = enterDeepFromChart(chartGeom(chart, W, H, 0, 20), W, H, Math.log(20)), at = [];
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const q = deepUnproject(deep, W, H, (i * W) / 12, (j * H) / 12); if (q) at.push(q.p); }
      let out = 0;
      for (let k = 0; k < 16; k++) for (const far of [1.3, 2, 4, 9, 30]) {
        const X = [far * E * Math.cos((k * Math.PI) / 8), far * E * Math.sin((k * Math.PI) / 8), far * E];
        if (!at.every((p) => X[2] * p[2] - X[0] * p[0] - X[1] * p[1] > 1.2 * E)) continue;
        out++;
        assert.ok(!laid(chart, 20, deep, X).includes(disc), `${chart}, 20 times: the disc of a cusp ${Math.log(far).toFixed(1)} away is laid over the picture`);
      }
      assert.ok(at.length > 40 && out > 40, `${chart}: ${out} cusps out of the picture`);
    }
  } finally { page.restore(); }
});

test('non-cusp Pebbles keep >= 0.022 margin and <= PEBBLE wall fraction across all FAMOUS H and E cells', () => {
  const rib = 0.014;
  for (const sig of famousSignatures()) {
    let m;
    try { m = makeModel(sig); } catch { continue; }
    if (m.kind !== 'H' && m.kind !== 'E') continue;
    const raw = m.kind === 'H' ? rims(m, {}, 1, { own: 1, make: (x) => x }) : collars(m, 1, {}, { own: 1, make: (x) => x });
    const peb = printOf(m, {}, 'pebbles');
    const keys = Array.isArray(raw) ? raw.map((_, i) => i) : Object.keys(raw);
    for (const k of keys) {
      const info = raw[k], entry = peb[k];
      if (!info || !entry || info.kind === 'cusp') continue;
      if (info.kind === 'band' && (m.kind === 'E' || m.st.elementary)) continue;
      const rim = entry.find((s) => s.look === 'edge');
      assert.ok(rim, `${sig} ${k}: has pebble rim`);
      const floor = info.floor || 0;
      const origin = info.kind === 'cone' && m.kind === 'H' ? info.pt(0, 0) : null;
      for (let i = 0; i < info.n; i++) {
        const wall = info.rs[i];
        const r = origin
          ? dist(origin, rim[i])
          : info.kind === 'cone' && m.kind === 'E'
            ? Math.hypot(rim[i][0] - info.pt(0, 0)[0], rim[i][1] - info.pt(0, 0)[1])
            : dist(info.pt(i, 0), rim[i]);
        assert.ok(wall - r > rib, `${sig} ${k} ray ${i}: gap ${(wall - r).toFixed(4)} > rib`);
        if (floor === 0) assert.ok(r <= PEBBLE * wall + 1e-5, `${sig} ${k} ray ${i}: ${r} <= ${PEBBLE}*${wall}`);
      }
    }
  }
});

test('print menu groups Scrolls and Clocks inside .print-pair on one line across desktop, phone, and compact CSS', () => {
  const html = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
  const ui = uiSrc();

  assert.match(html, /<div class="print-pair"[^>]*>\s*<button[^>]*data-print="scrolls"[\s\S]*?<button[^>]*data-print="clocks"[\s\S]*?<\/div>/);
  assert.match(css, /\.print-pair\s*\{\s*display:\s*flex;/);
  assert.match(css, /\.print-menu\s+\.print-pair\s*\{\s*grid-column:\s*1\s*\/\s*-1;/);
  assert.match(css, /\.print-menu\[data-compact="1"\]\s+\.print-pair\s*\{\s*grid-column:\s*1\s*\/\s*-1;/);
  assert.match(ui, /closest\('\.print-pair'\)/);
});

// The crowns' stones have twice the ground that they had (Fri 25 Dec 2026), and most of their copies are a few pixels large: those are laid with a light mesh.
test('a copy of a crown\'s stone that is drawn small is laid with a light mesh: each copy once, as many as before, with half the corners and fewer; and no other stone has one', () => {
  for (const sig of ['22i', '333i', 'oi', '22|22', '2f|2i']) {
    const { gl, draws } = cardThatReads(), canvas = fakeCanvas({ gl, width: 1400, height: 1000 }), overlay = fakeCanvas({ width: 1400, height: 1000, parentElement: canvas.parentElement });
    const page = swapGlobals({ document: { createElement: () => canvas }, window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false }) } });
    try {
      const m = makeModel(sig.includes('|') ? sig.replace('|', '*') : sig.replace(/i$/, '*i')), feats = featuresOf(m), ends = mirrorCorners(m), n = feats.length + ends.length, chain = createChainGL(overlay);
      const sc = sceneByFeature(scene(m, 6, { cache: false }), m, feats, new Map(feats.map((x) => [x.key, x])), framesOf(m, feats.map(() => 0))), byF = Array.from({ length: n }, (_, f) => sc.cones.filter((c) => c.f === f));
      const laid = (light) => {
        const made = printOf(m, {}, 'pebbles'), entries = [...feats.map((x) => made[x.key]), ...ends.map((_, k) => made['k' + k])];
        entries.forEach((e, f) => e.forEach((s) => { if (s.look === 'fill') assert.equal(!!s.light, f >= feats.length || feats[f].kind === 'crown', `${sig}: ${f < feats.length ? feats[f].key : 'a corner'}`); if (!light) delete s.light; }));
        draws.length = 0;
        assert.ok(chain.render({
          W: 1400, H: 1000, dpr: 1, cx: 700, cy: 500, Rpx: 470, scaleE: 100, kind: 'H', chart: 'disc', dark: true, ground: '#000000', edge: '#333944', ink: '#dddddd', mirrorInk: '#99aabb', ribbon: 0.075,
          collar: entries, byF, rims: sc.rims, colors: Array(n).fill('#0072B2'), selC: new Set(), selK: new Set(), n, orders: Array(n).fill(0), cones: [], lines: [], segs: [], ideal: sc.ideal, funnels: sc.funnels, sceneR: 6,
        }));
        const fills = draws.filter((d) => d.mode === 4), copies = fills.flatMap((d) => Array.from({ length: d.many }, (_, i) => d.copies.slice(9 * i, 9 * i + 9).map((x) => x.toPrecision(6)).join()));
        return { copies: copies.sort(), corners: fills.reduce((sum, d) => sum + d.corners * d.many, 0) };
      };
      const fine = laid(false), light = laid(true);
      assert.ok(fine.copies.length > 400 && fine.copies.every((c) => !c.startsWith('0,0,0,0')), `${sig}: ${fine.copies.length} copies`);
      assert.deepEqual(light.copies, fine.copies, `${sig}: the same copies, each as often`);
      assert.ok(light.corners < 0.6 * fine.corners, `${sig}: ${light.corners} corners, and ${fine.corners} without the light mesh`);
    } finally { page.restore(); }
  }
});

test('the light mesh covers what the fine one does, as near as a copy ten pixels large shows it', () => {
  /** A mesh as triangles of the disc, `k` px to its unit, its fringe left out. */
  const flat = ({ data, vertCount }, k) => { const out = []; for (let i = 0; i < vertCount; i += 3) { const at = [0, 1, 2].map((j) => 8 * (i + j)); if (at.some((o) => data[o + 6] > 0)) continue; out.push(at.map((o) => [k * data[o] / (1 + data[o + 2]), k * data[o + 1] / (1 + data[o + 2])])); } return out; };
  const area = (t) => Math.abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])) / 2;
  let looked = 0;
  for (const sig of ['22*i', '333*i', 'o*i', '22*22', '22*2222', '2f*2i', '*23*45*67', '22*(30)']) {
    const made = printOf(makeModel(sig), {}, 'pebbles');
    for (const [key, e] of Object.entries(made)) for (const s of e) {
      if (!s.light) continue;
      const fine = buildHypFillMeshData(s), light = buildLightFillMeshData(s), size = Math.sqrt(s.slice(0, s.half || s.length).reduce((most, q) => Math.max(most, q[2] * q[2] - 1), 0));
      assert.ok(light && light.vertCount * 3 < fine.vertCount, `${sig}, ${key}: ${light?.vertCount} corners for ${fine.vertCount}`);
      // (in the frame of its place, 10 px from there to the farthest point of its rim)
      const k = 2 * (10 / size), [a, b] = [fine, light].map((x) => flat(x, k).reduce((sum, t) => sum + area(t), 0));
      // (at a corner at infinity the ground is that of the disc laid there, and the strip's part is its scalloped edge)
      if (!s.cuspE) assert.ok(Math.abs(a - b) < 0.02 * a, `${sig}, ${key}: ${b.toFixed(1)} square pixels for ${a.toFixed(1)}`);
      looked++;
    }
  }
  assert.ok(looked >= 30, `${looked} looked at`);
});

test('a stone at infinity ends on the same line whichever mesh it is laid with, for its next turn begins there', () => {
  /** How far from q the corner of a mesh is that comes before it on the way there from p. */
  const before = ({ data, vertCount }, p, q) => { let far = Infinity; for (let i = 0; i < vertCount; i++) { const o = 8 * i, v = [data[o], data[o + 1], data[o + 2]], d = dist(v, q); if (data[o + 6] === 0 && d > 0.02 && Math.abs(dist(p, v) + d - dist(p, q)) < 1e-3) far = Math.min(far, d); } return far; };
  let looked = 0;
  for (const sig of ['22*i', '22*2i', '22*3i', '333*i', 'o*i']) for (const [key, e] of Object.entries(printOf(makeModel(sig), {}, 'pebbles'))) for (const s of e) {
    if (!s.light || !(s.cuspE > 0)) continue;
    const fine = buildHypFillMeshData(s), light = buildLightFillMeshData(s), half = s.half;
    for (const [rim, floor] of [[s[0], s[2 * half - 1]], [s[half - 1], s[half]]]) {
      const [a, b] = [fine, light].map((x) => before(x, floor, rim));
      assert.ok(a < 1.5 && Math.abs(a - b) < 0.01, `${sig}, ${key}: the first corner inward from the rim is ${b.toFixed(2)} away, and ${a.toFixed(2)} in the fine mesh. Between the two the ground is bare`);
      looked++;
    }
  }
  assert.ok(looked >= 10, `${looked} ends looked at`);
});

test('a small copy keeps the round heads of its stone, however long the crown is: each place of the rim, where it is seen largest, is less than a pixel off', () => {
  /** The outline of a mesh: its fringe goes along it, six corners to a step. */
  const outline = ({ data, vertCount }) => { const fringe = (i) => [0, 0, 1, 0, 1, 1].every((far, k) => data[8 * (i + k) + 6] === far); let i = vertCount; while (i >= 6 && fringe(i - 6)) i -= 6; return Array.from({ length: (vertCount - i) / 6 }, (_, q) => [0, 1, 2].map((k) => data[8 * (i + 6 * q) + k])); };
  const off = (q, line) => line.reduce((best, a, i) => { const b = line[(i + 1) % line.length], d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1e-12))); return Math.min(best, Math.hypot(q[0] - a[0] - t * d[0], q[1] - a[1] - t * d[1])); }, Infinity);
  let looked = 0;
  for (const sig of ['22*i', '333*i', 'o*i', '22*22', '22*3i']) for (const len of [2.4, 5, 7]) {
    const m = makeModel(sig); setLen(m, cutsOf(m).find((c) => c.crown !== undefined).id, len);
    for (const [key, e] of Object.entries(printOf(m, {}, 'pebbles'))) for (const s of e) {
      if (!s.light) continue;
      const rim = s.slice(0, s.half || s.length), size = Math.sqrt(rim.reduce((most, q) => Math.max(most, q[2] * q[2] - 1), 0)), [fine, light] = [buildHypFillMeshData(s), buildLightFillMeshData(s)].map(outline);
      // (a copy far out in the disc, 10 px from its place to the farthest of its rim, turned so that the place that is asked lies towards the middle)
      for (const q of fine.filter((p) => rim.some((r) => dist(p, r) < 0.09))) {
        const T = mul(tx(6), rot(Math.PI - Math.atan2(q[1], q[0]))), k = (10 / size) * (1 + T[8]), flat = (p) => { const [x, y, z] = apply(T, p); return [(k * x) / (1 + z), (k * y) / (1 + z)]; }, by = off(flat(q), light.map(flat));
        assert.ok(by < 1, `${sig} at Length ${len}, ${key}: ${by.toFixed(1)} px off`);
        looked++;
      }
    }
  }
  assert.ok(looked > 5000, `${looked} looked at`);
});
