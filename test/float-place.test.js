// Where what floats over the page stands (src/float-place.js): inside the window and over no key. The cases are the
// faults of the survey of Sat 12 Dec 2026 at his screens' sizes, with the keys where the page had them that morning;
// then windows full of keys at random.
import test from 'node:test';
import assert from 'node:assert/strict';
import { barMoved, cardSpot, menuSpot, noteSpot, overlaps, watchBar } from '../src/float-place.js';

const box = (l, t, r, b) => ({ l, t, r, b });
const inside = (b, win) => b.l >= win.l && b.t >= win.t && b.r <= win.r && b.b <= win.b;
const at = (p, w, h) => box(p.left, p.top, p.left + w, p.top + h);

test('two rectangles overlap, or stand nearer than the gap asked for', () => {
  const a = box(10, 10, 20, 20);
  assert.equal(overlaps(a, box(20, 10, 30, 20)), false, 'side by side');
  assert.equal(overlaps(a, box(19, 19, 30, 30)), true);
  assert.equal(overlaps(a, box(22, 10, 30, 20), 3), true, 'two pixels apart, with three asked for');
  assert.equal(overlaps(a, box(24, 10, 30, 20), 3), false);
});

test('the words of the gray scissors on the iPad stand on no key: they lay on the catalogue\'s', () => {
  // (the keys of the column as they were: the field with the catalogue's key in it, the whole screen's, and the bar)
  const win = box(0, 0, 1376, 894), scissors = box(1260, 122, 1298, 160);
  const keys = [box(947, 60, 1191, 106), box(1151, 62, 1189, 104), box(1301, 60, 1347, 106), box(955, 121, 999, 159), box(1003, 121, 1047, 159), scissors, box(1302, 122, 1340, 160)];
  const w = 171, h = 30, p = at(noteSpot({ key: scissors, w, h, win, keys }), w, h);
  assert.ok(inside(p, win) && !keys.some((k) => overlaps(p, k)), JSON.stringify(p));
  assert.ok(Math.min(Math.abs(p.t - scissors.b), Math.abs(scissors.t - p.b)) <= 8, 'and beside the key pressed');
});

test('where there is room over the key the words stand there, with their right edge on the key\'s, as they stood', () => {
  const win = box(0, 0, 443, 771), key = box(346, 535, 384, 573);
  assert.deepEqual(noteSpot({ key, w: 171, h: 30, win, keys: [key] }), { left: 213, top: 499 });
});

test('the words stay inside the window, above the band a viewer lays over its foot', () => {
  const win = box(0, 0, 443, 721 - 48), key = box(8, 636, 44, 672), w = 190, h = 30;
  const p = at(noteSpot({ key, w, h, win, keys: [key] }), w, h);
  assert.ok(inside(p, win) && !overlaps(p, key), JSON.stringify(p));
});

test('a card takes the first place asked for that has room for it, and is never over a key', () => {
  const win = box(0, 0, 1376, 894), keys = [box(1024, 65, 1204, 111), box(1314, 65, 1360, 111), box(1024, 119, 1360, 163), box(1332, 850, 1368, 886)];
  const under = { left: 1016, top: 177 }, over = { left: 1016, top: 84 };
  const a = cardSpot({ w: 352, h: 310, win, keys, places: [over, under] });
  assert.deepEqual([a.left, a.top], [1016, 177], 'it stood at 84 px from the top, over the bar');
  // (taller than the room down to the key at the window's foot: it scrolls, and the key stays free)
  const b = cardSpot({ w: 352, h: 900, win, keys, places: [under] });
  assert.ok(b.room === 850 - 8 - 177, `${b.room} px`);
  // (no place has the room: the one with the most)
  const c = cardSpot({ w: 352, h: 310, win: box(0, 0, 1376, 300), keys: [], places: [{ left: 0, top: 200 }, { left: 0, top: 120 }] });
  assert.equal(c.top, 120);
});

test('a window full of keys at random: the words are on none of them wherever a free place is near, and never outside', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, R = (a, b) => a + (b - a) * rnd();
  let over = 0, tried = 0;
  for (let n = 0; n < 600; n++) {
    const W = Math.round(R(360, 1920)), H = Math.round(R(600, 1082)), win = box(0, 0, W, H), keys = [];
    for (let i = 0; i < 12; i++) { const l = R(0, W - 46), t = R(0, H - 46); const k = box(l, t, l + 38, t + 38); if (!keys.some((q) => overlaps(k, q, 4))) keys.push(k); }
    const w = R(90, 200), h = 30, p = at(noteSpot({ key: keys[0], w, h, win, keys }), w, h);
    assert.ok(inside(p, win), `${n}: ${JSON.stringify(p)} in ${W}×${H}`);
    tried++; if (keys.some((k) => overlaps(p, k))) over++;
  }
  assert.equal(over, 0, `${over} of ${tried} on a key`);
});

test('n-1217-110549: a menu opens at the key that was held, whatever else is up: under it, or over it where under it there is no room', () => {
  // (Reload's list at the Pixel 10's size, upright: Reload stands third from the right in the keys' row)
  const up = box(0, 0, 443, 771), key = box(335, 51, 381, 97);
  assert.deepEqual(menuSpot({ key, w: 156, h: 148, win: up }), { left: 279, top: 105, room: 658 }, 'under the key, held inside the window\'s right edge');
  // (the phone on its side: the keys are a column at the right, with a second row of keys under Reload's. A card
  //  stands under that row, 78 px from the key; the menu stands at the key, over the row)
  const side = box(0, 0, 771, 443), keySide = box(663, 56, 709, 102);
  assert.deepEqual(menuSpot({ key: keySide, w: 156, h: 194, win: side }), { left: 607, top: 110, room: 325 });
  // (taller than the room under the key: it stands there still, and scrolls)
  assert.deepEqual(menuSpot({ key: keySide, w: 156, h: 420, win: side }), { left: 607, top: 110, room: 325 });
  // (a key at the window's foot: the menu goes over it, its foot on the key's head)
  const low = box(335, 700, 381, 746);
  assert.deepEqual(menuSpot({ key: low, w: 156, h: 194, win: up }), { left: 279, top: 498, room: 684 });
  // (a key in the middle of a short window with a tall menu: the side with the more room, and what does not fit scrolls)
  const mid = menuSpot({ key: box(200, 150, 246, 196), w: 156, h: 420, win: box(0, 0, 443, 300) });
  assert.deepEqual(mid, { left: 145, top: 8, room: 134 }, 'over it: 134 px there against 96 px under it');
  // (a key at the left edge: held inside the window)
  assert.equal(menuSpot({ key: box(4, 51, 50, 97), w: 156, h: 148, win: up }).left, 8);

  // windows and keys at random: the menu touches its key's column, is over no part of the key, stands inside the
  // window from side to side, and what it is given to be tall in is inside the window from head to foot
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, R = (a, b) => a + (b - a) * rnd();
  for (let n = 0; n < 2000; n++) {
    const W = Math.round(R(320, 1920)), H = Math.round(R(300, 1082)), win = box(0, 0, W, H);
    const kw = R(36, 60), kl = R(0, W - kw), kt = R(0, H - kw), k = box(kl, kt, kl + kw, kt + kw);
    const w = Math.min(W - 16, R(150, 260)), h = R(60, 420), p = menuSpot({ key: k, w, h, win });
    const tall = Math.min(h, p.room), m = box(p.left, p.top, p.left + w, p.top + tall), say = `${n}: ${JSON.stringify({ k, w, h, W, H, p })}`;
    assert.ok(m.l >= 8 - 1e-9 && m.r <= W - 8 + 1e-9, 'inside from side to side, ' + say);
    assert.ok(m.t >= 8 - 1e-9 && m.b <= H - 8 + 1e-9, 'inside from head to foot, ' + say);
    assert.ok(!overlaps(m, k), 'not over its key, ' + say);
    assert.ok(Math.abs(m.t - (k.b + 8)) < 1e-9 || Math.abs(m.b - (k.t - 8)) < 1e-9, 'right under the key or right over it, ' + say);
    // (as near the key's middle as the window lets it)
    const want = Math.max(8, Math.min(W - 8 - w, (k.l + k.r - w) / 2));
    assert.ok(Math.abs(p.left - want) < 1e-9, say);
    // (under the key wherever 132 px of it, or all of it, has room there)
    if (H - 8 - (k.b + 8) >= Math.min(h, 132)) assert.ok(Math.abs(m.t - (k.b + 8)) < 1e-9, 'under where it fits, ' + say);
  }
});

test('watchBar notifies cards when barMoved fires or the window resizes, and stops after unsubscribe', () => {
  const hits = [], listeners = [];
  const doc = {
    defaultView: {
      addEventListener: (e, fn) => { if (e === 'resize') listeners.push(fn); },
      removeEventListener: (e, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
    },
    getElementById: () => null,
  };
  const stop = watchBar(doc, () => hits.push('moved'));
  barMoved();
  listeners[0]();
  assert.deepEqual(hits, ['moved', 'moved']);
  stop();
  barMoved();
  assert.equal(hits.length, 2);
  assert.equal(listeners.length, 0);
});
