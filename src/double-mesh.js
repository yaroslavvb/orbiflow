// Use the handle fold for Shape as well as Unfold. The print belongs to the
// moving sheet. Its coordinates remain fixed all the way to the flat disc.
import { buildUnfoldHandle, mapUnfoldHandle } from './unfold-handle.js';
import { clamp01 } from './unfold-scene.js';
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

/** Shared reusable folded 3D surface mesh: at(1) is closed, at(0) lies flat on its disc texture. */
export function createFoldedSurfaceMesh({ pos, uv, tri, closedPos, fillAt, getFrame }) {
  const mesh = { pos, norm: new Float32Array(pos.length), uv, tri: Uint16Array.from(tri) };
  const seams = closedSeams(closedPos);
  let last = -1;
  function at(t) {
    t = clamp01(t);
    if (t === last) return mesh;
    last = t;
    const src = fillAt(t);
    const { center, radius } = getFrame(t);
    const foldW = smooth(t / 0.2), scale = foldW / radius;
    for (let j = 0, k = 0; j < pos.length; j += 3, k += 2) {
      pos[j] = scale * (src[j] - center[0]) + (1 - foldW) * uv[k];
      pos[j + 1] = scale * (src[j + 1] - center[1]) + (1 - foldW) * uv[k + 1];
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

/** Reusable handle-fold mesh for `key` (e.g. 'h:oo', 'h:ooo'). */
export function createHandleFoldMesh(key, domain) {
  const scene = buildUnfoldHandle(key, { bakePrint: false });
  return createFoldedSurfaceMesh({
    pos: scene.pos,
    uv: domain.uv(scene.hyp.mesh),
    tri: scene.M.tri,
    closedPos: mapUnfoldHandle(scene, 1).pos,
    fillAt: (t) => { if (t !== scene.t) mapUnfoldHandle(scene, t); return scene.pos; },
    getFrame: () => scene.frame,
  });
}

/** One reusable mesh. at(1) is closed, at(0) lies exactly on its texture. */
export const createDoubleMesh = (domain) => createHandleFoldMesh('h:oo', domain);
