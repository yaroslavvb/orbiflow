// What a key opens, and the key: a list, a card or a sheet leaves the key that opened it free, or under the finger, so that a second tap at one place shuts it and presses nothing else; it does not hide what it is for; and it goes with what
// it belongs to. A second pass over the page for faults, with a finger at his phone's size and his iPad's (Wed 30 Dec 2026), found on the phone that a second tap on Time + Color gave a generator another color, one on Layers chose Draw
// or Pants, the board of drawings lay over the drawing just chosen, Play's card stayed over the Surface, and the word on a wrong name over that one's keys.
//
// The rules by themselves first, each at the place that a class of keys shares; then the page itself in Node (tools/lib/page-twin/). How it looks and where it stands is a browser's to say: tools/check/ui/tapped-twice-at-one-place-a-key-opens-
// and-shuts.mjs and tools/check/ui/what-a-finger-opens-hides-nothing-of-what-it-is-for.mjs.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { changeOver, ownPlaces, scrollIntoSight } from '../src/float-place.js';
import { marksRest, tightForm } from '../src/print-menu-place.js';
import { hasBothBeside } from '../src/page-surface-views.js';
import { createPageWords } from '../src/page-words.js';
import { makeModel } from '../src/model.js';

// ---------------------------------------------------------------------------------------------- a second tap at one place

/** A window with keys in it, a finger, and a clock: `tap(x, y)`, where `under(x, y)` says what lies there; every press that reached something is in `pressed`, and the page takes `works` ms over it. */
function screen(t) {
  const heard = {}, pressed = [], things = [], later = [];
  let now = 1000, works = 0;
  t.mock.method(performance, 'now', () => now); t.mock.method(globalThis, 'setTimeout', (fn) => { later.push(fn); });
  const hear = (type, target, x, y, more = {}) => {
    const ev = { type, target, clientX: x, clientY: y, pointerId: 1, isPrimary: true, isTrusted: true, isStopped: false, timeStamp: now, preventDefault() {}, stopImmediatePropagation() { ev.isStopped = true; }, ...more };
    for (const fn of heard[type] || []) if (!ev.isStopped) fn(ev);
    return !ev.isStopped;
  };
  /** box: [left, top, right, bottom];  opens: what it brings, or null for one that opens nothing;  press: what else a press of it does */
  const key = (name, box, { opens = null, shuts = opens, isKey = true, press = () => {} } = {}) => {
    const el = {
      name, box, up: false, isThere: true,
      closest: (sel) => (sel.includes('aria-expanded') ? opens !== null : isKey) ? el : null, contains: (x) => x === el, getAttribute: () => String(el.up),
      getBoundingClientRect: () => ({ left: el.box[0], top: el.box[1], right: el.box[2], bottom: el.box[3] }),
      click() { pressed.push(name); now += works; if (opens !== null) { el.up = !el.up; (el.up ? opens : shuts)?.(el); } press(el); },
    };
    things.push(el);
    return el;
  };
  // (the bare ground: of the page, or of a sheet that lies over it)
  const ground = { name: '', of: '', closest: (sel) => (sel.split(', ').includes(ground.of) ? ground : null), contains: () => false, click() {} };
  const under = (x, y) => [...things].reverse().find((e) => e.isThere && x >= e.box[0] && x < e.box[2] && y >= e.box[1] && y < e.box[3]) || ground;
  /** A finger down and up, held for `ms`; and the browser's click, on what lies there by then, with the time at which the finger went. early: how long before now all of that was, on a page that had no time to hear of it. */
  const tap = (x, y, { ms = 40, to = [x, y], held = null, early = 0 } = {}) => {
    const went = hear('pointerdown', under(x, y), x, y, { timeStamp: now - early });
    if (!early) now += ms;
    held?.();
    const up = now - early;
    hear('pointerup', under(...to), ...to, { timeStamp: up });
    if (Math.hypot(to[0] - x, to[1] - y) < 8 && !held) { const on = under(...to); if (hear('click', on, ...to, { timeStamp: up })) on.click(); }
    for (const fn of later.splice(0)) fn();
    return went;
  };
  ownPlaces({ addEventListener: (type, fn) => (heard[type] ||= []).push(fn) });
  return { key, tap, hear, pressed, ground, wait: (ms) => { now += ms; }, works: (ms) => { works = ms; }, take: () => pressed.splice(0), then: (type, fn) => { (heard[type] ||= []).push(fn); } };
}

test('tapped twice at one place a key opens and shuts, whatever lies over it by then, and that is not pressed', (t) => {
  for (const gap of [60, 110, 300, 450, 550]) {
    const s = screen(t), sheet = [], book = s.key('the book', [350, 40, 390, 80], { opens: () => { for (const c of sheet) c.isThere = true; }, shuts: () => { for (const c of sheet) c.isThere = false; } });
    sheet.push(s.key('a surface in the book', [200, 0, 443, 400])); sheet[0].isThere = false;
    s.tap(370, 60); assert.ok(book.up, `${gap} ms: the first tap opens it`);
    s.wait(gap); s.tap(372, 58);
    assert.deepEqual([book.up, s.take()], [false, ['the book', 'the book']], `${gap} ms: the second shuts it, and nothing else hears of it`);
    s.wait(gap); s.tap(370, 60); assert.ok(book.up, 'and a third opens it again');
  }
});
test('a tap that comes later is one on what is seen there; and on the bare ground of a sheet that lies over the page a little later still shuts it', (t) => {
  const s = screen(t), chip = s.key('a chip of the card', [300, 600, 440, 700]), tc = s.key('Time + Color', [340, 610, 380, 650], { opens: () => { chip.isThere = true; } });
  const over = (is) => { chip.isThere = is; tc.isThere = !is; };
  over(false); s.tap(360, 630); over(true); s.wait(900); s.tap(360, 630);
  assert.deepEqual([tc.up, s.take()], [true, ['Time + Color', 'a chip of the card']]);
  const bare = (of, ms, how) => { tc.up = false; over(false); s.ground.of = of; s.tap(360, 630); chip.isThere = tc.isThere = false; s.wait(ms); return s.tap(360, 630, how); };
  for (const sheet of ['dialog', '.tc-pop']) {
    assert.equal(bare(sheet, 900), true, 'whoever hears a pull that begins on the ground of a sheet is told of that press');
    assert.deepEqual([tc.up, s.take()], [false, ['Time + Color', 'Time + Color']], 'and where it was a tap the sheet goes');
  }
  bare('', 900); assert.deepEqual([tc.up, s.take()], [true, ['Time + Color']], 'on the ground of the page it is a tap beside what is there');
  bare('', 400); assert.deepEqual([tc.up, s.take()], [false, ['Time + Color', 'Time + Color']]);
  bare('dialog', 400, { to: [360, 760] }); assert.deepEqual([tc.up, s.take()], [true, ['Time + Color']], 'a pull is no tap');
  bare('dialog', 1600);
  assert.deepEqual([tc.up, s.take()], [true, ['Time + Color']], 'and not for ever');
});
test('on a surface with many cuts the scissors take most of a second to come: the time goes by the finger, and from when they are there', (t) => {
  for (const [early, gap] of [[590, 0], [100, 0], [0, 110], [0, 450]]) {
    const s = screen(t), feature = s.key('a feature', [220, 620, 280, 660]), dec = s.key('the scissors', [234, 620, 272, 658], { opens: () => { dec.isThere = false; feature.isThere = true; }, shuts: () => { dec.isThere = true; feature.isThere = false; } });
    feature.isThere = false; s.works(700);
    s.tap(253, 640); s.wait(gap); s.tap(253, 640, { early });
    assert.deepEqual([dec.up, s.take()], [false, ['the scissors', 'the scissors']], early ? `a second tap ${700 - early} ms after the first, heard of when the page has time again` : `${gap} ms after they had come`);
  }
});
test('a key that a hold opens is shut by a tap at its place as well', (t) => {
  const s = screen(t), draw = s.key('Draw', [0, 560, 443, 700]), layers = s.key('Layers', [150, 600, 190, 640], { opens: () => {} });
  draw.isThere = false;
  s.tap(170, 620, { ms: 620, held: () => { layers.click(); layers.isThere = false; draw.isThere = true; } });
  s.wait(400); s.tap(170, 620);
  assert.deepEqual([layers.up, s.take()], [false, ['Layers', 'Layers']]);
});
test('a key that stays under the finger is pressed as ever, once for each tap; and a tap elsewhere, a second finger, or one that goes away from there is nobody\'s but its own', (t) => {
  const s = screen(t), views = s.key('Views', [40, 600, 80, 640], { opens: () => {} }), print = s.key('Jets', [0, 640, 443, 700]), lid = s.key('a row of the list', [0, 590, 443, 640]);
  lid.isThere = false;
  s.tap(60, 620); s.wait(110); s.tap(60, 620); s.wait(110); s.tap(60, 620);
  assert.deepEqual([views.up, s.take()], [true, ['Views', 'Views', 'Views']]);
  s.wait(110); s.tap(60, 670); assert.deepEqual(s.take(), ['Jets'], 'what it opened, pressed at once: beside its place');
  views.up = false; s.tap(60, 620); lid.isThere = true; s.wait(110); s.take();
  assert.equal(s.hear('pointerdown', lid, 60, 620, { pointerId: 2, isPrimary: false }), true, 'the second finger of two reaches what lies there');
  views.up = false; views.isThere = true; lid.isThere = false; s.tap(60, 620); lid.isThere = true; s.wait(110); s.take();
  assert.equal(s.tap(60, 620, { to: [60, 660] }), false); assert.deepEqual([views.up, s.take()], [true, []], 'a finger that slides off it presses nothing, as on any key');
  assert.equal(print.isThere, true);
});
test('a second tap that comes down a hair beside the key, on the bare ground of the bar, shuts what is up as well, and once: a card that goes as a press comes down beside it does not come back as that is let go', (t) => {
  // (so go Time + Color's card, Reload's places and every list that floats. On the laptop a second click 3 px beside the key shut the list of prints and opened it again, for a day: Thu 31 Dec 2026)
  const s = screen(t), tc = s.key('Time + Color', [340, 100, 378, 138], { opens: () => {} }), goes = () => { tc.up = false; };
  s.then('pointerdown', (ev) => { if (tc.up && ev.target !== tc) goes(); });
  for (const [x, y] of [[381, 120], [337, 120], [360, 141], [360, 97]]) {
    tc.up = false; s.tap(360, 120); assert.equal(tc.up, true); s.wait(200); s.take();
    s.tap(x, y); assert.deepEqual([tc.up, s.take()], [false, []], `at ${x}, ${y}`);
  }
});
test('a key that was open, and one that opened nothing, keep no place', (t) => {
  const s = screen(t), book = s.key('the book', [350, 40, 390, 80], { opens: () => {} }), under = s.key('the whole screen', [340, 30, 400, 90]), gray = s.key('a gray key', [10, 40, 50, 80], { opens: (el) => { el.up = false; } }), field = s.key('the field', [0, 30, 60, 90]);
  under.isThere = field.isThere = false; book.up = true;
  s.tap(370, 60); under.isThere = true; s.wait(110); s.tap(370, 60);
  assert.deepEqual(s.take(), ['the book', 'the whole screen'], 'the first tap has shut it: the second is on what is there now');
  s.tap(30, 60); field.isThere = true; gray.isThere = false; s.wait(110); s.tap(30, 60);
  assert.deepEqual(s.take(), ['a gray key', 'the field']);
});

// ---------------------------------------------------------------------------------------------- where a list stands, and how close its lines

/** A page that scrolls, as tall as it says, in a window of 771 px. */
function pageOf(t, { tall = 771, y = 0 } = {}) {
  const page = { y, tall }, root = {}, styles = () => ({ getPropertyValue: () => '0' });
  const win = { innerHeight: 771, get scrollY() { return page.y; }, getComputedStyle: styles, scrollBy: ({ top }) => { page.y = Math.min(page.y + top, page.tall + page.margin - 771); } };
  Object.defineProperty(root, 'scrollHeight', { get: () => page.tall + page.margin });
  page.margin = 0;
  for (const [k, v] of Object.entries({ window: win, document: { documentElement: root, defaultView: win } })) { const was = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = v; t.after(() => { if (was) Object.defineProperty(globalThis, k, was); else delete globalThis[k]; }); }
  return page;
}
/** An element of it, at `top` of the page. */
const partOf = (page, { top, high, parentElement = null }) => ({ get offsetHeight() { return high(); }, scrollHeight: 0, clientHeight: 0, scrollTop: 0, parentElement, style: { set marginBottom(v) { page.margin = parseFloat(v) || 0; } }, getBoundingClientRect() { const t = top() - page.y + this.scrollTop * 0; return { left: 0, right: 443, top: t, bottom: t + high(), width: 443, height: high() }; } });

test('the page goes up for a list that hangs below the window, by half the key that opened it at the most, so that the key is under the finger still', (t) => {
  const page = pageOf(t, { tall: 860 }), foot = partOf(page, { top: () => 560, high: () => 50 }), key = partOf(page, { top: () => 565, high: () => 40 });
  const list = (high) => partOf(page, { top: () => 612, high: () => high, parentElement: foot });
  scrollIntoSight(list(159), true, key); assert.equal(page.y, 0, 'one that has room stands still');
  scrollIntoSight(list(170), true, key); assert.equal(page.y, 11, 'by what is below the window');
  page.y = 0; scrollIntoSight(list(248), true, key); assert.equal(page.y, 20, 'and no farther than half the key');
  page.y = 0; scrollIntoSight(list(248), true); assert.equal(page.y, 95, 'the list of the views, which chooses its form by that, goes on as it did');
});
test('what unrolls over its key goes up from it: the key does not move, neither in a list that scrolls nor in one that the page scrolls for', (t) => {
  const page = pageOf(t, { tall: 780 });
  let panel = 0;
  const key = partOf(page, { top: () => 700 + panel, high: () => 34 }), list = partOf(page, { top: () => 600, high: () => 170 + panel }), at = () => key.getBoundingClientRect().top;
  const was = at();
  changeOver(list, key, () => { panel = 120; page.tall += 120; }); assert.equal(at(), was, 'unrolled');
  changeOver(list, key, () => { panel = 0; page.tall -= 120; }); assert.equal(at(), was, 'and rolled up again');
  // (a list that has a height of its own, on a phone on its side)
  const box = { ...list, scrollHeight: 400, clientHeight: 200, scrollTop: 30, style: {} }, inIt = { getBoundingClientRect: () => ({ top: 150 + panel - box.scrollTop }) }, before = inIt.getBoundingClientRect().top;
  changeOver(box, inIt, () => { panel = 120; }); assert.equal(inIt.getBoundingClientRect().top, before);
});
test('the lines of the phone\'s list stand as far apart as there is room for: the first form that is in the window', () => {
  const tall = (form) => [382, 292, 248][form];
  assert.deepEqual([400, 382, 370, 300, 270, 240].map((room) => tightForm({ forms: 2, tall, room })), [0, 0, 1, 1, 2, 2]);
  assert.equal(tightForm({ forms: 2, tall, room: 235, slides: 20 }), 2);
  assert.equal(tightForm({ forms: 2, tall, room: 372, slides: 20 }), 0, 'the page may go up by half the key for it');
  assert.equal(tightForm({ forms: 0, tall, room: 10 }), 0, 'a window whose styles have one form keeps it');
});
test('a list that goes on below its foot says so, and one that has come to its end does not', () => {
  const says = (o) => { const m = { dataset: {}, ...o }; marksRest(m); return m.dataset.goesOn === '1'; };
  assert.deepEqual([[382, 0, 235], [382, 100, 235], [382, 147, 235], [235, 0, 235], [349, 0, 342]].map(([scrollHeight, scrollTop, clientHeight]) => says({ scrollHeight, scrollTop, clientHeight })), [true, true, false, false, false], 'on a phone on its side the edge of the last row is below: that row is there to be seen');
});
test('the board of drawings stands beside the drawing on the laptop and on his iPad on its side, and under the bar where the picture is too narrow for both', () => {
  // (what is clear of the picture at his screens, wide by high)
  const beside = { 'the laptop': [1357, 908], 'in the frame': [965, 1082], 'in a wide frame': [1560, 929], 'the iPad on its side': [1016, 894], 'in the frame there': [1016, 836] };
  const under = { 'the phone': [421, 421], 'the phone on its side': [600, 342], 'the iPad upright': [659, 659], 'a small window': [668, 669] };
  for (const [what, [w, h]] of Object.entries(beside)) assert.equal(hasBothBeside(w, h), true, what);
  for (const [what, [w, h]] of Object.entries(under)) assert.equal(hasBothBeside(w, h), false, what);
});

// ---------------------------------------------------------------------------------------------- the page's line

/** The page's words on a surface, its line in a box that has room for so many signs. */
function lineOn(sig, { room = Infinity, print = 'weave', noDomain = false } = {}) {
  const el = () => ({ dataset: {}, style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, getAttribute: () => null, innerHTML: '', title: '', disabled: true }), line = el(), m = makeModel(sig), els = { status: line };
  Object.defineProperties(line, { clientHeight: { get: () => 35 }, scrollHeight: { get: () => (line.innerHTML.replace(/<[^>]*>/g, '').length > room ? 53 : 35) } });
  const was = globalThis.document;
  globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
  try {
    const words = createPageWords({ page: { view: { m, feats: [] }, choice: { sel: [], pv: null }, hand: { farCut: null }, print: { kind: print } }, ask: { cutNo: () => 1, activeSphereChart: () => 'globe', label: () => '', fluidy: () => noDomain }, parts: { fluid: { hasDomain: () => !noDomain }, scene: { getKagomeState: () => null }, layout: { syncDecOff() {} } }, dom: { $: (id) => (els[id] ||= el()), iosGuest: false, cutBtnEl: el(), decBtn: el() } });
    words.say();
    return { text: () => line.innerHTML.replace(/<[^>]*>/g, ''), words };
  } finally { globalThis.document = was; }
}
test('the page\'s line has as many whole sentences as there is room for, and what the print lacks here whatever else has none', () => {
  const whole = lineOn('2*22').text();
  assert.match(whole, /^2∗22 — A disc with a cone point of order 2\. Its edge is a mirror with two corners of order 2\. Up to scale, .*\.$/, 'where it may be as tall as it likes, all of it');
  assert.equal(lineOn('2*22', { room: 95 }).text(), '2∗22 — A disc with a cone point of order 2. Its edge is a mirror with two corners of order 2.');
  assert.equal(lineOn('2*22', { room: 60 }).text(), '2∗22 — A disc with a cone point of order 2.');
  assert.equal(lineOn('2*22', { room: 10 }).text(), '2∗22 — A disc with a cone point of order 2.', 'one sentence at the least');
  assert.match(lineOn('2*22', { room: 130, noDomain: true, print: 'jets' }).text(), /^2∗22 — A disc with a cone point of order 2\. \(Jets print is not available on this surface — showing chainmail\.\)$/);
  for (const sig of ['22x', '*2222', 'o', 'xxx', '23x', '*532', '532', '1', '.', '*|*|*', '5.', 'xx']) {
    const all = lineOn(sig).text(), short = lineOn(sig, { room: 90 }).text();
    assert.ok(all.startsWith(short) && /[.)]$/.test(short), `${sig}: "${short}" of "${all}"`);
  }
});

// ---------------------------------------------------------------------------------------------- on the page itself

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'key-opens-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
const rest = (n, ms) => Array.from({ length: n }, () => ({ act: 'rest', ...(ms ? { ms } : {}) })), click = (on, n = 10) => [{ act: 'click', on }, ...rest(n)];
const hold = (on) => [{ act: 'pointerdown', on }, ...rest(3, 400), { act: 'pointerup' }, ...rest(8)];
const ask = (fn) => ({ act: 'run', js: `return JSON.stringify((${fn})(o))` });
/** A walk from an address: what the page answered to each question, in their order. */
async function walk(address, steps, device = 'pixel-10') {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'what a key opens', device, address: `#${address}`, theme: 'dark', brief: true, steps: [...rest(40), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
/** The lists, cards and sheets that are up. */
const UP = ask(() => [...document.querySelectorAll('#path-pop, #centre-pop, #tc-pop, #print-menu, #views-note, #sv-board, #custom-pop')].filter((e) => !e.hidden).map((e) => e.id));

test('what belongs to a tab goes with it: Play\'s card as the Surface comes, the board of drawings as the Pattern does, and neither is back with the tab', async () => {
  // (the board twice: a press on the tab is a tap beside it as well, and the page's own switch is none. Under the bar, as on the phone, it would stay up over the Pattern)
  const steps = [hold('#go2'), UP, click('#tab-surface', 20), UP, click('#sv-key', 12), UP, click('#tab-pattern', 20), UP, click('#tab-surface', 20), UP, click('#sv-key', 12), UP, { act: 'run', js: "o.setMain('pattern')" }, rest(12), UP];
  // (nor does Play's card stay up under the scissors, which stop Play and have no key for it)
  const all = await Promise.all([...['pixel-10', 'ipad-chrome', 'laptop'].map((device) => walk('k=3333&print=quotient', steps, device)), walk('k=3333&print=quotient', [{ act: 'run', js: 'o.path.open()' }, rest(10), UP, { act: 'run', js: 'o.setDecompose(true)' }, rest(20), UP])]);
  for (const said of all.slice(0, 3)) assert.deepEqual(said, [['path-pop'], [], ['sv-board'], [], [], ['sv-board'], []]);
  assert.deepEqual(all[3], [['path-pop'], []], 'the scissors');
});
test('the word on a wrong name is there for as long as he is at the field: it goes as he leaves, with what he typed left as it is, and is back with him', async () => {
  const said = ask(() => { const p = document.getElementById('custom-pop'), f = document.getElementById('custom-in'); return [p.hidden ? '' : p.textContent, f.value, document.activeElement === f]; });
  const field = (js) => [{ act: 'run', js: `const f = document.getElementById('custom-in'); ${js}` }, ...rest(3)], type = (words) => field(`f.focus(); f.value = '${words}'; f.dispatchEvent(new InputEvent('input', { bubbles: true }));`);
  const steps = [type('2(('), said, field('f.blur()'), said, click('#tab-surface', 20), said, field('f.focus()'), said, type('2(3'), said, type('*2323'), said, field('f.blur(); f.focus()'), said], devices = ['pixel-10', 'laptop'], all = await Promise.all(devices.map((device) => walk('k=3333&print=quotient', steps, device)));
  for (const [i, device] of devices.entries()) {
    const [typed, left, surface, back, other, mended, again] = all[i];
    assert.ok(typed[0] && typed[2], `${device}: "${typed[0]}"`);
    assert.deepEqual([left, surface], [['', '2((', false], ['', '2((', false]], device);
    assert.deepEqual(back, typed, `${device}: at the field again it says it again`);
    assert.ok(other[0] && other[0] !== typed[0] || other[1] === '2(3', device);
    assert.deepEqual([mended[0], again[0]], ['', ''], `${device}: a name that can be read has none`);
  }
});
test('what is wrong with the name in an address is said with nobody at the field, and goes at the first press anywhere else; the name stays', async () => {
  const said = ask(() => { const p = document.getElementById('custom-pop'), f = document.getElementById('custom-in'); return [p.hidden ? '' : p.textContent, f.value]; });
  const press = (on) => [{ act: 'pointerdown', on }, { act: 'pointerup' }, rest(2)], all = await Promise.all(['pixel-10', 'laptop'].flatMap((device) => ['#win', '#custom-in'].map((on) => walk('k=2((3', [said, press(on), said], device))));
  all.forEach(([opened, after], i) => { assert.ok(opened[0] && opened[1] === '2((3', JSON.stringify(opened)); assert.deepEqual(after, i % 2 ? opened : ['', '2((3'], i % 2 ? 'a press on the field itself leaves it there' : 'one on the picture'); });
});
test('a phone that is turned, with the scissors on or without them, has the key that brings the picture home in the row of the keys, on both tabs and both ways round', async () => {
  const target = ask(() => { const [a, b] = ['reset2', 'reset3'].map((id) => document.getElementById(id)); return [!a.hidden && a.closest('#pat-keys, .ctrl-bar') ? 'in the row' : `the pattern's in ${a.parentElement.id}`, b.hidden ? '' : `the figure's in ${b.parentElement.id}`, document.documentElement.classList.contains('toy')]; });
  const onSide = { act: 'size', dw: 940 - 443, dh: 420 - 771 }, upright = { act: 'size', dw: 443 - 940, dh: 771 - 420 };
  const steps = [target, onSide, rest(20), target, click('#tab-pattern', 16), target, click('#tab-surface', 16), target, upright, rest(20), target, click('#tab-pattern', 16), target], both = await Promise.all([0, 1].map((dec) => walk(`k=3333&print=quotient&tab=surface&dec=${dec}`, steps)));
  for (const [dec, all] of both.entries()) {
    assert.equal(all.length, 6);
    all.forEach(([a, b, isToy], i) => assert.deepEqual([a, b, isToy], ['in the row', '', dec === 1 && (i === 0 || i > 3)], `the scissors ${dec ? 'on' : 'off'}, look ${i + 1}`));
  }
});
test('every key that opens something says whether that is up: the book, the (i), the scissors, and each list and card; and a press of it shuts that', async () => {
  const keys = [['famous-key'], ['info-btn'], ['dec'], ['sv-key'], ['print-pick'], ['views-key', click('#tab-pattern', 16)], ['print-tc'], ['go2', hold('#go2')]];
  const says = (id) => ({ act: 'run', js: `return JSON.stringify(document.getElementById('${id}').getAttribute('aria-expanded'))` }), press = (id) => [{ act: 'run', js: `document.getElementById('${id}').click()` }, ...rest(24)];
  // (Play's key opens its card where it is held, and a press of it is Play: Escape shuts that)
  const said = await walk('k=3333&print=weave&tab=surface&dec=0', keys.flatMap(([id, first = []]) => (id === 'go2' ? [says(id), first, says(id), { act: 'key', key: 'Escape' }, rest(10), says(id)] : [first, says(id), press(id), says(id), press(id), says(id)])));
  keys.forEach(([id], i) => assert.deepEqual(said.slice(3 * i, 3 * i + 3), ['false', 'true', 'false'], id));
});
test('a pencil presses each of them once: a tap of it opens, and a second at that place shuts, the book as well, on whose bare ground that one is a tap beside the sheet too', async () => {
  // (two of the page's make a click of a pencil's tap, the keys' and the book's own, and the book's key was both's: from the hour in which a press of it shuts what is up it opened and shut at once: found by a reader, Thu 31 Dec 2026)
  const keys = [['famous-key', '#famous'], ['info-btn', '#about'], ['dec'], ['sv-key'], ['print-pick'], ['views-key', '', click('#tab-pattern', 16)], ['print-tc']], says = (id) => ask(`() => document.getElementById('${id}').getAttribute('aria-expanded')`);
  const tap = (id) => [{ act: 'pointerdown', on: `#${id}`, type: 'pen' }, { act: 'pointerup', type: 'pen' }, rest(3)];
  // (at the place of the key, on what lies there: the ground of the sheet, or the key itself)
  const again = (id, on) => ({ act: 'run', js: `const b = document.getElementById('${id}').getBoundingClientRect(), at = { clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }, el = document.querySelector('${on || `#${id}`}');
    for (const type of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 3, pointerType: 'pen', isPrimary: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0, ...at }));` });
  // (and the book's key says so in the very moment in which that goes, by whatever: a tap on the ground of the sheet shuts it and is heard at the place of the key too, and pressed that, for it said still that the book was up)
  const atOnce = ask((o) => { const key = document.getElementById('famous-key'), said = () => key.getAttribute('aria-expanded'), all = [said()]; for (const does of [() => o.famous.open(), () => o.famous.close()]) { does(); all.push(said()); } return all; });
  const steps = [...keys.flatMap(([id, on, first = []]) => [first, says(id), tap(id), says(id), again(id, on), rest(24), says(id)]), atOnce], devices = ['ipad-chrome', 'pixel-10'];
  const all = await Promise.all(devices.map((device) => walk('k=3333&print=clocks&tab=surface&dec=0', steps, device)));
  for (const [i, device] of devices.entries()) {
    keys.forEach(([id], k) => assert.deepEqual(all[i].slice(3 * k, 3 * k + 3), ['false', 'true', 'false'], `${device}, ${id}`));
    assert.deepEqual(all[i].at(-1), ['false', 'true', 'false'], device);
  }
});
