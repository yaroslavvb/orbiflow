// The measure of how evenly the Jets' ink moves (tools/check/helpers/turn-even.mjs), on pictures whose motion is known. His report of Sun 27 Dec 2026: "reverse flow looks jittery … it's
// not smooth as forward flow", in a view of which every meter there was said that nothing was wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evenness } from '../tools/check/helpers/turn-even.mjs';

const W = 150, H = 110;
/** Blots all over a picture that turns about its middle, `at(x, y)` saying from where a place has come. */
function picture(from) {
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [a, b] = from(x - W / 2, y - H / 2); out[y * W + x] = 128 + 60 * Math.sin(0.31 * a + 0.9 * Math.sin(0.17 * b)) + 60 * Math.sin(0.27 * b - 0.8 * Math.sin(0.21 * a + 2)); }
  return out;
}
/** 24 pictures of an eddy that turns by `rate` a step; `put(k)`: how far (px) an edge is off its way in the step k. */
const eddy = (put = () => [0, 0], rate = 0.02) => Array.from({ length: 24 }, (_, k) => picture((x, y) => { const c = Math.cos(rate * k), s = Math.sin(rate * k), [u, v] = put(k); return [c * (x - u) + s * (y - v), c * (y - v) - s * (x - u)]; }));

test('an eddy that turns evenly is read as even, and nothing in it goes by the film\'s rhythm', () => {
  const r = evenness(eddy(), W, H);
  assert.ok(r.patches > 3000, `${r.patches} steps of patches`);
  assert.ok(Math.abs(r.step - 0.02 * 38) < 0.2, `patches go ${r.step.toFixed(2)} px a step`);
  assert.ok(r.uneven < 0.08 && r.beat < 1.3, `uneven ${r.uneven.toFixed(3)}, beat ${r.beat.toFixed(2)}`);
});

test('ink that drifts a pixel off its way and is put right at every tenth step stands out in the rhythm, however small the drift is beside the way it goes', () => {
  // (in his view the ink went three pixels a frame, and was put right by one and a half)
  const put = (k) => { const d = 0.6 * ((k % 10) / 10); return [d, 0.5 * d]; }, r = evenness(eddy(put), W, H), worst = r.rhythm.indexOf(Math.max(...r.rhythm));
  assert.ok(r.beat > 2.2, `beat ${r.beat.toFixed(2)}`);
  // (the step in which it is put right, and the one after it, when it goes on)
  assert.ok(worst === 0 || worst === 1, `it stands out at the step ${worst}`);
  // (and what sways by itself, in a rhythm of its own, is uneven and no beat of the film)
  const sway = evenness(eddy((k) => [0.5 * Math.sin(2.1 * k), 0.4 * Math.cos(1.7 * k)]), W, H);
  assert.ok(sway.uneven > 0.4 && sway.beat < 2, `uneven ${sway.uneven.toFixed(2)}, beat ${sway.beat.toFixed(2)}`);
});

test('a picture of one colour, and one with stripes alone, say nothing: a patch there may have gone anywhere', () => {
  assert.equal(evenness(Array.from({ length: 12 }, () => new Uint8Array(W * H).fill(90)), W, H).patches, 0);
  const stripes = Array.from({ length: 12 }, (_, k) => picture((x) => [x - k, 0]).map((_, i) => 128 + 100 * Math.sin(0.4 * ((i % W) - k))));
  assert.equal(evenness(stripes, W, H).patches, 0);
});

test('nor do stripes that something faint lies across: a patch is followed only where it has as much to hold it by along them as across', () => {
  const stripes = Array.from({ length: 12 }, (_, k) => picture(() => [0, 0]).map((_, i) => 128 + 100 * Math.sin(0.4 * ((i % W) - k)) + 3 * Math.sin(0.35 * Math.floor(i / W) + 1.9 * k)));
  assert.equal(evenness(stripes, W, H).patches, 0);
});

test('a patch in a hundred that is lost and found elsewhere says nothing of how evenly the ink moves', () => {
  // (a dot of nine pixels that stands somewhere else in each picture)
  const dots = eddy().map((p, k) => { const out = p.slice(), x = 12 + ((47 * k) % (W - 24)), y = 12 + ((31 * k) % (H - 24)); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) out[(y + j) * W + x + i] = 255; return out; });
  const r = evenness(dots, W, H);
  assert.ok(r.patches > 3000 && r.uneven < 0.13, `uneven ${r.uneven.toFixed(3)} of ${r.patches} steps of patches`);
});
