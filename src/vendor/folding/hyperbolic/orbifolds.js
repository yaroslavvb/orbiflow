// orbifolds.js — the hyperbolic orbifolds of the page: each one is a kaleidoscope's cell T doubled along some of its
// sides. Pure: no DOM.
//
// As in The Folding's eight "hinge" groups (src/groupdata/hinge.js): the orbifold is two copies of T, front and back,
// joined along the GLUED sides of T and open along the others, which are its mirrors. Its group G is the subgroup of
// the kaleidoscope's group W made of the words with an even number of reflections in glued sides (index 2; W itself
// when no side is glued: a kaleidoscope, whose tile is its surface).
//
//   a corner of T between two glued sides, angle π/m       a cone point of order m
//   ... between two mirrors                                 a corner point of order m
//   ... between a glued side and a mirror (m even)          a corner point of order m / 2 (none when m = 2)
//   a corner of T at infinity (m = Infinity, the angle 0)   a cusp between two glued sides; else a corner of the
//                                                           mirror at infinity (kaleido.js: K.cusped)
//
// ORBIFOLDS: the definitions. buildOrbifold(def) -> O with the kaleidoscope K, placed for the page's view.
// defFor({ cones, corners }) -> the definition of any orbifold that is such a doubled cell: one of ORBIFOLDS where it
//                               is one of them, else made here (null where it is not such an orbifold)
//   O.inG(cell)         is the cell's element in G
//   O.features          per vertex of T: null | { kind: 'cone' | 'corner', order, label }
//   O.seedOf(preset)    the preset's seed, a point of T

import { makeKaleidoscope, trianglePolygon, lambertPolygon, tangentialPolygon, polygonVertices, incentre, middle } from './kaleido.js';
import { form, onSheet, footOn, meet } from './h2.js';

const DEG = Math.PI / 180;

/**
 * A preset names a point of T, the seed of its tile (the tile is the seed's Dirichlet cell):
 *   at: 'centre'              the incentre of a triangle, else the middle of T's largest disc
 *   at: ['side', i, f]        the point of side i at the fraction f of the way from vertex i to vertex i + 1
 *   at: ['mix', [w0, w1, …]]  the vertices of T weighed
 */
export const ORBIFOLDS = [
  {
    id: '237', label: '237', surface: 'sphere', shape: 'triangular pillow',
    topology: 'a sphere with cone points of order 2, 3, 7',
    polygon: () => trianglePolygon(7, 2, 3), glued: [1, 1, 1], turn: 196 * DEG,
    presets: [
      { name: 'Envelope', at: 'centre' },
      { name: 'Kite', at: ['side', 2, 0.5] },
      { name: 'Wedge', at: ['side', 0, 0.5] },
    ],
  },
  {
    id: '2223', label: '2223', surface: 'sphere', shape: 'pillow',
    topology: 'a sphere with cone points of order 2, 2, 2, 3',
    polygon: () => lambertPolygon(3), glued: [1, 1, 1, 1], turn: 45 * DEG,
    presets: [
      { name: 'Envelope', at: 'centre' },
      { name: 'Book', at: ['side', 0, 0.5] },
      { name: 'Hexagon', at: ['mix', [0.5, 0.2, 0.1, 0.2]] },
    ],
  },
  {
    id: '3*4', label: '3∗4', surface: 'disk', shape: 'cone pouch',
    topology: 'a punched sphere with a cone point of order 3; its rim is a mirror with a corner of order 4',
    // T: π/3 at vertex 0 (the cone point), π/2 at vertex 1, π/8 at vertex 2; the side opposite the cone point is the mirror
    polygon: () => trianglePolygon(3, 2, 8), glued: [1, 0, 1], turn: -112 * DEG,
    presets: [
      { name: 'Pouch', at: 'centre' },
      { name: 'Kite', at: ['side', 2, 0.55] },
      { name: 'Fan', at: ['side', 0, 0.55] },
    ],
  },
  {
    id: '*237', label: '∗237', surface: 'disk', shape: 'triangle',
    topology: 'a punched sphere; its rim is a mirror with corners of order 2, 3, 7',
    polygon: () => trianglePolygon(7, 2, 3), glued: [0, 0, 0], turn: 196 * DEG,
    presets: [{ name: 'Triangle', at: 'centre' }],
  },
];
export const BY_ID = new Map(ORBIFOLDS.map((d) => [d.id, d]));
export const DEFAULT_ID = '237';

// ---- any orbifold that is a kaleidoscope's cell doubled ------------------------------------------------------------
// A sphere with cone points is the cell with every side glued (a pillow: front and back). A kaleidoscope is the cell
// with no side glued. Between the two, a disc with cone points inside and one mirror round it is a doubled cell when
// it has a mirror line of its own through all its cone points: the line cuts it into two copies of the cell, front
// and back. Along the line lie the cone points, and at each end of it the mirror: at a corner of the mirror (its
// angle is halved, so the cell has π/2b there for a corner of the order b) or between two corners (a right angle).
// The corners off the line come in pairs, one on each copy. So, going round the cell:
//     the cone points a1 … ak,  the line's end Q,  the corners c1 … cj of one side,  the line's other end P
// with the sides  a1 … ak, ak Q and P a1  glued (they lie on the line) and the sides from Q through the c's to P the
// mirror. The orbifold is  a1 … ak ∗ [b] c1 … cj [b′] cj … c1  (b, b′: the corners on the line, where it ends on one).

const hyperbolicAngles = (orders) => orders.length >= 3 && orders.reduce((sum, m) => sum + 1 / m, 0) < orders.length - 2 - 1e-9;
const wholeOrders = (list) => Array.isArray(list) && list.every((m) => m === Infinity || (Number.isInteger(m) && m >= 2 && m <= 99));
/**
 * Orders written as a signature writes them: side by side, or between dots when one of them has two digits. A point
 * at infinity is `i` in an id (the letter the page types for it) and ∞ where it is read.
 */
const letter = (m) => (m === Infinity ? 'i' : String(m));
const written = (list) => (list.some((m) => m !== Infinity && m > 9) ? list.map(letter).join('.') : list.map(letter).join(''));
const read = (id) => id.replace('*', '∗').replace(/i/g, '∞');
const orderRead = (m) => (m === Infinity ? '∞' : String(m));
/** The points of a sphere in words: its cone points by their orders, and its cusps. */
function pointsRead(orders) {
  const cones = orders.filter((m) => m !== Infinity), cusps = orders.length - cones.length, parts = [];
  if (cones.length) parts.push(`${cones.length === 1 ? 'a cone point' : 'cone points'} of order ${cones.join(', ')}`);
  if (cusps) parts.push(cusps === 1 ? 'a cusp' : `${cusps} cusps`);
  return parts.join(' and ');
}

/**
 * The ways a ring of corners can lie about a mirror line: -> [{ q, p, side }] with q, p the orders of the cell's
 * corners at the line's two ends (2: the line ends between two corners; 2b: on a corner of the order b) and `side`
 * the corners of one side, from Q to P.
 */
export function axesOf(corners) {
  const m = corners.length, out = [], same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  if (m === 0) return [{ q: 2, p: 2, side: [] }];
  const rot = (r) => corners.slice(r).concat(corners.slice(0, r));
  for (let r = 0; r < m; r++) {
    const B = rot(r);
    // the line ends between two corners at both ends: B = side, then side backwards
    if (m % 2 === 0) { const h = m / 2, side = B.slice(0, h); if (same(B.slice(h), side.slice().reverse())) out.push({ q: 2, p: 2, side }); }
    // on the corner B[0], and between two corners at the other end
    if (m % 2 === 1) { const h = (m - 1) / 2, side = B.slice(1, 1 + h); if (same(B.slice(1 + h), side.slice().reverse())) out.push({ q: 2 * B[0], p: 2, side }); }
    // on the corner B[0] and on the corner opposite it
    if (m % 2 === 0) { const h = (m - 2) / 2, side = B.slice(1, 1 + h); if (same(B.slice(2 + h), side.slice().reverse())) out.push({ q: 2 * B[0], p: 2 * B[1 + h], side }); }
  }
  return out;
}

/** Are two rings of orders one ring, read from another place or the other way round? */
function sameRing(a, b) {
  const n = a.length;
  if (n !== b.length) return false;
  for (const B of [b, b.slice().reverse()]) for (let r = 0; r < n; r++) if (a.every((x, i) => x === B[(i + r) % n])) return true;
  return false;
}

/**
 * The farthest corner of a cell this module makes may be this far from the cell's middle (hyperbolic). A corner of a
 * high order is what lies far out: 2 3 m from m = 51, 2 2 2 m from m = 21, 2 2 2 2 m from m = 13.
 * Two things grow with it. The tile and its neighbours are found among the cells within three times that of the
 * middle, whose number grows like e to that power (2 3 60, at 2.77: thirty thousand cells, half a second). And the
 * search finds a cell by a product of reflections, as many as sixty of them round a far corner: from about 2.95 on
 * (2 2 2 30) the same cell found by two ways lies a millionth of its distance apart, the search takes it for two,
 * and the two for four. Up to 2.86 no cell was found twice; 2.6 leaves room.
 */
export const RHO_MOST = 2.6;
const reachOf = (orders) => {
  const N = tangentialPolygon(orders).normals;
  if (!orders.includes(Infinity)) return Math.max(...polygonVertices(N).map((v) => Math.acosh(Math.max(1, v[2]))));
  // (a corner at infinity is no point of the plane, and nothing is searched round it: the cells about it are found
  // by going round, each a step from the last. The guard is for the corners in the plane.)
  let far = 0;
  for (let i = 0; i < N.length; i++) if (orders[i] !== Infinity) far = Math.max(far, Math.acosh(Math.max(1, meet(N[(i + N.length - 1) % N.length], N[i])[2])));
  return far;
};

const made = new Map();
/**
 * The definition of the orbifold with the cone points `cones` (their orders) and, where `corners` is a list, one
 * mirror with those corners in their order round it. null where it is not a kaleidoscope's cell doubled, or not
 * hyperbolic. One of ORBIFOLDS where it is one of them (with its own tiles and its print).
 */
export function defFor({ cones = [], corners = null } = {}) {
  if (!wholeOrders(cones) || (corners !== null && !wholeOrders(corners))) return null;
  const id = written(cones) + (corners ? '*' + written(corners) : '');
  if (made.has(id)) return made.get(id);
  const keep = (def) => { made.set(id, def); return def; };
  const sorted = (list) => list.slice().sort((a, b) => (a === b ? 0 : a < b ? -1 : 1));
  // Three corners have one shape, and it goes round one of two ways: 2, 4, 6 counter-clockwise, or 6, 4, 2, which is
  // its mirror image. The page's figure goes round as the signature is written (figure.js: a ball's ends, a plate's
  // corners), and a sheet that is the figure's mirror image cannot start on it: no motion takes one to the other
  // (unfold.js, fit2). So 642 and ∗642 began with a fade of two shapes where 246 and ∗246 had a motion: his note of
  // Fri 11 Dec 2026, 20:54, on ∗642 unfolding, "The transition is clunky. I need smooth transitions for all
  // examples". round3: the three orders the way round the signature goes, from the least: in ascending order where
  // that is its way (and then the cell is as it always was), else the other two changed about.
  const round3 = (list) => { const o = sorted(list); return [0, 1, 2].some((r) => list.every((x, i) => x === o[(i + r) % 3])) ? o : [o[0], o[2], o[1]]; };
  const ascends = (list) => { const o = sorted(list), w = round3(list); return w.every((x, i) => x === o[i]); };
  let def = null;
  if (corners === null) {
    // a sphere with cone points: three have one shape (and the way round the signature goes)
    if (!hyperbolicAngles(cones)) return keep(null);
    const own = BY_ID.get(written(sorted(cones)));
    if (own && own.glued.every(Boolean) && (cones.length === 3 ? ascends(cones) : sameRing(cones, own.id.split('').map(Number)))) return keep(own);
    const orders = cones.length === 3 ? round3(cones) : cones.slice();
    if (!(reachOf(orders) <= RHO_MOST)) return keep(null);
    def = {
      id, label: read(id), surface: 'sphere', shape: orders.length === 3 ? 'triangular pillow' : 'pillow',
      topology: `a sphere with ${pointsRead(orders)}`,
      polygon: () => tangentialPolygon(orders), glued: orders.map(() => 1), turn: 0,
      presets: [{ name: 'Envelope', at: 'centre' }],
    };
  } else if (!cones.length) {
    if (!hyperbolicAngles(corners)) return keep(null);
    const own = corners.length === 3 && ascends(corners) ? BY_ID.get('*' + written(sorted(corners))) : null;
    if (own && own.glued.every((g) => !g)) return keep(own);
    const orders = corners.length === 3 ? round3(corners) : corners.slice();
    if (!(reachOf(orders) <= RHO_MOST)) return keep(null);
    def = {
      id, label: read(id), surface: 'disk', shape: orders.length === 3 ? 'triangle' : 'polygon',
      topology: `a punched sphere; its rim is a mirror with corners of order ${orders.map(orderRead).join(', ')}`,
      polygon: () => tangentialPolygon(orders), glued: orders.map(() => 0), turn: 0,
      presets: [{ name: 'Tile', at: 'centre' }],
    };
  } else {
    const own = BY_ID.get(id);
    if (own) return keep(own);
    for (const ax of axesOf(corners)) {
      const orders = [...cones, ax.q, ...ax.side, ax.p];
      if (!hyperbolicAngles(orders) || !(reachOf(orders) <= RHO_MOST)) continue;
      // sides: cone to cone and the last cone to Q are glued, Q through the side's corners to P the mirror, P to the first cone glued
      const glued = orders.map((_, i) => (i < cones.length || i === orders.length - 1 ? 1 : 0));
      def = {
        id, label: read(id), surface: 'disk', shape: cones.length === 1 ? 'cone pouch' : 'pouch',
        topology: `a punched sphere with ${pointsRead(cones)}; its rim is a mirror${corners.length ? ' with ' + (corners.length === 1 ? 'a corner' : 'corners') + ' of order ' + corners.map(orderRead).join(', ') : ''}`,
        polygon: () => tangentialPolygon(orders), glued, turn: 0,
        presets: [{ name: 'Pouch', at: 'centre' }],
      };
      break;
    }
  }
  return keep(def);
}

/**
 * The definition of the sphere with the cone points `cones` and SEVERAL mirrors, `mirrors`: each a ring of corners
 * (their orders, in their order round it; none: a mirror with no corner). null where it is not a kaleidoscope's
 * cell doubled, or not hyperbolic.
 *
 * It is one when every mirror has a line of its own symmetry (axesOf): a line through all the cone points and
 * across every mirror cuts the surface into two copies of the cell, front and back. Going round the cell:
 *     the first mirror's sides from one end Q of its line to the other, P;  a stretch of glued sides, with some of
 *     the cone points along it;  the next mirror's sides;  a stretch of glued sides;  …
 * A glued stretch between two mirrors is a seam from one to the other: ∗∗∗ is a right-angled hexagon whose sides
 * are by turns a mirror and a seam, the pair of pants cut along its three seams into two such hexagons. The cone
 * points all lie along the last stretch, after the last mirror: the order the page's ball has its ends in.
 */
export function defForMirrors({ cones = [], mirrors = [], walk = null } = {}) {
  if (!Array.isArray(mirrors) || mirrors.length < 2) return null;
  return defForRims({ cones, mirrors, walk });
}

/**
 * The same with FUNNELS among the rims (`funnels`: how many): the sphere with cone points, mirrors and funnels. A
 * funnel's waist is a closed geodesic, and what is left of the surface inside its waists (its convex core) is cut
 * by the line of symmetry as the surface with a mirror round each waist would be: so the cell is that surface's,
 * and the sides that would be those mirrors are OPEN (kaleido.js): no mirror stands in them, and beyond them the
 * surface runs on. fff is the right-angled hexagon whose sides are by turns a waist and a seam. One rim at least;
 * with one rim and no funnel it is defFor's.
 *   halves   how many HALF funnels the one mirror has (∗|∗|∗: 3): a funnel cut in half by the mirror, its half
 *            waist an open side from one stretch of mirror to the next, at right angles to both. Then no side is
 *            glued: a kaleidoscope's cell with open sides.
 *   walk     for each rim, the funnels first, whether its line of symmetry is walked from P to Q (a surface has one
 *            definition here: whoever asks for a walk asks for the same one every time)
 * null where the surface without its funnels has no area (ff, 22f: the waists are one line), or is not hyperbolic.
 */
export function defForRims({ cones = [], mirrors = [], funnels = 0, halves = 0, walk = null } = {}) {
  if (!wholeOrders(cones) || !Array.isArray(mirrors) || !mirrors.every(wholeOrders) || !Number.isInteger(funnels) || funnels < 0 || !Number.isInteger(halves) || halves < 0) return null;
  const k = mirrors.length + funnels;
  if (k < 1 || k > 12 || halves > 12) return null;
  const id = written(cones) + mirrors.map((c) => '*' + written(c)).join('') + 'f'.repeat(funnels) + '|'.repeat(halves);
  if (made.has(id)) return made.get(id);
  const keep = (def) => { made.set(id, def); return def; };
  const orders = [], glued = [], open = [];
  if (halves) {
    // one mirror with no corner, cut by its half funnels into as many stretches: by turns a stretch and a half waist
    if (mirrors.length !== 1 || mirrors[0].length || cones.length || funnels || halves < 3) return keep(null);
    for (let i = 0; i < halves; i++) { orders.push(2, 2); glued.push(0, 0); open.push(0, 1); }
  } else {
    // (the funnels first: where the page's figure has its waists, ahead of the mirrors)
    const rims = [...Array.from({ length: funnels }, () => ({ corners: [], open: 1 })), ...mirrors.map((c) => ({ corners: c, open: 0 }))];
    const axes = rims.map((r, i) => { const a = axesOf(r.corners)[0] || null; return a && walk && walk[i] ? { q: a.p, p: a.q, side: a.side.slice().reverse() } : a; });
    if (axes.some((a) => !a)) return keep(null);
    // (the cone points all along the stretch after the last rim. Going round the cell: the funnels, the mirrors, the
    //  cone points, which is the order the page's ball has its ends in (figure.js), so that the closed sheet can start
    //  on that ball: unfold-lead.js, necksPlan. Dealt one to a stretch they stood between the rims, and 2f∗ was the
    //  figure's mirror image, which no motion reaches.)
    const stretch = rims.map(() => []);
    stretch[k - 1].push(...cones);
    for (let i = 0; i < k; i++) {
      // (the side that leaves a corner: the rim's own from Q and from the corners of its side, glued from P and from a cone point)
      orders.push(axes[i].q); glued.push(0); open.push(rims[i].open);
      for (const c of axes[i].side) { orders.push(c); glued.push(0); open.push(rims[i].open); }
      orders.push(axes[i].p); glued.push(1); open.push(0);
      for (const m of stretch[i]) { orders.push(m); glued.push(1); open.push(0); }
    }
  }
  if (!hyperbolicAngles(orders) || !(reachOf(orders) <= RHO_MOST)) return keep(null);
  const corners = mirrors.reduce((n, c) => n + c.length, 0);
  const shape = halves ? 'polygon' : k === 1 ? (cones.length === 1 ? 'cone pouch' : 'pouch') : k === 2 ? 'sleeve' : k === 3 ? 'pair of pants' : 'pouch with ' + k + ' mouths';
  const rimsRead = [mirrors.length ? (mirrors.length === 1 ? 'a mirror' : mirrors.length + ' mirrors') : '', funnels ? (funnels === 1 ? 'a funnel' : funnels + ' funnels') : ''].filter(Boolean).join(' and ');
  return keep({
    id, label: read(id).replace(/\*/g, '∗'), surface: halves ? 'disk' : 'sphere with ' + k + (k === 1 ? ' hole' : ' holes'), shape,
    topology: halves ? `a punched sphere; its rim is a mirror cut by ${halves} half funnels`
      : `a sphere punched ${k === 1 ? 'once' : k + ' times'}${cones.length ? ' with ' + pointsRead(cones) : ''}; round its holes ${rimsRead}${corners ? ', with ' + (corners === 1 ? 'a corner' : corners + ' corners') + ' in all' : ''}`,
    polygon: () => ({ ...tangentialPolygon(orders), open: open.map(Boolean) }), glued, open: open.map(Boolean), turn: 0,
    presets: [{ name: 'Seams', at: 'centre' }],
  });
}

const built = new Map();
/** The orbifold of a definition (or of its id), with its kaleidoscope; cached. */
export function buildOrbifold(defOrId) {
  const def = typeof defOrId === 'string' ? BY_ID.get(defOrId) : defOrId;
  if (!def) throw new Error('no such orbifold: ' + defOrId);
  if (built.has(def.id)) return built.get(def.id);
  const poly = def.polygon(), k = poly.normals.length, glued = def.glued.map((g) => !!g);
  if (glued.length !== k) throw new Error(`${def.id}: glued must name every side`);
  // (a polygon that comes with its incircle, tangentialPolygon's, has the circle's middle at the origin: it stays the
  // kaleidoscope's middle, exactly, and the seed of the tile in the middle stands on it. Round such a seed the tile's
  // flaps meet point on point; a seed a millionth off would leave edges a millionth long between them)
  const round = Number.isFinite(poly.inradius), opens = glued.map((_, i) => !!(poly.open && poly.open[i]));
  for (let i = 0; i < k; i++) if (opens[i] && glued[i]) throw new Error(`${def.id}: a side is glued or open, not both`);
  const K = makeKaleidoscope(poly, { turn: def.turn || 0, tight: round, centre: (normals, verts) => incentre(normals) || (round ? [0, 0, 1] : middle(verts)) });
  // the kaleidoscope's own middle: K.inCentre for a polygon without an incentre
  const features = [];
  for (let i = 0; i < k; i++) {
    const a = glued[(i + k - 1) % k], b = glued[i], m = poly.orders[i];
    // (m = Infinity, a corner of T at infinity: a cusp between two glued sides, else a corner of the mirror at
    // infinity. `ideal` says so; the order stays Infinity, and half of it is Infinity)
    // (an open side, a funnel's waist, meets its neighbours at right angles, and its ends are no points of the surface's own)
    if (opens[(i + k - 1) % k] || opens[i]) features.push(null);
    else if (m === Infinity) features.push({ kind: a && b ? 'cone' : 'corner', order: Infinity, label: a && b ? '∞' : '∗∞', ideal: true });
    else if (a && b) features.push({ kind: 'cone', order: m, label: String(m) });
    else if (!a && !b) features.push({ kind: 'corner', order: m, label: '∗' + m });
    else {
      if (m % 2) throw new Error(`${def.id}: a glued side and a mirror meet at the odd corner ${m}`);
      features.push(m > 2 ? { kind: 'corner', order: m / 2, label: '∗' + m / 2 } : null);
    }
  }
  const anyGlued = glued.some(Boolean);
  const O = {
    ...def, K, glued, opens, opened: opens.some(Boolean), features, kaleidoscope: !anyGlued,
    /** area of the orbifold = of a tile (with funnels: of what is left of it inside their waists) */
    area: K.area * (anyGlued ? 2 : 1),
    /** Is the element of this cell (its word) in G: an even number of glued letters. */
    inG(cell) { let p = 0; for (const s of cell.word) if (glued[s]) p ^= 1; return p === 0; },
    seedOf(preset) {
      const at = preset && preset.at ? preset.at : 'centre';
      if (at === 'centre') return K.k === 3 || round ? [0, 0, 1] : K.inCentre.slice();
      if (at[0] === 'side') {
        const i = at[1], f = at[2], p = K.verts[i], q = K.verts[(i + 1) % k];
        return footOn(K.normals[i], onSheet([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1]), p[2] + f * (q[2] - p[2])]));
      }
      if (at[0] === 'mix') {
        const s = [0, 0, 0];
        at[1].forEach((w, i) => { s[0] += w * K.verts[i][0]; s[1] += w * K.verts[i][1]; s[2] += w * K.verts[i][2]; });
        return onSheet(s);
      }
      throw new Error('preset: ' + JSON.stringify(at));
    },
  };
  // a seed must keep clear of the mirrors of G and of its cone points (there it has a stabiliser)
  O.clearance = (p) => {
    let d = Infinity;
    for (let i = 0; i < k; i++) if (!glued[i]) d = Math.min(d, Math.asinh(form(p, K.normals[i])));
    for (let i = 0; i < k; i++) if (features[i] && features[i].kind === 'cone' && !features[i].ideal) d = Math.min(d, Math.acosh(Math.max(1, -form(p, K.verts[i]))));
    return d;
  };
  built.set(def.id, O);
  return O;
}
