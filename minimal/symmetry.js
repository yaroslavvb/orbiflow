// Keep the editable coordinates in the link and the standard coordinates
// in the renderer. A generator acts on a palette and a periodic clock.
import { action, imagesOf, verify } from './solver/actions.js';
import { fill, rowsOf } from './solver/offsets.js';
import { wallActions } from './geometry.js';

// Unlike a picture alone, an editable assignment also remembers the number
// of colours and time divisions when all shifts are zero.
function encode({ set, n, m, col, time, rev, generic, perms }) {
  const parts = [];
  if (set) parts.push('g' + set);
  if (n > 1)
    parts.push(
      generic ? 'p' + n + '.' + perms.map((p) => p.join('')).join('.') : 'c' + n + '.' + col.join('.'),
    );
  if (m > 1) parts.push('t' + m + '.' + time.map((v, i) => (rev[i] ? 'r' + v : v)).join('.'));
  return parts.join('_');
}

function parse(input) {
  if (typeof input !== 'string') {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      (input.generic === true ? input.col != null : input.perms != null || input.generic)
    ) {
      throw Error('Choose either colour shifts or permutations.');
    }
    return input;
  }
  if (!input) return {};
  const a = { n: 1, m: 1 };
  for (const part of input.split('_')) {
    const [head, ...digits] = part.split('.');
    const count = Number(head.slice(1));
    if (head[0] === 'g') a.set = count;
    else if (head[0] === 'c') Object.assign(a, { n: count, col: digits.map(Number) });
    else if (head[0] === 'p')
      Object.assign(a, { n: count, generic: true, perms: digits.map((v) => Array.from(v, Number)) });
    else if (head[0] === 't') {
      a.m = count;
      a.rev = digits.map((v) => Number(v.startsWith('r')));
      a.time = digits.map((v) => Number(v.replace(/^r/, '')));
    } else throw Error('Invalid Time + Color link.');
  }
  if (encode(a) !== input) throw Error('Invalid Time + Color link.');
  return a;
}

function permutations(values, k, n) {
  if (!Array.isArray(values) || values.length !== k || n < 2) {
    throw Error('Expected one permutation per generator.');
  }
  return Array.from(values, (p, i) => {
    if (
      !Array.isArray(p) ||
      p.length !== n ||
      new Set(p).size !== n ||
      !Array.from(p).every((v) => Number.isInteger(v) && v >= 0 && v < n)
    ) {
      throw Error(`Invalid permutation at generator ${i + 1}.`);
    }
    return p.slice();
  });
}

function column(values, length, modulus, name, rows) {
  if (values == null) return Array(length).fill(0);
  if (!Array.isArray(values) || values.length !== length) {
    throw Error(`Expected ${length} ${name} entries, one per generator.`);
  }
  const pinned = Array.from(values, (v, i) => {
    if (v === null && rows) return null;
    if (!Number.isInteger(v) || v < 0 || v >= modulus) throw Error(`Invalid ${name} at generator ${i + 1}.`);
    return v;
  });
  if (!pinned.includes(null)) return pinned;
  const solved = fill(rows(), pinned, modulus);
  if (!solved)
    throw Error(`No solution for these ${name} offsets. Release a constraint or change the count.`);
  return solved;
}

// A change of basis is a change of coordinates for both halves of the
// assignment. Read from the accepted standard images, never a stale draft.
export function inBasis(tc, gens, set) {
  const std = imagesOf(tc),
    evaluate = action(std, tc.m);
  const images = set ? gens.map((g) => evaluate(g.word)) : std;
  return {
    set,
    n: tc.n,
    m: tc.m,
    time: images.map((v) => v.t),
    rev: images.map((v) => v.r || 0),
    ...(tc.generic ? { generic: true, perms: images.map((v) => v.p) } : { col: images.map((v) => v.p[0]) }),
  };
}

// An integer pins that generator. Null asks the solver to fill its value.
// In a reversing word the signs of later time offsets depend on earlier
// letters, so timing uses signed relations. Colour always uses ordinary ones.
export function solve(scene, input = '') {
  const a = parse(input);
  const { group } = scene;
  const { n = 1, m = 1, set = 0 } = a;
  if (!Number.isInteger(n) || n < 1 || n > 8 || !Number.isInteger(m) || m < 1 || m > 12) {
    throw Error('Choose 1–8 colours and 1–12 time divisions.');
  }
  const basis = Number.isInteger(set) && set >= 0 ? (set ? group.sets[set] : group.basis) : null;
  const k = basis?.gens.length;
  if (k == null || (!k && (n > 1 || m > 1))) throw Error('This generator set is unavailable.');
  if (typeof input === 'string' && [a.col, a.time, a.perms].some((v) => v && v.length !== k))
    throw Error(
      'This link uses a different generator list. Open Time + Color to choose assignments for the ' +
        k +
        ' current generators.',
    );
  const rev = column(a.rev, k, 2, 'direction');
  if (m === 1 && rev.some(Boolean)) throw Error('Reversing time needs at least two time divisions.');
  const perms = a.generic && permutations(a.perms, k, n);
  const generic = !!perms && perms.some((p) => p.some((v, i) => v !== (p[0] + i) % n));
  const col = perms ? perms.map((p) => p[0]) : column(a.col, k, n, 'colour', () => rowsOf(basis));
  const time = column(a.time, k, m, 'time', () => rowsOf(basis, rev));
  const result = { n, m, col, time, rev };
  if (generic) Object.assign(result, { generic, perms });
  const token = encode({ ...result, set });
  const walls = scene.walls.map(() => ({ color: 0, time: 0, reverse: 0 }));
  if (set || generic || col.some(Boolean) || time.some(Boolean) || rev.some(Boolean)) {
    const evaluate = action(imagesOf(result), m);
    verify(basis, evaluate);
    const std = basis.standard.map(evaluate),
      read = action(std, m);
    if (set) verify(group.basis, read);
    // Keep the chosen basis in the URL. The renderer always works in the
    // surface's standard generators, even after switching to a smaller set.
    if (generic) result.perms = std.map((v) => v.p);
    result.col = std.map((v) => v.p[0]);
    result.time = std.map((v) => v.t);
    result.rev = std.map((v) => v.r || 0);
    const words = group.wallWords;
    for (const [i, wall] of walls.entries()) {
      if (!words?.[i]) throw Error(`Could not reach wall ${i + 1} with these generators.`);
      const v = read(words[i]);
      if (generic) wall.perm = v.p;
      wall.color = v.p[0];
      wall.time = v.t;
      wall.reverse = v.r || 0;
    }
  }
  return { ...result, token, set, walls, shifts: wallActions(scene, walls, n, m, generic) };
}
