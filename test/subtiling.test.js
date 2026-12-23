// subtiling.test.js — the Quotient layer and the Fan (src/subtiling.js, src/kaleido.js, src/hyp-pieces.js).
//
// His two checks (Sun 20 Dec 2026, the last of the six steps he picked): "no ground showing through a fill, and a
// mirrored still equals itself"; and his two changes to the steps: "use hues for different pants", "mirror can give
// different shade". Here they are asked of the strands, laid where the painters lay them; the browser asks them of
// the pixels (tools/check/pane/the-quotient-layer-…).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planPainter, settle } from '../src/plan-pattern.js';
import { makeModel, featuresOf, setLen, setTw } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { printOf, CELL_PRINTS } from '../src/prints.js';
import { subtilingOf, subtilingInfo, subtilingName, QUOTIENT_PALETTE } from '../src/subtiling.js';
import { wholeOf, areaOf } from '../src/hyp-pieces.js';
import { PANTS_INK } from '../src/pants-look.js';
import { FAMOUS } from '../src/famous-data.js';
import { parseSignature, classifySignature } from '../src/signature.js';
import { EUCLID_WALLPAPERS, EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { apply, inv, det, mul, mcross, unitLn, reflect, dist } from '../src/hyp.js';
import { pageSrc, uiSrc } from './support/page-src.js';

// ---- the painters, in small: where each entry is laid, and what colour is over a point

const klein = (p) => [p[0] / p[2], p[1] / p[2]];
const inside2 = (poly, x) => {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > x[1]) !== (b[1] > x[1]) && x[0] < ((b[0] - a[0]) * (x[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
};
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (v) => { const r = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / r, v[1] / r, v[2] / r]; };
const inside3 = (poly, x) => {
  let pos = 0, neg = 0;
  for (let i = 0; i < poly.length; i++) { const s = dot3(cross3(poly[i], poly[(i + 1) % poly.length]), x); if (s > 1e-9) pos++; else if (s < -1e-9) neg++; }
  return (pos === 0 || neg === 0) && dot3(poly[0], x) > 0;
};
const det3 = (T) => T[0] * (T[4] * T[8] - T[5] * T[7]) - T[1] * (T[3] * T[8] - T[5] * T[6]) + T[2] * (T[3] * T[7] - T[4] * T[6]);
function rnd(seed = 5) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }

/** Where the painters lay each entry of the layer: [{ strands, T }] (disc.js, page-scene.js). */
function copiesOf(m, sc, out) {
  if (out.byTile) {
    const C = m.geo.C, list = [];
    for (const t of sc.tiles) { if (!t || t.y < 0 || !C[t.y] || !out[t.y]) continue; list.push({ strands: out[t.y], T: t.Mc || mul(t.M, C[t.y]) }); }
    return list;
  }
  if (m.kind === 'H') {
    const feats = featuresOf(m), at = new Map(feats.map((x) => [x.key, x])), list = [];
    for (const e of sc.edges) { const x = (e.s !== undefined ? at.get('c' + e.c + (e.s ? '+' : '-')) : null) || at.get('c' + e.c); if (x && out[x.key]) list.push({ strands: out[x.key], T: e.F }); }
    return list;
  }
  return (sc.cones || []).concat(sc.rims || []).filter((c) => out[c.f] && out[c.f].length).map((c) => ({ strands: out[c.f], T: c.T }));
}

/** The layer laid over the picture as far as R: at(x) -> the colours of the fills over the point x, one for each. */
function laid(m, R = 2.4, margin = 3.5) {
  const out = subtilingOf(m), kind = m.kind, sc = scene(m, R + margin, { cache: false }), copies = copiesOf(m, sc, out), shapes = [];
  for (const c of copies) {
    const flip = kind === 'E' ? c.T[0] * c.T[4] - c.T[1] * c.T[3] < 0 : kind === 'S' ? det3(c.T) < 0 : det(c.T) < 0;
    for (const s of c.strands) {
      if (s.look !== 'fill') continue;
      const world = s.map((p) => apply(c.T, p)), colour = flip ? s.flipColor : s.color;
      if (kind === 'S') {
        const mid = norm3(world.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]));
        shapes.push({ poly: world, mid, cos: Math.min(...world.map((p) => dot3(mid, p))) - 1e-9, colour });
        continue;
      }
      const poly = kind === 'H' ? world.map(klein) : world.map((p) => [p[0], p[1]]);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of poly) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      shapes.push({ poly, x0, x1, y0, y1, colour });
    }
  }
  const at = (x) => {
    const seen = [];
    if (kind === 'S') { for (const sh of shapes) if (dot3(sh.mid, x) >= sh.cos && inside3(sh.poly, x)) seen.push(sh.colour); return seen; }
    const k = kind === 'H' ? klein(x) : x;
    for (const sh of shapes) if (k[0] >= sh.x0 && k[0] <= sh.x1 && k[1] >= sh.y0 && k[1] <= sh.y1 && inside2(sh.poly, k)) seen.push(sh.colour);
    return seen;
  };
  return { out, sc, copies, shapes, at };
}

/** Points of the picture to ask about: of the disc as far as R, of the square of half side R, of the whole sphere. */
function pointsOf(kind, n, R, seed = 5) {
  const g = rnd(seed), out = [];
  for (let i = 0; i < n; i++) {
    if (kind === 'H') { const r = R * Math.sqrt(g()), t = 2 * Math.PI * g(); out.push([Math.sinh(r) * Math.cos(t), Math.sinh(r) * Math.sin(t), Math.cosh(r)]); }
    else if (kind === 'E') out.push([(2 * g() - 1) * R, (2 * g() - 1) * R]);
    else { const u = 2 * g() - 1, t = 2 * Math.PI * g(), r = Math.sqrt(1 - u * u); out.push([r * Math.cos(t), r * Math.sin(t), u]); }
  }
  return out;
}
/** A frieze's own strip, and no more of the plane: is the point in it? (Its pieces reach one unit from its line.) */
function inStrip(m, x) {
  const V = m.st.view, c = V[0], s = V[3];
  return Math.abs(-s * (x[0] - V[2]) + c * (x[1] - V[5])) < 0.97;
}

const SHADE = new Map(QUOTIENT_PALETTE.flatMap(([light, deep], hue) => [[light, { hue, deep: 0 }], [deep, { hue, deep: 1 }]]));
const fillsOf = (entry) => (entry || []).filter((s) => s.look === 'fill');
const linesOf = (entry) => (entry || []).filter((s) => s.look !== 'fill');
const entriesOf = (out) => (Array.isArray(out) ? out : Object.values(out)).filter(Boolean);

function assertStrands(entry, label) {
  assert.ok(entry && entry.strands === true, `${label}: entry.strands`);
  assert.ok(Number.isFinite(entry.reach) && entry.reach >= 0, `${label}: a finite reach`);
  entry.forEach((poly, i) => {
    assert.ok(Array.isArray(poly) && poly.length >= (poly.open ? 2 : 3), `${label}[${i}]: enough points`);
    for (const pt of poly) assert.ok(Array.isArray(pt) && pt.length === 3 && pt.every(Number.isFinite), `${label}[${i}]: a finite point of three numbers`);
    assert.match(poly.color, /^#[0-9a-fA-F]{6}$/, `${label}[${i}]: its colour`);
    if (poly.look === 'fill') assert.match(poly.flipColor, /^#[0-9a-fA-F]{6}$/, `${label}[${i}]: its colour in a mirror image`);
  });
}

const CATALOGUE = FAMOUS.entries.map((e) => e.ascii);
const kindOf = (sig) => classifySignature(parseSignature(sig)).kind;
const HYPERBOLIC = CATALOGUE.filter((sig) => kindOf(sig) === 'H');
const FLAT = ['2222', ...EUCLID_WALLPAPERS, ...EUCLID_FRIEZES];
const ROUND = ['532', '*532', '432', '*432', '332', '*332', '3*2', '22', '33', '55', '*22', '*33', '3*', '4*', '2x', '3x', '222', '223', '224', '*222', '*223', '*225', '2*2', '2*3', '2*4', '1', '*', 'x'];
const TUBES = ['ff', 'f*', 'fx', '22f'];

// ---- what the layer is called, and of what it is made

test('the Quotient is no cell print: it is laid by tile, or by feature as whole pieces', () => {
  assert.deepEqual(CELL_PRINTS, ['pebbles', 'rings', 'ripples']);
  assert.ok(QUOTIENT_PALETTE.length >= 6 && QUOTIENT_PALETTE.every(([light, deep]) => /^#[0-9A-F]{6}$/i.test(light) && /^#[0-9A-F]{6}$/i.test(deep) && light !== deep));
  assert.equal(printOf(makeModel('237'), {}, 'quotient').byTile, true);
  assert.ok(Array.isArray(printOf(makeModel('632'), null, 'quotient')));
});

test('a real quotient wherever there is one: the group, and how many of its pieces a copy of the surface holds', () => {
  const want = [
    // a rigid surface: its triangle, cut along its own lines of symmetry and no others
    ['237', '∗237', 2], ['*237', '∗237', 1], ['23i', '∗23∞', 2], ['245', '∗245', 2], ['334', '∗238', 4], ['344', '∗246', 4], ['444', '∗238', 12], ['iii', '∗23∞', 12], ['4*3', '∗246', 2],
    // flat, as it opens: the biggest group where the surface has no slider, the squares' group where it has
    ['*632', '∗632', 1], ['632', '∗632', 2], ['3*3', '∗632', 2], ['*333', '∗632', 6], ['333', '∗632', 12], ['*442', '∗442', 2], ['442', '∗442', 4], ['4*2', '∗442', 2],
    ['2222', '∗442', 16], ['o', '∗442', 8], ['**', '∗442', 16], ['*x', '∗442', 16], ['xx', '∗442', 16], ['22*', '∗442', 16], ['22x', '∗442', 16], ['*2222', '∗442', 8], ['2*22', '∗442', 16],
    ['ii', '∗22∞', 8], ['ix', '∗22∞', 4], ['i*', '∗22∞', 4], ['*ii', '∗22∞', 4], ['22i', '∗22∞', 4], ['2*i', '∗22∞', 2], ['*22i', '∗22∞', 2],
    // round
    ['532', '∗532', 2], ['*532', '∗532', 1], ['432', '∗432', 2], ['*432', '∗432', 1], ['332', '∗432', 4], ['*332', '∗432', 2], ['3*2', '∗432', 2],
    ['222', '∗432', 12], ['*222', '∗432', 6], ['223', '∗226', 4], ['*223', '∗226', 2], ['*225', '∗22(10)', 2], ['2*3', '∗226', 2], ['22', '∗222', 4], ['33', '∗223', 4], ['*33', '∗223', 2], ['3*', '∗223', 2], ['3x', '∗226', 4],
    ['1', '∗432', 48], ['*', '∗432', 24], ['x', '∗432', 24],
  ];
  for (const [sig, group, n] of want) {
    const info = subtilingInfo(makeModel(sig));
    assert.deepEqual([info.name, info.quotient, info.tilesPerDomain, info.exact], ['Quotient', group, n, true], `${sig}: ${JSON.stringify(info)}`);
    assert.equal(info.label, `Quotient: ${n} ${n === 1 ? 'triangle' : sig.includes('i') && group === '∗22∞' ? 'pieces' : 'triangles'} of ${group}`, sig);
  }
});

test('a tube is made of half-strips: two mirrors across the waist and the one along it', () => {
  for (const [sig, n] of [['ff', 4], ['f*', 2], ['fx', 4], ['22f', 2]]) {
    const m = makeModel(sig), info = subtilingInfo(m), out = subtilingOf(m);
    assert.deepEqual([info.name, info.quotient, info.tilesPerDomain, info.exact], ['Quotient', '', n, true], sig);
    assert.match(info.label, new RegExp(`^Quotient: ${n} half-strips between the mirror along the waist and the mirrors across it$`), sig);
    assert.equal(!!out.byTile, sig === '22f', `${sig}: a bare tube has no pair of pants and is laid by feature; 22f by its one squeezed pair`);
    entriesOf(out).forEach((e, i) => assertStrands(e, `${sig}[${i}]`));
    // (no line closes a half-strip where it is cut off: it runs on)
    const fills = entriesOf(out).flatMap(fillsOf), lines = entriesOf(out).flatMap(linesOf);
    assert.ok(fills.length >= 1 && lines.some((s) => s.color === PANTS_INK), `${sig}: its half-strips, and the waist in ink`);
  }
});

test('the fan elsewhere, under its own name: the flags of every hexagon (24 to a pair of pants with three cuffs), and no group', () => {
  // (a point for an end is one corner of the hexagon where a cuff is two: four flags fewer in each hexagon)
  for (const [sig, n, pants] of [['oo', 48, 2], ['ooo', 96, 4], ['oooo', 144, 6], ['3333', 32, 2], ['2345', 32, 2], ['o3', 20, 1], ['*2345', 16, 2]]) {
    const m = makeModel(sig), info = subtilingInfo(m);
    assert.deepEqual([info.name, info.quotient, info.exact], ['Fan', '', false], sig);
    assert.equal(info.tilesPerDomain, n, `${sig}: ${info.label}`);
    assert.equal(m.st.pants.length, pants, sig);
    assert.equal(info.label, `Fan: ${n} pieces, the flags of ${pants === 1 ? 'the pair of pants' : `${pants} pairs of pants`}`, sig);
  }
  // a pair of pants with two points of order 2 is squeezed onto its waist: it has no area, and no flags
  const m = makeModel('22222'), info = subtilingInfo(m), out = subtilingOf(m);
  assert.equal(info.label, 'Fan: 20 pieces, the flags of the one pair of pants that has area, of 3');
  assert.deepEqual(out.map((e, y) => [m.geo.hex[y].flat, fillsOf(e).length > 0]).sort().join(' '), 'false,true true,false true,false');
  assert.equal(subtilingInfo(makeModel('2223')).label, 'Fan: 16 pieces, the flags of the one pair of pants that has area, of 2');
});

test('the name alone says what the whole says, on every surface of the catalogue; a rosette and a bad one have none', () => {
  assert.ok(CATALOGUE.length >= 140 && HYPERBOLIC.length >= 81, `${CATALOGUE.length} surfaces, ${HYPERBOLIC.length} hyperbolic`);
  const names = { Quotient: 0, Fan: 0 };
  for (const sig of [...CATALOGUE, ...ROUND, ...TUBES]) {
    const m = makeModel(sig), info = subtilingInfo(m), name = subtilingName(m);
    assert.equal(name, info ? info.name : null, sig);
    if (name) names[name]++;
    if (m.kind === 'B' || (m.kind === 'E' && m.st.rosette)) { assert.equal(info, null, sig); assert.deepEqual(subtilingOf(m), [], sig); continue; }
    assert.ok(info && info.tilesPerDomain > 0 && typeof info.label === 'string', `${sig}: ${JSON.stringify(info)}`);
    assert.equal(info.name === 'Fan', m.kind === 'H' && !info.exact, `${sig}: the fan is hyperbolic, and nothing else there is inexact`);
  }
  assert.ok(names.Quotient > 40 && names.Fan > 40, JSON.stringify(names));
  for (const sig of ['5.', '*5.', '23']) { const m = makeModel(sig); assert.equal(subtilingName(m), null, sig); assert.equal(subtilingInfo(m), null, sig); assert.deepEqual(subtilingOf(m), [], sig); }
});

// ---- no ground showing through a fill

test('no ground through a fill, hyperbolic: on every surface of the catalogue the pieces of a tile add up to the tile', () => {
  let n = 0, worst = 0;
  for (const sig of HYPERBOLIC) {
    const m = makeModel(sig), out = subtilingOf(m);
    if (!out.byTile) { assert.ok(m.st.elementary, `${sig}: only a bare tube is laid by feature`); continue; }
    assert.equal(out.length, m.st.pants.length, sig);
    out.forEach((entry, y) => {
      assertStrands(entry, `${sig}[${y}]`);
      const H = m.geo.hex[y], want = areaOf(wholeOf(H));
      if (H.flat) return;                                                // (a pair of pants with no area: nothing to fill)
      const got = fillsOf(entry).reduce((a, s) => a + areaOf(s), 0), err = Math.abs(got - want) / (1 + want);
      if (err > worst) worst = err;
      // (a cusp's horn is filled as far as 7 beyond its horocycle, where slivers under a ten-thousandth are dropped)
      assert.ok(err < 1e-4, `${sig}, pair of pants ${y}: its pieces come to ${got}, the tile to ${want}`);
    });
    n++;
  }
  assert.ok(n >= 78, `${n} surfaces laid by tile; the worst is off by ${worst}`);
});

test('no ground through a fill, hyperbolic: every point of the picture is under one fill, and one only', () => {
  // (surfaces with no open end: there the tiles are the whole plane. Rigid ones, the fan, a mirror, a cusp, a crosscap.)
  for (const sig of ['237', '*237', '334', '444', '4*3', '23i', '3333', '2345', '22222', 'oo', 'o3', '*2345', '2*33', '3x3']) {
    const m = makeModel(sig), lay = laid(m, 1.8, 5), pts = pointsOf('H', 220, 1.8);
    let bare = 0, twice = 0;
    for (const x of pts) { const seen = lay.at(x); if (!seen.length) bare++; else if (seen.length > 1) twice++; }
    assert.equal(bare, 0, `${sig}: ${bare} of ${pts.length} points show the ground (${lay.copies.length} tiles laid)`);
    assert.equal(twice, 0, `${sig}: ${twice} points are under two fills`);
  }
});

test('no ground through a fill under a slider: a longer cut and a twisted one', () => {
  for (const sig of ['oo', '22222', '3333', 'o3', '23f', 'fff', 'oi']) {
    const m = makeModel(sig), id = Number(Object.keys(m.st.cuts)[0]);
    setLen(m, id, m.st.cuts[id].len * 1.3);
    if (m.st.cuts[id].tw !== undefined && !m.st.cuts[id].open) setTw(m, id, 0.35);
    const out = subtilingOf(m);
    assert.equal(out.byTile, true, sig);
    out.forEach((entry, y) => {
      assertStrands(entry, `${sig}[${y}]`);
      const want = areaOf(wholeOf(m.geo.hex[y])), got = fillsOf(entry).reduce((a, s) => a + areaOf(s), 0);
      assert.ok(Math.abs(got - want) / (1 + want) < 1e-4, `${sig}, pair of pants ${y}: ${got} of ${want}`);
    });
  }
});

test('no ground through a fill, flat and round: every point is under one fill, on every wallpaper, frieze and round family', () => {
  for (const sig of [...FLAT, ...ROUND]) {
    const m = makeModel(sig), lay = laid(m), pts = pointsOf(m.kind, 260, 2.4).filter((x) => !(m.kind === 'E' && m.st.frieze) || inStrip(m, x));
    lay.out.forEach((e, f) => assertStrands(e, `${sig}[${f}]`));
    let bare = 0, twice = 0;
    for (const x of pts) { const seen = lay.at(x); if (!seen.length) bare++; else if (seen.length > 1) twice++; }
    assert.ok(pts.length > 80, `${sig}: ${pts.length} points asked`);
    assert.equal(bare, 0, `${sig}: ${bare} of ${pts.length} points show the ground`);
    assert.equal(twice, 0, `${sig}: ${twice} points are under two fills`);
  }
});

test('no ground through a fill, flat under a slider: the triangles are carried along, whole, and are then no group\'s', () => {
  for (const [sig, len, tw] of [['2222', 3.1, 0.3], ['2222', 1.1, -0.45], ['*2222', 2.6, 0], ['2*22', 0.9, 0], ['22*', 3.3, 0], ['22x', 1.4, 0], ['o', 2.2, 0.3], ['**', 3, 0], ['*x', 1.2, 0], ['xx', 2.9, 0]]) {
    const m = makeModel(sig), before = subtilingInfo(m);
    setLen(m, 1, len);
    if (tw) setTw(m, 1, tw);
    const info = subtilingInfo(m), lay = laid(m), pts = pointsOf('E', 260, 2.4);
    assert.deepEqual([info.name, info.quotient, info.tilesPerDomain, info.exact], ['Quotient', '∗442', before.tilesPerDomain, false], `${sig} at ${len}, ${tw}`);
    assert.match(info.label, /stretched/, sig);
    let bare = 0, twice = 0;
    for (const x of pts) { const seen = lay.at(x); if (!seen.length) bare++; else if (seen.length > 1) twice++; }
    assert.deepEqual([bare, twice], [0, 0], `${sig} at ${len}, ${tw}: bare, under two`);
  }
});

test('no ground through a fill, a tube: both sides of the waist, at a short waist and at a long one', () => {
  const off = (u, q) => [Math.sinh(u) * Math.cosh(q), Math.sinh(q), Math.cosh(u) * Math.cosh(q)];
  for (const sig of TUBES) for (const len of [0, 0.5, 5.5]) {
    const m = makeModel(sig);
    if (len) setLen(m, 1, len);
    const L = m.st.cuts[1].len, h = Math.min(0.65, Math.max(0.28, 0.28 * L)), lay = laid(m, 2.6, 3.5), g = rnd(7), V = m.st.view;
    let bare = 0, twice = 0, same = 0, hue = 0;
    for (let i = 0; i < 240; i++) {
      // (a point of the band, clear of its rim, and the point across the waist from it)
      const u = (2 * g() - 1) * 2.2, q = (0.05 + 0.85 * g()) * h * (g() < 0.5 ? -1 : 1);
      const here = lay.at(apply(V, off(u, q))), there = lay.at(apply(V, off(u, -q)));
      if (!here.length || !there.length) { bare++; continue; }
      if (here.length > 1 || there.length > 1) twice++;
      if (here[0] === there[0]) same++;
      if (SHADE.get(here[0]).hue !== SHADE.get(there[0]).hue) hue++;
    }
    assert.deepEqual([bare, twice, same, hue], [0, 0, 0, 0], `${sig} with a waist of ${L}: bare, under two, the same shade across the waist, another hue across it`);
  }
});

// ---- a mirrored still equals itself, the two shades changing places

/** The line strands of the copy nearest the middle of the picture, as the mirrors they lie on: x -> its image. */
function mirrorsOf(m, lay, most = 5) {
  const near = lay.copies.slice().sort((a, b) => (m.kind === 'H' ? a.T[8] - b.T[8] : m.kind === 'E' ? Math.hypot(a.T[2], a.T[5]) - Math.hypot(b.T[2], b.T[5]) : 0)).find((c) => linesOf(c.strands).length);
  if (!near) return [];
  const out = [];
  for (const s of linesOf(near.strands)) {
    const a = apply(near.T, s[0]), b = apply(near.T, s[s.length - 1]);
    if (m.kind === 'H') {
      const n = unitLn(mcross(a, b)), R = reflect(n);
      if (Math.asinh(Math.abs(n[2])) < 0.7) out.push((x) => apply(R, x));
    } else if (m.kind === 'E') {
      const ex = b[0] - a[0], ey = b[1] - a[1], L2 = ex * ex + ey * ey;
      if (Math.abs(a[0] * ey - a[1] * ex) / Math.sqrt(L2) < 0.8) out.push((x) => { const t = ((x[0] - a[0]) * ex + (x[1] - a[1]) * ey) / L2; return [2 * (a[0] + t * ex) - x[0], 2 * (a[1] + t * ey) - x[1]]; });
    } else {
      const n = norm3(cross3(a, b));
      out.push((x) => { const d = 2 * dot3(x, n); return [x[0] - d * n[0], x[1] - d * n[1], x[2] - d * n[2]]; });
    }
    if (out.length >= most) break;
  }
  return out;
}

test('a mirrored still equals itself: a point and its image in any line of the layer show the two shades of one hue', () => {
  // (where the layer is a real quotient every line of it is a mirror of the bigger group. One hue: surfaces of one
  // pair of pants, which all of these are but 2222, ∗2222 and 2∗22, where a mirror may lead into the other pair.)
  const twoHues = new Set(['2222', '*2222', '2*22']);
  for (const sig of ['237', '*237', '23i', '334', '444', '4*3', ...FLAT, ...ROUND, ...TUBES]) {
    const m = makeModel(sig), lay = laid(m, 3, 3.5), mirrors = mirrorsOf(m, lay);
    assert.ok(mirrors.length >= 1, `${sig}: a line of the layer near the middle to mirror in`);
    const pts = pointsOf(m.kind, 60, 0.7, 11).filter((x) => !(m.kind === 'E' && m.st.frieze) || inStrip(m, x));
    let asked = 0;
    for (const image of mirrors) for (const x of pts) {
      const y = image(x), here = lay.at(x), there = lay.at(y);
      if (m.kind === 'H' && (sig === '22f' || m.st.elementary) && (!here.length || !there.length)) continue;   // (off the band of a tube)
      if (m.kind === 'E' && m.st.frieze && !inStrip(m, y)) continue;
      assert.ok(here.length === 1 && there.length === 1, `${sig}: a point and its image are each under one fill (${here.length}, ${there.length})`);
      const a = SHADE.get(here[0]), b = SHADE.get(there[0]);
      assert.ok(a && b, `${sig}: fills are in the palette's colours (${here[0]}, ${there[0]})`);
      assert.notEqual(a.deep, b.deep, `${sig}: the image of a ${a.deep ? 'deep' : 'light'} point is ${b.deep ? 'deep' : 'light'} too`);
      if (!twoHues.has(sig)) assert.equal(a.hue, b.hue, `${sig}: the image has another hue`);
      asked++;
    }
    assert.ok(asked >= 20, `${sig}: ${asked} points asked`);
  }
});

test('the fan: two flags that share a line of the fan are light and deep, and so are a flag and its image in a seam', () => {
  for (const sig of ['3333', 'oo', '2345', '*2345']) {
    const m = makeModel(sig), lay = laid(m, 1.6, 5);
    // (a thin line of the fan, in the tile nearest the middle: a point just to one side of its middle, and just to the other)
    const near = lay.copies.slice().sort((a, b) => a.T[8] - b.T[8])[0], thin = near.strands.filter((s) => s.look === 'edge');
    assert.ok(thin.length >= 8, `${sig}: ${thin.length} lines of the fan in a tile`);
    for (const s of thin) {
      const a = apply(near.T, s[0]), b = apply(near.T, s[s.length - 1]), mid = apply(near.T, s[s.length >> 1]), n = unitLn(mcross(a, b));
      const step = (e) => { const p = [mid[0] + e * n[0], mid[1] + e * n[1], mid[2] + e * n[2]], k = Math.sqrt(p[2] * p[2] - p[0] * p[0] - p[1] * p[1]); return [p[0] / k, p[1] / k, p[2] / k]; };
      const left = lay.at(step(0.004)), right = lay.at(step(-0.004));
      assert.ok(left.length === 1 && right.length === 1, `${sig}: one fill on each side of a line of the fan`);
      assert.deepEqual([SHADE.get(left[0]).hue, SHADE.get(left[0]).deep], [SHADE.get(right[0]).hue, 1 - SHADE.get(right[0]).deep], `${sig}: the two sides of a line of the fan`);
    }
  }
});

// ---- hue and ink

test('a hue for each pair of pants, no two that share a cut alike, and the cuts in ink', () => {
  for (const sig of ['oooo', 'ooo', '22222', '3333']) {
    const m = makeModel(sig), out = subtilingOf(m), hueOf = out.map((entry, y) => {
      const hues = new Set(fillsOf(entry).flatMap((s) => [SHADE.get(s.color), SHADE.get(s.flipColor)]).map((x) => x.hue));
      if (m.geo.hex[y].flat) { assert.equal(hues.size, 0, `${sig}: a pair of pants with no area has no fill`); return -1 - y; }
      assert.equal(hues.size, 1, `${sig}: a pair of pants has one hue`);
      assert.ok(fillsOf(entry).every((s) => SHADE.get(s.color).deep !== SHADE.get(s.flipColor).deep), `${sig}: a mirror image has the other shade`);
      assert.ok(linesOf(entry).some((s) => s.color === PANTS_INK && s.flipColor === PANTS_INK && s.look === 'plain'), `${sig}: its cuts are in ink`);
      return [...hues][0];
    });
    for (const c of Object.keys(m.geo.sides)) {
      const s = m.geo.sides[c];
      if (s && s[0] && s[1] && s[0].y !== s[1].y) assert.notEqual(hueOf[s[0].y], hueOf[s[1].y], `${sig}: the two pairs of pants at the cut ${c}`);
    }
    if (m.st.pants.length <= QUOTIENT_PALETTE.length) assert.equal(new Set(hueOf).size, m.st.pants.length, `${sig}: each pair of pants its own hue while the palette lasts`);
    assert.ok(hueOf.some((h) => h >= 0), sig);
  }
  // a rigid surface is one pair of pants and has no cut: one hue, and no ink
  const rigid = subtilingOf(makeModel('237'))[0];
  assert.ok(fillsOf(rigid).length === 1 && !rigid.some((s) => s.color === PANTS_INK));
  // flat: one hue, but for the three surfaces a cut parts in two; there the cut is in ink
  for (const [sig, hues] of [['2222', 2], ['*2222', 2], ['2*22', 2], ['632', 1], ['*442', 1], ['o', 1], ['22*', 1]]) {
    const all = entriesOf(subtilingOf(makeModel(sig))).flat();
    assert.equal(new Set(fillsOf(all).map((s) => SHADE.get(s.color).hue)).size, hues, `${sig}: hues`);
    assert.equal(all.some((s) => s.color === PANTS_INK), hues === 2, `${sig}: ink where a cut parts two pairs of pants, and only there`);
  }
});

// ---- strands the painters can take

test('a fill runs counter-clockwise, and its points close in on each corner by quarters: no step over four times its neighbour', () => {
  // (the painters lay a smooth curve through the points of a strand on the hyperbolic plane and on the flat one; a
  // step much longer than the next sends that curve past a point and back, and the piece is then cut wrong)
  let fills = 0, worst = 0;
  const steps = (s, d) => s.map((p, i) => d(p, s[(i + 1) % s.length])).filter((x) => x > 1e-12);
  const check = (s, d, label) => {
    const st = steps(s, d);
    for (let i = 0; i < st.length; i++) { const r = st[i] / st[(i + 1) % st.length], k = Math.max(r, 1 / r); if (k > worst) worst = k; assert.ok(k < 4.5, `${label}: a step of ${st[i]} beside one of ${st[(i + 1) % st.length]}`); }
    fills++;
  };
  for (const sig of ['237', '23i', '444', '3333', 'oooo', 'oii', '22f', '*2345']) {
    subtilingOf(makeModel(sig)).forEach((entry, y) => fillsOf(entry).forEach((s, i) => {
      check(s, dist, `${sig}[${y}][${i}]`);
      let turn = 0;
      for (let k = 1; k + 1 < s.length; k++) turn += det([...s[0], ...s[k], ...s[k + 1]]);
      assert.ok(turn > 0, `${sig}[${y}][${i}]: counter-clockwise`);
    }));
  }
  for (const sig of TUBES.slice(0, 3)) entriesOf(subtilingOf(makeModel(sig))).forEach((entry, f) => fillsOf(entry).forEach((s, i) => check(s, dist, `${sig}[${f}][${i}]`)));
  for (const sig of ['2222', '632', '333', '*2222', 'o', '22i']) {
    entriesOf(subtilingOf(makeModel(sig))).forEach((entry, f) => fillsOf(entry).forEach((s, i) => {
      check(s, (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), `${sig}[${f}][${i}]`);
      let area = 0;
      for (let k = 0; k < s.length; k++) { const p = s[k], q = s[(k + 1) % s.length]; area += p[0] * q[1] - q[0] * p[1]; }
      assert.ok(area > 0, `${sig}[${f}][${i}]: counter-clockwise`);
    }));
  }
  assert.ok(fills > 150 && worst <= 4.5, `${fills} fills; the worst step is ${worst} times its neighbour`);
});

test('the layer is built once for a shape, and anew when a slider moves', () => {
  const m = makeModel('oo'), a = subtilingOf(m), b = subtilingOf(m);
  assert.equal(a, b, 'the same strands while the shape stands');
  setLen(m, Number(Object.keys(m.st.cuts)[0]), 3.3);
  assert.notEqual(subtilingOf(m), a, 'new ones for a new shape');
  const p = makeModel('2222'), pa = subtilingOf(p);
  assert.equal(subtilingOf(p), pa);
  setLen(p, 1, 2.9);
  assert.notEqual(subtilingOf(p), pa);
});

// ---- the page: one painter, and the line's name

const read = (name) => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('one painter draws the layer at rest, in motion and under a slider, on the flat surfaces as on the hyperbolic ones', () => {
  // (its lines are held to a pixel or two on the screen, which the folding painter draws as wide as they are in the
  // cell's own picture: a motion would begin and end with the lines changing. Where the whole of a flat surface's plane
  // is in the picture, to infinity, that painter draws the layer from no such picture but from its law, flat-law.js, and
  // always: his note of Tue 22 Dec 2026, 12:10, on ∗632 on Riemann's sphere)
  const view = { st: { cuts: {} }, chartKind: 'disc', zoom: 1, hasFolding: true, domainGL: true, marks: true }, said = { folding: true, crisp: true, coarse: false, ringOrders: false, cellArea: 4 };
  for (const print of ['quotient', 'pants']) for (const [kind, chart, want] of [['H', 'disc', 'strands'], ['H', 'klein', 'strands'], ['H', 'uhp', 'strands'], ['E', 'plane', 'strands'], ['E', 'proj', 'folding'], ['E', 'riemann', 'folding']]) {
    for (const rest of [true, false]) for (const sliding of [false, true]) for (const decomposing of [false, true]) for (const crisp of [true, false]) {
      const p = settle(planPainter({ ...view, kind, chart, euclidChart: kind === 'E' ? chart : 'plane', print, sliding, decomposing }, { rest, movingOverlay: !rest }), { ...said, crisp });
      assert.equal(p.painter, want, `${print} on ${kind} in ${chart}, rest ${rest}, a slider ${sliding}, the scissors ${decomposing}`);
    }
  }
});

test('the list names the layer\'s line for the surface: "Fan" where it is the fan, "Quotient" elsewhere, and the address keeps its one word', async () => {
  const { createPrintMenuUI } = await import('../src/page-print-menu.js');
  assert.equal(typeof createPrintMenuUI, 'function');
  const ui = uiSrc(), page = pageSrc();
  assert.match(ui, /quotientName = \(\) => 'Quotient'/, 'the list takes the name from the page, and says Quotient where it is given none');
  assert.match(ui, /if \(kind === 'quotient'\) \{ const nm = b\.querySelector\('\.print-name'\), want = \(m && quotientName\(m\)\) \|\| 'Quotient'; if \(nm && nm\.textContent !== want\) nm\.textContent = want; \}/, 'at every surface the line is named anew');
  assert.match(page, /quotientName: \(model\) => subtilingName\(model\) \|\| 'Quotient'/, 'the page hands the list subtilingName');
  assert.match(read('src/page.template.html'), /data-print="quotient"[^>]*><span class="print-chk" aria-hidden="true"><\/span><span class="print-name">Quotient<\/span>/, 'the page opens with the line named Quotient: its opening surface, ∗642, is a triangle of its own');
  assert.equal(subtilingName(makeModel('*642')), 'Quotient');
  // (the name is of the line alone: the print is `quotient` in the page's state and in its address on every surface)
  assert.doesNotMatch(page, /print=fan|'fan'/);
});

test('every non-cut line in the Quotient and Fan layers uses look edge so no seam disappears into the deep fill', () => {
  // His note of Sat 19 Dec 2026, 18:13 (n-1219-181300): "Some of the edges are missing ... not true that always three
  // edges have highlighting." seamLine used look: 'plain' with raw `deep`, disappearing on deep fills (∗23∞, 23∞, ∞∞∞, 22f).
  const allSigs = [...new Set([...HYPERBOLIC, ...FLAT, ...ROUND, ...TUBES])];
  let checked = 0;
  for (const sig of allSigs) {
    const out = subtilingOf(makeModel(sig));
    for (const entry of entriesOf(out)) {
      for (const ln of linesOf(entry)) {
        checked++;
        if (ln.look === 'plain') {
          assert.equal(ln.color, PANTS_INK, `${sig}: look 'plain' line must be PANTS_INK, got ${ln.color}`);
        } else {
          assert.equal(ln.look, 'edge', `${sig}: non-cut line must use look 'edge', got ${ln.look}`);
        }
      }
    }
  }
  assert.ok(checked > 500, `checked ${checked} line strands across ${allSigs.length} surfaces`);
});
