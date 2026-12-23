// Hyperbolic pillow domain, closed 3D mesh, and unfolding copies.
// Pure: no DOM, no WebGL, no print baking.
//
// Covers pure finite-cone hyperbolic sphere orbifolds (`237`, `238`, `245`,
// `2,3,30`, `248`, `337`, `433`, `642`, `335`, `552`, `288`, `3333`, `2223`,
// `2225`, `2233`, `22222`, `222222`, etc.) whose unfold cell matches
// `model.geo`'s cone vertices by exact Lorentz isometry.
import { apply, dist, frameToward, inv, mul, toDisc, I3, FLIP_Y } from './hyp.js';
import { buildOrbifold, define } from './vendor/folding/hyperbolic/orbifolds.js';
import { lambertPolygon, tangentialPolygon, trianglePolygon } from './vendor/folding/hyperbolic/kaleido.js';
import { buildDomain } from './vendor/folding/hyperbolic/domain.js';
import { buildMesh } from './vendor/folding/hyperbolic/mesh.js';
import { createFold, PLUMP } from './vendor/folding/hyperbolic/fold.js';
import { frameOf } from './unfold-scene.js';
import { createFoldedSurfaceMesh } from './double-mesh.js';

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

function getPillowBase(orders) {
  const key = pillowKeyOf(orders);
  if (!key) return null;
  if (baseCache.has(key)) return baseCache.get(key);
  let base = null;
  try {
    const def = makeDef(orders);
    const O = buildOrbifold(def);
    const D = buildDomain(O, O.seedOf(def.presets[0]));
    const mesh = buildMesh(O, D, { density: 'fan', edgeStep: Math.min(0.02, Math.sqrt(O.area) / LINE_STEPS) });
    if (mesh.n > 65535) {
      baseCache.set(key, null);
      return null;
    }
    const fold = createFold(O, D, mesh, { plump: PLUMP[nameOf(orders)] });
    const srcCones = O.K.verts.map((P, i) => ({ P, order: O.features[i].order }));
    // Check that the root cell fits comfortably inside the disc and has finite vertices.
    if (srcCones.every((c) => Number.isFinite(c.P[0] + c.P[1] + c.P[2]) && c.P[2] >= 1)) {
      base = { key, O, D, mesh, fold, srcCones };
    }
  } catch {
    base = null;
  }
  baseCache.set(key, base);
  return base;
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

/**
 * Build the exact Lorentz-isometry domain correspondence for a finite-cone hyperbolic pillow.
 * Maps `mesh.X` (unfolded tile coordinates) directly into `model.geo`'s Pattern disc.
 *
 * Returns `null` if the orbifold has been deformed away from the symmetric kaleidoscope cell
 * (e.g. a non-zero twist/length on `3333`) so callers can cleanly keep the 3D Figure.
 */
export function hypPillowDomain(model) {
  if (!isHypPillow(model)) return null;
  const base = getPillowBase(model.st.orders);
  if (!base) return null;
  const cones = geoCones(model);
  if (!cones) return null;
  const iso = matchIsometry(base.srcCones, cones.dst, cones.hex0Count);
  if (!iso) return null;

  const { mesh } = base;
  const rootM = mesh.pieces[mesh.root].M;
  const tileToGeo = mul(iso, inv(rootM));
  // Center the texture disc on the root cell's centroid in geo coordinates.
  const view = I3;
  const camera = mul(view, inv(model.st.view));

  function uv(m = mesh) {
    const X = m.X, count = m.n;
    const out = new Float32Array(2 * count);
    for (let i = 0; i < count; i++) {
      const p = toDisc(apply(tileToGeo, [X[3 * i], X[3 * i + 1], X[3 * i + 2]]));
      out[2 * i] = p[0];
      out[2 * i + 1] = p[1];
    }
    return out;
  }

  // Transform a single tile point (in `mesh.X` hyperboloid coords) to Poincaré disc coords.
  function point(X) {
    return toDisc(apply(tileToGeo, X));
  }

  return { view, camera, iso, base, point, uv };
}

/** One reusable hyperbolic pillow mesh: at(1) is closed, at(0) lies flat on its disc texture. */
export function createHypPillowMesh(domain) {
  const { mesh: srcMesh, fold } = domain.base;
  const n = srcMesh.n;
  const raw = new Float32Array(3 * n);
  fold.fill(1, raw);
  const closedFrame = frameOf(raw, n, 1);
  return createFoldedSurfaceMesh({
    pos: new Float32Array(3 * n),
    uv: domain.uv(srcMesh),
    tri: srcMesh.tri,
    closedPos: raw,
    fillAt: (t) => { fold.fill(t, raw); return raw; },
    getFrame: (t) => (t === 1 ? closedFrame : frameOf(raw, n, 1)),
  });
}

/** Single-tile copy carrier (Unfold button owns full hyperbolic pillow replication). */
export function createHypPillowCopies() {
  return {
    count: 1,
    at(index) {
      return index === 0 ? I3 : null;
    },
  };
}
