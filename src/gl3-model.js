// gl3-model.js: another drawing of the whole surface on the stage (surface-shapes.js), as one piece of a pose:
// { shape: 'model', model: 'boy', made }. made: its mesh and its lines (surface-mesh.js, madeOf), which a worker makes (surface-maker.js). The stage lays it into its own mesh (gl3-figure.js, lay) as it does a plate or a
// tube, and so it is turned, lit and smeared as the figure is, with the figure's inks.
//
// What the colours say, as on the figure:
//   - a closed drawing shows its outside, in the colour of the figure's outside. Where it passes through itself runs a red line, as along the seam of the figure's cross-cap, with a bead where a line ends: at a pinch, or
//     where three sheets meet.
//   - a sheet with two sides and a rim shows the figure's two colours, its outside and its inside. So does a closed one that passes through itself so far that an eye outside it sees its inside too (`both`): Morin's
//     sphere, half way through being turned inside out, the figure-eight torus, and Bonnet's pair.
//   - a sheet with one side has no two colours to keep apart, and is drawn in one: as the figure's own Möbius band.
//   - a rim is a red rail, as a mirror's is on the figure.
//   - a line that lies on the sheet, the edge of a tile or a circle, is cut into it in its own colour, deep. (Red says that something is no plain sheet there.)
//   - an end that runs on for ever is no mirror. A wide one is cut off along a thin cord in the page's ink; a horn
//     fades, as the figure's own cusps do (the mesh's `left`). Until Mon 28 Dec 2026 Costa's surface stood in three red rings.
//     Which of the two a rim is, the surface says that the drawing stands for (surface-views.js, `cords`): the film in the
//     Borromean rings is o∗∗∗ with its wire, and o∞∞∞ without. Where nothing is said it is as the drawing was made (`ends`).

import { movingShapes } from './printed-shapes.js';
import { homeEye, meshOf } from './surface-mesh.js';
import { upIn } from './gl3-printed.js';
import { axesOf, leanOf, qconj, qmul } from './turn.js';
import { dot3 } from './gl-math.js';
import { tubePlace } from './rim.js';
import { plateToWorld } from './figure-plate.js';
import { TORUS } from './torus-shape.js';
import { extrudeCurve, mirrorCol, roundOff } from './gl3-mesh.js';
import { CORD, LINE, RAIL, SEAM, SEAM_BEAD, cordCol, lineCol } from './drawing-lines.js';

/** The room that the stage leaves round the page's own shape: its frame is this much wider than the shape reaches. */
export const ROOM = 1.1;
/**
 * And round another drawing (BESIDE), with how far above its middle the eye looks, as a share of its reach (ABOVE). The page's keys lie over the top of the stage, and hid the point of all that was tall; and it has to stand clear of the
 * stage's foot. (1.1 and 0.11 on the evening of Mon 28 Dec 2026: the gyroid touched the window's foot on the laptop, and was cut on a phone, with 140 px of room above it.)
 */
export const BESIDE = 1.13, ABOVE = 0.085;

const _p = [0, 0, 0], _n = [0, 0, 0];

/** The pose of a drawing alone. made: its mesh and lines (a printed shape has none: the page's own sheet is drawn there; the donut is the page's own). cords: its rims are ends that run on for ever, not mirrors. */
export function modelPose(id, made = id === 'torus' ? meshOf(TORUS) : null, cords) {
  if (!made && !movingShapes[id]) return null;
  if (!made) return posedAs(id, [0, 0, 0], ROOM, upIn(id));
  // (the donut opens under Unfold and is cut where it stands: it keeps to the middle)
  const { up } = homeEye(), above = id === 'torus' ? 0 : ABOVE * made.radius;
  return posedAs(id, made.centre.map((c, i) => c + above * up[i]), made.radius * (id === 'torus' ? ROOM : BESIDE), { made, cords, up: made.up });
}
/** A pose of one piece that is the drawing `id`, framed by a ball. */
export function posedAs(id, centre, radius, more = null) {
  const piece = { id: 0, shape: 'model', model: id, c: [0, 0, 0], R: 0, ends: [], ...more };
  return { pieces: [piece], byId: { 0: piece }, centre, radius, tubes: [], model: id };
}
/** Which way is up in the page's own figure, in the stage's axes: the stage's own, for a ball, a plate and all that is made of them; but a tube and the dome of ∗ lean, to the eye at home or from it, to be seen from where they are best seen, and there it is the axis and the pole. */
export function upOf({ pieces: [p] }) {
  return p.shape === 'tube' ? tubePlace(p).turn([0, 0, 1]) : p.plate?.round && !p.plate.corners.length ? plateToWorld(...p.plate.round.mid) : [0, 0, 1];
}
/**
 * How far the figure of a pose leans in its picture from standing upright there, radians anticlockwise, for an eye that is turned by q: by what is up in it, and a body that faces the eye by its whole plane, its right and its up. (By the stage's own up a donut that was seen
 * from the side stood upright where it lay 30 degrees aslant; and by the up of its plane alone the two holes of oo, seen from behind, stood 36 degrees from level)
 */
export function leansIn(pose, q) {
  const { plane, up = pose ? upOf(pose) : [0, 0, 1] } = pose?.pieces[0] ?? {};
  if (plane) return leanOf(qmul(q, qconj(plane)));
  const { r, u } = axesOf(q);
  return Math.atan2(-dot3(up, r), dot3(up, u));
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
  if (p.model === 'torus') return emitTorus(G, meshOf(TORUS));
  const { made } = p;
  if (!made) return;
  const { left } = made, n = made.pos.length / 3;
  // (kind 3: its own colour, lit from whichever side it is seen; kind 1 with t = 1: the figure's outside and inside; kind 4 the same where t of it is left)
  const two = made.sides === 2 && (!made.closed || made.both), col = two ? [0, 0, 0, 0] : [th.front[0], th.front[1], th.front[2], 1], kind = !two ? 3 : left ? 4 : 1;
  G.room(n, made.tri.length);
  const b0 = G.pn();
  for (let i = 0; i < n; i++) { if (left && !two) col[3] = left[i]; layPoint(G, made, 3 * i, col, !two ? 0 : left ? left[i] : 1, kind); }
  const lay = (tri) => { for (let k = 0; k < tri.length; k += 3) G.tri(b0 + tri[k], b0 + tri[k + 1], b0 + tri[k + 2]); };
  lay(made.tri);
  // (what fades is drawn over all the rest, as the figure's own cusps are: what stands behind it is on the picture by then, and shows through)
  if (made.fades) { G.faint(made.fades.at); lay(made.fades.tri); G.faint(null); }
  // Lines of one kind, r thick. Where one stops it is rounded off, each place once (at a corner of the noperthedron six of them met as open pipes); or it has a bead there, a little thicker, that is drawn apart.
  const draw = (lines, r, col, sides, bead = 0) => {
    const ends = [];
    for (const line of lines) {
      extrudeCurve(G, line.points, line.closed, r, col, sides);
      if (!line.closed) for (const q of [line.points[0], line.points[line.points.length - 1]]) if (!ends.some((e) => Math.hypot(e[0] - q[0], e[1] - q[1], e[2] - q[2]) < 1e-3)) ends.push(q);
    }
    for (const q of ends) if (bead) beads.push({ c: q, r: bead, col }); else roundOff(G, q, r, col, sides);
  };
  const red = mirrorCol(th), cords = p.cords ?? made.ends, runsOn = (rim) => cords || rim.cord;
  // (twelve sides: with eight, a rim that turns back seen edge on showed the corners of its section)
  if (!(cords && left)) {
    draw(made.rims.filter((rim) => !runsOn(rim)), RAIL, red, 12);
    draw(made.rims.filter(runsOn), CORD, cordCol(th), 12);
  }
  draw(made.lines, LINE, lineCol(th), 6);
  // (a bead at a pinch, or where three sheets meet. A polyhedron's lines run from edge to edge, up to eighty of them: beads made matches of them)
  draw(made.seams, SEAM, red, 8, made.flat ? 0 : SEAM_BEAD);
}
