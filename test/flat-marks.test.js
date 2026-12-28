// The group's marks on a flat surface said once for the whole plane (src/flat-marks.js): held to the list of copies that the
// other painters draw (src/euclid-scene.js, src/flat.js). His note of Tue 15 Dec 2026, 17:03: "follow the same logic to render
// generators all the way through".

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, featuresOf } from '../src/model.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { scene } from '../src/pattern.js';
import { buildFluidDomain, baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { poseAt } from '../src/ball-near.js';
import { tcGroup, tcGenSets } from '../src/tc-kernel.js';
import { createGenOmit, filterMarksForOmit } from '../src/gen-omit.js';
import { flatMarksOf, MARK_FAMS, MARK_POINTS } from '../src/flat-marks.js';
import { packMarks } from '../src/domain-cell.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { isPort, isBend, markMost, markRefScale, mirrorPen, MARK_UNIT } from '../src/marks.js';
import { ordersOf } from '../src/scene-by-feature.js';

const ALL = ['2222', ...EUCLID_WALLPAPERS], SLIDERS = new Set(['2222', 'o', '**', '*x', 'xx', '22*', '22x', '*2222', '2*22']);
const shapesOf = (sig) => { const m = makeModel(sig); return SLIDERS.has(sig) ? [m, { ...m, st: { ...m.st, len: 1.3, tw: 0.27 } }, { ...m, st: { ...m.st, len: 3.1, tw: -0.4 } }] : [m]; };
const kindOf = (l, glide) => (glide || l.cross ? 'glide' : l.mirror ? 'mirror' : l.trans ? 'slide' : null);

test('every mirror, glide and slide of the plane lies on a family, every point of the group is one of the cell\'s, and no family or point is one too many', () => {
  for (const sig of ALL) for (const m of shapesOf(sig)) {
    const d = buildFluidDomain(m), marks = flatMarksOf(m, d), sc = scene({ ...m, st: { ...m.st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, 9, { cache: false }), orders = ordersOf(featuresOf(m)), said = `${sig} len ${m.st.len} tw ${m.st.tw || 0}`;
    assert.ok(marks.lines.length <= MARK_FAMS && marks.points.length <= MARK_POINTS, said);
    const lines = [...sc.lines.map((l) => [l, kindOf(l, false)]), ...(sc.glides || []).map((l) => [l, 'glide'])].filter(([, kind]) => kind), met = new Map();
    for (const [l, kind] of lines) {
      const on = marks.lines.filter((f) => f.kind === kind && Math.abs(f.k[0] * l.t[0] + f.k[1] * l.t[1]) < 1e-6 * Math.hypot(...f.k) && f.to[0] * l.t[0] + f.to[1] * l.t[1] > 0).map((f) => ({ f, t: f.k[0] * l.p[0] + f.k[1] * l.p[1] + f.c })).filter(({ t }) => Math.abs(t - Math.round(t)) < 1e-6);
      assert.equal(on.length, 1, `${said}: a ${kind} through ${l.p}`);
      met.set(on[0].f, (met.get(on[0].f) || new Set()).add(Math.round(on[0].t)));
    }
    // (each family's lines within 6 units of the middle are all the plane's: none stands between two others)
    for (const f of marks.lines) { const far = 6 * Math.hypot(...f.k); for (let t = Math.ceil(f.c - far); t <= f.c + far; t++) assert.ok(met.get(f)?.has(t), `${said}: the ${f.kind} number ${t} of a family is a line of the plane`); }
    const seen = new Set();
    for (const c of sc.cones) {
      if (isPort(c) || isBend(c, orders)) continue;
      const i = d.inv[0] * c.p[0] + d.inv[1] * c.p[1], j = d.inv[2] * c.p[0] + d.inv[3] * c.p[1], off = (a, b) => { const x = a - b; return Math.abs(x - Math.round(x)); };
      const at = marks.points.findIndex((q) => off(q.at[0], i) < 1e-6 && off(q.at[1], j) < 1e-6);
      assert.ok(at >= 0 && marks.points[at].n === orders[c.f], `${said}: the point of order ${orders[c.f]} at ${c.p}`);
      seen.add(at);
    }
    assert.equal(seen.size, marks.points.length, `${said}: ${marks.points.length} points in a cell`);
  }
});

test('the marks of a generator that is lit by itself are left out here as they are of the copies (gen-omit.js), and the rest are kept once for a shape', () => {
  let left = 0;
  for (const sig of ['632', '*632', '*2222', '4*2', '22*', '*333', '3*3', '2222']) {
    const m = makeModel(sig), d = baseFluidDomain(m), grp = tcGroup(d), all = flatMarksOf(m, d);
    assert.equal(flatMarksOf(m, d), all, `${sig}: made once`);
    const sc = scene({ ...m, st: { ...m.st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, 9, { cache: false });
    for (const g of tcGenSets(d)[0]) {
      const omit = createGenOmit('E', grp, g.M);
      if (!omit) continue;
      const less = flatMarksOf(m, d, { omit }), rest = filterMarksForOmit(omit, null, sc);
      left++;
      assert.ok(less.lines.length <= MARK_FAMS, sig);
      for (const [list, was, kind] of [[rest.lines, sc.lines, 'mirror'], [rest.glides, sc.glides, 'glide']]) for (const l of was || []) {
        if (kindOf(l, kind === 'glide') !== kind) continue;
        const kept = list.includes(l), on = less.lines.some((f) => { const t = f.k[0] * l.p[0] + f.k[1] * l.p[1] + f.c; return f.kind === kind && Math.abs(f.k[0] * l.t[0] + f.k[1] * l.t[1]) < 1e-6 * Math.hypot(...f.k) && f.to[0] * l.t[0] + f.to[1] * l.t[1] > 0 && Math.abs(t - Math.round(t)) < 1e-6; });
        assert.equal(on, kept, `${sig}, without ${omit.key}: a ${kind} through ${l.p}`);
      }
      const orders = ordersOf(featuresOf(m)), shown = rest.cones.filter((c) => !isPort(c) && !isBend(c, orders));
      assert.equal(new Set(shown.map((c) => [0, 1].map((r) => { const v = d.inv[2 * r] * c.p[0] + d.inv[2 * r + 1] * c.p[1]; return Math.round(1e4 * (v - Math.floor(v + 1e-5))); }).join())).size, less.points.length, `${sig}, without ${omit.key}: its points`);
    }
  }
  assert.ok(left > 12, `${left} generators`);
  for (const sig of ['22i', '5.']) { const x = makeModel(sig); assert.equal(flatMarksOf(x, buildFluidDomain(x)), null, `${sig} has no lattice`); }
});

test('the shader is told of a line its share of the cell far out and its width on the screen near by, and of a point a mark no larger than the other painters draw', () => {
  const m = makeModel('*632'), marks = flatMarksOf(m, buildFluidDomain(m));
  for (const zoom of [0.35, 1, 3, 8]) for (const chart of ['riemann', 'proj']) for (const over of [false, true]) {
    const G = euclidChartGeom(chart, 1705, 1082, { zoom, cellScale: 0.6 }), told = packMarks(marks, G, { cssScale: 78, over, dark: true, groundSrgb: [0, 0, 0], groundLin: [0, 0, 0] }), mag = over ? 1 : Math.max(1, zoom), most = markMost(1705, 1082), pen = mirrorPen(over, most);
    assert.deepEqual([told.lines, told.points], [6, 6]);
    // (over another canvas a line is so fine that it keeps its width until the copies are half as large as in the plane)
    assert.ok(Math.abs(told.pen[0] - pen / (over ? 39 : 78)) < 1e-9 && Math.abs(told.pen[1] - pen * mag) < 1e-9, `${chart} at ${zoom}: a line is ${told.pen[1]} px wide at most`);
    const k = markRefScale('E', G, G.scaleE);                // (the largest that the plane's unit gets in the picture, px)
    for (let i = 0; i < 6; i++) assert.ok(told.pt[4 * i + 3] * k <= most * mag + 1e-4 && told.pt[4 * i + 3] <= MARK_UNIT + 1e-6, `${chart} at ${zoom}: a mark of ${told.pt[4 * i + 3] * k} px`);
  }
});

// (a painter is told a place less whole steps of the cell, which change as the ball turns, and a dash is no part of a step. Found Sun 27 Dec 2026, on o eight times in: the arrows of its lines stood elsewhere)
test('the dashes and the arrows of a line stay where they are on it, whichever steps of the cell the painter\'s pose was told less of', () => {
  for (const sig of ['o', '*x', '22*', '*442']) {
    const m = makeModel(sig), d = buildFluidDomain(m), marks = flatMarksOf(m, d), { Vi } = picToDomMatrix(m, d), G = euclidChartGeom('riemann', 1705, 1082, {}), w = [812.25, -340.5]; let moved = 0;
    const alongs = [[0, 0], [811.4, -341.2], [790.3, -300.7], [-4000.1, 52.6]].map((w0) => {
      const P = poseAt(Vi, w0, d), t = packMarks(marks, G, { cssScale: 78, dark: true, groundSrgb: [0, 0, 0], groundLin: [0, 0, 0], steps: P.slice(6) }), at = [0, 3].map((r) => P[r] * (w[0] - w0[0]) + P[r + 1] * (w[1] - w0[1]) + P[r + 2]);
      moved = Math.max(moved, Math.hypot(P[6], P[7]));
      return marks.lines.map((l, i) => [2, 3].map((k) => ((l.to[0] * at[0] + l.to[1] * at[1] + t.from[2 * i + k - 2]) / t.pen[k]) % 1));
    });
    assert.ok(moved > 1000 && marks.lines.length > 0);
    for (const a of alongs.slice(1)) a.forEach((pair, i) => pair.forEach((v, k) => { const off = v - alongs[0][i][k]; assert.ok(Math.abs(off - Math.round(off)) < 1e-4, `${sig}, line ${i}: ${off} of a ${k ? 'way from arrow to arrow' : 'dash'} apart`); }));
  }
});
