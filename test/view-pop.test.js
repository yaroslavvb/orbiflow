// The view's card (src/view-pop.js): the views' key held. His typed ask of Sat 19 Dec 2026: "design a menu that pops up
// on long-press on the perspective menu (halfsphere/band/etc), it's an in-depth dialogue with many options for
// perspective and ways to customize it". Here: what the card's numbers are (the zoom's slider, its marks, its text, a
// turn of the wheel), and the hold that opens it (src/page-pops.js, holdOpens): one press, one answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VIEW_ZOOM_DETENTS, VIEW_CARD_LEAST, zoomOfSlider, sliderOfZoom, zoomText, detentAt, angleAt, turnBetween, restOn } from '../src/view-pop.js';
import { holdOpens } from '../src/page-pops.js';
import { PATH } from '../src/play-path.js';
import { cardSpot } from '../src/float-place.js';
import { createZoomRow } from '../src/view-pop-rows.js';

test('the zoom\'s slider goes by doublings: as far from 1 to 2 as from 4 to 8, and back to the zoom it came from', () => {
  for (const z of [0.35, 0.5, 1, 1.37, 2, 4, 8, 16]) assert.ok(Math.abs(zoomOfSlider(sliderOfZoom(z)) - z) < 1e-9, String(z));
  assert.ok(Math.abs((sliderOfZoom(2) - sliderOfZoom(1)) - (sliderOfZoom(8) - sliderOfZoom(4))) < 1e-12);
  assert.equal(sliderOfZoom(1), 0);
});

test('a mark stands along the slider where its zoom does, and is away where the slider does not reach it', () => {
  // (a disc: from 0.35 to 8)
  assert.equal(detentAt(8, 0.35, 8), 1);
  assert.ok(Math.abs(detentAt(1, 0.35, 8) - sliderOfZoom(1 / 0.35) / sliderOfZoom(8 / 0.35)) < 1e-12);
  assert.ok(detentAt(0.5, 0.35, 8) > 0 && detentAt(0.5, 0.35, 8) < detentAt(1, 0.35, 8));
  // (a band begins at 1: its half is not marked; a conformal ring ends at 3.2: its 4 and 8 are not)
  assert.equal(detentAt(0.5, 1, 8), null);
  assert.equal(detentAt(1, 1, 8), 0);
  assert.equal(detentAt(4, 0.35, 3.2), null);
  assert.equal(detentAt(8, 0.35, 3.2), null);
  assert.ok(detentAt(2, 0.35, 3.2) < 1);
  // (the marks, in order, each once)
  assert.deepEqual([...VIEW_ZOOM_DETENTS], [0.5, 1, 2, 4, 8, 100, 1000]);
});

test('on Riemann\'s sphere the slider goes on to a thousand: its scale and its marks stand still however far in the place in the middle lets one go, no mark lies on another, and where the picture ends the slider stands', () => {
  const part = (more) => ({ style: { at: null, setProperty(name, v) { this.at = Number(v); } }, addEventListener() {}, setAttribute() {}, hidden: false, value: '0', min: '0', max: '0', ...more });
  const marks = VIEW_ZOOM_DETENTS.map((z) => part({ dataset: { zoom: String(z) } })), heard = {}, slider = part({ addEventListener(type, f) { heard[type] = f; } });
  let zs = null;
  const row = createZoomRow({ row: part(), zoomIn: slider, out: part({ textContent: '' }), ticks: part({ children: marks }), zoom: () => zs, zoomBy(d) { zs.z *= Math.exp(d); } });
  const shown = (max, min = 0.35) => { zs = { z: 1, min, max }; row.sync(true); return marks.filter((b) => !b.hidden); };
  assert.deepEqual(shown(8).map((b) => b.dataset.zoom), ['0.5', '1', '2', '4', '8']);
  assert.deepEqual(shown(1000).map((b) => b.dataset.zoom), ['1', '8', '100', '1000']);
  // (the marks lie on 180 px of the card, and each is 26 wide)
  for (const max of [3.2, 8, 1000]) { const at = shown(max).map((b) => 180 * b.style.at); for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] > 26, `to ${max}: ${at.map((x) => x.toFixed(0))}`); }
  // (the ball turns under Play, and the place in the middle is another: nothing of the slider moves)
  const stands = () => JSON.stringify([slider.min, slider.max, slider.value, marks.map((b) => [b.hidden, b.style.at])]);
  zs = { z: 1, min: 0.35, max: 1000, end: 8 }; row.sync();
  const was = stands(); for (const end of [17, 53, 300, 1000, 56, 8]) { zs = { ...zs, end }; row.sync(); assert.equal(stands(), was, `where one goes in to ${end}`); }
  // (a hand draws it to its end where the picture ends at 53, and back: the picture comes out where the slider passes 53, and no sooner)
  const draw = (z) => { slider.value = String(sliderOfZoom(z)); heard.input(); };
  zs.end = 53; heard.pointerdown();
  for (const [z, stand] of [[20, 20], [1000, 53], [100, 53], [54, 53], [40, 40], [0.35, 0.35]]) { draw(z); assert.ok(Math.abs(zs.z / stand - 1) < 1e-9 && Math.abs(zoomOfSlider(slider.value) / stand - 1) < 1e-9, `the hand at ${z}: the picture stands at ${zs.z}, the slider at ${zoomOfSlider(slider.value)}`); }
  heard.pointerup();
  // (a picture that a pointer has taken to 500 where its middle ends at 56: the slider takes it out by its own scale, 14 px of the 180 to 268)
  zs = { z: 500, min: 0.35, max: 1000, get end() { return Math.max(56, this.z); } }; row.sync();
  const at500 = Number(slider.value), span = Number(slider.max) - Number(slider.min);
  heard.pointerdown(); for (let px = 2; px <= 14; px += 2) { slider.value = String(at500 - (px / 180) * span); heard.input(); }
  assert.ok(Math.abs(zs.z - 500 * 2 ** (-(14 / 180) * span)) < 1e-6 && zs.z > 260, `14 px back: ${zs.z}`);
});

test('a zoom is written as its number alone: a half as a fraction, no "×", and as few digits as say it', () => {
  assert.equal(zoomText(1), '1');
  assert.equal(zoomText(0.5), '½');
  assert.equal(zoomText(2), '2');
  assert.equal(zoomText(1.37), '1.4');
  assert.equal(zoomText(0.35), '0.35');
  assert.equal(zoomText(0.7), '0.7');
  assert.equal(zoomText(8), '8');
  assert.equal(zoomText(12.4), '12');
  assert.equal(zoomText(10000), '10000');
  // (Riemann's sphere goes on to ten thousand million: from a hundred thousand on by the power of ten, which has room in the card)
  for (const [z, text] of [[99999, '99999'], [99999.6, '10⁵'], [1e5, '10⁵'], [1.6e5, '2·10⁵'], [3.2e7, '3·10⁷'], [9.6e8, '10⁹'], [1e10, '10¹⁰']]) assert.equal(zoomText(z), text);
  assert.equal(zoomText(NaN), '');
  assert.equal(zoomText(0), '');
  for (const z of [0.35, 0.5, 1, 2, 4, 8, 250]) assert.ok(!/[×x]/.test(zoomText(z)), String(z));
});

test('the wheel turns the picture by the angle the hand goes round its middle, the shorter way, through the top and the bottom alike', () => {
  const near = (a, b) => Math.abs(a - b) < 1e-12;
  // (the screen's own sense: from 3 o'clock to 6 o'clock is a quarter turn clockwise, positive)
  assert.ok(near(turnBetween(angleAt(1, 0), angleAt(0, 1)), Math.PI / 2));
  assert.ok(near(turnBetween(angleAt(0, 1), angleAt(1, 0)), -Math.PI / 2));
  // (across 9 o'clock, where the angle jumps from pi to -pi, the turn does not)
  assert.ok(near(turnBetween(angleAt(-1, 0.01), angleAt(-1, -0.01)), 2 * Math.atan2(0.01, 1)));
  assert.ok(near(turnBetween(angleAt(-1, -0.01), angleAt(-1, 0.01)), -2 * Math.atan2(0.01, 1)));
  // (a whole round of small steps adds up to a whole turn)
  let sum = 0, a = angleAt(1, 0);
  for (let k = 1; k <= 360; k++) { const b = angleAt(Math.cos((k * Math.PI) / 180), Math.sin((k * Math.PI) / 180)); sum += turnBetween(a, b); a = b; }
  assert.ok(Math.abs(sum - 2 * Math.PI) < 1e-9);
});

test('a view\'s own number comes to rest on the one its surface gives it, within the snap, and nowhere else', () => {
  // (oooooo's equidistant disc: the surface's own reach is 7.7, the snap a tenth)
  assert.equal(restOn(7.65, 7.7, 0.1), 7.7);
  assert.equal(restOn(7.8, 7.7, 0.1), 7.7);
  assert.equal(restOn(7.6, 7.7, 0.1), 7.7, 'the edge of the snap rests too');
  assert.equal(restOn(7.55, 7.7, 0.1), 7.55, 'past it the number is the hand\'s');
  assert.equal(restOn(7.85, 7.7, 0.1), 7.85);
  assert.equal(restOn(7.7, 7.7, 0.1), 7.7);
  assert.equal(restOn(5, 7.7, 0.1), 5);
  // (at the slider's end: ∗642's own reach is the least, 2)
  assert.equal(restOn(2.05, 2, 0.1), 2);
  assert.equal(restOn(2.15, 2, 0.1), 2.15);
  // (no own number, or no snap: where the hand left it)
  for (const [own, snap] of [[undefined, 0.1], [null, 0.1], [NaN, 0.1], [7.7, 0], [7.7, undefined], [7.7, -1]]) assert.equal(restOn(7.65, own, snap), 7.65, `${own}, ${snap}`);
});

test('on a phone the card stands under the bar, the picture whole over it: a place that holds 120 px of it is taken', () => {
  // (the Pixel 10's window, the bar's key at its foot, the picture over it, a card 180 px tall and one 420)
  const win = { l: 0, t: 0, r: 443, b: 771 }, key = { l: 303, t: 535, r: 341, b: 573 };
  const places = [{ left: 8, top: key.b + 8 }, { left: 8, top: 105 }];
  const under = cardSpot({ w: 427, h: 180, win, keys: [key], places, least: VIEW_CARD_LEAST });
  assert.equal(under.top, key.b + 8);
  // (a taller card is still put under the bar, as tall as the room there, and scrolls: a card's own 300 px would send it up)
  const tall = cardSpot({ w: 427, h: 420, win, keys: [key], places, least: VIEW_CARD_LEAST });
  assert.equal(tall.top, key.b + 8);
  assert.ok(tall.room >= VIEW_CARD_LEAST && tall.room < 420);
  const asACard = cardSpot({ w: 427, h: 420, win, keys: [key], places });
  assert.equal(asACard.top, 105);
  // (in Spacesheep's frame the window is 50 px shorter, 132 px are left under the bar: a radial view's card, one row
  //  taller than those, still stands there, and its last row scrolls)
  const frame = { l: 0, t: 0, r: 443, b: 721 };
  const radial = cardSpot({ w: 427, h: 164, win: frame, keys: [key], places, least: VIEW_CARD_LEAST });
  assert.equal(radial.top, key.b + 8);
  assert.equal(radial.room, 132);
});

// ---- the hold: a key that is held, right-clicked or asked by the menu key opens the card; a press does what it did
const ev = (type, more = {}) => Object.assign(new Event(type, { bubbles: true, cancelable: true }), { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, clientX: 10, clientY: 10, ...more });

test('a key held for PATH.hold opens once, and the click that ends the hold is not heard by the key', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const key = new EventTarget();
  let opened = 0, clicks = 0;
  // (the hold takes the click away in the capturing phase, which a browser hears before the key's own listeners whatever
  //  the order they were added in; node's EventTarget hears listeners in the order they were added, so the hold is added
  //  first here. The browser's order is held by the section of tools/check/ui/the-views-key-held-opens-its-card.mjs.)
  holdOpens(key, { open: () => { opened++; } });
  key.addEventListener('click', () => { clicks++; });
  // (a press: no card, and the key hears its click)
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold - 50); key.dispatchEvent(ev('pointerup')); key.dispatchEvent(ev('click'));
  assert.deepEqual([opened, clicks], [0, 1]);
  // (a hold: the card, once; the click that follows is taken away)
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold + 1);
  assert.equal(opened, 1);
  key.dispatchEvent(ev('pointerup')); key.dispatchEvent(ev('click'));
  assert.deepEqual([opened, clicks], [1, 1]);
  // (and the next press is a press again)
  t.mock.timers.tick(500);
  key.dispatchEvent(ev('pointerdown')); key.dispatchEvent(ev('pointerup')); key.dispatchEvent(ev('click'));
  assert.deepEqual([opened, clicks], [1, 2]);
});

test('the right button and the menu key open it at once; a touch screen\'s own long press, which comes as the same event after the hold, opens it once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const key = new EventTarget();
  let opened = 0;
  holdOpens(key, { open: () => { opened++; } });
  const menu = ev('contextmenu', { button: 2 });
  key.dispatchEvent(menu);
  assert.equal(opened, 1);
  assert.equal(menu.defaultPrevented, true, 'the browser\'s own menu does not come up');
  // (a finger held: the timer answers, then the browser sends its contextmenu for the same press)
  t.mock.timers.tick(500);
  key.dispatchEvent(ev('pointerdown', { pointerType: 'touch' })); t.mock.timers.tick(PATH.hold + 1);
  key.dispatchEvent(ev('contextmenu', { pointerType: 'touch', button: 0 }));
  assert.equal(opened, 2);
});

test('the keyboard\'s menu key opens it and keeps nothing back: Enter after it is heard; a finger\'s long press that the browser tells of before the hold\'s own time opens it once, and the finger\'s leaving is no press', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const key = new EventTarget();
  let opened = 0, clicks = 0;
  holdOpens(key, { open: () => { opened++; } });
  key.addEventListener('click', () => { clicks++; });
  // (the menu key: the same event with no pointer down)
  key.dispatchEvent(ev('contextmenu', { button: 0 }));
  assert.equal(opened, 1);
  key.dispatchEvent(ev('click'));
  assert.equal(clicks, 1, 'Enter on the key after the menu key is a press');
  // (a finger: the browser's long press comes first, sooner than PATH.hold)
  key.dispatchEvent(ev('pointerdown', { pointerType: 'touch' })); t.mock.timers.tick(PATH.hold - 100);
  key.dispatchEvent(ev('contextmenu', { pointerType: 'touch', button: 0 }));
  t.mock.timers.tick(PATH.hold);
  assert.equal(opened, 2, 'once, though the hold\'s own time has passed since');
  key.dispatchEvent(ev('pointerup', { pointerType: 'touch' })); key.dispatchEvent(ev('click'));
  assert.equal(clicks, 1, 'the finger\'s leaving is no press');
});

test('a press that slides off, the right button held down, a second finger and a key that cannot open are no holds', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const key = new EventTarget();
  let opened = 0, can = true;
  holdOpens(key, { can: () => can, open: () => { opened++; } });
  key.dispatchEvent(ev('pointerdown')); key.dispatchEvent(ev('pointermove', { clientX: 40 })); t.mock.timers.tick(PATH.hold + 1);
  key.dispatchEvent(ev('pointerup'));
  key.dispatchEvent(ev('pointerdown', { button: 2 })); t.mock.timers.tick(PATH.hold + 1); key.dispatchEvent(ev('pointerup'));
  key.dispatchEvent(ev('pointerdown', { isPrimary: false })); t.mock.timers.tick(PATH.hold + 1); key.dispatchEvent(ev('pointerup'));
  key.dispatchEvent(ev('pointerdown')); key.dispatchEvent(ev('pointerleave')); t.mock.timers.tick(PATH.hold + 1);
  can = false;
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold + 1); key.dispatchEvent(ev('pointerup'));
  const menu = ev('contextmenu', { button: 2 });
  key.dispatchEvent(menu);
  assert.equal(opened, 0);
  assert.equal(menu.defaultPrevented, false, 'a key that opens nothing leaves the browser\'s menu alone');
});

test('the click that ends a hold is taken away ahead of every listener, and when it lands off the key; leaving the key is no release', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // (the window: it hears a click before the key does, wherever the click lands)
  const win = new EventTarget(), key = Object.assign(new EventTarget(), { ownerDocument: { defaultView: win } });
  let opened = 0;
  holdOpens(key, { open: () => { opened++; } });
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold + 1);
  // (what opened comes over the key: the finger is still down, for as long as it likes)
  key.dispatchEvent(ev('pointerleave')); t.mock.timers.tick(2000);
  win.dispatchEvent(ev('pointerup'));
  const click = ev('click'); win.dispatchEvent(click);
  assert.equal(opened, 1);
  assert.equal(click.defaultPrevented, true);
  // (one click only; and a press elsewhere right after a hold is heard)
  const next = ev('click'); win.dispatchEvent(next);
  assert.equal(next.defaultPrevented, false);
  key.dispatchEvent(ev('pointerdown')); t.mock.timers.tick(PATH.hold + 1); win.dispatchEvent(ev('pointerup'));
  win.dispatchEvent(ev('pointerdown'));
  const other = ev('click'); win.dispatchEvent(other);
  assert.equal(other.defaultPrevented, false);
});

test('a line of a list is held as a key is: the hold answers with the line the press began on', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const list = new EventTarget();
  const got = [];
  // (the list's lines: `find` says which line a press is on; here the event's own word stands in for the element)
  holdOpens(list, { find: (target) => target.line || null, can: (el) => el !== 'gray', open: (el) => got.push(el) });
  const on = (type, line, more = {}) => { const e = ev(type, more); Object.defineProperty(e, 'target', { value: { line } }); list.dispatchEvent(e); };
  on('pointerdown', 'klein'); t.mock.timers.tick(PATH.hold + 1); on('pointerup', 'klein');
  on('pointerdown', 'gray'); t.mock.timers.tick(PATH.hold + 1); on('pointerup', 'gray');
  on('pointerdown', undefined); t.mock.timers.tick(PATH.hold + 1); on('pointerup', undefined);
  assert.deepEqual(got, ['klein']);
});

test('the zoom\'s row on a surface with no picture (the bad orbifold 23) is not shown, and its slider zooms nothing', () => {
  const part = (more) => ({ heard: {}, style: { setProperty() {} }, addEventListener(type, fn) { this.heard[type] = fn; }, setAttribute() {}, children: [], hidden: false, value: '0', min: '0', max: '0', ...more });
  let zs = { z: 2, min: 0.35, max: 8 };
  const by = [], card = () => { const p = { row: part(), zoomIn: part(), out: part({ textContent: '' }), ticks: part() }; return { ...p, it: createZoomRow({ ...p, zoom: () => zs, zoomBy: (d) => by.push(d) }) }; };
  const { row, zoomIn, out, it } = card();
  it.sync();
  assert.equal(row.hidden, false);
  assert.equal(out.textContent, '2');
  zoomIn.value = String(sliderOfZoom(4)); zoomIn.heard.input();
  assert.ok(by.length === 1 && Math.abs(by[0] - Math.log(2)) < 1e-9, `the slider zooms by ${by}`);
  zs = null;
  it.sync();
  assert.equal(row.hidden, true);
  assert.doesNotThrow(() => zoomIn.heard.input());
  // (and on a page opened on such a surface, where the slider was never asked for anything: until Tue 22 Dec 2026 this threw)
  const fresh = card();
  fresh.it.sync();
  assert.doesNotThrow(() => fresh.zoomIn.heard.input());
  assert.equal(by.length, 1, 'and nothing is asked for where there is nothing to zoom');
});
