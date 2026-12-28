// Read the generators of the group and the relations between them off the cell. Pair
// its sides, walk the cycles of vertices, then substitute away the letters which are
// products of simpler motions.
import { TAU, matDiff, minus } from '../math.js';
import { smallerBasis } from './basis.js';
import { tooLarge } from './signature.js';
import { letterName, reverse, substitute } from '../words.js';

// The same preference order is used for names and links in every geometry.
// A mirror sorts before a turn, a higher order before a lower one, and a
// short translation before a long one. The observer breaks the remaining
// ties. Two mirrors through the pole of a sphere are equally far away, so
// compare their slopes. Links to *223 and *22(10) list them in reverse.
const ranks = ['mirror', 'roto', 'turn', 'limit', 'glide', 'slide', 'rim'];
function preference(corners) {
  const reversed = ['3,2,2', '10,2,2'].includes(String(corners.toSorted((a, b) => b - a)));
  return (a, b) => {
    const [x, y] = [a.what, b.what];
    const length = (x.length ?? 0) - (y.length ?? 0);
    const distance = a.distance - b.distance;
    const slope = (reversed ? -1 : 1) * (a.normal[0] - b.normal[0]);
    return (
      ranks.indexOf(x.type) - ranks.indexOf(y.type) ||
      (y.order ?? 0) - (x.order ?? 0) ||
      (Math.abs(length) > 1e-7 && length) ||
      (x.type === 'mirror' && Math.abs(distance) < 1e-9 ? slope : distance)
    );
  };
}

// The mate of a side is the one that leads back. Name one of the two, turning
// counterclockwise or moving to the right, and give both a signed letter.
function sidesOf(walls, corners) {
  const sides = walls.map((w, wall) => ({ ...w, wall }));
  const named = [];
  for (const a of sides) {
    if (a.mate) continue;
    const error = (b) => matDiff(a.inward, b.outward);
    const b = sides.reduce((x, y) => (error(x) < error(y) ? x : y));
    if (b.mate || error(b) > 5e-4 * Math.max(1, ...a.inward.map(Math.abs))) throw tooLarge();
    a.mate = b;
    b.mate = a;
    const [x, y] = minus(a.normal, b.normal);
    named.push((a.what.angle ?? (Math.abs(x) > 1e-9 ? x : y)) < 0 ? b : a);
  }
  named.sort(preference(corners)).forEach((side, i) => {
    side.mate.letter = -i - 1;
    side.letter = i + 1;
  });
  return { sides, named };
}

const repeat = (word, n) => Array(n).fill(word).flat();
function relationsOf(sides, named) {
  // A side that is its own mate stands for an involution, however far away.
  const relations = named.flatMap((side) => {
    const order = side.mate === side ? 2 : side.what.order;
    return order ? [repeat([side.letter], order)] : [];
  });

  // Order sides about the interior point. At a crossing the mate of
  // that side is now behind. Continue at its next side (previous
  // after reflection). No products of distant matrices are needed.
  const ring = sides.toSorted((a, b) => a.azimuth - b.azimuth);
  const around = (side, dir) => ring.at((ring.indexOf(side) + dir) % ring.length);
  const visited = new Set();
  for (const start of ring) {
    // Ideal corners and open ends have no finite circuit.
    if (visited.has(start.to) || !start.to || start.to.ideal) continue;
    const word = [];
    let side = start;
    let dir = 1;
    let sector = 0;
    do {
      const corner = dir > 0 ? side.to : side.from;
      visited.add(corner);
      sector += corner?.angle;
      word.push(side.letter);
      if (side.what.flip) dir = -dir;
      side = around(side.mate, -dir);
    } while (side !== start || dir !== 1);
    // One circuit about a cone visits a sector of angle 2π/n.
    const n = Math.round(TAU / sector);
    if (!(n <= 1024 && Math.abs(n * sector - TAU) < 1e-3)) throw tooLarge();
    relations.push(repeat(word, n));
  }
  return relations;
}

// On a closed multi-handle surface an equal-length triple of slides
// describes the three cuffs of a central pair of pants. Retain a
// separating cuff as a named motion, as in saved three-handle links.
function cuffs(named, relations) {
  return relations.flatMap((word) => {
    const letters = word.map(Math.abs);
    const lengths = letters.map((l) => named[l - 1].what.length);
    const equal = Math.max(...lengths) - Math.min(...lengths) < 1e-6;
    return word.length === 3 && equal ? [Math.max(...letters)] : [];
  });
}

// If a relation contains a letter just once, the remainder spells that
// letter (or its inverse). Eliminate it from the presentation and remember
// its spelling for every wall on which it occurred.
function eliminate(gens, relations, wallWords, keep) {
  for (let i = gens.length; i >= 1; i--) {
    // Keep a named motion when its shortest local description already
    // needs more than five other steps. It is useful for navigation and
    // for editing saved links; its defining equation still constrains it.
    const once = (word) => word.length <= 6 && word.filter((l) => Math.abs(l) === i).length === 1;
    const relation = !keep.includes(i) && relations.find(once);
    if (!relation) continue;
    const j = relation.findIndex((l) => Math.abs(l) === i);
    const rest = [...relation.slice(j + 1), ...relation.slice(0, j)];
    // The letters after this one move up, and the relation itself comes to nothing.
    const spelling = gens.map((_, k) => [k < i ? k + 1 : k]);
    spelling[i - 1] = substitute(relation[j] < 0 ? rest : reverse(rest), spelling);
    const rewrite = (word) => substitute(word, spelling);
    relations = relations.map(rewrite).filter((w) => w.length);
    wallWords = wallWords.map(rewrite);
    gens = gens.toSpliced(i - 1, 1);
  }
  return { gens, relations, wallWords };
}

export function presentation({ G, walls }, { sig, corners }) {
  const { sides, named } = sidesOf(walls, corners);
  // The rims of a strip come last. They are no motions of the group, so what speaks of them goes.
  const own = named.filter((side) => side.what.type !== 'rim');
  const isOwn = (letter) => Math.abs(letter) <= own.length;
  const all = relationsOf(sides, named).filter((word) => word.every(isOwn));
  const words = sides.map((side) => [side.letter].filter(isOwn));
  const keep = /^o+$/.test(sig) ? cuffs(own, all) : [];
  const { gens, relations, wallWords } = eliminate(own, all, words, keep);
  const generators = gens.map(({ wall, outward, what }, i) => ({
    name: letterName(i),
    word: [i + 1],
    wall,
    matrix: outward,
    what,
  }));
  const basis = { gens: generators, standard: generators.map((g) => g.word), relations };
  // The search for a smaller set can take longer than all the rest. Wait until
  // a link or the sheet of Time + Color asks for one.
  let sets;
  const group = {
    basis,
    wallWords,
    get sets() {
      return (sets ??= [basis, smallerBasis(G, basis)].filter(Boolean));
    },
  };
  return { generators, group };
}
