// Where what floats over the page stands (src/float-place.js): inside the window and over no key. The cases are the
// faults of the survey of Sat 12 Dec 2026 at his screens' sizes, with the keys where the page had them that morning;
// then windows full of keys at random.
import test from 'node:test';
import assert from 'node:assert/strict';
import { barMoved, cardSpot, menuSpot, noteSpot, overlaps, placeBesideBar, watchBar } from '../src/float-place.js';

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

/** A page as the rules look at it: its window, the bar with the picture beside it or under it, the keys in sight, and what is open with the keys that stand in that. And the card at the price, w by h, asked where it stands there. */
function priceStands({ win: [W, H], bar, main = 'pattern', keys = [], open = [], w, h }) {
  const el = (b, more) => ({ hidden: false, checkVisibility: () => true, getBoundingClientRect: () => ({ left: b.l, top: b.t, right: b.r, bottom: b.b, width: b.r - b.l, height: b.b - b.t }), ...more }), up = open.map((b) => el(b));
  const ownerDocument = {
    defaultView: { innerHeight: H, getComputedStyle: () => ({ getPropertyValue: () => '0' }) }, documentElement: { clientWidth: W },
    getElementById: (id) => (id === 'ctrl-bar' ? el(bar, { dataset: { main } }) : up[id.at(-1)]),
    querySelectorAll: (sel) => (sel.includes('aria-controls') ? up.map((_, i) => ({ getAttribute: () => `open-${i}` })) : keys.map((b) => el(b))),
  };
  return placeBesideBar({ ownerDocument, offsetWidth: w, scrollHeight: h - 2, contains: () => false });
}
test('the card at the price stands beside the bar or under it, and beside or under what is open there: on no key, and over and under nothing that is up', () => {
  // (his note of Fri 1 Jan 2027, 13:43. The styles alone put it beside the bar: with the scissors on it lay on the first lines of the list of prints, and under Time + Color; on a phone under Play's card. As they stood on his screens, for ∗642)
  const laptop = { win: [1705, 1082], bar: box(1353, 65, 1689, 107), keys: [box(1353, 65, 1545, 107), box(1356, 118, 1400, 150), box(1502, 115, 1540, 153)], w: 255, h: 141 }, ipad = { ...laptop, win: [1376, 894], bar: box(1024, 65, 1360, 111), keys: [box(1024, 65, 1204, 111), box(1027, 122, 1071, 154)] };
  const phone = { win: [443, 771], bar: box(10, 51, 433, 97), keys: [box(10, 51, 277, 97), box(16, 551, 60, 587), box(217, 548, 255, 586)], w: 255, h: 141 }, unfold = box(161, 112, 282, 154), window800 = { ...phone, win: [800, 760], bar: box(14, 55, 771, 97), keys: [box(14, 55, 290, 97)] };
  const spot = (o) => { const { left, top, room } = priceStands(o); assert.ok(room >= Math.min(o.h, 300), JSON.stringify({ left, top, room })); return [left, top]; };
  assert.deepEqual([spot(laptop), spot(ipad), spot(phone)], [[1082, 65], [753, 65], [10, 100]], 'with nothing open');
  assert.deepEqual([spot({ ...laptop, open: [box(1113, 115, 1337, 353)] }), spot({ ...laptop, open: [box(985, 115, 1337, 423)] }), spot({ ...laptop, open: [box(1245, 46, 1401, 182)] }), spot({ ...ipad, open: [box(656, 119, 1008, 479)] })], [[842, 65], [714, 65], [974, 65], [385, 65]], 'the scissors on: left of the list of prints, of Time + Color and of Reload\'s list');
  assert.deepEqual(spot({ ...laptop, open: [box(1345, 167, 1697, 475)] }), [1082, 65], 'where it hangs under the bar it is not in the way');
  assert.deepEqual([spot({ ...window800, open: [box(173, 105, 509, 368)] }), spot({ ...phone, open: [box(99, 105, 435, 380)] })], [[525, 100], [10, 388]], 'Play\'s card under the bar: right of it, or under it');
  assert.deepEqual(spot({ ...phone, main: 'surface', keys: [...phone.keys, unfold] }), [10, 161], 'over the Surface under the keys at the top of the picture');
  // (16 lines over the Surface, in Spacesheep's frame: as tall as the keys under it let it be)
  assert.deepEqual(priceStands({ ...phone, win: [443, 721], main: 'surface', keys: [unfold, box(16, 529, 60, 565)], h: 385 }), { left: 10, top: 161, room: 360 });

  // windows at random, the bar over the picture or at its right, keys about it and something open near the bar: inside the window always, and where it has the room that it says, on nothing
  let seed = 5, whole = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, R = (a, b) => Math.round(a + (b - a) * rnd());
  for (let n = 0; n < 2000; n++) {
    const W = R(360, 1920), H = R(560, 1082), isColumn = W > 900, l = isColumn ? W - 352 : 10, bar = box(l, 60, W - 10, 104), w = R(180, 310), h = R(70, 400), keys = [bar];
    const ow = R(150, 352), oh = R(130, 480), ol = isColumn ? l - 16 - ow + R(0, 60) : R(8, Math.max(8, W - 8 - ow)), ot = R(104, 130), open = n % 4 ? [box(Math.max(8, ol), ot, Math.max(8, ol) + ow, ot + oh)] : [];
    for (let i = 0; i < 6; i++) { const x = R(0, W - 46), y = R(112, H - 46), k = box(x, y, x + 38, y + 38); if (!open.some((o) => overlaps(k, o))) keys.push(k); }
    const { left, top, room } = priceStands({ win: [W, H], bar, main: n % 3 ? 'pattern' : 'surface', keys, open, w, h }), c = box(left, top, left + w, top + Math.min(h, room)), say = `${n}: ${JSON.stringify({ W, H, w, h, open, c })}`;
    assert.ok(c.l >= 8 && c.r <= W - 8 && c.t >= 8 && c.b <= H - 8, 'inside the window, ' + say);
    if (room > 0) assert.ok(![...keys, ...open].some((k) => overlaps(c, k)), 'on no key and on nothing that is open, ' + say);
    if (room >= h) whole++;
  }
  assert.ok(whole > 1000, `${whole} of 2000 whole`);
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
