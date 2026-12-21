// A smaller generating set is offered only with a spelling for each
// original generator. Transform both directions so a saved assignment
// and every relation can be read in either set of coordinates.
import { I3, invIso, matDiff, mul } from '../math.js';
import { describeIso, reverse, substitute } from './motions.js';

const key = (M) => M.map((v) => Math.round(v * 1e5)).join(',');

// Meet in the middle. If target·B = A then A B⁻¹ spells target.
// This bounded search is optional. Missing a shortcut can never weaken
// the relations of the standard set.
function spell(kind, gens, targets) {
  const letters = gens.flatMap(({ M }, i) => {
    const back = invIso(kind, M);
    return matDiff(M, back) < 1e-7
      ? [[i + 1, M]]
      : [
          [i + 1, M],
          [-i - 1, back],
        ];
  });
  const paths = [{ M: I3, word: [] }],
    known = new Map([[key(I3), []]]);
  const result = targets.map(() => null);
  let next = 0;
  for (let depth = 0; depth < 6 && next < paths.length; depth++) {
    for (const end = paths.length; next < end && paths.length < 800; next++) {
      const p = paths[next];
      for (const [i, G] of letters) {
        if (i === -p.word.at(-1)) continue;
        const M = mul(p.M, G);
        const hash = key(M);
        if (known.has(hash)) continue;
        const word = [...p.word, i];
        known.set(hash, word);
        paths.push({ M, word });
      }
    }
    targets.forEach(({ M }, i) => {
      if (result[i]) return;
      for (const path of paths) {
        const a = known.get(key(mul(M, path.M)));
        if (!a) continue;
        const word = a.concat(reverse(path.word));
        const check = word.reduce((m, l) => {
          const g = gens[Math.abs(l) - 1].M;
          return mul(m, l > 0 ? g : invIso(kind, g));
        }, I3);
        if (matDiff(M, check) < 1e-6) {
          result[i] = word;
          break;
        }
      }
    });
    if (result.every(Boolean)) return result;
    if (paths.length >= 800) break;
  }
}

function* candidates(gens) {
  const letters = gens.map((_, i) => i + 1);
  // A useful replacement often combines two mirrors into a rotation.
  // Try the short changes first, leaving single letters in their order.
  const k = letters.length;
  const except = (...drop) => letters.filter((i) => !drop.includes(i)).map((i) => [i]);
  // With several cusps keep the nearest and farthest as landmarks.
  const middle = (i) =>
    gens[i - 1].what.type === 'limit' && gens[i - 2]?.what.type === 'limit' && gens[i]?.what.type === 'limit';
  for (const i of letters.slice().sort((a, b) => middle(b) - middle(a))) yield except(i);
  for (let j = k; j >= 2; j--) for (let i = j - 1; i >= 1; i--) yield [...except(i, j), [i, j]];
  if (k === 3) {
    for (const i of letters) {
      const [a, b] = except(i);
      yield [
        [i, ...a],
        [i, ...b],
      ];
    }
    for (const i of letters) yield [[i], letters];
  }
}

export function smallerBasis(kind, { gens, relations }) {
  if (gens.length < 3 || gens.length > 5) return [];
  // Every Z/2 character of the original group has to remain visible.
  const parity = (w) => w.reduce((s, l) => s ^ (1 << (Math.abs(l) - 1)), 0);
  const seen = [0];
  for (const w of relations) {
    const v = parity(w);
    if (!seen.includes(v)) seen.push(...seen.map((x) => x ^ v));
  }
  if (seen.length === 1) return [];
  for (const words of candidates(gens)) {
    const span = seen.slice();
    for (const word of words) {
      const v = parity(word);
      if (!span.includes(v)) span.push(...span.map((x) => x ^ v));
    }
    if (span.length < 2 ** gens.length) continue;
    const proposed = words.map((word, i) => {
      const M = word.reduce((m, l) => mul(m, gens[l - 1].M), I3);
      return { word, M, matrix: M, what: describeIso(kind, M), name: String.fromCharCode(97 + i) };
    });
    const standard = spell(kind, proposed, gens);
    if (!standard) continue;
    const loops = relations.map((w) => substitute(w, standard));
    words.forEach((w, i) => loops.push([...substitute(w, standard), -i - 1]));
    return [{ gens: proposed, standard, relations: loops }];
  }
  return [];
}
