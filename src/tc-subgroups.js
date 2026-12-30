// An index n subgroup H is the stabilizer of colour 0 in the action on G/H.
// Number the other cosets as we reach them, in generator order. This gives
// each H one table, including conjugate subgroups with different stabilizers.
// A different numbering fixing 0 changes the colouring and preserves H.
import { cayleyBall, wordOf, wordText, reduceWord, permInv, permMul, permId, imageOf } from './tc-group.js';
import { tcGroup, tcGens, tcChecker, tcFluidLimit, CLOCK_MAX_INDEX, orderWords } from './tc-kernel.js';

// Short relations prune the search. The same check used for a hand-entered
// permutation validates each result against the larger ball before we offer it.
function relations(group, gens) {
  const mats = gens.map(g => g.M), words = new Map();
  const add = w => {
    if (!w.length) return;
    const steps = w.map(([g, s]) => 2 * g + +(s < 0)).reverse();
    words.set(steps.join(','), steps);
  };
  for (const { w, n } of orderWords(group.kind, mats, group.walls.tell)) {
    if (n <= 24) add(new Array(n).fill(w).flat());
  }
  const ball = cayleyBall(group.kind, group.p0, mats, { maxDepth: 5, maxCount: 420, reach: group.reach, scale: group.scale, tell: group.walls.tell });
  const size = ball.steps.length;
  for (let i = 0; i < ball.edge.length; i++) {
    const t = ball.edge[i];
    if (t < 0) continue;
    const step = ball.steps[i % size];
    const w = wordOf(ball, Math.floor(i / size)).concat([[step.g, step.sgn]], wordOf(ball, t).reverse().map(([g, s]) => [g, -s]));
    add(reduceWord(w, ball));
  }
  return Array.from(words.values()).sort((a, b) => a.length - b.length).slice(0, 48);
}

// Walk a relator forward and backward. A single missing arrow is forced.
// Forward and inverse columns make every completed generator a bijection.
function propagate(table, width, count, words) {
  let altered;
  do {
    altered = false;
    for (const word of words) for (let c = 0; c < count; c++) {
      let i = 0, j = word.length - 1, a = c, b = c;
      while (i <= j && table[a * width + word[i]] >= 0) a = table[a * width + word[i++]];
      while (j >= i && table[b * width + (word[j] ^ 1)] >= 0) b = table[b * width + (word[j--] ^ 1)];
      if (i > j && a !== b) return false;
      if (i === j) {
        table[a * width + word[i]] = b;
        table[b * width + (word[i] ^ 1)] = a;
        altered = true;
      }
    }
  } while (altered);
  return true;
}

// The edges outside a spanning tree give generators for the stabilizer.
// The first edges are the short words a person is likely to recognize.
export function subgroupWords(perms, names) {
  const paths = [[]], queue = [0], words = new Set();
  for (const c of queue) for (let g = 0; g < perms.length; g++) {
    const dest = perms[g][c], path = [[g, 1], ...paths[c]];
    if (!paths[dest]) { paths[dest] = path; queue.push(dest); continue; }
    const inverse = paths[dest].slice().reverse().map(([i, s]) => [i, -s]);
    words.add(wordText(inverse.concat(path), names));
  }
  return [...words].sort((a, b) => a.length - b.length);
}

export function recolor(perms, order) {
  const inverse = permInv(order);
  return perms.map(p => permMul(order, permMul(p, inverse)));
}

// From the active generator colours, read which label each coset has.
// This works after a URL round trip and after editing a generator by hand.
export function cosetOrder(perms, active) {
  if (perms.length !== active.length || !perms.length || active[0].length !== perms[0].length) return null;
  const order = [0], queue = [0];
  for (const c of queue) for (let g = 0; g < perms.length; g++) {
    const dest = perms[g][c], label = active[g][order[c]];
    if (order[dest] === undefined) {
      if (order.includes(label)) return null;
      order[dest] = label;
      queue.push(dest);
    } else if (order[dest] !== label) return null;
  }
  return order;
}

export function paletteOrders(n, current) {
  const orders = [permId(n)];
  // Move each colour to the second coset, in either direction round the palette.
  for (let c = 1; c < n; c++) for (const d of [1, -1]) {
    const order = [0];
    for (let i = 0; i < n - 1; i++) order.push(1 + ((c - 1 + d * i + n) % (n - 1)));
    if (!orders.some(p => p.join() === order.join())) orders.push(order);
  }
  if (current && !orders.some(p => p.join() === current.join())) orders.push(current);
  return orders;
}

// Yield regularly so that a large group never monopolizes the open card.
// At high rank even the index-two list can grow exponentially. Keep the
// search bounded separately at every index and say when the list is partial.
export function* subgroupSearch(base, set, { time = [], rev = [], m = 1, fluid = true, maxPerIndex = 16, budget = 2400 } = {}) {
  const group = tcGroup(base), gens = tcGens(base, set), list = [];
  if (!group || !gens?.length) return { list, limited: false };
  const limit = fluid ? tcFluidLimit(base) : CLOCK_MAX_INDEX;
  const width = gens.length * 2, words = relations(group, gens), check = tcChecker(base, set);
  let limited = false;
  for (let n = 2; n <= 8; n++) {
    if ((group.kind === 'S' || base.rosette) && group.els.length % n) continue;
    let left = budget, found = 0;
    function* visit(table, count) {
      if (--left < 0 || found === maxPerIndex) { limited = true; return; }
      if (!(left % 32)) yield;
      if (!propagate(table, width, count, words)) return;
      let i = 0;
      while (i < width * count && table[i] >= 0) i += 2;
      if (i < count * width) {
        const from = Math.floor(i / width), inverse = (i % width) ^ 1;
        for (let to = 0; to < Math.min(count + 1, n); to++) {
          if (table[to * width + inverse] >= 0) continue;
          const next = table.slice();
          next[i] = to;
          next[to * width + inverse] = from;
          yield* visit(next, Math.max(count, to + 1));
          if (left < 0 || found === maxPerIndex) { limited = true; break; }
        }
        return;
      }
      if (count !== n) return;
      const perms = gens.map((_, g) => Array.from({ length: n }, (_, c) => table[c * width + 2 * g]));
      // (a generator that turns time round keeps doing so: the image's size, which the prints' limits go by, counts it)
      const images = perms.map((p, g) => (rev[g] ? { p, t: time[g] || 0, r: 1 } : { p, t: time[g] || 0 }));
      if (!imageOf(images, m, limit)) return;
      yield;
      if (!check(images, m).ok) return;
      list.push({ n, perms });
      found++;
    }
    yield* visit(new Int8Array(n * width).fill(-1), 1);
  }
  return { list, limited };
}
