// skin-print.js — the Quotient and the Pants as a rule: the colour of a point of the pattern, worked out for that point,
// with no picture of the pattern drawn first.
//
// His notes of Tue 22 Dec 2026, on oo and ooo in the Surface: "it's actually quite blurry and pixelated, so I want to be
// able to change the fan to be much less blurry" (12:02), "things are quite pixelated and blurry, so that needs to be
// improved" (12:04), "when I'm rotating, the surface gets pixelated a little bit … it's just the pixelation on the border
// between black and white" (12:04). The Surface wore a picture: the Pattern painted off the screen, one disc of 1160
// pixels for the whole plane, whose rim lies over the far ends of the handles. But these two prints are no pictures. They
// say which piece a point lies in, and how far it is from an edge. That can be asked for each pixel of the Surface by
// itself (skin-shaders.js), and is then as sharp as the screen, on the far end of a handle, at any zoom and in motion.
//
// THE PLACE of a point is a vector in the model's HOME FRAME: the Pattern's world with the view taken off, so that a
// slide of the pattern moves nothing. On the hyperbolic plane it is a point of the hyperboloid, on the flat one
// (x, y, 1), on the round one a point of the unit sphere. `kappa` says which: 1, 0, -1.
//
// THE RULES, each held to the layer that the Pattern draws (subtiling.js, kaleido.js, famous-shapes.js, pants-print.js,
// pants-flat.js) by test/skin-print.test.js:
//   walk    a hyperbolic surface with pairs of pants. From the hexagon the point is thought to be in to the one that holds
//           it: over a seam it is mirrored (from a pair of pants' front to its back), over a cut it goes on in the hexagon
//           glued there, a mirror sends it back. Between the three lines of the seams a point is in the hexagon or beyond
//           one cut, so the seams come first, and no hexagon is come to twice. In the hexagon the Quotient is the fan (which
//           two of its rays the point lies between), a rigid surface's triangle cut along its lines of symmetry, or, at
//           Klein's shape and Bolza's, a triangle of the group there (the fold below)
//   fold    a flat or a round surface: the point is mirrored in the sides of the bigger group's piece until it lies in it,
//           and the count of mirrors says light or deep. On a flat surface whose slider has moved, the point is first
//           carried back to the shape the surface opened in
//   tube    ff, f∗, f×: half-strips along the waist
//   cells   the Pants on 2222, ∗2222 and 2∗22: the rectangle about the nearest feature
//
// A line is told by how far the place is from it, over how fast that changes from one pixel to the next. So an edge is
// one pixel soft at any zoom and however aslant the surface is seen. A line is as wide as the Pattern has it: a share of
// the plane's unit, and so many CSS pixels at most. Where pieces are smaller than a pixel their light is averaged.
//
//   skinPrint(model, kind, { cut, dark })  -> the rule as plain numbers, or null where the layer has none. `key` changes
//                                             with anything of it; `table` goes to the card as a block of uniforms,
//                                             WIDE entries of four numbers to a row
//   skinInk(rule, place, look, start)      -> [r, g, b, a], as the page keeps colours: what the shader answers, step for
//                                             step (skin-shaders.js). look: { dx, dy } how the place changes over one pixel
//                                             along the screen and up it, `px` pixels to a CSS pixel, `wide` how many times
//                                             a line's most. With no look: the piece's own colour, and no line. start: the
//                                             frame the place is told in (skinStart), home's own if none is given
//   skinStart(rule, M, c), skinParts(rule, mesh, home)   where a place's way begins, and a mesh in parts by it
//
// It imports no DOM and no GL.

import { I3, apply, mul, inv, flipOf } from './hyp.js';
import { det3, parseHexRgb, rgbToLin } from './gl-math.js';
import { geometry, acrossCut, inCollar } from './tree.js';
import { rigidTriangle, fanRays, TUBE, BOUND_RIB, BOUND_WMAX } from './subtiling.js';
import { kaleidoGroup } from './kaleido.js';
import { famousPlace } from './famous-shapes.js';
import { QUOTIENT_PALETTE } from './quotient-palette.js';
import { hasPants, pantsCutState, PANTS_CUTS } from './pants-cuts.js';
import { hasPantsFlat, flatCells, pantsCutNamesFlat } from './pants-flat.js';
import { PANTS_PALETTE, PANTS_INK, CUT_RIB, CUT_WMAX, MIRROR_RIB, MIRROR_WMAX } from './pants-look.js';
import { EDGE_RIB, EDGE_WMAX, pantsColouring, shapeKey } from './hyp-pieces.js';
import { stripHeight } from './collars-h.js';
import { modelOf as pillowOf, AREA } from './flat.js';
import { modelOfEuclid } from './euclid-model.js';
import { rimRgb } from './chain-gl-geom.js';
import { rimInk, themeOf } from './marks.js';
import { beyondInk, funnelInks } from './open-beyond.js';
import { whole } from './in-steps.js';

/** The rules by their numbers, as the shader has them. */
export const SKIN = Object.freeze({ walk: 1, fold: 2, tube: 3, cells: 4 });
/** How many entries, of four numbers each, a row of the table has; and how many rows the card holds: a block of uniforms is 16 KB at the least, everywhere. That is thirty pairs of pants, and the page's largest surface has 22. */
export const WIDE = 32, ROWS = 32;
/** How many steps a point may take to its hexagon, or into the bigger group's piece. */
export const STEPS = 48;
/** How long a frame's axes are, at most, that are put square again on the way (squared). */
const NEAR = 64;
/** What tells light from deep in a hexagon: the mirrors on the way and its own rays or lines; its front from its back; the bigger group's fold. */
export const BY = Object.freeze({ flips: 0, side: 1, fold: 2 });
/** What lies at an end of a hexagon: nothing (a point), another hexagon, a mirror, itself half a turn on, an open funnel, the end's own mirror image. */
export const END = Object.freeze({ none: 0, cut: 1, mirror: 2, cross: 3, open: 4, twin: 5 });
/** The looks of a line, and where the first row has them: half its width on the surface, its width on the screen at most, and its ink (0 the piece's own dark edge, 1 the cuts' ink, 2 a mirror's). */
export const LOOK = Object.freeze({ none: 0, edge: 1, seam: 2, mirror: 3, cut: 4 });
const LOOKS = [[EDGE_RIB, EDGE_WMAX, 0, 0], [BOUND_RIB, BOUND_WMAX, 0, 0], [MIRROR_RIB, MIRROR_WMAX, 2, 0], [CUT_RIB, CUT_WMAX, 1, 0]];
/**
 * Where the first row has the inks that are nobody's own, and the looks; and the second the ground of the Pattern's picture, the line round its disc, and what a tube has beyond its two funnels' strips (below its
 * waist, and above it). What lies beyond any other open funnel is told with that end of its hexagon, `end` from its first on. Those of the funnels are as the page keeps colours, and not as light.
 */
export const AT = Object.freeze({ ink: 24, mean: 25, mirrorInk: 26, looks: 27, ground: 14, rim: 15, beyond: 16, end: 6 });

// ---- the table

const J = (v) => [v[0], v[1], -v[2]];
const minus = (v) => [-v[0], -v[1], -v[2]];
/** A table of so many rows, and put(x, y, four numbers). */
function newTable(rows) {
  const exact = new Float64Array(4 * WIDE * rows);
  return { exact, rows, put(x, y, v) { exact.set(v, 4 * (WIDE * y + x)); } };
}
/** The first row: every pair of pants' light, deep and dark edge, the inks and the looks, as light. `used`: the hues that the rule shows. */
function putInks(t, palette, dark, used) {
  const edge = parseHexRgb(themeOf(dark).edge), mean = [0, 0, 0];
  palette.forEach(([light, deep], h) => {
    const L = parseHexRgb(light), D = parseHexRgb(deep);
    [L, D, rimRgb(D, edge)].forEach((rgb, k) => t.put(3 * h + k, 0, [...rgbToLin(rgb), 1]));
  });
  for (const h of used) for (const hex of palette[h]) rgbToLin(parseHexRgb(hex)).forEach((v, i) => { mean[i] += v / (2 * used.length); });
  t.put(AT.ink, 0, [...rgbToLin(parseHexRgb(PANTS_INK)), 1]);
  t.put(AT.mean, 0, [...mean, 1]);
  t.put(AT.mirrorInk, 0, [...rgbToLin(rimRgb(parseHexRgb(PANTS_INK), edge)), 1]);
  LOOKS.forEach((look, k) => t.put(AT.looks + 1 + k, 0, look));
  t.put(AT.ground, 1, [...rgbToLin(parseHexRgb(themeOf(dark).ground)), 1]);
  t.put(AT.rim, 1, [...rgbToLin(parseHexRgb(rimInk(dark))), 1]);
}
// pre: from the home frame to the frame the rule begins in (the root hexagon's; the shape a flat surface opened in); at: the
// pair of pants there, whether the view turns the pattern over, and how many mirrors the group has at a famous shape, into
// whose triangle pre2 leads from home. reach: how far a pair of pants goes from its middle.
const ruleOf = (kind, rule, kappa, { exact, rows }, more = {}) => ({ kind, rule, kappa, exact, table: Float32Array.from(exact), rows, width: WIDE, pre: I3, pre2: I3, at: [0, 0, 0], reach: 0, ...more });

// ---- walk: a hyperbolic surface with pairs of pants

/** One row a pair of pants: its three seams, its three ends, how each is glued, its rays or lines of symmetry. ink: what lies beyond an open funnel (open-beyond.js), by its cut */
function putHexagons(t, geo, { hue, by, seam, lines, strip, ink }) {
  const { st, hex, sides } = geo;
  hex.forEach((H, y) => {
    const r = 2 + y, put = (x, v) => t.put(x, r, v), len = [0, 0, 0];
    H.w.forEach((w, k) => put(k, [...J(w), seam]));
    st.pants[y].forEach((e, i) => {
      const end = H.end[i];
      if (e.c === undefined || end.kind !== 'cuff') return;
      const cut = st.cuts[e.c], L = cut.len;
      const kind = e.twin ? END.twin : cut.mir !== undefined ? (cut.open ? END.open : END.mirror) : cut.cross !== undefined ? END.cross : END.cut;
      const o = kind === END.cut ? acrossCut(sides, e.c, y, i) : { y, i };
      len[i] = L;
      // (the end's own frame, told by what a place's three coordinates in it are: along the cut, off it to the outside,
      // and up; and where the frame across stands along the cut)
      put(3 + i, [...J(minus(end.n)), kind]);
      // (nothing is glued to an open one, and what stands there instead is the colour of what lies beyond it)
      if (kind === END.open) { put(AT.end + i, [...ink(cut), 1]); return; }
      put(6 + i, [...J([end.K[0], end.K[3], end.K[6]]), 4 * o.y + o.i]);
      put(9 + i, [...J(minus(end.a)), kind === END.cut ? L / 2 + (cut.tw || 0) * L : 0]);
    });
    const inner = lines(H, geo.Ci[y], y);
    put(12, [...len, inner.rays.length]);
    put(13, [hue[y], by(y), inner.full ? 1 : 0, strip]);
    inner.rays.forEach((n, k) => put(14 + k, [...n, 0]));
  });
}
/** How far the hexagons go from their middles. */
const reachOf = (geo) => Math.acosh(Math.max(1, ...geo.hex.flatMap((H, y) => (H.flat ? [] : H.verts.map((v) => apply(geo.Ci[y], v)[2])))));
/** A line through a hexagon's middle by its direction there (in the coordinates Ci has the middle at the origin of): positive to the left of it. */
const rayAcross = (Ci, [x, y]) => [Ci[3] * x - Ci[0] * y, Ci[4] * x - Ci[1] * y, Ci[5] * x - Ci[2] * y];
const NO_LINES = () => ({ rays: [], full: false });
/** What the Pattern has beyond the open funnel of a cut, by day or by night. */
const inkBeyond = (model, dark) => { const inks = funnelInks(model); return (cut, above) => beyondInk(inks(cut, above), dark); };

function quotientWalk(model, dark) {
  const { st, geo } = model, P = st.pants.length, hue = pantsColouring(st, geo.sides, QUOTIENT_PALETTE.length), famous = famousPlace(model), tri = famous ? null : rigidTriangle(st, geo);
  // (a rigid surface's triangle is cut along the lines as near to one corner as to another of the same order: none, one or
  // three; elsewhere the fan. Each is told so that light has an even count of them behind it: subtiling.js, rigidPieces)
  const symmetry = () => {
    const W = tri.things, same = [[0, 1], [1, 2], [2, 0]].filter(([a, b]) => tri.orders[a] === tri.orders[b]);
    return { full: true, rays: same.map((pair) => {
      const [a, b] = same.length === 1 ? [pair[1], pair[0]] : pair; 
      const n = [W[b][0] - W[a][0], W[b][1] - W[a][1], W[b][2] - W[a][2]], k = 1 / Math.sqrt(n[0] * n[0] + n[1] * n[1] - n[2] * n[2]);
      return J([n[0] * k, n[1] * k, n[2] * k]);
    }) };
  };
  const lines = famous ? NO_LINES : tri ? symmetry : (H, Ci) => ({ full: false, rays: H.flat ? [] : fanRays(H, Ci).map((ray) => rayAcross(Ci, ray.dir)) });
  // (a pair of pants squeezed onto its waist, where it is the whole surface: 22f. Beyond the waist its half-strips)
  const cut = st.cuts[1], strip = P === 1 && geo.hex[0].flat && cut && cut.open ? Math.sinh(stripHeight(cut.len)) : 0;
  const t = newTable(2 + P);
  putInks(t, QUOTIENT_PALETTE, dark, [...new Set(hue.filter((_, y) => !geo.hex[y].flat || strip))]);
  putHexagons(t, geo, { hue, by: () => (famous ? BY.fold : BY.flips), seam: famous || strip ? LOOK.edge : LOOK.seam, lines, strip, ink: inkBeyond(model, dark) });
  const more = { at: [st.root, flipOf(st.view) < 0 ? 1 : 0, famous ? 3 : 0], reach: reachOf(geo) };
  if (famous) {
    famous.tri.normals.forEach((n, k) => t.put(k, 1, [...J(n), LOOK.edge]));
    more.pre2 = mul(inv(famous.F), mul(inv(geo.M[famous.root]), st.view));
  }
  return ruleOf('quotient', SKIN.walk, 1, t, more);
}

/** The Pants: the surface's own hexagons, or those of a ready-made cut, walked in the cut's own tree (pants-cuts.js) and not laid in the surface's. */
function pantsWalk(model, cut, dark) {
  const own = model.st, made = cut !== 'own' ? pantsCutState(model, cut) : null, st = made || own, geo = made ? geometry(made) : model.geo;
  const hue = pantsColouring(st, geo.sides, PANTS_PALETTE.length), t = newTable(2 + st.pants.length);
  putInks(t, PANTS_PALETTE, dark, [...new Set(hue)]);
  // (a front and a back in two tones, but where the back is the front in a mirror of the surface: pants-print.js, toned)
  putHexagons(t, geo, { hue, by: (y) => (!st.mirrorDouble && !inCollar(st.pants[y]) ? BY.side : -1), seam: st.mirrorDouble === 'poly' ? LOOK.mirror : LOOK.none, lines: NO_LINES, strip: 0, ink: inkBeyond(model, dark) });
  return ruleOf('pants', SKIN.walk, 1, t, { at: [st.root, 0, 0], reach: reachOf(geo), pre: made ? mul(inv(st.view), own.view) : I3 });
}

// ---- fold: a flat surface or a round one

/** The line of the flat piece's side from a to b, positive outside of it (`mid`: a point inside). */
function sideOf(a, b, mid) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, ny = (a[0] - b[0]) / l, c = -(nx * a[0] + ny * a[1]);
  return nx * mid[0] + ny * mid[1] + c > 0 ? [-nx, -ny, -c] : [nx, ny, c];
}
const middle = (poly) => poly[0].map((_, i) => poly.reduce((s, p) => s + p[i], 0) / poly.length);

function flatFold(model, dark) {
  const g = kaleidoGroup(model);
  if (!g) return null;
  const t = newTable(2), two = hasPantsFlat(model), mid = middle(g.poly), n = g.poly.length;
  putInks(t, QUOTIENT_PALETTE, dark, two ? [0, 1] : [0]);
  let count = 0;
  g.poly.forEach((a, k) => {
    const line = sideOf(a, g.poly[(k + 1) % n], mid);
    if (g.mirrors[k]) t.put(count++, 1, [...line, LOOK.edge]);
    else t.put(5, 1, [...line, LOOK.edge]);                            // (a frieze's strip ends there)
  });
  t.put(4, 1, [count, 0, count < n ? 1 : 0, 0]);
  putLattice(t, 6, g.v1, g.v2);
  const [a, b, c, d] = g.A, k = 1 / (a * d - b * c);
  if (two) { const [x, y, z] = bandsOf(model); t.put(8, 1, [x * a + y * c, x * b + y * d, z, 1]); }
  t.put(13, 1, g.A);                                                   // (and from there to the plane as it stands: a line is so wide on that)
  return ruleOf('quotient', SKIN.fold, 0, t, { pre: [d * k, -b * k, 0, -c * k, a * k, 0, 0, 0, 1], at: [0, flips(model), 0] });
}
/** Two translations v, w and their inverse, from the entry x of the second row on: with these a far place is brought near before it is folded. (A frieze has one.) */
function putLattice(t, x, v, w) {
  if (!w) { const q = v[0] * v[0] + v[1] * v[1]; t.put(x, 1, [v[0] / q, v[1] / q, 0, 0]); t.put(x + 1, 1, [v[0], v[1], 0, 0]); return; }
  const k = 1 / (v[0] * w[1] - v[1] * w[0]);
  t.put(x, 1, [w[1] * k, -w[0] * k, -v[1] * k, v[0] * k]);
  t.put(x + 1, 1, [v[0], v[1], w[0], w[1]]);
}
/** Of the three flat surfaces that a cut parts in two: which row of the plane a place is in, a whole number in the row's middle. The rows are the two pairs of pants in turn, and a cut runs half-way between two rows (pants-flat.js, flatPantsAt). */
function bandsOf(model) {
  if (!model.euclid) { const mo = pillowOf(model.st), o = mo.pts[model.st.pair[0]]; return [0, 1 / mo.h, -o[1] / mo.h]; }
  return [0, model.st.len / AREA, 0];
}
/** Does the view turn the pattern over? Every piece is then seen as its mirror image. */
const flips = (model) => (det3(model.st.view) < 0 ? 1 : 0);

function roundFold(model, dark) {
  const [A, B, C] = kaleidoGroup(model).tri, t = newTable(2), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  putInks(t, QUOTIENT_PALETTE, dark, [0]);
  // (one axis through the poles, ∗22m: a mirror every m-th of half a turn. The place is turned near by whole m-ths of a turn first: with m = 99 the mirrors alone would take a hundred steps)
  const flat = (p) => Math.abs(p[2]) < 1e-9, axis = Math.abs(A[0]) + Math.abs(A[1]) < 1e-9 && flat(B) && flat(C);
  const w = Math.atan2(B[0] * C[1] - B[1] * C[0], B[0] * C[0] + B[1] * C[1]), m = axis ? Math.round(Math.PI / w) : 0;
  const c = axis ? B[0] : 1, s = axis ? B[1] : 0, pre = [c, s, 0, -s, c, 0, 0, 0, 1], tri = [A, B, C].map((p) => apply(pre, p)), mid = middle(tri);
  tri.forEach((p, k) => {
    let n = cross(p, tri[(k + 1) % 3]);
    const l = Math.hypot(...n) * (n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] > 0 ? -1 : 1);
    n = n.map((v) => v / l);
    t.put(k, 1, [...n, LOOK.edge]);
  });
  t.put(4, 1, [3, m, 0, 0]);
  return ruleOf('quotient', SKIN.fold, -1, t, { pre, at: [0, flips(model), 0] });
}

// ---- tube and cells

function tubeRule(model, dark) {
  const st = model.st, len = st.cuts[1].len, kind = TUBE[st.elementary];
  if (!kind || !(len > 0)) return null;
  const t = newTable(2);
  putInks(t, QUOTIENT_PALETTE, dark, [0]);
  t.put(9, 1, [len, kind.cells, Math.sinh(stripHeight(len)), 0]);
  const ink = inkBeyond(model, dark);
  for (const above of [false, true]) t.put(AT.beyond + above, 1, [...ink(st.cuts[1], above), 1]);
  return ruleOf('quotient', SKIN.tube, 1, t, { at: [0, flipOf(st.view) < 0 ? 1 : 0, 0] });
}

/** The Pants on 2222, ∗2222 and 2∗22: the rectangles about every feature of one period (pants-flat.js, flatCells), and the period as two translations, the first along the cut. */
function cellsRule(model, cut, dark) {
  const cells = flatCells(model, cut), t = newTable(3);
  let sites, v1, v2;
  if (model.euclid) {
    const mo = modelOfEuclid(model.st);
    ({ v1, v2 } = mo);
    sites = mo.pointSites.map((s) => ({ cell: cells[s.f], x: s.x, y: s.y, m: turned(s) }));
  } else {
    ({ v1, v2 } = pillowOf(model.st));
    sites = cells.map((cell) => ({ cell, x: cell.c[0], y: cell.c[1], m: [1, 0, 0, 1] }));
  }
  putInks(t, PANTS_PALETTE, dark, [0, 1]);
  sites.forEach(({ cell, x, y, m }, k) => {
    const to = (p) => [m[0] * p[0] + m[1] * p[1], m[2] * p[0] + m[3] * p[1]];
    t.put(3 * k, 2, [x, y, cell.piece, cell.front]);
    t.put(3 * k + 1, 2, [...to(cell.e), ...to(cell.n)]);
    t.put(3 * k + 2, 2, [cell.he, cell.hn, cell.mirrors === 'axes' ? 1 : cell.mirrors === 'walls' ? 2 : 0, 0]);
  });
  const { e, n } = cells[0], along = (v) => v[0] * e[0] + v[1] * e[1], off = (v) => v[0] * n[0] + v[1] * n[1];
  let w = null, up = null;
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const v = [i * v1[0] + j * v2[0], i * v1[1] + j * v2[1]], a = along(v), o = off(v);
    if (Math.abs(o) < 1e-9 && a > 1e-9 && (!w || a < along(w))) w = v;
    if (o > 1e-9 && (!up || o < off(up) - 1e-9)) up = v;
  }
  t.put(10, 1, [sites.length, along(w), off(up), 0]);
  t.put(11, 1, [...w, ...up]);
  t.put(12, 1, [...e, ...n]);
  t.put(13, 1, [1, 0, 0, 1]);
  return ruleOf('pants', SKIN.cells, 0, t);
}
/** A site's frame, its directions alone (euclid-model.js): turned, and turned over where it is a mirror image. */
function turned({ ang = 0, flip }) { const c = Math.cos(ang), s = Math.sin(ang); return flip ? [c, s, s, -c] : [c, -s, s, c]; }

// ---- which rule

const KINDS = new Set(['quotient', 'pants']);
/** What a surface's shape is, whatever the view: with the pair of pants the picture stands on, for the home frame is its own. */
function shapeOf(model) {
  const st = model.st;
  if (model.kind === 'H') return `H:${shapeKey(st)}|${st.root}|${flipOf(st.view) < 0 ? 1 : 0}`;
  if (model.kind === 'S') return `S:${st.key}|${flips(model)}`;
  return `${model.euclid ? `E:${st.key}` : `P:${st.pair.join('')}:${st.other.join('')}`}:${st.len}:${st.tw || 0}|${flips(model)}`;
}
function made(model, kind, cut, dark) {
  if (kind === 'pants') {
    if (!hasPants(model)) return null;
    return hasPantsFlat(model) ? cellsRule(model, cut, dark) : pantsWalk(model, cut, dark);
  }
  if (model.kind === 'S') return roundFold(model, dark);
  if (model.kind === 'E') return model.euclid && model.st.rosette ? null : flatFold(model, dark);
  if (model.st.elementary) return tubeRule(model, dark);
  return model.st.pants && model.st.pants.length ? quotientWalk(model, dark) : null;
}

/**
 * The rule by which `kind` ('quotient' or 'pants'; `cut` the Pants' ready-made cut, `dark` the page's theme) colours a
 * point of the model's home frame. null where the layer has none: another print, a bad orbifold, a rosette, a surface
 * with no pairs of pants. What was made is kept with the model while its key stands.
 */
export function skinPrint(model, kind, { cut = 'own', dark = true } = {}) {
  if (!model || !model.st || !KINDS.has(kind) || !['H', 'E', 'S'].includes(model.kind) || (model.kind === 'H' && !model.geo)) return null;
  const names = hasPantsFlat(model) ? pantsCutNamesFlat(model) : PANTS_CUTS, way = kind === 'pants' && names.includes(cut) ? cut : 'own';
  const key = `${kind}|${way}|${dark ? 'd' : 'l'}|${shapeOf(model)}`;
  if (model._skin && model._skin.key === key) return model._skin.rule;
  let rule = null;
  try { rule = made(model, kind, way, !!dark); } catch { rule = null; }
  if (rule) rule.key = key;
  model._skin = { key, rule };
  return rule;
}
/** The rule that a surface was last asked for: the one it wears, where its print is a rule. */
export const wornRule = (model) => model?._skin?.rule ?? null;

// ---- where a place's way begins
//
// The card counts with 24 bits. A place D from the middle is a vector as long as cosh D, and to tell it from a line there
// loses the square of that: on ooo, whose far handles lie 6 from the middle of its disc, a fortieth of a unit, and the
// lines there were grain (22 Dec 2026, first try). So a place is handed on in the frame of the hexagon it lies in or near:
// a mesh goes to the card in parts, one for every hexagon it covers (skinParts), and what is worked out here, in doubles,
// is the way from the root to each of them.

const dot = (n, v) => n[0] * v[0] + n[1] * v[1] + n[2] * v[2];
/** A row of four from the table, as the shader reads it. (Here in doubles: `exact`.) */
const reader = (rule) => { const t = rule.exact; return (x, y) => { const o = 4 * (WIDE * y + x); return [t[o], t[o + 1], t[o + 2], t[o + 3]]; }; };
/** A place's vector brought onto the sheet itself: a mesh hands it on between its corners as a mix of theirs. */
export function onSheet(kappa, [x, y, z]) {
  const k = kappa > 0 ? 1 / Math.sqrt(Math.max(1e-12, z * z - x * x - y * y)) : kappa < 0 ? 1 / Math.hypot(x, y, z) : 1 / z;
  return [x * k, y * k, z * k];
}
/** The same for a place on the sheet that a motion has carried, by its first two numbers alone: far out the third is no longer than they are, to the last digit, and how far the vector is off the sheet cannot be told from it. */
const landedOn = (kappa, p) => (kappa > 0 ? [p[0], p[1], Math.hypot(1, p[0], p[1])] : onSheet(kappa, p));
/** The three axes of a frame, square to each other again: for a frame near the root, whose numbers are short. A step out over a cut and the next one back leave the difference of long ones in them. */
function squared([a, b, c]) {
  const by = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2], unit = (v) => { const k = 1 / Math.sqrt(Math.abs(by(v, v))); return v.map((x) => x * k); }, less = (v, u, k) => v.map((x, i) => x - k * u[i]);
  const w = unit(c), u = unit(less(a, w, -by(a, w)));
  return [u, unit(less(less(b, w, -by(b, w)), u, by(b, u))), w];
}
/** The vector of a place of a picture: Poincaré's disc, the plane, the sphere seen from its pole. */
export function liftOf(kappa, x, y) {
  if (kappa === 0) return [x, y, 1];
  const r = x * x + y * y, k = 1 / Math.max(1e-12, 1 - kappa * r);
  return [2 * x * k, 2 * y * k, (1 + kappa * r) * k];
}

// A place on its way is { p, v }: where it is, and the vectors that go with it, by the same motions (how it changes from
// pixel to pixel; or the three axes of the frame it came from).

/** Mirrored in the line n, which the place is s beyond. */
function turn(K, g, n, s) {
  const r = [n[0], n[1], -K * n[2]], by = (v, a) => [v[0] - a * r[0], v[1] - a * r[1], v[2] - a * r[2]];
  g.p = by(g.p, 2 * s); g.v = g.v.map((v) => by(v, 2 * dot(n, v)));
}
/** Into the piece between the first n lines of the second row: was the count of mirrors odd. */
function foldHome(T, K, g, n) {
  let odd = 0;
  for (let i = 0; i < STEPS; i++) {
    let far = 1e-6, k = -1;
    for (let j = 0; j < n; j++) { const s = dot(T(j, 1), g.p); if (s > far) { far = s; k = j; } }
    if (k < 0) break;
    turn(K, g, T(k, 1), far); odd ^= 1;
  }
  return odd;
}
/**
 * To the hexagon that holds the place: `at` is the pair of pants, whether it is the back, and whether the way turned the
 * plane over so far. Between the lines of the seams first; then over the one cut it may lie beyond. An open funnel's rim
 * ends the way.
 */
function walkHome(T, g, at) {
  for (let i = 0; i < STEPS; i++) {
    const r = 2 + at.y;
    let far = 1e-6, k = -1;
    for (let j = 0; j < 3; j++) { const s = dot(T(j, r), g.p); if (s > far) { far = s; k = j; } }
    if (k >= 0) { turn(1, g, T(k, r), far); at.back ^= 1; at.flip ^= 1; continue; }
    for (let j = 0; j < 3; j++) { const w = T(3 + j, r), s = dot(w, g.p); if (w[3] > 0.5 && s > far) { far = s; k = j; } }
    if (k < 0) return;
    const w = T(3 + k, r), kind = w[3];
    if (kind === END.open) return;
    if (kind === END.mirror) { turn(1, g, w, far); at.flip ^= 1; continue; }
    if (kind === END.twin) { const x = (v) => [-v[0], v[1], v[2]]; g.p = x(g.p); g.v = g.v.map(x); at.flip ^= 1; continue; }
    // (over the cut: the place in the end's own frame, slid by d along it to where the frame across begins, and that
    // frame's coordinates laid out in the hexagon across. On the back the twist runs the other way.)
    const h = T(6 + k, r), a = T(9 + k, r), cap = kind === END.cross, L = T(12, r)[k], u = cap ? L / 2 : a[3];
    const off = Math.sqrt(1 + far * far), along = Math.asinh(dot(h, g.p) / off), s = at.back ? -(along + u) : along - u, whole = cap ? 0 : Math.round(s / L), was = at.back;
    if (cap) at.back ^= 1; else { at.back = s - whole * L > 0 ? 1 : 0; at.flip ^= was ^ at.back; }
    const d = cap ? -L / 2 : was ? u + whole * L : -(u + whole * L), way = cap || was === at.back ? -1 : 1, ch = Math.cosh(d), sh = Math.sinh(d), to = way * (along + d);
    const into = Math.floor(h[3] + 0.5), y2 = Math.floor(into / 4), i2 = into - 4 * y2, H = T(6 + i2, 2 + y2), N = T(3 + i2, 2 + y2), Q = T(9 + i2, 2 + y2);
    const over = (c) => [way * (c[0] * ch + c[2] * sh), -c[1], c[0] * sh + c[2] * ch];
    const out = (c) => [H[0] * c[0] - N[0] * c[1] - Q[0] * c[2], H[1] * c[0] - N[1] * c[1] - Q[1] * c[2], -H[2] * c[0] + N[2] * c[1] + Q[2] * c[2]];
    g.v = g.v.map((v) => out(over([dot(h, v), -dot(w, v), dot(a, v)])));
    if (g.v.length > 2 && Math.abs(g.v[2][2]) < NEAR) g.v = squared(g.v);
    g.p = out([off * Math.sinh(to), far, off * Math.cosh(to)]);
    at.y = y2;
  }
}

/** The columns of a matrix, and a matrix of three columns. */
const colsOf = (M) => [[M[0], M[3], M[6]], [M[1], M[4], M[7]], [M[2], M[5], M[8]]], ofCols = ([a, b, c]) => [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
/**
 * Where the way of the places about c begins: c and M, which carries their vectors into the model's home frame, are told in
 * a frame of the caller's own (the disc of a mesh, a copy's, the picture's; home itself, where nothing is said).
 *   M    from the caller's frame to that of the piece where the way begins
 *   at   [pair of pants, turned over?, on the back? (and + 2: an odd count of the group's mirrors behind it), mirrors to fold by]
 *   R    from there into the group's own triangle, near it (Klein's shape and Bolza's)
 */
export function skinStart(rule, M = I3, c = [0, 0, 1]) {
  const T = reader(rule), K = rule.kappa, [y0, flip0, n] = rule.at, P = mul(rule.pre, M), at0 = onSheet(K, c), g = { p: landedOn(K, apply(P, at0)), v: colsOf(P) }, at = { y: y0, back: 0, flip: flip0 };
  if (rule.rule === SKIN.walk) {
    walkHome(T, g, at);
    const from = ofCols(g.v);
    if (!n) return { M: from, at: [at.y, at.flip, at.back, 0], R: I3 };
    const F = mul(rule.pre2, M), f = { p: landedOn(K, apply(F, at0)), v: colsOf(F) }, odd = foldHome(T, K, f, n);
    return { M: from, at: [at.y, at.flip, at.back + 2 * odd, n], R: mul(ofCols(f.v), inv(from)) };
  }
  if (rule.rule === SKIN.fold && K === 0) {
    const i = T(6, 1), v = T(7, 1), a = Math.round(i[0] * g.p[0] + i[1] * g.p[1]), b = Math.round(i[2] * g.p[0] + i[3] * g.p[1]);
    return { M: mul([1, 0, -a * v[0] - b * v[2], 0, 1, -a * v[1] - b * v[3], 0, 0, 1], P), at: [0, flip0, 0, 0], R: I3 };
  }
  return { M: P, at: [0, flip0, 0, 0], R: I3 };
}

/**
 * A printed mesh for the card: its places as vectors, in parts, each told in the frame its way begins in (skinStart), and
 * its triangles sorted by part. On a surface with pairs of pants a part is what lies in one hexagon; elsewhere the mesh is one.
 * uv: a place of the mesh's own picture to each corner; places, where the mesh has them: those places in full, in doubles (uv has 24 bits, and in a disc that is not enough from twelve on from its middle, which a
 * band with five corners has at short Lengths); home: from there to the model's home frame.
 *   -> { tri, places, parts: [{ first, count, start, from }] }: in a part the place of corner i is at 3 (from + i)
 * (A slider asks for it in every frame. So a part has places for its own corners alone, from the first to the last of them: on
 * ooo with three twists there are 18 parts, and 3.3 MB went to the card for a frame where 0.6 do.)
 * In steps (in-steps.js), and at once.
 */
export const skinParts = (rule, mesh, home = I3) => whole(partsInSteps(rule, mesh, home, function* () {}));
export function* partsInSteps(rule, { uv, tri, places: full }, home, rest) {
  const T = reader(rule), K = rule.kappa, n = uv.length / 2, at = full || new Float64Array(3 * n), parts = [], of = new Uint16Array(tri.length / 3);
  if (!full) for (let i = 0; i < n; i++) { const v = liftOf(K, uv[2 * i], uv[2 * i + 1]); at[3 * i] = v[0]; at[3 * i + 1] = v[1]; at[3 * i + 2] = v[2]; if (!(i & 255)) yield* rest(); }
  /** The lines a part's triangles lie within, three numbers to each. */
  const walls = (start) => { const r = 2 + start.at[0], out = []; for (let j = 0; j < 6; j++) { const w = T(j, r); if (j < 3 || (w[3] > 0.5 && w[3] !== END.open)) out.push(...mulRow(w, start.M)); } return out; };
  const newPart = (c) => { const start = skinStart(rule, home, onSheet(K, c)); parts.push({ start, walls: rule.rule === SKIN.walk ? walls(start) : [], count: 0, low: n, high: 0 }); return parts.length - 1; };
  const within = ({ walls: w }, x, y, z) => { for (let i = 0; i < w.length; i += 3) if (w[i] * x + w[i + 1] * y + w[i + 2] * z > 1e-9 * z) return false; return true; };
  let now = -1;
  for (let k = 0; k < of.length; k++) {
    const i = tri[3 * k], j = tri[3 * k + 1], l = tri[3 * k + 2], a = 3 * i, b = 3 * j, c = 3 * l, x = at[a] + at[b] + at[c], y = at[a + 1] + at[b + 1] + at[c + 1], z = at[a + 2] + at[b + 2] + at[c + 2];
    if (now < 0 || !within(parts[now], x, y, z)) { now = parts.findIndex((q) => within(q, x, y, z)); if (now < 0) now = newPart([x, y, z]); }
    const part = parts[now];
    of[k] = now; part.count += 3; part.low = Math.min(part.low, i, j, l); part.high = Math.max(part.high, i, j, l);
    if (!(k & 255)) yield* rest();
  }
  let first = 0, room = 0;
  for (const part of parts) {
    part.first = part.put = first; first += part.count;
    part.from = Math.max(0, room - part.low); room = part.from + part.high + 1;
  }
  const out = new tri.constructor(tri.length), places = new Float32Array(3 * room), told = new Uint8Array(room);
  for (let k = 0; k < tri.length; k++) {
    if (!(k & 1023)) yield* rest();
    const part = parts[of[(k / 3) | 0]], i = tri[k], o = part.from + i, M = part.start.M, x = at[3 * i], y = at[3 * i + 1], z = at[3 * i + 2];
    out[part.put++] = i;
    if (told[o]) continue;
    told[o] = 1;
    places[3 * o] = M[0] * x + M[1] * y + M[2] * z; places[3 * o + 1] = M[3] * x + M[4] * y + M[5] * z; places[3 * o + 2] = M[6] * x + M[7] * y + M[8] * z;
  }
  return { tri: out, places, parts: parts.map(({ first: f, count, start, from }) => ({ first: f, count, start, from })) };
}
/** A line told before the matrix M is applied. */
const mulRow = (w, M) => [w[0] * M[0] + w[1] * M[3] + w[2] * M[6], w[0] * M[1] + w[1] * M[4] + w[2] * M[7], w[0] * M[2] + w[1] * M[5] + w[2] * M[8]];

// ---- the colour of a point: the shader's twin (skin-shaders.js), one step here for one step there

const sat = (x) => Math.max(0, Math.min(1, x));
const ease = (a, b, x) => { const u = sat((x - a) / (b - a)); return u * u * (3 - 2 * u); };

export function skinInk(rule, place, look = null, start = (rule.start ??= skinStart(rule))) {
  const T = reader(rule), K = rule.kappa, { at: A } = start;
  const q = onSheet(K, apply(start.M, place)), qx = look ? apply(start.M, look.dx) : [0, 0, 0], qy = look ? apply(start.M, look.dy) : [0, 0, 0], px = look && look.px || 1, wide = look && look.wide || 1;
  let g = { p: q, v: [qx, qy] }, tone = 1, edge = 0, thin = 0, ink = 0, open = 1, hue = 0;
  // ---- a line
  /** How fast s, which is 0 on the line n, changes from pixel to pixel; and how fast across the line over the plane's unit (1 but on a stretched flat surface). */
  const slope = (n) => [dot(n, g.v[0]), dot(n, g.v[1])];
  const S = K === 0 ? T(13, 1) : null, plane = (v) => [S[0] * v[0] + S[1] * v[1], S[2] * v[0] + S[3] * v[1]], [ax, ay] = S ? plane(qx) : [0, 0], [bx, by] = S ? plane(qy) : [0, 0], D = ax * by - bx * ay;
  const unit = (s) => (D !== 0 ? Math.hypot(by * s[0] - ay * s[1], ax * s[1] - bx * s[0]) / Math.abs(D) : 1);
  /** Two pieces of the other tone meet at the line: their light is averaged over the pixel. */
  const meet = (n, s) => { if (look) tone *= sat((2 * Math.abs(s)) / Math.max(1e-12, Math.hypot(...slope(n)))); };
  /** The line drawn: how much of the pixel it covers. */
  const draw = (n, s, k) => {
    if (!look || k < 0.5) return;
    const [rib, most, which] = T(AT.looks + k, 0), f = slope(n), l = Math.max(1e-12, Math.hypot(...f)), h = Math.min((rib * unit(f)) / l, 0.5 * most * wide * px), c = sat(Math.min(2 * h, h - Math.abs(s) / l + 0.5));
    if (which < 0.5) edge = Math.max(edge, c); else if (which < 1.5) ink = Math.max(ink, c); else thin = Math.max(thin, c);
  };
  /** The print ends at the line n: beyond it is the ground, and of the lines only the one along it. */
  const end = (n, s, k) => {
    if (s > 0) edge = thin = ink = 0;
    open = look ? sat(0.5 - s / Math.max(1e-12, Math.hypot(...slope(n)))) : s > 0 ? 0 : 1;
    draw(n, s, k);
  };
  const fold = (n) => {
    if (foldHome(T, K, g, n)) tone = -tone;
    for (let j = 0; j < n; j++) { const m = T(j, 1), s = dot(m, g.p); meet(m, s); draw(m, s, m[3]); }
  };

  if (rule.rule === SKIN.walk) {
    const h = { y: A[0], back: A[2] & 1, flip: A[1] };
    walkHome(T, g, h);
    const r = 2 + h.y, m = T(13, r), n = T(12, r)[3], how = m[1];
    let rim = -1, past = -1e9;
    hue = Math.floor(m[0] + 0.5);
    if (how === BY.side ? h.back : how === BY.flips && h.flip) tone = -tone;
    for (let j = 0; j < 3; j++) { const w = T(j, r), s = dot(w, g.p); if (how === BY.side || how === BY.flips) meet(w, s); draw(w, s, w[3]); }
    for (let j = 0; j < 3; j++) {
      const w = T(3 + j, r), s = dot(w, g.p);
      if (w[3] > 0.5) draw(w, s, LOOK.cut);
      if (w[3] === END.open && s > past) { past = s; rim = j; }
    }
    if (m[2] > 0.5) for (let j = 0; j < n; j++) { const w = T(14 + j, r), s = dot(w, g.p); if (s < 0) tone = -tone; meet(w, s); draw(w, s, LOOK.edge); }
    else {
      for (let j = 0; j < n; j++) {
        const a = T(14 + j, r), b = T(14 + (j + 1 < n ? j + 1 : 0), r), s = dot(a, g.p), t = dot(b, g.p);
        if (s < 0 || t > 0) continue;
        if (j % 2 === 0) tone = -tone;
        meet(a, s); meet(b, t); draw(a, s, LOOK.edge); draw(b, t, LOOK.edge);
        break;
      }
    }
    if (rim >= 0) end(T(3 + rim, r), past - m[3], m[3] > 0 ? LOOK.none : LOOK.cut);
    if (A[3] > 0) { g = { p: apply(start.R, q), v: [apply(start.R, qx), apply(start.R, qy)] }; if (A[2] & 2) tone = -tone; fold(A[3]); }
  } else if (rule.rule === SKIN.fold) {
    if (A[1]) tone = -tone;
    const c = T(4, 1);
    if (K === 0) {
      // (brought near by whole translations, which turn nothing over)
      const i = T(6, 1), v = T(7, 1), a = Math.round(i[0] * g.p[0] + i[1] * g.p[1]), b = Math.round(i[2] * g.p[0] + i[3] * g.p[1]);
      g.p = [g.p[0] - a * v[0] - b * v[2], g.p[1] - a * v[1] - b * v[3], 1];
    } else if (c[1] > 0.5) {
      const w = (2 * Math.PI) / c[1], a = -w * Math.round(Math.atan2(g.p[1], g.p[0]) / w - 0.25), ca = Math.cos(a), sa = Math.sin(a), about = (v) => [ca * v[0] - sa * v[1], sa * v[0] + ca * v[1], v[2]];
      g = { p: about(g.p), v: g.v.map(about) };
    }
    fold(c[0]);
    if (c[2] > 0.5) { const w = T(5, 1); end(w, dot(w, g.p), w[3]); }
    const b = T(8, 1);
    if (b[3] > 0.5) {
      const v = b[0] * q[0] + b[1] * q[1] + b[2], row = Math.round(v);
      hue = Math.abs(row) % 2;
      g.v = [qx, qy];
      draw([b[0], b[1], 0], 0.5 - Math.abs(v - row), LOOK.cut);
    }
  } else if (rule.rule === SKIN.tube) {
    const [len, cells, top] = T(9, 1), { p } = g, c = len / cells, along = Math.asinh(p[0] / Math.sqrt(1 + p[1] * p[1])), j = Math.floor((along + len / 2) / c), a = j * c - len / 2;
    if ((Math.abs(j) % 2 === 1) !== (p[1] < 0) !== (A[1] === 1)) tone = -tone;
    for (let e = 0; e < 2; e++) { const n = [Math.cosh(a + e * c), 0, -Math.sinh(a + e * c)], s = dot(n, p); meet(n, s); draw(n, s, LOOK.edge); }
    meet([0, 1, 0], p[1]); draw([0, 1, 0], p[1], LOOK.cut);
    end([0, 1, 0], Math.abs(p[1]) - top, LOOK.none);
  } else {
    const [n, long, high] = T(10, 1), v = T(11, 1), f = T(12, 1);
    let best = 1e9, k = 0, u = 0, w = 0;
    for (let j = 0; j < n; j++) {
      const c = T(3 * j, 2), F = T(3 * j + 1, 2), h = T(3 * j + 2, 2);
      let x = g.p[0] - c[0], y = g.p[1] - c[1];
      const up = Math.round((x * f[2] + y * f[3]) / high);
      x -= up * v[2]; y -= up * v[3];
      const on = Math.round((x * f[0] + y * f[1]) / long);
      x -= on * v[0]; y -= on * v[1];
      const a = x * F[0] + y * F[1], b = x * F[2] + y * F[3], out = Math.max(Math.abs(a) / h[0], Math.abs(b) / h[1]);
      if (out < best) { best = out; k = j; u = a; w = b; }
    }
    const c = T(3 * k, 2), F = T(3 * k + 1, 2), h = T(3 * k + 2, 2), E = [F[0], F[1], 0], N = [F[2], F[3], 0];
    hue = Math.floor(c[2] + 0.5);
    if (c[3] !== 0) { if (u * w * c[3] < 0) tone = -tone; meet(E, u); meet(N, w); }
    if (h[2] > 1.5) draw(E, h[0] - Math.abs(u), LOOK.mirror); else if (h[2] > 0.5) { draw(E, u, LOOK.mirror); draw(N, w, LOOK.mirror); }
    draw(N, h[1] - Math.abs(w), LOOK.cut);
  }

  const L = T(3 * hue, 0), B = T(3 * hue + 1, 0), R = T(3 * hue + 2, 0), M = T(AT.mean, 0), I = T(AT.ink, 0), O = T(AT.mirrorInk, 0);
  // (a pixel that holds whole pairs of pants: all the pieces' light together)
  const len2 = (v) => v[0] * v[0] + v[1] * v[1] - K * v[2] * v[2], all = look ? ease(0.7, 2, Math.sqrt(Math.max(0, Math.max(len2(qx), len2(qy))))) : 0;
  const c = [0, 1, 2].map((i) => {
    let v = B[i] + (0.5 + 0.5 * tone) * (L[i] - B[i]);
    v += all * (M[i] - v);
    v += edge * (R[i] - v); v += thin * (O[i] - v); v += ink * (I[i] - v);
    return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  });
  return [...c, Math.max(open, edge, thin, ink)];
}
