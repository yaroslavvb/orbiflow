// Hyperbolic pillow domain, closed 3D mesh, and unfolding copies.
// Pure: no DOM, no WebGL, no print baking.
//
// Covers pure finite-cone hyperbolic sphere orbifolds (`237`, `238`, `245`,
// `2,3,30`, `248`, `337`, `433`, `642`, `335`, `552`, `288`, `3333`, `2223`,
// `2225`, `2233`, `22222`, `222222`, etc.) whose unfold cell matches
// `model.geo`'s cone vertices by exact Lorentz isometry.
import { apply, dist, frameToward, inv, mul, toDisc, I3 } from './hyp.js';
import { buildOrbifold } from './vendor/folding/hyperbolic/orbifolds.js';
import { lambertPolygon, tangentialPolygon, trianglePolygon } from './vendor/folding/hyperbolic/kaleido.js';
import { buildDomain } from './vendor/folding/hyperbolic/domain.js';
import { buildMesh } from './vendor/folding/hyperbolic/mesh.js';
import { createFold } from './vendor/folding/hyperbolic/fold.js';
import { clamp01, frameOf, smooth } from './unfold-handle.js';

const LINE_STEPS = 80;
const ISO_TOL = 1e-3;
const REFLECT_X = [1, 0, 0, 0, -1, 0, 0, 0, 1];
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

function makeDef(orders) {
  const k = orders.length;
  const id = orders.some((m) => m > 9) ? orders.join('.') : orders.join('');
  if (k === 3) {
    const [a, b, c] = orders;
    return {
      id,
      label: id,
      surface: 'sphere',
      shape: 'pillow',
      topology: `a sphere with cone points of order ${a}, ${b}, ${c}`,
      polygon: () => trianglePolygon(a, b, c),
      glued: [1, 1, 1],
      turn: 0,
      presets: [{ name: 'Envelope', at: 'centre' }],
    };
  }
  const is222n = k === 4 && orders.filter((m) => m === 2).length === 3;
  if (is222n) {
    const m = orders.find((x) => x !== 2) ?? 2;
    return {
      id,
      label: id,
      surface: 'sphere',
      shape: 'pillow',
      topology: `a sphere with cone points of order ${orders.join(', ')}`,
      polygon: () => lambertPolygon(m),
      glued: [1, 1, 1, 1],
      turn: 0,
      presets: [{ name: 'Envelope', at: 'centre' }],
    };
  }
  return {
    id,
    label: id,
    surface: 'sphere',
    shape: 'pillow',
    topology: `a sphere with ${k} cone points`,
    polygon: () => tangentialPolygon(orders),
    glued: orders.map(() => 1),
    turn: 0,
    presets: [{ name: 'Envelope', at: 'centre' }],
  };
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
    const fold = createFold(O, D, mesh);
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
        const S = flip ? mul(Fs, REFLECT_X) : Fs;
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

  return { view, camera, iso, tileToGeo, base, point, uv };
}

function closedSeams(pos) {
  const groups = new Map(), seams = [];
  const q = (x) => Math.round(x * 1e5);
  for (let j = 0; j < pos.length; j += 3) {
    const key = q(pos[j]) + ',' + q(pos[j + 1]) + ',' + q(pos[j + 2]);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, j);
    else if (typeof group === 'number') {
      const pair = [group, j];
      groups.set(key, pair); seams.push(pair);
    } else group.push(j);
  }
  return seams;
}

function computeNormals({ pos, tri, norm }, seams) {
  norm.fill(0);
  for (let j = 0; j < tri.length; j += 3) {
    const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2];
    const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2];
    const u = pos[c] - pos[a], v = pos[c + 1] - pos[a + 1], w = pos[c + 2] - pos[a + 2];
    const nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u;
    for (let k = j; k < j + 3; k++) {
      const i = 3 * tri[k];
      norm[i] += nx; norm[i + 1] += ny; norm[i + 2] += nz;
    }
  }
  for (const group of seams) {
    const first = group[0];
    let x = 0, y = 0, z = 0, gap = 0;
    for (const i of group) {
      x += norm[i]; y += norm[i + 1]; z += norm[i + 2];
      const dx = pos[i] - pos[first], dy = pos[i + 1] - pos[first + 1], dz = pos[i + 2] - pos[first + 2];
      gap = Math.max(gap, dx * dx + dy * dy + dz * dz);
    }
    if (gap >= 1e-4) continue;
    const share = smooth(1 - gap / 1e-4);
    for (const i of group) {
      norm[i] += share * (x - norm[i]);
      norm[i + 1] += share * (y - norm[i + 1]);
      norm[i + 2] += share * (z - norm[i + 2]);
    }
  }
  for (let j = 0; j < norm.length; j += 3) {
    const x = norm[j], y = norm[j + 1], z = norm[j + 2], len = Math.sqrt(x * x + y * y + z * z);
    if (len > 0) { norm[j] = x / len; norm[j + 1] = y / len; norm[j + 2] = z / len; }
    else norm[j + 2] = 1;
  }
}

/** One reusable hyperbolic pillow mesh: at(1) is closed, at(0) lies flat on its disc texture. */
export function createHypPillowMesh(domain) {
  const { mesh: srcMesh, fold } = domain.base;
  const n = srcMesh.n;
  const raw = new Float32Array(3 * n);
  const pos = new Float32Array(3 * n);
  const uv = domain.uv(srcMesh);
  const mesh = { pos, norm: new Float32Array(3 * n), uv, tri: Uint16Array.from(srcMesh.tri) };
  fold.fill(1, raw);
  const closedFrame = frameOf(raw, n, 1);
  const seams = closedSeams(raw);
  let last = -1;
  function at(t) {
    t = clamp01(t);
    if (t === last) return mesh;
    last = t;
    fold.fill(t, raw);
    const frame = t === 1 ? closedFrame : frameOf(raw, n, 1);
    const { center, radius } = frame;
    const foldW = smooth(t / 0.2), scale = foldW / radius;
    for (let j = 0, k = 0; j < pos.length; j += 3, k += 2) {
      pos[j] = scale * (raw[j] - center[0]) + (1 - foldW) * uv[k];
      pos[j + 1] = scale * (raw[j + 1] - center[1]) + (1 - foldW) * uv[k + 1];
      pos[j + 2] = scale * (raw[j + 2] - center[2]);
    }
    if (t === 1) for (const group of seams) for (const i of group) {
      const j = group[0];
      pos[i] = pos[j]; pos[i + 1] = pos[j + 1]; pos[i + 2] = pos[j + 2];
    }
    computeNormals(mesh, seams);
    return mesh;
  }
  return { at };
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
