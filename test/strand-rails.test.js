// The red rail of a mirror beside a strand of the weave, and not over it (src/strand-rails.js).
//
// Found on Wed 30 Dec 2026 in a pass over all closed shapes (Hub #664), under his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app": in the Weave ∗332, ∗222, 3∗2, ∗22 and ∗ were bare black. Their strands
// run on their mirrors, and the half that the shape has of each lay under the rail. The class: every rim of every closed shape along which a strand of its Weave or Kagome runs.
import test from 'node:test';
import assert from 'node:assert/strict';

import { precoded } from '../tools/jets-list.mjs';
import { makeModel, setLen } from '../src/model.js';
import { printedNow } from '../src/body-figure.js';
import { standing } from '../src/gl3-printed.js';
import { wovenOn } from '../src/weave-copies.js';
import { weaveOn } from '../src/page-weave.js';
import { bandOf, classAlong, linesOf } from '../src/weave.js';
import { scene } from '../src/pattern.js';
import { apply, inv, mdot, mul } from '../src/hyp.js';
import { PLANES } from '../src/three-planes.js';
import { RAIL } from '../src/drawing-lines.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { openShape, makeSome } from '../src/open-unfold.js';
import { REACHES, outOfOpen, strandsOnRims } from '../src/strand-rails.js';

const TH = { front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95], hi: [1, 0.84, 0.25], cut: [0.2, 0.7, 0.7], mirror: [0.9, 0.2, 0.2] };
const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), off = (a, b) => Math.hypot(...sub(a, b));
const at3 = (list, i) => [list[3 * i], list[3 * i + 1], list[3 * i + 2]];

/** A closed shape that has a mirror: its record, its sheet's points where it stands, its rims, and the weave on it. */
function shapeOf(k, change = null) {
  const m = makeModel(k); change?.(m);
  const record = printedNow(m, null);
  if (!record || !(record.rails?.length || record.brims)) return null;
  const W = m.kind === 'H' ? weaveOn(m) : wovenOn(m), { pos, uv, tri } = record.mesh.at(1), { r, u, e } = standing(record);
  if (!W) return null;
  const world = (p) => [0, 1, 2].map((i) => r[i] * p[0] + u[i] * p[1] + e[i] * p[2]);
  const strands = { W, along: (x, y) => classAlong(m, W, x, y), much: (c) => (W.bands ? 1 : bandOf(W, c).half / W.W0) };
  return { k, m, record, W, uv, tri, strands, place: (i) => world(at3(pos, i)), rims: record.rails ?? record.brims.map((points) => ({ points: points.map(world), closed: true })), sheet: { kappa: record.kappa ?? 0, home: record.home, uv, tri } };
}
const ALL = precoded().filter((k) => k.includes('*')).map((k) => shapeOf(k)).filter(Boolean);

/** The edges of a sheet that one triangle alone has. */
function borderOf(tri) {
  const once = new Map();
  for (let j = 0; j < tri.length; j++) { const a = tri[j], b = tri[j % 3 === 2 ? j - 2 : j + 1], w = a < b ? `${a} ${b}` : `${b} ${a}`; once.set(w, once.has(w) ? null : [a, b]); }
  return [...once.values()].filter(Boolean);
}
const fromStretch = (p, a, b) => { const v = sub(b, a), w = sub(p, a), long = dot(v, v), s = long ? Math.max(0, Math.min(1, dot(v, w) / long)) : 0; return Math.hypot(...w.map((x, i) => x - s * v[i])); };
const fromLine = (p, { points: l, closed }) => { let d = Infinity; for (let i = closed ? 0 : 1; i < l.length; i++) d = Math.min(d, fromStretch(p, l.at(i - 1), l[i])); return d; };

/** Does a strand run along the edge from i to j of the sheet's border? Asked of the lines that the Pattern draws, and not of the class. */
function strandAt({ m, record, W, uv }) {
  const place = (i) => PLANES[record.kappa ?? 0].lift(uv[2 * i], uv[2 * i + 1]), near = (n, p) => Math.abs(dot(n, p)) < 1e-3;
  if (m.kind === 'S') return (i, j) => { const [x, y] = [i, j].map((q) => apply(record.home, place(q))); return W.bands.some(({ n }) => near(n, x) && near(n, y)); };
  if (m.st.elementary) return () => m.st.elementary === 'f*';
  const V = m.st.view, drawn = m.kind === 'H' ? linesOf(m, W, scene(m, 5, { cache: false, skipSegs: true }).tiles, 5).map(({ n }) => [n[0], n[1], -n[2]]) : linesOf(m, W, null, 14).map(({ p, t }) => { const l = Math.hypot(...t.slice(0, 2)), n = [-t[1] / l, t[0] / l]; return [...n, -n[0] * p[0] - n[1] * p[1]]; });
  return (i, j) => { const [x, y] = [i, j].map((q) => apply(mul(V, record.home), place(q))); return drawn.some((n) => Math.abs(dot(n, x)) < 1e-3 * x[2] && Math.abs(dot(n, y)) < 1e-3 * y[2]); };
}

/** The figure as the stage lays it: the middle of each ring of its red lines. */
function railsLaid(record, beside) {
  const fig = createFigureMesh(), rings = [];
  fig.clear();
  fig.lay({ pieces: [{ shape: 'model', model: record.id }] }, {}, TH, { cuff: 0, coarse: false, printed: record, beside, tubeLines: [] });
  const { pverts: P } = fig;
  let first = Infinity; for (let i = fig.linesFrom; i < fig.pi; i++) first = Math.min(first, fig.pidx[i]);
  for (let i = first; i + 8 <= fig.pn; i += 8) { const c = [0, 0, 0]; for (let j = 0; j < 8; j++) for (let d = 0; d < 3; d++) c[d] += P[12 * (i + j) + d] / 8; rings.push(c); }
  return { rings, all: P.slice(0, 12 * fig.pn) };
}

/** The border along the rims, stretch by stretch: { p, q, mid, runs }: does a strand run there? (Not the few that are shorter than a sixth of the rail, nor those that run across it, where the sheet was cut or has a step) */
const known = new Map();
function rimOf(s) {
  if (known.has(s.k)) return known.get(s.k);
  const runs = strandAt(s), out = [];
  for (const [a, b] of borderOf(s.tri)) {
    const p = s.place(a), q = s.place(b), mid = p.map((v, i) => (v + q[i]) / 2), long = off(p, q);
    if (long < RAIL / 6) continue;
    for (const { points: l, closed } of s.rims) for (let i = closed ? 0 : 1, on = false; i < l.length && !on; i++) {
      const c = l.at(i - 1), d = l[i], way = off(c, d);
      if (way && fromStretch(mid, c, d) < 0.01 && Math.abs(dot(sub(q, p), sub(d, c))) > 0.8 * long * way) { on = true; out.push({ p, q, mid, runs: runs(a, b), a, b }); }
    }
  }
  known.set(s.k, out);
  return out;
}

const STEPPED = new Set(['2*2', '2*3']);
test('along every mirror on which a strand runs the rail lies beside the sheet, and touches it', () => {
  const said = [], has = [];
  let edges = 0;
  for (const s of ALL) {
    const on = strandsOnRims(s.sheet, s.strands), rim = rimOf(s), bare = rim.filter(({ runs }) => !runs);
    // (beside a side that has none the other's rail lies over the sheet, and that has its end there)
    const its = rim.filter(({ runs, mid }) => runs && !bare.some(({ p, q }) => fromStretch(mid, p, q) < 2.5 * RAIL));
    if (!its.length) continue;
    has.push(s.k); edges += its.length;
    if (!on) { said.push(`${s.k}: the rail lies over the strands`); continue; }
    const { rings } = railsLaid(s.record, on);
    const amiss = its.filter(({ mid }) => {
      // (how far the middle of the rail is from the edge there: nearer than its own half it covers some of the strand, and farther off there is a gap)
      let far = Infinity; for (let i = 1; i < rings.length; i++) if (off(rings[i - 1], rings[i]) < 0.3) far = Math.min(far, fromStretch(mid, rings[i - 1], rings[i]));
      return !(far > 0.85 * RAIL && far < 1.3 * RAIL);
    });
    // (the rims of 2∗2 and 2∗3 have a step opposite their corner, and the rail with them: there it crosses from the one side to the other)
    if (amiss.length > (STEPPED.has(s.k) ? 4 : 0)) said.push(`${s.k}: the rail lies over the sheet, or off it, along ${amiss.length} of ${its.length} edges, the first ${amiss[0].a}-${amiss[0].b}`);
  }
  assert.deepEqual(said, []);
  // (the count is told, that the class is not found empty one day)
  assert.ok(has.length >= 40 && edges > 2500, `${has.length} surfaces, ${edges} edges`);
  for (const k of ['*332', '*222', '3*2', '2*2', '2*3', '*22', '*33', '*', '*223', '*225', '*226', '*532', '*432', '*22*', '*2223', '*2225', '*22222', '**', '*x']) assert.ok(has.includes(k), k);
});

test('along a mirror on which none runs no rail has moved', () => {
  let sides = 0;
  for (const s of ALL) {
    const on = strandsOnRims(s.sheet, s.strands), rim = rimOf(s), its = rim.filter(({ runs }) => runs), bare = rim.filter(({ runs, mid }, i) => !runs && i % 5 === 0 && !its.some(({ p, q }) => fromStretch(mid, p, q) < 3 * RAIL));
    if (!bare.length || !on) continue;
    const was = railsLaid(s.record, null).rings, now = railsLaid(s.record, on).rings, near = (list, p) => list.reduce((d, c) => Math.min(d, off(c, p)), Infinity);
    sides++;
    for (const { mid, a, b } of bare) assert.ok(Math.abs(near(now, mid) - near(was, mid)) < 1e-6, `${s.k}, edge ${a}-${b}`);
  }
  assert.ok(sides >= 5, `${sides}`);
  // (and where none runs on any, the stage is told of nothing)
  for (const s of ALL) if (!rimOf(s).some(({ runs }) => runs)) { const on = strandsOnRims(s.sheet, s.strands); if (on) assert.deepEqual(railsLaid(s.record, on).all, railsLaid(s.record, null).all, s.k); }
});

test('the moved rail is one line: no thorn at a corner, and nothing of it farther off than the stage is told', () => {
  for (const s of ALL) {
    const on = strandsOnRims(s.sheet, s.strands); if (!on) continue;
    const { rings, all } = railsLaid(s.record, on), by = Math.ceil(rings.length / 300);
    assert.ok(all.every(Number.isFinite), s.k);
    // (a cross-cap's seam is laid with them, and is no rail)
    rings.forEach((c, i) => { if (i % by) return; const d = s.rims.reduce((least, l) => Math.min(least, fromLine(c, l)), Infinity); assert.ok(d < (REACHES - 1) * RAIL + 1e-6 || d > 5 * RAIL, `${s.k}: ${(d / RAIL).toFixed(2)}`); });
  }
});

test('as a strand narrows to nothing under a Length the rail comes back over the edge, and never leaps', () => {
  // (∗2223 has its cut from side to side: made short, that is the only strand, and the two that run along its mirrors go)
  let went = 0;
  for (const k of ['*2223', '*22222', '*2225']) {
    let was = null, least = 1, most = 0;
    const first = Object.keys(makeModel(k).st.cuts)[0], L0 = makeModel(k).st.cuts[first].len;
    for (let x = 0.4; x < 2.2; x += 0.01) {
      const s = shapeOf(k, (m) => setLen(m, first, x * L0)), on = strandsOnRims(s.sheet, s.strands), { lift } = PLANES[1];
      // (told of each side by its share before it is rounded, which is what the rail goes by)
      const much = borderOf(s.tri).reduce((sum, [a, b]) => { const c = s.strands.along(apply(s.record.home, lift(s.uv[2 * a], s.uv[2 * a + 1])), apply(s.record.home, lift(s.uv[2 * b], s.uv[2 * b + 1]))); return sum.set(`${a} ${b}`, c < 0 ? 0 : Math.min(1, s.strands.much(c) / 0.15)); }, new Map());
      for (const [e, v] of much) { if (was) assert.ok(Math.abs(v - was.get(e)) < 0.45, `${k} at ${x.toFixed(2)}: ${was.get(e)} → ${v}`); least = Math.min(least, v); most = Math.max(most, v); if (v > 0 && v < 1) went++; }
      assert.equal(!!on, [...much.values()].some((v) => v >= 0.05), `${k} at ${x.toFixed(2)}`);
      was = much;
    }
    assert.ok(most === 1 && least === 0, k);
  }
  assert.ok(went > 0);
});

test('a shape that opens has its rails beside its strands from the first move on, and as it lies half open', () => {
  let lines = 0;
  for (const k of ['*332', '2*22', '*x', '*22*', '*22222', '**']) {
    const s = shapeOf(k); while (makeSome(s.m, 1000));
    // (the strip of ∗∗ rolls out as it is)
    const open = openShape(s.m, s.record, true) ?? s.record, rails = open.opens ? open.rails : open.rims, on = strandsOnRims({ kappa: open.kappa ?? 0, home: open.home, uv: open.uv, tri: open.tri }, s.strands);
    assert.ok(on && rails, k);
    for (const t of [0.998, 0.4]) {
      const mesh = open.mesh.at(t), outs = outOfOpen(rails.lines, mesh, on), at = (i) => at3(mesh.pos, i);
      rails.lines.forEach(({ points, closed }, j) => {
        if (!outs[j]) return;
        if (t < 0.5) lines++;
        assert.equal(outs[j].length, points.length, k);
        for (const v of outs[j]) assert.ok(v.every(Number.isFinite) && Math.hypot(...v) < REACHES - 1 + 1e-9, k);
        // (half a rail's thickness out from the middle of an edge there is nothing of the sheet any nearer than the edge itself)
        for (let i = 3; i < points.length - (closed ? 0 : 1); i += 11) {
          const a = at(points[i]), b = at(points[(i + 1) % points.length]), mid = a.map((v, d) => (v + b[d]) / 2), out = outs[j][i].map((v, d) => (v + outs[j][(i + 1) % points.length][d]) / 2);
          if (Math.hypot(...out) < 0.5 || Math.hypot(...out) > 1.05) continue;
          const by = 0.02, there = mid.map((v, d) => v + by * out[d]);
          let inside = 0; for (let n = 0; n < mesh.pos.length / 3; n++) if (off(at(n), there) < 0.6 * by) inside++;
          assert.equal(inside, 0, `${k} at ${t}: point ${i} of a rail goes into the sheet`);
        }
      });
    }
  }
  assert.ok(lines >= 6, `${lines} lines`);
});

test('the class of the weave that runs through two places is one that the Pattern draws there', () => {
  for (const s of ALL.filter(({ m }) => m.kind === 'H' && !m.st.elementary)) {
    const { lift } = PLANES[1], { geo, st } = s.m, back = inv(st.view);
    const drawn = linesOf(s.m, s.W, scene(s.m, 3, { cache: false, skipSegs: true }).tiles, 3);
    // (two places of each line that is drawn, told with the view taken off)
    for (const { n, k } of drawn.slice(0, 12)) {
      const [f, t] = [[-n[0] * n[2], -n[1] * n[2]], [-n[1], n[0]]], foot = lift(0, 0).map((v, i) => [f[0], f[1], 1 - n[2] * n[2]][i] || v), l = Math.sqrt(Math.max(1e-9, -mdot(foot, foot)));
      const p = foot.map((v) => v / l), w = Math.hypot(...t) || 1, q = [p[0] * Math.cosh(0.1) + (t[0] / w) * Math.sinh(0.1), p[1] * Math.cosh(0.1) + (t[1] / w) * Math.sinh(0.1), 0];
      q[2] = Math.hypot(1, q[0], q[1]);
      if (Math.abs(mdot(n, p)) > 1e-6 || Math.abs(mdot(n, q)) > 1e-3) continue;
      const found = classAlong(s.m, s.W, apply(back, p), apply(back, q));
      assert.equal(s.W.classes[found]?.key, s.W.classes[k].key, `${s.k}`);
    }
    assert.ok(geo);
  }
});
