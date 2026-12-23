// The printed surface as one sheet that folds: the closed surface of Shape at t = 1, Unfold's flat tile at t = 0. The print
// belongs to the moving sheet. Its coordinates remain fixed all the way to the flat disc.
import { foldPoints } from './unfold-handle.js';
import { handleWorld } from './unfold-handle-cell.js';
import { evenEnds, handleSheet, indicesOf, laySheet } from './handle-sheet.js';
import { handleShape } from './handle-shape.js';
import { openingSheet } from './handle-domain.js';
import { DOUBLE } from './double-domain.js';
import { clamp01, frameOf } from './unfold-scene.js';
import { apply, inv } from './hyp.js';
import { smooth } from './vendor/zipper/geo/vec.js';

// A cut has independent vertices for the two sides, with different UVs.
// Find each set that coincides when closed, once, to share its lighting.
export function closedSeams(pos) {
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

/** The normals of a closed sheet, its two sides of a cut lit as one. */
export function computeSeamNormals({ pos, tri, norm }, seams) {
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
  // As a cut closes, blend the area-weighted normals across the last
  // one percent of the radius. Keep all the UVs on their own sheet.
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
    const x = norm[j], y = norm[j + 1], z = norm[j + 2], length = Math.sqrt(x * x + y * y + z * z);
    if (length > 0) {
      norm[j] = x / length; norm[j + 1] = y / length; norm[j + 2] = z / length;
    } else norm[j + 2] = 1;
  }
}

/**
 * Shared reusable folded 3D surface mesh: at(1) is closed, at(0) lies flat on its disc texture. fillAt(t) gives every point
 * of the sheet where it is at t, getFrame(t) the ball it is seen in; seams: the sets of points that are one when it is shut;
 * size: how much larger than in the disc the flat sheet lies (1: just so).
 */
export function createFoldedSurfaceMesh({ pos, uv, tri, seams, fillAt, getFrame, size = 1 }) {
  const mesh = { pos, norm: new Float32Array(pos.length), uv, tri: indicesOf(tri, pos.length / 3) };
  let last = -1;
  function at(t) {
    t = clamp01(t);
    if (t === last) return mesh;
    last = t;
    const src = fillAt(t);
    const { center, radius } = getFrame(t);
    const foldW = smooth(t / 0.2), scale = foldW / radius, flat = (1 - foldW) * size;
    for (let j = 0, k = 0; j < pos.length; j += 3, k += 2) {
      pos[j] = scale * (src[j] - center[0]) + flat * uv[k];
      pos[j + 1] = scale * (src[j + 1] - center[1]) + flat * uv[k + 1];
      pos[j + 2] = scale * (src[j + 2] - center[2]);
    }
    // Eliminate the final rounding difference at the two ends of a cut.
    if (t === 1) for (const group of seams) for (const i of group) {
      const j = group[0];
      pos[i] = pos[j]; pos[i + 1] = pos[j + 1]; pos[i + 2] = pos[j + 2];
    }
    computeSeamNormals(mesh, seams);
    return mesh;
  }
  return { at };
}

// ---- the surfaces with handles: from the smooth body to the tile ---------------------------------------------------------
/** How finely the sheet is cut: steps round half a tube, and along half a ring. No outline shows a facet at two device pixels to one. */
const ACROSS = 28, ALONG = 44;
/** The body (handle-shape.js) goes over into Unfold's own fold as the handles are cut: it is all there at t = 1, and gone at this t. */
const BODY_GONE = 0.62;
const folds = new Map();

/** A mesh of the sheet, with its points' places on the sheet as the surface opens: V (handle-domain.js, step 1). */
function onOpening(sheet, own) {
  sheet.V = new Float64Array(3 * sheet.n);
  for (let i = 0; i < sheet.n; i++) sheet.V.set(own.place(sheet.U.subarray(3 * i, 3 * i + 3)), 3 * i);
  return sheet;
}

/**
 * The sheet of a family (handle-domain.js) and how it folds, made once: none of it depends on the Lengths and the Twists, which
 * change only where the pattern lies on the sheet (its uv). The body wears the pattern at the Lengths the surface opens with.
 */
function foldOf(family) {
  const { key } = family;
  if (folds.has(key)) return folds.get(key);
  const W = handleWorld(key), own = openingSheet(family), shape = handleShape(W.units.length), F = inv(own.mouth), band = (U) => apply(F, own.place(U));
  const sheet = onOpening(handleSheet(W, ACROSS, ALONG, evenEnds(W, ACROSS, shape, band)), own), body = laySheet(sheet, shape, band), { n } = sheet;
  const fold = foldPoints(W, sheet.U, sheet.piece), raw = new Float32Array(3 * n), size = frameOf(fold(1, raw), n, 1).radius;
  let frame = null;
  function fillAt(t) {
    fold(t, raw);
    const w = smooth((t - BODY_GONE) / (1 - BODY_GONE));
    if (w > 0) for (let i = 0; i < 3 * n; i++) raw[i] += w * (size * body[i] - raw[i]);
    frame = frameOf(raw, n, 1);
    // (the closed surface stands half way between its own middle, which it is turned round, and the middle of the box it fills: three
    // holes round their middle, one of them below, would stand too low in the picture)
    if (w > 0) {
      const c = frame.center.map((v) => (1 - w / 2) * v);
      let far = 0;
      for (let i = 0; i < 3 * n; i += 3) far = Math.max(far, (raw[i] - c[0]) ** 2 + (raw[i + 1] - c[1]) ** 2 + (raw[i + 2] - c[2]) ** 2);
      frame = { center: c, radius: Math.sqrt(far) };
    }
    return raw;
  }
  const made = { sheet, seams: closedSeams(body), fillAt, getFrame: () => frame };
  folds.set(key, made);
  return made;
}

/** Reusable handle-fold mesh of a family (oo, ooo), in the domain's own pattern. */
export function createHandleFoldMesh(family, domain) {
  const { sheet, ...fold } = foldOf(family);
  return createFoldedSurfaceMesh({ ...fold, pos: new Float32Array(3 * sheet.n), uv: domain.uv(sheet), tri: sheet.tri });
}

const tiles = new Map();
/** The open tile of a family alone, light enough to be drawn for every copy: { uv, tri }. */
export function handleTile(family, domain) {
  if (!tiles.has(family.key)) {
    const own = openingSheet(family), sheet = handleSheet(handleWorld(family.key), 8, 14);
    tiles.set(family.key, onOpening(sheet, own));
  }
  const sheet = tiles.get(family.key);
  return { uv: domain.uv(sheet), tri: sheet.tri };
}

/** One reusable mesh. at(1) is closed, at(0) lies exactly on its texture. */
export const createDoubleMesh = (domain) => createHandleFoldMesh(DOUBLE, domain);
