import { range } from '../math.js';

// Cycle notation leaves out the inks that stay in place.
export function cycles(p) {
  const seen = new Set();
  return p.flatMap((_, start) => {
    const cycle = [];
    for (let i = start; !seen.has(i); i = p[i]) {
      seen.add(i);
      cycle.push(i);
    }
    return cycle.length > 1 ? [cycle] : [];
  });
}

// A finite motion of order d may use only cycles whose lengths divide d.
// Make each list once, since the largest palette has 8! permutations.
const cache = new Map();
export function choicesFor(n, { what: { order } }) {
  const key = n + ':' + order;
  if (cache.has(key)) return cache.get(key);
  const choices = [];
  function extend(p, rest) {
    if (!rest.length && (!order || cycles(p).every((c) => order % c.length === 0))) choices.push(p);
    for (const ink of rest)
      extend(
        [...p, ink],
        rest.filter((i) => i !== ink),
      );
  }
  extend([], range(n));
  cache.set(key, choices);
  return choices;
}

// Pin the clicked permutation. Only visit the relations touching a new
// choice and check them as soon as the last unknown letter is assigned.
// Search outward from the current assignment. A budget exhaustion is
// reported as "no solution found", never as permission to drop a pin.
export function repair({ gens, relations }, before, index, selected) {
  const touching = gens.map((_, i) => relations.filter((w) => w.some((l) => Math.abs(l) === i + 1)));
  const order = range(gens.length).sort(
    (a, b) => (b === index) - (a === index) || touching[b].length - touching[a].length,
  );
  const perms = [];
  const known = (l) => perms[Math.abs(l) - 1];
  const move = (ink, l) => (l > 0 ? known(l)[ink] : known(l).indexOf(ink));
  const fits = (word) =>
    !word.every(known) || selected.every((_, ink) => word.reduceRight(move, ink) === ink);
  let budget = 30000;
  function search(depth, changes) {
    if (depth === order.length) return true;
    const i = order[depth],
      current = i === index ? selected : before[i];
    function works(p, left) {
      perms[i] = p;
      return touching[i].every(fits) && search(depth + 1, left);
    }
    if (works(current, changes)) return true;
    if (i !== index && changes > 0)
      for (const p of choicesFor(selected.length, gens[i])) {
        if (--budget < 0) break;
        if (p.some((ink, j) => ink !== current[j]) && works(p, changes - 1)) return true;
      }
    perms[i] = null;
    return false;
  }
  for (let changes = 0; changes < gens.length && budget > 0; changes++)
    if (search(0, changes)) return { perms, moved: changes > 0 };
}
