// torus-unfold.js — the donut of o as Unfold opens it, for the pass that draws a surface in its print (gl3-printed.js). Pure: no DOM, no GL.
//
// It opens as the donut is always drawn to open, and as The Twist of O has it: cut once across, its centreline straightens, which makes it a tube; cut along the side that faces the eye, the tube opens and lies flat.
// Closed it is the stage's own drawing (gl3-model.js, emitTorus), whose grid this mesh has point for point, so the press changes nothing; its two cuts are the grid's two doubled edges. What it opens into
// is one repeat of the print (torus-print.js, periodCell): where the copies have colours or times of their own that is more than one tile, for the donut wears no less.
//
// Until Thu 24 Dec 2026 the stage's own shader rolled it out, alone of all surfaces: it had no coloured edges, its copies came in another order, and the picture drew back to a third for them and then came
// nearer again. Now it is a sheet among the others: the same edges (open-edges.js), the same copies (open-copies.js) and the same way of the eye (open-flat.js).
//
//   torusSheet(model, cell)   -> the shape for that pass, as `printedUnfold` tells the others, or null. cell: the repeat (torusCell). It is made when the donut begins to open, and kept while the repeat stands so
//        mesh.at(t)    1 the donut, 0 flat; its frame has x to the right, y up and z to the eye that looks at the open tile
//        out, start    how large the closed one is in the stage's world, and how it stands there
//        side          2, the open tile shows the eye the donut's inside (1: where the page looks at the pattern from behind)
//        uv            where its points lie in the plane, the tile's middle at 0, as the picture has it;   view, home: from there to the repeat, and to the pattern's home

import { SHAPES, TORUS_R, TORUS_r } from './surface-shapes.js';
import { meshOf } from './surface-mesh.js';
import { fromAxes } from './turn.js';
import { lerp, smooth } from './gl-math.js';
import { I3, PLANES, mul } from './three-planes.js';
import { openCopies, seamsOf, waysOf } from './open-copies.js';
import { edgesOf } from './open-edges.js';
import { commaIn } from './open-comma.js';
import { flatCamera, flatCopies, slidAway } from './open-flat.js';
import { pictureOf, trimOf } from './open-unfold.js';
import { inversePlane } from './printed-unfold.js';
import { whole } from './in-steps.js';

const TAU = 2 * Math.PI, [LONG, SHORT] = SHAPES.torus.charts()[0].n;
const N = (LONG + 1) * (SHORT + 1), pointAt = (short, long) => short * (LONG + 1) + long;
/** The stage frames the closed donut so that half the picture's height is so many times its radius (gl3.js). */
const HALF = 0.99;
/** The open tile reaches so far from the picture's middle at its corners, and is so wide or high at the most, in the picture's half heights: as the strip of ∗∗ does (mirror-cylinder.js). */
const CORNER = 1, SIDE = 1.64;

/** An arc of so many turns, centred on what holds it, at the share v (−½ … ½) of its length, which is always that of a circle of this radius. The difference of cosines is a product of sines, so that it is as exact when it is nearly straight. */
const sinc = (x) => (Math.abs(x) < 1e-4 ? 1 : Math.sin(x) / x);
function arc(v, turns, radius) {
  const d = TAU * v, h = (d * turns) / 2, edge = (Math.PI / 2) * sinc((Math.PI / 2) * turns), mid = (d / 2) * sinc(h);
  return [radius * turns * (edge * edge - 2 * mid * mid), radius * d * sinc(2 * h)];
}

let still = null;
/** The donut's own axes as the stage has it at rest, and how large it is there. */
function atRest() {
  if (still) return still;
  const { place } = meshOf(SHAPES.torus), axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(place), scale = Math.hypot(...axes[0]);
  return (still = { scale, axes: axes.map((a) => a.map((v) => v / scale)) });
}

/** The mesh on its way, for the repeat with the sides a and b (y up), `size` times as large in the picture. The short way round the tube goes along a. */
function rolling([ax, ay], [bx, by], size) {
  const long = Math.hypot(ax, ay), A = [ax / long, ay / long], shear = A[0] * bx + A[1] * by, off = [bx - shear * A[0], by - shear * A[1]], rise = Math.hypot(...off), B = off.map((v) => v / rise);
  // (the donut's outside looks away from the eye when the tile is flat; and to it, where the tile is told as its mirror image)
  const outside = A[0] * B[1] - A[1] * B[0] > 0 ? -1 : 1;
  const pos = new Float32Array(3 * N), norm = new Float32Array(3 * N), uv = new Float32Array(2 * N), tri = new Uint16Array(6 * LONG * SHORT);
  for (let j = 0, k = 0; j <= SHORT; j++) for (let i = 0; i <= LONG; i++) {
    const p = pointAt(j, i), u = j / SHORT - 0.5, v = i / LONG - 0.5;
    uv[2 * p] = u * ax + v * bx; uv[2 * p + 1] = u * ay + v * by;
    if (j === SHORT || i === LONG) continue;
    const a = p + LONG + 1, b = p + 1;
    tri.set(outside < 0 ? [p, a, b, b, a, a + 1] : [p, b, a, a, b, a + 1], k); k += 6;
  }
  const mesh = { pos, norm, uv, tri };
  let last = -1;
  function at(t) {
    t = Math.max(0, Math.min(1, t));
    if (t === last) return mesh;
    last = t;
    // (first the ring, all of it, and then the tube. As long as the ring is drawn out, all of it is as much smaller)
    const bend = 1 - smooth(2 * (1 - t)), flat = smooth(1 - 2 * t), curl = 1 - flat, reach = bend > 0 ? Math.sin(Math.PI * Math.min(0.5, bend)) / bend : Math.PI, unit = 1 / (TORUS_r + TORUS_R * reach);
    const major = lerp(unit * TORUS_R, (rise * size) / TAU, flat), minor = lerp(unit * TORUS_r, (long * size) / TAU, flat), slant = shear * size * flat;
    const tube = Array.from({ length: SHORT + 1 }, (_, j) => { const u = j / SHORT - 0.5, turn = TAU * u * curl; return [...arc(u, curl, minor), Math.cos(turn), Math.sin(turn)]; });
    for (let i = 0; i <= LONG; i++) {
      const v = i / LONG - 0.5, [ringX, ringY] = arc(v, bend, major), turn = TAU * v * bend, c = Math.cos(turn), s = Math.sin(turn);
      for (let j = 0; j <= SHORT; j++) {
        const [x, y, nx, ny] = tube[j], k = 3 * pointAt(j, i), along = y + v * slant, up = ringY - x * s;
        pos[k] = A[0] * along + B[0] * up; pos[k + 1] = A[1] * along + B[1] * up; pos[k + 2] = outside * (x * c - ringX);
        norm[k] = A[0] * ny - B[0] * nx * s; norm[k + 1] = A[1] * ny - B[1] * nx * s; norm[k + 2] = outside * nx * c;
      }
    }
    return mesh;
  }
  // (the donut's own x is the outside's way, its y goes down along b and its z back along a)
  const { scale, axes: [X, Y, Z] } = atRest(), way = (k) => Y.map((y, i) => -B[k] * y - A[k] * Z[i]);
  return { at, side: outside < 0 ? 2 : 1, start: fromAxes(way(0), way(1), X.map((x) => outside * x)), out: scale * (TORUS_R + TORUS_r) };
}

const run = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i));
/** Its border, as open-sheet.js tells that of a sheet, round the tile: the two sides that go along a, which the copies ±b come over, and the two that go along b. */
const BORDER = [
  { side: 0, mirror: -1, points: run(SHORT, (j) => pointAt(j, 0)) }, { side: 2, mirror: -1, points: run(LONG, (i) => pointAt(SHORT, i)) },
  { side: 1, mirror: -1, points: run(SHORT, (j) => pointAt(SHORT - j, LONG)) }, { side: 3, mirror: -1, points: run(LONG, (i) => pointAt(0, LONG - i)) },
].map((b) => ({ ...b, from: b.points[0] }));
const CORNERS = BORDER.map((b) => b.from);

const NO_REST = function* () {};
/** All of it that goes by the repeat alone, and by how the picture is turned. */
function sheetOf([ax, down, bx, below]) {
  const a = [ax, -down], b = [bx, -below], plane = PLANES[0], corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [(u * a[0] + v * b[0]) / 2, (u * a[1] + v * b[1]) / 2, 1]);
  const size = Math.min(CORNER / Math.max(...corners.map((c) => Math.hypot(c[0], c[1]))), SIDE / Math.max(Math.abs(a[0]) + Math.abs(b[0]), Math.abs(a[1]) + Math.abs(b[1])));
  const slid = ([x, y], long) => [1, -1].map((s) => ({ g: [1, 0, s * x, 0, 1, s * y, 0, 0, 1], long }));
  // (each side is as long as the other pair is apart, along itself)
  const sides = [...slid(b, Math.hypot(...a)), ...slid(a, Math.hypot(...b))], ways = waysOf(plane, sides, [], corners), { at, ...stands } = rolling(a, b, size), { uv } = at(1);
  const trim = whole(trimOf({ n: N, at: (t, pos) => pos.set(at(t).pos), unit: 1, shut: 1 / HALF }, stands.start, NO_REST));
  const copiesTo = (far) => openCopies({ plane, sides, mirrors: [], ring: corners, reach: far }, NO_REST);
  return {
    id: 'torus', mesh: { at }, ...stands, leans: true, centre: [0, 0, 0], turn: 0, trim, uv, size,
    copies: whole(flatCopies({ size, copiesTo })), camera: flatCamera(size, I3, 0), edges: edgesOf(BORDER, seamsOf(plane, sides, ways, corners), CORNERS), comma: commaIn(corners, [[0, 0]]),
    flat: { uv: Float32Array.from(corners.flatMap((c) => [c[0], c[1]])), tri: Uint16Array.from(stands.side === 2 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) },
  };
}

let kept = null, told = null;
/** hand: what a hand has done with it since it lay flat (open-hand.js). The tile stands in the middle of the picture at the end, and a hand moves it from there with its print. */
export function torusSheet(model, cell, hand = null) {
  if (!cell?.basis) return null;
  // (two fingers turn the tile, and what it is made of stays: it is turned once, and not by its own sides too)
  const basis = hand?.basis ?? cell.basis, word = basis.map((v) => v.toFixed(9)).join();
  if (kept?.word !== word) kept = { word, sheet: { ...sheetOf(basis), basis } };
  // (a slide of the pattern moves the print over it, and nothing else)
  if (told?.sheet !== kept.sheet || told.cell !== cell || told.seen !== model.st.view || told.hand !== hand) {
    const by = hand?.by ?? I3;
    // (near, from: where it lies in the Pattern now, and how that lies seen from it, as open-unfold.js has them; seen: the picture is an earlier one, and it lay so then: torus-print.js, drawnFrom)
    const home = mul(inversePlane(model.st.view), by);
    told = { sheet: kept.sheet, cell, seen: model.st.view, hand, shape: { ...kept.sheet, view: mul(pictureOf(cell), cell.seen ?? by), goes: I3, near: by, home, from: inversePlane(home), ...(hand && { whole: (_, corners) => slidAway(kept.sheet.copies, by, corners) }) } };
  }
  return told.shape;
}
