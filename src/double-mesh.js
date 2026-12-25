// The closed body of a printed drawing (oo, ooo and the pillows of the hyperbolic plane), cut along the sides of its open tile and laid
// out in it: where each point of the sheet stands, its light, and where it lies in the pattern. How the sheet opens is open-shape.js's.
import { handleWorld } from './unfold-handle-cell.js';
import { evenEnds, handleSheet, laySheet } from './handle-sheet.js';
import { handleShape } from './handle-shape.js';
import { onOpening, openingSheet } from './handle-domain.js';
import { DOUBLE } from './double-domain.js';
import { frameOf } from './unfold-scene.js';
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
    // (at the tip of a cross-cap two halves fold back on each other: they have no way out in common, and each keeps its own)
    if (sign && x * x + y * y + z * z < 0.04 * group.reduce((sum, i) => sum + Math.hypot(norm[i], norm[i + 1], norm[i + 2]), 0) ** 2) continue;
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

/** The body of a closed sheet whose points stand at `raw`, in the ball { center, radius } that it is seen in: { pos, norm }, with the two sides of a cut in one place and lit as one. */
export function bodyAt(raw, tri, { center, radius }) {
  const seams = closedSeams(raw), pos = Float32Array.from(raw, (v, i) => (v - center[i % 3]) / radius), body = { pos, norm: new Float32Array(pos.length) };
  // (they are one to a rounding of their own as they come)
  for (const [first, ...more] of seams) for (const i of more) pos.copyWithin(i, first, first + 3);
  computeSeamNormals({ ...body, tri }, seams);
  return body;
}

/**
 * That body in one pattern, as the stage has its shapes: at() is the mesh, whose uv say where each of its points lies there. While a slider moves only the pattern on it the
 * card keeps the body (gl3-printed.js, upload, by `body`). leaves: what the sheet is made of, for the way it opens (open-shape.js): { places: every point's place in the
 * pattern as a vector, piece: the piece it is on, 0 the whole back leaf, cellAt: its place there, the front laid on the back }.
 */
export function closedMesh(body, { uv, tri, leaves }) {
  const mesh = Object.defineProperties({ ...body, uv, tri, body }, Object.getOwnPropertyDescriptors(leaves));
  return { at: () => mesh };
}

// ---- the surfaces with handles --------------------------------------------------------------------------------------------
/** How finely the sheet is cut: steps round half a tube, and along half a ring. No outline shows a facet at two device pixels to one. */
const ACROSS = 28, ALONG = 44;
const bodies = new Map();

/**
 * The sheet of a family (handle-domain.js) and its closed body (handle-shape.js), made once, in steps: none of it depends on the Lengths and the Twists, which
 * change only where the pattern lies on the sheet (its uv). The body wears the pattern at the Lengths the surface opens with.
 */
export function* bodyOf(family) {
  const { key } = family;
  if (bodies.has(key)) return bodies.get(key);
  yield;
  const W = handleWorld(key), own = openingSheet(family), shape = handleShape(W.units.length), F = inv(own.mouth), band = (U) => apply(F, own.place(U));
  const cut = handleSheet(W, ACROSS, ALONG, evenEnds(W, ACROSS, shape, band));
  yield;
  const sheet = onOpening(cut, own), raw = laySheet(sheet, shape, band);
  yield;
  // (it stands half way between its own middle, which it is turned round, and the middle of the box it fills: three holes round
  // their middle, one of them below, would stand too low in the picture)
  const center = frameOf(raw, sheet.n, 1).center.map((v) => v / 2);
  let far = 0;
  for (let i = 0; i < 3 * sheet.n; i += 3) far = Math.max(far, (raw[i] - center[0]) ** 2 + (raw[i + 1] - center[1]) ** 2 + (raw[i + 2] - center[2]) ** 2);
  const made = { sheet, body: bodyAt(raw, sheet.tri, { center, radius: Math.sqrt(far) }) };
  bodies.set(key, made);
  return made;
}

/** The body of a family (oo, ooo) in the domain's own pattern. */
export function createHandleMesh(family, domain) {
  const { sheet, body } = whole(bodyOf(family));
  let places = null;
  return closedMesh(body, {
    uv: domain.uv(sheet), tri: sheet.tri,
    // (told when they are asked for: a slider makes a mesh in every frame)
    leaves: { get places() { return places ??= domain.places(sheet); }, piece: sheet.piece, cellAt: sheet.V },
  });
}

export const createDoubleMesh = (domain) => createHandleMesh(DOUBLE, domain);
