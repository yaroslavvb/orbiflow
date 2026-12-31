// A generator that is a mirror is lit from the one corner on it to the next, or all round where it has none, and every copy of it, and no other mirror (tc-mirror.js, tc-over.js, tc-copies.js, gen-omit.js). Found by a pass over the live page on
// Wed 30 Dec 2026 (his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app"): on 4∗2, 3∗3 and 2∗22 the row of a mirror lit a half to three quarters of it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { mirrorStretch } from '../src/tc-mirror.js';
import { tcGenShapes } from '../src/tc-over.js';
import { copiesInView, figureCopies, figureOf, flatCopies, footH } from '../src/tc-copies.js';
import { createGenOmit, filterMarksForOmit } from '../src/gen-omit.js';
import { ownWalls, tcGenSets, tcGroup, tcLocate } from '../src/tc-kernel.js';
import { apply3, cellPoint, cross3, describeIso, dirichletCell, dot3, fixOf, gapOf, invIso, mul3, onH, unit3 } from '../src/tc-group.js';
import { mcross, mdot, rot, tx, unitLn } from '../src/hyp.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { decode, makeModel, refresh, setLen } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { precoded } from '../tools/jets-list.mjs';

/** Names that are typed and in no list: a cone point, a handle, a cross-cap, another mirror, a cusp or a funnel beside a mirror with none to seven corners. */
const TYPED = '333* 4*4 6*2 2*2*2 *2*3 o*22 3*3*3 f*2 iix 2*x 3*x 22*x *2x *22x *2345 *234567 2*2222 3*222 4*22 2*234 oo* oo** oo*2 o*23 iii* 2i* *iiii *22ii *2i2i ***** **** *2** *2*2 *2*2*2 ff* f** 22f* 23*45 5*3 7*2 2*2*3 22*3 33*3 xx*2 o*3 o*333 i*2 i*23 2*i2 *2*i *3*4*5 f*22 f*i of*2 f*2323 *23*2 2i*2323 *23*4 *22|* *2|*3 *2|*22'.split(' ');

const FEW = { E: 6, S: 7, H: 13 };
function* mirrorsOf(sigs) {
  for (const sig of sigs) {
    const m = /=/.test(sig) ? decode(sig) : makeModel(sig), base = m && m.kind !== 'B' && baseFluidDomain(m), grp = base && tcGroup(base);
    if (!grp) continue;
    for (const [s, set] of tcGenSets(base).entries()) for (const [i, g] of set.entries()) if (g.what.type === 'mirror') yield { name: `${sig}, set ${s}, mirror ${i}`, sig, m, base, grp, g, set: s };
  }
}
const shapesOf = ({ grp, g }) => tcGenShapes(grp.kind, grp.p0, grp.faces, g.M, { walls: ownWalls(grp), scale: grp.scale });
const homeOf = ({ kind, p0, scale }, W) => ({ kind, N: 1, mul: [0], p0, scale, walls: W.map((F) => ({ g: F, gInv: invIso(kind, F), w: fixOf(kind)(apply3(F, p0)), vi: 0 })) });

/**
 * The truth, told another way than the page does: the mirror's line is gone along from the foot of the piece's own point in small steps, and at each the copy of the piece there says which other mirrors cross the line hard by. { from, to }: how far the nearest is on
 * either side, Infinity where there is none; at(t): the place so far along.
 */
function cornersOn(grp, M) {
  const { kind, p0, scale } = grp, W = ownWalls(grp), fix = fixOf(kind), { axis } = describeIso(kind, M), mirrors = W.filter((F) => describeIso(kind, F).type === 'mirror'), home = homeOf(grp, W);
  let c0, d;
  if (kind === 'H') ({ c0, d } = footH(axis, p0));
  else if (kind === 'S') { const k = dot3(p0, axis); c0 = unit3(p0.map((x, i) => x - k * axis[i])); d = cross3(axis, c0); }
  else { const { at, dir } = axis, t = (p0[0] - at[0]) * dir[0] + (p0[1] - at[1]) * dir[1]; c0 = [at[0] + t * dir[0], at[1] + t * dir[1], 1]; d = [dir[0], dir[1], 0]; }
  const mix = (a, b) => c0.map((x, i) => a * x + b * d[i]), at = (t) => (kind === 'H' ? fix(mix(Math.cosh(t), Math.sinh(t))) : kind === 'S' ? fix(mix(Math.cos(t), Math.sin(t))) : [c0[0] + t * d[0], c0[1] + t * d[1], 1]);
  const crossing = (R, t) => {
    const a = describeIso(kind, R).axis;
    if (kind === 'E') { const n = [-a.dir[1], a.dir[0]], den = d[0] * n[0] + d[1] * n[1]; return Math.abs(den) < 1e-6 ? Infinity : ((a.at[0] - c0[0]) * n[0] + (a.at[1] - c0[1]) * n[1]) / den; }
    if (kind === 'S') { const u = dot3(c0, a), v = dot3(d, a), s = Math.atan2(-u, v); return Math.hypot(u, v) < 1e-6 ? Infinity : s + Math.PI * Math.round((t - s) / Math.PI); }
    const u = mdot(c0, a), v = mdot(d, a);
    return Math.abs(v) <= Math.abs(u) * (1 + 1e-12) || Math.abs(v) < 1e-9 ? Infinity : Math.atanh(-u / v);
  };
  const h = kind === 'E' ? 0.01 * scale : 0.02, most = FEW[kind] * (kind === 'E' ? scale : 1);
  const go = (s) => {
    for (let t = 0; t <= most; t += h) {
      const { g } = tcLocate(home, at(s * t), 4000), gi = invIso(kind, g);
      const next = Math.min(...mirrors.map((F) => crossing(mul3(g, mul3(F, gi)), s * t)).filter((x) => Math.abs(x - s * t) < 2 * h && s * x > 1e-7).map((x) => s * x));
      if (next < Infinity) return next;
    }
    return Infinity;
  };
  return { from: go(-1), to: go(1), at };
}

test('a mirror is lit from the one corner on it to the next, on every surface that has one', () => {
  let n = 0;
  for (const s of mirrorsOf([...precoded(), ...TYPED])) {
    const { kind, scale } = s.grp, { wall } = shapesOf(s), { from, to, at } = cornersOn(s.grp, s.g.M), ends = [from < Infinity && at(-from), to < Infinity && at(to)].filter(Boolean), whole = from + to;
    const type = !ends.length ? null : ends.length < 2 ? (kind === 'S' ? 'semi' : 'ray') : kind === 'S' && Math.abs(whole - Math.PI) < 1e-6 ? 'semi' : 'seg';
    assert.equal(wall?.type ?? null, type, s.name);
    if (type === 'seg') assert.ok(Math.abs(gapOf(kind, wall.a, wall.b) / whole - 1) < 1e-3, `${s.name}: ${gapOf(kind, wall.a, wall.b)} of ${whole}`);
    for (const e of ends) assert.ok([wall.a, wall.b].some((x) => x && gapOf(kind, x, e) < 1e-3 * (kind === 'E' ? scale : 1)), `${s.name}: it ends at the corner`);
    // (and it goes the way that the mirror does)
    if (type === 'ray') { const u = at(from < Infinity ? 0.1 - from : to - 0.1), v = [u[0] - wall.a[0], u[1] - wall.a[1], u[2] - wall.a[2]]; assert.ok((kind === 'H' ? mdot(v, wall.d) : dot3(v, wall.d)) > 0, `${s.name}: its way`); }
    if (type === 'semi') assert.ok(dot3(wall.m, at(0)) > 0 && Math.abs(dot3(wall.m, wall.a)) < 1e-9 && Math.abs(dot3(wall.m, describeIso(kind, s.g.M).axis)) < 1e-9, `${s.name}: its way round`);
    n++;
  }
  assert.ok(n > 300, `${n} mirrors`);
});

test('and so under a slider, whichever sides the piece has by then', () => {
  let n = 0;
  for (const [sig, by] of [['2*22', 'e=1.6'], ['*2222', 'e=0.4'], ['4*3', ''], ['3*23', ''], ['o*2', ''], ['22*2', ''], ['2*33', ''], ['*23*4', '']]) {
    for (const f of by ? [1] : [0.5, 0.8, 1.4, 2.2]) {
      const m = by ? decode(`k=${sig}&${by}`) : makeModel(sig);
      if (!by) { const cuts = Object.keys(m.st.cuts || {}); if (!cuts.length) continue; for (const id of cuts) setLen(m, id, m.st.cuts[id].len * f); refresh(m); }
      const base = baseFluidDomain(m), grp = tcGroup(base);
      for (const g of tcGenSets(base)[0]) if (g.what.type === 'mirror') {
        const { wall } = shapesOf({ grp, g }), { from, to } = cornersOn(grp, g.M);
        assert.equal(wall?.type === 'seg', from + to < Infinity, `${sig} at ${f}`);
        if (wall?.type === 'seg') assert.ok(Math.abs(gapOf(grp.kind, wall.a, wall.b) / (from + to) - 1) < 1e-3, `${sig} at ${f}`);
        n++;
      }
    }
  }
  assert.ok(n > 25, `${n} mirrors`);
});

/** The sides of the piece that are mirrors, each by three places on it; and which of them are of the mirror M. */
function mirrorSides(grp, M) {
  const { kind, p0, scale } = grp, W = ownWalls(grp), cell = dirichletCell(kind, p0, W), long = kind === 'E' ? scale : 1, sides = [];
  cell.poly.forEach((P, i) => {
    const k = cell.own[i], Q = cell.poly[(i + 1) % cell.poly.length];
    if (k < 0 || describeIso(kind, W[k]).type !== 'mirror') return;
    const [a, b] = [P, Q].map((q) => { const by = Math.max(1, Math.hypot(...q) / (kind === 'H' ? 0.9999 : 6 * scale)); return [q[0] / by, q[1] / by]; });
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-3 * long) sides.push([0.1, 0.5, 0.9].map((t) => cellPoint(kind, p0, cell, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])));
  });
  const { from, to, at } = cornersOn(grp, M), home = homeOf(grp, W), far = 6 * long, lo = -Math.min(from, far), hi = Math.min(to, far), its = new Set();
  for (let i = 1; i < 300; i++) { const x = at(lo + (i / 300) * (hi - lo)), q = fixOf(kind)(apply3(tcLocate(home, x, 4000).f, x)); sides.forEach(([a, , b], j) => { if (gapOf(kind, a, q) + gapOf(kind, q, b) < gapOf(kind, a, b) + 1e-4 * long) its.add(j); }); }
  return { sides, its };
}
/** Is the place x on the stretch w, or on the line l? (On the hyperbolic plane to a tenth of a pixel: the walls that the copies are walked over are right to so much, tc-walls.js) */
function isOn(kind, scale, w, l) {
  if (w?.type === 'seg') return (x) => gapOf(kind, w.a, x) + gapOf(kind, x, w.b) < gapOf(kind, w.a, w.b) + 1e-3 * scale;
  if (w?.type === 'semi') return (x) => Math.abs(dot3(x, cross3(w.a, w.m))) < 1e-4 && dot3(x, w.m) > -1e-6;
  if (w && kind === 'E') return (x) => { const u = [x[0] - w.a[0], x[1] - w.a[1]]; return Math.abs(u[0] * w.d[1] - u[1] * w.d[0]) < 1e-4 * scale && u[0] * w.d[0] + u[1] * w.d[1] > -1e-4 * scale; };
  if (w) { const n = unitLn(mcross(w.a, w.d)); return (x) => Math.abs(mdot(x, n)) < 6e-3 && mdot(x, w.d) > -6e-3; }
  return kind === 'E' ? (x) => Math.abs(l.n[0] * x[0] + l.n[1] * x[1] - l.c) < 1e-4 * scale : kind === 'S' ? (x) => Math.abs(dot3(x, l)) < 1e-4 : (x) => Math.abs(mdot(x, l)) < 6e-3;
}

const W = 900, H = 700;
/** A picture of each geometry, turned and slid: { at(x), mid, reach }. */
function pictureOf({ kind, scale }, k) {
  const R = 0.47 * H, a = 1.1 * k + 0.3;
  if (kind === 'E') { const s = 170 / scale, c = Math.cos(a), n = Math.sin(a), x = 0.31 * k * scale, y = -0.17 * k * scale; return { at: (p) => [W / 2 + s * (c * (p[0] - x) - n * (p[1] - y)), H / 2 - s * (n * (p[0] - x) + c * (p[1] - y))], mid: [x, y, 1], reach: Math.hypot(W, H) / (2 * s) }; }
  if (kind === 'S') { const M = mul3(rot(a), mul3([1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)], rot(2 * a))); return { at: (p) => { const q = apply3(M, p); return q[2] < 0 ? null : [W / 2 + R * q[0], H / 2 - R * q[1]]; }, mid: null }; }
  const M = mul3(rot(a), mul3(tx(-0.6 * k), rot(2 * a))), Mi = invIso('H', M);
  return { at: (p) => { const q = onH(apply3(M, p)); return [W / 2 + (R * q[0]) / (1 + q[2]), H / 2 - (R * q[1]) / (1 + q[2])]; }, mid: onH(apply3(Mi, [0, 0, 1])) };
}

test('every copy of it in the picture is lit, whole, and no other mirror', () => {
  let its = 0, others = 0;
  for (const s of mirrorsOf(['4*2', '3*3', '2*22', '22*', '*x', '*442', '*632', '*2222', '2*i', '*22i', '*4.', '3*2', '2*3', '2*4', '*33', '3*', '*532', '4*3', '3*4', '22*2', '2*222', 'o*2', '*23i', '2*33', 'i*2', 'f*2', '*2|*3', '333*i', '*22*'])) {
    if (s.set) continue;
    const { grp, g } = s, { kind, p0 } = grp, scale = kind === 'E' ? grp.scale : 1, fig = figureOf(kind, p0, g.M, shapesOf(s)), { sides, its: own } = mirrorSides(grp, g.M);
    for (const k of [0, 1, 2]) {
      const { at, mid, reach } = pictureOf({ kind, scale }, k), copies = copiesInView(grp, at, W, H, mid, 2400), c = figureCopies(grp, fig, copies);
      const lit = fig.wall ? [fig.wall, ...c.walls].map((w) => isOn(kind, scale, w)) : [fig.line, ...(kind === 'E' ? flatCopies(grp, fig.line, mid, reach + scale) : c.lines)].map((l) => isOn(kind, scale, null, l));
      for (const { M } of copies.slice(0, 60)) sides.forEach((side, j) => side.forEach((p) => {
        const x = fixOf(kind)(apply3(M, p)), q = at(x);
        // (not by the rim, where two mirrors stand closer to one another than a number of the plane can say)
        if (!q || !(q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H) || (kind === 'H' && x[2] > 30)) return;
        assert.equal(lit.some((f) => f(x)), own.has(j), `${s.name}, picture ${k}: the side ${j} at ${q.map(Math.round)}`);
        if (own.has(j)) its++; else others++;
      }));
    }
  }
  assert.ok(its > 8000 && others > 3000, `${its} places on lit mirrors, ${others} on others`);
});

test('no mirror is lit twice over itself: each copy is laid once, whichever of the piece\'s sides it is met by', () => {
  for (const s of mirrorsOf(['4*2', '3*3', '2*22', '4*3', '3*4', '22*2', 'o*2', '2*222', '2*33'])) {
    const { grp, g } = s, { kind, p0 } = grp, fig = figureOf(kind, p0, g.M, shapesOf(s)), { at, mid } = pictureOf({ kind, scale: kind === 'E' ? grp.scale : 1 }, 1), { walls } = figureCopies(grp, fig, copiesInView(grp, at, W, H, mid, 2400));
    const middles = [fig.wall, ...walls].map((w) => at(kind === 'E' ? [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2, 1] : onH(w.a.map((x, i) => x + w.b[i]).map((x) => x / Math.sqrt(-mdot(w.a.map((v, i) => v + w.b[i]), w.a.map((v, i) => v + w.b[i]))))))).map((q) => q.map((x) => x.toFixed(1)).join());
    assert.equal(new Set(middles).size, middles.length, s.name);
  }
});

test('the pane lays the marks of the same stretches in the same yellow, whole', () => {
  // (a scene has a mirror as a line, or in stretches from corner to corner; each of them is lit or keeps its ink whole)
  for (const [sig, lit, of] of [['4*2', 1, 1], ['3*3', 1, 1], ['2*22', 1, 2], ['4*3', 1, 1], ['3*4', 1, 1], ['2*222', 1, 3], ['o*2', 1, 1], ['22*2', 1, 1], ['*2222', 1, 4]]) {
    for (const s of mirrorsOf([sig])) {
      if (s.set) continue;
      const { m, base, grp, g } = s, fig = figureOf(grp.kind, grp.p0, g.M, shapesOf(s)), P = picToDomMatrix(m, base), fromMat = m.kind === 'H' ? (base.mid ? mul3(base.midInv, P.M) : P.M) : invIso('E', m.st.view), sc = scene(m, m.kind === 'H' ? 3 : 7);
      const omit = createGenOmit(grp.kind, grp, g.M, fig.wall, fig.ways), got = filterMarksForOmit(omit, fromMat, sc), marks = [...(got.lines || []).filter((l) => l.mirror), ...(got.segs || [])], yellow = marks.filter((l) => l.lit);
      if (lit === of) assert.equal(yellow.length, marks.length, `${sig}: its one mirror`); else assert.ok(yellow.length > 0 && yellow.length < marks.length, `${sig}: ${yellow.length} of ${marks.length}`);
    }
  }
});

test('one that is told at another copy is lit there, from corner to corner: the stretch that the piece\'s own point stands over, by which it is named', () => {
  let n = 0;
  for (const s of mirrorsOf(['4*2', '2*22', '*632', '3*2', '*532', '4*3', '2*222', '*2|*3', '2*i'])) {
    const { grp, g } = s, { kind, p0, scale } = grp, W = ownWalls(grp);
    for (const [i, C] of W.entries()) {
      const M = mul3(C, mul3(g.M, invIso(kind, C))), got = mirrorStretch(kind, p0, W, M, scale), { from, to } = cornersOn(grp, M);
      assert.ok(got, `${s.name}, over the side ${i}`);
      assert.equal(got.wall ? got.wall.type : null, from + to < Infinity ? (kind === 'S' && Math.abs(from + to - Math.PI) < 1e-6 ? 'semi' : 'seg') : from < Infinity || to < Infinity ? 'ray' : null, `${s.name}, over the side ${i}`);
      if (got.wall?.type === 'seg') assert.ok(Math.abs(gapOf(kind, got.wall.a, got.wall.b) / (from + to) - 1) < 1e-3, `${s.name}, over the side ${i}`);
      n++;
    }
  }
  assert.ok(n > 60, `${n}`);
  assert.equal(mirrorStretch('E', [0.1, 0.2, 1], [[1, 0, 1, 0, 1, 0, 0, 0, 1]], [1, 0, 1, 0, 1, 0, 0, 0, 1]), null, 'a slide is no mirror');
});
