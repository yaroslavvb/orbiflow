// Keep the original Time + Color group relations and solver. The renderer
// only needs a colour shift and a motion of the clock for each wall.
import { tcCheck, tcGens, tcRows, tcWallWords, valueOfWord } from '../src/tc-kernel.js';
import { solveOffsets } from '../src/tc-offset-solve.js';
import { tcImages, tcParse } from '../src/tc-store.js';
import { wallActions } from './geometry.js';

// Unlike a picture alone, an editable assignment also remembers the number
// of colours and time divisions when all shifts are zero.
function encode({ set, n, m, col, time, rev, generic, perms }) {
  const parts = [];
  if (set) parts.push('g' + set);
  if (n > 1) parts.push(generic ? 'p' + n + '.' + perms.map(p => p.join('')).join('.')
    : 'c' + n + '.' + col.join('.'));
  if (m > 1) parts.push('t' + m + '.' + time.map((v, i) => rev[i] ? 'r' + v : v).join('.'));
  return parts.join('_');
}

function parse(input) {
  if (typeof input !== 'string') {
    if (!input || typeof input !== 'object' || Array.isArray(input) || input.perms || input.generic) {
      throw Error('Expected cyclic colour and time offsets.');
    }
    return input;
  }
  if (!input) return {};
  const a = tcParse(input);
  if (!a || encode(a) !== input) throw Error('Invalid Time + Color link.');
  if (a.generic) a.col = a.perms.map(p => {
    if (p.some((v, i) => v !== (p[0] + i) % a.n)) {
      throw Error('This permutation needs the full viewer. Minimal supports cyclic colour shifts.');
    }
    return p[0];
  });
  if (a.n === 1) delete a.col;
  if (a.m === 1) delete a.time;
  if (!a.rev.length) delete a.rev;
  return a;
}

function column(values, length, modulus, name, rows) {
  if (values == null) return Array(length).fill(0);
  if (!Array.isArray(values) || values.length !== length) {
    throw Error(`Expected ${length} ${name} entries, one per generator.`);
  }
  const free = [];
  const pinned = Array.from(values, (v, i) => {
    if (v === null && rows) { free.push(i); return 0; }
    if (!Number.isInteger(v) || v < 0 || v >= modulus) throw Error(`Invalid ${name} at generator ${i + 1}.`);
    return v;
  });
  if (!free.length || !pinned.some(Boolean)) return pinned;
  const solved = solveOffsets(rows(), pinned, free, modulus);
  if (!solved) throw Error(`No solution for these ${name} offsets. Release a constraint or change the count.`);
  return solved;
}

// An integer pins that generator. Null asks the solver to fill its value.
// In a reversing word the signs of later time offsets depend on earlier
// letters, so timing uses signed relations. Colour always uses ordinary ones.
export function solve(scene, input = '') {
  const a = parse(input);
  const { base } = scene;
  const { n = 1, m = 1, set = 0 } = a;
  if (!Number.isInteger(n) || n < 1 || n > 8 || !Number.isInteger(m) || m < 1 || m > 12) {
    throw Error('Choose 1–8 colours and 1–12 time divisions.');
  }
  const k = Number.isInteger(set) ? tcGens(base, set)?.length : null;
  if (k == null || (!k && (n > 1 || m > 1))) throw Error('This generator set is unavailable.');
  const rev = column(a.rev, k, 2, 'direction');
  if (m === 1 && rev.some(Boolean)) throw Error('Reversing time needs at least two time divisions.');
  const col = column(a.col, k, n, 'colour', () => tcRows(base, set));
  const time = column(a.time, k, m, 'time', () => tcRows(base, set, rev));
  const result = { n, m, col, time, rev };
  const walls = scene.walls.map(() => ({ color: 0, time: 0, reverse: 0 }));
  if (set || col.some(Boolean) || time.some(Boolean) || rev.some(Boolean)) {
    const { ok, bad, std } = tcCheck(base, set, tcImages(result, k), m);
    if (!ok) throw Error('No solution. ' + bad + '.');
    // A link may name a reduced set. Return everything in the surface's
    // standard generators so the controls and each wall read the same map.
    result.col = std.map(v => v.p[0]);
    result.time = std.map(v => v.t);
    result.rev = std.map(v => v.r || 0);
    const words = tcWallWords(base);
    for (const [i, wall] of walls.entries()) {
      if (!words?.[i]) throw Error(`Could not reach wall ${i + 1} with these generators.`);
      const v = valueOfWord(words[i], std, m);
      wall.color = v.p[0];
      wall.time = v.t;
      wall.reverse = v.r || 0;
    }
  }
  return { ...result, token: encode(result), walls, shifts:wallActions(scene,walls,n,m) };
}
