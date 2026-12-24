// The printed surface as one sheet that folds: the closed surface of Shape at t = 1, Unfold's flat tile at t = 0. The print
// belongs to the moving sheet. Its coordinates remain fixed all the way to the flat disc.
import { foldPoints } from './unfold-handle.js';
import { handleWorld } from './unfold-handle-cell.js';
import { evenEnds, handleSheet, indicesOf, laySheet } from './handle-sheet.js';
import { handleShape } from './handle-shape.js';
import { onOpening, openingSheet } from './handle-domain.js';
import { DOUBLE } from './double-domain.js';
import { clamp01, frameOf } from './unfold-scene.js';
import { apply, inv } from './hyp.js';
import { whole } from './in-steps.js';
import { smooth } from './vendor/zipper/geo/vec.js';

// A cut has independent vertices for the two sides, with different UVs.
// Find each set that coincides when closed, once, to share its lighting.
// (Two points are one where they are the same in steps of 1e-5. The table has
// the first point of each place, plus one, at a slot that its steps give.)
export function closedSeams(pos) {
  const n = pos.length / 3, q = new Float64Array(3 * n), size = 1 << (33 - Math.clz32(n)), table = new Int32Array(size), seamOf = new Int32Array(n), seams = [];
  for (let k = 0; k < 3 * n; k++) q[k] = Math.round(pos[k] * 1e5);
  for (let i = 0; i < n; i++) {
    const x = q[3 * i], y = q[3 * i + 1], z = q[3 * i + 2], h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    for (let at = (h ^ (h >>> 16)) & (size - 1); ; at = (at + 1) & (size - 1)) {
      const j = table[at] - 1;
      if (j < 0) { table[at] = i + 1; break; }
      if (q[3 * j] !== x || q[3 * j + 1] !== y || q[3 * j + 2] !== z) continue;
      if (seamOf[j]) seams[seamOf[j] - 1].push(3 * i); else seamOf[j] = seams.push([3 * j, 3 * i]);
      break;
    }
  }
  return seams;
}

/**
 * The normals of a closed sheet, its two sides of a cut lit as one. (signs: for each seam, which of its points have their normal the other way about: over the
 * rim of a cross-cap a sheet comes back turned over. Without them the two there would undo one another, and the seam be lit at random)
 */
export function computeSeamNormals({ pos, tri, norm }, seams, signs = null) {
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
  for (let k = 0; k < seams.length; k++) {
    const group = seams[k], first = group[0], sign = signs && signs[k];
    let x = 0, y = 0, z = 0, gap = 0;
    for (let j = 0; j < group.length; j++) {
      const i = group[j], s = sign ? sign[j] : 1;
      x += s * norm[i]; y += s * norm[i + 1]; z += s * norm[i + 2];
      const dx = pos[i] - pos[first], dy = pos[i + 1] - pos[first + 1], dz = pos[i + 2] - pos[first + 2];
      gap = Math.max(gap, dx * dx + dy * dy + dz * dz);
    }
    if (gap >= 1e-4) continue;
    const share = smooth(1 - gap / 1e-4);
    for (let j = 0; j < group.length; j++) {
      const i = group[j], s = sign ? sign[j] : 1;
      norm[i] += share * (s * x - norm[i]);
      norm[i + 1] += share * (s * y - norm[i + 1]);
      norm[i + 2] += share * (s * z - norm[i + 2]);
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
 * size: how much larger than in the disc the flat sheet lies (1: just so). shut: an object that holds the closed sheet, { pos, norm },
 * for all the meshes that differ in their uv alone; the first of them that closes fills it. leaves: what the sheet is made of, for the way it opens (open-shape.js):
 * { places: every point's place in the pattern as a vector, piece: the piece it is on, 0 the whole back leaf, cellAt: its place there, the front laid on the back }.
 */
export function createFoldedSurfaceMesh({ pos, uv, tri, seams, fillAt, getFrame, size = 1, shut = null, leaves = {} }) {
  const mesh = Object.defineProperties({ pos, norm: new Float32Array(pos.length), uv, tri: indicesOf(tri, pos.length / 3), body: shut }, Object.getOwnPropertyDescriptors(leaves));
  let last = -1;
  function at(t) {
    t = clamp01(t);
    if (t === last) return mesh;
    last = t;
    if (t === 1 && shut?.pos) { pos.set(shut.pos); mesh.norm.set(shut.norm); return mesh; }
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
    if (t === 1 && shut) { shut.pos = pos.slice(); shut.norm = mesh.norm.slice(); }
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

/**
 * The sheet of a family (handle-domain.js) and how it folds, made once, in steps: none of it depends on the Lengths and the Twists, which
 * change only where the pattern lies on the sheet (its uv). The body wears the pattern at the Lengths the surface opens with.
 */
export function* foldOf(family) {
  const { key } = family;
  if (folds.has(key)) return folds.get(key);
  yield;
  const W = handleWorld(key), own = openingSheet(family), shape = handleShape(W.units.length), F = inv(own.mouth), band = (U) => apply(F, own.place(U));
  const cut = handleSheet(W, ACROSS, ALONG, evenEnds(W, ACROSS, shape, band));
  yield;
  const sheet = onOpening(cut, own), body = laySheet(sheet, shape, band), { n } = sheet;
  yield;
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
  const made = { sheet, seams: closedSeams(body), fillAt, getFrame: () => frame, shut: {} };
  folds.set(key, made);
  return made;
}

/** Reusable handle-fold mesh of a family (oo, ooo), in the domain's own pattern. */
export function createHandleFoldMesh(family, domain) {
  const { sheet, ...fold } = whole(foldOf(family));
  let places = null;
  return createFoldedSurfaceMesh({
    ...fold, pos: new Float32Array(3 * sheet.n), uv: domain.uv(sheet), tri: sheet.tri,
    // (told when they are asked for: a slider makes a mesh in every frame)
    leaves: { get places() { return places ??= domain.places(sheet); }, piece: sheet.piece, cellAt: sheet.V },
  });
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
