// ** is a strip bounded by two mirrors, periodic along x. Leave the
// world coordinates on the paper as it rolls, including both copies
// of the seam. Only the positions and normals change with the bend.
//
//   createCylinder(model, near) -> { mesh, copies, camera, view, turn, uv, edges, brims, rims }
//        edges   its coloured edges, as any other sheet that opens has them (open-edges.js): the cut along the strip, and its two mirrors
//        brims   its two mirrors as they run round the closed figure, [[x, y, z]] in the mesh's own units; rims: their red rails while it opens (open-rims.js)
import { AREA } from './euclidean.js';
import { edgesOf } from './open-edges.js';
import { createRails } from './open-rims.js';
import { cosc, sinc } from './vendor/folding/folds/roll.js';
import { refl, trans } from './vendor/folding/geom.js';
import { copyState, replicationPlan } from './vendor/folding/replicate.js';
import { smoother as ease } from './vendor/zipper/geo/vec.js';

const COLUMNS = 160, ROWS = 12, LANDED = 0.8;

function stripMesh(L, h, fit, flip) {
  const stride = COLUMNS + 1, n = stride * (ROWS + 1);
  const pos = new Float32Array(3 * n), norm = new Float32Array(3 * n);
  const uv = new Float32Array(2 * n), tri = new Uint16Array(6 * COLUMNS * ROWS);
  for (let row = 0, k = 0; row <= ROWS; row++) {
    for (let col = 0; col <= COLUMNS; col++) {
      const i = row * stride + col;
      uv[2 * i] = L * col / COLUMNS;
      uv[2 * i + 1] = h * row / ROWS;
      if (col === COLUMNS || row === ROWS) continue;
      const b = i + (flip < 0 ? stride : 1), c = i + (flip < 0 ? 1 : stride);
      tri[k++] = i; tri[k++] = b; tri[k++] = c;
      tri[k++] = c; tri[k++] = b; tri[k++] = i + stride + 1;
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

function stripCopies(L, h, cols, rows) {
  // Use the same half-turns and slides as Unfold. Here the two mirror
  // lines are y=0 and y=h, regardless of where Pattern's camera stands.
  const edges = [
    { g: refl(0, h, 0), nx: 0, ny: 1, kind: 'mirror', partner: 0 },
    { g: refl(0, 0, 0), nx: 0, ny: -1, kind: 'mirror', partner: 1 },
    { g: trans(-L, 0), nx: -1, ny: 0, cls: 0, partner: 3 },
    { g: trans(L, 0), nx: 1, ny: 0, cls: 0, partner: 2 },
  ];
  const region = { cx: L / 2, cy: h / 2, hw: cols * L, hh: rows * h };
  const plan = replicationPlan({ domainArea: AREA }, { seed: [L / 2, h / 2], edges },
    { region, reach: Math.min(L, h) / 2 });
  const matrix = g => [g.a, g.b, g.tx, g.c, g.d, g.ty, 0, 0, 1];
  const rest = plan.copies.map(c => matrix(c.g));
  function at(index, tile) {
    const c = plan.copies[index];
    if (!c) return null;
    const time = tile / LANDED * plan.landed;
    if (!index || time >= c.t1) return rest[index];
    if (!(time > c.t0)) return null;
    return matrix(copyState(plan, c, time).A);
  }
  return { count: rest.length, at };
}

/** near(V, motions, middle, stand): the copy of the tile in the pattern's view V to open onto (printed-unfold.js, nearestFlat); without it the tile's own. */
export function createCylinder(model, near = (V) => V) {
  if (model?.st?.key !== '**') return null;
  const L = model.st.len, h = AREA / L, move = (x, y) => [1, 0, x, 0, 1, y, 0, 0, 1];
  // (its group's motions that turn nothing over: along the strip, and by two mirrors across it)
  const view = near(model.st.view, [1, 8, 64, 512].flatMap((n) => [move(n * L, 0), move(-n * L, 0), move(0, 2 * n * h), move(0, -2 * n * h)]), [L / 2, h / 2], 0);
  const flip = view[0] * view[4] < view[1] * view[3] ? -1 : 1;
  const fit = Math.min(1.64 / Math.max(L, h), 2 / Math.hypot(L, h));
  // Keep roughly the same number of copies across the length slider.
  // Give the short side more rows so a narrow strip still fills the view.
  const cols = Math.max(2, Math.round(5 * Math.sqrt(h / L)));
  const rows = Math.max(2, Math.round(5 * Math.sqrt(L / h)));
  const spread = Math.max(fit * 0.4, 1 / Math.min(cols * L, rows * h));
  const angle = Math.atan2(view[3], view[0]);
  const cx = view[0] * L / 2 + view[1] * h / 2 + view[2];
  const cy = view[3] * L / 2 + view[4] * h / 2 + view[5];
  // (end: how large the picture is drawn at the end. It draws back for the copies, or comes nearer after them, and never the one and then the other, as with every other flat surface: open-unfold.js, openShape)
  function camera(tile, end = 1) {
    if (tile >= 1) return view;
    // Pan only once the shader covers the whole plane. The strip is already
    // turned as it will lie there: the figure makes that turn as it opens.
    const rest = end < fit ? Math.max(end, spread) : fit, u = ease(tile / LANDED), nearer = ease((tile - LANDED) / (1 - LANDED)), v = nearer * end ** (1 - nearer);
    const scale = fit * (rest / fit) ** u * rest ** -nearer;
    const a = scale * Math.cos(angle), c = scale * Math.sin(angle);
    const b = -flip * c, d = flip * a;
    return [a, b, v * cx - (a * L + b * h) / 2,
      c, d, v * cy - (c * L + d * h) / 2, 0, 0, 1];
  }
  return { ...bodyOf(L, h, fit, flip, cols, rows), camera, view, turn: angle };
}

/** The border of the strip, as open-sheet.js tells that of a sheet: along the one mirror, up the cut, back along the other and down. Its corners are all that a copy's edges need. */
const at = (row, col) => row * (COLUMNS + 1) + col, run = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i));
const BORDER = [
  { side: -1, mirror: 0, points: run(COLUMNS, (i) => at(0, i)) }, { side: 0, mirror: -1, points: run(ROWS, (i) => at(i, COLUMNS)) },
  { side: -1, mirror: 1, points: run(COLUMNS, (i) => at(ROWS, COLUMNS - i)) }, { side: 1, mirror: -1, points: run(ROWS, (i) => at(ROWS - i, 0)) },
];
let edges = null, kept = null;
/** All of it that does not go by the Pattern's view: the hand that moves the pattern at the end of Unfold asks for it in every frame. */
function bodyOf(L, h, fit, flip, cols, rows) {
  if (kept?.L === L && kept.flip === flip) return kept.body;
  const mesh = stripMesh(L, h, fit, flip), { pos, uv } = mesh.at(1), ring = (row) => run(COLUMNS - 1, (i) => [0, 1, 2].map((k) => pos[3 * at(row, i) + k]));
  edges ??= edgesOf(BORDER, [0, 0], [at(0, 0), at(0, COLUMNS), at(ROWS, COLUMNS), at(ROWS, 0)]);
  const body = { mesh, copies: stripCopies(L, h, cols, rows), uv, edges, brims: [ring(0), ring(ROWS)], rims: createRails([BORDER[0], BORDER[2]]) };
  kept = { L, flip, body };
  return body;
}
