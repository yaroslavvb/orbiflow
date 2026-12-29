// Dye samples for the same generators as fluid-hold-gl.js. The coordinates
// belong to the simulation texture and stay fixed as the camera moves.
import { foldPoint } from './fluid-domain-splats.js';
import { apply, fromDisc, toDisc } from './hyp.js';

const ROWS = 32, STRIDE = 8;
const fract = x => x - Math.floor(x);
const finite = (a, n) => a?.length === n && typeof a.every === 'function' && a.every(Number.isFinite);
const inGrid = x => x >= 0.002 && x <= 0.998;

// Stay clear of the wall tie tolerance used by worstWallGLSL. The grid also
// contains a border of copies, so an in-bounds UV alone is insufficient.
function interior(walls, q) {
  return walls.every(({ w }) =>
    q[2] * (w[2] - 1) - q[0] * w[0] - q[1] * w[1] > 1e-5 * q[2]);
}

function sourceH(domain, box, G, point) {
  // G is already in the fluid's frame, including any change of centre.
  // Stop before the smaller of the phone and desktop fold limits.
  const { q, steps } = foldPoint(domain, apply(G, point), 28);
  if (steps >= 28 || !interior(domain.walls, q)) return null;
  const [x, y] = toDisc(q);
  if (x * x + y * y >= 0.94) return null;
  return [0.5 + (x - box.cx) / (2 * box.hx), 0.5 + (y - box.cy) / (2 * box.hy)];
}

function sourceE({ M, t }, u, v) {
  return [fract(M[0] * u + M[1] * v + t[0]), fract(M[2] * u + M[3] * v + t[1])];
}

/**
 * Each row starts with x at the current Jets time. Column i+1 samples
 * g_i⁻¹ x. Compare its dye at t - slots[i].lag, recoloured by the forward
 * permutation slots[i].perm, to the current dye at x. Unused pairs are zero.
 *
 * Where time by itself moves the colours (tc-store.js, `step`) the last slot is
 * that law: x itself one beat ago, its colours a step on. It says so (`isBeat`):
 * no offset is as long as a beat.
 */
export function makeTcProbes(domain, box) {
  // (where the walls carry the colours, tc-inks.js, the ink is kept as the piece has it at home, and each pair of places has a map of its own between its two inks,
  // which a slot has no room for. Nothing is measured there: read by the slots alone the law seemed broken on every such piece with times)
  if (domain?.times) return null;
  const tc = domain?.tc, hold = tc?.hold, isH = domain?.kind === 'H';
  if (!Array.isArray(hold?.list) || !hold.list.length ||
      !Number.isFinite(tc.period) || tc.period <= 0 ||
      !Number.isFinite(hold.part) || hold.part <= 0) return null;
  if (isH) {
    if (hold.kind !== 'H' || !box || ![box.cx, box.cy, box.hx, box.hy].every(Number.isFinite) ||
        box.hx <= 0 || box.hy <= 0 || !Array.isArray(domain.walls) || !domain.walls.length ||
        !domain.walls.every(w => finite(w?.w, 3) && finite(w?.gInv, 9))) return null;
  } else if (domain.kind !== 'E' || hold.kind) return null;

  // Each row holds x and three transformed points. Interleave rows for
  // larger plans so every generator is checked in the same 512-byte read.
  const list = hold.list, slots = [], groups = Math.ceil(list.length / 3);
  if (groups > ROWS) return null;
  for (const g of list) {
    if (!g || (isH ? !finite(g.G, 9) : !finite(g.M, 4) || !finite(g.t, 2))) return null;
    const lag = g.parts * hold.part, isBeat = !!tc.step && g.parts === tc.m;
    if (!Number.isInteger(g.parts) || lag < 0 || (lag >= tc.period && !isBeat) ||
        !Array.isArray(g.p) || !g.p.length || new Set(g.p).size !== g.p.length ||
        !g.p.every(c => Number.isInteger(c) && c >= 0 && c < g.p.length)) return null;
    slots.push({ lag, perm: g.p.slice(), ...(isBeat ? { isBeat } : null) });
  }

  const uv = new Float32Array(ROWS * STRIDE);
  // (of a rosette's square the disc that is shown: its turns keep that, and carry the corners out of the square)
  const disc = domain.rosette ? 0.5 * domain.rosette.fade : Infinity;
  let count = 0;
  // The same low-discrepancy sequence as the fluid's specks. Bound the
  // search even on a very thin piece or a grid that cannot be sampled.
  for (let i = 1; i <= ROWS * 16 && count < ROWS; i++) {
    const u = fract(0.5 + i * 0.7548776662), v = fract(0.5 + i * 0.5698402910);
    if (!inGrid(u) || !inGrid(v) || Math.hypot(u - 0.5, v - 0.5) > disc) continue;
    let point;
    if (isH) {
      const x = box.cx + (2 * u - 1) * box.hx, y = box.cy + (2 * v - 1) * box.hy;
      if (x * x + y * y >= 0.94) continue;
      point = fromDisc(x, y);
      if (!interior(domain.walls, point)) continue;
    }
    const row = [u, v], first = 3 * (count % groups), end = Math.min(list.length, first + 3);
    for (let j = first; j < end; j++) {
      const g = list[j];
      const src = isH ? sourceH(domain, box, g.G, point) : sourceE(g, u, v);
      if (!src || !inGrid(src[0]) || !inGrid(src[1])) break;
      row.push(src[0], src[1]);
    }
    if (row.length !== 2 + 2 * (end - first)) continue;
    uv.set(row, count++ * STRIDE);
  }
  return count >= groups ? { uv, count, slots, period: tc.period } : null;
}
