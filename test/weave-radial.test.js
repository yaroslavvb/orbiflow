// weave-radial.test.js — the Weave and the Kagome in the four radial views of the hyperbolic plane (src/radial-chart.js). His notes: Sun 20 Dec 2026, 11:24, "I think the log radial disk should replace the client disk", and Tue
// 22 Dec, 11:56, of the prints that he wants in the list, "maybe just, jets, clocks, weave, and fan". The Weave had no radial view: taking it in one brought Poincaré's disc back.
// What the painter sends the card, worked out by the bands' own shaders (_weave-card.js), is held to the plane's own measure of a place: how far it lies from each line. (The outlines of the canvas painter: disc-paint-2d.test.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, projectInto, radialLineEnd, radialRunEnd, scalesAt, sightOf, unproject, viewRadius } from '../src/chart.js';
import { WEAVE } from '../src/flat-weave.js';
import { featuresOf, makeModel } from '../src/model.js';
import { looseWeave } from '../src/page-weave.js';
import { bandLeftOut, BAND_RIM } from '../src/paint-2d.js';
import { scene } from '../src/pattern.js';
import { RADIAL_CHARTS, resetRadialParams, startRadialParams } from '../src/radial-chart.js';
import { areaOfState } from '../src/tree.js';
import { bandOf, linesOf, weave } from '../src/weave.js';
import { KAGOME, kagomeOf } from '../src/weaving.js';
import { beside, inkAt, inTriangle, sent, stripOf, under } from './_weave-card.js';

const LAPTOP = [1427, 963], PHONE = [443, 771], TABLET = [1032, 1290];
const rnd = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const kept = new Map();
/** A surface with its weave: one of lines that cross themselves where it has no simple closed one but its boundary, as on the page (page-weave.js, weaveInHand). */
const surface = (sig) => { if (!kept.has(sig)) { const m = makeModel(sig), W = weave(m, null, WEAVE); kept.set(sig, { m, W: W.lmin > 0 && W.classes.length > 1 ? W : looseWeave(m) }); } return kept.get(sig); };
/** The picture of a surface in a radial view, opened with the view's own number for it: { G, its frame, R, how far out its bands are listed, sc, the scene that far }. at: the place of the round, in its radii, that the window is over. */
function pictureOf(sig, { chart = 'log', size = LAPTOP, zoom = 1, over = [0, 0], half = WEAVE.W0 } = {}) {
  const { m } = surface(sig), [w, h] = size;
  startRadialParams(areaOfState(m.st), true);
  const { Rpx } = chartGeom(chart, w, h, 0, zoom), G = chartGeom(chart, w, h, 0, zoom, w, -over[0] * Rpx, over[1] * Rpx), R = Math.min(viewRadius(G), sightOf(G, half));
  resetRadialParams();
  return { G, R, sc: scene(m, R, { cache: false, skipSegs: true }), at: `${sig}, ${chart}, ${w} by ${h} at ${zoom} times` };
}
function bandsOf(sig, how) {
  const { m, W } = surface(sig), P = pictureOf(sig, how);
  return { ...P, lines: linesOf(m, W, P.sc.tiles, P.R).map((l) => ({ n: l.n, half: bandOf(W, l.k).half })).filter((l) => l.half > 0) };
}
/** A place of the plane beside a line: `along` it from its point nearest the middle, and `far` to the side that its normal shows. */
function placeBy(n, along, far) {
  const h = Math.hypot(n[0], n[1]), p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [-n[1] / h, n[0] / h, 0];
  return p0.map((c, i) => (c * Math.cosh(along) + v[i] * Math.sinh(along)) * Math.cosh(far) + n[i] * Math.sinh(far));
}
const unit = (n) => { const s = 1 / Math.sqrt(n[0] ** 2 + n[1] ** 2 - n[2] ** 2); return n.map((v) => v * s); };
const LOOKS = [[LAPTOP, 1], [PHONE, 1], [TABLET, 2.5, [0.5, -0.3]], [PHONE, 8, [0.2, 0.6]], [LAPTOP, 5, [-0.9, 0.2]]];
const SIGS = ['*642', '3333', 'oooooo', '238', '*23∞', '4*3', '22f', 'o×'];

test('in a radial view every place of the picture that lies on a band of the Weave is under its strip and has its ink, near the middle and by the rim, at every zoom', () => {
  const R = rnd(8), stats = {}; let outs = 0;
  SIGS.forEach((sig, i) => RADIAL_CHARTS.forEach((chart, j) => {
    for (const [size, zoom, over] of [LOOKS[(i + j) % 5], LOOKS[(i + j + 2) % 5]]) {
      const { G, lines, at } = bandsOf(sig, { chart, size, zoom, over }), { passes: [rim, band] } = sent([{ color: '#0072B2', lines }], G), t = (stats[chart] ||= { on: 0, n: 0 });
      for (let k = 0; k < 70; k++) {
        const x = size[0] * R(), y = size[1] * R(), p = unproject(G, x, y)?.p;
        if (!p) continue;
        // (one that is nowhere wide enough to be seen is left out. And far out the last of the card's seven digits is a hundredth of a band's width)
        const on = lines.filter((l) => beside(l, p) < 0.98 * l.half && !bandLeftOut(G, G.W, G.Rpx, unit(l.n), l.half)).length, near = (pass, part = 0.98) => pass.bands.filter((b) => beside({ n: b.subarray(0, 3) }, p) < part * b[3]);
        t.n++; if (on) t.on++;
        assert.ok(near(band, 1.03).length >= on, `${at}: ${on} bands go over ${x.toFixed(0)}, ${y.toFixed(0)}, and ${near(band, 1.03).length} of those sent`);
        for (const pass of [band, rim]) for (const b of near(pass)) {
          assert.ok(inkAt(pass.u, b, x, y) >= 0.5 || Math.hypot(x - G.cx, y - G.cy) > G.Rpx - 1, `${at}: no ink at ${x.toFixed(0)}, ${y.toFixed(0)}, which lies on a band`);
          assert.ok(under(stripOf(pass.u, b, G), x, y), `${at}: no strip over ${x.toFixed(0)}, ${y.toFixed(0)}, which lies on a band`);
        }
      }
      // (a band is laid until the edge nearer the middle is out of the round too, and no farther: its last px by the rim are 16 of them zoomed five times)
      for (const b of rim.bands.slice(0, 40)) { const n = unit([...b.subarray(0, 3)]), a = b[3] * BAND_RIM, T = radialRunEnd(G, n, a), near = placeBy(n, T, n[2] > 0 ? -a : a); outs++; assert.ok(Math.abs(Math.acosh(near[2]) - radialLineEnd(G)) < 1e-6 && Math.abs(Math.sinh(b[5]) - T) < 1e-4 * (1 + T), `${at}: a band is laid for ${Math.sinh(b[5])} of its line, and its nearer edge goes out at ${T}`); }
    }
  }));
  assert.ok(outs > 600, `${outs} bands`);
  for (const chart of RADIAL_CHARTS) assert.ok(stats[chart].on > 60, `${chart}: ${stats[chart].on} places on bands of ${stats[chart].n}`);
});

test('and its edge is a clean line there: half of the ink on it, all of it a pixel in and none a pixel out, whichever way it runs', () => {
  const R = rnd(5); let edges = 0;
  for (const sig of ['*642', '3333', 'oooooo']) for (const chart of RADIAL_CHARTS) for (const [size, zoom, over] of LOOKS) {
    const { G, lines, at } = bandsOf(sig, { chart, size, zoom, over });
    for (let k = 0; k < 120; k++) {
      const l = lines[Math.floor(R() * lines.length)], n = unit(l.n), side = R() < 0.5 ? -1 : 1, u = 3 * (R() - 0.5), on = placeBy(n, u, side * l.half);
      const two = scalesAt(G, on), px = 1 / Math.min(...two), at2 = (du, d) => projectInto(G, placeBy(n, u + du, side * (l.half + d)), [0, 0, 0]), [x, y] = at2(0, 0), [x2, y2] = at2(px, 0), [x1, y1] = at2(0, px);
      // (where the band is a few px wide, and well in the picture)
      if (!(x > 5 && x < G.W - 5 && y > 5 && y < G.H - 5 && Math.hypot(x - G.cx, y - G.cy) < G.Rpx - 5 && 2 * l.half * Math.min(...two) > 4)) continue;
      const { passes: [, { u: said, bands: [b] }] } = sent([{ color: '#0072B2', lines: [l] }], G);
      const nx = y - y2, ny = x2 - x, len = Math.hypot(nx, ny) * Math.sign(nx * (x1 - x) + ny * (y1 - y)), ink = (d) => inkAt(said, b, x + (d * nx) / len, y + (d * ny) / len);
      edges++;
      assert.ok(under(stripOf(said, b, G), x + (0.5 * nx) / len, y + (0.5 * ny) / len), `${at}: the strip ends before the soft pixel of the edge does`);
      for (const [d, want, by] of [[-1, 1, 0.01], [-0.25, 0.75, 0.15], [0, 0.5, 0.1], [0.25, 0.25, 0.15], [1, 0, 0.01]]) assert.ok(Math.abs(ink(d) - want) < by, `${at}: ${ink(d).toFixed(2)} of the ink ${d} px out from the edge, and not ${want}`);
    }
  }
  assert.ok(edges > 1000, `${edges} places of an edge`);
});

/** The Kagome of a surface whose features are cone points, as page-weave.js has it, in a radial view. */
function kagomeIn(sig, how) {
  const { m, W } = surface(sig), P = pictureOf(sig, { ...how, half: KAGOME.W0 }), feats = featuresOf(m), lim = Math.cosh(P.R - 0.05), pts = P.sc.cones.filter((c) => c.p[2] < lim).map((c) => ({ f: c.f, p: c.p })), memo = new Map();
  const wit = (P.sc.rows || []).filter((r) => r.p[2] < lim).map((r) => ({ g: `${r.c}:${r.s}`, p: r.p })), lines = linesOf(m, W, P.sc.tiles, P.R), k0 = Math.min(KAGOME.W0, KAGOME.NARROW * W.lmin);
  let groups = null;
  for (let i = 0; i < 2; i++) groups = kagomeOf(W, lines, pts, feats.length, memo, { colors: feats.map((f) => f.color), through: () => 0, plain: () => false, own: () => null, wit, draw: null, born: null, width: () => k0, rate: null, hasHandles: false });
  return { ...P, groups };
}

test('the Kagome in a radial view: where two of its bands cross the one that is over is seen, on every side of the crossing, and where a band lies alone it is that', () => {
  const R = rnd(3), hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255); let cross = 0, alone = 0, seams = 0;
  for (const sig of ['3333', '2345']) for (const chart of RADIAL_CHARTS) for (const [size, zoom, over] of [LOOKS[0], LOOKS[2]]) {
    const { G, groups, at } = kagomeIn(sig, { chart, size, zoom, over }), { passes, polys } = sent(groups, G, { isWoven: true }), lines = groups.flatMap((g, i) => g.lines.map((l) => ({ ...l, i })));
    assert.ok(groups.length > 1 && polys.length > 2, `${at}: ${groups.length} colours, ${polys.length} layers of cells`);
    /** What the card shows at a place: each pass over the one before, and the cells over them. */
    const strips = new Map(), covered = (u, b, x, y) => { if (!strips.has(b)) strips.set(b, stripOf(u, b, G)); return under(strips.get(b), x, y); };
    const seen = (x, y) => {
      const p = unproject(G, x, y).p; let c = [0.5, 0.5, 0.5];
      const lay = (ink, a) => { c = c.map((v, k) => v * (1 - a) + a * ink[k]); };
      for (const { u, bands } of passes) for (const b of bands) if (beside({ n: b.subarray(0, 3) }, p) < 3 * b[3] && covered(u, b, x, y)) lay(u.uColor.slice(0, 3), inkAt(u, b, x, y));
      for (const { ink, at: v } of polys) for (let t = 0; t < v.length; t += 9) {
        const [x0, y0, a0, x1, y1, a1, x2, y2, a2] = v.subarray(t, t + 9);
        if (!inTriangle([x0, y0], [x1, y1], [x2, y2], x, y)) continue;
        const all = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0), s = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / all, r = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / all;
        lay(ink.split(',').map(Number), a0 + s * (a1 - a0) + r * (a2 - a0));
      }
      return c;
    };
    for (let k = 0; k < 900; k++) {
      const x = size[0] * R(), y = size[1] * R(), p = unproject(G, x, y)?.p;
      if (!p || Math.hypot(x - G.cx, y - G.cy) > G.Rpx - 3) continue;
      const px = 1 / Math.min(...scalesAt(G, p)), on = lines.filter((l) => beside(l, p) < l.half - 1.2 * px), near = lines.filter((l) => beside(l, p) < l.half * (BAND_RIM + 0.5) + 2 * px);
      // (one band alone, or two of two colours, and no third by them)
      if (on.length !== near.length || !on.length || on.length > 2 || (on.length === 2 && on[0].i === on[1].i)) continue;
      const [a, b] = on, top = !b ? a : (groups[a.i].over || []).includes(b.i) ? a : (groups[b.i].over || []).includes(a.i) ? b : a.i > b.i ? a : b, want = hex(groups[top.i].color), got = seen(x, y);
      if (b) cross++; else alone++;
      assert.ok(got.every((v, i) => Math.abs(v - want[i]) < 0.05), `${at}, at ${x.toFixed(0)}, ${y.toFixed(0)}: ${got.map((v) => v.toFixed(2))} is seen, and not ${want.map((v) => v.toFixed(2))}, ${b ? 'the band over the other' : 'the band that lies there'}`);
    }
    // (the piece of a band that is laid again over another begins where the gap round that one does, and there is no seam: the middle of the band has its colour on either side of that place)
    for (const a of lines) for (const b of lines) {
      if (!(groups[a.i].over || []).includes(b.i)) continue;
      const n = unit(a.n), v = unit(b.n), g = n[0] * v[0] + n[1] * v[1] - n[2] * v[2]; if (!(Math.abs(g) < 0.9)) continue;
      const h = Math.hypot(n[0], n[1]), p0 = placeBy(n, 0, 0), foot = p0[0] * v[0] + p0[1] * v[1] - p0[2] * v[2], slope = (-n[1] * v[0] + n[0] * v[1]) / h, gap = b.half * (BAND_RIM + 0.5);
      // (along the line the product with the other's normal is foot cosh t + slope sinh t: where that is the sine of the gap's own width, by halves)
      if (!(Math.abs(slope) > Math.abs(foot) + 1e-3)) continue;
      const t0 = Math.atanh(-foot / slope), at2 = (t) => foot * Math.cosh(t) + slope * Math.sinh(t); let lo = t0, hi = t0 + 3; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (Math.abs(at2(m)) < Math.sinh(gap)) lo = m; else hi = m; }
      const q = placeBy(n, lo, 0), [x, y] = projectInto(G, q, [0, 0, 0]), two = scalesAt(G, q), px = 1 / Math.min(...two); if (!(x > 9 && y > 9 && x < G.W - 9 && y < G.H - 9 && Math.hypot(x - G.cx, y - G.cy) < G.Rpx - 9 && a.half / px > 1.2) || lines.some((l) => l !== a && l !== b && beside(l, q) < l.half * 2 + 3 * px)) continue;
      seams++; for (const d of [-0.6, 0, 0.6]) { const [x1, y1] = projectInto(G, placeBy(n, lo + d * px, 0), [0, 0, 0]), got = seen(x1, y1), want = hex(groups[a.i].color); assert.ok(got.every((c, i) => Math.abs(c - want[i]) < 0.03), `${at}, at ${x1.toFixed(1)}, ${y1.toFixed(1)}: a seam of ${got.map((c) => c.toFixed(2))} in a band of ${want.map((c) => c.toFixed(2))}`); }
    }
  }
  assert.ok(cross > 40 && alone > 400 && seams > 40, `${cross} places where two bands cross and ${alone} on one, and ${seams} seams`);
});
