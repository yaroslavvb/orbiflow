// "Any permutation" in the Swirls and the Scrolls: each key of the card is seen, whichever colors it moves. A scroll has one color, and until Wed 30 Dec 2026 that was what the permutation makes of the first of them: (2 3) left every scroll blue, with its key lit
// (found by a pass over the live page; his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app"; DESIGN_PRINCIPLES.md, 6: no dead press).
import test from 'node:test';
import assert from 'node:assert/strict';

import { clockAt, clockColour, clockColours, clockCopies, clockFirst, clocksOn } from '../src/clocks.js';
import { kindsAt } from '../src/clocks-paint.js';
import { tcCheck, tcGens, tcGroup, tcLocate, tcMend, tcValidPerms } from '../src/tc-kernel.js';
import { apply3, fixOf, permId, permIsId } from '../src/tc-group.js';
import { tcClear, tcImages, tcParse, tcSet } from '../src/tc-store.js';
import { baseFluidDomain, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { clockInk } from '../src/ink-palette.js';
import { makeModel } from '../src/model.js';

tcSetRetryMs(0);
/** The scrolls of a surface under an assignment, as the page lays them. */
function scrollsOf(m, base, a) {
  tcClear(); tcSet({ ...a, sig: tcSigOf(m) });
  const plan = tcPlanOn(m, base);
  return plan?.tc && clocksOn(base, tcGroup(base), plan.tc);
}
/** What the card puts on where generator `gen` is given the permutation p on a picture with no colors: the others follow where the group asks for it (tc-edit.js, setPerm). null: nothing. */
function pressed(base, k, n, gen, p) {
  const perms = Array.from({ length: k }, (_, i) => (i === gen ? p : permId(n))), images = perms.map((q) => ({ p: q, t: 0 }));
  if (tcCheck(base, 0, images, 1).ok) return perms;
  const fix = tcMend(base, 0, images, 1, gen);
  return fix.ok ? fix.perms : null;
}
const NAMES = ['*442', '442', '4*2', '*632', '632', '*333', '333', '2222', '*2222', '22*', '22x', 'o', '**', '532', '*532', '3*2', '22i', '*ii', '*642', '237', '3333', '*2223', 'oo', '23i', '4*3'];

test('each permutation that is offered on a picture with no colors is seen: some scrolls have another color than others', () => {
  let n = 0, still = 0;
  for (const sig of NAMES) {
    const m = makeModel(sig), base = baseFluidDomain(m), k = tcGens(base, 0).length;
    for (const count of [3, 4]) for (let gen = 0; gen < k; gen++) for (const p of tcValidPerms(base, 0, count, gen)) {
      const perms = !permIsId(p) && pressed(base, k, count, gen, p);
      if (!perms) continue;
      const set = scrollsOf(m, base, { set: 0, n: count, generic: true, perms, col: [], m: 1, time: [], rev: [] });
      assert.ok(set, `${sig}: ${perms.map((q) => q.join('')).join('.')}`);
      const seen = new Set(Array.from({ length: set.N }, (_, vi) => clockColour(set, vi)));
      assert.ok(seen.size > 1, `${sig}, ${count} colors, ${perms.map((q) => q.join('')).join('.')}: all are of the color ${[...seen]}`);
      // (and what is seen is what the key says: the colors that it moves)
      const c = clockFirst(set), moved = perms.map((q) => q.findIndex((x, i) => x !== i)).filter((i) => i >= 0);
      assert.equal(c, Math.min(...moved), `${sig}: the first color that is moved`);
      n++; if (perms.every((q) => q[0] === 0)) still++;
    }
  }
  tcClear();
  assert.ok(n > 800 && still > 200, `${n} permutations, ${still} that leave the first color alone`);
});

test('where the first color is moved the scrolls have what it becomes, as they had: every offset, and every step of Coupled', () => {
  let n = 0;
  for (const [sig, texts] of [['*442', ['c2.1.0.0', 'c4.2.0.2_t2.1.0.0', 'g0.1_c3', 'p3.102.012.012', 't2.1.0.0']], ['*333', ['p3.102.021.210']], ['2222', ['c2.1.0.1', 'g0.1_c2.1.0.0', 'p4.1032.0123.0132']], ['oo', ['c5.1.2.3.4']], ['632', ['c6.1.2', 'c6.3.0']], ['3333', ['c3.1.1.1']]]) {
    const m = makeModel(sig), base = baseFluidDomain(m);
    for (const text of texts) {
      const set = scrollsOf(m, base, tcParse(text));
      assert.ok(set, `${sig} ${text}`);
      assert.equal(clockFirst(set), 0, `${sig} ${text}`);
      for (let vi = 0; vi < set.N; vi++) { assert.equal(clockColour(set, vi), set.n > 1 ? set.vals[vi].p[0] : 0, `${sig} ${text}`); n++; }
    }
  }
  tcClear();
  assert.ok(n > 40, `${n}`);
  // (and a set that says no more than its count and its values, as a check has it)
  assert.equal(clockColour({ n: 3, vals: [{ p: [0, 1, 2], t: 0 }, { p: [0, 2, 1], t: 0 }] }, 1), 2);
  assert.equal(clockColour({ n: 1, vals: [{ p: [0], t: 0 }] }, 0), 0);
});

test('a generator carries a scroll onto one of the color that its permutation makes of the first one\'s, at every moment, with times beside the colors too', () => {
  let n = 0;
  for (const [sig, text] of [['*442', 'p3.021.012.012'], ['*442', 'p3.021.012.021_t2.0.1.0'], ['2222', 'p3.012.021.012'], ['*632', 'p4.0132.0123.0132_t4.2.0.2'], ['*532', 'p3.021.021.021'], ['*642', 'p5.01243.01234.01234'], ['3333', 'p4.0231.0231.0231'], ['4*2', 'p3.021.012']]) {
    const m = makeModel(sig), base = baseFluidDomain(m), gens = tcGens(base, 0), a = tcParse(text), set = scrollsOf(m, base, a), { kind } = set, fix = fixOf(kind), images = tcImages(a, gens.length);
    assert.ok(set, `${sig} ${text}`);
    const near = clockCopies(set, (M, p) => (kind === 'E' ? Math.hypot(p[0] - set.q[0], p[1] - set.q[1]) < 2 * set.scale : kind === 'H' ? p[2] < 6 : true), null, 60), colors = new Set();
    for (const { M } of near) for (const node of set.nodes) for (const [i, g] of gens.entries()) {
      const x = fix(apply3(M, node)), t = 1.3, there = t + ((images[i].t || 0) * set.period) / set.m, one = clockAt(set, tcLocate, x, t), other = clockAt(set, tcLocate, fix(apply3(g.M, x)), there);
      if (!one.inside) continue;
      assert.equal(other.colour, images[i].p[one.colour], `${sig} ${text}, generator ${i}`);
      colors.add(one.colour); n++;
    }
    assert.ok(colors.size > 1 && !colors.has(0), `${sig} ${text}: ${[...colors]}`);
    // what is painted, still and running, has those inks
    for (const still of [true, false]) for (const [vi, k] of kindsAt(set, still, 1.3).entries()) {
      assert.deepEqual([k.colour, k.ink], [clockColour(set, vi), clockInk(set.n, clockColour(set, vi))], `${sig} ${text}`);
      assert.deepEqual(clockColours(set, vi, 1.3), [k.colour, k.emptyColour]);
    }
  }
  tcClear();
  assert.ok(n > 1500, `${n}`);
});
