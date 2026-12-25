// Hyperbolic pillow domain and closed 3D mesh.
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
import { frameOf } from './unfold-scene.js';
import { indicesOf } from './handle-sheet.js';
import { bodyAt, closedMesh } from './double-mesh.js';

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

/** The closed pillow in its pattern. */
export function createHypPillowMesh(domain) {
  const { mesh: m, fold } = domain.base, raw = fold.fill(1, new Float32Array(3 * m.n)), tri = indicesOf(m.tri, m.n);
  return closedMesh(bodyAt(raw, tri, frameOf(raw, m.n, 1)), { uv: domain.uv(m), tri, leaves: { places: m.X, piece: Uint8Array.from(m.piece, (p) => +(p !== m.root)), cellAt: m.U } });
}

/** The motions that pair the sides of the open tile: a turn about each cone point, there and back. */
export const hypPillowSteps = ({ base }) => base.D.edges.map((e) => e.g);
