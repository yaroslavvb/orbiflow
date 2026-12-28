// A length changes in eighths of a normal slider step. Check copies through the
// picture, as the fluid carries them, even when the nearest tile changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, setLen } from '../src/model.js';
import { buildFluidDomain, foldPoint, picToDomMatrix } from '../src/fluid-domain.js';
import { apply, inv, mul, dist } from '../src/hyp.js';
import { buildJets } from '../src/jets.js';
import { buildWaves, WAVE_TUNE } from '../src/waves.js';
import { scene } from '../src/pattern.js';

function checkStep(sig, id, end, fromScene = false) {
  const m = makeModel(parseSignature(sig));
  let prev;
  for (let k = 8; k >= 0; k--) {
    const v = end - 0.02 * k / 8;
    setLen(m, id, v);
    const d = buildFluidDomain(m), P = picToDomMatrix(m, d).M;
    const sc = fromScene ? scene(m, 4.4, { cache: false }) : null;
    const { jets } = buildJets(m, d, sc);
    const waves = buildWaves(m, d, sc, prev?.waves);
    if (prev) {
      const back = mul(prev.P, inv(P));
      const carry = p => foldPoint(prev.d, apply(back, p), 96).q;
      const near = (name, q, copies, unit) => {
        const move = Math.min(...copies.map(p => dist(q, p))) / unit;
        assert.ok(move < 0.55, `${sig} cut ${id} at ${v}: ${name} moved ${move} radii or gaps`);
      };
      if (m.st.mirrorDouble === 'two-border') {
        for (const j of jets) {
          const old = prev.jets.find(o => o.name === j.name);
          // (one between the features comes and goes by degrees, a small one: jet-between.js)
          if (!old && (j.kind === 'middle' || j.kind === 'cut') && j.base < 0.4 * jets[0].base) continue;
          assert.ok(old, `${sig} keeps ${j.name}`);
          near(j.name, carry(j.q), old.copies.map(c => c.q), old.radius);
        }
      }
      assert.equal(waves.sites.length, prev.waves.sites.length);
      for (const s of waves.sites) {
        const q = carry(s.P);
        if (q[2] >= 19) continue; // same disc cutoff as waves-sweep
        const row = prev.waves.sites.filter(o => o.kind === s.kind && o.fi === s.fi && o.from === s.from);
        near(`${s.kind} ${s.fi}`, q, row.flatMap(o => o.copies.map(c => c.p)), prev.waves.gap);
      }
    }
    prev = { P, d, waves, jets };
  }
}

test('the reflected cuff keeps the same marked origin on both copies of a two-border surface', () => {
  for (const fromScene of [false, true]) {
    for (const sig of ['*22*', '*22x', '*23*', '*3*']) {
      for (const end of [2, 2.4, 2.41]) checkStep(sig, 1, end, fromScene);
    }
    for (const end of [0.6, 0.62, 2.42]) checkStep('*22*', 2, end, fromScene);
  }
});

test('a short neck does not make a distant funnel or waist lose its row of ripples', () => {
  for (const [sig, id, ends] of [['ffff', 5, [1.72]], ['off', 4, [1.7]], ['oof', 4, [1.4]], ['oof', 5, [1.4, 1.42, 1.5]]]) {
    for (const end of ends) checkStep(sig, id, end);
  }
});

test('roundoff in a length sweep moves rings by less than a gap across seven handles', () => {
  const sig = 'ooooooo', cuts = makeModel(parseSignature(sig)).st.cuts;
  for (const id of Object.keys(cuts)) {
    // Decimal input and the same slider value reached by adding 0.02 repeatedly.
    // Previously duplicate far copies exhausted the shared ring budget.
    for (const [a, b] of [[0.92, 0.9200000000000003], [6.1, 6.099999999999958], [6.26, 6.2599999999999545]]) {
      const [x, y] = [a, b].map(v => {
        const m = makeModel(parseSignature(sig));
        setLen(m, Number(id), v);
        const d = buildFluidDomain(m);
        assert.ok(d, `cut ${id} at ${v} lost its domain`);
        return buildWaves(m, d);
      });
      const shift = Math.abs(x.speed - y.speed) * WAVE_TUNE.life / x.gap;
      assert.ok(x.speed > 0 && shift < 1, `cut ${id} at ${a} shifted ${shift} ring gaps`);
    }
  }
});
