// The generators of a surface as "Time + Color" lists them, and what another browser's engine makes of them: for the tests that hold the lists to one another (gens-lists*.test.js, gens-after-cuts.test.js, color-address.test.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { apply } from '../src/hyp.js';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { tcGroup } from '../src/tc-kernel.js';

/** The generators in their order: of what kind each is, and where it takes the piece's own point. (Told as a text to WebKit's shell too, with what it calls: color-address.test.js) */
export const listOf = (m) => { const grp = m.kind === 'B' ? null : tcGroup(baseFluidDomain(m)); return grp ? grp.std.map((g) => [g.what.type + (g.what.order || ''), ...apply(g.M, grp.p0)]) : []; };
/** The same of a piece that is there. */
export const gensOf = (base) => { const grp = tcGroup(base); return grp ? grp.std.map((g) => [g.what.type + (g.what.order || ''), ...apply(g.M, grp.p0)]) : []; };
/** Whether two such places lie no farther apart than a thirtieth, by the way between them. (No two copies are so near) */
const isNear = ([, x, y], [, u, v]) => { const dx = u - x, dy = v - y, h = 1 + x * x + y * y, along = x * dx + y * dy; return dx * dx + dy * dy < 1e-3 * h && (dx * dx + dy * dy) * h - along * along < 1e-3 * h; };
export const alike = (a, b) => a.length === b.length && a.every((g, i) => g[0] === b[i][0] && isNear(g, b[i]));
/** A list in short: the kind of each, how far it leads (on a flat surface and on a ball: how far beside the middle of the chart), and which way in degrees. */
export const told = (list) => list.map(([type, x, y, z]) => `${type} ${(z > 1 ? Math.acosh(z) : Math.hypot(x, y)).toFixed(2)} ${Math.round((Math.atan2(y, x) * 180) / Math.PI)}`).join(', ');
/** Whether a list is the one that was told so, to within the rounding. */
export function isAsTold(list, text) {
  const [now, was] = [told(list), text].map((said) => (said ? said.split(', ').map((g) => g.split(' ')) : []));
  return now.length === was.length && now.every(([type, far, way], i) => type === was[i][0] && Math.abs(far - was[i][1]) < 0.015 && Math.abs(((way - was[i][2] + 540) % 360) - 180) < 1.5);
}

/** What `does()` gives in another browser, whose sines and roots are off by up to `ulps` in the last place: always the same one for the same number. (Node has Chrome's engine) */
export function elsewhere(seed, does, ulps = 1) {
  const names = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'exp', 'expm1', 'log', 'log1p', 'pow', 'hypot', 'cbrt'], was = names.map((k) => Math[k]);
  const at = new Float64Array(1), half = new Int32Array(at.buffer);
  names.forEach((k, i) => { Math[k] = (...a) => { const v = was[i](...a); at[0] = v; return Number.isInteger(v) || !Number.isFinite(v) ? v : v * (1 + (((Math.imul(half[0] ^ seed ^ i, 0x5bd1e995) >>> 13) % (2 * ulps + 1)) - ulps) * Number.EPSILON); }; });
  try { return does(); } finally { names.forEach((k, i) => { Math[k] = was[i]; }); }
}

/**
 * The lists of Tue 29 Dec 2026, as `told` has them: of every surface of the catalogue, of 400 closed ones by names that one may type, and of 100 with a cusp or a funnel. They are what the links with Time + Color go by. Where the list of the
 * day before was the same in twenty engines, it is that, on 15 names with what it lacked behind it, and on four another: `∗44∗3`, `o362∗∗`, `∗637∗` and `oo9∗962××`. The 73 others had no one list.
 */
export const KEPT = JSON.parse(fs.readFileSync(new URL('./fixtures/generators-2026-12-29.json', import.meta.url), 'utf8'));
/** The surfaces `from` to `to` of a kind of KEPT, each with the list that is kept, here and in the engines of `seeds`. */
export function holdLists(kind, seeds, from = 0, to = Infinity) {
  const names = Object.entries(KEPT[kind]).slice(from, to), other = [];
  let moved = 0;
  for (const [name, was] of names) {
    const get = () => listOf(makeModel(parseSignature(name))), here = get();
    if (!isAsTold(here, was)) other.push(`${name}: ${told(here)}; kept ${was}`);
    for (const seed of seeds) {
      const there = elsewhere(seed, get, 2);
      if (!alike(here, there)) other.push(`${name}: ${told(here)}; there ${told(there)}`);
      if (there.some((g, i) => g.some((x, k) => k && here[i] && x !== here[i][k]))) moved++;
    }
  }
  assert.deepEqual(other, []);
  assert.ok(moved > 0.4 * seeds.length * names.length, `the digits were others in ${moved} lists of ${seeds.length * names.length}`);
}
