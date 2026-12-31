// How fast Play goes at each place of a round of legs that are unlike (src/play-tempo.js): each takes its very time at every speed, and the pace of one goes over softly into that of the next. That Play goes by it, over the surfaces: test/play-legs.test.js.
//
// His note of Sun 27 Dec 2026, 20:27: "the time to get to it at speed one should be exactly one period".
import test from 'node:test';
import assert from 'node:assert/strict';
import { tempoAt, tempoOf } from '../src/play-tempo.js';

const SPEEDS = [0.25, 1 / 3, 0.5, 1, 1.15, 2, 4, 8, 16];
/** Some numbers by lot, the same at every run. */
function lot(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
const leg = (way, time) => ({ way, time });
/** Rounds of one to thirteen legs, none more than twice as fast as another, as play-legs.js has them; the fives of ∗532, the sevens of ∗732, and two of 2.5 to 1. */
function rounds() {
  const roll = lot(7), out = [[leg(1.107, 6), leg(2.034, 6)], [leg(1.091, 4.6), leg(1.808, 4.6)], [leg(1.68, 3), leg(4.19, 3)], [leg(1.76, 6)]];
  for (let n = 2; n <= 13; n++) out.push(Array.from({ length: n }, () => { const time = [3, 4, 6, 6, 8, 9, 12][Math.floor(7 * roll())]; return leg(time * 0.2 * (1 + roll()), time); }));
  return out;
}

test('at every speed each leg has its way in its time: gone along in small steps, and by what it says is left', () => {
  for (const list of rounds()) for (const rate of SPEEDS) {
    const tempo = tempoOf(list, rate), what = JSON.stringify([rate, list]);
    list.forEach(({ way, time }, k) => {
      let left = way, t = 0; const n = 4000, dt = time / n;
      // (by the middle of each step, so that the sum is right to a millionth)
      for (let i = 0; i < n; i++) { const half = left - (tempoAt(tempo, k, left).pace * dt) / 2; left -= tempoAt(tempo, k, half).pace * dt; t += dt; if (i % 400 === 0) assert.ok(Math.abs(tempoAt(tempo, k, left).rest - (time - t)) < 1e-4 * time, `${what}, leg ${k}: ${time - t} s are left of it, and it says ${tempoAt(tempo, k, left).rest}`); }
      assert.ok(Math.abs(left) < 1e-5 * way, `${what}, leg ${k}: ${left} of ${way} is left after its time`);
      assert.ok(Math.abs(tempoAt(tempo, k, way).rest - time) < 1e-9 && tempoAt(tempo, k, 0).rest < 1e-9, what);
    });
  }
});

test('the pace has no step: not from a leg to the next, nor within one, and it never comes near to standing; and legs of one pace are gone along at that', () => {
  for (const list of rounds()) for (const rate of SPEEDS) {
    const tempo = tempoOf(list, rate), n = list.length, own = list.map(({ way, time }) => way / time), what = JSON.stringify([rate, list]);
    let last = tempoAt(tempo, n - 1, 0).pace; const all = [];
    list.forEach(({ way, time }, k) => { for (let i = 0; i <= 400; i++) { const { pace } = tempoAt(tempo, k, way * (1 - i / 400)); if (i < 1) assert.ok(Math.abs(pace / last - 1) < 1e-9, `${what}: a step from ${last} to ${pace} at the place before leg ${k}`); else assert.ok(Math.abs(pace / last - 1) < 0.03 * Math.max(1, time / rate / 1.05), `${what}, leg ${k}: from ${last} to ${pace} in a four hundredth of its way`); all.push(pace); last = pace; } });
    assert.ok(Math.min(...all) > 0.35 * Math.min(...own) && Math.max(...all) < 1.6 * Math.max(...own), `${what}: from ${Math.min(...all)} to ${Math.max(...all)}, and the legs' own are ${own}`);
  }
  for (const rate of SPEEDS) { const tempo = tempoOf([leg(1.5, 6), leg(1.500001, 6), leg(0.75, 3)], rate); for (const left of [0, 0.2, 0.7]) assert.ok(Math.abs(tempoAt(tempo, 2, left).pace - 0.25) < 1e-12 && Math.abs(tempoAt(tempo, 0, left).rest - left / 0.25) < 1e-12); }
});

test('where the legs are long it goes over in about a second round the center between them, at any speed, and has one pace for the rest; and where they are short, in all of them', () => {
  const list = [leg(1.107, 6), leg(2.034, 6)], isFlat = (rate, k, part) => { const tempo = tempoOf(list, rate); return Math.abs(tempoAt(tempo, k, list[k].way * part).pace / tempo.pace[k] - 1) < 1e-9; };
  for (const rate of [0.5, 1, 2]) for (const k of [0, 1]) assert.ok(isFlat(rate, k, 0.5) && isFlat(rate, k, 0.65), `${k} at ${rate}`);
  for (const rate of [0.5, 1, 2, 4]) { const { over } = tempoOf(list, rate); assert.ok(over.every((x) => Math.abs((2 * x) / rate - 1.05) < 1e-9), `${rate}: ${over}`); }
  assert.deepEqual(tempoOf(list, 8).over, [3, 3]);
});
