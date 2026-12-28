// How fine the inks are where time runs backwards ("Time + Color" with a time reversal, the Jets; src/plan-film.js). His word of Mon 28 Dec 2026, of a strip at 1.5 times: "mini version looks a lot sharper".
//
// A frame is a walk to a picture of the film. So it is as fine as the film's pictures, and as the picture that it is drawn on. The film had the fluid's own square grid for a piece that is half as high again as it is wide: a texel to 1.6 by 2.4
// pixels of his screen, where the top line called it sharp. And the picture that is shown had that grid too, whatever the zoom.
import test from 'node:test';
import assert from 'node:assert/strict';
import { filmSides, shownSides } from '../src/plan-film.js';
import { turnSlots } from '../src/tc-turn.js';
import { deviceView } from '../src/device-profile.js';

const DEVICES = { desk: deviceView({ isPhone: false, isTouch: false }, 'desktop_high'), weak: deviceView({ isPhone: false, isTouch: false }, 'desktop_igpu'), tablet: deviceView({ isPhone: false, isTouch: true }, 'tablet_high'), phone: deviceView({ isPhone: true, isTouch: true }, 'mobile_mid') };
const ROOM = { desk: 210e6, weak: 120e6, tablet: 48e6, phone: 48e6 }, MOST = { desk: 2048, weak: 2048, tablet: 1280, phone: 1280 };
/** Pieces as long and as wide as the catalogue's are, and some that are longer. */
const PIECES = [[2, 3], [4, 4], [6.4, 6.4], [2, 2 * Math.sqrt(3)], [1.13, 1], [1, 1.92], [1, 3.5], [0.4, 0.7], [9, 1]];

test('the film takes the room that its class has and no more, and a texel of it is as long as it is wide on the surface', () => {
  for (const [name, dev] of Object.entries(DEVICES)) for (const long of PIECES) for (const T of [3, 6, 12]) {
    const slots = turnSlots(T), [w, h] = filmSides(dev, long, slots), bytes = 4 * w * h * slots, what = `${name}, ${long.map((x) => x.toFixed(2))}, ${T} s: ${w} x ${h}`;
    assert.ok(bytes <= ROOM[name] * 1.001 || Math.min(w, h) === 128, `${what} takes ${(bytes / 1e6).toFixed(0)} MB`);
    assert.ok(Math.max(w, h) <= 2048 && w % 16 === 0 && h % 16 === 0, what);
    if (Math.max(w, h) < 2032) assert.ok(bytes > 0.88 * ROOM[name], `${what} leaves room: ${(bytes / 1e6).toFixed(0)} MB`);
    if (Math.min(w, h) > 128) { const a = w / long[0], b = h / long[1]; assert.ok(Math.abs(a / b - 1) < 16 / Math.min(w, h) + 1e-9, `${what}: ${a.toFixed(0)} and ${b.toFixed(0)} to a unit`); }
  }
  // (his strip on his laptop: a texel to 1.23 pixels at his zoom, along and up)
  assert.deepEqual(filmSides(DEVICES.desk, [2, 3], turnSlots(6)), [1088, 1632]);
});

test('the picture that is shown has a texel to a pixel, and at most a step and a quarter more, up to what its class can draw in each frame', () => {
  for (const [name, dev] of Object.entries(DEVICES)) for (const long of PIECES) for (let px = 90; px < 5000; px *= 1.037) {
    const need = long.map((x) => (px * x) / Math.max(...long)), first = shownSides(dev, need), most = MOST[name], what = `${name}, ${need.map((x) => x.toFixed(0))}: ${first}`;
    assert.ok(Math.max(...first) <= most && Math.min(...first) >= 128, what);
    if (px <= most) assert.ok(first.every((n, i) => n >= Math.floor(need[i]) - 1), `${what} is too coarse`);
    if (px > 256) assert.ok(Math.max(...first) <= Math.max(256, 1.29 * px), `${what} is finer than it need be`);
    const [a, b] = first.map((n, i) => n / long[i]); if (Math.min(...first) > 128) assert.ok(Math.abs(a / b - 1) < 2 / Math.min(...first), `${what}: a texel is square on the surface`);
  }
});

test('one picture gives way to another where the screen asks for clearly more or clearly less, and never to and fro: a zoom that comes back finds the one it left', () => {
  const dev = DEVICES.desk, at = (px, was) => shownSides(dev, [(2 * px) / 3, px], was);
  let was = null, changes = 0;
  for (const px of [700, 760, 830, 910, 1000, 1100, 1210, 1330, 1460, 1610, 1770, 1950, 2140, 1950, 1770, 1610, 1460, 1330, 1210, 1100, 1000, 910, 830, 760, 700]) {
    const now = at(px, was); assert.ok(now[1] >= Math.min(px, 2048), `${px}: ${now}`); assert.ok(now[1] <= Math.max(1.29 * px, 1.25 * px * 1.28), `${px}: ${now} is kept too long`);
    changes += was !== null && now[1] !== was[1]; was = now;
  }
  assert.ok(changes <= 9, `${changes} changes on the way to three times and back`);
  // (a hand that trembles about any size at all)
  for (let px = 260; px < 2300; px *= 1.013) {
    let last = at(px, null), n = 0;
    for (let k = 0; k < 40; k++) { const now = at(px * (1 + 0.1 * Math.sin(k)), last); n += now[1] !== last[1]; last = now; }
    assert.ok(n <= 1, `about ${px.toFixed(0)}: ${n} changes`);
  }
});
