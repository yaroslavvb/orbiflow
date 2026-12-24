// Hyperbolic pillow domain, closed 3D mesh, and unfolding copies.
// Pure: no DOM, no WebGL, no print baking.
//
// Covers pure finite-cone hyperbolic sphere orbifolds (`237`, `238`, `245`,
// `2,3,30`, `248`, `337`, `433`, `642`, `335`, `552`, `288`, `3333`, `2223`,
// `2225`, `2233`, `22222`, `222222`, etc.) whose unfold cell matches
// `model.geo`'s cone vertices by exact Lorentz isometry.
import { apply, dist, frameToward, inv, mul, toDisc, FLIP_Y } from './hyp.js';
import { buildOrbifold, define } from './vendor/folding/hyperbolic/orbifolds.js';
import { lambertPolygon, tangentialPolygon, trianglePolygon } from './vendor/folding/hyperbolic/kaleido.js';
import { buildDomain } from './vendor/folding/hyperbolic/domain.js';
import { buildMesh } from './vendor/folding/hyperbolic/mesh.js';
import { createFold, PLUMP } from './vendor/folding/hyperbolic/fold.js';
import { buildPlan } from './vendor/folding/hyperbolic/tiling.js';
import { rotationAbout, translationAlong } from './vendor/folding/hyperbolic/h2.js';
import { frameOf } from './unfold-scene.js';
import { progress } from './unfold-copies.js';
import { indicesOf } from './handle-sheet.js';
import { smooth as ease } from './vendor/zipper/geo/vec.js';
import { closedSeams, createFoldedSurfaceMesh } from './double-mesh.js';

const LINE_STEPS = 80;
const ISO_TOL = 1e-3;
const baseCache = new Map();

const hypAngles = (orders) => orders.length >= 3 && orders.reduce((s, m) => s + 1 / m, 0) < orders.length - 2 - 1e-9;

function pillowKeyOf(orders) {
  if (!Array.isArray(orders) || orders.length < 3) return '';
  if (!orders.every((m) => Number.isInteger(m) && m >= 2 && m <= 99)) return '';
  if (!hypAngles(orders)) return '';
  return orders.slice().join('.');
}

/**
 * True when `model` is a pure finite-cone hyperbolic sphere orbifold
 * (no handles, mirrors, funnels, half-funnels, crosscaps, or cusps).
 */
export function isHypPillow(model) {
  if (model?.kind !== 'H' || !model.st) return false;
  const st = model.st;
  if (st.H || st.B || st.F || st.X || st.halfFunnels || st.mirrors?.length) return false;
  if (!pillowKeyOf(st.orders)) return false;
  return !!getPillowBase(st.orders);
}

/** The surface's name, as it is typed: `237`, `2.3.30`. */
const nameOf = (orders) => orders.join(orders.some((m) => m > 9) ? '.' : '');

/**
 * The cell whose two sides are the pillow. It has a name of its own: buildOrbifold keeps what it has built by the name,
 * and Unfold's `237` is another cell, its corners in another order. Under one name Unfold was handed the pillow's, and
 * the commas that were fitted to its own cell ran into one another.
 * steps: a pillow's tile is the cell and a piece of each neighbour across a side, and only the copies of the seed two
 * reflections off cut it (a way to the seed that is mirrored three times is never shorter than one mirrored once). So
 * the search ends there. As it was, it took in every cell within four times the cell's width: the page asks for the
 * pillow as soon as a name is typed, and 777, 999 and 43 more of the triangles stopped it for good (Hub #507).
 */
function makeDef(orders) {
  const k = orders.length;
  const is222n = k === 4 && orders.filter((m) => m === 2).length === 3;
  const polygon = k === 3 ? () => trianglePolygon(...orders)
    : is222n ? () => lambertPolygon(orders.find((x) => x !== 2) ?? 2)
    : () => tangentialPolygon(orders);
  return { ...define('pillow ' + nameOf(orders), 'pillow', polygon, orders.map(() => 1)), steps: 2 };
}

/** The cell of a pillow of these orders, which says that there is one. The page asks that as a name is typed, in the Pattern too. */
function getPillowBase(orders) {
  const key = pillowKeyOf(orders);
  if (!key) return null;
  if (baseCache.has(key)) return baseCache.get(key);
  let base = null;
  try {
    const O = buildOrbifold(makeDef(orders));
    const srcCones = O.K.verts.map((P, i) => ({ P, order: O.features[i].order }));
    // Check that the root cell fits comfortably inside the disc and has finite vertices.
    if (srcCones.every((c) => Number.isFinite(c.P[0] + c.P[1] + c.P[2]) && c.P[2] >= 1)) base = { key, name: nameOf(orders), O, srcCones };
  } catch {
    base = null;
  }
  baseCache.set(key, base);
  return base;
}

/** ... and its tile, meshed and folded: made once, when the pillow is first drawn. */
function laidOut(base) {
  if (base.fold) return base;
  const { O } = base, D = buildDomain(O, O.seedOf(O.presets[0]));
  const mesh = buildMesh(O, D, { density: 'fan', edgeStep: Math.min(0.02, Math.sqrt(O.area) / LINE_STEPS) });
  return Object.assign(base, { D, mesh, fold: createFold(O, D, mesh, { plump: PLUMP[base.name] }) });
}

// Find an exact Lorentz isometry mapping the kaleidoscope cell's cone vertices `src`
// onto `model.geo`'s cone vertices `dst` (preferring orientation-preserving matches).
// For N >= 4, also checks that the two cones sharing hex[0] lie adjacent on the polygon
// boundary when possible so the front/back seams agree.
function matchIsometry(src, dst, hex0Count = 0) {
  const n = src.length;
  if (n !== dst.length || n < 3) return null;
  const adjacent = (a, b) => ((a + 1) % n === b) || ((b + 1) % n === a);
  const tryFlip = (flip, requireAdj) => {
    for (let i = 0; i < n; i++) {
      if (src[i].order !== dst[0].order) continue;
      for (let j = 0; j < n; j++) {
        if (j === i || src[j].order !== dst[1].order) continue;
        if (requireAdj && n >= 4 && hex0Count === 2 && !adjacent(i, j)) continue;
        if (Math.abs(dist(src[i].P, src[j].P) - dist(dst[0].P, dst[1].P)) > ISO_TOL) continue;
        const Fs = frameToward(src[i].P, src[j].P);
        const Fd = frameToward(dst[0].P, dst[1].P);
        const S = flip ? mul(Fs, FLIP_Y) : Fs;
        const iso = mul(Fd, inv(S));
        const used = new Set([i, j]);
        let ok = true;
        for (let k = 2; k < n; k++) {
          let best = -1, bestD = ISO_TOL;
          for (let q = 0; q < n; q++) {
            if (used.has(q) || src[q].order !== dst[k].order) continue;
            const d = dist(apply(iso, src[q].P), dst[k].P);
            if (d < bestD) { bestD = d; best = q; }
          }
          if (best < 0) { ok = false; break; }
          used.add(best);
        }
        if (ok) return iso;
      }
    }
    return null;
  };
  return tryFlip(false, true) || tryFlip(true, true) || tryFlip(false, false) || tryFlip(true, false);
}

// Compute the canonical `dst` cone list in Pattern world coordinates (with `st.view` stripped
// so `uv` stays centered at the origin and independent of Pattern panning).
function geoCones(model) {
  const { geo, st } = model;
  if (!geo?.hex?.length || !geo?.M?.length || !st?.view) return null;
  const unview = inv(st.view);
  const dst = [];
  let hex0Count = 0;
  for (let i = 0; i < geo.hex.length; i++) {
    const h = geo.hex[i], M = geo.M[i];
    if (!h || !M) return null;
    const W = mul(unview, M);
    for (const e of h.end) {
      if (e.kind === 'cone') {
        dst.push({ P: apply(W, e.P), order: e.order });
        if (i === 0) hex0Count++;
      }
    }
  }
  return { dst, hex0Count };
}

/** The motion that lays the cell of the model's pillow on it, corner on cone point; null where it has none, or stands with another Length or Twist. */
function isoOf(model) {
  const cones = isHypPillow(model) && geoCones(model);
  return cones ? matchIsometry(getPillowBase(model.st.orders).srcCones, cones.dst, cones.hex0Count) : null;
}
/** Is the printed pillow this surface's drawing? */
export const drawsHypPillow = (model) => !!isoOf(model);

/**
 * Build the exact Lorentz-isometry domain correspondence for a finite-cone hyperbolic pillow.
 * The disc is the unfolded tile's own; `view` carries `model.geo`'s Pattern world into it.
 *
 * Returns `null` if the orbifold has been deformed away from the symmetric kaleidoscope cell
 * (e.g. a non-zero twist/length on `3333`) so callers can cleanly keep the 3D Figure.
 */
export function hypPillowDomain(model) {
  const iso = isoOf(model);
  if (!iso) return null;

  const base = laidOut(getPillowBase(model.st.orders)), { mesh } = base;
  const rootM = mesh.pieces[mesh.root].M;
  // The domain's disc is the open tile's own, its seed in the middle, so that the fold ends on it without a turn or a slide (until
  // Tue 22 Dec 2026 it was the Pattern's world, where the tile lay askew, and the tile shrank through its middle on the way there).
  const home = mul(iso, inv(rootM)), view = inv(home), camera = mul(view, inv(model.st.view));

  /** A point of the tile (on the hyperboloid) in the disc. */
  const point = (X) => toDisc(X);
  function uv(m = mesh) {
    const { X, n } = m, out = new Float32Array(2 * n);
    for (let i = 0; i < n; i++) out.set(toDisc([X[3 * i], X[3 * i + 1], X[3 * i + 2]]), 2 * i);
    return out;
  }

  return { view, camera, iso, base, point, uv };
}

/** How large the open tile is drawn in the unit disc before its copies come: as large as the closed figure stands there. The disc shrinks to its own size as they do. */
const pillowSize = ({ D }) => 0.93 / Math.tanh(D.radius / 2);

/** One reusable hyperbolic pillow mesh: at(1) is closed, at(0) lies flat on its disc texture, magnified by its size. */
export function createHypPillowMesh(domain) {
  const { mesh: srcMesh, fold } = domain.base;
  const n = srcMesh.n;
  const raw = new Float32Array(3 * n);
  fold.fill(1, raw);
  const closedFrame = frameOf(raw, n, 1);
  return createFoldedSurfaceMesh({
    pos: new Float32Array(3 * n),
    uv: domain.uv(srcMesh),
    size: pillowSize(domain.base),
    tri: srcMesh.tri,
    seams: closedSeams(raw),
    fillAt: (t) => { fold.fill(t, raw); return raw; },
    getFrame: (t) => (t === 1 ? closedFrame : frameOf(raw, n, 1)),
    leaves: { places: srcMesh.X, piece: Uint8Array.from(srcMesh.piece, (p) => +(p !== srcMesh.root)), cellAt: srcMesh.U },
  });
}

// ---- the pattern ------------------------------------------------------------------------------------------------------
/** The copies reach this far out in the disc, and there are at most so many of them: all of 3333's (97), the nearest of 237's. The pattern itself comes out from under the last ones (printed-unfold.js, groundOf). */
const RIM = 0.985, MOST = 700;
const plans = new Map(), flats = new Map();
/** Which copy comes out of which, across which of the tile's sides, and when: The Folding's own plan (tiling.js), once for a surface. */
function planOf({ key, O, D }) {
  if (!plans.has(key)) plans.set(key, buildPlan(O, D, { rim: RIM, copies: MOST }));
  return plans.get(key);
}

/** The motions that pair the sides of the open tile: a turn about each cone point, there and back. */
export const hypPillowSteps = ({ base }) => base.D.edges.map((e) => e.g);

/**
 * The copies of the open tile. Each comes out from under the one it grows from, by the motion that pairs the side between them:
 * for a pillow a turn about the cone point at the end of that side. at(i, t): its place in the domain's disc when the share t of
 * them is made, null until it leaves. (Until Tue 22 Dec 2026 a pillow did not unfold in its print, and there was one copy here.)
 */
export function createHypPillowCopies({ base }) {
  const { T, copies, phases, rim } = planOf(base), { edges, radius } = base.D, size = pillowSize(base);
  function at(index, tileProgress) {
    const c = copies[index];
    if (!c) return null;
    if (!index || tileProgress >= 1) return c.g;
    const s = tileProgress > 0 ? progress(c, tileProgress * T) : 0;
    if (!(s > 0)) return null;
    if (s >= 1) return c.g;
    const m = edges[c.edge].motion;
    return mul(copies[c.parent].g, m.kind === 'rotation' ? rotationAbout(m.centre, s * m.angle) : translationAlong(m.base, m.dir, m.normal, s * m.length));
  }
  // How far out the copies of each phase reach, and those before it: what the picture has to hold while they come. (log: of the magnification)
  const steps = [];
  let was = Math.log(size);
  for (const ph of phases) {
    const far = Math.max(...ph.copies.map((i) => Math.acosh(Math.max(1, copies[i].centre[2])))) + radius;
    const now = Math.min(was, Math.max(0, Math.log(0.93 / Math.tanh(far / 2))));
    steps.push({ t0: ph.t0 / T, t1: ph.t1 / T, by: now - was });
    was = now;
  }
  if (steps.length) steps[steps.length - 1].by -= was;
  /** How much larger than the disc's own size it is drawn when the share t of the copies is made: 1 when all of them are. */
  const grown = (t) => Math.exp(steps.reduce((l, { t0, t1, by }) => l + by * ease((t - t0) / (0.8 * (t1 - t0))), Math.log(size)));
  /** How far from the middle the copies at rest cover the disc when the share t of them is made (hyperbolic). */
  const beyond = Math.cosh(2 * Math.atanh(rim));
  const cover = (t) => Math.max(0, Math.acosh(copies.reduce((m, c) => (c.index && c.t1 > t * T ? Math.min(m, c.centre[2]) : m), beyond)) - radius);
  return { count: copies.length, at, grown, cover };
}

/** The open tile alone, light enough to be drawn some thousand times. */
export function hypPillowFlat(domain) {
  const { key, O, D } = domain.base;
  if (!flats.has(key)) flats.set(key, buildMesh(O, D, { density: Math.max(3, Math.round(7 * D.radius)), edgeStep: 0.12 }));
  const m = flats.get(key);
  return { uv: domain.uv(m), tri: indicesOf(m.tri, m.n) };
}
