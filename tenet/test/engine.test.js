// The engine: what its films must keep to, whatever the jets are. The numbers themselves are in lab/.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CORE, LIP, MEDIA, flowAt, rounds, sendBack, sliceOf, solve } from '../engine/vortex.js';
import { CHOICES, FEEL, PRESETS, T, filmChoice, fresh, why } from '../stage/model.js';

const PLACES = [[0, 0], [0.3, 0.2], [-0.4, 0.1], [-0.6, -0.55], [0.1, 0.8], [0.7, -0.3]];
const jet = (x, y, degrees, time, more = {}) => ({ x, y, angle: (degrees * Math.PI) / 180, time, phase: 0.1, ...more });
const MIXED = [jet(-0.7, -0.35, 20, 1), jet(0.75, 0.4, 197, -1), jet(0, -0.7, 95, 0, { phase: 0.4 }), jet(0.1, 0.8, -80, 1, { rounds: 1, speed: 1.2 })];
/** The largest difference between two pairs of flows, [what carries forward ink, what carries backward ink]. */
const gap = (a, b) => Math.max(...[0, 1].map((k) => Math.hypot(a[k][0] - b[k][0], a[k][1] - b[k][1])));
/** The largest distance between the blobs of two slices, for the forward ones and for the backward ones. */
function moved(a, b, m, n = m) {
  const p = sliceOf(a, m), q = sliceOf(b, n), far = [0, 0];
  assert.equal(p.blobs.length, q.blobs.length);
  for (let i = 0; i < p.blobs.length; i += 4) {
    const k = i < 4 * p.forward ? 0 : 1;
    far[k] = Math.max(far[k], Math.hypot(p.blobs[i] - q.blobs[i], p.blobs[i + 1] - q.blobs[i + 1]));
  }
  return far;
}
const slices = (film, every = 8) => Array.from({ length: Math.floor(film.setup.K / every) + 1 }, (_, i) => i * every);

test('every direction turned round is the same film played backwards', () => {
  const stirs = [{ x: 0.1, y: 0, at: 2, turn: 2 }], turned = [{ x: 0.1, y: 0, at: T - 2, turn: -2 }], back = MIXED.map((j) => ({ ...j, time: -j.time }));
  const loop = true, choices = [
    { medium: 'honey' }, { medium: 'honey', loop }, { medium: 'water' }, { medium: 'water', loop }, { medium: 'ideal' },
    { medium: 'water', feel: FEEL.forward }, { medium: 'ideal', feel: FEEL.some },
  ];
  for (const choice of choices) {
    const a = solve(MIXED, { ...choice, stirs, slices: 48 }), { K } = a.setup;
    const b = solve(back, { ...choice, stirs: turned, slices: 48, feel: [...(choice.feel ?? [1, 1])].reverse() });
    for (const m of slices(a, 4)) {
      // the same blobs in the same places, turning the other way, and the forward ones now backward
      const p = sliceOf(a, m), q = sliceOf(b, K - m), all = [...q.blobs], other = (v, i) => (i % 4 === 2 ? -v : v);
      assert.deepEqual([...p.blobs], [...all.slice(4 * q.forward), ...all.slice(0, 4 * q.forward)].map(other));
      for (const [x, y] of PLACES) {
        const u = flowAt(a, m, x, y), v = flowAt(b, K - m, x, y).reverse().map((w) => w.map((c) => -c));
        assert.ok(gap(u, v) < 1e-12, `${JSON.stringify(choice)} at slice ${m}`);
      }
    }
  }
});

test('every preset settles in every fluid, coupling and shape of time it allows', () => {
  for (const id of Object.keys(PRESETS)) for (const medium of ['honey', 'water', 'ideal']) for (const wrap of ['take', 'loop']) for (const feel of Object.keys(CHOICES.feel.of)) {
    const s = fresh(id, { medium, wrap, feel });
    if (why(s, 'wrap', wrap)) continue;
    const { medium: fluid, wrap: shape } = PRESETS[id];
    if (medium === fluid && wrap !== shape && feel !== 'both') continue; // where they feel each other fully it is hardest
    // as the page asks for it; what is not the preset's own on half the slices, with as many sweeps
    const film = solve(s.jets, { ...filmChoice(s), ...(feel === 'both' && medium === fluid && wrap === shape ? {} : { slices: 96 }) });
    assert.ok(film.settled, `${id}, ${medium}, ${wrap}, ${feel}: ${film.record.map((v) => v.toExponential(0)).join(' ')}`);
    assert.ok(film.table.every(Number.isFinite), `${id}, ${medium}, ${wrap}, ${feel}: a number that is none`);
  }
});

test('a loop ends as it began', () => {
  for (const [jets, medium] of [[fresh('star').jets, 'water'], [fresh('crossfire').jets, 'water'], [MIXED, 'water'], [MIXED, 'honey']]) {
    const film = solve(jets, { medium, loop: true }), { K } = film.setup;
    for (const [x, y] of PLACES) assert.ok(gap(flowAt(film, 0, x, y), flowAt(film, K, x, y)) < 1e-3);
  }
});

test('a stir changes what comes after it for forward ink and what comes before it for backward ink', () => {
  const at = 3, hand = 0.3, jets = [jet(-0.8, 0.3, 0, 1), jet(0.8, -0.3, 180, -1)]; // the hand is in the fluid for .3 s on either side of its moment
  for (const medium of ['water', 'ideal']) {
    const calm = solve(jets, { medium, feel: FEEL.none }), after = [0, 0], before = [0, 0];
    const stirred = solve(jets, { medium, feel: FEEL.none, stirs: [{ x: 0, y: 0, at, turn: 2 }] });
    for (const m of slices(calm, 1)) {
      const t = (m * T) / calm.setup.K, far = moved(calm, stirred, m);
      if (t < at - hand) { assert.equal(far[0], 0, `forward at ${t} s`); before[1] = Math.max(before[1], far[1]); }
      if (t > at + hand) { assert.equal(far[1], 0, `backward at ${t} s`); after[0] = Math.max(after[0], far[0]); }
    }
    assert.ok(after[0] > 0.1 && before[1] > 0.1, `the stir is felt: ${after[0]} after, ${before[1]} before`);
  }
});

// ---- who comes home
const AROUND = [90, 210, 330].map((a) => jet(0.75 * Math.cos((a * Math.PI) / 180), 0.75 * Math.sin((a * Math.PI) / 180), a + 180, 1));
/** The farthest any vortex is, at a time on the way back, from where it was as long before the half. Those not yet born then do
 *  not count. */
function astray(medium, t) {
  const film = sendBack(AROUND, { medium }), { K } = film.setup, m = Math.round((t * K) / T);
  const now = sliceOf(film, m).blobs, then = sliceOf(film, K - m).blobs, each = now.length / 3, was = then.length / 3;
  let far = 0;
  for (let j = 0; j < 3; j++) for (let i = 0; i < was; i += 4) {
    const a = j * each + i, b = j * was + i;
    far = Math.max(far, Math.hypot(now[a] - then[b], now[a + 1] - then[b + 1]));
  }
  return far;
}
test('sent back, honey goes the way it came, to the last bit', () => {
  const film = sendBack(AROUND, { medium: 'honey' }), { K } = film.setup;
  for (const m of slices(film, 1).filter((m) => m > K / 2)) {
    const a = sliceOf(film, m).blobs, b = sliceOf(film, K - m).blobs;
    assert.deepEqual([...a], [...b].map((v, i) => (i % 4 === 2 ? -v : v)));
  }
});
test('sent back, the vortices of the ideal fluid retrace their paths to the very lips they came from', () => {
  for (const t of [3.5, 4, 4.5, 5, 5.3, 5.5, 5.7, 5.9]) { const far = astray('ideal', t); assert.ok(far < 1e-4, `at ${t} s they are ${far} away`); }
});
test('sent back, water does not come home', () => { assert.ok(astray('water', 5) > 0.1); });
/** The flow as the painter reads it, between two slices the mean of both, and a walk along it with the ink. */
const between = (film, t, x, y) => {
  const m = Math.min(film.setup.K - 1e-9, (t * film.setup.K) / T), i = Math.floor(m), a = flowAt(film, i, x, y)[0], b = flowAt(film, i + 1, x, y)[0];
  return [0, 1].map((k) => a[k] + (m - i) * (b[k] - a[k]));
};
function walk(film, [x, y], from, to, steps) {
  const h = (to - from) / steps;
  for (let i = 0; i < steps; i++) {
    const t = from + i * h, a = between(film, t, x, y), b = between(film, t + h / 2, x + (h * a[0]) / 2, y + (h * a[1]) / 2);
    x += h * b[0]; y += h * b[1];
  }
  return [x, y];
}
test('sent back, the ink of the ideal fluid is at its mouth again', () => {
  const film = sendBack(AROUND, { medium: 'ideal' });
  for (const { x, y, angle } of AROUND) for (const across of [-0.06, 0, 0.06]) for (const left of [0.15, 0.45, 0.75]) {
    const mouth = [x - across * Math.sin(angle), y + across * Math.cos(angle)], back = walk(film, mouth, left, T - left, 384);
    const far = Math.hypot(back[0] - mouth[0], back[1] - mouth[1]);
    assert.ok(far < 0.002, `ink that left at ${left} s comes back ${far.toFixed(4)} away`);
  }
});
test('a draft on half the slices is the same film, so that nothing jumps when it gives way', () => {
  for (const [jets, choice] of [[fresh('relay').jets, {}], [fresh('crossfire').jets, {}], [MIXED, { loop: true }]]) {
    const film = solve(jets, choice), draft = solve(jets, { ...choice, slices: 96 });
    for (const m of slices(draft, 6)) assert.ok(Math.max(...moved(draft, film, m, 2 * m)) < 0.02, `at slice ${m} of the draft: ${moved(draft, film, m, 2 * m)}`);
  }
});

// ---- one pair of blobs, by hand
const PAIR = { rounds: 1, phase: 0, blow: 0.1, speed: 2 }; // so short a blow sheds one pair
const middle = (film, m) => { const { blobs } = sliceOf(film, m); return [(blobs[0] + blobs[4]) / 2, (blobs[1] + blobs[5]) / 2]; };
test('a pair of blobs far from others runs at the speed theory gives', () => {
  for (const medium of ['ideal', 'water']) {
    const film = solve([jet(-0.5, 0, 30, 1, PAIR), jet(40, 40, 0, 1, PAIR)], { medium, feel: FEEL.none });
    const { K, nu, drag } = film.setup, [a, b] = [Math.round(K / 6), Math.round((5 * K) / 6)];
    assert.equal(sliceOf(film, a).blobs.length, 4 * 4);
    // each rides with the other's flow, averaged over its own width: Γ (1 − exp(−d²/2w²)) / 2πd, with Γ fading and w growing
    const d = 2 * LIP, turn = Math.abs(sliceOf(film, a).blobs[2]), n = 1000, h = ((b - a) * T) / K / n;
    let way = 0;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * h, own = (a * T) / K + s;
      way += (h * turn * Math.exp(-drag * s) * (1 - Math.exp(-(d * d) / (2 * CORE * CORE + 8 * nu * own)))) / (2 * Math.PI * d);
    }
    const [p, q] = [middle(film, a), middle(film, b)], went = Math.hypot(q[0] - p[0], q[1] - p[1]);
    assert.ok(Math.abs(went / way - 1) < 1e-3, `${medium}: went ${went}, theory ${way}`);
    assert.ok(Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.PI / 6) < 1e-3, 'straight along the jet');
  }
});
test('a blob widens by 4νt and fades as e^(−λt), and in the ideal fluid does neither', () => {
  for (const medium of ['water', 'ideal']) {
    const film = solve([jet(0, 0, 0, 1, PAIR)], { medium }), { K, nu, drag } = film.setup, at = (m) => sliceOf(film, m).blobs, first = at(K / 6);
    const close = (a, b, say) => assert.ok(Math.abs(a / b - 1) < 1e-5, `${medium}, ${say}: ${a}, not ${b}`);
    assert.deepEqual([nu, drag], [MEDIA[medium].nu, MEDIA[medium].drag]);
    for (const m of [K / 6, K / 3, K / 2, K]) {
      const t = (m * T) / K;
      close(1 / at(m)[3], CORE ** 2 + 4 * nu * t, 'width'); close(at(m)[2], first[2] * Math.exp(-drag * (t - 1)), 'turn');
    }
  }
});

test('the Star and the Wheel: turned by two places they are later, in a mirror they run backwards', () => {
  for (const id of ['star', 'wheel']) {
    const s = fresh(id), n = s.jets.length, film = solve(s.jets, { ...filmChoice(s), slices: 96, tol: 1e-7, sweeps: 60 }), { K } = film.setup;
    const a = (4 * Math.PI) / n, c = Math.cos(a), q = Math.sin(a);
    const turned = ([u, v]) => [c * u - q * v, q * u + c * v], glass = ([u, v]) => [c * u + q * v, q * u - c * v]; // the mirror stands between places 0 and 1
    for (const m of slices(film)) for (const p of PLACES) {
      const here = flowAt(film, m, ...p);
      assert.ok(gap(here.map(turned), flowAt(film, (m + K / n) % K, ...turned(p))) < 1e-5, `${id} turned, slice ${m}`);
      assert.ok(gap(here.map(glass), flowAt(film, K - m, ...glass(p)).reverse().map((w) => w.map((v) => -v))) < 1e-5, `${id} in a mirror, slice ${m}`);
    }
  }
});

test('rounds stay inside a take, and do not overlap', () => {
  for (const loop of [false, true]) for (let n = 1; n <= 6; n++) for (const phase of [0, 0.1, 0.5, 0.99, 1]) for (const blow of [0.1, 0.9, 3]) {
    const all = rounds({ rounds: n, phase, blow }, { T, loop }), say = JSON.stringify({ loop, n, phase, blow, all });
    assert.ok(all.length <= n && (all.length >= (loop ? n : 1) || blow > 1), say); // (a long blow at a late moment may not fit)
    all.forEach(([a, b], i) => { assert.ok(b > a && a >= 0 && (loop || b <= T), say); if (i) assert.ok(a >= all[i - 1][1], say); });
    if (loop) assert.ok(all[0][0] + T >= all.at(-1)[1], say); // nor across the seam
  }
});

test('no jets, one jet, two in one place and twelve of them all make a sound film', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => jet(0.9 * Math.cos(i), 0.9 * Math.sin(i), 57 * i, (i % 3) - 1, { phase: (i % 5) / 5 }));
  const stages = [[], [jet(0, 0, 0, 0)], [jet(0.2, 0, 0, 1), jet(0.2, 0, 0, -1)], [jet(0.2, 0, 0, 1), jet(0.2, 0, 180, 1)], twelve];
  for (const jets of stages) for (const choice of [{ medium: 'honey' }, { medium: 'water', loop: true }, { medium: 'ideal' }]) {
    const film = solve(jets, { ...choice, slices: 48, sweeps: 4 });
    assert.ok(film.table.every(Number.isFinite));
    assert.ok([[0, 0], [0.2, 0], ...PLACES].every(([x, y]) => flowAt(film, 24, x, y).flat().every(Number.isFinite)));
  }
});
