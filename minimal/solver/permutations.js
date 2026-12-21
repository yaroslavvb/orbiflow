import { identity, inverse } from './actions.js';

export function cycles(p) {
  const seen = new Set(),
    groups = [];
  for (let start = 0; start < p.length; start++) {
    if (seen.has(start)) continue;
    const group = [];
    for (let i = start; !seen.has(i); i = p[i]) {
      seen.add(i);
      group.push(i);
    }
    if (group.length > 1) groups.push(group);
  }
  return groups;
}

// A finite motion of order d may use only cycles whose lengths divide d.
// Cache each alphabet once. Eight colors is the largest palette (8!).
const cache = new Map();
export function choicesFor(n, { what }) {
  const d = what.type === 'mirror' ? 2 : what.order || 0;
  const key = n + ':' + d;
  if (cache.has(key)) return cache.get(key);
  const choices = [],
    p = [];
  function visit(bits) {
    if (p.length === n) {
      if (!d || cycles(p).every((c) => d % c.length === 0)) choices.push(p.slice());
      return;
    }
    for (let i = 0; i < n; i++)
      if (!(bits & (1 << i))) {
        p.push(i);
        visit(bits | (1 << i));
        p.pop();
      }
  }
  visit(0);
  cache.set(key, choices);
  return choices;
}

// Pin the clicked permutation. Only visit the relations touching a new
// choice and check them as soon as the last unknown letter is assigned.
// Search outward from the current assignment. A budget exhaustion is
// reported as "no solution found", never as permission to drop a pin.
export function repair(basis, before, index, selected) {
  const n = selected.length,
    k = before.length;
  const colors = identity(n);
  const rels = basis.gens.map((_, i) => basis.relations.filter((w) => w.some((l) => Math.abs(l) === i + 1)));
  const order = identity(k)
    .filter((i) => i !== index)
    .sort((a, b) => rels[b].length - rels[a].length);
  order.unshift(index);
  const values = [],
    back = [];
  function fits(word) {
    if (word.some((l) => !values[Math.abs(l) - 1])) return true;
    return colors.every((start) => {
      let c = start;
      for (let i = word.length - 1; i >= 0; i--) {
        const l = word[i];
        c = (l < 0 ? back : values)[Math.abs(l) - 1][c];
      }
      return c === start;
    });
  }
  let budget = 30000;
  function search(j, left) {
    if (j === k) return true;
    const i = order[j];
    function tryValue(p, move) {
      values[i] = p;
      back[i] = inverse(p);
      if (rels[i].every(fits) && search(j + 1, left - move)) return true;
      values[i] = null;
      return false;
    }
    if (i === index) return tryValue(selected, 0);
    if (tryValue(before[i], 0)) return true;
    if (left > 0) {
      for (const p of choicesFor(n, basis.gens[i])) {
        if (--budget < 0) return false;
        if (p.some((v, c) => v !== before[i][c]) && tryValue(p, 1)) return true;
      }
    }
    return false;
  }
  for (let changes = 0; changes < k && budget > 0; changes++) {
    if (search(0, changes)) return { perms: values, moved: changes > 0 };
  }
}
