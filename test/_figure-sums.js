// _figure-sums.js — the figure of a surface that wears its print (src/printed-unfold.js), in a line of numbers: how many points and triangles it has, a word for
// the triangles, and a sum of each of its lists of numbers, every number with a weight of its own, so that one that moves is seen.
//
// test/fixtures/figure-sums.json has the lines of the code as it was before the figures were made faster (66cb0e6b, Wed 23 Dec 2026). A change that is meant
// to change a figure writes them anew: node test/_figure-sums.js > test/fixtures/figure-sums.json
import { fileURLToPath } from 'node:url';
import { CATALOGUE } from './_unfold-start-helpers.js';
import { makeModel, parseSignature } from '../src/model.js';
import { printedShape } from '../src/printed-shapes.js';
import { printedUnfold } from '../src/printed-unfold.js';

/** Every surface of the catalogue; and of the kinds that it has none of: cone points beside handles, funnels, cross-caps with cone points, and what else was typed. */
export const SURFACES = [...new Set([...CATALOGUE, 'o2', 'o2223', 'o*333', 'oo2', 'oi2', 'o2222', 'ooooo', '2222f', '22f*', 'fff', '22222', '3333', '4444', '222222', '223*', '*2*2', '2*44', '*4444', '***', '4*', '55', '*55', '3xx', 'xxxx'])];

/** A weight between −1 and 1 for the i-th number of a list. */
const weight = (i) => { let h = Math.imul(i + 1, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); return ((h ^ (h >>> 13)) | 0) / 2 ** 31; };
const sumOf = (list) => { let s = 0; for (let i = 0; i < list.length; i++) s += weight(i) * list[i]; return s; };
const wordOf = (list) => { let h = 0x811c9dc5; for (let i = 0; i < list.length; i++) h = Math.imul(h ^ list[i], 0x01000193); return h >>> 0; };
/** All the numbers of a small thing: the lists and records of it one after another. */
const numbersOf = (v) => (typeof v === 'number' ? [v] : ArrayBuffer.isView(v) ? [...v] : v && typeof v === 'object' ? Object.values(v).flatMap(numbersOf) : []);

/** [drawing, points, triangles, their word, sums...], or [''] where the surface has no printed drawing. */
export function figureSums(sig) {
  const m = makeModel(parseSignature(sig)), id = printedShape(m), s = id && id !== 'torus' ? printedUnfold(m, { inverse: [0.5, 0.11, -0.07, -0.5] }) : null;
  if (!s) return [id];
  const painted = id.startsWith('painted'), first = s.mesh.at(1), out = [id, first.pos.length / 3, first.tri.length / 3, wordOf(first.tri)];
  // (a sheet that opens is taken at three places of its way: shut, half open, flat; a painted figure stands shut)
  for (const t of painted ? [1] : [1, 0.45, 0]) { const e = s.mesh.at(t); out.push(sumOf(e.pos), sumOf(e.norm)); }
  out.push(sumOf(first.uv), first.tile ? sumOf(first.tile) : 0, first.fade ? sumOf(first.fade) : 0);
  out.push(sumOf(numbersOf([s.view, s.home, s.stand, s.turn, s.start, s.reach, s.wide, s.centre, s.radius, s.camera(0.9)])));
  out.push(sumOf(numbersOf([s.rails, s.seams, s.ends])), sumOf(numbersOf(s.flat)), s.copies && s.copies.at ? sumOf(numbersOf([0, 1, 2, 3, 4, 5, 6].map((i) => s.copies.at(i, 0.6)))) : 0);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lines = SURFACES.map((sig) => `  ${JSON.stringify(sig)}: ${JSON.stringify(figureSums(sig).map((v) => (typeof v === 'number' ? +v.toFixed(6) : v)))}`);
  console.log(`{\n${lines.join(',\n')}\n}`);
}
