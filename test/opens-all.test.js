// Every kind of surface can be unfolded (src/skin-sheet.js, opensKeyOf): his note of Wed 23 Dec 2026, 23:08, "I just noticed that o∗642
// has no unfolding, so also check the completeness of the unfolding functionality and fill in the cases which are missing."
// Of the 6,008 kinds with up to five features 783 had none, nearly all for one reason: a mirror whose corners read otherwise backwards,
// with anything else beside it. The page asked only whether a sheet of paper is made for the surface; now it asks whether its figure opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE } from './_unfold-start-helpers.js';
import { makeModel, parseSignature } from '../src/model.js';
import { opensKeyOf, unfoldKeyOf } from '../src/skin-sheet.js';

/** What has no tile to lay flat: all funnel, and a plane or a sphere with no symmetry. */
const NEVER = new Set(['22f', 'ff', 'fx', 'f*', '*f', 'f|', '||', '*||', '.', '1', '']);

const token = (n) => (n === Infinity ? 'i' : String(n));
/** So many of these, in every way, the order of no account. */
function* handfuls(from, n, at = 0) {
  if (!n) { yield []; return; }
  for (let i = at; i < from.length; i++) for (const rest of handfuls(from, n - 1, i)) yield [from[i], ...rest];
}
/** The corners of a mirror, in every order: which way round is told apart (it is what had no unfolding), the same word begun elsewhere is not. */
function* rounds(from, n) {
  const seen = new Set();
  function* words(a) { if (a.length === n) yield a; else for (const v of from) yield* words([...a, v]); }
  for (const w of words([])) {
    const all = w.map((_, i) => [...w.slice(i), ...w.slice(0, i)].map(token).join());
    if (all.some((t) => seen.has(t))) continue;
    seen.add(all[0]); yield w;
  }
}
/** Every name with up to so many features: a handle, a cross-cap, a funnel, a cone point and a mirror each count for one, a corner for half. */
function* names(most) {
  const orders = [2, 3, 4, Infinity], one = [0, 1, 2, 3].flatMap((n) => [...rounds(orders, n)]).map((w) => [w]);
  const mirrors = [[], ...one, [[], []], [[2, 3], []], [[2, 3, 4], []]];
  for (const o of [0, 1, 2]) for (const x of [0, 1, 2]) for (const f of [0, 1]) for (const n of [0, 1, 2, 3]) for (const cones of handfuls(orders, n)) for (const m of mirrors) {
    if (o + x + f + n + m.length + m.flat().length / 2 > most) continue;
    yield 'o'.repeat(o) + cones.map(token).join('') + 'f'.repeat(f) + m.map((w) => '*' + w.map(token).join('')).join('') + 'x'.repeat(x);
  }
}
/** The surface of the name, or null where there is none (a bad orbifold). */
function modelOf(name) {
  const sig = parseSignature(name);
  if (!sig || sig.error || sig.bad) return null;
  try { const m = makeModel(sig); return m && m.kind !== 'B' ? m : null; } catch { return null; }
}

test('every kind of surface with a few features is offered Unfold', () => {
  const without = [];
  let n = 0, own = 0;
  for (const name of names(5)) {
    const m = modelOf(name);
    if (!m) continue;
    n++;
    if (!opensKeyOf(m)) without.push(name); else if (!unfoldKeyOf(m)) own++;
  }
  assert.ok(n > 2000, `${n} surfaces looked at`);
  assert.ok(own > 60, `${own} of them have no sheet of paper, and open by their own figure`);
  assert.deepEqual(without.filter((s) => !NEVER.has(s)), []);
});

test('o∗642 is, and every surface of the catalogue with a tile', () => {
  for (const s of ['o*642', 'oo*642', '*642*', '2*234', 'x*234', 'o*23i', 'o**23i', '2345678', '3*2345']) assert.ok(opensKeyOf(modelOf(s)), s);
  assert.deepEqual(CATALOGUE.filter((s) => !opensKeyOf(modelOf(s)) && !NEVER.has(s)), []);
});

test('the key of a surface with paper is its paper\'s, and what has no tile has none', () => {
  for (const s of ['oo', 'ooo', '*642', '532', 'xx', '22i']) { const m = modelOf(s); assert.equal(opensKeyOf(m), unfoldKeyOf(m), s); }
  for (const s of ['22f', 'ff', 'fx']) assert.equal(opensKeyOf(modelOf(s)), null, s);
});
