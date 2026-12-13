// motifs.test.js — the prints that put one figure round every feature (motifs.js: Scrolls, Pinwheels, and the comma
// with an edge), and how commas.js lays and fits them.
//
// His notes (Sat 5 Dec 2026, 22:23 and 23:50): "some other pattern to use instead of commas ... a uniform setting
// across by defaults ... in the style of Kagome and Voronoi ... some interesting asymmetric pattern ... a couple of
// choices ... something that allows me to use chirality, and it should also respect the dark and light theme"; "I
// really need a good pattern to replace comma, because if I'm gonna introduce the unfolding, I wanna be able to match
// the unfolding to the pattern". What an unfolding needs of the figures is tested here: each keeps within the room
// its feature has, has no mirror of its own, and round a point of order p stand p of it exactly a p-th of a turn apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOTIFS, isMotif, reachOf, cornerReachOf, EDGE, outset, band, lift, lone, figure, kaleido, figureOn, kaleidoOn,
} from '../src/motifs.js';
import {
  sizesFor, cornerSizes, placesFor, figuresFor, figureDiscs, discsMeeting, framesOf, polysFor, commasEuclid, commasSphere,
} from '../src/commas.js';
import { makeModel, parseSignature, featuresOf } from '../src/model.js';
import { BY_ID } from '../src/vendor/folding/groups.js';
import { find, glyph } from '../src/vendor/folding/patterns/paisley.js';
import { FAMOUS } from '../src/famous-data.js';

const TAU = 2 * Math.PI;
const SIZES = [0.16, 0.5, 0.9];
const ORDERS = [1, 2, 3, 4, 5, 6, 7, 8, 12, 20, 36];
const CORNERS = [2, 3, 4, 6, 8, 12];
const far = (polys) => Math.max(...polys.flatMap((poly) => poly.map((q) => Math.hypot(q[0], q[1]))));
const inside = (q, poly) => {
  let odd = false;
  for (let i = 0, n = poly.length, j = n - 1; i < n; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
};
const doubled = (poly) => { let k = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-12) k++; } return k; };
const rot = (q, a) => [Math.cos(a) * q[0] - Math.sin(a) * q[1], Math.sin(a) * q[0] + Math.cos(a) * q[1]];
const model = (sig) => makeModel(parseSignature(sig));

test('the family: Scrolls first (it stands where the commas stood), then Pinwheels, then the comma with an edge', () => {
  assert.deepEqual(MOTIFS, ['scrolls', 'pinwheels', 'drops']);
  assert.ok(MOTIFS.every(isMotif) && !isMotif('commas') && !isMotif('chain'));
});

test('a figure keeps within the room its feature has, edge and all: round a cone point, and alone', () => {
  for (const style of MOTIFS) for (const p of ORDERS) for (const size of SIZES) {
    const got = figure(style, p, size), R = reachOf(p) * size;
    assert.equal(got.fill.length, got.edge.length, `${style} ${p}: an edge for every figure`);
    assert.equal(got.fill.length % p, 0, `${style} ${p}: as many figures round the point as its order (${got.fill.length})`);
    assert.ok(far(got.edge) <= R * (1 + 1e-9), `${style} order ${p} size ${size}: the edge reaches ${far(got.edge).toFixed(4)}, the room is ${R.toFixed(4)}`);
    assert.ok(far(got.fill) <= R * (1 - 0.5 * EDGE), `${style} order ${p} size ${size}: the figure itself stops short of the room by its edge`);
    assert.ok(far(got.fill) >= 0.8 * R, `${style} order ${p} size ${size}: and uses the room (${(far(got.fill) / R).toFixed(2)} of it)`);
  }
  for (const style of MOTIFS) for (const radius of [0.1, 0.5, 2]) {
    const got = lone(style, radius);
    assert.ok(far(got.edge) <= radius * (1 + 1e-9) && far(got.fill) >= 0.75 * radius, `${style} alone within ${radius}: reaches ${far(got.edge).toFixed(4)}`);
  }
});

test('round a point of order p the figures are p of one, exactly a p-th of a turn apart', () => {
  for (const style of MOTIFS) for (const p of ORDERS.filter((x) => x > 1)) {
    const got = figure(style, p, 0.7), per = got.fill.length / p;
    for (const [name, polys] of [['figure', got.fill], ['edge', got.edge]]) {
      for (let i = 0; i < polys.length; i++) {
        const turned = polys[i].map((q) => rot(q, TAU / p)), next = polys[(i + per) % polys.length];
        assert.equal(turned.length, next.length, `${style} ${p}: ${name} ${i} and the next have as many points`);
        const off = Math.max(...turned.map((q, j) => Math.hypot(q[0] - next[j][0], q[1] - next[j][1])));
        assert.ok(off < 1e-9, `${style} order ${p}: ${name} ${i} turned by a ${p}-th of a turn is ${name} ${i + per} (${off.toExponential(1)} off)`);
      }
    }
  }
});

/**
 * How unlike its mirror image a figure is: its outline is laid on a grid of rings and rays about its own middle (the
 * middle of its area), and for every mirror through that middle the cells where the figure is and its image is not
 * are counted. The least count over all mirrors, as a part of the figure's own cells: 0 for a figure with a mirror.
 * (A figure's mirror, if it had one, would pass through the middle of its area. Round a corner the question is
 * another: the corner's own mirrors are the pattern's, and the one figure of a wedge must have no mirror THROUGH THE
 * CORNER, or the pattern would have one more than the surface: `about`.)
 */
function handedness(polys, about = null) {
  const NR = 26, NA = 240, R = far(polys);
  let cx = 0, cy = 0, n = 0;
  const G = 60;
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) { const q = [((i + 0.5) / G * 2 - 1) * R, ((j + 0.5) / G * 2 - 1) * R]; if (polys.some((poly) => inside(q, poly))) { cx += q[0]; cy += q[1]; n++; } }
  cx /= n; cy /= n;
  // (about: the mirrors through that point instead, a corner's own point)
  if (about) { cx = about[0]; cy = about[1]; }
  const R2 = Math.max(...polys.flatMap((poly) => poly.map((q) => Math.hypot(q[0] - cx, q[1] - cy))));
  const mask = [];
  let area = 0;
  for (let i = 0; i < NR; i++) {
    const row = new Uint8Array(NA), r = ((i + 0.5) / NR) * R2;
    for (let j = 0; j < NA; j++) { const a = ((j + 0.5) / NA) * TAU, q = [cx + r * Math.cos(a), cy + r * Math.sin(a)]; if (polys.some((poly) => inside(q, poly))) { row[j] = 1; area += i + 0.5; } }
    mask.push(row);
  }
  let least = Infinity;
  // (a mirror through the cell boundary j0, and one through the middle of a cell: cell j goes to s - 1 - j, s over all)
  for (let s = 0; s < 2 * NA; s++) {
    let miss = 0;
    for (let i = 0; i < NR; i++) { const row = mask[i]; for (let j = 0; j < NA; j++) if (row[j] && !row[(((s - 1 - j) % NA) + NA) % NA]) miss += i + 0.5; }
    if (miss < least) least = miss;
  }
  return least / area;
}

test('no figure has a mirror of its own: under every mirror a good part of it falls where it is not', () => {
  // (the measure itself: a figure with a mirror reads 0, and a figure's mirror image reads what the figure reads)
  const square = [[[-1, -1], [1, -1], [1, 1], [-1, 1]]], arrow = [[[0, -1], [0.3, 0.2], [1, 0.2], [0, 1], [-1, 0.2], [-0.3, 0.2]]];
  assert.ok(handedness(square) < 0.02 && handedness(arrow) < 0.04, `a square and an arrow have mirrors: ${handedness(square).toFixed(3)}, ${handedness(arrow).toFixed(3)}`);
  for (const style of MOTIFS) {
    for (const p of [1, 2, 3, 4, 6, 8]) {
      const got = figure(style, p, 0.7), h = handedness(got.fill);
      assert.ok(h > 0.12, `${style} round a point of order ${p}: under its nearest mirror ${(100 * h).toFixed(0)} % of it falls where it is not`);
      const image = got.fill.map((poly) => poly.map((q) => [q[0], -q[1]]));
      assert.ok(Math.abs(handedness(image) - h) < 0.03, `${style} ${p}: its mirror image is as far from a mirror`);
    }
    // (the one figure of a corner's wedge: no mirror through the corner lays it on itself, so the corner has its own
    // mirrors and no others. A pinwheel's is a plank aslant: a plank has mirrors, but none of them through the corner)
    for (const p of [2, 3, 4, 6]) {
      const got = kaleido(style, p, 0.62), per = got.fill.length / (2 * p), h = handedness(got.fill.slice(0, 1), [0, 0]);
      assert.equal(per, 1, `${style} corner ${p}: one figure a wedge`);
      assert.ok(h > 0.1, `${style} in a corner of order ${p}: no mirror through the corner lays the figure of a wedge on itself (${(100 * h).toFixed(0)} %)`);
    }
  }
});

test('round a corner of order p: a figure in each of its 2p wedges, each the mirror image of its neighbour, clear of both mirrors', () => {
  for (const style of MOTIFS) for (const p of CORNERS) for (const size of [0.2, 0.62]) {
    const got = kaleido(style, p, size), R = cornerReachOf(p) * size, w = Math.PI / p, e = EDGE * R;
    assert.equal(got.fill.length, 2 * p, `${style} corner ${p}: ${2 * p} figures`);
    assert.ok(far(got.edge) <= R * (1 + 1e-9), `${style} corner ${p} size ${size}: within its room (${far(got.edge).toFixed(4)} of ${R.toFixed(4)})`);
    got.edge.forEach((poly, i) => {
      // (the wedge the figure's first point is in holds all of it, the edge and a little more clear of both sides)
      const k = Math.floor(((Math.atan2(poly[0][1], poly[0][0]) + TAU) % TAU) / w);
      for (const q of poly) {
        const a = rot(q, -k * w), lo = a[1], hi = a[0] * Math.sin(w) - a[1] * Math.cos(w);
        assert.ok(lo >= 0.2 * e && hi >= 0.2 * e, `${style} corner ${p} size ${size}: figure ${i} keeps clear of its wedge's mirrors (${(lo / e).toFixed(2)} and ${(hi / e).toFixed(2)} edges off)`);
      }
    });
    // (the figure of the wedge after the mirror on the x axis is the first one's image, run the other way round)
    const image = got.fill[0].map((q) => [q[0], -q[1]]).reverse();
    assert.ok(got.fill[1].length === image.length && Math.max(...image.map((q, j) => Math.hypot(q[0] - got.fill[1][j][0], q[1] - got.fill[1][j][1]))) < 1e-9, `${style} corner ${p}: the second figure is the first one's mirror image`);
    // (and every figure is run the same way round: mirrored figures of the other sense would cancel in one fill)
    const sense = (poly) => { let a = 0; for (let i = 0, n = poly.length; i < n; i++) { const u = poly[i], v = poly[(i + 1) % n]; a += u[0] * v[1] - v[0] * u[1]; } return Math.sign(a); };
    assert.equal(new Set(got.fill.map(sense)).size, 1, `${style} corner ${p}: every outline runs the same way round`);
  }
});

test('the edge is the figure a little larger: it holds the figure, point for point, and a corner stays a corner', () => {
  for (const style of MOTIFS) for (const p of [1, 2, 3, 5, 8]) {
    const got = figure(style, p, 0.7), e = EDGE * reachOf(p) * 0.7;
    got.fill.forEach((poly, i) => {
      assert.equal(poly.length, got.edge[i].length, `${style} ${p}: the edge has the figure's points`);
      assert.ok(poly.every((q) => inside(q, got.edge[i])), `${style} ${p}: figure ${i} lies inside its edge`);
      const gaps = poly.map((q, j) => Math.hypot(q[0] - got.edge[i][j][0], q[1] - got.edge[i][j][1]));
      assert.ok(Math.min(...gaps) >= 0.95 * e && Math.max(...gaps) <= 2 * e + 1e-12, `${style} ${p}: the edge stands ${(Math.min(...gaps) / e).toFixed(2)} to ${(Math.max(...gaps) / e).toFixed(2)} of its width off the figure`);
      assert.equal(doubled(poly), doubled(got.edge[i]), `${style} ${p}: a point that stands twice stands twice in the edge`);
    });
  }
  // (what stands twice: the four corners of a plank, the tip of a comma's tail, and nothing of a scroll)
  assert.ok(figure('pinwheels', 4, 0.7).fill.every((poly) => doubled(poly) === 4), 'a plank has four corners, each given twice');
  assert.ok(figure('pinwheels', 1, 0.7).fill.length === 2 && figure('pinwheels', 2, 0.7).fill.length === 2, 'alone, a pinwheel is an L of two planks; round a point of order 2, two planks');
  assert.ok(figure('scrolls', 3, 0.7).fill.every((poly) => doubled(poly) === 0) && figure('scrolls', 1, 0.7).fill.every((poly) => doubled(poly) === 0), 'a scroll is round all over: no corner');
  for (const p of ORDERS) assert.ok(figure('drops', p, 0.7).fill.every(poly => doubled(poly) === 0), 'the Unfold paisley has a round tip');
});

test('Commas reuse the large *× Unfold paisley without warping it, including at corners and on a lone site', () => {
  const [, , , , curl, cut, tip] = find(BY_ID['*x']).info.grown[0];
  const { pts } = glyph(curl / 16, cut, tip);
  // Undo just translation, rotation and scale using a head point and a tip point.
  // Every other sample must then lie on the Unfold outline, in the same order.
  const n = pts.length / 2;
  const at = i => [pts[2 * i], pts[2 * i + 1]];
  const ref = at(65), end = at(489);
  const dx = end[0] - ref[0], dy = end[1] - ref[1];
  const marks = [...ORDERS.map(p => figure('drops', p, 0.7)), ...CORNERS.map(p => kaleido('drops', p, 0.4))];
  for (const { fill: [poly] } of marks) {
    const [x, y] = poly[0], [ex, ey] = poly[poly.half - 1];
    const u = ex - x, v = ey - y, d = u * u + v * v;
    const a = (dx * u + dy * v) / d, b = (dy * u - dx * v) / d;
    let i = 0;
    for (const [px, py] of poly) {
      const fx = ref[0] + a * (px - x) - b * (py - y);
      const fy = ref[1] + b * (px - x) + a * (py - y);
      while (i < n + 65 && Math.hypot(at(i % n)[0] - fx, at(i % n)[1] - fy) > 1e-8) i++;
      assert.ok(i++ < n + 65, 'every sample follows the same side of the same curl');
    }
  }
});

test('a plank of a pinwheel ends against the side of the plank before it, a gap away, and runs out free at the other end', () => {
  for (const p of [3, 4, 5, 6, 8]) {
    const got = figure('pinwheels', p, 0.8), planks = got.fill;
    assert.equal(planks.length, p);
    for (let i = 0; i < p; i++) {
      const mine = planks[i], before = planks[(i + p - 1) % p];
      assert.ok(mine.every((q) => !inside(q, before)) && before.every((q) => !inside(q, mine)), `order ${p}: plank ${i} and the one before it do not overlap`);
      // (its cut end's corners: the two doubled points nearest the plank before it)
      const corners = mine.filter((q, j) => { const b = mine[(j + 1) % mine.length]; return Math.abs(q[0] - b[0]) + Math.abs(q[1] - b[1]) < 1e-12; });
      const toBefore = (q) => { let d = Infinity; for (let j = 0; j < before.length; j++) { const a = before[j], b = before[(j + 1) % before.length], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy; if (l2 < 1e-18) continue; const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / l2)); d = Math.min(d, Math.hypot(q[0] - a[0] - t * vx, q[1] - a[1] - t * vy)); } return d; };
      const ds = corners.map(toBefore).sort((a, b) => a - b), R = reachOf(p) * 0.8;
      assert.ok(Math.abs(ds[0] - ds[1]) < 1e-9 && ds[0] > 0.01 * R && ds[0] < 0.08 * R, `order ${p}: the cut end's two corners stand the same gap off the plank before (${(ds[0] / R).toFixed(3)} and ${(ds[1] / R).toFixed(3)} of the reach)`);
      assert.ok(ds[2] > 4 * ds[0], `order ${p}: and the far end stands free (${(ds[2] / R).toFixed(3)} of the reach off)`);
    }
  }
});

test('outset and band: an outline a width outside; a corner mitred, never drawn out to a spike; a point given twice stays twice', () => {
  const sq = [[0, 0], [2, 0], [2, 2], [0, 2]], out = outset(sq, 0.1);
  assert.deepEqual(out.map((q) => q.map((v) => +v.toFixed(9))), [[-0.1, -0.1], [2.1, -0.1], [2.1, 2.1], [-0.1, 2.1]], 'a square a tenth larger all round');
  assert.deepEqual(outset(sq.slice().reverse(), 0.1).map((q) => q.map((v) => +v.toFixed(9))), [[-0.1, 2.1], [2.1, 2.1], [2.1, -0.1], [-0.1, -0.1]], 'whichever way round it is given');
  const twice = outset([[0, 0], [0, 0], [2, 0], [2, 2], [2, 2], [0, 2]], 0.1);
  assert.equal(twice.length, 6); assert.equal(doubled(twice), 2);
  const spike = outset([[0, 0], [4, 0.1], [0, 0.2]], 0.1);
  assert.ok(Math.hypot(spike[1][0] - 4, spike[1][1] - 0.1) <= 0.2 + 1e-12, 'a sharp tip moves out by no more than twice the width');
  const flat = band([[0, 0], [1, 0], [2, 0]], 0.25, 'flat', 'flat');
  assert.equal(doubled(flat), 4);
  assert.ok(flat.every((q) => Math.abs(Math.abs(q[1]) - 0.25) < 1e-12 && q[0] >= -1e-12 && q[0] <= 2 + 1e-12), 'a flat band is its oblong');
  const round = band([[0, 0], [1, 0], [2, 0]], 0.25);
  assert.equal(doubled(round), 0);
  assert.ok(Math.abs(Math.max(...round.map((q) => q[0])) - 2.25) < 0.01 && Math.abs(Math.min(...round.map((q) => q[0])) + 0.25) < 0.01, 'a round end reaches half a width past the line');
  // (an end cut along the line x + y = 0.5: its two corners lie on that line)
  const s = Math.SQRT1_2, cut = band([[0, 0], [1, 0], [2, 0]], 0.25, [s, s, 0.5 * s], 'flat');
  const ends = cut.filter((q, j) => { const b = cut[(j + 1) % cut.length]; return Math.abs(q[0] - b[0]) + Math.abs(q[1] - b[1]) < 1e-12 && q[0] < 1; });
  assert.equal(ends.length, 2);
  assert.ok(ends.every((q) => Math.abs(q[0] + q[1] - 0.5) < 1e-12), 'a cut end lies along its line');
  const thin = band([[0, 0], [1, 0], [2, 0]], (u) => 0.3 - 0.2 * u, 'flat', 'flat');
  assert.ok(Math.abs(Math.max(...thin.filter((q) => q[0] < 0.01).map((q) => q[1])) - 0.3) < 1e-12 && Math.abs(Math.max(...thin.filter((q) => q[0] > 1.99).map((q) => q[1])) - 0.1) < 1e-12, 'a band may thin along its way');
});

test('lift: the plane at the feature goes onto the surface by the map that keeps the rays and the lengths along them', () => {
  const pts = [[0.3, 0.4], [-1.2, 0.5], [0, 0], [0, -2]];
  const H = lift(pts, 'H'), S = lift(pts, 'S'), E = lift(pts, 'E');
  pts.forEach((q, i) => {
    const r = Math.hypot(q[0], q[1]);
    assert.ok(Math.abs(H[i][2] * H[i][2] - H[i][0] * H[i][0] - H[i][1] * H[i][1] - 1) < 1e-12, 'on the hyperboloid');
    assert.ok(Math.abs(Math.acosh(H[i][2]) - r) < 1e-12, `as far from the feature as in the plane (${r})`);
    assert.ok(Math.abs(S[i][0] ** 2 + S[i][1] ** 2 + S[i][2] ** 2 - 1) < 1e-12 && Math.abs(Math.acos(S[i][2]) - r) < 1e-12, 'on the sphere likewise');
    assert.deepEqual(E[i], [q[0], q[1], 1]);
    if (r > 0) { assert.ok(Math.abs(Math.atan2(H[i][1], H[i][0]) - Math.atan2(q[1], q[0])) < 1e-12 && Math.abs(Math.atan2(S[i][1], S[i][0]) - Math.atan2(q[1], q[0])) < 1e-12, 'along the same ray'); }
  });
});

test('the same asking is answered with the same arrays (a drawer keeps its mesh by them)', () => {
  const a = figureOn('scrolls', 3, 0.5, 'E'), b = figureOn('scrolls', 3, 0.5, 'E');
  assert.ok(a === b && a.polys === b.polys && a.under === b.under, 'one object for one asking');
  assert.ok(figureOn('scrolls', 3, 0.5, 'H') !== a && figureOn('scrolls', 3, 0.51, 'E') !== a && figureOn('pinwheels', 3, 0.5, 'E') !== a && figureOn('scrolls', 4, 0.5, 'E') !== a, 'another for another');
  assert.ok(kaleidoOn('drops', 4, 0.5, 'E') === kaleidoOn('drops', 4, 0.5, 'E') && kaleidoOn('drops', 4, 0.5, 'E') !== figureOn('drops', 4, 0.5, 'E'));
  assert.deepEqual(a.polys, figure('scrolls', 3, 0.5).fill.map((poly) => lift(poly, 'E')), 'and it is the figure, lifted');
  assert.deepEqual(a.under, figure('scrolls', 3, 0.5).edge.map((poly) => lift(poly, 'E')));
  // (a flat surface makes its figures at every build of the scene: the same ones while its shape rests)
  for (const sig of ['333', '*632', 'o', '22x']) {
    const st = model(sig).st, one = commasEuclid(st, 'pinwheels'), two = commasEuclid(st, 'pinwheels');
    const kept = one.polys.every((p, f) => p === two.polys[f]) && one.under.every((p, f) => p === two.under[f]);
    assert.ok(kept && one.polys.some(Boolean), `${sig}: two builds hand over the same outlines`);
  }
});

test('every feature of a surface has its figure, as it had its comma: hyperbolic, flat, a frieze, a rosette, a sphere', () => {
  for (const style of MOTIFS) {
    for (const sig of ['3333', '2345', 'o33', 'oo', '23i', '*2223', '3*22', '*2i3', 'o2', '*|*|*', 'fff', '2222']) {
      const m = model(sig), feats = featuresOf(m), sizes = sizesFor(m, style), got = figuresFor(m, sizes, style), old = polysFor(m, sizes);
      assert.equal(got.polys.length, old.length, `${sig} ${style}: an entry for every feature`);
      got.polys.forEach((polys, f) => {
        assert.equal(!!(polys && polys.length), !!(old[f] && old[f].length), `${sig} ${style}: feature ${f} (${feats[f] ? feats[f].kind : '?'}) has a figure where it had a comma`);
        if (!polys) return;
        assert.equal(got.under[f].length, polys.length, `${sig} ${style}: an edge under every figure of feature ${f}`);
        // (2222 is flat, and laid by the same code as the hyperbolic ones: its figures lie in the plane z = 1)
        for (const poly of polys.concat(got.under[f])) for (const q of poly) assert.ok(m.kind === 'E' ? q[2] === 1 : Math.abs(q[2] * q[2] - q[0] * q[0] - q[1] * q[1] - 1) < 1e-6 * q[2] * q[2], `${sig} ${style}: on the ${m.kind === 'E' ? 'plane' : 'hyperboloid'}`);
      });
    }
    for (const sig of ['333', '*632', 'o', '22x', '*x', 'ii', '22i', '2*i', '5.', '*5.', '.', '*.']) {
      const st = model(sig).st, got = commasEuclid(st, style), old = commasEuclid(st);
      assert.equal(got.polys.length, old.polys.length, `${sig} ${style}`);
      assert.deepEqual(got.frames, old.frames, `${sig} ${style}: where the commas stood`);
      assert.deepEqual(got.size, old.size, `${sig} ${style}: as large as the commas`);
      got.polys.forEach((polys, f) => { assert.equal(!!polys, !!old.polys[f], `${sig} ${style}: feature ${f}`); if (polys) assert.equal(got.under[f].length, polys.length); });
      assert.ok(old.under.every((u) => u === null), `${sig}: the old commas have no edge`);
      // (each figure of these three is one outline: a cone point of order p has p of them, a corner 2p, a figure
      // in each wedge between its mirrors)
      const feats = featuresOf(model(sig));
      feats.forEach((x) => {
        if (x.kind === 'cone') assert.equal(got.polys[x.i].length, x.order, `${sig} ${style}: ${x.order} figures round a cone point of order ${x.order}`);
        if (x.kind === 'corner') assert.equal(got.polys[x.i].length, 2 * x.order, `${sig} ${style}: ${2 * x.order} figures round a corner of order ${x.order}`);
      });
      if (sig === '*632') assert.deepEqual(feats.map((x) => x.kind + x.order), ['corner6', 'corner3', 'corner2']);
    }
    for (const sig of ['532', '*532', '22', '3*2']) {
      const st = model(sig).st, got = commasSphere(st, style), old = commasSphere(st);
      assert.equal(got.key, style); assert.equal(old.key, '');
      assert.equal(got.polys.length % old.polys.length, 0, `${sig} ${style}: figures by the symmetries (${got.polys.length} outlines for ${old.polys.length} commas)`);
      const edges = got.polys.filter((p) => p.edge).length;
      assert.equal(edges * 2, got.polys.length, `${sig} ${style}: an edge for every figure`);
      assert.ok(got.polys.slice(0, edges).every((p) => p.edge) && got.polys.slice(edges).every((p) => !p.edge), `${sig} ${style}: the edges are painted first`);
      for (const p of got.polys) for (const q of p.pts) assert.ok(Math.abs(q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - 1) < 1e-9, `${sig} ${style}: on the sphere`);
    }
  }
});

test('at the shape a surface opens with, no two figures meet: an end of a handle slides along its waist to where it has room', () => {
  const famous = [...new Set(FAMOUS.entries.map((e) => e.sig))];
  const typed = ['o2', 'o3', 'o4', 'o5', 'o22', 'o23', 'o33', 'o222', 'o234', 'oo', 'oo2', 'ooo', 'o2*', 'o*', 'o*2', 'ox', 'o2x', 'oi', 'o2i', 'oii', 'o**', 'oxx', '*|*|*'];
  let seen = 0, met = 0, back = 0;
  const moved = [];
  for (const sig of [...famous, ...typed]) {
    let m;
    try { m = model(sig); } catch { continue; }
    if (m.kind !== 'H' || m.st.elementary) continue;
    seen++;
    for (const style of MOTIFS) {
      const sizes = sizesFor(m, style), cs = cornerSizes(m, style), zero = sizes.map(() => 0);
      const before = discsMeeting(figureDiscs(m, sizes, zero, 3.6, cs));
      const at = placesFor(m, sizes, style, cs);
      const after = discsMeeting(figureDiscs(m, at.size, at.shift, 3.6, at.cornerSize));
      assert.equal(after.length, 0, `${sig} ${style}: two figures' discs meet (${after.map((v) => `${v.a}~${v.b}: ${v.need.toFixed(2)} over ${v.have.toFixed(2)}`).join('; ')})`);
      if (!before.length) {
        assert.deepEqual(at.shift, zero, `${sig} ${style}: figures that were clear stay where the commas stood`);
        assert.deepEqual(at.size, sizes, `${sig} ${style}: and as large`);
      } else if (style === 'scrolls') { met++; moved.push(sig); }
      assert.ok(at.size.every((s, i) => s <= sizes[i] + 1e-12 && (!(sizes[i] > 0) || s >= 0.08)), `${sig} ${style}: no figure is made larger, none smaller than a twelfth`);
      const feats = featuresOf(m);
      assert.ok(at.shift.every((s, i) => !s || feats[i].kind === 'port' || feats[i].kind === 'halfFunnel'), `${sig} ${style}: only an end's figure slides`);
      at.shift.forEach((s, i) => { if (s) { const L = m.st.cuts[feats[i].end.c].len; assert.ok(Math.abs(s) <= L / 2 + 1e-9, `${sig} ${style}: feature ${i} slid ${s.toFixed(3)} along a waist ${L.toFixed(3)} long: the short way round`); if (s < 0) back++; } });
    }
  }
  assert.ok(seen >= 80, `${seen} surfaces of the hyperbolic plane were looked at`);
  assert.ok(met >= 5 && moved.includes('o2') && moved.includes('o3') && moved.includes('o22'), `the fit had work to do on ${moved.join(', ')}`);
  assert.ok(back >= 1, `some figure slid backwards along its waist (${back} did)`);
  // (o2 as it opens: the cone point's figure and the figure of an end stood on each other)
  const m = model('o2'), sizes = sizesFor(m, 'scrolls'), was = discsMeeting(figureDiscs(m, sizes, [0, 0, 0]));
  assert.ok(was.length >= 1 && was[0].have < 0.6 * was[0].need, `o2: the worst pair stood ${was[0].have.toFixed(2)} apart and needed ${was[0].need.toFixed(2)}`);
  const at = placesFor(m, sizes, 'scrolls', cornerSizes(m, 'scrolls'));
  assert.ok(at.shift[1] !== 0 && Math.abs(at.shift[1]) <= 1 + 1e-9 && at.size[0] < sizes[0] && at.size[1] < sizes[1] && at.size.every((s) => s > 0.4), `o2: an end's figure slid ${at.shift[1].toFixed(2)} along its waist of length 2, and the three are a little smaller (${at.size.map((s) => s.toFixed(2)).join(', ')})`);
  // (the old commas are left as they were)
  const old = placesFor(m, sizes, 'commas');
  assert.deepEqual(old.shift, [0, 0, 0]); assert.deepEqual(old.size, sizes);
  // (and the figure is where the frame with that angle puts it: the shift is an angle like any other)
  const f0 = framesOf(m, [0, 0, 0]), f1 = framesOf(m, at.shift);
  assert.deepEqual(f0[0], f1[0]);
  assert.ok(Math.abs(f0[1][2] - f1[1][2]) + Math.abs(f0[1][5] - f1[1][5]) > 0.1, 'the slid figure\'s frame stands elsewhere along the waist');
});


test('a corner\'s figures are fitted like any others: a polygon\'s corners (features), and a crown\'s (none)', () => {
  // (the figures asked three times as large as the surface has room for)
  for (const [sig, crown] of [['*2223', false], ['3*22', false], ['o*22', true]]) {
    const m = model(sig), feats = featuresOf(m), n = feats.length;
    const sizes = sizesFor(m, 'scrolls').map((v) => 3 * v), cs = Array.from(cornerSizes(m, 'scrolls')).map((v) => (v > 0 ? 3 * v : v)), zero = sizes.map(() => 0);
    const given = cs.slice(), before = discsMeeting(figureDiscs(m, sizes, zero, 3.6, cs));
    const isCorner = (f) => (f >= n ? true : feats[f].kind === 'corner');
    assert.ok(before.some((v) => isCorner(v.a) || isCorner(v.b)), `${sig}: a corner's figures meet another's (${before.map((v) => v.a + '~' + v.b).join(' ')})`);
    if (crown) {
      assert.ok(feats.every((x) => x.kind !== 'corner') && m.st.corners.length === 2, `${sig}: its corners are no features`);
      assert.ok(before.some((v) => v.a >= n || v.b >= n), `${sig}: a crown's corner is numbered after the features (${n} + its number)`);
    }
    const at = placesFor(m, sizes, 'scrolls', cs);
    const after = discsMeeting(figureDiscs(m, at.size, at.shift, 3.6, at.cornerSize));
    assert.equal(after.length, 0, `${sig}: fitted, none meet (${after.map((v) => v.a + '~' + v.b).join(' ')})`);
    assert.deepEqual(cs, given, `${sig}: the sizes handed in are left as they were`);
    if (crown) assert.ok(at.cornerSize.every((v, k) => v < given[k]), `${sig}: the crown's corners are made smaller (${at.cornerSize.map((v) => v.toFixed(2)).join(', ')} from ${given.map((v) => v.toFixed(2)).join(', ')})`);
    else assert.ok(feats.filter((x) => x.kind === 'corner').every((x) => at.size[x.i] < sizes[x.i]), `${sig}: the corners are made smaller`);
  }
});
