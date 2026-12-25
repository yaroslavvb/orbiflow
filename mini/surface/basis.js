// Look for a smaller set of generators of the same group. It is offered only with a
// spelling for each standard generator, so that an assignment and every relation can be
// read in either set.
import { I3, apply, mul, near } from '../math.js';
import { describeIso } from '../motions.js';
import { evaluator, letterName, reverse, substitute } from '../words.js';

function isometries(G, gens) {
  const letters = gens.map((g) => g.matrix);
  return evaluator({ one: I3, times: mul, inverse: G.inverse }, letters);
}
// Two motions of a group are the same if they take this place, off every line of symmetry, to one.
const key = (p) => p.map((v) => Math.round(v * 1e5)).join();

// Meet in the middle. If target·b = a then a·b⁻¹ spells the target.
// This bounded search is optional. Missing a shortcut can never weaken
// the relations of the standard set.
function spell(G, gens, targets) {
  const product = isometries(G, gens);
  const letters = gens.flatMap(({ matrix, what }, i) => [
    [i + 1, matrix],
    ...(what.order === 2 ? [] : [[-i - 1, G.inverse(matrix)]]),
  ]);
  const place = G.polar(0.123, 4.567);
  const paths = new Map([[key(place), { M: I3, p: place, word: [] }]]); // by where they lead
  function extend({ M, word }) {
    for (const [l, L] of letters) {
      const next = mul(M, L);
      const p = apply(next, place);
      if (l === -word.at(-1) || paths.has(key(p))) continue;
      paths.set(key(p), { M: next, p, word: [...word, l] });
    }
  }
  function find(target) {
    for (const { p, word } of paths.values()) {
      const spelling = paths.get(key(apply(target, p)))?.word.concat(reverse(word));
      if (spelling && near(target, product(spelling), 1e-6)) return spelling;
    }
  }
  let found = [];
  for (let depth = 0; depth < 6 && paths.size < 800; depth++) {
    for (const path of paths.values()) if (path.word.length === depth && paths.size < 800) extend(path);
    found = targets.map(({ matrix }, i) => found[i] ?? find(matrix));
    if (found.every(Boolean)) return found;
  }
}

// A useful replacement often combines two mirrors into a rotation.
// Try the short changes first, leaving single letters in their order.
function* candidates(gens) {
  const letters = gens.map((_, i) => i + 1);
  const without = (...drop) => letters.filter((i) => !drop.includes(i)).map((i) => [i]);
  // With several cusps keep the nearest and farthest as landmarks.
  const middle = (i) => [i - 2, i - 1, i].every((j) => gens[j]?.what.type === 'limit');
  for (const i of letters.toSorted((a, b) => middle(b) - middle(a))) yield without(i);
  for (const j of letters.toReversed()) for (let i = j - 1; i >= 1; i--) yield [...without(i, j), [i, j]];
  if (gens.length > 3) return;
  for (const i of letters) yield without(i).map(([j]) => [i, j]);
  for (const i of letters) yield [[i], letters];
}

export function smallerBasis(G, { gens, relations }) {
  if (gens.length < 3 || gens.length > 5) return;
  // Every map to Z/2 has to remain visible, so the parities of the new
  // generators and the relations together have to span all bits.
  const parity = (word) => word.reduce((bits, l) => bits ^ (1 << (Math.abs(l) - 1)), 0);
  const span = (words, start) =>
    words.map(parity).reduce((s, v) => (s.includes(v) ? s : [...s, ...s.map((x) => x ^ v)]), start);
  const product = isometries(G, gens);
  const even = span(relations, [0]);
  for (const words of candidates(gens)) {
    if (span(words, even).length < 2 ** gens.length) continue;
    const smaller = words.map((word, i) => {
      const matrix = product(word);
      return { name: letterName(i), word, matrix, what: describeIso(G, matrix) };
    });
    const standard = spell(G, smaller, gens);
    if (!standard) continue;
    const translate = (word) => substitute(word, standard);
    const loops = words.map((word, i) => [...translate(word), -i - 1]);
    return { gens: smaller, standard, relations: [...relations.map(translate), ...loops] };
  }
}
