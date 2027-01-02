// kaleido.js — the Quotient layer on a flat and on a round surface: the pieces of a bigger group, laid feature by
// feature.
//
// His pick of Sun 20 Dec 2026 (subtiling.js): "Quotient draws real copies of a bigger group wherever one exists: every
// rigid surface, and every flat and round one as it opens." Before, a flat or a round surface showed each feature's
// cell cut from the feature to a fixed count of corners, and the ground showed between the cells: his note of
// Sat 19 Dec, "the 632 view: I have holes".
//
// THE BIGGER GROUP is the mirror group whose pieces the surface is made of whole:
//   a flat surface with no slider       the biggest group it is a quotient of (its normaliser): ∗632 for 632, ∗632,
//                                       3∗3, 333 and ∗333; ∗442 for 442, ∗442 and 4∗2. For 333 and for ∗442 that is a
//                                       finer group than the surface's own triangle: the three 3-fold points of 333
//                                       are alike to it, and the two 4-fold corners of ∗442.
//   a flat surface with a slider        the squares' group ∗442 of the grid it OPENS on (every one of them opens on a
//                                       square grid: o, ∗∗, ∗×, ××, 22∗, 22×, 2222, ∗2222, 2∗22). Under its Length and
//                                       Twist the triangles are carried along with the surface and go unequal: they
//                                       are then the opening's triangles stretched, and no group's (`exact: false`).
//   a frieze                            the half-strips of ∗22∞ with a mirror every half unit
//   a round surface                     ∗532, ∗432 (for the three tetrahedral ones too, and for 222 and ∗222, whose
//                                       three axes are alike), and for the ones with one axis ∗22m, with m the axis'
//                                       order or twice it, whichever the surface is made of
//
// THE PIECES are found by mirroring one piece in its sides until nothing new comes, and each is given to the copy
// of one feature of the surface that is nearest its middle (the `anchor`: a point, or where a surface has no point,
// a mirror or a glide line). The painters carry a feature's entry to every copy of the feature, so the whole plane or
// sphere is laid once, with nothing cut: a piece is never split between two copies, so no two fills meet at a line
// that only they share.
//
// Light and deep: a piece and its mirror image. Hue: the pair of pants (his word: "use hues for different pants"),
// which on a flat surface is one hue but for 2222, ∗2222 and 2∗22, where a cut parts two (pants-flat.js); there the
// cut is drawn in ink.
//
//   kaleidoOf(model, palette)  -> [entry for each feature] (strands, as the flat and the round painters take a print),
//                                 or null where there is none (a rosette; a model that is neither flat nor round)
//   kaleidoInfo(model)         -> { name: 'Quotient', label, quotient, tilesPerDomain, exact }, or null
//   kaleidoLaw(model, palette) -> the same layer on a flat surface as families of whole lines (flat-law.js), for the painter
//                                 that asks each pixel which piece it lies in; null on a frieze and on a round surface

import { AREA, modelOf as pillowOf } from './flat.js';
import { modelOfEuclid } from './euclid-model.js';
import { defaultEuclid } from './euclidean.js';
import { sceneSphere } from './sphere.js';
import { CUT_LINE } from './pants-look.js';
import { newStretch, EDGE_RIB as SUB_EDGE_RIB, EDGE_WMAX as SUB_EDGE_WMAX } from './hyp-pieces.js';
import { hasPantsFlat, flatPantsAt, flatCutLines, flatFill } from './pants-flat.js';
import { add3, combine3, cross3, det3, dot3, norm3 } from './gl-math.js';

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const TOL = 1e-7;

// =====================================================================================================================
// flat

const mid2 = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
const centre2 = (poly) => { let x = 0, y = 0; for (const p of poly) { x += p[0]; y += p[1]; } return [x / poly.length, y / poly.length]; };
const area2 = (poly) => { let s = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
/** The image of the point p in the line through a and b. */
function mirror2(p, a, b) {
  const ex = b[0] - a[0], ey = b[1] - a[1], L2 = ex * ex + ey * ey, t = ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L2;
  return [2 * (a[0] + t * ex) - p[0], 2 * (a[1] + t * ey) - p[1]];
}
/** A site's frame, as euclid-model.js has it (frameE): [m00, m01, x, m10, m11, y]. A flipped one turns its y over. */
function frame2(s) {
  const c = Math.cos(s.ang || 0), sn = Math.sin(s.ang || 0);
  return s.flip ? [c, sn, s.x, sn, -c, s.y] : [c, -sn, s.x, sn, c, s.y];
}
const toFrame2 = (F, p) => { const dx = p[0] - F[2], dy = p[1] - F[5], det = F[0] * F[4] - F[1] * F[3]; return [(F[4] * dx - F[1] * dy) / det, (-F[3] * dx + F[0] * dy) / det]; };

/** How far a band's cell reaches from its line, on a surface whose only features are lines (the line's own side). */
const BAND_REACH = { '**': 1, '*x': 1, xx: 1, ii: 2, ix: 1, 'i*': 1, '*ii': 0.5 };
const FRIEZES = new Set(['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i']);
/** How many copies of a frieze's own tile one period of its strip holds. */
const FRIEZE_COPIES = { ii: 1, ix: 2, 'i*': 2, '*ii': 2, '22i': 2, '2*i': 4, '*22i': 4 };

/**
 * The bigger group's piece on a flat surface as it opens, in the model's own coordinates at its opening shape:
 * { poly, mirrors: which sides are mirrors of the group, sign }. d: the model at the opening shape (modelOfEuclid);
 * key '2222' is the pillow.
 */
function flatBase(key, d) {
  const site = (f, i = 0) => { const s = d.pointSites.filter((x) => x.f === f)[i]; return [s.x, s.y]; };
  const tri = (a, b, c, sign) => ({ poly: [a, b, c], mirrors: [true, true, true], sign });
  // (the triangle with 45 degrees at a point of the grid, 90 at the middle of the grid's side, 45 at the middle of its square)
  const grid = (g) => tri([0, 0], [g / 2, 0], [g / 2, g / 2], '∗442');
  if (FRIEZES.has(key)) return { poly: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]], mirrors: [true, true, false, true], sign: '∗22∞' };
  switch (key) {
    case '2222': case '**': case '*x': case 'xx': case '22*': case '22x': case '2*22': return grid(1);
    case 'o': return grid(Math.hypot(d.v1[0], d.v1[1]));
    case '*2222': return grid(d.L);
    // (the two 4-fold points, or corners, are alike to the biggest group: its piece is half the triangle between them)
    case '442': case '*442': return tri(site(0), mid2(site(0), site(1)), site(2), '∗442');
    case '4*2': return tri(site(0, 0), mid2(site(0, 0), site(0, 1)), site(1), '∗442');
    case '632': case '*632': return tri(site(0), site(2), site(1), '∗632');
    case '3*3': { const c = site(0), k = site(1); return tri(k, [c[0], k[1]], c, '∗632'); }
    // (the three 3-fold points are alike to the biggest group: its piece is a sixth of the triangle between them)
    case '333': case '*333': {
      const a = site(0), b = site(1), c = [site(2)[0] - d.v1[0], site(2)[1] - d.v1[1]];
      return tri(a, mid2(a, b), [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], '∗632');
    }
    default: return null;
  }
}

/**
 * … and the surface's own tile there, for the Checkerboard (checkerboard.js), where the tile has mirrors for its sides: the same words. Of a strip it is as long
 * as the strip is high, and of ∗∗ as one turn of its mirrors, and the sides across are no mirrors. null on every other surface.
 * It is the light one: round it the corners come in their own order, counterclockwise, on the ball too and on the hyperbolic plane.
 */
function flatTile(key, d) {
  const site = (f, i = 0) => { const s = d.pointSites.filter((x) => x.f === f)[i]; return [s.x, s.y]; }, whole = (...poly) => ({ poly, mirrors: poly.map(() => true), sign: '' });
  switch (key) {
    case '*632': case '*442': return whole(site(0), site(1), site(2, 1));
    case '*333': { const c = site(2); return whole(site(0), site(1), [c[0] - d.v1[0], c[1] - d.v1[1]]); }
    case '*2222': return whole(site(0), site(1), site(2), site(3));
    case '**': { const w = d.v1[0] / 2; return { poly: [[-w, 0], [w, 0], [w, 1], [-w, 1]], mirrors: [true, false, true, false], sign: '' }; }
    case '*22i': return { poly: [site(0), site(1), [site(1)[0], 1], [0, 1]], mirrors: [true, true, false, true], sign: '' };
    default: return null;
  }
}
const FLAT_TILES = new Set(['*632', '*442', '*333', '*2222', '**', '*22i']), ROUND_TILES = new Set(['*532', '*432', '*332', '*22n', '*nn', '*']);
/** Has this flat or round surface a tile with mirrors for all its sides, that the Checkerboard can show? */
export const hasWholeTile = (model) => (model.kind === 'S' ? ROUND_TILES.has(model.st.spec?.family) : model.kind === 'E' && !!model.euclid && !model.st.rosette && FLAT_TILES.has(model.st.key));

/** Every piece of the group within reach: the first piece mirrored in its sides, each image once. accept(middle): go on from here? */
function flatPieces(base, accept) {
  const key = (c) => Math.round(c[0] * 1e5) + ':' + Math.round(c[1] * 1e5);
  const seen = new Set([key(centre2(base.poly))]), out = [], todo = [{ poly: base.poly, odd: 0 }];
  while (todo.length) {
    const t = todo.pop(), n = t.poly.length;
    out.push(t);
    for (let k = 0; k < n; k++) {
      if (!base.mirrors[k]) continue;
      const a = t.poly[k], b = t.poly[(k + 1) % n], poly = t.poly.map((p) => mirror2(p, a, b)), c = centre2(poly), id = key(c);
      if (seen.has(id) || !accept(c)) continue;
      seen.add(id);
      todo.push({ poly, odd: 1 - t.odd });
    }
  }
  return out;
}

/**
 * What a flat model needs to be laid: its key, the model at its opening shape (in whose coordinates the group acts),
 * the map A from there to the shape it stands in (the surface's own stretch: the lattice's), the anchor feature with
 * its copies at the opening shape, and the way from the model's plane into the anchor's own coordinates. whole: with the
 * surface's own tile for the piece (flatTile).
 */
function flatSpec(model, whole = false) {
  const st = model.st;
  if (!model.euclid) {
    if (whole) return null;
    // the pillow: cone points at the whole-number points of the plane as it opens; any shape of it is that, stretched
    const mo = pillowOf(st), s = st.tw * mo.L, f = st.pair[0];
    return {
      key: '2222', feats: 4, base: flatBase('2222', null), A: [mo.L / 2, s, 0, mo.h], exact: Math.abs(mo.L / 2 - mo.h) < 1e-9 && Math.abs(s) < 1e-9,
      anchor: f, band: null, copies: latticeCopies([[0, 0]], [2, 0], [0, 2]), home: [0, 0], local: (p) => p, flipped: false, reach: 3.2, domain: AREA, v1: [2, 0], v2: [0, 2],
    };
  }
  if (st.rosette) return null;
  const key = st.key, cur = modelOfEuclid(st), frieze = FRIEZES.has(key);
  const d = frieze ? cur : modelOfEuclid(defaultEuclid(key)), base = whole ? flatTile(key, d) : flatBase(key, d);
  if (!base) return null;
  // (the stretch: the lattice of the shape it stands in over the lattice it opens on; a frieze has no slider)
  let A = [1, 0, 0, 1];
  if (!frieze) {
    const det = d.v1[0] * d.v2[1] - d.v1[1] * d.v2[0];
    const i00 = d.v2[1] / det, i01 = -d.v2[0] / det, i10 = -d.v1[1] / det, i11 = d.v1[0] / det;
    A = [cur.v1[0] * i00 + cur.v2[0] * i10, cur.v1[0] * i01 + cur.v2[0] * i11, cur.v1[1] * i00 + cur.v2[1] * i10, cur.v1[1] * i01 + cur.v2[1] * i11];
  }
  const exact = Math.abs(A[0] - A[3]) < 1e-9 * (1 + Math.abs(A[0])) && Math.abs(A[1]) < 1e-9 && Math.abs(A[2]) < 1e-9;
  const v2 = frieze ? null : d.v2, reach = 1.2 * (Math.hypot(d.v1[0], d.v1[1]) + (v2 ? Math.hypot(v2[0], v2[1]) : 2));
  const domain = frieze ? 4 / FRIEZE_COPIES[key] : AREA;
  const fPoint = d.features.findIndex((ft, i) => ft.siteKind === 'point' && d.pointSites.some((s) => s.f === i));
  if (fPoint >= 0) {
    const sites = d.pointSites.filter((s) => s.f === fPoint), s0 = sites[0], F = frame2(cur.pointSites.find((s) => s.f === fPoint));
    return {
      key, feats: d.features.length, base, A, exact, anchor: fPoint, band: null, copies: latticeCopies(sites.map((s) => [s.x, s.y]), d.v1, v2), home: [s0.x, s0.y],
      local: (p) => toFrame2(F, p), flipped: !!s0.flip, reach, domain, v1: d.v1, v2,
    };
  }
  // no point to stand on: a mirror, a glide line or an open end, and the half of its strip on its own side
  const fBand = d.bandSites.length ? d.bandSites[0].f : -1;
  if (fBand < 0 || !(BAND_REACH[key] > 0)) return null;
  const b0 = d.bandSites.find((b) => b.f === fBand), F0 = frame2(b0), F = frame2(cur.bandSites.find((b) => b.f === fBand));
  return {
    key, feats: d.features.length, base, A, exact, anchor: fBand, copies: null, home: [b0.x, b0.y],
    band: (p) => { const q = toFrame2(F0, p); return Math.abs(q[0]) <= b0.span / 2 + TOL && q[1] >= -TOL && q[1] <= BAND_REACH[key] + TOL; },
    local: (p) => toFrame2(F, p), flipped: !!b0.flip, reach, domain, v1: d.v1, v2,
  };
}
/** The points and their images by the lattice near the first of them. */
function latticeCopies(pts, v1, v2) {
  const out = [];
  for (let i = -4; i <= 4; i++) for (let j = v2 ? -4 : 0; j <= (v2 ? 4 : 0); j++) for (const p of pts) out.push([p[0] + i * v1[0] + (v2 ? j * v2[0] : 0), p[1] + i * v1[1] + (v2 ? j * v2[1] : 0)]);
  return out;
}

const flatLine = (a, b, bold, color) => Object.assign([[a[0], a[1], 1], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1], [b[0], b[1], 1]], bold
  ? CUT_LINE
  : { open: true, look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color, flipColor: color });

function flatLayer(model, palette, whole = false) {
  const spec = flatSpec(model, whole);
  if (!spec) return null;
  const { A, home } = spec, toShape = (p) => [A[0] * p[0] + A[1] * p[1], A[2] * p[0] + A[3] * p[1]];
  const pants = !whole && hasPantsFlat(model);
  // the anchor's own pieces: those whose middle is nearer its home than any other copy of it (or in its band)
  const mine = (c) => {
    if (spec.band) return spec.band(c);
    const d0 = Math.hypot(c[0] - home[0], c[1] - home[1]);
    for (const q of spec.copies) if (Math.hypot(c[0] - q[0], c[1] - q[1]) < d0 - TOL) return false;
    return true;
  };
  const all = flatPieces(spec.base, (c) => Math.hypot(c[0] - home[0], c[1] - home[1]) <= spec.reach);
  const fills = [], lines = [], drawn = new Set();
  let count = 0;
  for (const t of all) {
    if (!mine(centre2(t.poly))) continue;
    count++;
    const shape = t.poly.map(toShape), hue = pants ? flatPantsAt(model, centre2(shape)).piece : 0, [light, deep] = palette[hue % palette.length];
    // (a copy of the anchor that is turned over shows the other colour of the two: the painters take flipColor there)
    const tone = t.odd ? deep : light, other = t.odd ? light : deep;
    let poly = shape.map(spec.local);
    if (area2(poly) < 0) poly = poly.slice().reverse();
    fills.push(flatFill(poly, spec.flipped ? other : tone, spec.flipped ? tone : other));
    for (let k = 0; !whole && k < shape.length; k++) {
      const a = shape[k], b = shape[(k + 1) % shape.length];
      if (!newStretch(drawn, a, b, 1e5)) continue;
      const cut = pants && flatPantsAt(model, mid2(a, b)).off < 1e-7;
      lines.push({ bold: cut, strand: flatLine(spec.local(a), spec.local(b), cut, deep) });
    }
  }
  const strands = [...fills, ...lines.filter((l) => !l.bold).map((l) => l.strand), ...lines.filter((l) => l.bold).map((l) => l.strand)];
  let reach = 0;
  for (const s of strands) for (const p of s) { const r = Math.hypot(p[0] - (model.euclid ? 0 : 0), p[1]); if (r > reach) reach = r; }
  const out = [];
  for (let f = 0; f < spec.feats; f++) out.push(Object.assign(f === spec.anchor ? strands : [], { strands: true, reach: f === spec.anchor ? reach : 0 }));
  out.ofNone = true;                                               // (they stand by one feature's points, and are no part of it: scene-by-feature.js, litEntries)
  const perCopy = Math.round(spec.domain / Math.abs(area2(spec.base.poly)));
  out.info = {
    name: 'Quotient', quotient: spec.base.sign, tilesPerDomain: perCopy, exact: spec.exact, pieces: count,
    label: spec.exact
      ? `Quotient: ${perCopy} ${spec.base.poly.length === 3 ? 'triangle' : 'piece'}${perCopy === 1 ? '' : 's'} of ${spec.base.sign}`
      : `Quotient as it opened, stretched: ${perCopy} triangles of ${spec.base.sign} carried along, no longer alike`,
  };
  return out;
}

/**
 * The mirrors of the group whose piece `poly` is, as many of its sides as are mirrors of it, as families of parallel lines: { n: a unit
 * normal, c0: where along it one of the lines stands, d: how far from one to the next }. A mirror's image in a mirror is a
 * mirror, so the three sides give them all; and two next to each other make a slide of twice the way between them, so
 * they stand at equal steps.
 */
function mirrorLines(poly, isMirror) {
  const P0 = poly[0], reach = 4 * poly.reduce((m, p) => Math.max(m, Math.hypot(p[0] - P0[0], p[1] - P0[1])), 0);
  const lineOf = (nx, ny, c) => { const s = ny > TOL || (Math.abs(ny) <= TOL && nx > 0) ? 1 : -1; return { nx: s * nx, ny: s * ny, c: s * c }; };
  const sides = poly.map((a, i) => { const b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (a[1] - b[1]) / L, ny = (b[0] - a[0]) / L; return lineOf(nx, ny, nx * a[0] + ny * a[1]); }).filter((_, i) => isMirror[i]);
  const key = (l) => [l.nx, l.ny, l.c].map((v) => Math.round(v * 1e5)).join(':'), seen = new Set(sides.map(key)), all = sides.slice();
  for (let i = 0; i < all.length && all.length < 400; i++) for (const s of sides) {
    const l = all[i], k = 2 * (l.nx * s.nx + l.ny * s.ny), m = lineOf(l.nx - k * s.nx, l.ny - k * s.ny, l.c - k * s.c), id = key(m);
    if (seen.has(id) || Math.abs(m.c - m.nx * P0[0] - m.ny * P0[1]) > reach) continue;
    seen.add(id); all.push(m);
  }
  const byWay = new Map();
  for (const l of all) { const id = `${Math.round(l.nx * 1e5)}:${Math.round(l.ny * 1e5)}`; if (!byWay.has(id)) byWay.set(id, []); byWay.get(id).push(l); }
  return [...byWay.values()].map((fam) => {
    const cs = fam.map((l) => l.c).sort((a, b) => a - b);
    let d = Infinity;
    for (let i = 1; i < cs.length; i++) d = Math.min(d, cs[i] - cs[i - 1]);
    return { n: [fam[0].nx, fam[0].ny], c0: cs[0], d };
  });
}

/**
 * The layer on a flat surface with a lattice as a law (flat-law.js): the mirrors of the bigger group, a piece and its image
 * in one of them light and deep; and where a cut parts the surface in two, the cut's lines, a hue to each side. The same
 * picture as flatLayer's pieces, carried along by the same stretch. whole: of the surface's own tile, with no lines. null on a frieze, and where there is no layer.
 */
export function kaleidoLaw(model, palette, whole = false) {
  const spec = flatSpec(model, whole);
  if (!spec || (!whole && spec.base.mirrors.some((on) => !on))) return null;
  const { A } = spec, det = A[0] * A[3] - A[1] * A[2], at = centre2(spec.base.poly);
  let odd = 0;
  const fams = mirrorLines(spec.base.poly, spec.base.mirrors).map(({ n, c0, d }) => {
    odd += Math.floor((n[0] * at[0] + n[1] * at[1] - c0) / d);
    // (n . p = c with p the place at the opening shape and A p where it stands now)
    return { k: [(n[0] * A[3] - n[1] * A[2]) / det / d, (n[1] * A[0] - n[0] * A[1]) / det / d], c: -c0 / d, flips: 'tone', line: whole ? null : 'thin' };
  });
  if (odd % 2) fams[0].c += 1;                               // (the first piece is a light one: flatPieces, odd: 0)
  const cut = !whole && hasPantsFlat(model) ? flatCutLines(model) : null;
  if (cut) fams.push({ ...cut, flips: 'hue', line: 'cut' });
  const hues = cut ? [palette[0], palette[1 % palette.length]] : [palette[0]];
  return {
    fams, shear: null, tones: hues.map(([light, deep]) => [light, deep]),
    lines: { thin: { rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, look: 'edge', inks: hues.map(([, deep]) => deep) }, cut: cut ? { rib: CUT_LINE.rib, wmax: CUT_LINE.wmax, look: CUT_LINE.look, inks: [CUT_LINE.color] } : null },
  };
}

// =====================================================================================================================
// round

const ang3 = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot3(a, b))));
/** The image of p in the great circle through a and b. */
function mirror3(p, a, b) { const n = norm3(cross3(a, b)), d = 2 * dot3(p, n); return [p[0] - d * n[0], p[1] - d * n[1], p[2] - d * n[2]]; }
const tApply = (T, p) => [T[0] * p[0] + T[3] * p[1] + T[6] * p[2], T[1] * p[0] + T[4] * p[1] + T[7] * p[2], T[2] * p[0] + T[5] * p[1] + T[8] * p[2]];

/**
 * The bigger group's triangle on a round surface, in the model's own frame: { tri: [three points], sign }. sc: its scene, unturned.
 * This one is light and its mirror images are deep. On the solids two lie equally near, each the other's mirror image, and one of them it is by its sense: from the corner of 5 or 4 by that of 3 to that of 2 it goes round counterclockwise,
 * seen from outside. Until Tue 29 Dec 2026 the nearer of the two by the last digit was light, so that Chrome had the one and Node the other on six of the seven, and 532 not as ∗532.
 */
function roundBase(spec, sc) {
  const fam = spec.family, n = spec.n || 1, pts = sc.cones.map((c) => ({ p: c.p, order: c.order }));
  const of = (order) => pts.filter((c) => c.order === order).map((c) => c.p);
  const nearest = (list, to) => list.reduce((best, p) => (!best || ang3(p, to) < ang3(best, to) ? p : best), null), isLeft = (a, b, p) => dot3(cross3(a, b), p) > 1e-6;
  if (fam === '532' || fam === '*532' || fam === '432' || fam === '*432') {
    const big = fam.includes('5') ? 5 : 4, P = of(big)[0], Q = nearest(of(2), P);
    const R = of(3).filter((p) => isLeft(Q, P, p)).reduce((best, p) => (!best || ang3(p, P) + ang3(p, Q) < ang3(best, P) + ang3(best, Q) ? p : best), null);
    return { tri: [P, Q, R], sign: big === 5 ? '∗532' : '∗432' };
  }
  if (fam === '332' || fam === '*332' || fam === '3*2') {
    // the tetrahedral ones are made of the cube's triangles: a 2-fold point of theirs is a 4-fold point of the cube's
    // group, their 3-fold points its 3-fold points, and the middle between two neighbouring 3-fold points a 2-fold one
    const P = of(2)[0], threes = of(3), R = nearest(threes, P);
    const R2 = nearest(threes.filter((p) => isLeft(P, R, p) && Math.abs(ang3(p, P) - ang3(R, P)) < 1e-6), R);
    return { tri: [P, norm3(add3(R, R2)), R], sign: '∗432' };
  }
  if (fam === '1' || fam === '*' || fam === 'x') return { tri: [[0, 0, 1], norm3([1, 0, 1]), norm3([1, 1, 1])], sign: '∗432' };
  // one axis, through the poles: ∗22m, with a mirror through the axis every half turn over m
  const m = fam === 'nn' || fam === '*nn' || fam === 'n*' ? n : 2 * n;
  let phi = 0;
  const onEquator = pts.find((c) => Math.abs(c.p[2]) < 1e-6), upright = (sc.mirrors || []).find((c) => Math.abs(c.n[2]) < 1e-6);
  if (onEquator) phi = Math.atan2(onEquator.p[1], onEquator.p[0]);
  else if (upright) phi = Math.atan2(upright.n[1], upright.n[0]) + Math.PI / 2;
  const at = (a) => [Math.cos(a), Math.sin(a), 0];
  // (222 and ∗222: the three axes are alike, as the three points of 333 are and of 444: the cube's group, with a
  // 4-fold point of its own at each of the six points of order 2)
  if ((fam === '22n' || fam === '*22n') && n === 2) {
    const up = [0, 0, 1], e1 = at(phi), e2 = at(phi + Math.PI / 2);
    return { tri: [up, norm3(add3(up, e1)), norm3(add3(add3(up, e1), e2))], sign: '∗432' };
  }
  return { tri: [[0, 0, 1], at(phi), at(phi + Math.PI / m)], sign: `∗22${m >= 10 ? `(${m})` : m}` };
}

/**
 * … and the surface's own tile, for the Checkerboard: { tri }. Two corners (∗nn) are a slice from pole to pole, and one mirror (∗) a half of the ball: those are laid in
 * triangles that end at the equator, which is no change of colour for them (`halves`).
 */
function roundTile(spec, sc) {
  const fam = spec.family, at = (a) => [Math.cos(a), Math.sin(a), 0], P = (order) => sc.cones.filter((c) => c.order === order).map((c) => c.p);
  if (fam === '*532' || fam === '*432') return { tri: roundBase(spec, sc).tri };
  if (fam === '*332') { const { tri: [two, , R] } = roundBase(spec, sc), R2 = P(3).filter((p) => ang3(p, two) < ang3(R, two) + 1e-6 && ang3(p, R) > 1e-6).reduce((best, p) => (!best || ang3(p, R) < ang3(best, R) ? p : best), null); return { tri: [two, R, R2] }; }
  if (fam === '*') return { tri: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], halves: true };
  const { tri: [, a] } = roundBase({ ...spec, family: '*nn' }, sc), phi = Math.atan2(a[1], a[0]);
  return { tri: [[0, 0, 1], at(phi), at(phi + Math.PI / spec.n)], halves: fam === '*nn' };
}

/** Every triangle of the group: the first mirrored in its sides until nothing new comes. */
function roundPieces(tri) {
  const key = (t) => { const c = norm3(add3(add3(t[0], t[1]), t[2])); return c.map((v) => Math.round(v * 1e5)).join(':'); };
  const seen = new Set([key(tri)]), out = [], todo = [{ tri, odd: 0 }];
  while (todo.length && out.length < 4000) {
    const t = todo.pop();
    out.push(t);
    for (let k = 0; k < 3; k++) {
      const a = t.tri[k], b = t.tri[(k + 1) % 3], next = t.tri.map((p) => mirror3(p, a, b)), id = key(next);
      if (seen.has(id)) continue;
      seen.add(id);
      todo.push({ tri: next, odd: 1 - t.odd });
    }
  }
  return out;
}
/** The great arc from a to b as points a tenth of a radian apart at most (without b). */
function arc3(a, b) {
  const w = ang3(a, b), k = Math.max(1, Math.ceil(w / 0.1)), s = Math.sin(w), out = [];
  for (let j = 0; j < k; j++) { const t = j / k, u = s > 1e-9 ? Math.sin((1 - t) * w) / s : 1 - t, v = s > 1e-9 ? Math.sin(t * w) / s : t; out.push(norm3(combine3(u, a, v, b))); }
  return out;
}

function roundLayer(model, palette, whole = false) {
  const st = model.st, sc = sceneSphere({ ...st, view: I3 }), base = whole ? roundTile(st.spec, sc) : roundBase(st.spec, sc), feats = Math.max(1, (sc.cones.concat(sc.rims)).reduce((m, c) => Math.max(m, c.f + 1), 0));
  const all = roundPieces(base.tri), [light, deep] = palette[0];
  // the anchor: the first feature that is a point, and its copy the triangles' middles are nearest; a surface with a
  // line alone (∗, ×): that line, and the half of the sphere on its own side
  const fPoint = sc.cones.length ? sc.cones.reduce((m, c) => Math.min(m, c.f), Infinity) : -1;
  const sites = fPoint >= 0 ? sc.cones.filter((c) => c.f === fPoint) : sc.rims.filter((c) => c.f === sc.rims[0].f), s0 = sites[0], anchor = s0.f;
  const mine = (c) => {
    if (fPoint < 0) return tApply(s0.T, c)[2] >= -TOL;
    const d0 = dot3(c, s0.p);
    for (const q of sites) if (dot3(c, q.p) > d0 + TOL) return false;
    return true;
  };
  const flipped = det3(s0.T) < 0, fills = [], lines = [], drawn = new Set();
  let count = 0;
  for (const t of all) {
    if (!mine(norm3(add3(add3(t.tri[0], t.tri[1]), t.tri[2])))) continue;
    count++;
    // (a slice from pole to pole is one tile on both sides of the equator, and the half of a ball is one all over)
    const odd = !base.halves ? t.odd : fPoint < 0 ? 1 : t.odd ^ (t.tri[0][2] + t.tri[1][2] + t.tri[2][2] < 0);
    const tone = odd ? deep : light, other = odd ? light : deep, loc = t.tri.map((p) => tApply(s0.T, p));
    // (counter-clockwise seen from outside, in the anchor's own frame)
    const ccw = dot3(cross3(loc[0], loc[1]), loc[2]) > 0 ? loc : [loc[0], loc[2], loc[1]];
    fills.push(Object.assign([...arc3(ccw[0], ccw[1]), ...arc3(ccw[1], ccw[2]), ...arc3(ccw[2], ccw[0])], { open: false, look: 'fill', color: flipped ? other : tone, flipColor: flipped ? tone : other }));
    for (let k = 0; k < 3; k++) {
      // (of whole tiles no line is drawn, but for where two triangles of one tile meet: there one of their own colour, or a hair of the ground shows)
      if (whole && !(base.halves && (k === 1) === (fPoint >= 0))) continue;
      const a = t.tri[k], b = t.tri[(k + 1) % 3], [u, v] = a[0] + 2 * a[1] + 3 * a[2] < b[0] + 2 * b[1] + 3 * b[2] ? [a, b] : [b, a];
      const id = [...u, ...v].map((z) => Math.round(z * 1e5)).join(':');
      if (drawn.has(id)) continue;
      drawn.add(id);
      const la = tApply(s0.T, a), lb = tApply(s0.T, b);
      lines.push(Object.assign([...arc3(la, lb), lb], whole
        ? { open: true, look: 'plain', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color: flipped ? other : tone, flipColor: flipped ? tone : other }
        : { open: true, look: 'edge', rib: SUB_EDGE_RIB, wmax: SUB_EDGE_WMAX, color: deep, flipColor: deep }));
    }
  }
  const strands = [...fills, ...lines];
  let reach = 0;
  for (const s of strands) for (const p of s) { const r = Math.acos(Math.max(-1, Math.min(1, p[2]))); if (r > reach) reach = r; }
  const out = [];
  for (let f = 0; f < feats; f++) out.push(Object.assign(f === anchor ? strands : [], { strands: true, reach: f === anchor ? reach : 0 }));
  out.ofNone = true;
  const perCopy = Math.round(all.length / st.spec.order);
  out.info = { name: 'Quotient', quotient: base.sign, tilesPerDomain: perCopy, exact: true, pieces: count, label: `Quotient: ${perCopy} ${perCopy === 1 ? 'triangle' : 'triangles'} of ${base.sign}` };
  return out;
}

// =====================================================================================================================

/** What was made for a model's shape, kept with the model while the shape is the same. */
function built(model, palette) {
  if (!model || !model.st || (model.kind !== 'E' && model.kind !== 'S')) return null;
  const st = model.st;
  const key = model.kind === 'S' ? 'S:' + st.key : model.euclid ? ['E', st.key, st.len, st.tw || 0].join(':') : ['P', st.len, st.tw, st.pair.join(''), st.other.join('')].join(':');
  if (!model._kaleido || model._kaleido.key !== key) {
    let out = null;
    try { out = model.kind === 'S' ? roundLayer(model, palette) : flatLayer(model, palette); } catch { out = null; }
    model._kaleido = { key, out };
  }
  return model._kaleido.out;
}
const PALETTE0 = [['#4A89B8', '#1F5580'], ['#44A08C', '#1D6B5B']];

/** The Checkerboard's strands on a flat or a round model (checkerboard.js), an entry for each feature: its own tile whole, and no lines. null where it has none. */
export function wholeTilesOf(model, [light, dark]) {
  if (!hasWholeTile(model)) return null;
  const st = model.st, key = [model.kind, st.key, st.len, st.tw || 0].join(':');
  if (model._tiles?.key !== key) model._tiles = { key, out: (model.kind === 'S' ? roundLayer : flatLayer)(model, [[light, dark]], true) };
  return model._tiles.out;
}

/** The layer's strands on a flat or a round model, an entry for each feature; null where there is none to lay. */
export function kaleidoOf(model, palette = PALETTE0) {
  return built(model, palette);
}
/**
 * The bigger group as numbers, for one who folds a point home and lays no piece (skin-print.js): its piece, in the model's
 * own frame at the shape it opens in; and on a flat model which sides of the piece are mirrors, the stretch A from there
 * to the shape it stands in, and two translations of the surface there (a frieze has one). null where there is none.
 */
export function kaleidoGroup(model) {
  if (model.kind === 'S') return { tri: roundBase(model.st.spec, sceneSphere({ ...model.st, view: I3 })).tri };
  const spec = model.kind === 'E' ? flatSpec(model) : null;
  return spec && { poly: spec.base.poly, mirrors: spec.base.mirrors, A: spec.A, v1: spec.v1, v2: spec.v2 };
}
/** What the layer is on a flat or a round model, for the page's state and its list; null where there is none. */
export function kaleidoInfo(model) {
  const out = built(model, PALETTE0);
  if (!out) return null;
  const { name, label, quotient, tilesPerDomain, exact } = out.info;
  return { name, label, quotient, tilesPerDomain, exact };
}
