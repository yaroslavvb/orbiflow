import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { FAMOUS } from '../src/famous-data.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { buildJets, jetPackets } from '../src/jets.js';
import { jetWellPresets } from '../src/jet-wells.js';
import { extraJetWells } from '../src/jet-well-sites.js';
import { mdot, toDisc } from '../src/hyp.js';
import { dot3 } from '../src/gl-math.js';

function layout(sig, text) {
  tcClear();
  const m = makeModel(sig);
  if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  return { d, set: buildJets(m, d) };
}

test('∗2223 can reach 44 distinct dye sites without changing the jets or existing wells', () => {
  try {
    for (const text of ['', 'g1_c2.0.0.1', 'g1_p4.1032.0213.2310']) {
      const { d, set } = layout('*2223', text);
      const before = structuredClone(set), count = 44 - set.wells.length;
      const extra = extraJetWells(set, d, count);
      assert.equal(extra.length, count);
      assert.deepEqual(extraJetWells(set, d, 4), extra.slice(0, 4));
      assert.deepEqual(set, before);
      const wells = [...set.wells, ...extra];
      assert.equal(new Set(wells.map(w => w.name)).size, 44);
      const packets = jetPackets({ ...set, wells }, 1);
      assert.deepEqual(packets.slice(0, set.jets.length), jetPackets(set, 1).slice(0, set.jets.length));
      assert.equal(packets.filter(p => p.inkOnly).length, 44);
    }
  } finally { tcClear(); }
});

test('supplemental wells use distinct physical sites on each supported catalog surface', () => {
  for (const { ascii } of FAMOUS.entries) {
    const { set, d } = layout(ascii);
    if (!d) continue;
    const extra = extraJetWells(set, d, 8);
    assert.equal(extra.length, 8, ascii);
    const prior = [...set.wells];
    for (const w of extra) {
      assert.equal(w.index, prior.length);
      assert.ok(w.radius > 0 && w.radius < Infinity);
      if (d.kind === 'E') {
        assert.ok(w.uv.every(x => x >= 0 && x < 1), ascii);
        for (const { M, t } of d.syms) for (const o of prior) {
          const [u, v] = w.uv;
          let x = M[0] * u + M[1] * v + t[0] - o.uv[0], y = M[2] * u + M[3] * v + t[1] - o.uv[1];
          if (!d.rosette) x -= Math.round(x);
          if (!d.frieze && !d.rosette) y -= Math.round(y);
          assert.ok(Math.hypot(x, y) > 1e-6, ascii);
        }
      } else {
        assert.ok(w.copies.length && w.copies.every(c => c.v.every(v => v === 0)), ascii);
        const { q, p } = w.copies[0];
        if (q) assert.ok(Math.hypot(...toDisc(q)) ** 2 < 0.9955, ascii);
        for (const o of prior) for (const c of o.copies) {
          assert.ok(q ? -mdot(q, c.q) > 1 + 1e-8 : dot3(p, c.p) < 1 - 1e-8, ascii);
        }
      }
      prior.push(w);
    }
  }
});

test('a coloured jet lends its own hue and timing to the new sites', () => {
  try {
    const { d, set } = layout('*2223', 'g1_c2.0.0.1_t2.0.0.1');
    const extra = extraJetWells(set, d, 44 - set.wells.length);
    assert.equal(extra.length + set.wells.length, 44);
    assert.equal(new Set(extra.map(w => w.tph)).size, 2);
    for (const w of extra) {
      const jet = set.jets.find(j => j.src === w.src && j.tcv === w.tcv);
      assert.equal(w.hue, jet.hue);
      assert.equal(w.ink, jet.ink);
      assert.equal(w.tph, jet.tph);
    }
  } finally { tcClear(); }
});

// Where the copies of a colouring do not fit the grid, the walls of the surface's own piece carry the colours (tc-inks.js, since Sun 27 Dec 2026): a family is then one well, and the card said of every count of oo in colours
// "No symmetric layout found for 4 wells. Try 0."
test('a surface whose walls carry the colours has the counts of wells that it has without them, each a whole layout, in the colour of its jet where it is seen', () => {
  try {
    let over = 0;
    for (const [sig, texts] of [['oo', ['c2.1.0.0.0', 'c5.1.0.0.0']], ['ooo', ['c2.1.0.0.0.0.0.0']], ['o33', ['c3.1.0.0', 'c3.0.0.1']], ['o2', ['c3.0.1']], ['iiii', ['c3.1.0.0']], ['fff', ['c3.1.0']], ['oo', ['c2.1.0.0.0_t2.0.0.1.0']]]) {
      const bare = layout(sig), plain = jetWellPresets(bare.set, bare.d, sig);
      const placed = new Map(plain.counts.slice().map((n) => [n, plain.choose(n).length]));
      for (const text of texts) {
        const { d, set } = layout(sig, text), plan = jetWellPresets(set, d, sig), copies = d.times.N, name = `${sig} ${text}`;
        assert.equal(plan.natural, copies * plain.natural, name);
        for (const n of plan.counts.slice()) {
          const wells = plan.choose(n);
          assert.equal(wells.length, n, name);
          if (copies === 1) { assert.equal(plan.problem(wells), '', `${name}: ${n} wells`); if (placed.has(n)) assert.equal(wells.length, placed.get(n), name); }
          else assert.equal(plan.problem(wells) === '', n === 0 || n % copies === 0, `${name}: ${n} wells on ${copies} copies: "${plan.problem(wells)}"`);
        }
        for (const w of extraJetWells(set, d, 40)) {
          const jet = set.jets.find((j) => 'extra:' + j.name === w.key), perm = w.inkAt, seen = perm[1] ? perm[0] - w.tccNow : perm[0] + w.tccNow, n = d.tc.n;
          assert.equal(((seen % n) + n) % n, jet.tccNow, `${name}: a well beside the jet ${jet.name} is seen in that jet's colour`);
          assert.equal(w.hue, d.colorSym.inks[w.tccNow], name);
          if (w.tccNow !== jet.tccNow) over++;
        }
      }
    }
    assert.ok(over >= 5, `${over} of them lie over a wall that turns the inks`);
  } finally { tcClear(); }
});

test('rosettes skip sites in the corners of the square beyond the fluid disc', () => {
  for (const sig of ['.', '5.', '*5.']) {
    const { d, set } = layout(sig);
    // Aim the first candidate just outside the rim, still inside the square.
    const a = Math.SQRT1_2, edge = 0.5 + a * (0.5 * d.rosette.rim - 0.01);
    const jet = { ...set.jets[0], uv: [edge, edge], ahead: [a, a], left: [-a, a] };
    const extra = extraJetWells({ ...set, jets: [jet] }, d, 4);
    assert.equal(extra.length, 4, sig);
    for (const { uv: [u, v] } of extra) assert.ok(Math.hypot(u - 0.5, v - 0.5) < 0.5 * d.rosette.rim, sig);
  }
});

test('a grid too coarse for any new site terminates without injecting ink', () => {
  const { d, set } = layout('oo');
  assert.deepEqual(extraJetWells(set, { ...d, domHalf: [100, 100] }, 4), []);
  assert.deepEqual(extraJetWells(set, d, 0), []);
});

test('the saved ∗2223 has one four-hue phase, two phases and three complete mixed groups', () => {
  try {
    const { d, set } = layout('*2223', 'g1_p4.1032.0213.2310_t2.1.1.0');
    const plan = jetWellPresets(set, d, '*2223');
    assert.deepEqual(plan.counts, [0, 4, 8, 20, 32, 44]);
    assert.equal(plan.natural, 44);
    assert.equal(plan.choose(44), set.wells);
    assert.equal(plan.choose(19), set.wells);
    assert.deepEqual(plan.choose(0), []);
    const four = plan.choose(4);
    assert.equal(plan.choose(4), four);
    assert.deepEqual(new Set(four.map(w => w.tccNow)), new Set([0, 1, 2, 3]));
    assert.ok(four.every(w => w.tph === 0 && !w.mixedTc && w.copies.length));
    assert.equal(set.jets.length, 192);
    for (const n of plan.counts) {
      const wells = plan.choose(n);
      assert.equal(wells.length, n);
      assert.equal(wells.filter(w => w.mixedTc).length, Math.max(0, n - 8));
      for (const w of wells) {
        const full = set.wells[w.index];
        assert.equal(w.name, full.name);
        assert.ok(w.radius >= full.radius && w.radius <= 3 * full.radius);
      }
      assert.equal(jetPackets({ ...set, wells }, 1).length, 192 + n);
    }
  } finally { tcClear(); }
});

test('catalogue presets retain the exact native set and precompute every offered count', () => {
  for (const { ascii } of FAMOUS.entries) {
    const { d, set } = layout(ascii);
    const plan = jetWellPresets(set, d, ascii);
    if (!d) { assert.equal(plan, null); continue; }
    assert.equal(plan.choose(null), set.wells);
    assert.ok(plan.counts.includes(set.wells.length));
    assert.equal(plan.counts[0], 0);
    assert.ok(plan.counts.at(-1) >= 4);
    for (const n of plan.counts) {
      const choice = plan.choose(n);
      assert.equal(choice.length, n, ascii);
      assert.equal(plan.choose(n), choice);
      assert.ok(choice.every(w => w.uv || w.copies.length), ascii);
    }
    assert.equal(plan.choose(plan.natural), set.wells);
    assert.equal(jetWellPresets({ ...set, waves: true }, d, ascii), null);
  }
});

test('prefer entire families, warn when an explicit count cuts one and recover on a complete stop', () => {
  try {
    const { d, set } = layout('*642', 'c2.0.0.1_t2.0.0.1');
    const plan = jetWellPresets(set, d, '*642');
    assert.equal(plan.choose(1)[0].phases.length, 2);
    assert.equal(plan.problem(plan.choose(1)), '');
    assert.deepEqual(plan.choose(2).map(w => w.tph).sort(), [0, 0.5]);
    const saved = layout('*2223', 'g1_p4.1032.0213.2310_t2.1.1.0');
    const star = jetWellPresets(saved.set, saved.d, '*2223');
    assert.match(star.problem(star.choose(4)), /4 wells.*8/);
    for (const k of [8, 20, 32, 44, 0]) assert.equal(star.problem(star.choose(k)), '');
    const torus = layout('o', 't3.2.0'), extra = jetWellPresets(torus.set, torus.d, 'o');
    assert.ok(extra.counts.includes(3));
    assert.equal(extra.problem(extra.choose(3)), '');
    assert.equal(new Set(extra.choose(3).map(w => w.tcv)).size, 3);
    assert.match(extra.problem(extra.choose(2)), /Try 3\./);
  } finally { tcClear(); }
});
