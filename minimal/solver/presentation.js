// A fundamental polygon gives a presentation without exploring a ball in
// the group. Pair its edges, walk the cycles of vertices, then substitute
// away the edge labels which are products of simpler motions.
import { apply, dot, invIso, matDiff, geometry, transpose } from '../math.js';
import { describeIso, reverse, substitute } from './motions.js';
import { makeNamer } from './names.js';
import { smallerBasis } from './basis.js';
export { describeIso } from './motions.js';

// The same preference order is used for names and links in every chart.
// A mirror sorts before a turn, a higher order before a lower one, and a
// short translation before a long one. The observer breaks the remaining ties.
function preference(a, b) {
  const rank = { mirror: 0, roto: 1, turn: 2, limit: 3, glide: 4, slide: 5 };
  const x = a.what,
    y = b.what;
  const length = (x.length || 0) - (y.length || 0);
  return (
    rank[x.type] - rank[y.type] ||
    (y.order || 0) - (x.order || 0) ||
    (Math.abs(length) > 1e-7 ? length : a.move - b.move)
  );
}

function edgeLabels(kind, walls, center) {
  const faces = walls.map(({ matrix, distance }, wall) => {
    const M = invIso(kind, matrix);
    return { M, matrix: M, wall, move: 2 * distance, what: describeIso(kind, M) };
  });
  const labels = [],
    singles = [];
  for (const a of faces) {
    if (a.other) continue;
    const inverse = walls[a.wall].matrix;
    const error = (b) => matDiff(inverse, b.M);
    const b = faces.reduce((x, y) => (error(x) < error(y) ? x : y));
    if (b.other || error(b) > 5e-4 * Math.max(1, ...inverse.map(Math.abs))) {
      throw Error('The edge pairings do not close.');
    }
    a.other = b;
    b.other = a;
    const { angle } = a.what;
    const p = apply(a.M, center),
      q = apply(b.M, center);
    const back = angle != null ? angle < 0 : Math.abs(p[0] - q[0]) > 1e-9 ? p[0] < q[0] : p[1] < q[1];
    singles.push(back ? b : a);
  }
  singles.sort(preference);
  // The two halves of a spherical lune have equal displacement.
  // Keep their order even when the distances differ by a rounding bit.
  if (kind === 'S' && singles.length === 2 && singles.every((a) => a.what.type === 'mirror')) {
    singles.sort((a, b) => walls[a.wall].normal[0] - walls[b.wall].normal[0]);
  }
  // Saved spherical mirror links use a conventional ordering of the
  // three sides, independent of how the triangle is embedded. Specify
  // it by the orders of the opposite vertices. The remaining triangles
  // are dihedral, with the two equal right angles first.
  if (kind === 'S' && singles.length === 3 && singles.every((a) => a.what.type === 'mirror')) {
    const order = singles.map(({ wall }) => {
      const [a, b] = walls.filter((_, i) => i !== wall);
      return Math.round(Math.PI / Math.acos(-dot(a.normal, b.normal)));
    });
    const priority = { 532: [5, 3, 2], 432: [4, 2, 3], 332: [3, 2, 3] }[
      order
        .slice()
        .sort((a, b) => b - a)
        .join('')
    ] ?? [2, 2, Math.max(...order)];
    // The two vertical mirrors in a dihedral lune tie in distance.
    // Keep saved labels stable independently of floating point noise.
    if (order.filter((n) => n === 2).length >= 2) {
      const n = Math.max(...order);
      const x = (m) => Math.abs(m.what.axis[0]);
      singles.sort(
        (a, b) =>
          Number(Math.abs(a.what.axis[2]) > 0.5) - Number(Math.abs(b.what.axis[2]) > 0.5) ||
          (n === 3 || n === 10 ? 1 : -1) * (x(a) - x(b)),
      );
      return labelPairs(singles, labels, faces);
    }
    const pool = singles.slice();
    for (const [i, n] of priority.entries()) {
      const j = order.indexOf(n);
      if (j < 0) throw Error('The mirror angles do not close on the sphere.');
      singles[i] = pool[j];
      order[j] = 0;
    }
  }
  return labelPairs(singles, labels, faces);
}

function labelPairs(singles, labels, faces) {
  singles.forEach((a, i) => {
    labels[a.other.wall] = -(i + 1);
    labels[a.wall] = i + 1;
  });
  return { singles, labels, faces };
}

const TAU = 2 * Math.PI;
const repeat = (w, n) => Array(n).fill(w).flat();
function cycles(kind, walls, center, { singles, labels, faces }) {
  const relations = [];
  singles.forEach((a, i) => {
    const n = a.other === a ? 2 : a.what.order;
    if (n) relations.push(repeat([i + 1], n));
  });
  if (walls.length < 2) return relations;

  // Order sides about the interior point. At a crossing the mate of
  // that side is now behind us. Continue at its next side (previous
  // after reflection). No products of distant matrices are needed.
  const G = geometry(kind),
    frame = transpose(G.lift(center));
  const sides = walls
    .map(({ normal }, i) => {
      const [x, y] = apply(frame, normal);
      return { i, angle: Math.atan2(y, x) };
    })
    .sort((a, b) => a.angle - b.angle)
    .map((s) => s.i);
  const around = (i, dir) => sides[(sides.indexOf(i) + dir + sides.length) % sides.length];
  // One circuit about a cone visits a sector of angle 2π/n. Ideal
  // endpoints or open ends have no finite circuit.
  const angle = (i, j) => {
    const [x, y, z] = walls[i].normal,
      [u, v, w] = walls[j].normal;
    return Math.acos(Math.max(-1, Math.min(1, -x * u - y * v - G.sgn * z * w)));
  };
  const visited = new Set();
  for (const start of sides) {
    if (visited.has(start) || angle(start, around(start, 1)) < 1e-5) continue;
    const word = [];
    let i = start,
      dir = 1,
      sector = 0;
    do {
      const next = around(i, dir);
      visited.add(dir > 0 ? i : next);
      sector += angle(i, next);
      word.push(labels[i]);
      if (faces[i].what.flip) dir = -dir;
      i = around(faces[i].other.wall, -dir);
    } while (i !== start || dir !== 1);
    const n = Math.round(TAU / sector);
    if (!(n >= 1 && n <= 1024 && Math.abs(n * sector - TAU) < 1e-3)) {
      throw Error('The side pairings do not form a closed vertex cycle.');
    }
    relations.push(repeat(word, n));
  }
  return relations;
}

// If a relation contains a label just once, the remainder spells that
// label (or its inverse). Eliminate it from the presentation and remember
// its spelling for every wall on which it occurred.
function eliminate(singles, labels, relations) {
  const gens = singles.slice();
  // On a closed multi-handle surface an equal-length triple of slides
  // describes the three cuffs of a central pair of pants. Retain a
  // separating cuff as a named motion, as in saved three-handle links.
  const cuffs = new Set(),
    letters = relations.flat();
  if (
    singles.every((a) => a.what.type === 'slide') &&
    singles.every((_, i) => letters.filter((l) => Math.abs(l) === i + 1).length === 2)
  ) {
    for (const w of relations)
      if (w.length === 3) {
        const lengths = w.map((i) => singles[Math.abs(i) - 1].what.length);
        if (Math.max(...lengths) - Math.min(...lengths) < 1e-6) cuffs.add(Math.max(...w.map(Math.abs)));
      }
  }
  let wallWords = labels.map((i) => [i]);
  for (let i = gens.length; i >= 1; i--) {
    if (cuffs.has(i)) continue;
    // Keep a named motion when its shortest local description already
    // needs more than five other steps. It is useful for navigation and
    // for editing saved links; its defining equation still constrains it.
    const rel = relations.find((w) => w.length <= 6 && w.filter((x) => Math.abs(x) === i).length === 1);
    if (!rel) continue;
    const j = rel.findIndex((x) => Math.abs(x) === i);
    const rest = rel.slice(j + 1).concat(rel.slice(0, j));
    const map = gens.map((_, k) => [k < i ? k + 1 : k]);
    map[i - 1] = substitute(rel[j] < 0 ? rest : reverse(rest), map);
    const rewrite = (w) => substitute(w, map);
    relations = relations
      .filter((w) => w !== rel)
      .map(rewrite)
      .filter((w) => w.length);
    wallWords = wallWords.map(rewrite);
    gens.splice(i - 1, 1);
  }
  const standard = gens.map((_, i) => [i + 1]);
  return {
    wallWords,
    standard,
    relations,
    gens: gens.map(({ other, ...g }, i) => ({
      ...g,
      name: String.fromCharCode(97 + i),
      word: standard[i],
    })),
  };
}

export function presentation({ kind, walls, center, places = [] }) {
  const edges = edgeLabels(kind, walls, center);
  const { wallWords, ...basis } = eliminate(edges.singles, edges.labels, cycles(kind, walls, center, edges));
  const generators = basis.gens;
  const namer = makeNamer(kind, places, generators, walls);
  let sets;
  const group = {
    basis,
    wallWords,
    get sets() {
      if (!sets) sets = [basis, ...smallerBasis(kind, basis)];
      return sets;
    },
  };
  return { generators, namer, group };
}
