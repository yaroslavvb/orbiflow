// ** is a strip bounded by two mirrors, periodic along x. Leave the
// world coordinates on the paper as it rolls, including both copies
// of the seam. Only the positions and normals change with the bend.
//
//   createCylinder(model, near) -> { mesh, flat, copies, camera, view, turn, side, turns, uv, edges, brims, rims, comma }
//        flat    the open strip as its copies are drawn: four corners
//        edges   its coloured edges, as any other sheet that opens has them (open-edges.js): the cut along the strip, and its two mirrors
//        brims   its two mirrors as they run round the closed figure, [[x, y, z]] in the mesh's own units; rims: their red rails while it opens (open-rims.js)
//        copies, camera   as every other tile of the plane has them (open-flat.js), told of the strip's own places
//        comma   the motif that it has under Plain (open-comma.js)
import { AREA } from './euclidean.js';
import { commaIn } from './open-comma.js';
import { openCopies } from './open-copies.js';
import { edgesOf } from './open-edges.js';
import { flatCamera, flatCopies, slidAway } from './open-flat.js';
import { createRails } from './open-rims.js';
import { whole } from './in-steps.js';
import { I3, PLANES, apply, mul } from './three-planes.js';
import { cosc, sinc } from './vendor/folding/folds/roll.js';
import { smoother as ease } from './vendor/zipper/geo/vec.js';

const COLUMNS = 160, ROWS = 12;

/** Its triangles are the same ones at every Length, by the way round that it is seen: what is told of the sheet's border is kept by them (strand-rails.js), and a hand on the Length asks for that in every picture. */
const TRIANGLES = new Map();
function trianglesOf(flip) {
  if (TRIANGLES.has(flip)) return TRIANGLES.get(flip);
  const stride = COLUMNS + 1, tri = new Uint16Array(6 * COLUMNS * ROWS);
  for (let row = 0, k = 0; row < ROWS; row++) for (let col = 0; col < COLUMNS; col++) {
    const i = row * stride + col, b = i + (flip < 0 ? stride : 1), c = i + (flip < 0 ? 1 : stride);
    tri[k++] = i; tri[k++] = b; tri[k++] = c;
    tri[k++] = c; tri[k++] = b; tri[k++] = i + stride + 1;
  }
  TRIANGLES.set(flip, tri);
  return tri;
}

function stripMesh(L, h, fit, flip) {
  const stride = COLUMNS + 1, n = stride * (ROWS + 1);
  const pos = new Float32Array(3 * n), norm = new Float32Array(3 * n);
  const uv = new Float32Array(2 * n), tri = trianglesOf(flip);
  for (let row = 0; row <= ROWS; row++) {
    for (let col = 0; col <= COLUMNS; col++) {
      const i = row * stride + col;
      uv[2 * i] = L * col / COLUMNS;
      uv[2 * i + 1] = h * row / ROWS;
    }
  }
  const mesh = { pos, norm, uv, tri };
  let last = -1;
  function at(t) {
    t = Math.max(0, Math.min(1, t));
    if (last === t) return mesh;
    last = t;
    // The arc has constant length L and subtends 2πt. Centre its depth
    // halfway between the seam and the front. sinc and cosc also give
    // the flat limit without subtracting two almost infinite radii.
    const half = Math.PI * t, depth = L / 4 * cosc(half);
    const radius = Math.hypot(L / 2 * sinc(half), depth, h / 2);
    const start = fit * Math.hypot(L / 2, h / 2);
    const scale = (start + (1 - start) * ease(t)) / radius;
    for (let col = 0; col <= COLUMNS; col++) {
      const u = 2 * col / COLUMNS - 1, x = u * L / 2, angle = u * half;
      const seam = t === 1 && Math.abs(u) === 1;
      const px = seam ? 0 : scale * x * sinc(angle), pz = scale * (depth - x * cosc(angle));
      const nx = seam ? 0 : Math.sin(angle), nz = Math.cos(angle);
      for (let row = 0; row <= ROWS; row++) {
        const j = (row * stride + col) * 3;
        pos[j] = px; pos[j + 1] = scale * flip * h * (row / ROWS - 0.5); pos[j + 2] = pz;
        norm[j] = nx; norm[j + 2] = nz;
      }
    }
    return mesh;
  }
  return { at };
}

/**
 * Its copies, over the one mirror and the other, and along it. In the tile's own frame, whose middle is at 0 and whose up is the picture's (`frame` takes the strip's own places there), so that they
 * come in the same order wherever the page looks at the pattern from; and told back in the strip's own, as the pass that draws them reads it.
 * They are made when it first opens: a hand on its Length makes a new strip in every picture, and a closed one has none.
 */
function stripCopies(L, h, fit, frame, back) {
  const move = (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1], sides = [L, -L].map((x) => ({ g: move(x, 0), long: h })), mirrors = [h, -h].map((y) => ({ g: [1, 0, 0, 0, -1, y, 0, 0, 1], long: L }));
  const ring = [[0, 0], [L, 0], [L, h], [0, h]].map(([x, y]) => apply(frame, [x, y, 1])), copiesTo = (far) => openCopies({ plane: PLANES[0], sides, mirrors, ring, reach: far }, function* () {});
  let copies = null, rest = null;
  const own = (g) => g && mul(back, mul(g, frame)), all = () => copies ?? (copies = whole(flatCopies({ size: fit, copiesTo })), rest = Array.from({ length: copies.count }, (_, i) => ({ g: copies.at(i, 1), own: i ? own(copies.at(i, 1)) : I3 })), copies);
  let about = null;
  return {
    /** (told in the tile's own frame, and back in the strip's) */
    roundTo(spots) {
      const found = all().roundTo(spots.map((p) => apply(frame, p)));
      if (about?.of !== found) { const more = Array.from({ length: found.count - copies.count }, (_, i) => own(found.at(copies.count + i))); about = { of: found, count: found.count, at: (i) => (i < copies.count ? rest[i].own : more[i - copies.count]), depth: found.depth }; }
      return about;
    },
    get count() { return all().count; }, get steps() { return all().steps; }, depth: (i) => all().depth(i), landed: (tile) => all().landed(tile),
    at: (i, tile) => { const g = all().at(i, tile); return g === rest[i]?.g ? rest[i].own : own(g); },
  };
}

/** near(V, motions, middle, stand): the copy of the tile in the pattern's view V to open onto (printed-unfold.js, nearestFlat); without it the tile's own. hand: what a hand has done with it since it lay flat (open-hand.js). */
export function createCylinder(model, near = (V) => V, hand = null) {
  if (model?.st?.key !== '**') return null;
  const L = model.st.len, h = AREA / L, move = (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1];
  // (its group's motions that turn nothing over: along the strip, and by two mirrors across it)
  const goes = hand ? hand.goes : near(model.st.view, [1, 8, 64, 512].flatMap((n) => [move(n * L, 0), move(-n * L, 0), move(0, 2 * n * h), move(0, -2 * n * h)]), [L / 2, h / 2], 0), view = hand ? mul(hand.by, goes) : goes;
  const flip = goes[0] * goes[4] < goes[1] * goes[3] ? -1 : 1;
  const fit = Math.min(1.64 / Math.max(L, h), 2 / Math.hypot(L, h));
  const { frame, back, ...body } = bodyOf(L, h, fit, flip), angle = Math.atan2(goes[3], goes[0]), way = flatCamera(fit, mul(goes, back), angle);
  // (the strip is already turned as it will lie there: the figure makes that turn as it opens)
  // (side: it rolls out with its outside to the eye, and a copy that comes over a mirror shows the other)
  return { ...body, camera: (tile, end) => (tile >= 1 ? goes : mul(way(tile, end), frame)), view, goes, turn: angle, side: 1, turns: true, ...(hand && { whole: (_, border) => slidAway(body.copies, view, border) }) };
}

/** The border of the strip, as open-sheet.js tells that of a sheet: along the one mirror, up the cut, back along the other and down. Its corners are all that a copy's edges need. */
const at = (row, col) => row * (COLUMNS + 1) + col, run = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i));
const BORDER = [
  { side: -1, mirror: 0, points: run(COLUMNS, (i) => at(0, i)) }, { side: 0, mirror: -1, points: run(ROWS, (i) => at(i, COLUMNS)) },
  { side: -1, mirror: 1, points: run(COLUMNS, (i) => at(ROWS, COLUMNS - i)) }, { side: 1, mirror: -1, points: run(ROWS, (i) => at(ROWS - i, 0)) },
];
let edges = null, kept = null;
/** All of it that does not go by the Pattern's view: the hand that moves the pattern at the end of Unfold asks for it in every frame. */
function bodyOf(L, h, fit, flip) {
  if (kept?.L === L && kept.flip === flip) return kept.body;
  // (from the strip's own places to the tile's, and back)
  const frame = [1, 0, -L / 2, 0, flip, (-flip * h) / 2, 0, 0, 1], back = [1, 0, L / 2, 0, flip, h / 2, 0, 0, 1];
  // (each copy lies flat, on its half turn about a mirror too: four corners are enough. They go round as the closed figure's own triangles do, so that a pass that tells the two sides apart has the
  // outside of the tile and of its slides before the eye, and the inside of what has come over a mirror: open-plain.js)
  const flat = { uv: Float32Array.of(0, 0, L, 0, 0, h, L, h), tri: flip < 0 ? Uint16Array.of(0, 2, 1, 1, 2, 3) : Uint16Array.of(0, 1, 2, 2, 1, 3) };
  const mesh = stripMesh(L, h, fit, flip), { pos, uv, tri } = mesh.at(1), ring = (row) => run(COLUMNS - 1, (i) => [0, 1, 2].map((k) => pos[3 * at(row, i) + k]));
  edges ??= edgesOf(BORDER, [0, 0], [at(0, 0), at(0, COLUMNS), at(ROWS, COLUMNS), at(ROWS, 0)]);
  const comma = commaIn([[0, 0], [L, 0], [L, h], [0, h]], [[L / 2, h / 2]]);
  const body = { mesh, flat, copies: stripCopies(L, h, fit, frame, back), uv, tri, edges, brims: [ring(0), ring(ROWS)], rims: createRails([BORDER[0], BORDER[2]]), comma, frame, back };
  kept = { L, flip, body };
  return body;
}
