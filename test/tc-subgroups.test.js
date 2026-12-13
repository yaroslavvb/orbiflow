import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, tcSigOf, tcPlanOn } from '../src/fluid-domain.js';
import { tcCheck, tcGenSets, tcPlan, TC_MAX_INDEX } from '../src/tc-kernel.js';
import { tcSet, tcClear, tcParse, tcText, tcInfo } from '../src/tc-store.js';
import { permId, imageOf } from '../src/tc-group.js';
import { subgroupSearch, recolor, cosetOrder, subgroupWords, paletteOrders } from '../src/tc-subgroups.js';

function all(base, set = 0, options) {
  const search = subgroupSearch(base, set, options);
  let step;
  do step = search.next(); while (!step.done);
  return step.value;
}
const counts = list => [2,3,4,5,6,7,8].map(n => list.filter(a => a.n === n).length);

test('low index subgroups of cyclic, Klein four, dihedral, icosahedral and lattice groups', () => {
  // For Z² these are the sums of divisors, independent of how many
  // neighbouring cells were used to find a fundamental domain.
  for (const [sig, tally] of [
    ['x', [1,0,0,0,0,0,0]], ['222', [3,0,1,0,0,0,0]], ['*4.', [3,0,5,0,0,0,1]],
    ['532', [0,0,0,5,6,0,0]], ['o', [3,4,7,6,12,8,15]],
  ]) {
    const { list, limited } = all(baseFluidDomain(makeModel(sig)), 0, { fluid: false });
    assert.equal(limited, false, sig);
    assert.deepEqual(counts(list), tally, sig);
  }
});

test('every palette preserves the subgroup, all generator relations and the URL on each geometry', () => {
  for (const sig of ['*432','*632','o','*237','3333','24i','532']) {
    const base = baseFluidDomain(makeModel(sig));
    for (const [set, gens] of tcGenSets(base).entries()) {
      const { list } = all(base, set, { fluid: false, maxPerIndex: 3 });
      assert.ok(list.length, sig);
      for (const [i, {n,perms}] of list.entries()) {
        for (const other of list.slice(0,i)) assert.equal(cosetOrder(perms, other.perms), null);
        const reachable = new Set([0]);
        for (const c of reachable) for (const p of perms) reachable.add(p[c]);
        assert.equal(reachable.size, n);
        assert.ok(subgroupWords(perms, gens.map(g => g.name)).length);
        assert.ok(tcCheck(base, set, perms.map(p => ({p,t:0})), 1).ok, sig);
        for (const order of paletteOrders(n)) {
          assert.equal(order[0], 0);
          assert.deepEqual(order.slice().sort(), permId(n));
          const next = recolor(perms, order);
          assert.deepEqual(cosetOrder(perms, next), order);
          const text = tcText({ n, set, col: [], time: [], generic: true, perms: next, m: 1 });
          assert.deepEqual(tcParse(text).perms, next);
        }
      }
    }
  }
});

test('a timing survives the search and the fluid never receives an oversized permutation image', () => {
  const base = baseFluidDomain(makeModel('*632')), time = [1,0,1], m = 2;
  const { list } = all(base, 0, { time, m });
  assert.ok(list.length);
  for (const {perms} of list) {
    const images = perms.map((p,i) => ({p,t:time[i]}));
    assert.ok(tcCheck(base, 0, images, m).ok);
    assert.ok(imageOf(images, m, TC_MAX_INDEX));
  }
  assert.deepEqual(time,[1,0,1]);
  assert.equal(all(base, 0, {time:[1,0,0], m}).list.length,0);
});

test('Clocks can act on cosets of a proper subgroup even when the fluid cannot hold its kernel', () => {
  try {
    for (const [sig, n, size] of [['532',5,60],['237',7,168]]) {
      const model = makeModel(sig), base = baseFluidDomain(model);
      assert.equal(all(base).list.length, 0);
      const item = all(base,0,{fluid:false}).list.find(a => a.n === n);
      assert.ok(item);
      tcSet({ sig:tcSigOf(model), n, set:0, col:[], time:[], m:1, generic:true, perms:item.perms });
      const plan = tcPlanOn(model,base);
      assert.equal(plan?.tc.N, size, tcInfo().problem);
      assert.equal(tcPlan(base,tcSigOf(model)),null);
      assert.match(tcInfo().problem,/24/);
    }
  } finally { tcClear(); }
});

test('a truncated search says so and can be cancelled before producing a table', () => {
  const base = baseFluidDomain(makeModel('o'));
  const query = subgroupSearch(base,0);
  assert.equal(query.next().done,false);
  assert.equal(query.return().done,true);
  const {list,limited}=all(base,0,{maxPerIndex:1});
  assert.ok(limited);
  assert.deepEqual(counts(list),[1,1,1,1,1,1,1]);
  assert.ok(all(base,0,{budget:1}).limited);
});
