// What the check of edges that neither ink has can see (tools/check/helpers/turn-edges.mjs), on pictures of two inks that are made here: mixed by the page's rule, and cut off along a line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownEdges } from '../tools/check/helpers/turn-edges.mjs';
import { turnMeet } from '../src/tc-turn.js';

const W = 240, H = 180;
/** A plume with soft sides about the line from a to b, `wide` px, its ink older by degrees along the way: [r, g, b, amount], 0 to 1. */
const plume = ([ax, ay], [bx, by], wide, color, soft = 2) => (x, y) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))), off = Math.hypot(x - ax - t * dx, y - ay - t * dy), a = (0.95 - 0.6 * t) / (1 + Math.exp((off - wide) / soft));
  return [...color.map((c) => c * a), a];
};
const picture = (at) => { const out = new Uint8Array(3 * W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = at(x, y); for (let k = 0; k < 3; k++) out[3 * (y * W + x) + k] = Math.round(255 * Math.min(1, c[k])); } return out; };

test('two plumes of the two inks that lie over each other: mixed by the page\'s rule the picture has no edge of its own; cut off along a line it has', () => {
  const own = plume([20, 90], [220, 100], 34, [0.1, 0.45, 1]), film = plume([220, 60], [20, 110], 30, [0.1, 0.8, 0.35]), P = picture(own), Q = picture(film), see = (rule) => ownEdges(picture((x, y) => rule(own(x, y), film(x, y), x, y)), P, Q, W, H);
  const mixed = see((a, b) => turnMeet(a, b)), cut = see((a, b, x) => (x < 118 ? a : b)), soft = see((a, b, x) => { const k = Math.max(0, Math.min(1, (x - 115) / 6)); return a.map((c, i) => c + k * (b[i] - c)); });
  assert.ok(mixed.meet > 0.1, `both inks on ${mixed.meet.toFixed(2)} of the picture`);
  assert.ok(mixed.seen < 5, `mixed: seen on ${mixed.seen.toFixed(1)} of ten thousand places`);
  assert.ok(cut.seen > 30 && Math.abs(cut.worst[0] - 118) < 40, `cut: on ${cut.seen.toFixed(1)}, about ${cut.worst}`);
  assert.ok(soft.seen > 30, `and where the one goes over into the other within six pixels: on ${soft.seen.toFixed(1)}`);
  // (each of the two alone has none, and neither has a picture that is one of them)
  for (const one of [see((a) => a), see((a, b) => b)]) assert.deepEqual([one.seen, one.part], [0, 0]);
});
