// The gas runs backward exactly: every move of its law is a rearrangement, and the inverse undoes a film to the bit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FULL, INK, LABELS, MOVES, PLACES, WAYS, blowing, keyOf, lattice, makeTable, mix, plan, start } from '../gas/rule.js';
import { census, makeTwin } from '../gas/gas.js';

const DEG = Math.PI / 180, T = 6;
const jet = (x, y, degrees, time, more = {}) => ({ x, y, angle: degrees * DEG, time, phase: 0.05, rounds: 2, blow: 0.9, speed: 1, ...more });
const nodes = ({ W, H }) => W * H, sum = (list) => list.reduce((a, b) => a + b, 0);
/** At how many nodes two gases differ. */
const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 2) if (a[i] !== b[i] || a[i + 1] !== b[i + 1]) n++; return n; };
/** Every place filled or not by chance, with every label. */
function anyGas(W, H, seed = 1) {
  const gas = new Uint32Array(2 * W * H);
  for (let i = 0; i < W * H; i++) for (let k = 0; k < PLACES; k++) {
    if (mix(i, k, keyOf(seed, 3)) < FULL * 2 ** 32) gas[2 * i + (k >> 3)] |= (1 + (mix(i, k, keyOf(seed, 4)) % (LABELS - 1))) << (4 * (k & 7));
  }
  return gas;
}

test('a collision is a permutation that keeps how many particles there are and where they go together', () => {
  const { table, next } = makeTable(), eight = [0, 1, 2, 3, 4, 5, 6, 7], filled = (s) => eight.filter((k) => s >> k & 1);
  const kept = (s) => [filled(s).length, ...[0, 1].map((axis) => sum(filled(s).map((k) => WAYS[k]?.[axis] ?? 0)))].join();
  const from = (row, k) => table[row] >>> (4 * k) & 15;
  assert.equal(new Set(next).size, 256);
  let turned = 0;
  for (let s = 0; s < 256; s++) {
    const there = filled(next[s]);
    assert.equal(kept(next[s]), kept(s));
    if (next[s] !== s) turned++;
    // every particle of s goes to one place, and the way back leads from there to where it was
    assert.deepEqual(there.map((k) => from(s, k)).sort(), filled(s));
    for (const k of there) assert.equal(from(256 + next[s], from(s, k)), k);
    for (const k of eight) if (!there.includes(k)) assert.ok(!(s >> from(s, k) & 1), 'an empty place is given nothing');
  }
  assert.ok(turned > 150, `${turned} of 256 states are changed by a collision`);
});

test('the inverse undoes a film with jets, walls and all, to the last bit', () => {
  // five jets on a small lattice, at odd angles, two of them across each other, one against the edge
  const lat = { ...lattice([1, 1], 20), steps: 360 };
  const jets = [jet(-0.6, 0, 17, 1), jet(0.1, -0.5, 90, 0, { speed: 0.6 }), jet(0.15, -0.5, 140, 1, { phase: 0 }), jet(0.95, 0.3, 201, 1, { rounds: 3 }),
    jet(0, 0.9, -90, -1)];
  for (const dir of [1, -1]) {
    const gas = makeTwin(lat, plan(jets, lat, { T, dir }), T), first = gas.gas.slice(), marks = [];
    for (let i = 0; i < lat.steps; i++) { if (i % 90 === 0) marks.push(gas.gas.slice()); gas.step(); }
    const ink = sum(census(gas.gas).labels.slice(INK));
    assert.ok(ink > 300, `there is ink at the end: ${ink}`);
    assert.ok(differ(gas.gas, first) > 0.9 * nodes(lat));
    for (let i = lat.steps; i-- > 0;) { gas.unstep(); if (i % 90 === 0) assert.equal(differ(gas.gas, marks[i / 90]), 0, `step ${i}, dir ${dir}`); }
    assert.equal(gas.n, 0);
  }
});

test('any state at all comes home, and so does one that is first run backward', () => {
  const lat = { ...lattice([1, 0.8], 16), steps: 60 }, any = anyGas(lat.W, lat.H);
  const gas = makeTwin(lat, plan([jet(-0.5, 0, 30, 1, { phase: 0 })], lat, { T, dir: 1 }), T, any);
  for (let i = 0; i < 60; i++) gas.step();
  for (let i = 0; i < 120; i++) gas.unstep();
  assert.ok(differ(gas.gas, any) > 0.9 * nodes(lat));
  for (let i = 0; i < 60; i++) gas.step();
  assert.equal(differ(gas.gas, any), 0);
});

test('away from the jets nothing is made or lost: particles, every ink, and where they go together', () => {
  const lat = { ...lattice([1, 1], 20), steps: 100 }, { W, H } = lat, any = anyGas(W, H, 2), gas = makeTwin(lat, undefined, T, any);
  for (let i = 0; i < 100; i++) gas.step();
  assert.deepEqual(census(gas.gas).labels, census(any).labels);
  // only the edge turns particles back: a gas that has not reached it keeps its momentum
  const few = any.map((v, i) => { const x = (i >> 1) % W, y = Math.floor((i >> 1) / W); return Math.min(x, y, W - 1 - x, H - 1 - y) > 12 ? v : 0; });
  const small = makeTwin(lat, undefined, T, few), before = census(few);
  for (let i = 0; i < 12; i++) small.step();
  assert.deepEqual(census(small.gas), before);
  assert.notDeepEqual(before.going, [0, 0]);
});

test('the gas at rest does not blow and is a fifth full; a mouth lets through only its own ink', () => {
  const lat = lattice([1, 1], 32), first = start(lat.W, lat.H), { count, going } = census(first), blow = new Uint32Array(2 * LABELS);
  assert.deepEqual(going, [0, 0]);
  assert.ok(Math.abs(count / (PLACES * nodes(lat)) - FULL) < 0.003);
  const made = plan([jet(-0.5, 0, 0, 1, { phase: 0 }), jet(0.5, 0, 180, -1)], lat, { T, dir: 1 }), gas = makeTwin(lat, made, T, first);
  assert.equal(made.mine.length, 1);
  assert.equal(blowing(made, 0, lat.steps, T, blow).length, 1);
  for (let i = 0; i < 60; i++) gas.step();
  const { labels } = census(gas.gas);
  assert.ok(labels[INK] > 200);
  assert.equal(sum(labels.slice(INK + 2)), 0);
});

test('one particle taken out at the half keeps the ink from coming home', () => {
  const lat = { ...lattice([1, 1], 32), steps: 320 }, made = plan([jet(-0.6, 0, 0, 1, { phase: 0, rounds: 1 })], lat, { T, dir: 1 });
  const gas = makeTwin(lat, made, T), first = gas.gas.slice();
  for (let i = 0; i < 320; i++) gas.step();
  let at = nodes(lat) + lat.W; // a node at the middle
  while (!gas.gas[at]) at += 2;
  gas.gas[at] &= ~(15 << (4 * [0, 1, 2, 3, 4, 5, 6, 7].find((k) => gas.gas[at] >>> (4 * k) & 15)));
  for (let i = 0; i < 320; i++) gas.unstep();
  const lost = differ(gas.gas, first) / nodes(lat), ink = sum(census(gas.gas).labels.slice(INK));
  assert.ok(lost > 0.9, `${(100 * lost).toFixed(1)} % of the nodes are not as they were`);
  assert.ok(ink > 100, `${ink} particles still have ink`);
});
