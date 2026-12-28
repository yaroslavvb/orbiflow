// What the check of the time reversal's equation can see (tools/check/helpers/turn-mirror.mjs), on two sides of a mirror that are made here. His ask of Sun 27 Dec 2026, 19:19: "add some fidelity checks to see if the animation runs smoothly and it
// satisfies the time reversal equation across the mirror".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BESIDE, lawKept, sameInk } from '../tools/check/helpers/turn-mirror.mjs';

const N = 360, STEPS = 20, W = 90, H = 60;
/** The light of the side that runs forwards at a step of its round: three soft plumes, each on a way of its own. */
const forwards = (x, y, step) => {
  const a = (2 * Math.PI * step) / N; let v = 0;
  for (const [r, by, wide, much] of [[18, 0, 5, 200], [11, 2.1, 3.5, 160], [24, 4.4, 7, 120]]) { const d = Math.hypot(x - 45 - r * Math.cos(a + by), y - 30 - 0.8 * r * Math.sin(a + by)) / wide; v += much * Math.exp(-d * d); }
  return v;
};
const picture = (at) => { const out = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = Math.round(Math.min(255, at(x, y))); return out; };
/** What the check reads of such a pair from the step `first` on, where the side that runs backwards shows its partner's picture `lag(k)` steps late, `aside` of a pixel to the right and `dim` times as bright. */
function read(first, { lag = () => 0, aside = 0, dim = 1, keepsTime = false } = {}) {
  const now = Array.from({ length: STEPS }, (_, k) => picture((x, y) => dim * forwards(x - aside, y, keepsTime ? first + k : -(first + k) + lag(k)))), from = -first - STEPS + 1 - BESIDE;
  const then = Array.from({ length: STEPS + 2 * BESIDE }, (_, j) => picture((x, y) => forwards(x, y, from + j)));
  return lawKept(now, then, (k) => then.length - 1 - BESIDE - k);
}
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

test('two sides that are each other run backwards keep the equation at every step; a mirror that keeps time\'s way does not', () => {
  for (const first of [20, 130, 290]) {
    const r = read(first);
    assert.ok(r.off === 0 && r.many === 0 && r.jumps < 0.04 && r.late.every((x) => Math.abs(x) < 0.03), JSON.stringify(r));
  }
  assert.ok(read(60, { keepsTime: true }).off > 25);
});

test('a side that is late is told so, by how many steps; and one that is late by turns, as the film was until 27 Dec 2026, is told for its jumps', () => {
  for (const by of [-1, 0.5, 2]) { const { late, jumps, off } = read(70, { lag: () => by }); assert.ok(Math.abs(mean(late) - by) < 0.06 && jumps < 0.05 && off > 0.3, `${by}: ${mean(late).toFixed(2)}, ${jumps.toFixed(2)}`); }
  // (from one picture of the film to the next it falls behind by three quarters of a step, and is put right at that)
  const { late, jumps } = read(70, { lag: (k) => 0.75 * ((k % 10) / 10) });
  assert.ok(jumps > 0.6 && Math.abs(late[9] - 0.675) < 0.06 && Math.abs(late[10]) < 0.06, `${late.map((x) => x.toFixed(2)).join(' ')}`);
});

test('a side that stands aside, or is dimmer, is off and not late', () => {
  const aside = read(70, { aside: 1 }), dim = read(70, { dim: 0.8 });
  assert.ok(aside.off > 4 && dim.off > 4, `${aside.off.toFixed(1)}, ${dim.off.toFixed(1)}`);
  assert.ok(Math.abs(mean(dim.late)) < 0.25 && dim.jumps < 0.1, `${mean(dim.late).toFixed(2)}`);
});

test('the ink is the partner\'s, with its colors changed over where the generator moves them; a place without a color says nothing', () => {
  const blue = [20, 120, 250], orange = [250, 150, 20], gray = [90, 92, 95], turned = Array.from({ length: 360 }, () => 180);
  const A = Uint8Array.from([...blue, ...orange, ...gray, ...blue]), B = Uint8Array.from([...orange, ...blue, ...gray, ...orange]);
  assert.equal(sameInk(A, B, turned), 1);
  assert.equal(sameInk(A, A, turned), 0);
  assert.equal(sameInk(A, A, null), 1);
  assert.equal(sameInk(A, Uint8Array.from([...orange, ...blue, ...gray, ...blue]), turned), 2 / 3);
});
