// open-end.test.js — a corner at infinity on every figure: its two mirrors come toward each other and never meet, each
// the other's mirror image; the corners that are alike on a surface are alike on its figure, and the figure is upright.
//
// His note of Fri 11 Dec 2026, 20:43, on ∗∞∞∞: "the shape visualization looked a little crooked. It needs to be improved.
// Maybe the infinity, instead of, drawing a point, it should, just leave them unmet, so we have a, [a sense of] this
// asymptotic thing". The class is every surface with such a corner: those of the catalogue and the chips, the ones he can
// type, and here every mirror polygon of up to five corners whose orders are 2, 3 or ∞. (One end's own numbers: horn.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, pose } from '../src/figure.js';
import { buildExtendedMesh } from '../src/gl3-mesh.js';
import { computeMeshSanity } from '../src/gl3.js';
import { END_COLS, plateSheet } from '../src/open-end.js';
import { bandPoint, bandRim, cupOf, tubePlace, tubeRims } from '../src/rim.js';
import { makeModel, parseSignature, cutsOf, piecesOf } from '../src/model.js';
import { tangential } from '../src/tree.js';
import { precoded } from '../tools/jets-list.mjs';

const INF = Infinity;
/** lens: lengths for some of its cuts, where they are not to be as the surface opens with them. */
const poseOf = (text, lens = []) => { const m = makeModel(text), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m).map((c, j) => (lens[j] === undefined ? c : { ...c, len: lens[j] })) }; return pose(build(v), v); };
const platesOf = (P) => P.pieces.map((p) => p.plate).filter(Boolean);

/** Every mirror polygon of one to five corners of orders 2, 3 and ∞, one of them at infinity, once for each way round it can be read. */
const polygons = () => {
  const out = new Map();
  for (let k = 1; k <= 5; k++) for (let n = 0; n < 3 ** k; n++) {
    const w = Array.from({ length: k }, (_, i) => '23i'[Math.floor(n / 3 ** i) % 3]);
    if (!w.includes('i')) continue;
    const ways = []; for (let i = 0; i < k; i++) { const r = [...w.slice(i), ...w.slice(0, i)]; ways.push(r.join(''), [...r].reverse().join('')); }
    out.set(ways.sort()[0], true);
  }
  return [...out.keys()].map((w) => '*' + w);
};
const TYPED = ['*24i', '*23i4', '*23i4i', '*iiiiii', '*iiiiiiiii', '*2i2i2i2i2i', '3*i', '2*3i', '4*2i', '2*ii', '22*23i', '*i*i', '*2i*3', '*23*i', '*ix', '*2ix', 'f*2i'];
const CLASS = [...new Set([...precoded(), ...TYPED, ...polygons()])].filter((s) => /\*.*i/.test(s));
/** The ones drawn as a plate with an open end. */
const PLATES = CLASS.map((s) => [s, platesOf(poseOf(s))]).filter(([, pl]) => pl.some((p) => p.cornerPts.some((c) => c.ideal)));

test('the class: every surface with a corner at infinity is drawn, and the plates among them are found', () => {
  assert.ok(CLASS.length >= 60 && CLASS.includes('*iii') && CLASS.includes('*23i') && CLASS.includes('22*i') && CLASS.includes('o*i'), `${CLASS.length} surfaces`);
  assert.ok(PLATES.length >= 50, `${PLATES.length} of them are plates`);
});

test('each open end: its two sides are mirror images about its own axis, they come toward each other all the way, and they never meet', () => {
  for (const [s, plates] of PLATES) for (const pl of plates) for (const h of pl.horns) {
    const { mouth: m, dir: d, rows } = h, at = `${s}, the end at ${m.map((x) => x.toFixed(2))}`;
    assert.ok(Math.abs(Math.hypot(d[0], d[1]) - 1) < 1e-9, at);
    const about = (q) => { const x = q[0] - m[0], y = q[1] - m[1]; return { on: x * d[0] + y * d[1], off: -x * d[1] + y * d[0] }; };
    rows.forEach((w, k) => {
      const a = about(w.a), b = about(w.b);
      assert.ok(Math.abs(a.on - b.on) < 1e-9 && Math.abs(a.off + b.off) < 1e-9, `${at}: at step ${k} the one side is ${a.off.toFixed(4)} off the axis and the other ${b.off.toFixed(4)}`);
      if (k) assert.ok(w.half < rows[k - 1].half, `${at}: still closing at step ${k}`);
    });
    const last = rows[rows.length - 1];
    assert.ok(last.half > 0.3 * rows[0].half, `${at}: at its end ${(last.half / rows[0].half).toFixed(3)} of the mouth is left between the two`);
  }
});

test('the ends of one figure are alike, each stands on the axis of its own corner, and each mirror arrives at the mouth the way its end goes on', () => {
  for (const [s, plates] of PLATES) for (const pl of plates) {
    const [first] = pl.horns, N = pl.contour.length;
    for (const h of pl.horns) {
      assert.equal(h.rows.length, first.rows.length);
      h.rows.forEach((w, k) => assert.ok(Math.abs(w.half - first.rows[k].half) < 1e-9 && Math.abs(w.thin - first.rows[k].thin) < 1e-12, `${s}: step ${k} of one end is ${w.half.toFixed(4)} wide, of another ${first.rows[k].half.toFixed(4)}`));
      for (const [way, at, side] of [[-1, h.gap, 'a'], [1, h.gap + 1, 'b']]) {
        // (the way a line of evenly spaced points sets out from its first, read off the first three of them)
        const c = (k) => { const q = pl.contour[(((at + way * k) % N) + N) % N]; return [q.u, q.v]; }, r = (k) => h.rows[k][side], from = (f) => [0, 1].map((i) => -3 * f(0)[i] + 4 * f(1)[i] - f(2)[i]);
        const x = from(c), y = from(r), bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (x[0] * y[0] + x[1] * y[1]) / (Math.hypot(...x) * Math.hypot(...y)))));
        assert.ok(Math.hypot(c(0)[0] - r(0)[0], c(0)[1] - r(0)[1]) < 1e-9 && bend < 0.03, `${s}: side ${side} of the end at ${h.mouth.map((v) => v.toFixed(2))} bends by ${bend.toFixed(3)} at its mouth`);
      }
    }
  }
});

/** How far the points of one closed line are from another, at the most. */
const off = (A, B) => A.reduce((most, p) => Math.max(most, B.reduce((d, q, i) => {
  const r = B[(i + 1) % B.length], vx = r[0] - q[0], vy = r[1] - q[1], t = Math.max(0, Math.min(1, ((p[0] - q[0]) * vx + (p[1] - q[1]) * vy) / Math.max(1e-18, vx * vx + vy * vy)));
  return Math.min(d, Math.hypot(p[0] - q[0] - t * vx, p[1] - q[1] - t * vy));
}, INF)), 0);

test('the figure is as regular as the surface: every turn and every reflection of a polygon\'s corners that keeps their orders keeps the outline of its plate', () => {
  let turns = 0, flips = 0;
  for (const [s, plates] of PLATES) {
    const orders = plates[0].cornerPts.map((c) => c.order), K = orders.length;
    if (plates.length !== 1 || plates[0].interiorCones.length || K < 2) continue;
    const pl = plates[0], line = pl.contour.map((q) => [q.u, q.v]), at = pl.cornerPts.map((c) => [c.u, c.v]);
    for (const way of [1, -1]) for (let c = 0; c < K; c++) {
      const to = (i) => (((way * i + c) % K) + K) % K;
      if ((way === 1 && c === 0) || !orders.every((o, i) => o === orders[to(i)])) continue;
      // (the turn or the reflection about the middle that takes the first corner to its place)
      const a = Math.atan2(at[0][1], at[0][0]), b = Math.atan2(at[to(0)][1], at[to(0)][0]), t = way === 1 ? b - a : b + a, cs = Math.cos(t), sn = Math.sin(t);
      const map = way === 1 ? ([x, y]) => [cs * x - sn * y, sn * x + cs * y] : ([x, y]) => [cs * x + sn * y, sn * x - cs * y];
      at.forEach((q, i) => { const m = map(q), w = at[to(i)]; assert.ok(Math.hypot(m[0] - w[0], m[1] - w[1]) < 1e-6, `${s}: corner ${i} does not stand where corner ${to(i)} does, ${way === 1 ? 'turned' : 'reflected'}`); });
      const d = off(line.map(map), line);
      assert.ok(d < 2e-3, `${s}: its outline ${way === 1 ? 'turned' : 'reflected'} is ${d.toFixed(4)} off itself`);
      if (way === 1) turns++; else flips++;
    }
  }
  assert.ok(turns >= 10 && flips >= 40, `${turns} turns and ${flips} reflections were tried`);
});

test('and it is upright: a polygon of three corners or more whose left and right are alike has them left and right; a drop and a lens lie level, as 4∗2 and 2∗22 do', () => {
  let stands = 0, lies = 0;
  for (const [s, plates] of PLATES) {
    const pl = plates[0], orders = pl.cornerPts.map((c) => c.order), K = orders.length;
    if (plates.length !== 1 || !orders.some((_, c) => orders.every((o, i) => o === orders[(((c - i) % K) + K) % K]))) continue;
    const line = pl.contour.map((q) => [q.u, q.v]), d = off(line.map(([x, y]) => (K > 2 ? [-x, y] : [x, -y])), line);
    assert.ok(d < 2e-3, `${s}: its ${K > 2 ? 'left side is' : 'upper side is'} ${d.toFixed(4)} off the other`);
    if (K > 2) stands++; else lies++;
  }
  assert.ok(stands >= 25 && lies >= 5, `${stands} stand, ${lies} lie`);
});

test('a polygon\'s cuts: the line that stands for each runs between the two sides it is a cut between, and the longer the cut, the longer the line and the narrower the plate across it', () => {
  // (∗∞∞∞∞ grew wider across the line as the Length grew, and its line shorter: 1.41 at the Length 1.5, 0.70 at 4)
  let lines = 0;
  for (const [s, plates] of [...PLATES, ...['*2223', '*22222', '*222222', '*222222222'].map((t) => [t, platesOf(poseOf(t))])]) {
    const orders = plates[0].cornerPts.map((c) => c.order), K = orders.length, open = orders.includes(INF);
    if (plates.length !== 1 || plates[0].interiorCones.length || K < 4) continue;
    const T = tangential(orders), home = cutsOf(makeModel(s)).map((c) => c.len);
    // (how long the line is, and how far the plate's corners reach across it)
    const read = (pl, j) => { const a = pl.arcs[j], d = [a.to[0] - a.from[0], a.to[1] - a.from[1]], long = Math.hypot(d[0], d[1]), x = pl.cornerPts.map((c) => (c.v * d[0] - c.u * d[1]) / long); return { long, across: Math.max(...x) - Math.min(...x), pl }; };
    assert.equal(plates[0].arcs.length, home.length, s);
    plates[0].arcs.forEach((a, j) => {
      // (side i goes from corner i to the next one)
      const pl = plates[0], N = pl.contour.length, at = pl.cornerPts.map((c) => c.contourIdx);
      const side = (q) => { const n = pl.contour.findIndex((w) => Math.hypot(w.u - q[0], w.v - q[1]) < 1e-9); assert.ok(n >= 0, `${s}: the line of cut ${j + 1} ends on a mirror`); return (at.filter((x) => x <= n).length - 1 + K) % K; };
      assert.ok(Math.abs(2 * T.gap(side(a.from), side(a.to)) - home[j]) < 1e-6, `${s}: cut ${j + 1} is ${home[j].toFixed(3)} long, and its line runs from side ${side(a.from)} to side ${side(a.to)}, whose cut is ${(2 * T.gap(side(a.from), side(a.to))).toFixed(3)} (${N} points)`);
      lines++;
      if (!open) return;
      const run = [0.6, 1.5, home[j] - 0.5, home[j], home[j] + 0.5, 7].sort((x, y) => x - y).map((len) => ({ len, ...read(platesOf(poseOf(s, Object.assign([], { [j]: len })))[0], j) }));
      run.forEach((r, i) => {
        const b = run[i - 1], say = (q) => `${q.long.toFixed(3)} long and the plate ${q.across.toFixed(3)} across it at the Length ${q.len.toFixed(2)}`;
        // (the further from home, the less a step of it does, and never nothing)
        const grows = i ? Math.exp((Math.max(Math.abs(b.len - home[j]), Math.abs(r.len - home[j])) < 1.5 ? 0.2 : 0.02) * (r.len - b.len)) : 1;
        if (i) assert.ok(r.long > 0.98 * b.long && r.long / r.across >= (b.long / b.across) * grows, `${s}: the line of cut ${j + 1} is ${say(b)}, ${say(r)}`);
        for (const h of r.pl.horns) assert.ok(Math.abs(h.half - pl.horns[0].half) < 1e-9, `${s}: an end at the Length ${r.len.toFixed(2)}`);
      });
      assert.ok(run[5].long / run[5].across > 2.5 * (run[0].long / run[0].across), `${s}: cut ${j + 1} from the Length 0.6 to 7`);
    });
    // (and with every one of its cuts as short or as long as it gets, no two mirrors that do not meet at a corner come near each other)
    for (let n = 0; open && home.length <= 4 && n < 2 ** home.length; n++) {
      const lens = home.map((_, j) => ((n >> j) & 1 ? 7 : 0.6)), pl = platesOf(poseOf(s, lens))[0], at = pl.cornerPts.map((c) => c.contourIdx), on = at.map((from, i) => pl.contour.slice(from, i + 1 < K ? at[i + 1] : undefined));
      for (let i = 0; i < K; i++) for (let j = i + 2; j < K - (i ? 0 : 1); j++) {
        const room = Math.min(...on[i].flatMap((q) => on[j].map((w) => Math.hypot(q.u - w.u, q.v - w.v))));
        assert.ok(room > 0.3, `${s} at the Lengths ${lens.join(', ')}: ${room.toFixed(3)} between side ${i} and side ${j}`);
      }
    }
  }
  assert.ok(lines >= 60, `${lines} cuts were looked at`);
});

/** The mouths of a piece's open ends, in the world: each the points across it from the one mirror to the other. */
const mouthsOf = (p) => {
  const X = Array.from({ length: END_COLS + 1 }, (_, i) => 1 - (2 * i) / END_COLS), add = (q) => q.map((x, k) => x + p.c[k]);
  if (p.plate) { const sheet = plateSheet(p.plate); return p.plate.horns.map((h) => X.map((x) => { const u = h.mouth[0] + h.side[0] * h.half * x, v = h.mouth[1] + h.side[1] * h.half * x; return add([-u, sheet(u, v), v]); })); }
  if (p.tube) {
    const tb = p.tube, R = tb.waistR;
    if (tb.variant === 'mobius') { const rim = bandRim(tb), P = bandPoint(tb); return rim.far.flatMap((far, i) => (far ? [X.map((x) => add(P(2 * (rim.mid(i) + x * rim.wide[i]), 1 + rim.high / tb.halfH)))] : [])); }
    const { put } = tubePlace(p);
    return tubeRims(tb).flatMap(({ rim, way, foot }) => rim.far.flatMap((far, i) => (far ? [X.map((x) => { const a = rim.mid(i) + x * rim.wide[i]; return put([R * Math.cos(a), R * Math.sin(a), way * (foot + rim.high)]); })] : [])));
  }
  return (p.ends || []).filter((e) => e.kind === 'crown').flatMap((e) => { const cup = cupOf(p, e); return cup.rim.far.flatMap((far, i) => (far ? [X.map((x) => cup.past(i, 0, x * cup.rim.half[i]))] : [])); });
};

test('an end and the figure it runs out of are one sheet: across the mouth the two share their points, with no crack between them, and their light', () => {
  // (at the iPad's size the ground showed through as a dark dashed line across every mouth of ∗∞∞∞, where the plate had
  // four parts and the end eight; and the cup of 22∗∞ was darker than the end that stands on it)
  let mouths = 0;
  for (const s of CLASS) {
    const P = poseOf(s);
    if (P.pieces.some((p) => p.tube && p.tube.variant === 'strip')) continue;
    const V = buildExtendedMesh(P).verts, n = V.length / 12, all = P.pieces.flatMap(mouthsOf);
    assert.equal(all.length, parseSignature(s).mirrors.flat().filter((o) => o === INF).length, `${s}: its mouths`);
    for (const mouth of all) {
      mouths++;
      mouth.forEach((q, i) => {
        const here = [];
        for (let k = 0; k < n; k++) if (Math.abs(V[12 * k] - q[0]) < 1e-7 && Math.abs(V[12 * k + 1] - q[1]) < 1e-7 && Math.abs(V[12 * k + 2] - q[2]) < 1e-7) here.push(k);
        // (a Möbius band has no front and no back: its sheet is lit from whichever side it is seen, and is told by that)
        const dots = here.map((k) => { const d = [0, 1, 2].reduce((t, j) => t + V[12 * k + 3 + j] * V[12 * here[0] + 3 + j], 0); return V[12 * k + 11] === 3 ? Math.abs(d) : d; });
        assert.ok(here.length >= 2, `${s}: at ${i} of ${END_COLS} across a mouth ${here.length} sheet has a point`);
        assert.ok(Math.min(...dots) > 0.99999, `${s}: at ${i} of ${END_COLS} across a mouth the two are lit ${((180 / Math.PI) * Math.acos(Math.min(1, Math.min(...dots)))).toFixed(1)} degrees apart`);
      });
    }
  }
  assert.ok(mouths >= 100, `${mouths} mouths`);
});

test('in the mesh the end fades and has nothing at its tip: every figure of the class is whole, and something of it fades; a figure with no such corner has nothing that fades', () => {
  for (const s of [...CLASS, '*237', '*642', '2*22', '*22*', '*23*4', '*23x', '33*23', 'f*23', '*222']) {
    const P = poseOf(s), m = buildExtendedMesh(P), sane = computeMeshSanity(m.verts, m.verts.length / 12, m.idx, m.idx.length);
    const ends = parseSignature(s).mirrors.flat().filter((o) => o === INF).length, frieze = P.pieces.some((p) => p.tube && p.tube.variant === 'strip');
    assert.equal(sane.nonFiniteVerts, 0, s);
    assert.ok(m.beads.every((b) => [...b.c, b.r].every(Number.isFinite)), s);
    if (frieze) continue;                                                // (∗∞∞, ∗22∞, 2∗∞: strips that run out, figure.js)
    const faint = m.idx.slice(m.solid), left = (v) => (m.verts[12 * v + 11] === 4 ? m.verts[12 * v + 10] : m.verts[12 * v + 9]);
    assert.equal(faint.length > 0, ends > 0, `${s}: ${ends} corners at infinity, ${faint.length / 3} pieces that fade`);
    if (ends) assert.ok(Math.min(...faint.map(left)) === 0 && Math.max(...faint.map(left)) === 1, `${s}: from all there to nothing`);
  }
});

test('a mirror of two right corners and one at infinity, round a cone point or a cusp: its plate is as wide as its neighbours\'', () => {
  // (2, 2, ∞ by itself is flat, a strip, and has no circle that touches its three sides: taken as a circle of no size, it stood
  //  both corners in the plate's middle, one on the other, and 3∗22∞ was a hair with a cone on it)
  const area = (s) => { const C = poseOf(s).pieces[0].plate.contour; return Math.abs(C.reduce((a, q, i) => a + q.u * C[(i + 1) % C.length].v - q.v * C[(i + 1) % C.length].u, 0)) / 2; };
  for (const s of ['2*22i', '3*22i', '7*22i', 'i*22i']) {
    const [a, b] = poseOf(s).pieces[0].plate.cornerPts.filter((c) => !c.ideal);
    assert.ok(Math.hypot(a.u - b.u, a.v - b.v) > 0.6, `${s}: its two corners stand ${Math.hypot(a.u - b.u, a.v - b.v).toFixed(3)} apart`);
    assert.ok(area(s) > 0.9 * area('3*23i') && area(s) < 1.3 * area('3*23i'), `${s}: ${area(s).toFixed(3)} beside 3∗23∞'s ${area('3*23i').toFixed(3)}`);
  }
});
