// The handles whose ends do not stand side by side on their ball (src/figure-hoops.js). Klein's surface, ooo cut into four pairs of pants
// of which any two share a cut, showed six stubs on Tue 22 Dec 2026, the day he looked at it: each handle's ends stand opposite each
// other there, and its tube went out, folded back and ran through the middle of the ball.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, mix, retarget } from '../src/figure-layout.js';
import { planCut, planJoin } from '../src/figure-cut.js';
import { pose } from '../src/figure.js';
import { tubePath } from '../src/figure-tube.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { cutsOf, decode, doCut, doJoin, makeModel, piecesOf } from '../src/model.js';
import { keyOf } from '../src/tree.js';
import { rng } from './support.js';

const KLEIN = '#k=ooo&p=adC.beA.cfB.def&c=3.93595_0.375_1_o0/3.93595_0.375_2_o1/3.93595_0.375_3_o2/3.93595_0.375_0/3.93595_0.375_0/3.93595_0.375_0';
const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** For each handle: how far its tube is clear of every ball and of every other handle's tube, away from its own two rims. */
function clear(P) {
  return P.tubes.map((t) => {
    const rim = (t.path.length - 1) / 8, path = t.path.slice(rim, -rim);
    let ball = Infinity, tube = Infinity;
    for (const p of P.pieces) if (!p.shape || p.shape === 'ball') for (const q of path) ball = Math.min(ball, dist(q, p.c) - p.R - t.rho);
    for (const u of P.tubes) if (u !== t && u.a.piece === u.b.piece) for (const a of path) for (const b of u.path) tube = Math.min(tube, dist(a, b) - t.rho - u.rho);
    return { c: t.c, own: t.a.piece === t.b.piece, ball, tube };
  });
}
const turned = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], v[2] * Math.cos(a) - v[0] * Math.sin(a)];

test('the three handles of Klein’s surface go round the ball, clear of it and of each other, and are alike', () => {
  const m = decode(KLEIN), P = pose(build(viewOf(m)), viewOf(m));
  assert.equal(P.tubes.length, 3);
  for (const h of clear(P)) assert.ok(h.ball > 0.1 && h.tube > 0.1, JSON.stringify(h));
  for (const t of P.tubes) {
    // out of the one rim and into the other (the way of the first of its steps: it bends soon), and nowhere so sharp a bend that the tube's inner wall folds
    const { path, a, b, rho } = t, n = path.length - 1, way = (p, q) => { const l = dist(p, q); return p.map((v, i) => (q[i] - v) / l); };
      assert.ok(dist(path[0], a.rimC) < 1e-9 && dist(path[n], b.rimC) < 1e-9);
    // (the line's own corners do not show on the tube: under 12 degrees each, where 49 points made it up to 28)
    for (let i = 1; i < n; i++) assert.ok(way(path[i - 1], path[i]).reduce((s, v, k) => s + v * way(path[i], path[i + 1])[k], 0) > Math.cos(12 * Math.PI / 180), `c${t.c}: a corner at ${i}`);
    assert.ok(way(path[0], path[1]).reduce((s, v, i) => s + v * a.dir[i], 0) > 0.9999 && way(path[n], path[n - 1]).reduce((s, v, i) => s + v * b.dir[i], 0) > 0.9999);
    for (let i = 1; i < n; i++) { const u = way(path[i - 1], path[i]), w = way(path[i], path[i + 1]), turn = Math.acos(Math.min(1, u.reduce((s, v, k) => s + v * w[k], 0))); assert.ok(dist(path[i], path[i + 1]) / Math.max(1e-9, turn) > 1.3 * rho, `c${t.c}: a bend of radius ${dist(path[i], path[i + 1]) / turn} at ${i}`); }
  }
  // a third of a turn round the line of sight takes one onto the next
  const [t0] = P.tubes, at = (path, q) => Math.min(...path.map((p) => dist(p, q)));
  for (const a of [2 * Math.PI / 3, -2 * Math.PI / 3]) assert.ok(P.tubes.some((u) => u !== t0 && t0.path.every((p) => at(u.path, turned(p, a)) < 0.12)));
});

test('at both of its ends a handle’s mesh meets the neck’s corner on corner, so that the line of the cut has a clean edge', () => {
  for (const hash of [KLEIN, '#k=ooo', '#k=oo']) {
    const m = decode(hash), P = pose(build(viewOf(m)), viewOf(m)), fig = createFigureMesh(), SECT = 48, RINGS = 49;
    fig.clear();
    fig.lay(P, {}, { ink: [1, 1, 1], hi: [1, 1, 0] }, { cuff: 1, coarse: false, printed: null, tubeLines: [] });
    P.tubes.forEach((t, k) => [t.a, t.b].forEach((port, side) => {
      const first = fig.pn - (2 * (P.tubes.length - k) - side) * RINGS * SECT, [x, y, z] = port.dir, dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
      // (the neck's first corner stands so round its way out: gl3-mesh.js, revolve)
      const raw = Math.abs(z) < 0.9 ? [y, -x, 0] : [0, z, -y], e1 = raw.map((v) => v / Math.hypot(...raw)), e2 = [y * e1[2] - z * e1[1], z * e1[0] - x * e1[2], x * e1[1] - y * e1[0]];
      for (let j = 0; j < SECT; j++) {
        const q = [0, 1, 2].map((i) => fig.pverts[12 * (first + j) + i] - port.rimC[i]), s = Math.atan2(dot(q, e2), dot(q, e1)) * SECT / (2 * Math.PI);
        assert.ok(Math.abs(Math.hypot(...q) - t.rho) < 1e-3 && Math.abs(s - Math.round(s)) < 1e-3, `${hash} c${t.c}, end ${side}: ${s}`);
      }
    }));
  }
});

test('a handle whose ends stand side by side keeps the arch it had', () => {
  for (const sig of ['oo', 'ooo', 'oooo', 'ooooo', 'o2', 'o22', 'o33', 'oo2', 'oof', 'off', 'oo*', 'o**', 'oox', 'ooi']) {
    const m = makeModel(sig), P = pose(build(viewOf(m)), viewOf(m));
    assert.ok(P.tubes.length, sig);
    for (const t of P.tubes) assert.deepEqual(t.path, tubePath(t.a, t.b), sig);
  }
});

test('cut and joined every which way, no handle runs through its ball or through another of the ball', () => {
  let hoops = 0;
  for (const sig of ['oo', 'ooo', 'o22', 'oo2', 'oo22', 'oof', 'oox', 'o222']) for (let run = 0; run < 2; run++) {
    const m = makeModel(sig), R = rng(31 * run + sig.length);
    let L = build(viewOf(m));
    for (let step = 0; step < 7; step++) {
      const cuts = cutsOf(m).filter((c) => { const q = m.st.cuts[c.id]; return q && q.o === undefined && q.mir === undefined && !q.open && q.cross === undefined; });
      if (cuts.length && R() < 0.5) { const c = cuts[Math.floor(R() * cuts.length)]; doJoin(m, c.id); const ph = planJoin(L, viewOf(m), c.id); L = retarget(ph[ph.length - 1].to, viewOf(m)); }
      else {
        const big = piecesOf(m).filter((p) => p.ends && p.ends.length >= 4);
        if (!big.length) continue;
        const { ends } = big[Math.floor(R() * big.length)], x = ends[Math.floor(R() * ends.length)], y = ends[(ends.indexOf(x) + 1 + Math.floor(R() * (ends.length - 1))) % ends.length];
        let r;
        try { r = doCut(m, x, y); } catch { continue; }
        const ph = planCut(L, viewOf(m), { x: keyOf(x), y: keyOf(y), id: r.id, toward: [0, 1, 0] });
        L = retarget(ph[ph.length - 1].to, viewOf(m));
      }
      // as the scissors leave it, and as an address that says nothing of the layout opens it
      for (const layout of [L, build(viewOf(m))]) {
        const P = pose(layout, viewOf(m));
        for (const t of P.tubes) if (t.a.piece === t.b.piece && dist(t.path[(t.path.length - 1) / 2], tubePath(t.a, t.b)[24]) > 0.01) hoops++;
        for (const h of clear({ ...P, tubes: P.tubes.filter((t) => t.a.piece === t.b.piece) })) assert.ok(h.ball > -0.06 && h.tube > -0.06, `${sig} run ${run} step ${step}: ${JSON.stringify(h)}`);
      }
    }
  }
  assert.ok(hoops > 20, `only ${hoops} handles went round`);
});

test('no handle jumps while a ball with hoops is cut in two, or joined again', () => {
  const far = (P, Q) => Math.max(...P.tubes.map((t) => Math.max(...[...Array(49).keys()].map((k) => { const at = (path) => path[(k * (path.length - 1)) / 48]; return dist(at(t.path), at(Q.tubes.find((u) => u.c === t.c).path)); }))));
  for (const [i, j] of [[0, 1], [0, 2], [1, 3]]) {
    const m = decode(KLEIN), L0 = build(viewOf(m)), ends = piecesOf(m)[0].ends;
    let was = pose(L0, viewOf(m));
    const r = doCut(m, ends[i], ends[j]), view = viewOf(m), cut = planCut(L0, view, { x: keyOf(ends[i]), y: keyOf(ends[j]), id: r.id, toward: [0, 1, 0] });
    const play = (phases) => { for (const ph of phases) for (let k = 0; k <= 40; k++) { const u = k / 40, P = pose(mix(ph.from, ph.to, u * u * (3 - 2 * u)), view); assert.ok(far(was, P) < 0.3, `${keyOf(ends[i])} ${keyOf(ends[j])}: ${far(was, P).toFixed(2)} in a fortieth`); was = P; } };
    play(cut);
    play(planJoin(retarget(cut[cut.length - 1].to, view), view, r.id));
  }
});
