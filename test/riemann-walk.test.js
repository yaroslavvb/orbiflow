// riemann-walk.test.js — where a walk over the copies of a flat surface begins on Riemann's sphere (src/clocks.js, walkPlaces).
//
// His note of Sat 12 Dec 2026, 21:59, of the Clocks on ∗2222: "zooming out, it just disappears sometimes, so the whole
// Riemann sphere is rendered completely dark." The walk began at the copy in the middle of the picture. With the plane's
// infinity there, that copy was too small to draw and the walk ended where it began. The Clocks themselves are worked out
// at every pixel now (src/clocks-ball-gl.js, clocks-ball.test.js); what is still walked over on that sphere is a
// generator's copies in Time + Color (src/tc-over.js), and the scrolls in a browser without WebGL2.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeModel } from '../src/model.js';
import { baseFluidDomain, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcClear } from '../src/tc-store.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { apply3 } from '../src/tc-group.js';
import { buildClocks, clockCopies, walkPlaces, LIMB_PLACES } from '../src/clocks.js';
import { copiesInView } from '../src/tc-copies.js';
import { euclidChartGeom, projectEuclid, unprojectEuclid, euclidScaleAt, euclidSubtype } from '../src/euclid-chart.js';
import { quatToMat3 } from '../src/sphere.js';

tcSetRetryMs(0); tcClear();
const FLAT = ['o', '2222', '333', '442', '632', '*632', '*442', '*333', '*2222', '2*22', '4*2', '3*3', '22*', '22x', '**', '*x', 'xx'];

/** A surface's own account for the Clocks. */
function setOf(sig) {
  const m = makeModel(sig), base = baseFluidDomain(m);
  const flat = { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0, scrollAngle: base.scrollAngle };
  const set = buildClocks(tcGroup(base), null, flat, false);
  assert.ok(set, `${sig}: its account`);
  return { m, base, set };
}
// (a spread of numbers that is the same at every run)
const spread = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

const geom = (m, view, zoom, W = 1032, H = 1376) => euclidChartGeom('riemann', W, H, { subtype: euclidSubtype(m) || 'wallpaper', riemannView: view, zoom });
// (the ways a ball is turned here: as it opens, infinity in the middle, beside it, at the rim, and near a corner)
const TURNS = [null, [1, 0, 0, 0], [0.9, 0.2, 0.1, 0.35], [0.7, 0.1, 0.05, 0.7], [0.75, -0.45, 0.2, 0.43]];

test('the walk begins all round the ball: with the plane\'s infinity in the middle it finds every copy it finds from the middle of one that shows', () => {
  // (no ball: the middle alone, as ever)
  assert.deepEqual(walkPlaces(800, 600), [[400, 300]]);
  for (const [W, H, R] of [[800, 600, 282], [800, 600, 98], [800, 600, 2256], [390, 844, 183]]) {
    const P = walkPlaces(W, H, { cx: W / 2, cy: H / 2, R });
    assert.deepEqual(P[0], [W / 2, H / 2]);
    assert.ok(P.length >= 9 && P.length <= 9 + LIMB_PLACES);
    for (const [x, y] of P) assert.ok(x >= -1e-9 && x <= W + 1e-9 && y >= -1e-9 && y <= H + 1e-9 && Math.hypot(x - W / 2, y - H / 2) < R, `${x}, ${y}: in the window and on the ball`);
  }
  let looked = 0;
  // (every group with infinity in the middle, out and in; three of them with the ball turned every way, at every zoom)
  const views = (sig) => (['o', '*2222', '3*3'].includes(sig) ? TURNS.slice(1).flatMap((q) => [0.35, 1, 2.8, 8].map((z) => [q, z])) : [[TURNS[1], 0.35], [TURNS[1], 8], [TURNS[3], 1]]);
  for (const sig of FLAT) for (const [q, zoom] of views(sig)) {
    const { m, set } = setOf(sig);
    const G = geom(m, quatToMat3(q), zoom), V = m.st.view;
    // (the copies that the picture shows larger than 12 pixels: by a plain look at all of them near and far. `room`: how
    // far outside the window one may stand. The Clocks walk WALK_PAD pixels and more beyond it, clocks-view.js)
    const size = (p, room = 0) => {
      const x = apply3(V, p), s = projectEuclid(G, x), R = G.riemannView, a = [x[0] / G.stereoR, x[1] / G.stereoR], a2 = a[0] * a[0] + a[1] * a[1], up = (R[6] * 2 * a[0] + R[7] * 2 * a[1] + R[8] * (1 - a2)) / (1 + a2);
      return up > (room ? -0.05 : 0.02) && s[0] > -room && s[0] < G.W + room && s[1] > -room && s[1] < G.H + room ? set.r * euclidScaleAt(G, x) : 0;
    };
    const all = clockCopies(set, (M, p) => Math.hypot(p[0] - set.q[0], p[1] - set.q[1]) < 60 * set.scale && 1 / (1 + Math.hypot(p[0], p[1])), null, 9000).filter((c) => size(c.p) > 12);
    const seeds = walkPlaces(G.W, G.H, { cx: G.cx, cy: G.cy, R: G.Rpx }).map(([x, y]) => unprojectEuclid(G, x, y)).filter(Boolean)
      .map((s) => { const p = [V[0] * (s.p[0] - V[2]) + V[3] * (s.p[1] - V[5]), V[1] * (s.p[0] - V[2]) + V[4] * (s.p[1] - V[5]), 1], l = tcLocate(set.tc, p); return { M: l.g, vi: l.vi }; });
    const got = clockCopies(set, (M, p) => size(p, 140) > 12 && size(p, 140), seeds, 6000);
    const left = all.filter((c) => !got.has(c.p)).length;
    assert.equal(left, 0, `${sig}, ${q}, zoom ${zoom}: ${left} of the ${all.length} copies in sight were not walked to`);
    looked += all.length;
  }
  assert.ok(looked > 12000, `${looked} copies looked for`);
});

test('a walk from many places takes each copy once, and the largest first', () => {
  const { set } = setOf('*632'), keep = (M, p) => { const d = Math.hypot(p[0] - set.q[0], p[1] - set.q[1]); return d < 6 * set.scale ? 1 / (1 + d) : 0; };
  const one = clockCopies(set, keep, null, 5000), home = { M: [1, 0, 0, 0, 1, 0, 0, 0, 1], vi: 0 };
  for (const seeds of [[home], [home, home, home], one.slice(0, 60).map((c) => ({ M: c.M, vi: c.vi })), []]) {
    const many = clockCopies(set, keep, seeds, 5000);
    assert.equal(many.length, one.length);
    assert.equal(new Set(many.map((c) => c.p.slice(0, 2).map((x) => x.toFixed(5)).join())).size, many.length, 'once each');
    for (const c of many) assert.equal(tcLocate(set.tc, c.p).vi, c.vi);
  }
  // (two parts with nothing wanted between them: a walk from one never came to the other)
  const apart = (M, p) => { const d = Math.abs(p[0] - set.q[0]); return (d < 2 * set.scale || (d > 8 * set.scale && d < 10 * set.scale)) && Math.abs(p[1] - set.q[1]) < 2 * set.scale ? 1 : 0; };
  const left = clockCopies(set, apart, home, 5000), there = tcLocate(set.tc, [set.q[0] + 9 * set.scale, set.q[1], 1]);
  const both = clockCopies(set, apart, [home, { M: there.g, vi: there.vi }], 5000);
  assert.ok(left.length > 20 && both.length > 1.4 * left.length, `${left.length} from one place, ${both.length} from two`);
});

test('the copies of a generator are walked from the same places: with infinity in the middle the picture shows as many as it does beside it', () => {
  for (const sig of ['*2222', '*632', 'o']) {
    const { m, base } = setOf(sig), grp = tcGroup(base), V = m.st.view;
    const back = (G) => ([x, y]) => { const s = unprojectEuclid(G, x, y); return s && s.p ? [V[0] * (s.p[0] - V[2]) + V[3] * (s.p[1] - V[5]), V[1] * (s.p[0] - V[2]) + V[4] * (s.p[1] - V[5]), 1] : null; };
    for (const zoom of [0.35, 1, 8]) {
      const G = geom(m, quatToMat3([1, 0, 0, 0]), zoom), at = (x) => { const p = apply3(V, x); return euclidScaleAt(G, p) > 0 ? projectEuclid(G, p) : null; };
      const ball = { cx: G.cx, cy: G.cy, R: G.Rpx }, one = copiesInView(grp, at, G.W, G.H, back(G)([G.W / 2 + 0.5, G.H / 2]), 900), all = copiesInView(grp, at, G.W, G.H, walkPlaces(G.W, G.H, ball).map(back(G)).filter(Boolean), 900);
      assert.ok(all.length > 8 && all.length >= one.length, `${sig}, zoom ${zoom}: ${one.length} copies from the middle, ${all.length} from all round`);
    }
  }
});

test('his dark sphere, drawn copy by copy (a browser without WebGL2): with infinity in the middle of the picture the Clocks have their scrolls at every zoom up to 8, on all seventeen groups (farther in the walk finds none large enough: far-in.test.js)', async (t) => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const saved = globalThis.requestAnimationFrame;
  t.after(() => { if (saved === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = saved; });
  globalThis.requestAnimationFrame = () => 1;
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  let asked = 0;
  for (const sig of FLAT) {
    const { m, base, set } = setOf(sig);
    let G = null;
    const disc = {
      euclidChart: 'riemann', rect: () => ({ width: 1032, height: 1376 }), euclidGeom: () => G, toPoint: (x, y) => unprojectEuclid(G, x, y),
      toScreen: (p) => projectEuclid(G, p), unitAt: (p) => 1 / euclidScaleAt(G, p), get zoom() { return G.zoom; }, get riemannView() { return G.riemannView; },
    };
    const view = createClocksView({ canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc });
    view.setOn(true);
    for (const [q, zoom] of ['o', '*2222', '3*3'].includes(sig) ? TURNS.slice(1, 4).flatMap((q) => [0.35, 1, 2.8, 8].map((z) => [q, z])) : [[TURNS[1], 0.35], [TURNS[1], 2.8]]) {
      G = geom(m, quatToMat3(q), zoom);
      view.sync();
      const s = view.state(Infinity), V = m.st.view, at = new Set(s.at.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`)), go = spread(31);
      const least = Math.max(3, 1.01 * s.least);
      assert.ok(s.drawn > 0 && s.least < 30, `${sig}, ${q}, zoom ${zoom}: ${s.drawn} scrolls, down to ${s.least} pixels (${s.problem})`);
      // (every copy that some place of the picture lies in, and that is drawn larger than the least, is there. Of two
      // scrolls under 3 pixels that fall on one another one is drawn)
      for (let k = 0; k < 60; k++) {
        const w = unprojectEuclid(G, G.W * go(), G.H * go());
        if (!w) continue;
        const loc = tcLocate(set.tc, [V[0] * (w.p[0] - V[2]) + V[3] * (w.p[1] - V[5]), V[1] * (w.p[0] - V[2]) + V[4] * (w.p[1] - V[5]), 1]), p = apply3(V, apply3(loc.g, set.q)), o = projectEuclid(G, p), R = G.riemannView, a2 = (p[0] * p[0] + p[1] * p[1]) / G.stereoR ** 2;
        const up = (2 * (R[6] * p[0] + R[7] * p[1]) / G.stereoR + R[8] * (1 - a2)) / (1 + a2);
        if (!(up > 0.05) || !(o[0] > 0 && o[0] < G.W && o[1] > 0 && o[1] < G.H) || !(set.r * euclidScaleAt(G, p) > least)) continue;
        asked++;
        assert.ok([-1, 0, 1].some((i) => [-1, 0, 1].some((j) => at.has(`${Math.round(o[0]) + i},${Math.round(o[1]) + j}`))), `${sig}, ${q}, zoom ${zoom}: the scroll at ${o.slice(0, 2).map((x) => x.toFixed(0))}, ${(set.r * euclidScaleAt(G, p)).toFixed(1)} pixels, is left out`);
      }
    }
  }
  assert.ok(asked > 1000, `${asked} places asked`);
});
