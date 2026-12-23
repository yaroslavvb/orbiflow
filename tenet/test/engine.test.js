// The engine: what its films must keep to, whatever the jets are. The numbers themselves are in lab/.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CORE, LIP, MEDIA, flowAt, rounds, sliceOf, solve } from '../engine/vortex.js';
import { PRESETS, T, filmChoice, fresh, why } from '../stage/model.js';
import { arrangement, carry, mouths, parted, sides, stirUp, triangle } from '../lab/measure.mjs';

const PLACES = [[0, 0], [0.3, 0.2], [-0.4, 0.1], [-0.6, -0.55], [0.1, 0.8], [0.7, -0.3]], IDS = Object.keys(PRESETS);
const jet = (x, y, degrees, time, more = {}) => ({ x, y, angle: (degrees * Math.PI) / 180, time, phase: 0.1, ...more });
const MIXED = [jet(-0.7, -0.35, 20, 1), jet(0.75, 0.4, 197, -1), jet(0, -0.7, 95, 0, { phase: 0.4 }), jet(0.1, 0.8, -80, 1, { rounds: 1, speed: 1.2 })];
const slices = (film, every = 8) => Array.from({ length: Math.floor(film.setup.K / every) + 1 }, (_, i) => i * every);
const each = (film, every) => slices(film, every).map((m) => [m]);
const off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), back = ([u, v]) => [-u, -v];
/** The film of a ready arrangement as the page has it, or its draft; solved once. */
const films = new Map();
const ready = (id, { draft = false, quick = false, ...more } = {}) => {
  const key = JSON.stringify([id, draft, quick, more]), s = fresh(id, more);
  if (!films.has(key)) films.set(key, solve(s.jets, { ...filmChoice(s, draft), quick }));
  return films.get(key);
};
/** One flow for both kinds, and found. */
const one = (film, say) => assert.ok(film.settled && film.blur === 0, `${say}: settled ${film.settled}, blur ${film.blur}, the last sweep moved ${film.record.at(-1)}`);

// ---- one flow
test('every ready arrangement has one flow for both kinds in water, as a loop and as a take, and settles in the other fluids too', () => {
  for (const id of IDS) for (const medium of ['water', 'ideal', 'honey']) for (const wrap of ['take', 'loop']) {
    const s = fresh(id, { medium, wrap });
    if (why(s, 'wrap', wrap)) continue;
    const own = PRESETS[id].medium === medium && PRESETS[id].wrap === wrap, film = ready(id, own ? {} : { medium, wrap, draft: true, quick: medium !== 'water' }), say = `${id}, ${medium}, ${wrap}`;
    if (medium === 'water') one(film, say); else assert.ok(film.settled, say);
    assert.ok(film.table.every(Number.isFinite), `${say}: a number that is none`);
  }
});

test('where nothing is blurred, forward ink and backward ink are carried by the very same flow', () => {
  for (const id of IDS) { const film = ready(id); for (const m of slices(film, 24)) for (const p of PLACES) { const [ahead, behind] = flowAt(film, m, ...p); assert.deepEqual(ahead, behind, `${id}, slice ${m}`); } }
});

test('and the puffs of both kinds ride it: seen from outside, each blob moves as all blobs of both kinds tell it to', () => {
  const film = solve(fresh('pair').jets, { ...filmChoice(fresh('pair')), tol: 1e-6 }), { K } = film.setup, h = T / K;
  let worst = 0, fastest = 0, without = 0;
  for (let m = 1; m < K; m++) {
    const [a, now, b] = [m - 1, m, m + 1].map((k) => sliceOf(film, k)), { blobs } = now, count = [now.forward, blobs.length / 4 - now.forward];
    for (const side of [0, 1]) for (let i = 0; i < count[side]; i++) {
      // one jet of a kind: its blobs stand in the order of their births, by their own clock, so the i-th is the same one in every slice that has it
      const at = (s) => (i < (side ? s.blobs.length / 4 - s.forward : s.forward) ? 4 * (i + side * s.forward) : -1), p = at(a), q = at(b), o = at(now);
      if (p < 0 || q < 0) continue;
      const went = [0, 1].map((k) => (b.blobs[q + k] - a.blobs[p + k]) / (2 * h)), told = [[0, 0], [0, 0]]; // by its own kind, by the other
      for (let j = 0; j < blobs.length; j += 4) if (j !== o) { // averaged over its own width
        const dx = blobs[o] - blobs[j], dy = blobs[o + 1] - blobs[j + 1], r2 = dx * dx + dy * dy, w = 1 / (1 / blobs[o + 3] + 1 / blobs[j + 3]), f = (blobs[j + 2] * (r2 * w < 1e-9 ? w : -Math.expm1(-r2 * w) / r2)) / (2 * Math.PI);
        const by = told[(j < 4 * now.forward) === (side === 0) ? 0 : 1]; by[0] -= f * dy; by[1] += f * dx;
      }
      worst = Math.max(worst, off(went, [told[0][0] + told[1][0], told[0][1] + told[1][1]])); without = Math.max(without, off(went, told[0])); fastest = Math.max(fastest, Math.hypot(...went));
    }
  }
  assert.ok(worst < 0.02 * fastest, `they are off by ${worst} at most, where the fastest runs ${fastest}`);
  assert.ok(without > 0.3 * fastest, `and without the other kind they would be off by ${without}`);
});

test('no two drops come to one place: the flow neither gathers nor spreads the fluid, so a small triangle of drops keeps its area', () => {
  for (const id of IDS) {
    const film = ready(id), { K } = film.setup;
    for (const m of slices(film, 48)) for (const [x, y] of PLACES) { // what flows into a small square flows out of it
      const h = 1e-4, f = (dx, dy) => flowAt(film, m, x + dx, y + dy)[0], out = (f(h, 0)[0] - f(-h, 0)[0] + f(0, h)[1] - f(0, -h)[1]) / (2 * h);
      assert.ok(Math.abs(out) < 1e-6, `${id}, slice ${m}: ${out}`);
    }
    for (const p of PLACES) for (const [from, to] of [[0, K], [K, 0]]) { // with the forward ink, and with the backward ink
      const { area, stretch } = triangle(film, p, from, to);
      assert.ok(Math.abs(area - 1) < 0.01 && stretch >= 1 - 1e-6, `${id}: a triangle at ${p} has ${area} of its area at the end, stretched ${stretch} times`);
    }
  }
});
test('and a whole round spot of drops does, though it is drawn out of shape; forward again, every drop is where it was', () => {
  const film = ready('pair'), { K } = film.setup, n = 720, ring = Array.from({ length: n }, (_, i) => [0.1 * Math.cos((2 * Math.PI * i) / n), -0.1 + 0.1 * Math.sin((2 * Math.PI * i) / n)]);
  const size = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % n]; return s + x * v - u * y; }, 0) / 2), then = ring.map((p) => carry(film, p, K / 3, (2 * K) / 3));
  const round = (r) => r.reduce((s, p, i) => s + off(p, r[(i + 1) % n]), 0);
  assert.ok(round(then) > 1.3 * round(ring), `its edge grows from ${round(ring)} to ${round(then)}`);
  assert.ok(Math.abs(size(then) / size(ring) - 1) < 2e-3, `its area from ${size(ring)} to ${size(then)}`);
  const home = Math.max(...then.map((p, i) => off(carry(film, p, (2 * K) / 3, K / 3), ring[i])));
  assert.ok(home < 1e-3, `one drop is ${home} from where it was`);
});

// ---- the same film
test('the same jets give the same film, to the last bit', () => {
  for (const [jets, choice] of [[MIXED, { loop: true }], [fresh('mirror').jets, {}], [arrangement(0), { medium: 'ideal' }], [MIXED, { medium: 'honey' }]]) {
    const [a, b] = [0, 1].map(() => solve(jets, { ...choice, slices: 96 }));
    assert.deepEqual(a.table, b.table); assert.deepEqual(a.record, b.record);
  }
});

test('no way of time is preferred: with every jet turned round it is the same film played backwards, to the last bit', () => {
  const stirs = [{ x: 0.1, y: 0, at: 2, turn: 2 }], turned = [{ x: 0.1, y: 0, at: T - 2, turn: -2 }], loop = true;
  for (const [jets, choice] of [[MIXED, { medium: 'honey' }], [MIXED, { medium: 'honey', loop }], [MIXED, { stirs }], [MIXED, { loop, stirs }], [MIXED, { medium: 'ideal' }], [fresh('mirror').jets, {}], [fresh('wheel').jets, { loop }]]) {
    const a = solve(jets, { ...choice, slices: 48 }), b = solve(jets.map((j) => ({ ...j, time: -j.time })), { ...choice, ...(choice.stirs ? { stirs: turned } : {}), slices: 48 }), { K } = a.setup;
    for (const m of slices(a, 4)) {
      // the same blobs in the same places, turning the other way, and the forward ones now backward
      const p = sliceOf(a, m), q = sliceOf(b, K - m), all = [...q.blobs];
      assert.deepEqual([...p.blobs], [...all.slice(4 * q.forward), ...all.slice(0, 4 * q.forward)].map((v, i) => (i % 4 === 2 ? -v : v)), `${JSON.stringify(choice)} at slice ${m}`);
      for (const at of PLACES) { const u = flowAt(a, m, ...at), v = flowAt(b, K - m, ...at).reverse().map(back); for (const k of [0, 1]) assert.ok(off(u[k], v[k]) < 1e-12); }
    }
  }
});

test('a draft and the film that takes its place are one film: the ink stays where it is', () => {
  for (const id of IDS) {
    const film = ready(id), draft = ready(id, { draft: true }), { K, loop } = draft.setup, strong = Math.max(...slices(draft).map((m) => Math.max(...sliceOf(draft, m).blobs.filter((_, i) => i % 4 === 2))));
    const { most } = parted(draft, film, slices(draft, 6).map((m) => [m, 2 * m]), [1, -1], 0.005 * strong);
    assert.ok(most < 0.04, `${id}: a blob is ${most} away`);
    for (const { dir, at, m } of mouths(fresh(id).jets, draft.setup, 0.45)) { // two seconds from its mouth
      const n = loop ? m + (dir * K) / 3 : Math.min(K, Math.max(0, m + (dir * K) / 3)), far = off(carry(draft, at, m, n), carry(film, at, 2 * m, 2 * n));
      assert.ok(far < 0.06, `${id}: ink that left at slice ${m} is ${far} away`);
    }
  }
});

test('begun with the film of nearly the same jets, as under a hand that drags, it settles soon and close to that one', () => {
  for (const id of ['star', 'pair', 'mirror']) {
    const s = fresh(id), first = ready(id, { draft: true }), jets = s.jets.map((j, i) => (i ? j : { ...j, x: j.x + 0.0005 })), film = solve(jets, { ...filmChoice(s, true), near: first.end });
    one(film, id);
    assert.ok(film.record.length <= 12, `${id} took ${film.record.length} sweeps`);
    const { most, mean } = parted(film, first, each(film, 4));
    assert.ok(mean < 0.005 && most < 0.06, `${id}: the blobs moved by ${mean} in the mean and ${most} at most`);
  }
});

test('a loop ends as it began', () => {
  for (const [jets, medium] of [...IDS.filter((id) => PRESETS[id].wrap === 'loop').map((id) => [id, 'water']), [MIXED, 'water'], [MIXED, 'honey']]) {
    const film = typeof jets === 'string' ? ready(jets) : solve(jets, { medium, loop: true }), { K } = film.setup;
    for (const p of PLACES) { const far = off(flowAt(film, 0, ...p)[0], flowAt(film, K, ...p)[0]); assert.ok(far < 3e-3, `${typeof jets === 'string' ? jets : medium}: ${far}`); }
  }
});

// ---- which way cause runs
test('a stir changes forward ink after it and backward ink before it, and nothing on the other side where one kind is alone', () => {
  const at = 3, stirs = [{ x: 0, y: 0, at, turn: 2 }];
  for (const medium of ['water', 'ideal']) {
    const [[f], [, b]] = [jet(-0.8, 0.3, 0, 1), jet(0.8, -0.3, 180, -1)].map((j) => sides(solve([j], { medium }), solve([j], { medium, stirs }), at));
    assert.equal(f.before.most, 0); assert.equal(b.after.most, 0);
    assert.ok(f.after.most > 0.1 && b.before.most > 0.1, `the stir is felt: ${f.after.most} after, ${b.before.most} before`);
  }
});
test('where both are there each turns the other aside, so a stir is felt on both sides, but mostly on those', () => {
  const { jets } = fresh('pair'), choice = filmChoice(fresh('pair')), calm = solve(jets, choice), film = stirUp(jets, choice, { x: 0, y: 0, at: 3, turn: 1 });
  assert.ok(film, 'the film can be followed as the hand turns harder');
  const [f, b] = sides(calm, film, 3);
  assert.ok(f.after.mean > 3 * f.before.mean && f.before.mean > 1e-3, `forward: ${f.before.mean} before, ${f.after.mean} after`);
  assert.ok(b.before.mean > 3 * b.after.mean && b.after.mean > 1e-3, `backward: ${b.before.mean} before, ${b.after.mean} after`);
});

// ---- one pair of blobs, by hand
const PAIR = { rounds: 1, phase: 0, blow: 0.1, speed: 2 }; // so short a blow sheds one pair
const middle = (film, m) => { const { blobs } = sliceOf(film, m); return [(blobs[0] + blobs[4]) / 2, (blobs[1] + blobs[5]) / 2]; };
test('a pair of blobs far from others runs at the speed theory gives', () => {
  for (const medium of ['ideal', 'water']) {
    const film = solve([jet(-0.5, 0, 30, 1, PAIR), jet(40, 40, 0, 1, PAIR)], { medium });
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

// ---- symmetries
const turnBy = (a) => ([u, v]) => [Math.cos(a) * u - Math.sin(a) * v, Math.sin(a) * u + Math.cos(a) * v];
/** Is the film the same once every place p is put at `move(p)` and slice m at `then(m)`? `way` −1: played backwards. */
function same(film, move, then, way, say) {
  for (const m of slices(film)) for (const p of PLACES) {
    const w = move(flowAt(film, m, ...p)[0]), u = flowAt(film, then(m), ...move(p))[0], far = off(way < 0 ? back(w) : w, u);
    assert.ok(far < 1e-5, `${say}, slice ${m}: ${far}`);
  }
}
const exact = (id) => { const s = fresh(id), film = solve(s.jets, { ...filmChoice(s, true), tol: 1e-6 }); one(film, id); return film; };
test('the Star turned by two places is itself a little later, and in a mirror itself played backwards', () => {
  const film = exact('star'), { K } = film.setup, two = turnBy((2 * Math.PI) / 3);
  same(film, two, (m) => (m + K / 6) % K, 1, 'turned');
  same(film, ([x, y]) => two([x, -y]), (m) => K - m, -1, 'in a mirror'); // it stands between places 0 and 1
});
test('the Wheel turned by one place is itself played backwards', () => {
  const film = exact('wheel'), { K } = film.setup;
  same(film, turnBy(Math.PI / 4), (m) => K - m, -1, 'by one'); same(film, turnBy(Math.PI / 2), (m) => m, 1, 'by two');
});
test('the Mirror and the Pair, seen in a mirror, are themselves played backwards', () => {
  for (const id of ['mirror', 'pair']) { const film = exact(id), { K } = film.setup; same(film, ([x, y]) => [-x, y], (m) => K - m, -1, id); }
});
test('a jet that runs both ways alone: at the half the fluid stands still', () => {
  const film = solve([jet(-0.6, 0, 0, 0)], { tol: 1e-7 }), { K } = film.setup;
  one(film, 'both ways');
  for (const p of PLACES) assert.ok(Math.hypot(...flowAt(film, K / 2, ...p)[0]) < 1e-5);
  assert.ok(Math.hypot(...flowAt(film, (5 * K) / 12, -0.4, 0)[0]) > 0.02, 'and before it does not');
});

// ---- honey
test('honey moves only while a jet pushes, the same jets backwards undo it, and a drop goes the way it came', () => {
  const own = { rounds: 1, phase: 0, blow: 1 }, film = solve([jet(-0.5, 0, 0, 1, own)], { medium: 'honey' }), { K } = film.setup;
  assert.ok(flowAt(film, K / 12, 0, 0)[0][0] > 0.05, 'it blows to the right');
  for (const m of slices(film)) if (m > K / 6) assert.deepEqual(flowAt(film, m, 0, 0)[0].map(Math.abs), [0, 0]);
  const both = solve([jet(-0.5, 0, 0, 1, own), jet(-0.5, 0, 0, -1, own)], { medium: 'honey' });
  for (const p of PLACES) { const there = carry(both, p, 0, K / 2), again = carry(both, p, 0, K); assert.ok(off(p, again) < 1e-6 && off(p, there) > 1e-3, `${p} goes to ${there} and ends at ${again}`); }
});

test('rounds stay inside a take, and do not overlap', () => {
  for (const loop of [false, true]) for (let n = 1; n <= 6; n++) for (const phase of [0, 0.1, 0.5, 0.99, 1]) for (const blow of [0.1, 0.9, 3]) {
    const all = rounds({ rounds: n, phase, blow }, { T, loop }), say = JSON.stringify({ loop, n, phase, blow, all });
    assert.ok(all.length <= n && (all.length >= (loop ? n : 1) || blow > 1), say); // (a long blow at a late moment may not fit)
    all.forEach(([a, b], i) => { assert.ok(b > a && a >= 0 && (loop || b <= T), say); if (i) assert.ok(a >= all[i - 1][1], say); });
    if (loop) assert.ok(all[0][0] + T >= all.at(-1)[1], say); // nor across the seam
  }
});

test('no jets, one jet, jets of one kind, two in one place and twelve of them all make a sound film', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => jet(0.9 * Math.cos(i), 0.9 * Math.sin(i), 57 * i, (i % 3) - 1, { phase: (i % 5) / 5 }));
  const stages = [[], [jet(0, 0, 0, 0)], [jet(-0.5, 0, 0, 1)], MIXED.map((j) => ({ ...j, time: -1 })), [jet(0.2, 0, 0, 1), jet(0.2, 0, 0, -1)], [jet(0.2, 0, 0, 1), jet(0.2, 0, 180, 1)], twelve];
  for (const jets of stages) for (const choice of [{ medium: 'honey' }, { medium: 'water', loop: true }, { medium: 'ideal' }]) {
    const film = solve(jets, { ...choice, slices: 48, rounds: 1, ...(jets === twelve ? { tol: 1 } : {}) }); // of twelve jets a few sweeps are enough here
    assert.ok(film.table.every(Number.isFinite)); assert.equal(film.table.length, 4 * film.wide * (film.setup.K + 1));
    assert.ok([[0, 0], [0.2, 0], ...PLACES].every(([x, y]) => flowAt(film, 24, x, y).flat().every(Number.isFinite)));
  }
});
