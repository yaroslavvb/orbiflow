// rule.js: the gas's law, and the same law backward.
//
// A gas of particles that hop on a hexagonal lattice and collide, after Frisch, Hasslacher and Pomeau. A node has
// sixteen places: six that move, one along each direction, and ten at rest. A place holds a label of four bits: 0 nothing,
// 1 a plain particle, 2 to 15 a particle with ink. A node is 64 bits, and the gas is these bits and nothing else.
//
// One step is made of moves that each lose nothing, because each only rearranges the states a gas can be in:
//   hop      every moving particle goes on to the next node; at the edge of the lattice it turns back
//   mouths   while a jet blows, whoever passes through its mouth changes between plain and ink; and in the places that
//            point down the jet, nothing and a plain particle change places first
//   collide  the particles of a node are rearranged; how many there are and where they go together stays the same
// So a step has an inverse: the same moves undone, in the other order. What looks like chance is arithmetic on (node,
// step), so it need not be kept: whoever runs backward works it out again.
//
// Why ten at rest: in such a gas a swirl is carried along at g times the speed of the ink, g = (16/12)(1 - 2d)/(1 - d)
// for sixteen places filled to the part d. With one place at rest g is about a third, and the ink runs away from its own
// swirl. With ten, one fifth full, g is 1, as in a true fluid.
//
// gas.js runs this law on the processor and gas-gl.js on the graphics chip, bit for bit the same (check-gl.mjs).

import { LIP, outAndBack, rounds } from '../engine/vortex.js';

export const MOVES = 6, PLACES = 16, FULL = 0.2;
/** The six directions, a sixth of a turn apart, in half nodes and in rows; and the height of a row, in nodes. */
export const WAYS = [[2, 0], [1, 1], [-1, 1], [-2, 0], [-1, -1], [1, -1]], ROW = Math.sqrt(3) / 2;
/** Labels: nothing, plain, and the first of the inks. */
export const NONE = 0, PLAIN = 1, INK = 2, LABELS = 16;

/** Thirty-two mixed bits of a node and a key. The shader has the same lines. */
export function mix(x, y, key) {
  let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ key;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}
export const keyOf = (step, use = 0) => mix(step, use, 0x51ab1e);

// ---- collisions

const count = (v) => { let n = 0; for (; v; v &= v - 1) n++; return n; };
const filled = (s) => { const at = []; for (let k = 0; s >> k; k++) if (s >> k & 1) at.push(k); return at; };

/** Give every row a column of its own, so that the sum of their costs is the least (the Hungarian method). */
export function assign(cost) {
  const n = cost.length, u = new Float64Array(n + 1), v = new Float64Array(n + 1);
  const row = new Int32Array(n + 1), way = new Int32Array(n + 1), out = new Int32Array(n);
  for (let i = 1; i <= n; i++) {
    const least = new Float64Array(n + 1).fill(Infinity), seen = new Uint8Array(n + 1);
    let j = 0;
    row[0] = i;
    do {
      seen[j] = 1;
      let gap = Infinity, next = 0;
      for (let k = 1; k <= n; k++) if (!seen[k]) {
        const c = cost[row[j] - 1][k - 1] - u[row[j]] - v[k];
        if (c < least[k]) { least[k] = c; way[k] = j; }
        if (least[k] < gap) { gap = least[k]; next = k; }
      }
      for (let k = 0; k <= n; k++) if (seen[k]) { u[row[k]] += gap; v[k] -= gap; } else least[k] -= gap;
      j = next;
    } while (row[j]);
    for (; j; j = way[j]) row[j] = row[way[j]];
  }
  for (let j = 1; j <= n; j++) out[row[j] - 1] = j - 1;
  return out;
}

/**
 * The table of collisions. Eight places take part at a time: the six that move and two at rest, which change with two
 * others at every step. `next[s]` is what the filled places s become. `table` is what a node looks up: for s, and for the
 * way back (256 + s), eight numbers of four bits: which place the content of place 0, 1, … 7 comes from.
 *
 * Two choices are free. Which arrangement becomes which: the more a collision reverses the stress of a node, the less
 * the gas resists shear and the better a puff rolls up, so the sum of stress before times stress after is made as small as
 * it can be. And who goes where: ink spreads least when particles turn back, so the sum of velocity before times velocity
 * after is made as small as it can be.
 */
export function makeTable() {
  const table = new Uint32Array(512), next = new Uint8Array(256), classes = new Map();
  const at = (k, n) => (k < MOVES ? [Math.cos((n * Math.PI * k) / 3), Math.sin((n * Math.PI * k) / 3)] : [0, 0]), dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const way = (k) => at(k, 1), stress = (s) => filled(s).map((k) => at(k, 2)).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
  for (let s = 0; s < 256; s++) {
    const key = [count(s), ...filled(s).reduce(([x, y], k) => (k < MOVES ? [x + WAYS[k][0], y + WAYS[k][1]] : [x, y]), [0, 0])].join();
    classes.set(key, [...(classes.get(key) ?? []), s]);
  }
  for (const all of classes.values()) {
    const s = all.map(stress), to = assign(s.map((a) => s.map((b) => dot(a, b))));
    all.forEach((state, i) => { next[state] = all[to[i]]; });
  }
  for (let s = 0; s < 256; s++) {
    const t = next[s], a = filled(s), b = filled(t), to = assign(a.map((i) => b.map((j) => dot(way(i), way(j)))));
    // an empty place is given the content of an empty one
    const from = new Uint8Array(8).fill(filled(~s & 255)[0] ?? 0), home = new Uint8Array(8).fill(filled(~t & 255)[0] ?? 0);
    a.forEach((k, i) => { from[b[to[i]]] = k; home[k] = b[to[i]]; });
    for (let k = 0; k < 8; k++) { table[s] |= from[k] << (4 * k); table[256 + t] |= home[k] << (4 * k); }
  }
  return { table, next };
}

// ---- the lattice, how it starts, and where the jets blow

/** Nodes a particle can pass in a film, in units of the plane: with this many a puff goes as far as the water's. */
export const REACH = 18;
/** The snapshots of a film are this many steps apart: a whole number of them in a half and in an eighth. */
export const PARTS = 8;

/** A lattice of `fine` nodes to the plane's unit, over a plane of half width and half height `half`. */
export function lattice([w, h], fine) {
  const W = Math.ceil(2 * w * fine), H = Math.ceil((2 * h * fine) / ROW), steps = 2 * PARTS * Math.round((REACH * fine) / (2 * PARTS));
  return { W, H, fine, steps, middle: [(W - 0.5) / 2, ((H - 1) / 2) * ROW] };
}

/** The gas at rest: at every node two particles at rest and as many moving one way as the other, so nothing blows yet and
 *  the gas is as even as it can be. Two words for each node: places 0 to 7, and 8 to 15. */
export function start(W, H) {
  const gas = new Uint32Array(2 * W * H), pairs = [], key = keyOf(0, 7), some = Math.round(FULL * 256);
  for (let a = 0; a < 10; a++) for (let b = 0; b < a; b++) pairs.push([a, b]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const h = mix(x, y, key), at = 2 * (y * W + x);
    for (let k = 0; k < 3; k++) if ((h >>> (8 * k) & 255) < some) gas[at] |= 0x1001 << (4 * k);
    for (const k of pairs[((h >>> 24) * pairs.length) >> 8]) gas[at + (k > 1 ? 1 : 0)] |= PLAIN << (4 * (k > 1 ? k - 2 : k + 6));
  }
  return gas;
}

/** Seconds of a jet's own time in which it blows its light tone, and then its deep one. */
const TONE = 0.2;

/**
 * What the jets of one kind (dir 1 or -1) do to their gas. `map` says for each node, for each way k a particle can have
 * come in, whose mouth lies across that way: the first label of that jet in bits 4k to 4k + 3, and in bit 24 + k whether
 * the way leads down the jet. `boxes` are the parts of the lattice where the map is not empty, [x, y, x end, y end].
 */
export function plan(jets, lat, { T, dir, home = false }) {
  const { W, H, fine, steps, middle } = lat, map = new Uint32Array(W * H), mine = [];
  jets.forEach((jet, i) => { if (home ? dir > 0 : !jet.time || jet.time === dir) mine.push({ i, jet: home ? outAndBack(jet, T) : jet }); });
  const tones = 2 * mine.length <= LABELS - INK ? 2 : 1, ways = WAYS.map(([a, b]) => [a / 2, b * ROW]);
  mine.forEach((m, n) => {
    const { jet } = m, c = Math.cos(jet.angle), s = Math.sin(jet.angle), X = jet.x * fine + middle[0], Y = jet.y * fine + middle[1], lip = MOUTH * fine;
    const dx = Math.abs(s) * lip + 2, dy = Math.abs(c) * lip + 2, within = (v, most) => Math.min(most, Math.max(0, Math.ceil(v)));
    const box = [within(X - dx, W), within((Y - dy) / ROW, H), within(X + dx, W), within((Y + dy) / ROW, H)];
    m.label = INK + n * tones; m.tones = tones; m.box = box;
    m.push = Math.min(0xffffffff, Math.round(Math.min(1, (jet.speed ?? 1) ** 2) * 2 ** 32));
    m.rounds = rounds(jet, { T, loop: false }).map((r) => r.map((t) => Math.round((t * steps) / T)));
    for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) {
      const u = x + (y & 1) / 2 - X, v = y * ROW - Y, a = u * c + v * s, b = v * c - u * s;
      ways.forEach(([p, q], k) => {
        const da = p * c + q * s, db = q * c - p * s, before = a - da;
        if ((a >= 0) === (before >= 0) || Math.abs(b - (a / da) * db) >= lip || map[y * W + x] >> (4 * k) & 15) return;
        map[y * W + x] |= (m.label << (4 * k)) | (a >= 0 ? 1 << (24 + k) : 0);
      });
    }
  });
  return { mine, map };
}
/** Half the width of a mouth: a little less than the water's lips, for the gas drags some of its surroundings along. */
const MOUTH = 0.65 * LIP;

/** The jets that blow in a step: writes for each label the ink it stands for now and how often it pushes, and returns
 *  the boxes of their mouths. */
export function blowing({ mine }, step, steps, T, out, at = 0) {
  const boxes = [];
  out.fill(0, at, at + 2 * LABELS);
  for (const { label, tones, box, push, rounds: all } of mine) {
    const round = all.find(([a, b]) => step >= a && step < b);
    if (!round) continue;
    out[at + 2 * label] = label + (Math.floor(((step - round[0]) * T) / steps / TONE) % tones);
    out[at + 2 * label + 1] = push;
    boxes.push(box);
  }
  return boxes;
}
