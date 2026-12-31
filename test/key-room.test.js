// The room of a closed figure under the key that stands over it, "Unfold!" (src/key-room.js). A figure is fitted into all of its pane, and the key at the top of that lay over the top corner of ∗333, ∗237, 22222 and their kind with the sign of the
// corner, over the rim of ∗∗ and the top of the ball: found on Wed 30 Dec 2026 at his phone's size. What he likes about how large a figure is and where it stands is to stay, so most of these say what does not move.
//
// How the stage finds a figure's edges, balls and signs, and that nothing moves under a hand, is asked in a browser: tools/check/ui/what-a-finger-opens-hides-nothing-of-what-it-is-for.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ROOM, roomUnderKey } from '../src/key-room.js';

/** His phone upright: the figure's pane, and the key in it. */
const PANE = { key: [149, 8, 272, 50], mid: [210.5, 210.5], high: 421 };
/** A figure of straight edges from point to point. */
const shape = (...points) => ({ edges: (tell) => points.forEach((p, i) => { const q = points[(i + 1) % points.length]; tell(...p, ...q); }), lowest: () => Math.max(...points.map(([, y]) => y)) });
/** What stands under the key, or nearer to its lower side than `gap`, of points and discs of a figure in its room. */
function under({ key, mid }, { size, down }, { points = [], rounds = [], signs = [] }, gap = 0) {
  const half = (key[2] - key[0]) / 2, to = key[3] - mid[1] + gap - 1e-9;
  return [...points.filter(([x, y]) => Math.abs(size * x) < half && size * y + down < to), ...rounds.filter(([x, y, r]) => Math.abs(size * x) < half && size * (y - r) + down < to),
    ...signs.filter(([x, y, w, h]) => Math.abs(size * x) - w < half && size * y - h + down < to)];
}

test('a figure that the key does not lie over has all of its room, to the pixel, however near the key it comes', () => {
  const key = PANE.key[3] - PANE.mid[1];                                                      // (the key's lower side, from the figure's middle)
  for (const [what, figure] of Object.entries({
    'a triangle one pixel below it': shape([0, key + 1], [180, 150], [-180, 150]),
    'a ball that ends right under it': { rounds: [[0, 0, -key]] },
    'one with two horns, to the left and to the right of it': shape([-120, -195], [0, -100], [120, -195], [0, 190]),
    'a sign beside it': { ...shape([0, -90], [90, 90], [-90, 90]), signs: [[90, -185, 12, 12]] },
    'nothing at all': {},
  })) assert.equal(roomUnderKey({ ...PANE, ...figure }), ALL_ROOM, what);
});

test('one that it covers goes down by as little as clears it, and is as large as it was', () => {
  const points = [[0, -200], [178, 103], [-178, 103]], room = roomUnderKey({ ...PANE, ...shape(...points) });
  assert.equal(room.size, 1);
  assert.ok(Math.abs(room.down - (PANE.key[3] + 5 - PANE.mid[1] + 200)) < 1.01, `${room.down} px down: five px are left between them`);
  assert.deepEqual(under(PANE, room, { points }), []);
  // (an edge that goes by under the key's corner counts there, and not at its own ends)
  const slope = [[-200, -60], [0, -200], [200, -60], [0, 130]], by = roomUnderKey({ ...PANE, ...shape(...slope) });
  assert.deepEqual(under(PANE, by, { points: Array.from({ length: 81 }, (_, i) => [-80 + 2 * i, -200 + (140 * Math.abs(-80 + 2 * i)) / 200]) }), []);
  // (and a key that stands to one side of the middle has as much room there)
  const aside = { ...PANE, key: [250, 8, 374, 50] };
  assert.deepEqual(roomUnderKey({ ...aside, ...shape([90, -200], [130, 130], [-130, 130]) }), { size: 1, down: 44.5 });
});

test('where the pane has no room for that below, it is smaller too, by as little as does it: a ball that fills it, on his phone on its side', () => {
  const side = { key: [239, 8, 361, 50], mid: [300, 171], high: 342 }, ball = { rounds: [[0, 0, 168]] }, room = roomUnderKey({ ...side, ...ball });
  assert.ok(room.size < 1 && room.size >= 0.8, `${room.size} of its size`);
  assert.deepEqual(under(side, room, ball), []);
  assert.ok(side.mid[1] + room.down + 168 * room.size <= 342 * 0.97 + 1e-6, 'and all of it is in the pane');
  const more = { size: room.size + 0.005 };
  assert.ok(50 + 5 - 171 + 168 * more.size > 342 * 0.97 - 171 - 168 * more.size, 'one step larger would not do');
});

test('a sign keeps its size in a smaller figure, and comes clear as the figure does', () => {
  const sign = [[0, -180, 14, 14]], points = [[0, -155], [150, 130], [-150, 130]], room = roomUnderKey({ ...PANE, ...shape(...points), signs: sign });
  assert.ok(room.size === 1 && room.down > 0, JSON.stringify(room));
  assert.deepEqual(under(PANE, room, { points, signs: sign }), []);
});

test('figures at random: none is under the key afterwards that has the room, none is moved that was clear, and one that moves is a pixel or so from the key', () => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, R = (a, b) => a + (b - a) * rnd();
  let moved = 0, smaller = 0;
  for (let n = 0; n < 400; n++) {
    const points = Array.from({ length: 3 + Math.floor(R(0, 5)) }, (_, i, all) => { const a = R(0, 2 * Math.PI), r = R(100, 205); return [r * Math.cos(a), r * Math.sin(a)]; }).sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]));
    const dense = points.flatMap((p, i) => { const q = points[(i + 1) % points.length]; return Array.from({ length: 200 }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / 200, p[1] + ((q[1] - p[1]) * k) / 200]); });
    const room = roomUnderKey({ ...PANE, ...shape(...points) }), was = under(PANE, ALL_ROOM, { points: dense });
    if (!was.length) { assert.ok(room === ALL_ROOM || room.down <= 6.1, `clear of it, and moved by ${room.down}`); continue; }
    moved++; if (room.size < 1) smaller++;
    if (room.size > 0.8) assert.deepEqual(under(PANE, room, { points: dense }), [], JSON.stringify([points, room]));
    if (room.size === 1) assert.ok(under(PANE, { ...room, down: room.down - 7.1 }, { points: dense }).length > 0, 'by as little as does it');
  }
  assert.ok(moved > 60 && smaller > 0, `${moved} moved, ${smaller} of them smaller`);
});
