// famous-shapes.test.js — the shapes at which a surface is made of a mirror group's triangles, and the Quotient there
// (src/famous-shapes.js).
//
// His pick of Sun 20 Dec 2026, the fifth of six steps: "Famous shapes become places a surface can go to. This is the
// large one: each shape's lengths and twists have to be found." The list has the shapes that were found; these tests
// hold each of them to the page's own geometry, and the layer there to his two checks: "no ground showing through a
// fill, and a mirrored still equals itself".
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, setLen, setTw, encode } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { geometry, cloneState } from '../src/tree.js';
import { tilesWithin } from '../src/tile-walk.js';
import { subtilingOf, subtilingInfo, subtilingName, QUOTIENT_PALETTE } from '../src/subtiling.js';
import { FAMOUS_SHAPES, SHAPE_FITS, famousAt, famousInfo, triangleOf, fold, miss } from '../src/famous-shapes.js';
import { areaOf } from '../src/hyp-pieces.js';
import { PANTS_INK } from '../src/pants-look.js';
import { I3, apply, mul, det, dist, mcross, unitLn, reflect, rot } from '../src/hyp.js';

const klein = (p) => [p[0] / p[2], p[1] / p[2]];
const inside2 = (poly, x) => {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > x[1]) !== (b[1] > x[1]) && x[0] < ((b[0] - a[0]) * (x[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
};
function rnd(seed = 5) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
const SHADE = new Map(QUOTIENT_PALETTE.flatMap(([light, deep], hue) => [[light, { hue, deep: 0 }], [deep, { hue, deep: 1 }]]));
const fillsOf = (entry) => entry.filter((s) => s.look === 'fill');
const WANT = { bolza: { sig: 'oo', sign: '∗238', n: 96, pants: 2 }, klein: { sig: 'ooo', sign: '∗237', n: 336, pants: 4 } };

/** The surface's own motions near the hexagon a shape's frame is given in. */
function motionsOf(m, sh, reach = 5.3) {
  const st = cloneState(m.st);
  st.root = sh.root; st.view = I3.slice();
  const out = [];
  for (const t of tilesWithin(geometry(st), Math.cosh(reach))) if (t.y === sh.root && !t.par && t.M[8] > 1 + 1e-9 && det(t.M) > 0) out.push(t.M);
  return out;
}
/** The layer laid over the picture as the painters lay it (disc.js: an entry for a pair of pants' front tiles, and one for its back tiles). */
function laid(m, R) {
  const out = subtilingOf(m), sc = scene(m, R + 3.2, { cache: false }), C = m.geo.C, shapes = [], copies = [];
  for (const t of sc.tiles) {
    if (!t || t.y < 0 || !C[t.y]) continue;
    const k = out.byPar && t.par ? t.y + out.byPar : t.y, T = t.Mc || mul(t.M, C[t.y]), flip = det(T) < 0;
    copies.push({ T, k });
    for (const s of fillsOf(out[k])) {
      const poly = s.map((p) => klein(apply(T, p)));
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of poly) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      shapes.push({ poly, x0, x1, y0, y1, colour: flip ? s.flipColor : s.color });
    }
  }
  const at = (x) => { const k = klein(x), seen = []; for (const s of shapes) if (k[0] >= s.x0 && k[0] <= s.x1 && k[1] >= s.y0 && k[1] <= s.y1 && inside2(s.poly, k)) seen.push(s.colour); return seen; };
  return { out, copies, at };
}

test('the list: every shape has a name, a group, an address the page reads, and a frame; no two are one surface\'s', () => {
  assert.deepEqual(FAMOUS_SHAPES.map((s) => s.id), Object.keys(WANT));
  for (const sh of FAMOUS_SHAPES) {
    const m = decode(sh.address);
    assert.ok(m && m.kind === 'H' && m.st.pants.length === WANT[sh.id].pants, `${sh.id}: its address opens a surface with ${WANT[sh.id].pants} pairs of pants`);
    assert.ok(new RegExp(`^k=${WANT[sh.id].sig}&`).test(sh.address) && sh.sign === WANT[sh.id].sign && sh.name && sh.group.length === 3, sh.id);
    assert.ok(sh.root >= 0 && sh.root < m.st.pants.length && sh.F.length === 9 && Math.abs(det(sh.F) - 1) < 1e-9, `${sh.id}: a frame in the hexagon of one of its pairs of pants`);
  }
});

test('each shape fits: the surface\'s own motions carry the group\'s triangles onto triangles, to nine places', () => {
  for (const sh of FAMOUS_SHAPES) {
    const m = decode(sh.address), tri = triangleOf(...sh.group), motions = motionsOf(m, sh);
    assert.ok(motions.length >= 20, `${sh.id}: ${motions.length} motions near its root tile`);
    const off = miss(tri, sh.F, motions);
    assert.ok(off < 1e-9, `${sh.id}: a corner's image lands ${off} from a corner`);
    // and the fit is of this frame: turned by a degree, or of another group, nothing fits
    assert.ok(miss(tri, mul(sh.F, rot(Math.PI / 180)), motions) > 0.01, `${sh.id}: the frame turned by a degree does not fit`);
    assert.ok(miss(triangleOf(3, 2, sh.group[2] + 1), sh.F, motions) > 0.01, `${sh.id}: the triangles of another group do not fit`);
    assert.equal(famousAt(m), sh, `${sh.id}: a model at the address stands at the shape`);
  }
});

test('a triangle\'s own mirrors fold any point into it', () => {
  const tri = triangleOf(3, 2, 7), g = rnd(3);
  assert.ok(Math.abs(areaOf([tri.A, tri.B, tri.C]) - Math.PI / 42) < 1e-12 && Math.abs(tri.area - Math.PI / 42) < 1e-12);
  for (let i = 0; i < 200; i++) {
    const r = 4 * g(), th = 2 * Math.PI * g(), x = [Math.sinh(r) * Math.cos(th), Math.sinh(r) * Math.sin(th), Math.cosh(r)], p = fold(tri, x);
    assert.ok(p && tri.normals.every((n) => p[0] * n[0] + p[1] * n[1] - p[2] * n[2] < 1e-9), 'the folded point is in the triangle');
  }
  for (const [X, order] of [[tri.A, 3], [tri.B, 2], [tri.C, 7]]) assert.ok(dist(fold(tri, apply(tri.mirrors[order === 3 ? 2 : 0], X)), X) < 1e-9);
});

test('the Quotient at a shape: the group\'s triangles, by tile, front and back apart; they add up to the surface', () => {
  for (const sh of FAMOUS_SHAPES) {
    const m = decode(sh.address), want = WANT[sh.id], info = subtilingInfo(m), out = subtilingOf(m), P = m.st.pants.length;
    assert.deepEqual([info.name, info.quotient, info.tilesPerDomain, info.exact], ['Quotient', want.sign, want.n, true], sh.id);
    assert.equal(info.label, `Quotient: ${want.n} triangles of ${want.sign}, at ${sh.name}`);
    assert.equal(subtilingName(m), 'Quotient');
    assert.deepEqual(famousInfo(m), info);
    assert.ok(out.byTile && out.byPar === P && out.length === 2 * P, `${sh.id}: an entry for the front tiles of each pair of pants and one for its back tiles`);
    let area = 0;
    out.forEach((entry, k) => {
      assert.ok(entry.strands === true && Number.isFinite(entry.reach), `${sh.id}[${k}]`);
      const hues = new Set(fillsOf(entry).flatMap((s) => [SHADE.get(s.color).hue, SHADE.get(s.flipColor).hue]));
      assert.equal(hues.size, 1, `${sh.id}[${k}]: one hue to a pair of pants`);
      assert.ok(entry.some((s) => s.color === PANTS_INK && s.look === 'plain'), `${sh.id}[${k}]: its cuts in ink`);
      // (a piece is in tile coordinates, where area is what it is on the surface)
      for (const s of fillsOf(entry)) { area += areaOf(s); let turn = 0; for (let i = 1; i + 1 < s.length; i++) turn += det([...s[0], ...s[i], ...s[i + 1]]); assert.ok(turn > 0, `${sh.id}[${k}]: a fill runs counter-clockwise`); }
    });
    assert.ok(Math.abs(area - 4 * Math.PI * (m.st.H - 1)) < 1e-5, `${sh.id}: the pieces come to ${area}, the surface to ${4 * Math.PI * (m.st.H - 1)}`);
    // front and back of one pair of pants have one hue, and no two that share a cut the same
    for (let y = 0; y < P; y++) assert.equal(SHADE.get(fillsOf(out[y])[0].color).hue, SHADE.get(fillsOf(out[P + y])[0].color).hue, `${sh.id}: pair of pants ${y}`);
  }
  // Bolza's hexagons are made of whole triangles: 24 in each, none cut by a side
  assert.deepEqual(subtilingOf(decode(FAMOUS_SHAPES[0].address)).map((e) => fillsOf(e).length), [24, 24, 24, 24]);
});

test('no ground through a fill, and a mirrored still equals itself: laid where the painters lay it', () => {
  for (const sh of FAMOUS_SHAPES) {
    const m = decode(sh.address), lay = laid(m, 1.2), g = rnd(), pts = [];
    let bare = 0, twice = 0;
    for (let i = 0; i < 300; i++) { const r = 1.2 * Math.sqrt(g()), th = 2 * Math.PI * g(), x = [Math.sinh(r) * Math.cos(th), Math.sinh(r) * Math.sin(th), Math.cosh(r)]; pts.push(x); const seen = lay.at(x); if (!seen.length) bare++; else if (seen.length > 1) twice++; }
    assert.deepEqual([bare, twice], [0, 0], `${sh.id}: points showing the ground, points under two fills`);
    // every thin line of the layer is a mirror of the group: a point and its image show the two shades (the hue is
    // the pair of pants, and the image may lie in another)
    const near = lay.copies.slice().sort((a, b) => a.T[8] - b.T[8])[0], lines = lay.out[near.k].filter((s) => s.look === 'edge').slice(0, 8);
    let asked = 0;
    for (const ln of lines) {
      const R = reflect(unitLn(mcross(apply(near.T, ln[0]), apply(near.T, ln[ln.length - 1]))));
      for (const x of pts) {
        if (Math.acosh(x[2]) > 0.55) continue;
        const y = apply(R, x);
        if (Math.acosh(y[2]) > 1.1) continue;
        const u = lay.at(x), v = lay.at(y);
        assert.ok(u.length === 1 && v.length === 1, `${sh.id}: a point and its image are each under one fill`);
        assert.notEqual(SHADE.get(u[0]).deep, SHADE.get(v[0]).deep, `${sh.id}: a point and its image in a line of the layer have one shade`);
        asked++;
      }
    }
    assert.ok(lines.length >= 3 && asked >= 40, `${sh.id}: ${asked} pairs asked in ${lines.length} lines`);
  }
});

test('near a shape and away from it: the address as the page writes it still stands there; a slider moved off it is the fan', () => {
  for (const sh of FAMOUS_SHAPES) {
    const m = decode(sh.address), written = encode(m), again = decode(written);
    assert.equal(famousAt(again), sh, `${sh.id}: ${written}`);
    assert.equal(subtilingInfo(again).name, 'Quotient');
    // (the page writes a length to five places: the triangles then miss by under a ten-thousandth, far below a pixel)
    const st = cloneState(again.st); st.root = sh.root; st.view = I3.slice();
    assert.ok(miss(triangleOf(...sh.group), sh.F, motionsOf(again, sh)) < SHAPE_FITS, sh.id);
    const id = Number(Object.keys(m.st.cuts)[0]);
    setLen(m, id, m.st.cuts[id].len * 1.01);
    assert.equal(famousAt(m), null, `${sh.id}: a Length a hundredth longer is no longer the shape`);
    assert.deepEqual([subtilingInfo(m).name, subtilingName(m), !!subtilingOf(m).byPar], ['Fan', 'Fan', false]);
    setLen(m, id, decode(sh.address).st.cuts[id].len);
    assert.equal(famousAt(m), sh, `${sh.id}: and back at its Length it is the shape again`);
    setTw(m, id, (m.st.cuts[id].tw || 0) + 0.02);
    assert.equal(famousAt(m), null, `${sh.id}: a Twist a fiftieth of a turn off is no longer the shape`);
  }
  // the page's own oo and ooo, as they open, stand at no shape
  for (const sig of ['oo', 'ooo', 'oooo', '3333']) assert.equal(famousAt(decode('k=' + sig)), null, sig);
});
