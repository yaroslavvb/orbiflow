// open-end.test.js — a corner at infinity on every figure: its two mirrors come toward each other and never meet, each
// the other's mirror image; the corners that are alike on a surface are alike on its figure, and the figure is upright.
//
// His note of Fri 11 Dec 2026, 20:43, on ∗∞∞∞: "the shape visualization looked a little crooked. It needs to be improved.
// Maybe the infinity, instead of, drawing a point, it should, just leave them unmet, so we have a, [a sense of] this
// asymptotic thing". The class is every surface with such a corner: those of the catalogue and the chips, the ones he can
// type, and here every mirror polygon of up to five corners whose orders are 2, 3 or ∞. (One end's own numbers: at the end.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../src/figure-layout.js';
import { pose, hornsOf, MOUTH_HALF, HORN_LEN, HORN_HAIR, HORN_STEPS } from '../src/figure.js';
import { buildExtendedMesh, emitLocalSpike } from '../src/gl3-mesh.js';
import { computeMeshSanity } from '../src/gl3.js';
import { CUSP_FADE, CUSP_FALL, CUSP_GAP, END_COLS, HORN_GAP, cuspHalf, cuspLeft, cuspTint, plateSheet } from '../src/open-end.js';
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
    const sig = parseSignature(s), ends = sig.mirrors.flat().filter((o) => o === INF).length;
    const frieze = P.pieces.some((p) => p.tube && p.tube.variant === 'strip');
    assert.equal(sane.nonFiniteVerts, 0, s);
    assert.ok(m.beads.every((b) => [...b.c, b.r].every(Number.isFinite)), s);
    if (frieze) continue;                                                // (∗∞∞, ∗22∞, 2∗∞: strips that run out, figure.js)
    const faint = m.idx.slice(m.solid), left = (v) => (m.verts[12 * v + 11] === 4 ? m.verts[12 * v + 10] : m.verts[12 * v + 9]);
    assert.equal(faint.length > 0, ends > 0, `${s}: ${ends} ends at infinity, ${faint.length / 3} pieces that fade`);
    if (ends) assert.ok(Math.min(...faint.map(left)) === 0 && Math.max(...faint.map(left)) === 1, `${s}: from all there to nothing`);
  }
});

test('a cusp with no mirror (ball or interior of a plate) narrows asymptotically to an open mouth and fades cleanly to nothing', () => {
  assert.ok(CUSP_GAP > 0.15 && CUSP_GAP < 0.4 && CUSP_FALL > 1 && CUSP_FADE > 0.25 && CUSP_FADE < 0.7);
  let prev = cuspHalf(0);
  assert.equal(prev, 1);
  for (let i = 1; i <= 20; i++) {
    const s = i / 20, w = cuspHalf(s);
    assert.ok(w < prev, `cuspHalf strictly narrows at s=${s}`);
    prev = w;
  }
  assert.ok(cuspHalf(1) > CUSP_GAP && cuspHalf(1) < 0.45, `open mouth at tip: ${cuspHalf(1)}`);
  assert.equal(cuspTint(0), 0);
  assert.equal(cuspTint(0.5), 1);
  assert.equal(cuspLeft(0), 1);
  assert.equal(cuspLeft(CUSP_FADE), 1);
  assert.equal(cuspLeft(1), 0);

  // Verify interior plate cusps across single, multi-cusp, and mixed-ideal plates
  for (const s of ['i*2', 'i*i', 'i*23', 'i*iii', 'i*22i']) {
    const P = poseOf(s), m = buildExtendedMesh(P, { openCusps: true, color: () => [0, 0.45, 0.7] });
    const sane = computeMeshSanity(m.verts, m.verts.length / 12, m.idx, m.idx.length);
    assert.equal(sane.nonFiniteVerts, 0, s);
    const faint = m.idx.slice(m.solid);
    assert.ok(faint.length > 0, `${s}: interior cusp fades`);
    const cuspVerts = [];
    for (const vi of faint) if (m.verts[12 * vi + 11] === 7) cuspVerts.push(vi);
    assert.ok(cuspVerts.length > 0, `${s}: uses kind 7 open cusp shader`);
    const alphas = cuspVerts.map((v) => m.verts[12 * v + 9]);
    assert.ok(Math.min(...alphas) === 0 && Math.max(...alphas) === 1, `${s}: alpha fades 1 -> 0`);
  }

  // Verify emitLocalSpike directly leaves an open tip ring of radius r0 * cuspHalf(1)
  const verts = [], solid = [], faint = [];
  let onFaint = false;
  const G = {
    room() {},
    pn: () => verts.length / 12,
    put(p, n, col, t, kind) { verts.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], col[3], t, kind); },
    tri(a, b, c) { (onFaint ? faint : solid).push(a, b, c); },
    faint(at) { onFaint = !!at; },
    sheet() {},
  };
  emitLocalSpike(G, [0, 0, 0], [0, 1, 0], 0.15, 0.82, [0, 0.5, 0.8], true, true);
  assert.equal(computeMeshSanity(verts, verts.length / 12, solid.concat(faint), solid.length + faint.length).zeroAreaTris, 0, 'emitLocalSpike has zero degenerate triangles');
  assert.ok(solid.length > 0 && faint.length > 0);
  let minTopR = Infinity;
  for (let v = 0; v < verts.length / 12; v++) {
    if (Math.abs(verts[12 * v + 1] - 0.82) < 1e-6) {
      minTopR = Math.min(minTopR, Math.hypot(verts[12 * v], verts[12 * v + 2]));
    }
  }
  assert.ok(Math.abs(minTopR - 0.15 * cuspHalf(1)) < 1e-6, `tip ring remains open at ${minTopR}`);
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

// ---- one end's own numbers (horn.test.js until Sun 13 Dec 2026)
// the open end of a plate at a corner at infinity, mouth, sides and length (open-end.js, hornsOf). It was
// a tongue cut off square; then, by his note of Sat 5 Dec 2026, 23:40 ("the Star 2.3 Infinity. The 3D shape is kind of
// ugly, so I need a better rendering of the infinity tip ... in this kind of shape. So update it everywhere else as
// well"), a horn that narrowed to a hair; and since his note of Fri 11 Dec 2026, 20:43 ("Maybe the infinity, instead of,
// drawing a point, it should, just leave them unmet"), two mirrors that come toward each other and never meet.
// What holds over every surface with such a corner (the symmetry, the corners that are alike): the tests above.
const viewOf = (mm) => ({ orders: mm.st.orders, pieces: piecesOf(mm), cuts: cutsOf(mm) });
const plateOf = (text) => { const mm = makeModel(parseSignature(text)), P = pose(build(viewOf(mm)), viewOf(mm)); return P.pieces.map((p) => p.plate).find(Boolean); };

test('every corner at infinity of a plate has one horn, and a plate with none has none', () => {
  for (const [text, n] of [['*23i', 1], ['*2ii', 2], ['*iii', 3], ['*i', 1], ['*22ii', 2], ['*2222i', 1], ['*237', 0], ['*2223', 0]]) {
    const pl = plateOf(text);
    assert.ok(pl, text + ' is a plate');
    assert.equal(pl.horns.length, n, text);
    assert.equal(pl.cornerPts.filter((c) => c.ideal).length, n, text + ': its corners at infinity');
    for (const c of pl.cornerPts) assert.equal(!!c.tip, !!c.ideal, text + ': a tip for a corner at infinity and for no other');
  }
});

test('a horn stands on its mouth, runs on as the two edges came in, and narrows all the way without ever closing', () => {
  for (const text of ['*23i', '*2ii', '*iii', '*i', '*22ii']) {
    const pl = plateOf(text), N = pl.contour.length;
    for (const hn of pl.horns) {
      const a = pl.contour[hn.gap], b = pl.contour[(hn.gap + 1) % N], rows = hn.rows, at = `${text}, the mouth at ${hn.gap}`;
      // the mouth: the two points the edges leave open, with no mirror between them
      assert.ok(a.ideal && b.ideal && !a.mirror, at);
      assert.ok(Math.abs(hn.half - MOUTH_HALF) < 0.012, `${at}: half as wide as ${MOUTH_HALF} (${hn.half})`);
      assert.equal(rows.length, HORN_STEPS + 1);
      assert.ok(Math.hypot(rows[0].a[0] - a.u, rows[0].a[1] - a.v) < 1e-9 && Math.hypot(rows[0].b[0] - b.u, rows[0].b[1] - b.v) < 1e-9, at + ': it begins at the mouth\'s own two points');
      // it leaves outward, and each mirror runs on into its side with no bend to speak of
      assert.ok(hn.dir[0] * hn.mouth[0] + hn.dir[1] * hn.mouth[1] > 0.8 * Math.hypot(hn.mouth[0], hn.mouth[1]), at + ': outward');
      for (const [edge, before, side] of [[a, pl.contour[(hn.gap + N - 1) % N], 'a'], [b, pl.contour[(hn.gap + 2) % N], 'b']]) {
        const d0 = [edge.u - before.u, edge.v - before.v], d1 = [rows[1][side][0] - edge.u, rows[1][side][1] - edge.v];
        const bend = Math.acos(Math.min(1, (d0[0] * d1[0] + d0[1] * d1[1]) / (Math.hypot(...d0) * Math.hypot(...d1))));
        // (5 degrees: an edge that reaches its mouth still opening a little is not followed outward)
        assert.ok(bend < 0.09, `${at}: side ${side} bends by ${bend.toFixed(3)} at the mouth`);
      }
      // narrower at every step, and never shut: at the end more than HORN_GAP of the mouth is left between the two, and
      // it is closing there more slowly than anywhere before; the mirrors thin to HORN_HAIR, and fade to nothing
      for (let k = 1; k < rows.length; k++) {
        assert.ok(rows[k].half < rows[k - 1].half, `${at}: narrower at step ${k}`);
        assert.ok(rows[k].thin <= rows[k - 1].thin && rows[k].left <= rows[k - 1].left, `${at}: step ${k}`);
        assert.ok(k < 2 || rows[k - 1].half - rows[k].half < rows[k - 2].half - rows[k - 1].half, `${at}: more slowly at step ${k}`);
        assert.ok(Math.abs(Math.hypot(rows[k].a[0] - rows[k].b[0], rows[k].a[1] - rows[k].b[1]) - 2 * rows[k].half) < 1e-9);
      }
      const last = rows[rows.length - 1];
      assert.ok(last.half > HORN_GAP * hn.half && last.half < 0.5 * hn.half, `${at}: open at the end (${(last.half / hn.half).toFixed(4)} of the mouth)`);
      assert.ok(Math.abs(last.thin - HORN_HAIR) < 1e-9 && rows[0].thin === 1 && rows[0].left === 1 && last.left === 0, at);
      assert.ok(Math.abs(Math.hypot(hn.tip[0] - hn.mouth[0], hn.tip[1] - hn.mouth[1]) - HORN_LEN) < 1e-9, at + ': as long as HORN_LEN');
      // the figure's bound holds the tip
      assert.ok(pl.boundR >= Math.hypot(hn.tip[0], hn.tip[1]) - 1e-9, at + ': inside the plate\'s bound');
    }
  }
});

// (Its sheet took every third point of the outline for its border and cut the corners off: two of the three stood up as little flags, by a third of the height of the dome.)
test('a plate comes down to its border at its corners too, with an open end and without', () => {
  for (const name of ['*642', '*237', '*334', '*444', '*333', '*442', '*632', '*22222', '*2222', '*3333', '*23i', '*24i', '*2ii', '3*3', '4*2']) for (const pl of platesOf(poseOf(name))) {
    const high = plateSheet(pl), corners = pl.cornerPts.filter((c) => !c.ideal);
    assert.ok(corners.length, name);
    for (const c of corners) assert.ok(Math.abs(high(c.u, c.v)) < 1e-3 * pl.dome, `${name}: its corner ${c.idx} stands ${high(c.u, c.v).toFixed(4)} up, of a dome of ${pl.dome}`);
    assert.ok(high(0, 0) > 0.5 * pl.dome, `${name}: and it has its dome`);
  }
});

test('a mouth is a gap between two points of a corner at infinity: an open gap of any other kind has no horn', () => {
  const ring = (flags) => flags.map((f, i) => ({ u: Math.cos((i / flags.length) * 2 * Math.PI), v: Math.sin((i / flags.length) * 2 * Math.PI), mirror: true, ...f }));
  const base = Array.from({ length: 12 }, () => ({}));
  assert.equal(hornsOf(ring(base)).length, 0, 'all mirror');
  const funnel = base.map((f, i) => (i === 4 ? { mirror: false, halfFunnel: 0 } : f));
  assert.equal(hornsOf(ring(funnel)).length, 0, 'the mouth of half a funnel');
  const one = base.map((f, i) => (i === 4 ? { mirror: false, ideal: true } : i === 5 ? { ideal: true } : f));
  const hs = hornsOf(ring(one));
  assert.equal(hs.length, 1);
  assert.equal(hs[0].gap, 4);
  const wrap = base.map((f, i) => (i === 11 ? { mirror: false, ideal: true } : i === 0 ? { ideal: true } : f));
  assert.equal(hornsOf(ring(wrap))[0].gap, 11, 'where the contour\'s count starts over');
});
