// A shared corner/axis is one site. Every delayed image must still fire,
// including when a later pulse is a different colour at the very same site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { buildJets, easeJets, jetLook, jetPackets, setJetLook, tcInk, TUNE, WELL_ON } from '../src/jets.js';

const GOLD = 0.6180339887498949;
function layout(sig, text) {
  tcClear();
  const m = makeModel(sig);
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m), set = buildJets(m, d);
  easeJets(set, 2);
  assert.equal(d.tc.jetPacketsPerStep, set.jets.length + set.wells.length);
  return set;
}
function withLook(t, look) {
  const was = jetLook(), hot = TUNE.hot;
  t.after(() => { tcClear(); setJetLook(was); TUNE.hot = hot; });
  setJetLook(look);
}
function emitted(set, well, time) {
  const packets = jetPackets({ ...set, jets: [], wells: [well] }, time);
  assert.ok(packets.length <= 1, 'one site cannot splat twice');
  return packets[0]?.color;
}

test('a time-shifted fixed point flashes at every image time, with one site’s total duty', t => {
  withLook(t, 'glow');
  for (const [sig, text, n] of [
    ['*632', 't2.0.1.0', 2], ['*632', 't2.1.0.1', 2], ['*632', 't2.1.1.1', 2],
    ['*642', 'c2.0.0.1_t2.0.0.1', 2], ['733', 'c3.0.1_t3.0.1', 3], ['*532', 't2.1.1.1', 2],
  ]) {
    const set = layout(sig, text), T = set.tc.period;
    const shared = set.wells.filter(w => w.phases);
    assert.ok(shared.length, sig + ' has a fixed corner or cone');
    for (const w of shared) {
      assert.equal(w.phases.length, n, sig);
      const start = T * (1 - GOLD * w.src - 0.31);
      for (const hot of [0, 0.6]) {
        TUNE.hot = hot;
        for (let j = 0; j < n; j++) {
          const pulse = w.phases[j];
          assert.equal(pulse.tph, j / n);
          assert.ok(!pulse.mixedTc, 'later colours are compatible');
          const at = age => emitted(set, w, start + T * (j + age) / n);
          const bright = at(0.06);
          assert.ok(bright && Math.max(...bright) > 0.25, sig + ' emits a bright pulse');
          if (pulse.hue) {
            const ink = tcInk(set.tc.n, pulse.tccNow);
            const peak = rgb => rgb.indexOf(Math.max(...rgb));
            assert.equal(peak(bright), peak(ink.a), sig + ' gives this pulse its own ink');
          }
          assert.equal(at(WELL_ON + 0.001), undefined);
          assert.deepEqual(at(0.65), hot ? [0, 0, 0] : undefined);
        }
        const samples = 600;
        let lit = 0, dark = 0;
        for (let i = 0; i < samples; i++) {
          const color = emitted(set, w, (i + 0.37) * T / samples);
          if (color) { if (Math.max(...color)) lit++; else dark++; }
        }
        assert.equal(lit, samples * WELL_ON);
        assert.equal(dark, hot ? samples * 0.42 : 0);
      }
    }
  }
});

test('the ∗632 Glow packet count and fixed inks repeat after each delayed mirror', t => {
  withLook(t, 'glow');
  for (const text of ['t2.0.1.0', 't2.1.0.1', 't2.1.1.1']) {
    const set = layout('*632', text);
    for (let i = 0; i < 60; i++) {
      const now = 12.003 + i / 10, past = now - set.tc.period / 2;
      assert.equal(jetPackets(set, now).length, jetPackets(set, past).length);
      for (const w of set.wells.filter(w => w.phases)) {
        const a = emitted(set, w, now), b = emitted(set, w, past);
        assert.equal(!!a, !!b);
        if (a) assert.ok(a.every((v, k) => Math.abs(v - b[k]) < 1e-9));
      }
    }
  }
});

test('Fill returns smoothly across the wrap and simultaneous colour conflicts are neutral', t => {
  withLook(t, 'fill');
  const set = layout('*642', 'c2.0.0.1_t2.0.0.1');
  const shared = set.wells.filter(w => w.phases);
  assert.equal(shared.length, 2);
  for (const w of shared) for (const p of w.phases) {
    const start = (p.tph - GOLD * w.src - 0.31) * set.tc.period;
    const a = emitted(set, w, start - 1e-7), b = emitted(set, w, start + 1e-7);
    assert.ok(a.every((x, i) => Math.abs(x - b[i]) < 1e-5));
  }
  const mixed = layout('336', 'c6.2.2');
  for (const w of mixed.wells) {
    const [r, g, b] = emitted(mixed, w, 0);
    assert.ok(r === g && g === b, 'same-time colour conflicts cannot choose an arbitrary hue');
  }
});
