// fluid-piece-rows.js — which part of the grid of a hyperbolic piece has any of the piece, row by row, for the ink that a closed figure wears (plan-surface.js, coatInk).
//
// The grid is a box about the piece, and a third to a half of its cells lie beside it: they are copies of what lies on it, for the few that a step reads over a wall. Of an ink of 1,408 cells a side nobody missed the time that they took. As fine as the
// figure is seen it is twice as many, and the passes that carry it are drawn over the piece alone, and over what a step may read beside it (Wed 30 Dec 2026: on oo that is seven tenths of the grid).
//
//   ROWS, WHOLE                     into so many the grid is cut from its lower side up; and what is told of them where all of it is wanted, for one triangle over it (fluid-gl-grids.js, blitRows)
//   pieceRows(domain)               two numbers to each: from where to where across it, 0 to 1, it has any of the piece or of AROUND it; 0 0: nothing
//   ROWS_VS                         the vertices of a pass over those rows (uRows), six to each: drawn as ROWS * 6 of them, or as the 3 of WHOLE
//
// Pure but for the shader's words: no DOM, no GL.

import { GLSL_HEAD } from './gl-utils.js';
import { clipKleinDomain, kleinToPoincare } from './fluid-domain-poly.js';

export const ROWS = 64;
/** (No row begins there) */
export const WHOLE = Float32Array.of(-1, -1);
/** So much of the grid's side beside the piece is the ink's too: a step reads over a wall as far as its flow goes in it, some 25 cells of 2,048 at the most, and the mean of the ink's light a little farther. */
const AROUND = 0.03;
/** Each wall is followed in so many steps, for in Poincaré's disc it is bent. */
const STEPS = 16;

export function pieceRows({ walls, domCenter: [cx, cy], domHalf: [hx, hy] }) {
  const rows = new Float32Array(2 * ROWS), poly = clipKleinDomain(walls);
  if (!poly) { for (let k = 0; k < ROWS; k++) rows[2 * k + 1] = 1; return rows; }
  const lo = new Float64Array(ROWS).fill(Infinity), hi = new Float64Array(ROWS).fill(-Infinity), within = (v) => Math.max(0, Math.min(1, v));
  /** A place of Klein's disc on the grid. (What lies past the rim, by the polygon that a corner at infinity ends in, lies on it) */
  const onGrid = (x, y) => { const r = Math.hypot(x, y), k = r > 1 ? 1 / r : 1, [u, v] = kleinToPoincare([k * x, k * y]); return [within(0.5 + (u - cx) / (2 * hx)), within(0.5 + (v - cy) / (2 * hy))]; };
  poly.P.forEach(([ax, ay], i) => {
    const [bx, by] = poly.P[(i + 1) % poly.P.length];
    let was = onGrid(ax, ay);
    for (let s = 1; s <= STEPS; s++) {
      const t = s / STEPS, now = onGrid(ax + t * (bx - ax), ay + t * (by - ay)), left = Math.min(was[0], now[0]) - AROUND, right = Math.max(was[0], now[0]) + AROUND;
      const from = Math.max(0, Math.floor((Math.min(was[1], now[1]) - AROUND) * ROWS)), to = Math.min(ROWS - 1, Math.floor((Math.max(was[1], now[1]) + AROUND) * ROWS));
      for (let k = from; k <= to; k++) { if (left < lo[k]) lo[k] = left; if (right > hi[k]) hi[k] = right; }
      was = now;
    }
  });
  for (let k = 0; k < ROWS; k++) if (hi[k] > lo[k]) { rows[2 * k] = within(lo[k]); rows[2 * k + 1] = within(hi[k]); }
  return rows;
}

export const ROWS_VS = `${GLSL_HEAD}uniform vec2 uRows[${ROWS}];
void main() {
  int row = gl_VertexID / 6, corner = gl_VertexID % 6;
  vec2 at = vec2(corner == 0 || corner == 3 || corner == 5 ? uRows[row].x : uRows[row].y, float(row + (corner == 2 || corner > 3 ? 1 : 0)) / ${ROWS}.0);
  // (one triangle, as every other pass has over all of its picture: in rows a card works out the pixels along the slope of each twice, a tenth more of them in all)
  if (uRows[0].x < 0.0) at = vec2(corner == 1 ? 2.0 : 0.0, corner == 2 ? 2.0 : 0.0);
  gl_Position = vec4(2.0 * at - 1.0, 0.0, 1.0);
}`;
