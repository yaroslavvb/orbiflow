// gl3-model.js: another drawing of the whole surface on the stage (surface-shapes.js), as one piece of a pose:
// { shape: 'model', model: 'boy' }. The stage lays it into its own mesh (gl3-figure.js, lay) as it does a plate or a
// tube, and so it is turned, lit and smeared as the figure is, with the figure's inks.
//
// What the colours say, as on the figure:
//   - a closed drawing shows its outside, in the colour of the figure's outside. (All that an eye outside a closed
//     drawing can see of it faces out, also where it passes through itself.) Where it passes through itself runs a red
//     line, as along the seam of the figure's cross-cap, with a bead where a line ends: at a pinch, or where three
//     sheets meet.
//   - a sheet with two sides and a rim shows the figure's two colours, its outside and its inside.
//   - a sheet with one side has no two colours to keep apart, and is drawn in one: as the figure's own Möbius band.
//   - a rim is a red rail, as a mirror's is on the figure.
//   - an end that runs on for ever (`ends`) is no mirror. A wide one is cut off along a thin cord in the page's ink; a horn
//     fades, as the figure's own cusps do (the mesh's `left`). Until Mon 28 Dec 2026 Costa's surface stood in three red rings.

import { movingShapes } from './printed-shapes.js';
import { SHAPES } from './surface-shapes.js';
import { meshOf, rimsOf, seamsOf } from './surface-mesh.js';
import { extrudeCurve, mirrorCol, RAIL } from './gl3-mesh.js';

/** How thick the line is where a drawing passes through itself, and how large the bead at its end. */
export const SEAM = 0.021, SEAM_BEAD = 0.034;
/** How thick the cord is where a wide end is cut off, and its colour: the page's ink, let down a little by the sheet's own. */
export const CORD = 0.019;
export const cordCol = (th) => { const ink = th.ink || [0.13, 0.13, 0.16], front = th.front || [0.5, 0.79, 0.75]; return ink.map((v, i) => 0.78 * v + 0.22 * front[i]); };
/** The room the stage leaves round a drawing: its frame is this much wider than the drawing reaches. */
export const ROOM = 1.1;

const _p = [0, 0, 0], _n = [0, 0, 0];

/** The piece of a pose that is this drawing, and the pose of it alone. */
export function modelPose(id) {
  const shape = SHAPES[id];
  if (!shape && !movingShapes[id]) return null;
  const mesh = shape ? meshOf(shape) : { centre: [0, 0, 0], radius: 1 };
  return posedAs(id, mesh.centre, mesh.radius * ROOM);
}
/** A pose of one piece that is the drawing `id`, framed by a ball. */
export function posedAs(id, centre, radius) {
  const piece = { id: 0, shape: 'model', model: id, c: [0, 0, 0], R: 0, ends: [] };
  return { pieces: [piece], byId: { 0: piece }, centre, radius, tubes: [], model: id };
}

/** The point of a drawing's mesh that begins at o in its lists, laid into the stage's. */
function layPoint(G, { pos, nrm }, o, col, t, kind) {
  _p[0] = pos[o]; _p[1] = pos[o + 1]; _p[2] = pos[o + 2];
  _n[0] = nrm[o]; _n[1] = nrm[o + 1]; _n[2] = nrm[o + 2];
  G.put(_p, _n, col, t, kind);
}

// The last strip round each circle meets the first at the very same points and normals. Give it its own
// texture coordinates there (1 instead of 0), so the final triangles cover one strip of the print like all
// the others. The welded mesh stays as it was. Across the canvas is the short circle v, down it the long u.
function emitTorus(G, mesh) {
  const [base, rows, cols] = mesh.grids[0], stride = cols + 1, start = G.pn(), uv = [0, 0, 0, 1];
  G.room(stride * (rows + 1), 6 * cols * rows);
  for (let j = 0; j <= rows; j++) {
    uv[0] = j / rows;
    for (let i = 0; i <= cols; i++) {
      uv[1] = i / cols;
      layPoint(G, mesh, 3 * (base + (j % rows) * cols + (i % cols)), uv, 0, 6);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = start + j * stride + i, e = a + stride;
    G.tri(a, a + 1, e);
    G.tri(a + 1, e + 1, e);
  }
}

/** Lay the drawing into the stage's mesh. */
export function emitModel(G, p, deco, th, beads) {
  const shape = SHAPES[p.model];
  if (!shape) return;
  const mesh = meshOf(shape), { tri } = mesh, n = mesh.pos.length / 3;
  if (p.model === 'torus') return emitTorus(G, mesh);
  // (kind 3: its own colour, lit from whichever side it is seen; kind 1 with t = 1: the figure's outside and inside; kind 4 the same where t of it is left)
  const two = shape.sides === 2 && !shape.closed, { left } = mesh, col = two ? [0, 0, 0, 0] : [th.front[0], th.front[1], th.front[2], 1], kind = !two ? 3 : left ? 4 : 1;
  G.room(n, tri.length);
  const b0 = G.pn();
  for (let i = 0; i < n; i++) { if (left && !two) col[3] = left[i]; layPoint(G, mesh, 3 * i, col, !two ? 0 : left ? left[i] : 1, kind); }
  // (what fades is laid last: what stands behind it is on the picture by then, and shows through)
  const whole = (k) => !left || (left[tri[k]] >= 1 && left[tri[k + 1]] >= 1 && left[tri[k + 2]] >= 1);
  for (const solid of left ? [true, false] : [true]) for (let k = 0; k < tri.length; k += 3) if (whole(k) === solid) G.tri(b0 + tri[k], b0 + tri[k + 1], b0 + tri[k + 2]);
  const red = mirrorCol(th);
  if (!(shape.ends && left)) for (const rim of rimsOf(mesh)) extrudeCurve(G, rim.points, true, shape.ends ? CORD : RAIL, shape.ends ? cordCol(th) : red, 8);
  const ends = [];
  for (const line of seamsOf(shape)) {
    extrudeCurve(G, line.points, line.closed, SEAM, red, 8);
    if (line.closed) continue;
    for (const q of [line.points[0], line.points[line.points.length - 1]]) if (!ends.some((e) => Math.hypot(e[0] - q[0], e[1] - q[1], e[2] - q[2]) < 1e-3)) ends.push(q);
  }
  for (const q of ends) beads.push({ c: q, r: SEAM_BEAD, col: red });
}
