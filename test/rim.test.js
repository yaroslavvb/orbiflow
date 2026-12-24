// rim.test.js — the mirror that goes round a cup, a tube or a Möbius band (rim.js): its teeth, its open ends at infinity;
// every corner of every mirror on the page's figures, with the sign and the colour it is told by; and what hides a label.
//
// His note of Fri 11 Dec 2026, 20:43: a corner at infinity is left unmet (open-end.test.js has the plates). And from the
// survey of that day: on the shape of ∗642 three corners were three red balls alike, with nothing to tell the 6 from the 4.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { buildExtendedMesh, CORNER_BEAD } from '../src/gl3-mesh.js';
import { HORN_LEN, HORN_SLOPE, HORN_GAP } from '../src/open-end.js';
import { CUP_TOOTH, TUBE_TOOTH, BAND_TOOTH, rimOf, endRows, cupOf, tubeRims, tubeTips, tubePlace, bandRim, bandPoint, columnsFor, cornerSpots, cornerFeats } from '../src/rim.js';
import { makeModel, parseSignature, cutsOf, piecesOf, featuresOf } from '../src/model.js';
import { nudgeIn } from '../src/gl3.js';
import { hiddenBehind } from '../src/vendor/zipper/render3d-mesh.js';
import { precoded } from '../tools/jets-list.mjs';

const INF = Infinity, TAU = 2 * Math.PI;
const figureOf = (text) => {
  const m = makeModel(text), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, feats = new Map(featuresOf(m).map((x) => [x.key, x]));
  // (what the page answers by a feature's key: page-draw3.js, draw3)
  const port = (key) => { const x = feats.get(key); return x ? { name: x.name, color: x.color, order: x.order } : null; };
  return { P: pose(build(v), v), port, feats };
};
/** Every surface with a mirror: the catalogue's, the chips', and the ones he can type that are drawn in some way of their own. */
const MIRRORS = [...new Set([...precoded(), '*iiii', '*24i', '*2ii', '*i', '*2i', '3*i', '2*3i', '4*2i', '*23i4', '*2i2i', '*22ii', '*222i', '*iiiii', '2*ii', '22*23i', '222*234', 'o*23', '*i*i', '*2i*3', '*23*i', '*23*4', '*23*22', '*22*22', '*3*', '*ix', '*23x', '*2345', '*234567', 'f*', 'f*2', 'f*23', 'f*2i'])].filter((s) => s.includes('*'));

test('a rim comes up to a corner at infinity alike on both sides, all the way to the mouth, and goes in there as the open end goes on', () => {
  for (const [orders, r, high] of [[[INF], 0.6, TUBE_TOOTH], [[2, INF], 0.45, CUP_TOOTH], [[INF, INF], 0.9, TUBE_TOOTH], [[2, 3, INF], 0.4, CUP_TOOTH], [[2, INF, 3, INF, INF], 0.5, CUP_TOOTH]]) {
    const rim = rimOf(orders, r, high, 0.3), X = Math.PI / orders.length;
    orders.forEach((o, i) => {
      const at = `[${orders}] of radius ${r}, corner ${i}`, c = rim.mid(i);
      for (let j = 0; j <= 40; j++) assert.ok(Math.abs(rim.highAt(c + (j * X) / 41) - rim.highAt(c - (j * X) / 41)) < 1e-9, `${at}: the two sides differ ${j} of 41 of the way to the next`);
      assert.ok(Math.abs(rim.highAt(c) - high) < 1e-9 && rim.highAt(c + 0.999 * X) < 0.02 * high + 1e-9, `${at}: as high as every corner, and down to the rim halfway to the next`);
      if (o !== INF) return;
      const w = rim.wide[i], h = 1e-3;
      assert.ok(Math.abs(rim.half[i] - w * r) < 1e-12 && rim.half[i] > 0.02, at);
      assert.ok(Math.abs(rim.highAt(c + w) - high) < 1e-9 && rim.highAt(c + w + h) < high, `${at}: at the mouth it stands as high as the mouth`);
      // (how fast it goes outward there for each unit of height: the end's own mirror closes as fast)
      const out = (h * r) / (high - rim.highAt(c + w + h)), want = (HORN_SLOPE * rim.half[i]) / 0.075;
      assert.ok(Math.abs(Math.atan(out) - Math.atan(want)) < 0.09, `${at}: it arrives ${((180 / Math.PI) * Math.abs(Math.atan(out) - Math.atan(want))).toFixed(1)} degrees off the end's own mirror`);
    });
  }
  for (const half of [0.03, 0.075]) { const rows = endRows(half); assert.ok(rows.every((w, k) => !k || w.half < rows[k - 1].half) && rows[rows.length - 1].half > HORN_GAP * half && rows[rows.length - 1].up === HORN_LEN && rows[rows.length - 1].left === 0, 'the end closes all the way, is open at its tip, and has nothing left to see there'); }
});

/** The rims of every cup, tube and band of a surface with a corner at infinity, at the Length L of its cuts (or as it opens). */
const OPEN_RIMS = ['22*i', '333*i', 'o*i', '22*23i', '*i*i', '*2i*3', '*23*i', 'f*2i', '*ix', '*2ix'];
const rimsAt = (s, L) => {
  const m = makeModel(s), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m).map((c) => (L === undefined ? c : { ...c, len: L })) };
  return pose(build(v), v).pieces.flatMap((p) => (!p.tube ? p.ends.filter((e) => e.kind === 'crown').map((e) => cupOf(p, e).rim) : p.tube.variant === 'mobius' ? [bandRim(p.tube)] : tubeRims(p.tube).map((q) => q.rim)));
};

test('a mirror goes round into an open end: nowhere beside a mouth does it turn at a stroke, on a small rim or a long one, at any Length', () => {
  // (on a Möbius band, whose rim is the longest, it turned by 70 degrees within 0.08 of its way)
  let ends = 0;
  for (const s of OPEN_RIMS) for (const L of [0.6, undefined, 7]) for (const rim of rimsAt(s, L)) rim.far.forEach((far, i) => {
    if (!far) return;
    ends++;
    const { xs, zs } = rim.rise[i], on = [[xs[0] - 0.02 * HORN_SLOPE, zs[0] + 0.02], ...xs.map((x, j) => [x, zs[j]])], part = [];
    let way = 0;
    for (let j = 1; j < on.length; j++) { const dx = on[j][0] - on[j - 1][0], dz = on[j][1] - on[j - 1][1], l = Math.hypot(dx, dz); part.push({ from: way, to: way + l, turn: Math.atan2(dz, dx) }); way += l; }
    const most = Math.max(...part.flatMap((a, j) => part.slice(j + 1).filter((b) => b.from - a.to < 0.08).map((b) => Math.abs(b.turn - a.turn))));
    assert.ok(most < 0.79, `${s} at the Length ${L === undefined ? 'it opens with' : L}: beside corner ${i} its mirror turns by ${((180 / Math.PI) * most).toFixed(0)} degrees within 0.08`);
  });
  assert.ok(ends >= 33, `${ends} ends`);
});

test('the corners of a tube\'s two mirrors go round it as the surface has them: the surface is on the left of either, and half a turn on where neither runs to infinity', () => {
  for (const [corners, corners2] of [[[2, 3, 4], [2, 3, 4]], [[2, 3, 4], [2, 4, 3]], [[2], [2, 3, 4]], [[2, 2, 3, 4], [5, 6, 7]], [[2, 3, INF], [2, 3, 4]]]) {
    const [up, low] = tubeRims({ variant: 'annulus', style: 'crown', corners, corners2, waistR: 1, halfH: 1, tw: 0 }), turn = (rim, i) => ((((rim.mid((i + 1) % rim.k) - rim.mid(i)) / TAU) % 1) + 1) % 1;
    for (let i = 0; i < up.rim.k; i++) assert.ok(up.rim.k < 2 || Math.abs(turn(up.rim, i) - 1 / up.rim.k) < 1e-9, 'the upper: against the clock, from above');
    for (let i = 0; i < low.rim.k; i++) {
      assert.ok(low.rim.k < 2 || Math.abs(turn(low.rim, i) - (1 - 1 / low.rim.k)) < 1e-9, 'the lower: with it');
      // (each corner on a tooth of its own, whichever way round they go)
      assert.ok(Math.abs(low.rim.highAt(low.rim.mid(i)) - TUBE_TOOTH) < 1e-9 && low.rim.off(low.rim.mid(i))[0] === i, `corner ${i} of ${corners2}`);
    }
    if (!corners.includes(INF)) { const mean = (rim) => (rim.mid(0) + rim.mid(rim.k - 1)) / 2; assert.ok(Math.abs(Math.cos(mean(up.rim)) + 1) < 1e-9 && Math.abs(Math.cos(mean(low.rim)) - 1) < 1e-9, 'the middle of the one\'s corners across from the middle of the other\'s'); }
  }
});

test('a tube\'s wall is lit as the round thing it is, wherever its columns stand', () => {
  // (its columns stand closer beside a corner at infinity, and a normal read off a point's neighbours leans to the nearer: bands down the wall of ∗∞∗∞)
  for (const s of ['**', '*2*3', '*23*4', '*i*i', '*2i*3', '*23*i', 'f*23', 'f*2i']) {
    const p = figureOf(s).P.pieces[0], V = buildExtendedMesh({ pieces: [p] }).verts, place = tubePlace(p);
    let seen = 0;
    for (let k = 0; k < V.length / 12; k++) {
      if (V[12 * k + 11] !== 0 && V[12 * k + 11] !== 4) continue;         // (its wall, and the ends' sheets)
      seen++;
      const at = Array.from(V.slice(12 * k, 12 * k + 3)), n = Array.from(V.slice(12 * k + 3, 12 * k + 6)), axis = place.turn([0, 0, 1]), mid = place.put([0, 0, 0]);
      const d = at.map((x, j) => x - mid[j]), h = d.reduce((t, x, j) => t + x * axis[j], 0), out = d.map((x, j) => x - h * axis[j]), l = Math.hypot(...out);
      assert.ok(out.reduce((t, x, j) => t + (x / l) * n[j], 0) > 1 - 1e-6, `${s}: the normal at ${at.map((x) => x.toFixed(2))}`);
    }
    assert.ok(seen > 300, `${s}: ${seen} points`);
  }
});

test('on a cup, a tube and a band the open end is its own mirror image about the corner\'s axis', () => {
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const s of ['22*i', '333*i', 'o*i', '22*23i']) {
    const p = figureOf(s).P.pieces.find((q) => q.ends.some((e) => e.kind === 'crown')), e = p.ends.find((q) => q.kind === 'crown'), cup = cupOf(p, e);
    e.corners.forEach((o, i) => {
      if (o !== INF) return;
      for (const z of [0, 0.3, 0.6]) {
        const mid = cup.past(i, z, 0), a = cup.past(i, z, 0.05), b = cup.past(i, z, -0.05), next = cup.past(i, z + 0.1, 0);
        assert.ok(Math.abs(dist(a, mid) - dist(b, mid)) < 1e-9 && Math.abs(dist(a, next) - dist(b, next)) < 1e-9, `${s}: ${z} up the end`);
      }
      // (and it stands on the cup's rim, at the corners' height)
      assert.ok(dist(cup.past(i, 0, 0), cup.at(1, cup.rim.mid(i))) < 1e-9, s);
    });
  }
  for (const s of ['*i*i', '*2i*3', '*23*i', 'f*2i']) {
    const p = figureOf(s).P.pieces[0], rims = tubeRims(p.tube), far = rims.flatMap(({ rim }) => rim.far).filter(Boolean).length;
    assert.ok(far >= 1 && tubeTips(p).length === far, s);
    // (its first end at infinity is to the front, where its two mirrors are seen side by side)
    const first = rims.find(({ rim }) => rim.far.includes(true)).rim;
    assert.ok(Math.cos(first.mid(first.far.indexOf(true)) - TAU / 4) > 1 - 1e-9, s);
  }
  for (const s of ['*ix', '*2ix']) {
    const tb = figureOf(s).P.pieces[0].tube, rim = bandRim(tb), P = bandPoint(tb), i = rim.far.indexOf(true), c = 2 * rim.mid(i), top = 1 + rim.high / tb.halfH;
    const R = (u) => { const q = P(u, top); return Math.hypot(...q); };
    assert.ok(R(c) > R(c + 1) && R(c) > R(c - 1), s + ': where the edge is furthest out');
    for (const d of [0.05, 0.2]) assert.ok(Math.abs(rim.highAt(rim.mid(i) + d) - rim.highAt(rim.mid(i) - d)) < 1e-9, s);
  }
});

test('a grid that goes round has a column wherever its rims need one, in turn and none twice', () => {
  const rim = rimOf([2, INF], 0.5, 0.3), phis = columnsFor(40, [rim]);
  for (let j = 1; j < phis.length; j++) assert.ok(phis[j] > phis[j - 1] + 1e-8);
  assert.ok(phis[0] >= 0 && phis[phis.length - 1] < TAU);
  for (const a of rim.cols) { const w = ((a % TAU) + TAU) % TAU; assert.ok(phis.some((x) => Math.min(Math.abs(x - w), TAU - Math.abs(x - w)) < 1e-6), `${a}`); }
});

test('every corner of every mirror that one can reach stands on the figure, once, with its own order and its own feature\'s colour', () => {
  let corners = 0, surfaces = 0;
  for (const s of MIRRORS) {
    const { P, port, feats } = figureOf(s), want = parseSignature(s).mirrors.flat().filter(Number.isFinite).sort((a, b) => a - b), got = [], keys = [];
    for (const p of P.pieces) {
      const spots = cornerSpots(p), who = cornerFeats(spots, port);
      assert.equal(who.length, spots.length);
      spots.forEach((q, i) => {
        got.push(q.order);
        assert.ok([...q.at, ...q.out].every(Number.isFinite) && Math.abs(Math.hypot(...q.out) - 1) < 1e-9, `${s}: a place and a way out of it`);
        assert.ok(who[i] && /^#[0-9A-F]{6}$/i.test(who[i].color), `${s}: the corner of order ${q.order} has a feature, and its colour`);
        if (q.e) { assert.equal(who[i].key, q.e.key, `${s}: a crown's corners are the crown's`); assert.ok(feats.get(q.e.key).kind === 'crown', s); }
        else { assert.equal(who[i].order, q.order, `${s}: the corner of order ${q.order} is told as one of order ${who[i].order}`); assert.ok(!keys.includes(who[i].key), `${s}: ${who[i].key} is told twice`); keys.push(who[i].key); }
      });
      // (and its bead, in the same colour, is the mesh's own)
      const mesh = buildExtendedMesh({ pieces: [p] }, { port });
      spots.forEach((q, i) => assert.equal(mesh.beads.filter((b) => b.r === CORNER_BEAD && Math.hypot(b.c[0] - q.at[0], b.c[1] - q.at[1], b.c[2] - q.at[2]) < 1e-9 && b.col === who[i].color).length, 1, `${s}: one bead at the corner of order ${q.order}`));
    }
    assert.deepEqual(got.sort((a, b) => a - b), want, `${s}: the corners of its mirrors`);
    if (want.length) { surfaces++; corners += want.length; }
  }
  assert.ok(surfaces >= 60 && corners >= 170, `${corners} corners on ${surfaces} surfaces`);
});

test('a corner at infinity that is a feature of its own is told once, where its open end runs out, and as no corner one can reach', () => {
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let ends = 0, surfaces = 0;
  for (const s of MIRRORS) {
    const { P, port, feats } = figureOf(s), want = [...feats.values()].filter((x) => x.kind === 'ideal-corner').map((x) => x.key).sort(), got = [];
    for (const p of P.pieces) {
      const all = cornerSpots(p, true), who = cornerFeats(all, port), far = all.filter((q) => q.end);
      assert.deepEqual(all.filter((q) => !q.end), cornerSpots(p), `${s}: the corners one can reach are the same with them and without`);
      // (the tips the figure is given room for: on a plate its horns' own)
      const tips = p.plate ? (p.plate.cornerPts || []).filter((c) => c.ideal).map((c) => c.tip.map((x, k) => x + p.c[k])) : p.tube ? tubeTips(p) : [];
      assert.equal(far.length, tips.length, `${s}: ${far.length} of ${tips.length} open ends`);
      all.forEach((q, i) => {
        if (!q.end) return;
        assert.ok(tips.some((t) => dist(t, q.at) < 1e-9) && Math.abs(Math.hypot(...q.out) - 1) < 1e-9 && q.order === INF, `${s}: an end's tip`);
        assert.ok(who[i] && who[i].order === INF, `${s}: an end with no feature`); got.push(who[i].key);
      });
    }
    // (a corner at infinity of a frieze, ∗22∞, is an end of the strip: it is no feature of its own there)
    if (P.pieces.some((p) => p.plate || (p.tube && p.tube.style !== 'strip'))) assert.deepEqual(got.sort(), want, `${s}: the corners at infinity`);
    if (got.length) { surfaces++; ends += got.length; }
  }
  assert.ok(surfaces >= 20 && ends >= 34, `${ends} ends on ${surfaces} surfaces`);
});

test('a name at the edge of the picture stands inside it, moved by a few px at the most, and goes over the edge with its place without a jump', () => {
  const half = 12, size = 400, at = (x) => x + nudgeIn(x, half, size);
  for (const x of [13, 200, 387]) assert.equal(nudgeIn(x, half, size), 0, `${x}: whole already`);
  for (const x of [-1, 2, 8, 12, 388, 395, 401]) assert.ok(at(x) >= half && at(x) <= size - half, `${x}: at ${at(x)} it is whole in the picture`);
  assert.ok(at(-40) < -half && at(440) > size + half, 'one far out stays out');
  for (let x = -60; x < 460; x += 0.5) assert.ok(at(x + 0.5) - at(x) >= 0 && at(x + 0.5) - at(x) <= 0.5 + 1e-9, `${x}: it moves as its place does, or stands`);
});

/** A camera at `eye` that looks at the middle: the matrix hiddenBehind takes, columns first. */
const viewFrom = (eye) => {
  const len = Math.hypot(...eye), f = eye.map((x) => -x / len), up = [0, 0, 1], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let r = cr(f, up); const rl = Math.hypot(...r); r = r.map((x) => x / rl);
  const u = cr(r, f), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], k = 1 / Math.tan(0.25);
  return [k * r[0], k * u[0], f[0], f[0], k * r[1], k * u[1], f[1], f[1], k * r[2], k * u[2], f[2], f[2], -k * dot(r, eye), -k * dot(u, eye), -dot(f, eye) - 0.2, -dot(f, eye)];
};

test('what stands behind a sheet of the figure is hidden, and what stands before it, beside it or on its edge is not (shadeOf)', () => {
  const ask = (s, eye) => { const { P, port } = figureOf(s), p = P.pieces[0], m = buildExtendedMesh(P, { port }).shade, spots = cornerSpots(p); return { m, spots, hid: hiddenBehind(m.pos, m.n, m.tri, m.m, viewFrom(eye), spots.map((q) => q.at), CORNER_BEAD, null, [0.02, 0.02]) }; };
  // ∗23∗4, a tube with its axis upright (z), seen from the front (y) and from behind: the corners of the rim above are in
  // sight through its mouth, and of the rim below the one at the side the eye is on
  for (const way of [1, -1]) {
    const { m, spots, hid } = ask('*23*22', [0, 6 * way, 1.6]);
    assert.ok(m.m > 100 && m.m < 2000, `a coarse sheet (${m.m} triangles)`);
    spots.forEach((q, i) => assert.equal(hid[i], q.out[2] < 0 && q.at[1] * way < 0, `seen from ${way > 0 ? 'the front' : 'behind'}: the corner at ${q.at.map((x) => x.toFixed(2))}`));
  }
  // a plate hides none of its corners from either side, and hides a point behind its middle
  for (const s of ['*642', '*iii', '*2222', '3*3', '*532']) for (const y of [6, -6]) {
    const { P } = figureOf(s), { m, hid } = ask(s, [0.8, y, 1]);
    assert.ok(hid.every((h) => !h), `${s}: a corner is hidden`);
    const c = P.pieces[0].c, far = hiddenBehind(m.pos, m.n, m.tri, m.m, viewFrom([0, y, 0]), [[c[0], c[1] - Math.sign(y) * 1.5, c[2]]], CORNER_BEAD, null, [0.02, 0.02]);
    assert.deepEqual(far, [true], `${s}: a point behind it`);
  }
  // a ball alone has no sheet, and hides by itself (gl3-names.js, labelCovered)
  assert.equal(buildExtendedMesh(figureOf('532').P).shade, null);
});
