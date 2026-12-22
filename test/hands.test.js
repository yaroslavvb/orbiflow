// His notes of Fri 4 Dec 2026 about hands on the page, the two of them that can be measured without a browser.
//
// "when I'm twisting the handles in Safari, the surface visualizer changes scale, so it looks like the shape is
// moving back and forward when I'm twisting the handles ... the viewport has to be fixed before I twist the handles,
// and it should be adjusted so that the handles fit for all values of the twist": the Surface's frame (figure.js,
// pose: centre and radius) is the same at every Twist of every cut, and holds the figure at every one of them.
//
// "I'm looking at star 238, and when I chose the comma visualizer, commas seem to be overlapping. Like, I don't
// actually see the comma, so there's something is wrong with the choice of location or scale": a corner's print is
// as large as the corners and cone points round it leave room for (commas.js, cornerFit), and on the kaleidoscopes
// of the hyperbolic plane no print lies over another.
//
// (What a hand does to the page — two fingers in Draw, a trackpad's twist, the sliders, a frieze scrolled fast — is
// tried in a browser: tools/check.mjs, "his notes of Fri 4 Dec 2026: hands".)
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, retarget, mix } from '../src/figure-layout.js';
import { planCut } from '../src/figure-cut.js';
import { pose } from '../src/figure.js';
import { tubePath } from '../src/figure-tube.js';
import { V } from '../src/figure-homes.js';
import { makeModel, parseSignature, featuresOf, cutsOf, piecesOf, doCut, setTw } from '../src/model.js';
import { sizesFor, cornerSizes, polysFor, framesOf, kaleidoPolys, idealOff, CORNER_SIZE, IDEAL_OFF } from '../src/commas.js';
import { scene } from '../src/pattern.js';
import { mul, apply, dist, mdot, lineThrough, horo } from '../src/hyp.js';
import { rng } from './support.js';

const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
const keyOf = (e) => (e.f !== undefined ? 'f' + e.f : 'c' + e.c + (e.s === 0 ? '-' : e.s === 1 ? '+' : ''));
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A surface with the cuts `pairs` made (each: the keys of two ends of one open piece), and its figure at rest. */
function made(sig, pairs) {
  const m = makeModel(parseSignature(sig));
  let L = build(viewOf(m));
  const phases = [];
  for (const [ka, kb] of pairs) {
    const open = piecesOf(m).find((p) => (p.ends || []).length >= 4 && p.ends.some((e) => keyOf(e) === ka) && p.ends.some((e) => keyOf(e) === kb));
    assert.ok(open, `${sig}: an open piece holds ${ka} and ${kb}`);
    const r = doCut(m, open.ends.find((e) => keyOf(e) === ka), open.ends.find((e) => keyOf(e) === kb));
    const ph = planCut(L, viewOf(m), { x: ka, y: kb, id: r.id });
    phases.push(ph);
    L = retarget(ph[ph.length - 1].to, viewOf(m));
  }
  return { m, L, phases };
}
/** How far outside the frame anything that is drawn stands (below 0: all of it inside, by that much). */
function outside(P) {
  let worst = -Infinity;
  const see = (q, r) => { worst = Math.max(worst, far(q, P.centre) + r - P.radius); };
  for (const p of P.pieces) {
    see(p.c, p.R);
    for (const e of p.ends) { if (e.tip) see(e.tip, 0); if (e.top) see(e.top, 0); if (e.rimC && Number.isFinite(e.rimR)) see(e.rimC, e.rimR); }
  }
  for (const t of P.tubes) for (const q of t.path) see(q, t.rho);
  return worst;
}
const CUT = [
  ['3333', [['f0', 'f1']]],
  ['222222', [['f0', 'f1'], ['f2', 'f3'], ['f4', 'f5']]],
  ['o33', [['c1-', 'c1+']]],
  ['o33', [['c1-', 'f0']]],
  ['o2222', [['c1-', 'f0'], ['c1+', 'f1']]],
  ['oo', [['c1-', 'c1+']]],
  ['oo', [['c1-', 'c2-']]],
  ['ooo', [['c1-', 'c2-'], ['c1+', 'c3-']]],
  ['o22222', [['c1-', 'f0'], ['c1+', 'f1'], ['f2', 'f3']]],
];

test('the Surface\'s frame stands still while a Twist moves, whichever cut\'s it is, and the figure fits in it at every Twist', () => {
  const R = rng(4122026);
  for (const [sig, pairs] of CUT) {
    const { m, L: L0 } = made(sig, pairs), cuts = cutsOf(m), name = `${sig} cut at ${pairs.map((p) => p.join(' and ')).join(', ')}`;
    const P0 = pose(L0, viewOf(m));
    assert.ok(P0.radius >= 1 && P0.centre.every(Number.isFinite), name);
    let L = L0, drift = 0, out = -Infinity, need = 0, turned = 0;
    for (let i = 0; i < 120; i++) {
      // (the first rounds: one Twist alone at the two ends of its range and in the middle; then all of them at random)
      if (i < 3 * cuts.length) cuts.forEach((c, j) => setTw(m, c.id, j === Math.floor(i / 3) ? [-0.5, 0, 0.4999][i % 3] : 0, true));
      else cuts.forEach((c) => setTw(m, c.id, R() - 0.5, true));
      L = retarget(L, viewOf(m));
      const P = pose(L, viewOf(m));
      drift = Math.max(drift, Math.abs(P.radius - P0.radius), far(P.centre, P0.centre));
      out = Math.max(out, outside(P));
      need = Math.max(need, P.radius + outside(P));
      // (and the figure itself did move: some piece or tube stands elsewhere than at the start)
      turned = Math.max(turned, ...P.pieces.map((p) => Math.max(far(p.c, P0.byId[p.id].c), ...p.ends.map((e, k) => far(e.tip || e.rimC, P0.byId[p.id].ends[k].tip || P0.byId[p.id].ends[k].rimC)))), ...P.tubes.map((t, k) => Math.max(...t.path.map((q, i) => far(q, P0.tubes[k].path[i])))));
    }
    assert.ok(drift < 1e-9, `${name}: the frame moved by ${drift} as the Twists went`);
    assert.ok(out < -0.2, `${name}: at some Twist something drawn stands ${out} outside the frame (it keeps 0.2 clear)`);
    // (not wastefully large: the smallest ball about the same middle that holds every figure seen is little smaller)
    assert.ok(P0.radius - need < 0.75, `${name}: the frame is ${P0.radius}, and ${need} would hold every figure seen`);
    if (pairs.some((p) => p.some((k) => k[0] === 'c'))) assert.ok(turned > 0.3, `${name}: the Twists moved the figure (${turned})`);
  }
});

test('where no cut is made there is no Twist, and the frame is the box round the figure as it stands, as it was', () => {
  // (a sphere with spikes: its ball and, at each spike's tip, what stays clear round it; the pads are figure.js's)
  for (const sig of ['3333', '22222', '2222222', '2345']) {
    const m = makeModel(parseSignature(sig)), P = pose(build(viewOf(m)), viewOf(m));
    assert.equal(P.pieces.length, 1, sig);
    const blobs = [[P.pieces[0].c, P.pieces[0].R + 0.1], ...P.pieces[0].ends.map((e) => [e.tip, 0.34])];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const [q, pad] of blobs) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k] - pad); hi[k] = Math.max(hi[k], q[k] + pad); }
    const centre = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), radius = Math.max(1, ...blobs.map(([q, pad]) => far(q, centre) + pad));
    assert.ok(far(P.centre, centre) < 1e-12 && Math.abs(P.radius - radius) < 1e-12, `${sig}: the frame is ${P.radius} about ${P.centre}, the box round the figure ${radius} about ${centre}`);
  }
});

test('while a cut is being made the frame goes over smoothly: from the figure as it stands to the figure at every Twist', () => {
  for (const [sig, pairs] of [['o33', [['c1-', 'f0']]], ['oo', [['c1-', 'c2-']]], ['3333', [['f0', 'f1']]]]) {
    const m = makeModel(parseSignature(sig)), L0 = build(viewOf(m)), before = pose(L0, viewOf(m));
    const open = piecesOf(m).find((p) => p.ends.some((e) => keyOf(e) === pairs[0][0]) && p.ends.some((e) => keyOf(e) === pairs[0][1]));
    const r = doCut(m, open.ends.find((e) => keyOf(e) === pairs[0][0]), open.ends.find((e) => keyOf(e) === pairs[0][1]));
    const phases = planCut(L0, viewOf(m), { x: pairs[0][0], y: pairs[0][1], id: r.id });
    let prev = null, stepR = 0, stepC = 0, first = null, last = null;
    for (const ph of phases) for (let i = 0; i <= 60; i++) {
      const P = pose(mix(ph.from, ph.to, i / 60), viewOf(m));
      if (!first) first = P;
      if (prev) { stepR = Math.max(stepR, Math.abs(P.radius - prev.radius)); stepC = Math.max(stepC, far(P.centre, prev.centre)); }
      prev = P; last = P;
    }
    // (a sixtieth of a phase is a frame or less of the page's animation; before the two frames were blended the
    // first step of the pinch was 0.19 of radius and 0.54 of the middle on o33)
    assert.ok(stepR < 0.1 && stepC < 0.15, `${sig}: the frame went ${stepR} in radius and ${stepC} in place within one sixtieth of a phase`);
    assert.ok(Math.abs(first.radius - before.radius) < 0.1 && far(first.centre, before.centre) < 0.15, `${sig}: the cut begins from the frame of the figure before it`);
    // and it ends at the frame that holds every Twist: the same as the figure at rest with the cut made
    const rest = pose(retarget(phases[phases.length - 1].to, viewOf(m)), viewOf(m));
    assert.ok(Math.abs(last.radius - rest.radius) < 1e-9 && far(last.centre, rest.centre) < 1e-9, sig);
  }
});

test('a handle\'s tube is laid from its two ends alone, with as many points as it is asked for', () => {
  const a = { rimC: [0, 0, 0], dir: [0, 1, 0] }, b = { rimC: [3, 0, 0], dir: [0, 1, 0] };
  const p48 = tubePath(a, b), p12 = tubePath(a, b, 12);
  assert.equal(p48.length, 49); assert.equal(p12.length, 13);
  assert.ok(far(p48[0], a.rimC) < 1e-12 && far(p48[48], b.rimC) < 1e-12 && far(p12[12], b.rimC) < 1e-12);
  for (let i = 0; i <= 12; i++) assert.ok(far(p12[i], p48[4 * i]) < 1e-12, 'the coarse line is every fourth point of the fine one');
  assert.ok(V.dot(V.sub(p48[24], a.rimC), a.dir) > 0.5, 'it bows out the way its ends point');
});

// ---------------------------------------------------------------- the corners' prints

const toDisc = (q) => [q[0] / (1 + q[2]), q[1] / (1 + q[2])];
const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const cross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
const ringOf = (pts) => { let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } x /= pts.length; y /= pts.length; let r = 0; for (const p of pts) r = Math.max(r, Math.hypot(p[0] - x, p[1] - y)); return { c: [x, y], r, pts }; };
/** Do two outlines (in the disc) lie over each other anywhere? */
function overlap(A, B) {
  if (Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1]) > A.r + B.r) return false;
  if (A.pts.some((p) => inside(p, B.pts)) || B.pts.some((p) => inside(p, A.pts))) return true;
  for (let i = 0; i < A.pts.length; i++) for (let j = 0; j < B.pts.length; j++) if (cross(A.pts[i], A.pts[(i + 1) % A.pts.length], B.pts[j], B.pts[(j + 1) % B.pts.length])) return true;
  return false;
}
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/**
 * The commas of the cone points and of the corners, those at infinity too, laid as the page lays them (page.js: a
 * cone point's at T C, a corner's at T): every outline whose point stands within `R` of the middle, with the copy
 * of the feature it belongs to (a corner at infinity is listed once for every two of its strips, and its two commas
 * there are one copy). `size`: one size for every corner (as it was), or none: the sizes the page uses.
 */
function outlines(text, R = 2.2, size = null) {
  const m = makeModel(parseSignature(text)), feats = featuresOf(m), isMD = !!m.st.mirrorDouble;
  const sizes = sizesFor(makeModel(parseSignature(text)));
  if (size !== null) feats.forEach((x) => { if (x.kind === 'corner' || x.kind === 'ideal-corner') sizes[x.i] = size; });
  const polys = polysFor(m, sizes), frames = framesOf(m, new Array(Math.max(1, feats.length)).fill(0));
  const cs = size !== null ? (m.st.corners || []).map(() => size) : cornerSizes(makeModel(parseSignature(text)));
  const cornerPolys = (m.st.corners || []).map((p, k) => kaleidoPolys(p, cs[k]));
  const sc = scene(m, R + 1.4), out = [], n = {};
  const lay = (T, ps, tag) => { n[tag] = (n[tag] || 0) + 1; for (const poly of ps) out.push({ copy: tag + '#' + n[tag], kind: tag, ...ringOf(poly.map((q) => toDisc(apply(T, q)))) }); };
  for (const c of sc.cones || []) if (c.p[2] < Math.cosh(R) && polys[c.f]) lay(mul(c.T, frames[c.f] || ID), polys[c.f], 'cone' + c.f);
  for (const c of sc.corners || []) {
    if (!(c.p[2] < Math.cosh(R))) continue;
    const x = isMD ? feats.find((y) => y.key === 'k' + c.k) : null;
    lay(c.T, x ? polys[x.i] : cornerPolys[c.k], (c.ideal ? 'far' : 'corner') + c.k);
  }
  return { out, m, sizes, cs };
}
/** How many pairs of outlines of two different copies lie over each other. */
function heaped(out) {
  let pairs = 0;
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) if (out[i].copy !== out[j].copy && overlap(out[i], out[j])) pairs++;
  return pairs;
}
// (the famous kaleidoscopes of the hyperbolic plane whose corners are all at a finite place, as the catalog spells
// them; others: tight triangles, polygons with more corners, and crowns with a cone point close to a corner; and
// those with a corner at infinity, the famous ∗23∞ first)
const FAMOUS = ['*237', '*238', '*239', '*245', '*642', '*452', '*552', '*3333', '*22222', '2*32', '3*4', '4*3'];
const OTHERS = ['*2223', '*2224', '*2233', '*334', '*344', '*23(12)', '*246', '*2226', '2*23', '5*2', '3*22', '22*2', '2*33', '23*2'];
const AT_INFINITY = ['*23∞', '*32∞', '*24∞', '*25∞', '*2∞∞', '*222∞', '*33∞', '*∞∞∞', '*2∞∞∞', '*23∞∞', '2*2∞', '3*∞', '22*∞', '333*∞'];

test('∗238 and the other tight kaleidoscopes: with one size for every corner the prints lay in a heap, as he saw', () => {
  for (const [text, least] of [['*238', 100], ['*237', 100], ['*245', 100], ['*642', 20], ['*23∞', 100], ['*24∞', 20]]) {
    const n = heaped(outlines(text, 2.2, CORNER_SIZE).out);
    assert.ok(n >= least, `${text}: ${n} pairs of prints over each other at the one size`);
  }
});

test('a corner\'s print is as large as it has room for: no print lies over another, on the famous kaleidoscopes and on others', () => {
  for (const text of [...FAMOUS, ...OTHERS, ...AT_INFINITY]) {
    const { out, m } = outlines(text);
    assert.equal(m.kind, 'H', text);
    assert.ok(out.length >= 6, `${text}: ${out.length} outlines laid`);
    assert.equal(heaped(out), 0, `${text}: pairs of prints over each other`);
  }
});

test('the sizes: the one it was where there is room, smaller where two corners or a cone point crowd, never under a floor', () => {
  // room: ∗3333 as the page opens it, and a crown whose corner is at infinity (those commas lie along its horocycle)
  assert.deepEqual(cornerSizes(makeModel(parseSignature('*3333'))), [CORNER_SIZE, CORNER_SIZE, CORNER_SIZE, CORNER_SIZE]);
  assert.deepEqual(cornerSizes(makeModel(parseSignature('22*∞'))), [CORNER_SIZE]);
  assert.deepEqual(cornerSizes(makeModel(parseSignature('3333'))), []);
  { const m = makeModel(parseSignature('*3333')), s = sizesFor(m); featuresOf(m).forEach((x) => { if (x.kind === 'corner') assert.equal(s[x.i], CORNER_SIZE); }); }
  // ∗238: the corners of order 2 and 3 are 0.36 apart, and share nine tenths of it
  const m = makeModel(parseSignature('*238')), cs = cornerSizes(m), s = sizesFor(m), feats = featuresOf(m);
  assert.deepEqual(m.st.corners, [2, 3, 8]);
  feats.forEach((x) => { if (x.kind === 'corner') assert.equal(s[x.i], cs[x.corner], 'a mirror polygon\'s corners are features: the same sizes'); });
  const sc = scene(m, 4.6), copies = (k) => sc.corners.filter((c) => c.k === k && !c.ideal), nearest = (list) => list.reduce((b, c) => (!b || c.p[2] < b.p[2] ? c : b), null);
  const a = nearest(copies(0)), d23 = Math.min(...copies(1).map((c) => dist(c.p, a.p))), d28 = Math.min(...copies(2).map((c) => dist(c.p, a.p)));
  assert.ok(Math.abs(d23 - 0.3635) < 2e-3, `the corners of order 2 and 3 are ${d23} apart`);
  const reach = (p, size) => 0.6 * size * (1 + Math.min(0.34, (0.22 * Math.PI) / p));
  assert.ok(Math.abs(reach(2, cs[0]) + reach(3, cs[1]) - 0.9 * d23) < 1e-9, `their prints reach ${reach(2, cs[0])} and ${reach(3, cs[1])}: nine tenths of the way between them`);
  assert.ok(cs[0] < 0.25 && cs[1] < 0.25, `∗238: ${cs}`);
  // ... and the room is given back: measured against the two at their usual size the corner of order 8 would be
  // made smaller (0.62 x 0.9 x 0.76 / 0.90 = 0.47); beside the two as small as they now are it has all its room
  assert.ok((0.9 * d28) / (reach(2, CORNER_SIZE) + reach(8, CORNER_SIZE)) < 0.8, 'at the usual sizes the corners of order 2 and 8 would not fit');
  assert.equal(cs[2], CORNER_SIZE, `∗238: the corner of order 8 keeps its size (${cs})`);
  assert.ok(reach(2, cs[0]) + reach(8, cs[2]) <= 0.9 * d28 + 1e-9, 'and the two still fit');
  { const c7 = cornerSizes(makeModel(parseSignature('*237'))); assert.ok(c7[0] >= 0.16 && c7[0] < 0.2 && c7[2] > 0.45, `∗237: ${c7}`); }
  for (const text of [...FAMOUS, ...OTHERS, ...AT_INFINITY]) for (const v of cornerSizes(makeModel(parseSignature(text)))) assert.ok(v >= 0.16 - 1e-12 && v <= CORNER_SIZE + 1e-12, `${text}: a corner's print of size ${v}`);
  // a cone point close to a crown's corner gives way with it, and keeps its size where no corner is near
  const near = sizesFor(makeModel(parseSignature('5*2')));
  assert.ok(near[0] >= 0.16 && near[0] <= 0.9, `5∗2: ${near}`);
});

test('a corner at infinity: a smaller print stands further up the cusp, and ∗23∞ has one that keeps inside its tile', () => {
  // the same two commas, as much smaller as the strips are narrower where they stand
  assert.equal(idealOff(CORNER_SIZE), IDEAL_OFF);
  assert.ok(Math.abs(idealOff(CORNER_SIZE / 2) - (IDEAL_OFF - Math.log(2))) < 1e-12);
  const coords = (q) => { const e = -mdot(q, [0, -1, 1]); return [q[0] / e, Math.log(e)]; };   // (s along the horocycle of length 1, h outside it)
  const full = kaleidoPolys(Infinity, CORNER_SIZE), half = kaleidoPolys(Infinity, CORNER_SIZE / 2);
  assert.equal(full.length, 2); assert.equal(half.length, 2);
  for (let i = 0; i < 2; i++) for (let j = 0; j < full[i].length; j++) {
    const [s1, h1] = coords(full[i][j]), [s2, h2] = coords(half[i][j]);
    assert.ok(Math.abs(s2 - s1) < 1e-9, 'as far along its strip');
    assert.ok(Math.abs((h2 - idealOff(CORNER_SIZE / 2)) - (h1 - IDEAL_OFF) / 2) < 1e-9, 'half as thick, about the place where the strip is half as wide');
  }
  // where the usual place is free the print keeps its size
  for (const text of ['*∞∞∞', '*33∞', '*2∞∞∞', '*23∞∞', '22*∞', '333*∞', 'o*∞', '3*∞']) {
    const m = makeModel(parseSignature(text)), cs = cornerSizes(m);
    m.st.corners.forEach((p, k) => { if (p === Infinity) assert.equal(cs[k], CORNER_SIZE, `${text}: the corner at infinity (${cs})`); });
  }
  // ∗23∞: the tile's far side runs between the corner's horocycle of length 1 and the corner, so the usual commas
  // lay beyond it, in the next tiles. A tile lies on one side of every mirror: a comma is inside its tile when
  // every point of it is on the side of every mirror (but the sides of its own strip, which run to the corner)
  // that a point far up its strip is on.
  const text = '*23∞', m = makeModel(parseSignature(text)), cs = cornerSizes(m), k = m.st.corners.indexOf(Infinity);
  assert.ok(k === 2 && cs[k] < 0.5 && cs[k] > 0.2, `${text}: ${cs}`);
  assert.ok(cs[0] > 0.25 && cs[1] > 0.25, `${text}: the two corners keep a print one can see (${cs})`);
  const sc = scene(m, 4.6), list = sc.corners.filter((c) => c.k === k && c.ideal), base = list.reduce((b, c) => (!b || c.p[2] < b.p[2] ? c : b), null);
  const X = apply(base.T, [0, -1, 1]);
  const walls = sc.segs.filter((sg) => Math.min(dist(sg[0], base.p), dist(sg[1], base.p)) < 3 + dist(sg[0], sg[1])).map((sg) => lineThrough(sg[0], sg[1])).filter((n) => Math.abs(mdot(n, X)) > 1e-3);
  assert.ok(walls.length > 10, `${walls.length} mirrors near that are not sides of its strips`);
  const beyond = (size) => {
    let n = 0;
    kaleidoPolys(Infinity, size).forEach((poly, i) => {
      const up = apply(base.T, apply(horo(i === 0 ? 0.25 : -0.25), [0, Math.sinh(-3), Math.cosh(-3)]));
      for (const w of walls) if (poly.some((v) => mdot(apply(base.T, v), w) * mdot(up, w) < 0)) n++;
    });
    return n;
  };
  assert.ok(beyond(CORNER_SIZE) >= 2, 'at the usual size the commas lay beyond a mirror of their tile');
  assert.equal(beyond(cs[k]), 0, 'at their own size they are inside it');
});

