// unfold-scene.js — what the scenes of Unfold share, whatever surface they open (unfold.js, -hyp, -sph, -open, -handle): the
// widths of their lines and the size of their print, where a map puts a line and a mark, how it ends, and the lines of
// the sheet itself. Pure: no DOM, no WebGL.

export const PI = Math.PI;
export const clamp01 = (v) => { const x = Number(v); return x > 0 ? (x < 1 ? x : 1) : 0; };
export const toKleinPt = (x, y, z = 0) => { const k = 2 / (1 + x * x + y * y + z * z); return [x * k, y * k, z * k]; };
export const fromKleinPt = (x, y, z = 0) => { const r2 = x * x + y * y + z * z, k = 1 / (1 + (r2 >= 1 ? 0 : Math.sqrt(1 - r2))); return [x * k, y * k, z * k]; };
export function toKleinInPlace(arr) {
  for (let i = 0; i < arr.length; i += 3) {
    const x = arr[i], y = arr[i + 1], z = arr[i + 2], k = 2 / (1 + x * x + y * y + z * z);
    arr[i] = x * k; arr[i + 1] = y * k; arr[i + 2] = z * k;
  }
}

export const PRINT_SIZE = Object.freeze({ small: 512, large: 1024 });
export const FUNNEL_FADE = 0.72;
export const UNFOLD_WIDTHS = Object.freeze({ edge: 4.5, crease: 1.6, axis: 2.2, copy: 1.1, copyMoving: 2.6, copyMirror: 2.2, rim: 1.3, waist: 1.7 });
export const EDGE_XRAY = 0.42, KALEIDO_EDGE_XRAY = 0.85, CREASE_GONE = 0.07;

export const bakeDiscSize = (D) => (Math.tanh((Math.acosh(Math.max(1, D.centre[2])) + D.radius) / 2) > 0.55 ? PRINT_SIZE.large : PRINT_SIZE.small);

export function frameOf(pos, n, size) {
  if (!n) return null;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let k = 0; k < 3 * n; k += 3) {
    const px = pos[k], py = pos[k + 1], pz = pos[k + 2];
    if (px < x0) x0 = px; if (px > x1) x1 = px;
    if (py < y0) y0 = py; if (py > y1) y1 = py;
    if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let r2 = 0;
  for (let k = 0; k < 3 * n; k += 3) {
    const dx = pos[k] - cx, dy = pos[k + 1] - cy, dz = pos[k + 2] - cz, d = dx * dx + dy * dy + dz * dz;
    if (d > r2) r2 = d;
  }
  return { center: [cx, cy, cz], radius: Math.sqrt(r2) || size };
}

/** A point (out, from o on) that a fold gives as not a number goes to nought. -> how many did, 0 or 1 */
export function mendPoint(out, o) {
  if (Number.isFinite(out[o] + out[o + 1] + out[o + 2])) return 0;
  out[o] = out[o + 1] = out[o + 2] = 0;
  return 1;
}

/** The lines and marks of a scene where `pose` puts them: pose(x, piece, h, out, o), a point of the paper at the height h over its piece. -> how many were mended */
export function poseLines(scene, pose) {
  const x = [0, 0, 0];
  let bad = 0;
  const put = (X, i, piece, h, out, o) => {
    x[0] = X[3 * i]; x[1] = X[3 * i + 1]; x[2] = X[3 * i + 2];
    pose(x, piece, h, out, o);
    bad += mendPoint(out, o);
  };
  for (const e of scene.edges) for (let i = 0, k = e.h.length; i < k; i++) put(e.X, i, e.cells[i], e.h[i], e.out, 3 * i);
  for (const c of scene.creases) for (let i = 0, k = c.X.length / 3; i < k; i++) put(c.X, i, c.cell, 0, c.out, 3 * i);
  for (const c of scene.cones) { pose(c.q, c.cell, c.h, c.p, 0); bad += mendPoint(c.p, 0); }
  return bad;
}

/** Every run of points of a mapped scene: its sheet, its lines, its marks and the line it passes through itself along. */
export function eachRun(scene, f) {
  f(scene.pos);
  for (const e of scene.edges) f(e.out);
  for (const c of scene.creases) f(c.out);
  for (const c of scene.cones) f(c.p);
  for (const a of scene.axis) f(a);
}

/** How a map of a scene to t ends: the mesh mended (bad: how many points of its lines and marks were), and its frame. */
export function settle(scene, t, bad) {
  const { pos, n } = scene;
  for (let k = 0; k < 3 * n; k++) if (!Number.isFinite(pos[k])) { bad++; pos[k] = 0; }
  scene.frame = frameOf(pos, n, scene.size);
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

export function initHypScene(scene, mapFn) {
  mapFn(scene, 0);
  scene.hyp.flat = { center: scene.frame.center.slice(), radius: scene.frame.radius };
  scene.size = scene.frame.radius / 0.7;
  return scene;
}

/** The colour of an edge that is a seam: the page's own for its seams, where the look has them. */
export const seamColour = (look, e) => (look && look.seams && e.seam >= 0 ? look.seams[e.seam % look.seams.length] : e.color);

export function pushBaseEdges(lines, scene, k, look) {
  const mx = scene.group.fold === 'disc' ? KALEIDO_EDGE_XRAY : EDGE_XRAY;
  const ink = look.ink || [0.1, 0.1, 0.12];
  // (an edge that is `open` is no edge of the surface: the sheet runs on there, and pales: unfold-open.js. A funnel's
  // waist is such an edge and a line of the surface too, the shortest way round the funnel: a thin line in ink,
  // as the page's own figure draws a waist: unfold-hyp.js.)
  for (const e of scene.edges) if (e.open && e.waist) lines.push({ points: e.out, color: ink, width: UNFOLD_WIDTHS.waist * Math.max(k, 0.85), alpha: 0.8, xray: EDGE_XRAY });
  for (const e of scene.edges) if (!e.mirror && !e.open) {
    const color = seamColour(look, e), width = UNFOLD_WIDTHS.edge * k;
    lines.push({ points: e.out, color, width, xray: EDGE_XRAY });
    if (e.arrowAlpha > 0) lines.push({ points: e.arrow, color, width, alpha: e.arrowAlpha, xray: EDGE_XRAY });
  }
  for (const e of scene.edges) if (e.mirror) lines.push({ points: e.out, color: look.mirror || ink, width: UNFOLD_WIDTHS.edge * k, xray: mx });
}
