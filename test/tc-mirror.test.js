// A generator that is a mirror is lit from the one corner on it to the next, or all round where it has none, and every copy of it, and no other mirror (tc-mirror.js, tc-over.js, tc-copies.js, gen-omit.js). Found by a pass over the live page on
// Wed 30 Dec 2026 (his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app"): on 4∗2, 3∗3 and 2∗22 the row of a mirror lit a half to three quarters of it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { mirrorStretch } from '../src/tc-mirror.js';
import { createTcOverlay, OWN, tcGenShapes } from '../src/tc-over.js';
import { copiesInView, figureCopies, figureOf, flatCopies, footH } from '../src/tc-copies.js';
import { createGenOmit, filterMarksForOmit } from '../src/gen-omit.js';
import { ownWalls, tcGenSets, tcGroup, tcLocate } from '../src/tc-kernel.js';
import { apply3, cellPoint, cross3, describeIso, dirichletCell, dot3, fixOf, gapOf, invIso, mul3, onH, unit3 } from '../src/tc-group.js';
import { mcross, mdot, rot, tx, unitLn } from '../src/hyp.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { decode, makeModel, refresh, setLen } from '../src/model.js';
import { LIT_INK, markMost } from '../src/marks.js';
import { scene } from '../src/pattern.js';
import { precoded } from '../tools/jets-list.mjs';
import { chartPane, chartsOf } from './support/chart-pane.js';
import { litCanvas } from './support/lit-canvas.js';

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
 * either side, Infinity where there is none; at(t): the place so far along. (Each step is made in the frame of the copy that one is in, and over a side of it the place and the way are carried into the next. So no number grows, however far one goes)
 */
function cornersOn(grp, M) {
  const { kind, p0, scale } = grp, W = ownWalls(grp), fix = fixOf(kind), { axis } = describeIso(kind, M), mirrors = W.map((F) => describeIso(kind, F)).filter(({ type }) => type === 'mirror').map((w) => w.axis), home = homeOf(grp, W);
  let c0, d;
  if (kind === 'H') ({ c0, d } = footH(axis, p0));
  else if (kind === 'S') { const k = dot3(p0, axis); c0 = unit3(p0.map((x, i) => x - k * axis[i])); d = cross3(axis, c0); }
  else { const { at, dir } = axis, t = (p0[0] - at[0]) * dir[0] + (p0[1] - at[1]) * dir[1]; c0 = [at[0] + t * dir[0], at[1] + t * dir[1], 1]; d = [dir[0], dir[1], 0]; }
  const [ch, sh, back] = kind === 'H' ? [Math.cosh, Math.sinh, 1] : [Math.cos, Math.sin, -1], mix = (x, a, v, b) => x.map((u, i) => a * u + b * v[i]);
  /** The place t on from x in the direction v; and the direction there. */
  const on = (x, v, t) => (kind === 'E' ? [mix(x, 1, v, t), v] : [mix(x, ch(t), v, sh(t)), mix(x, back * sh(t), v, ch(t))]), at = (t) => fix(on(c0, d, t)[0]);
  const whole = (x, v) => { if (kind === 'E') return [x, v]; const y = fix(x), by = kind === 'H' ? mdot : dot3, w = mix(v, 1, y, back * by(v, y)), l = Math.sqrt(by(w, w)); return [y, w.map((u) => u / l)]; };
  /** How far on from x, in the direction v, the mirror with the axis a crosses the way. (The mirror itself, which one goes along, crosses it nowhere) */
  const crossing = (x, v, a) => {
    if (kind === 'E') { const n = [-a.dir[1], a.dir[0]], den = v[0] * n[0] + v[1] * n[1]; return Math.abs(den) < 0.03 ? Infinity : ((a.at[0] - x[0]) * n[0] + (a.at[1] - x[1]) * n[1]) / den; }
    const by = kind === 'H' ? mdot : dot3, p = by(x, a), q = by(v, a);
    if (Math.abs(q) < 0.03) return Infinity;
    return kind === 'S' ? Math.atan(-p / q) : Math.abs(p) >= Math.abs(q) ? Infinity : Math.atanh(-p / q);
  };
  const h = kind === 'E' ? 0.01 * scale : 0.02, most = FEW[kind] * (kind === 'E' ? scale : 1);
  const go = (way) => {
    let { f } = tcLocate(home, c0, 4000), [x, v] = whole(apply3(f, c0), apply3(f, d).map((u) => way * u));
    for (let t = 0; t <= most; t += h) {
      const next = Math.min(...mirrors.map((a) => crossing(x, v, a)).filter((s) => Math.abs(s) < 2 * h).map((s) => t + s).filter((s) => s > 1e-7));
      if (next < Infinity) return next;
      const [y, w] = on(x, v, h);
      ({ f } = tcLocate(home, fix(y), 4000)); [x, v] = whole(apply3(f, y), apply3(f, w));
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
  let n = 0, far = 0;
  for (const [sig, by, at = [0.5, 0.8, 1.4, 2.2]] of [['2*22', 'e=1.6'], ['*2222', 'e=0.4'], ['4*3', ''], ['3*23', ''], ['o*2', ''], ['22*2', ''], ['2*33', ''], ['*23*4', ''], ['*22222222', '', [0.3]], ['*234567', '', [0.4]]]) {
    for (const f of by ? [1] : at) {
      const m = by ? decode(`k=${sig}&${by}`) : makeModel(sig);
      if (!by) { const cuts = Object.keys(m.st.cuts || {}); if (!cuts.length) continue; for (const id of cuts) setLen(m, id, m.st.cuts[id].len * f); refresh(m); }
      const base = baseFluidDomain(m), grp = tcGroup(base);
      for (const g of tcGenSets(base)[0]) if (g.what.type === 'mirror') {
        const { wall } = shapesOf({ grp, g }), { from, to } = cornersOn(grp, g.M);
        assert.equal(wall?.type === 'seg', from + to < Infinity, `${sig} at ${f}`);
        if (wall?.type === 'seg') assert.ok(Math.abs(gapOf(grp.kind, wall.a, wall.b) / (from + to) - 1) < 1e-3, `${sig} at ${f}`);
        n++; if (wall?.type === 'seg' && Math.max(wall.a[2], wall.b[2]) > 200) far++;
      }
    }
  }
  // (drawn in so, a corner of the last two lies six units off and more, by the rim of the disc: there it is a corner still)
  assert.ok(n > 40 && far > 5, `${n} mirrors, ${far} with a corner by the rim`);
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
      const M = mul3(C, mul3(g.M, invIso(kind, C))), got = mirrorStretch(kind, p0, W, M, scale), { from, to, at } = cornersOn(grp, M);
      assert.ok(got, `${s.name}, over the side ${i}`);
      assert.equal(got.wall ? got.wall.type : null, from + to < Infinity ? (kind === 'S' && Math.abs(from + to - Math.PI) < 1e-6 ? 'semi' : 'seg') : from < Infinity || to < Infinity ? 'ray' : null, `${s.name}, over the side ${i}`);
      if (got.wall?.type === 'seg') assert.ok(Math.abs(gapOf(kind, got.wall.a, got.wall.b) / (from + to) - 1) < 1e-3, `${s.name}, over the side ${i}`);
      for (const e of [from < Infinity && at(-from), to < Infinity && at(to)]) if (e) assert.ok([got.wall.a, got.wall.b].some((x) => x && gapOf(kind, x, e) < 1e-3 * (kind === 'E' ? scale : 1)), `${s.name}, over the side ${i}: it lies there, and is not the one at home`);
      n++;
    }
  }
  assert.ok(n > 60, `${n}`);
  assert.equal(mirrorStretch('E', [0.1, 0.2, 1], [[1, 0, 1, 0, 1, 0, 0, 0, 1]], [1, 0, 1, 0, 1, 0, 0, 0, 1]), null, 'a slide is no mirror');
});

// ---- the page's own overlay, over a pane in any chart that has no canvas

/** The generator that s has, lit by the page's overlay: { over, its (the lines of its own ink that are as strong as can be: the generator's own), put(x) (where a place of the piece's frame is drawn) }. */
function litBy({ m, base, grp, g }, chart = chartsOf(m)[0]) {
  globalThis.window = { devicePixelRatio: 1 };
  const canvas = litCanvas(), pane = chartPane(m, chart, { W, H }), yellow = [1, 3, 5].map((i) => parseInt(LIT_INK.slice(i, i + 2), 16) / 255); let slack = null;
  const over = createTcOverlay({ canvas: { getContext: () => canvas.ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true }, getModel: () => m, getDomain: () => base, getGroup: () => grp, getDisc: () => pane, picToDom: picToDomMatrix, defer: (f) => { slack = f; } });
  over.show(g.M); while (slack) { const f = slack; slack = null; if (f() === true) slack = f; } over.frame(1000, null, true);
  const { kind } = grp, P = picToDomMatrix(m, base), to = kind === 'H' ? invIso('H', base.mid ? mul3(base.midInv, P.M) : P.M) : kind === 'E' ? m.st.view : P.view;
  return { over, put: (x) => pane.toScreen(fixOf(kind)(apply3(to, x))), its: canvas.ops.filter((o) => o.line && o.a === 1 && o.rgb.every((v, i) => Math.abs(v - yellow[i]) < 0.01)) };
}

test('a mirror that is pointed at is drawn from the one corner to the other, and is as wide where it has none, on every kind of surface', () => {
  // (as one side of the piece it had the width of the others: 22∗, ∗×, ∗∗, o∗ and 333∗ would have lost a seventh of it with their being lit whole)
  let whole = 0, ended = 0;
  for (const s of mirrorsOf(['22*', '*x', '**', 'i*', '2*i', '*ii', 'o*', '333*', '3*', '*.', '*442', '2*22', '4*3', '*23i', '*iii', '*532', '*3.', 'ff*33i'])) {
    if (s.set) continue;
    const { its, put } = litBy(s), has = shapesOf(s).wall;
    assert.deepEqual(its.map((o) => +(o.line / markMost(W, H)).toFixed(6)), [OWN.wall], s.name);
    // (the fluid's piece of ff∗33∞ lacks walls, and along that no corner is found)
    if (has?.type === 'seg' && s.base.kind !== 'S') assert.ok([has.a, has.b].every((x) => { const [u, v] = put(x); return its[0].rows.some((row) => [row[0], row[row.length - 1]].some(([a, b]) => Math.hypot(a - u, b - v) < 1.5)); }), `${s.name}: it ends at its corners`);
    if (has) ended++; else whole++;
  }
  assert.ok(whole > 12 && ended > 12 && OWN.wall > OWN.line, `${whole} with no corner, ${ended} with one or two`);
});

test('the pane is told by the overlay what of the mirror to lay in yellow, on whichever side of the piece it lies', () => {
  const stretched = (sig, by) => { const m = makeModel(sig); for (const id of Object.keys(m.st.cuts)) setLen(m, id, by * m.st.cuts[id].len); refresh(m); return m; };
  let yellow = 0, plain = 0;
  // (drawn out by a third the mirrors of 33∗23 and ×∗23 lie on sides of the piece that are no neighbors of the generator's)
  for (const [sig, by] of [['33*23', 1.35], ['x*23', 1.35], ['4*3', 1], ['2*222', 1]]) {
    const m = stretched(sig, by), base = baseFluidDomain(m), grp = tcGroup(base), { kind, p0 } = grp, sc = scene(m, 2.6), { at, mid } = pictureOf({ kind, scale: 1 }, 0);
    for (const g of tcGenSets(base)[0]) {
      if (g.what.type !== 'mirror') continue;
      const s = { m, base, grp, g }, fig = figureOf(kind, p0, g.M, shapesOf(s));
      if (!fig.wall) continue;
      const { omit, fromMat } = litBy(s).over.omitFilter(), lit = [fig.wall, ...figureCopies(grp, fig, copiesInView(grp, at, W, H, mid, 2400)).walls].map((w) => isOn(kind, 1, w));
      for (const seg of filterMarksForOmit(omit, fromMat, { segs: sc.segs }).segs) {
        const x = onH(apply3(fromMat, seg[0].map((v, i) => v + seg[1][i]).map((v, _, q) => v / Math.sqrt(-mdot(q, q)))));
        if (x[2] > 5) continue;
        assert.equal(!!seg.lit, lit.some((on) => on(x)), `${sig} drawn out ${by} times: a stretch ${seg.lit ? 'is yellow' : 'has its own ink'}`); if (seg.lit) yellow++; else plain++;
      }
    }
  }
  assert.ok(yellow > 80 && plain > 80, `${yellow} yellow stretches, ${plain} others`);
});
