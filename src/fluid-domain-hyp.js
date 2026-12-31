// fluid-domain-hyp.js — a hyperbolic surface's own piece: the walls to the copies of one point of its middle pair of pants,
// found by a walk over the tiles and closed under products; and the piece of a tube (ff, f∗, f×).

import { FLIP_X, FLIP_Y, ORIGIN, unitPt, mul, mulInto, apply, inv, invInto, det, toOrigin, tidy, tidyInto, tidyDistantInto, tx } from './hyp.js';
import { geometry, areaOf, mirrorsIn, inCollar, cusped, star238cWallSwapsFromMats } from './tree.js';
import { knownWithin } from './tile-set.js';
import { shapeNow } from './slide-map.js';
import { scrollIsometry } from './scroll-frame.js';
import { SYM_INKS, inkBasis } from './color-sym.js';
import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { Seen, acquireSeen, releaseSeen, acquireTileSet, releaseTileSet } from './fluid-domain-seen.js';
import { Z_FAR, o21Err, clipKleinDomain, wallOwners, isCompactExactArea, collectPolyWalls, polyMaxRadii, polyBoundingBox, gridRadius } from './fluid-domain-poly.js';
import { tightenCuspedCoreBox, extractDomainCusps, nearestCusps } from './fluid-domain-cusps.js';

/** How far out the tiles are walked, in turn, until the piece is found. */
const REACHES = [5.4, 6.8, 8.2];
/** And how far for a closed surface whose piece is not whole by then: seven handles have walls to copies 9.9 away, a ring with four corners on each of its edges to 13.9. */
const FAR_REACHES = [9.4, 10.6, 11.8, 13, 14];
/** The grid's box about a piece that a closed figure wears: closer than about the surface's own (polyBoundingBox), for each cell beside the piece makes those on it wider. A step reads over a wall within that, and the piece's far tips lie in it whole. */
const CLOSE = Object.freeze({ beside: 0.03, least: 0.01 });
const NUDGE_X = 0.137;
const NUDGE_Y = 0.059;
const NUDGE_FLAT_Y = 0.15;

/**
 * The piece of a hyperbolic surface, in the frame with the piece's own point at the origin; null where it has none.
 * `frame`: a print's own point and axes (fluid-domain.js, scrollLayoutDomain). `about`: another middle than its own, the motion that takes the hexagon of its home pair of pants there (fluid-domain.js, pieceAbout).
 */
export function hyperbolicDomain(model, key, frame, about = null) {
  const st = model.st;
  const geo = model.geo || geometry(st);
  if (st.elementary) return tubeDomain(st, key);
  if (!st.pants || !st.pants.length) return null;

  const measure = areasOf(st), fits = measure.compact && mayFit(st), domPants = homeOfPiece(st, geo, measure);
  let p0 = ownPoint(geo.hex[domPants]);
  // (a print's frame may stand five units off after a cut, and more. It is a motion to its last digits as it is made, and tidy left 1e-9 for 1e-12 there: its far walls were a tenth of a unit and more beside their places)
  const C0 = about ?? (frame ? mul(scrollIsometry(frame), toOrigin(p0)) : toOrigin(p0));
  const C0inv = inv(C0);
  if (frame || about) p0 = apply(C0inv, ORIGIN);

  let { els, poly } = findPiece(st, geo, domPants, C0, C0inv, measure), walls = collectPolyWalls(els, poly, false);
  // (a polygon that was left with a side open may be whole by its walls all the same, for each brings its partner along: that piece stays as it is)
  const isAll = (p) => !!p && isCompactExactArea(p, measure.bend);
  if (fits && !isAll(poly) && !(walls && isAll(clipKleinDomain(walls)))) {
    const whole = wholePiece(st, geo, domPants, C0, C0inv, measure, poly), all = whole && collectPolyWalls(whole.els, whole.poly, false, FAR_KEPT);
    // (with more walls than the card's block holds it is no use, and the open piece is better than none)
    if (all) { ({ els, poly } = whole); walls = all; }
  }
  if (!walls) return null;

  const { bend, ownArea } = measure;
  const [rMaxKlein, rMaxP] = polyMaxRadii(poly);
  const hasIdeal = rimOf(poly).edges > 0 || rMaxKlein > 0.9985;
  const rBox = hasIdeal ? 0.97 : gridRadius(rMaxP);
  const area = (st.F || 0) > 0 || !(bend > 0.2) ? Math.max(2.5, bend) : bend;
  const splatRadius = brushRadius(rMaxP, walls.length, area);
  const { domCenter, domHalf } = polyBoundingBox(poly, rBox, 0.98, about ? CLOSE : undefined);
  const areaFinal = ownArea === null ? area : ownArea;
  const inradius = hasIdeal ? 0 : smallTileInradius(rMaxP, areaFinal);

  const domain = {
    kind: 'H',
    key,
    geo,
    shape: shapeNow(geo),
    domPants,
    p0,
    C0,
    C0inv,
    walls,
    rMaxP,
    rBox,
    domCenter,
    domHalf,
    hasIdeal,
    hasFunnel: (st.F || 0) > 0 || (st.halfFunnels || 0) > 0,
    cusps: [],
    splatRadius,
    area: areaFinal,
    bend,
    ...(inradius > 0 ? { _inradius: inradius } : null),
    // (22f is all funnel: the repeat along its one closed line, as this piece has it. A tube's piece has it as `len`: fluid-ring-round.js, waistOf)
    ...(bend < 1e-9 ? { waist: Object.values(st.cuts)[0].len } : null),
  };

  if (cusped(st)) {
    domain.allCusps = extractDomainCusps(st, geo, domPants, C0, domain);
    domain.cusps = nearestCusps(domain.allCusps);
    if (domain.cusps.length > 0 && poly && poly.P && poly.P.length >= 3) tightenCuspedCoreBox(domain, poly, about ? CLOSE : undefined);
  }

  if (st.colorSym === 'star238c' && walls.length === 3) {
    const wallSwaps = star238cWallSwapsFromMats(walls.map((w) => w.g));
    for (let i = 0; i < 3; i++) walls[i].colorSwap = wallSwaps[i];
    // (the three inks the swaps permute, and the matrices by which the fluid's shaders permute them: color-sym.js)
    domain.colorSym = { mode: 1, name: 'star238c', wallSwaps, inks: SYM_INKS, basis: inkBasis(SYM_INKS) };
  }

  return domain;
}

/** A brush for a piece: by its area, held narrower where the piece reaches far out or has many walls. */
const brushRadius = (rMaxP, wallCount, area) =>
  Math.max(0.075, Math.min((rMaxP > 0.70 || wallCount >= 16) ? 0.15 : 0.22, 0.115 * Math.sqrt(area / Math.PI)));

/** The radius that a small compact tile holds a brush to (viewSplatRadius); undefined for the others. */
function smallTileInradius(rMaxP, area) {
  // Area-equivalent fundamental tile radius (invariant to eccentric Dirichlet seed placement near a single mirror,
  // e.g. 4*3 where min wall distance is 0.0525 even though area=0.524 is 7x larger than *237).
  const rEqInrad = area > 1e-4 ? 2 * Math.asinh(Math.sqrt(area / (4 * Math.PI))) : rMaxP;
  return rMaxP > 0.05 && rMaxP < 0.45 ? Math.min(rMaxP, rEqInrad * Math.min(1, rEqInrad / 0.26)) : undefined;
}

/** Elementary hyperbolic cylinders / tubes (ff, f*, fx) */
function tubeDomain(st, key) {
  const elem = st.elementary;
  const L = st.cuts[1].len;
  const p0 = elem === 'ff' ? ORIGIN.slice() : unitPt([0, Math.sinh(0.27), Math.cosh(0.27)]);
  const C0 = toOrigin(p0);
  const C0inv = inv(C0);
  const els = [];
  const seen = new Seen(2e-3);
  seen.add([0, 0, 1], false);
  const takeElem = (G) => {
    // (a far one is kept as it is made, and so is its wall below: it is right to its last digits. Until Wed 30 Dec 2026 both were made neat, which far out costs the last seven of them, and twice over more: past a Length of 6.3 the way back
    // over a wall of f∗ ended up to five thousandths beside the way there, and at some Lengths no colour fitted)
    const made = mul(mul(C0, G), C0inv), g = made[8] < FAR_KEPT ? tidy(made) : made;
    const w = [g[2], g[5], g[8]];
    if (!(w[2] > 1 + 1e-6) || !(w[2] <= Z_FAR) || !Number.isFinite(w[0] + w[1] + w[2])) return;
    const flip = det(g) < 0;
    if (!seen.add(w, flip)) return;
    els.push({ g, w, flip, hops: 0, err: o21Err(g) });
  };
  const span = 6;
  for (let k = -span; k <= span; k++) {
    if (elem === 'ff') {
      if (k !== 0) takeElem(tx(k * L));
    } else if (elem === 'f*') {
      if (k !== 0) takeElem(tx(k * L));
      takeElem(mul(tx(k * L), FLIP_Y));
    } else if (k !== 0) {
      takeElem(k % 2 !== 0 ? mul(tx((k * L) / 2), FLIP_Y) : tx((k * L) / 2));
    }
  }
  const poly = clipKleinDomain(els);
  const walls = collectPolyWalls(els, poly, true, FAR_KEPT);
  if (!walls) return null;

  let rMaxP = polyMaxRadii(poly)[1];
  if (!(rMaxP > 0)) {
    const wZ0 = walls[0].w[2];
    const waistP = wZ0 > 1.0001 ? Math.sqrt(Math.max(0, (wZ0 - 1) / (wZ0 + 1))) : 0.72;
    rMaxP = Math.max(0.65, Math.min(0.92, waistP));
  }
  const { domCenter, domHalf } = polyBoundingBox(poly, 0.97, 0.88);
  return {
    kind: 'H', key, domPants: 0, len: L, p0, C0, C0inv, walls, rMaxP, rBox: 0.97,
    domCenter, domHalf, hasIdeal: true, hasFunnel: true, cusps: [],
    splatRadius: brushRadius(rMaxP, walls.length, 2.5),
  };
}

// ---- the piece's own point

/** For every pair of pants, the pairs joined along their cuts: how many cuts away its farthest pair is (`far`), and the cone points, all together (`cones`). */
function pantsReach(st) {
  const n = st.pants.length, at = new Map(), far = new Array(n).fill(0), cones = new Array(n).fill(0);
  st.pants.forEach((pp, y) => { for (const e of pp) if (e && e.c !== undefined) { if (!at.has(e.c)) at.set(e.c, new Set()); at.get(e.c).add(y); } });
  const next = st.pants.map((pp, y) => { const r = new Set(); for (const e of pp) if (e && e.c !== undefined) for (const z of at.get(e.c)) if (z !== y) r.add(z); return [...r]; });
  for (let y = 0; y < n; y++) {
    const d = new Array(n).fill(-1); d[y] = 0;
    const todo = [y];
    for (let i = 0; i < todo.length; i++) for (const z of next[todo[i]]) if (d[z] < 0) { d[z] = d[todo[i]] + 1; todo.push(z); }
    far[y] = Math.max(...d);
    st.pants.forEach((pp, z) => { for (const e of pp) if (e && e.f !== undefined && !e.twin) cones[y] += d[z]; });
  }
  return { far, cones };
}

/** −2π times the Euler characteristic of six handles and a hair more, and of nine and a turn less. */
const SIX_HANDLES = 2 * Math.PI * 10 + 1e-6, NINE_HANDLES = 2 * Math.PI * 15 + 1e-6;

/**
 * The pair of pants that the piece is laid round: the middle of the surface, whose farthest pair is as near as can be. Of two such it is the first; `large`: the one
 * on whose side the picture opens (tree.js, centreView), nearer to the cone points, or where there are none the last, the root of the tree. Round the other one half
 * of the jets of seven handles were stand-ins (jets.js) in the upper half of the picture, and oooooo9 opened with none in sight. It goes by the pairs of pants alone,
 * so that no slider and no hand moves it. It is asked only between six handles and nine, where there is a handle, a cross-cap or a mirror: none of those with two
 * middles had a whole piece until Fri 25 Dec 2026, and on the others the offsets of a link hang on where the piece stands. (From nine handles on the card's block does
 * not hold the whole piece, and all is as it was.)
 */
function homePants(st, geo, large) {
  if (st.mirrorDouble === 'cone-crown') {
    const topIdx = st.pants.findIndex((pp) => pp[1].twin);
    if (topIdx >= 0 && !geo.hex[topIdx].flat) return topIdx;
  }
  // Pick the non-flat, non-collar pants with minimum max-cut eccentricity to minimize rim distortion.
  const { far, cones } = pantsReach(st);
  let home = -1;
  for (let y = 0; y < geo.hex.length; y++) {
    if (geo.hex[y].flat || inCollar(st.pants[y])) continue;
    if (home < 0 || far[y] < far[home] || (large && far[y] === far[home] && cones[y] <= cones[home])) home = y;
  }
  if (home < 0) home = geo.hex.findIndex((_, y) => !inCollar(st.pants[y]));
  if (home < 0) home = geo.hex.findIndex((h) => !h.flat);
  return home < 0 ? 0 : home;
}

/** That pair, by its number. */
export function homeOfPiece(st, geo, { compact, bend } = areasOf(st)) {
  return homePants(st, geo, compact && mayFit(st) && bend > SIX_HANDLES && bend < NINE_HANDLES && !!(st.H || st.X || st.B));
}

/** The point the piece is laid round: inside the hexagon `H`, strictly off all symmetry axes and fixed points. */
function ownPoint(H) {
  const c = H.centre;
  const v0 = H.verts[0];
  if (H.flat) {
    return unitPt([
      c[0] + NUDGE_X * (v0[0] - c[0]),
      c[1] + NUDGE_FLAT_Y,
      c[2] + NUDGE_X * (v0[2] - c[2]),
    ]);
  }
  const v1 = H.verts[Math.floor(H.verts.length / 2)];
  return unitPt([
    c[0] + NUDGE_X * (v0[0] - c[0]) + NUDGE_Y * (v1[0] - c[0]),
    c[1] + NUDGE_X * (v0[1] - c[1]) + NUDGE_Y * (v1[1] - c[1]),
    c[2] + NUDGE_X * (v0[2] - c[2]) + NUDGE_Y * (v1[2] - c[2]),
  ]);
}

/**
 * What the walk is measured against. `bend`: −2π times the surface's Euler characteristic, which it has with funnels too
 * (kernelDomainH counts copies by it); `ownArea`: the surface's own area, where it has one (a funnel has none, and the
 * fluid's piece of it is cut off), else null; `compact`: no cusp and no funnel.
 */
function areasOf(st) {
  const bend = areaOf(st.orders, st.H || 0, mirrorsIn(st), st.X || 0, st.halfFunnels || 0);
  return {
    bend,
    ownArea: (st.F || 0) > 0 || (st.halfFunnels || 0) > 0 || !(bend > 0) ? null : bend,
    compact: !cusped(st) && !(st.F > 0) && !(st.halfFunnels > 0),
  };
}

// ---- the walk

// Reusable flat BFS buffers & scratch matrices for buildFluidDomain (zero per-tile allocations)
let _bfsCap = 4096;
let _bfsY = new Int32Array(_bfsCap);
let _bfsPar = new Uint8Array(_bfsCap);
let _bfsFlip = new Uint8Array(_bfsCap);
let _bfsM = new Float64Array(_bfsCap * 9);
function ensureBfsCap(need) {
  if (need <= _bfsCap) return;
  let cap = _bfsCap;
  while (cap < need) cap <<= 1;
  const nY = new Int32Array(cap), nP = new Uint8Array(cap), nF = new Uint8Array(cap), nM = new Float64Array(cap * 9);
  nY.set(_bfsY); nP.set(_bfsPar); nF.set(_bfsFlip); nM.set(_bfsM);
  _bfsCap = cap; _bfsY = nY; _bfsPar = nP; _bfsFlip = nF; _bfsM = nM;
}
const _mTmp = new Float64Array(9);
const _gTmp = new Float64Array(9);
const _g1Tmp = new Float64Array(9);
const _gTidy = new Float64Array(9);
const _v3 = new Float64Array(3);

/**
 * The elements across whose walls the piece is cut, and the polygon they leave: { els, poly }. The walk goes out by
 * REACHES until the polygon is the whole piece. It stands directly on domPants with p0 at ORIGIN, so the piece is
 * bit-independent of st.view/st.root: geo.hex and geo.nb are intrinsic.
 */
function findPiece(st, geo, domPants, C0, C0inv, measure) {
  const seen = acquireSeen(2e-3, 1024);
  const tileSeen = acquireTileSet();
  const found = createElements(seen);
  let poly = null;
  try {
    seen.addXYZ(0, 0, 1, false);
    const walk = { geo, tileSeen, domPants, C0, startC: apply(C0, geo.hex[domPants].centre), ...computeNbCentres(geo) };
    const closedPairs = new Set();
    const home = createHomeTile(st, domPants, C0, C0inv, found);
    let prevSig = null;

    for (let rIdx = 0; rIdx < REACHES.length; rIdx++) {
      const reach = REACHES[rIdx];
      startWalk(walk);
      if (rIdx === 0 && home.topFlip) home.take(_bfsM, 0, 0, 0);
      walkTiles(walk, Math.cosh(reach), home.take);

      const closed = found.els.length ? closeUnderProducts(found, poly, closedPairs, measure) : { poly, exact: false };
      poly = closed.poly;
      if (!closed.exact && (found.grown() || !poly)) poly = found.clip();
      if (!poly) continue;
      if (closed.exact) break;
      const sig = wallOwners(poly).sort((a, b) => a - b).join(',');
      if (isWhole(st, poly, measure, reach, prevSig !== null && sig === prevSig)) break;
      prevSig = sig;
    }
  } finally {
    releaseSeen(seen);
    releaseTileSet(tileSeen);
  }
  return { els: found.els, poly };
}

/**
 * Whether the card's block may hold the whole piece of a closed surface. Euler's count gives that 12 walls for a handle, 6 for a cross-cap, 4 for a cone point
 * and 3 for one of order 2, 5 for a mirror and 1 for a corner of it, less 6: so many without a mirror, and with one up to ten fewer. (Nine handles have 102.)
 */
const mayFit = ({ H, X, B, corners, orders }) => 12 * (H || 0) + 6 * (X || 0) + 5 * (B || 0) + (corners || []).length + orders.reduce((n, p) => n + (p > 2 ? 4 : 3), -6) <= MAX_FLUID_WALLS + (B ? 14 : 0);

/** How far off the area of a whole piece may be, for 1 and the area. By the thousandth of the walks above seven handles passed with four of their 78 walls short, and four places lay in the piece twice. */
const WHOLE = 2e-6;

/** From this height on (cosh of the way to its copy) a wall of the whole piece is kept as it was walked to: made neat once more, a far one and the inverse of its partner lay a hundredth apart. */
const FAR_KEPT = 40;

/**
 * The whole piece of a closed surface that the walks above did not close, { els, poly }, or null. By the tiles alone: a copy that far out is told
 * truly by the way to its tile, and not by a product of two others. `poly`: the piece as far as it was found, or null. Only those tiles are walked
 * in which a copy may stand that still cuts it: for seven handles 7,000 of the 40,000 within that reach. (An open piece is had without its last wall
 * too, where a neck is so narrow that it stands beyond the last reach; and where a walk does not come to its end the piece is the one before, if that is whole to a thousandth.)
 */
function wholePiece(st, geo, domPants, C0, C0inv, measure, poly) {
  const tileSeen = acquireTileSet(), walk = { geo, tileSeen, domPants, C0, startC: apply(C0, geo.hex[domPants].centre), ...computeNbCentres(geo) };
  let z = 1;                                             // (cosh of how far a tile reaches from its middle)
  for (const { verts, centre: c } of geo.hex) for (const v of verts) z = Math.max(z, v[2] * c[2] - v[0] * c[0] - v[1] * c[1]);
  const near = { corners: poly && poly.P, slack: z + Math.sqrt(z * z - 1) };
  let piece = null, nearly = null;
  try {
    for (const reach of FAR_REACHES) {
      const seen = acquireSeen(2e-3, 4096);
      try {
        seen.addXYZ(0, 0, 1, false);
        const found = createElements(seen, true), home = createHomeTile(st, domPants, C0, C0inv, found);
        startWalk(walk);
        if (home.topFlip) home.take(_bfsM, 0, 0, 0);
        const ended = walkTiles(walk, Math.cosh(reach), home.take, near), cut = found.clip();
        if (cut) { piece = { els: found.els, poly: cut }; near.corners = cut.P; }
        if (cut && isCompactExactArea(cut, measure.bend, WHOLE)) return piece;
        if (cut && isCompactExactArea(cut, measure.bend)) nearly = piece;
        if (!ended) return nearly;
      } finally { releaseSeen(seen); }
    }
  } finally { releaseTileSet(tileSeen); }
  return rimOf(poly).edges ? piece : null;
}

/**
 * Whether a copy in the tile with its middle at `c` may have a wall that still cuts the polygon: where some corner of it is nearer to the copy than to
 * the piece's own point. All tiles on the way from here to such a copy pass this too. (A corner is a place of Klein's disc, on the rim or not.)
 * The corners stand round a convex piece, so the nearest is had by going from corner to corner as long as they come nearer, from the one that was nearest
 * to the tile before (`near.at`): three looks for 78. (With a look at each, half of the time that seven handles take under a slider went here.)
 */
export function mayCut(near, c) {
  const { corners, slack } = near;
  if (!corners) return true;
  const n = corners.length, x = c[0], y = c[1], z = c[2], even = 1e-13 * z;
  let i = near.at < n ? near.at : 0, least = z - corners[i][0] * x - corners[i][1] * y;
  for (let way = 1; way < n && least > slack; way += n - 2) for (let k = 1, j = i; k < n && least > slack; k++) {
    j = (j + way) % n;
    const off = z - corners[j][0] * x - corners[j][1] * y;
    if (off > least + even) break;
    if (off < least) { least = off; i = j; }
  }
  near.at = i;
  return least <= slack;
}

/** The sides of the polygon that lie on the rim, and in how many stretches. */
function rimOf(poly) {
  let edges = 0, runs = 0;
  if (poly) {
    for (let i = 0; i < poly.own.length; i++) {
      if (poly.own[i] >= 0) continue;
      edges++;
      if (poly.own[i ? i - 1 : poly.own.length - 1] >= 0) runs++;
    }
  }
  return { edges, runs };
}

/** Whether the polygon found within one reach is the whole piece. `same`: the reach before gave the same walls. */
function isWhole(st, poly, measure, reach, same) {
  const rim = rimOf(poly);
  if (measure.compact) return isCompactExactArea(poly, measure.bend) || (rim.edges === 0 && same);
  return (measure.ownArea !== null && (st.F || 0) === 0 && reach >= 5.2 && same && rim.edges === 0)
    // A short neck can hide the rest of a funnel surface for two successive walks.
    // If the open rim intervals do not match the funnels, take the last walk too.
    || (reach >= 6.8 && same && (st.F > 0 ? rim.runs === st.F : rim.edges === 0));
}

/**
 * The elements found so far, each once, and an order of theirs by how far they carry the piece's point, kept sorted
 * across clips so that a prefix is never sorted again. `distant`: every one is put right as a far one is.
 */
function createElements(seen, distant = false) {
  const els = [];
  let sortedOrder = [];
  let sortedLen = 0;
  let dirty = false;

  const inOrder = () => {
    const len = els.length;
    if (sortedLen === len) return sortedOrder;
    const nearer = (a, b) => els[a].w[2] - els[b].w[2];
    if (sortedLen === 0) {
      const arr = new Array(len);
      for (let i = 0; i < len; i++) arr[i] = i;
      arr.sort(nearer);
      sortedOrder = arr;
      sortedLen = len;
      return sortedOrder;
    }
    const addLen = len - sortedLen;
    const added = new Array(addLen);
    for (let i = 0; i < addLen; i++) added[i] = sortedLen + i;
    added.sort(nearer);
    const merged = new Array(len);
    let ia = 0, ib = 0, outI = 0;
    while (ia < sortedLen && ib < addLen) {
      if (els[sortedOrder[ia]].w[2] <= els[added[ib]].w[2]) merged[outI++] = sortedOrder[ia++];
      else merged[outI++] = added[ib++];
    }
    while (ia < sortedLen) merged[outI++] = sortedOrder[ia++];
    while (ib < addLen) merged[outI++] = added[ib++];
    sortedOrder = merged;
    sortedLen = len;
    return sortedOrder;
  };

  /** Take the motion `g`, made of `hops` products more than a tile's, unless it is known or has lost too many digits. `errBound`: how far off it may be; `preErr`: o21Err(g), where the caller has it. */
  const take = (g, flip, hops, errBound, preErr = -1) => {
    const w0 = g[2], w1 = g[5], w2 = g[8];
    if (!(w2 > 1 + 1e-6) || !(w2 <= Z_FAR) || !Number.isFinite(w0 + w1 + w2)) return;
    const oe = preErr >= 0 ? preErr : o21Err(g);
    if (!(oe <= (hops === 0 ? 1e-4 * w2 : 1e-7 * w2))) return;
    const err = errBound > oe ? errBound : oe;
    if (hops > 0 && err > 1e-6) return;
    if ((distant || oe > 1e-6) && w2 > 2) tidyDistantInto(_gTidy, g, flip);
    else tidyInto(_gTidy, g);
    const wm0 = _gTidy[2], wm1 = _gTidy[5], wm2 = _gTidy[8];
    if (!seen.addXYZ(wm0, wm1, wm2, flip)) return;
    const gm = [_gTidy[0], _gTidy[1], wm0, _gTidy[3], _gTidy[4], wm1, _gTidy[6], _gTidy[7], wm2];
    els.push({ id: els.length, g: gm, w: [wm0, wm1, wm2], flip, hops, err, invDone: false });
    dirty = true;
  };

  return {
    els, seen, take, inOrder,
    /** Whether there is an element that the last polygon was not cut by. */
    grown: () => dirty,
    clip: () => { const poly = clipKleinDomain(els, inOrder()); dirty = false; return poly; },
  };
}

/** What the walk does at each tile of the home pair of pants: the motion from the piece's own tile to it is an element. */
function createHomeTile(st, domPants, C0, C0inv, found) {
  // On a cone-crown or two-border double the top pair of pants has twin ends.
  // Its other copy is the reflection in x = 0, not a change of tile parity.
  // Below it both parities are in the group (the same rule as pane.js).
  const hasTwin = st.mirrorDouble === 'cone-crown' || st.mirrorDouble === 'two-border';
  const domTop = !!(st.pants[domPants] && st.pants[domPants][1] && st.pants[domPants][1].twin);
  const allowBothPar = st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel' || (hasTwin && !domTop);
  const topFlip = hasTwin && domTop ? mul(mul(C0, FLIP_X), C0inv) : null;
  const allowFlip = !!(st.B || st.X || st.mirrorDouble);
  const { seen } = found;
  const mc0 = C0inv[0], mc1 = C0inv[1], mc2 = C0inv[2], mc3 = C0inv[3], mc4 = C0inv[4], mc5 = C0inv[5], mc6 = C0inv[6], mc7 = C0inv[7], mc8 = C0inv[8];

  const takeTmp = (flip) => {
    const oe = o21Err(_gTmp);
    const eb = 1e-13 * _gTmp[8];
    found.take(_gTmp, flip, 0, eb > oe ? eb : oe, oe);
  };

  const take = (bM, off, par, flipByte) => {
    if (!allowBothPar && par !== 0) return;
    const flip = flipByte !== 0;
    if (flip && !allowFlip) return;
    const a0 = bM[off], a1 = bM[off + 1], a2 = bM[off + 2];
    const a3 = bM[off + 3], a4 = bM[off + 4], a5 = bM[off + 5];
    const a6 = bM[off + 6], a7 = bM[off + 7], a8 = bM[off + 8];
    const g8 = a6 * mc2 + a7 * mc5 + a8 * mc8;
    if (!topFlip) {
      if (!(g8 > 1 + 1e-6) || !(g8 <= Z_FAR)) return;
      const g2 = a0 * mc2 + a1 * mc5 + a2 * mc8;
      const g5 = a3 * mc2 + a4 * mc5 + a5 * mc8;
      if (seen.hasXYZ(g2, g5, g8, flip)) return;
    }
    _gTmp[0] = a0 * mc0 + a1 * mc3 + a2 * mc6; _gTmp[1] = a0 * mc1 + a1 * mc4 + a2 * mc7; _gTmp[2] = a0 * mc2 + a1 * mc5 + a2 * mc8;
    _gTmp[3] = a3 * mc0 + a4 * mc3 + a5 * mc6; _gTmp[4] = a3 * mc1 + a4 * mc4 + a5 * mc7; _gTmp[5] = a3 * mc2 + a4 * mc5 + a5 * mc8;
    _gTmp[6] = a6 * mc0 + a7 * mc3 + a8 * mc6; _gTmp[7] = a6 * mc1 + a7 * mc4 + a8 * mc7; _gTmp[8] = g8;
    takeTmp(flip);
    if (topFlip) {
      _g1Tmp.set(_gTmp);
      mulInto(_gTmp, _g1Tmp, topFlip);
      takeTmp(!flip);                                    // (a far matrix has no digits left to tell it by its determinant)
    }
  };
  return { topFlip, take };
}

/** For every pair of pants and parity, the middles of the tiles beside it and which of them are turned over. Kept on the geometry. */
function computeNbCentres(geo) {
  if (geo._domNbCentres) return { nbCentres: geo._domNbCentres, nbFlips: geo._domNbFlips };
  const nbCentres = new Array(geo.nb.length), nbFlips = new Array(geo.nb.length);
  for (let y = 0; y < geo.nb.length; y++) {
    nbCentres[y] = [null, null]; nbFlips[y] = [null, null];
    for (let par = 0; par < 2; par++) {
      const list = geo.nb[y][par], arr = new Float64Array(list.length * 3), fl = new Uint8Array(list.length);
      for (let k = 0; k < list.length; k++) {
        const r = list[k], c0 = geo.hex[r.y].centre, rM = r.M;
        arr[k * 3] = rM[0] * c0[0] + rM[1] * c0[1] + rM[2] * c0[2];
        arr[k * 3 + 1] = rM[3] * c0[0] + rM[4] * c0[1] + rM[5] * c0[2];
        arr[k * 3 + 2] = rM[6] * c0[0] + rM[7] * c0[1] + rM[8] * c0[2];
        fl[k] = det(rM) < 0 ? 1 : 0;
      }
      nbCentres[y][par] = arr; nbFlips[y][par] = fl;
    }
  }
  geo._domNbCentres = nbCentres; geo._domNbFlips = nbFlips;
  return { nbCentres, nbFlips };
}

/** The walk's first tile: the piece's own, in the frame C0. */
function startWalk({ geo, tileSeen, domPants, C0, startC }) {
  tileSeen.clear(knownWithin(geo));
  _v3[0] = startC[0]; _v3[1] = startC[1]; _v3[2] = startC[2];
  tileSeen.add(domPants, 0, _v3);
  _bfsY[0] = domPants;
  _bfsPar[0] = 0;
  _bfsFlip[0] = 0;
  _bfsM[0] = C0[0]; _bfsM[1] = C0[1]; _bfsM[2] = C0[2];
  _bfsM[3] = C0[3]; _bfsM[4] = C0[4]; _bfsM[5] = C0[5];
  _bfsM[6] = C0[6]; _bfsM[7] = C0[7]; _bfsM[8] = C0[8];
}

/**
 * Every tile whose middle stands within the height `z`, from that first one on, in the exact order of tile-walk.js's tilesWithin; `onHome` is told
 * each of the home pair of pants. `near`: only the tiles that mayCut. Gives whether the walk came to its end, before its 60,000 tiles were full.
 */
function walkTiles({ geo, tileSeen, domPants, nbCentres, nbFlips }, z, onHome, near = null) {
  let qLen = 1;
  for (let q = 0; q < qLen && qLen < 60000; q++) {
    const ty = _bfsY[q], tpar = _bfsPar[q], tfl = _bfsFlip[q];
    const off = q * 9;
    const m0 = _bfsM[off], m1 = _bfsM[off + 1], m2 = _bfsM[off + 2];
    const m3 = _bfsM[off + 3], m4 = _bfsM[off + 4], m5 = _bfsM[off + 5];
    const m6 = _bfsM[off + 6], m7 = _bfsM[off + 7], m8 = _bfsM[off + 8];
    const list = geo.nb[ty][tpar];
    const rcArr = nbCentres[ty][tpar];
    const flArr = nbFlips[ty][tpar];
    for (let k = 0; k < list.length; k++) {
      const rc0 = rcArr[k * 3], rc1 = rcArr[k * 3 + 1], rc2 = rcArr[k * 3 + 2];
      const cz = m6 * rc0 + m7 * rc1 + m8 * rc2;
      if (cz > z) continue;
      const r = list[k];
      _v3[0] = m0 * rc0 + m1 * rc1 + m2 * rc2;
      _v3[1] = m3 * rc0 + m4 * rc1 + m5 * rc2;
      _v3[2] = cz;
      if (near && !mayCut(near, _v3)) continue;
      if (!tileSeen.add(r.y, r.par, _v3)) continue;
      if (qLen >= _bfsCap) ensureBfsCap(qLen + 1);
      const nOff = qLen * 9;
      const rM = r.M;
      const b0 = rM[0], b1 = rM[1], b2 = rM[2], b3 = rM[3], b4 = rM[4], b5 = rM[5], b6 = rM[6], b7 = rM[7], b8 = rM[8];
      _bfsM[nOff]     = m0 * b0 + m1 * b3 + m2 * b6; _bfsM[nOff + 1] = m0 * b1 + m1 * b4 + m2 * b7; _bfsM[nOff + 2] = m0 * b2 + m1 * b5 + m2 * b8;
      _bfsM[nOff + 3] = m3 * b0 + m4 * b3 + m5 * b6; _bfsM[nOff + 4] = m3 * b1 + m4 * b4 + m5 * b7; _bfsM[nOff + 5] = m3 * b2 + m4 * b5 + m5 * b8;
      _bfsM[nOff + 6] = m6 * b0 + m7 * b3 + m8 * b6; _bfsM[nOff + 7] = m6 * b1 + m7 * b4 + m8 * b7; _bfsM[nOff + 8] = m6 * b2 + m7 * b5 + m8 * b8;
      const nfl = tfl ^ flArr[k];
      _bfsY[qLen] = r.y;
      _bfsPar[qLen] = r.par;
      _bfsFlip[qLen] = nfl;
      qLen++;
      if (r.y === domPants) onHome(_bfsM, nOff, r.par, nfl);
      if (qLen >= 60000) break;
    }
  }
  return qLen < 60000;
}

/**
 * Walls that the walk did not reach are products of walls that it did: up to three rounds of the owners of the polygon's
 * sides, their inverses and their products with the 48 nearest tiles. `poly`: the polygon of the reach before; `exact`:
 * the piece is closed and has the surface's area.
 */
function closeUnderProducts(found, poly, closedPairs, measure) {
  const { els } = found;
  const baseNear = [];
  const order = found.inOrder();
  for (let i = 0; i < order.length && baseNear.length < 48; i++) {
    const e = els[order[i]];
    if (e.hops === 0) baseNear.push(e);
  }
  for (let round = 0; round < 3; round++) {
    const cut = found.clip();
    if (!cut) break;
    poly = cut;
    if (measure.compact && isCompactExactArea(poly, measure.bend)) return { poly, exact: true };
    const owners = wallOwners(poly).map((i) => els[i]);
    const before = els.length;
    for (const a of owners) if (!a.invDone) takeInverse(found, a);
    for (const a of owners) {
      if (a.hops > 1) continue;
      const aBase = a.id * 32768;
      for (let bi = 0; bi < baseNear.length; bi++) {
        const b = baseNear[bi];
        const pair = aBase + b.id;
        if (closedPairs.has(pair)) continue;
        closedPairs.add(pair);
        const flip = a.flip !== b.flip, err = a.err + b.err;
        takeProduct(found, a.g, b.g, flip, a.hops + 1, err);
        takeProduct(found, b.g, a.g, flip, a.hops + 1, err);
      }
    }
    if (els.length === before || els.length > 20000) break;
  }
  return { poly, exact: false };
}

function takeInverse(found, a) {
  a.invDone = true;
  const g = a.g;
  if (g[8] > 1 + 1e-6 && g[8] <= Z_FAR && !found.seen.hasXYZ(-g[6], -g[7], g[8], a.flip)) found.take(invInto(_mTmp, g), a.flip, a.hops, a.err * 2);
}

/** The product m n, unless too many of its digits cancel. `err`: how far off the two are together. */
function takeProduct(found, m, n, flip, hops, err) {
  const g8 = m[6] * n[2] + m[7] * n[5] + m[8] * n[8];
  if (!(g8 > 1 + 1e-5 && g8 <= Z_FAR)) return;
  const prod8 = m[8] * n[8];
  const errG = (prod8 / (g8 > 1 ? g8 : 1)) * (err + 1e-13 * prod8);
  if (errG > 1e-6) return;
  const g2 = m[0] * n[2] + m[1] * n[5] + m[2] * n[8];
  const g5 = m[3] * n[2] + m[4] * n[5] + m[5] * n[8];
  if (!found.seen.hasXYZ(g2, g5, g8, flip)) {
    mulInto(_gTmp, m, n);
    found.take(_gTmp, flip, hops, errG);
  }
}
