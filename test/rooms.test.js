// The page's drawing contexts (src/rooms.js, plan-rooms.js), on a browser of the test's own that keeps so many and no more.
//
// Chrome keeps eight for a page on Android. By its source the page has thirteen painters with one of their own, and until Mon 28 Dec 2026 it let none go: the ninth of a visit took away the one that was drawn
// with longest ago, which stood blank until a reload.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRooms } from '../src/rooms.js';
import { PAINTERS, planRooms, roomFor } from '../src/plan-rooms.js';
import { swapGlobals } from './_dom.js';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

/**
 * A browser that keeps `keeps` contexts, as Chrome does: for one more it takes away the one that was drawn with longest ago. The page hears of it in a later turn, and has that one again only where it wanted it kept then
 * (preventDefault) and asks for it; and for it another goes. `givesBack`: false: of those that it took it gives none back, whoever asks (Safari). `run(ms)`: so much time goes by.
 */
function browserOf({ keeps = 8, givesBack = true } = {}) {
  const live = [], timers = [], it = { live, taken: [], refused: 0, now: 0 };
  let drawn = 0, n = 0;
  it.wait = (fn, ms) => { timers.push({ at: it.now + ms, n: n++, fn }); };
  it.run = (ms = 0) => {
    const end = it.now + ms;
    for (let steps = 0; ; steps++) {
      assert.ok(steps < 10_000, `it goes on for ever, at ${it.now} ms, with ${it.taken.length} taken`);
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.n - b.n)[0];
      if (!next) break;
      timers.splice(timers.indexOf(next), 1);
      it.now = Math.max(it.now, next.at);
      next.fn();
    }
    it.now = end;
  };
  const tell = (cv, what) => { const e = new Event(what, { cancelable: true }); cv.dispatchEvent(e); return e.defaultPrevented; };
  function goes(gl, by) {
    live.splice(live.indexOf(gl), 1);
    Object.assign(gl, { isLost: true, by, mayCome: false });
    if (by === 'browser') it.taken.push(gl.who);
    it.wait(() => { gl.mayCome = tell(gl.canvas, 'webglcontextlost'); }, 0);
  }
  it.take = (gl) => goes(gl, 'browser');
  function admit(gl) {
    while (live.length >= keeps) goes([...live].sort((a, b) => a.drawnAt - b.drawnAt)[0], 'browser');
    gl.isLost = false; gl.drawnAt = ++drawn;
    live.push(gl);
  }
  it.canvas = () => {
    const cv = new EventTarget(), ext = {
      loseContext() { if (!gl.isLost) goes(gl, 'page'); },
      restoreContext() {
        if (!gl.isLost || !gl.mayCome || (gl.by === 'browser' && !givesBack)) { it.refused++; return; }
        it.wait(() => { if (!gl.isLost) return; admit(gl); tell(cv, 'webglcontextrestored'); }, 0);
      },
    };
    let gl = null, width = 300;
    cv.widths = []; Object.defineProperty(cv, 'width', { get: () => width, set(v) { cv.widths.push(width = v); } });
    cv.remove = () => { cv.isRemoved = true; };
    cv.getContext = () => { if (!gl) { gl = { canvas: cv, isContextLost: () => gl.isLost, getExtension: (name) => (name === 'WEBGL_lose_context' ? ext : null), draw() { assert.ok(!gl.isLost); gl.drawnAt = ++drawn; } }; admit(gl); } return gl; };
    return cv;
  };
  return it;
}

/** Painters of the page's two kinds on such a browser: one that makes its canvas itself, and one whose canvas is the page's. `isSeen`: is its picture in sight? draw(): true where it could draw. */
function painters(rooms, browser) {
  const all = {};
  const add = (who, isOwn, isDear = false) => {
    const p = all[who] = { who, isSeen: false, made: 0, opened: 0, gl: null, cv: isOwn ? null : browser.canvas() };
    const how = {
      isUsed: () => p.isSeen, isDear,
      lost() { p.made = 0; }, back() { p.made++; },
      again() { p.asked = (p.asked || 0) + 1; if (p.isSeen) p.draw(); },
      ...(isOwn ? { letGo() { p.cv.remove(); p.cv = p.gl = null; p.made = 0; } } : null),
    };
    p.draw = () => {
      if (!p.gl) {
        p.cv ??= browser.canvas();
        p.gl = rooms.openContext(p.cv, who, {}, how);
        if (p.gl) { p.gl.who = who; p.opened++; p.made++; }
      } else if (!rooms.askBack(p.gl)) return false;
      rooms.noteUse(p.gl);
      p.gl?.draw();
      return !!p.gl && p.made > 0;
    };
    return p;
  };
  return { all, add };
}
const NAMES = { surface: [false, true], pattern: [false, true], fluid: [false, true], ripples: [true], fields: [true], 'clocks fold': [true], 'clocks ball': [true], 'clocks shutter': [true], 'draw shutter': [true], 'draw mirrors': [true], 'draw tiles': [true], commas: [false], unfold: [false], zip: [false] };
/** The page on a phone: every painter of it, and what `show` says is in sight. */
function pageOn(browser, options = {}) {
  let rest = 0;
  const rooms = createRooms({ plan: () => planRooms('Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro XL)'), rested: () => rest, isHidden: () => false, wait: browser.wait, now: () => browser.now, ...options }), page = painters(rooms, browser);
  for (const [who, how] of Object.entries(NAMES)) page.add(who, ...how);
  const stand = (ms = Infinity) => { rest = ms; };
  /** These are in sight now, and no other: each is drawn until it is there. The pictures stand for as long as `ms` says. */
  const show = (names, ms = 0) => {
    for (const p of Object.values(page.all)) p.isSeen = names.includes(p.who);
    for (const who of names) for (let k = 0; !page.all[who].draw(); k++) { assert.ok(k < 9, `${who} does not come`); browser.run(20); }
    rest = ms; browser.run(ms); rest = 0;
  };
  return { rooms, page: page.all, show, stand };
}
/** A visit through all of the page: what is in sight, one after another. */
const VISIT = [
  ['pattern', 'fluid'], ['pattern', 'clocks fold'], ['pattern', 'draw mirrors', 'draw tiles'], ['pattern', 'ripples'], ['pattern', 'fields'], ['surface'], ['surface', 'unfold'], ['surface', 'zip'], ['pattern', 'clocks shutter'], ['pattern', 'draw shutter'],
  ['pattern', 'clocks ball'], ['pattern', 'commas'], ['pattern', 'fluid'], ['pattern', 'draw shutter', 'draw mirrors', 'draw tiles'], ['pattern', 'clocks fold'],
];

test('the browsers\' numbers, less one; and a painter for each name of the list', () => {
  assert.deepEqual([planRooms('… Android 16 …'), planRooms('… Macintosh …'), planRooms()], [{ most: 7, hasAll: false }, { most: 15, hasAll: true }, { most: 15, hasAll: true }]);
  assert.deepEqual([roomFor(13).hasAll, roomFor(14).hasAll], [false, true]);
  assert.equal(Object.keys(NAMES).length, PAINTERS);
  const said = fs.readFileSync(path.join(SRC, 'rooms.js'), 'utf8').split('import ')[0], used = fs.readdirSync(SRC, { recursive: true }).map(String).filter((f) => f.endsWith('.js') && !f.endsWith('-data.js'))
    .flatMap((f) => [...fs.readFileSync(path.join(SRC, f), 'utf8').matchAll(/open(?:Context|Room)\((.{1,260})|\bcontext: ('[a-z ]+')/g)].map((m) => [f, m[1] ?? m[2]])).filter(([f]) => f !== 'rooms.js');
  for (const who of Object.keys(NAMES)) assert.match(said, new RegExp(`\\b${who}\\b`), `${who} stands in the list at the head of rooms.js`);
  const names = used.flatMap(([, text]) => [...text.matchAll(/'((?:draw|clocks) (?:fold|ball|mirrors|tiles|beside)|surface|pattern|fluid|ripples|fields|commas|zip|unfold)'/g)].map((m) => m[1]));
  assert.deepEqual([...new Set(names)].filter((who) => !(who in NAMES)), ['draw beside'], 'and one for a check, which is closed at once');
  assert.deepEqual(Object.keys(NAMES).filter((who) => !names.includes(who) && !who.endsWith('shutter')), []);
});

// (Until this day a canvas that the page made in some corner had a context that nobody counted)
test('nobody else in the source opens one: the others only read the context of a canvas that has one', () => {
  const READ = {
    'canvas-bytes.js': 'the layer of the pattern that the Surface wears, where that is drawn on the card (torus-print.js, drawnInGl)', 'canvas-probe.js': 'a canvas that the meter has just seen drawn', 'edge-color-band.js': 'the pattern\'s, after a blurred picture on it',
    'page-governor.js': 'the Surface\'s, which the page opens as it starts', 'page-pane.js': 'that of the pane of the Commas, once it is made', 'chain-gl.js': 'the Surface\'s, by which it is known whether the browser has any', 'clocks-shutter-gl.js': 'WebGL 1, where there is no 2',
  };
  const found = fs.readdirSync(SRC, { recursive: true }).map(String).filter((f) => f.endsWith('.js') && f !== 'rooms.js' && !f.endsWith('-data.js') && /getContext\(\s*['"`]webgl/.test(fs.readFileSync(path.join(SRC, f), 'utf8')));
  assert.deepEqual(found.map((f) => f.split(path.sep).join('/')).filter((f) => !(f in READ)), [], 'openContext of rooms.js is the one door');
  assert.deepEqual(Object.keys(READ).filter((f) => !found.includes(f)), [], 'and each that reads one still does');
});

test('on a phone the page never has more than seven, whatever is opened, and the browser never has to take one', () => {
  const browser = browserOf(), { page, show } = pageOn(browser);
  let most = 0;
  for (let round = 0; round < 3; round++) for (const names of VISIT) {
    show(names);
    most = Math.max(most, browser.live.length);
    assert.ok(names.every((who) => !page[who].gl.isLost && page[who].made), `${names} are there`);
  }
  assert.deepEqual([most, browser.taken], [7, []]);
  // (and the page of before)
  const before = browserOf(), opened = {};
  for (let round = 0; round < 3; round++) for (const names of VISIT) for (const who of names) (opened[who] ??= Object.assign(before.canvas().getContext(), { who })).isLost || opened[who].draw();
  assert.ok(before.taken.length >= 5 && Object.values(opened).filter((gl) => gl.isLost).length >= 5, `without it the browser took ${before.taken}, and none came back`);
});

test('the one that goes is the one that was put away longest ago; none that is in sight, and those that are dear to make again last', () => {
  const browser = browserOf(), { rooms, page, show } = pageOn(browser), open = () => rooms.roomsNow().rooms.filter((it) => it.is === 'open').map((it) => it.who).sort();
  show(['surface']); show(['pattern', 'fluid']); show(['pattern', 'clocks fold']); show(['pattern', 'ripples']); show(['pattern', 'clocks shutter']); show(['pattern', 'clocks ball']);
  assert.equal(open().length, 7);
  show(['pattern', 'clocks fold']); show(['pattern', 'draw tiles']);
  assert.deepEqual(open(), ['clocks ball', 'clocks fold', 'clocks shutter', 'draw tiles', 'fluid', 'pattern', 'surface'], 'the Ripples went: the fluid, the Surface and the pattern were used before them, and are dear');
  show(['pattern', 'draw mirrors']);
  assert.ok(!open().includes('clocks shutter') && open().includes('clocks fold'), 'the painter that was asked for again since is not the next');
  // (a painter that only looks whether its context is there, before each picture, has been asked for one)
  rooms.askBack(page['clocks ball'].gl);
  show(['pattern', 'commas']);
  assert.ok(open().includes('clocks ball') && !open().includes('clocks fold'), open().join());
  // (six are in sight at once, and one more is asked for: one that is dear, and out of sight, goes; and when all are in sight, none does)
  const few = browserOf({ keeps: 16 }), small = pageOn(few, { plan: () => roomFor(5) });
  small.show(['pattern', 'clocks fold', 'draw mirrors', 'draw tiles']); small.show(['surface', 'pattern', 'clocks fold', 'draw mirrors', 'draw tiles']);
  small.show(['pattern', 'clocks fold', 'draw mirrors', 'draw tiles', 'draw shutter']);
  assert.ok(small.page.surface.gl.isLost && !small.page.pattern.gl.isLost);
  small.show(['pattern', 'clocks fold', 'draw mirrors', 'draw tiles', 'draw shutter', 'ripples']);
  assert.equal(few.live.length, 6, 'more than it means to have, and none of them blank');
});

test('at rest a room is made free, so that the next press pays for none; and while pictures move none goes but for one that is asked for', () => {
  const browser = browserOf(), { rooms, show } = pageOn(browser), order = [['surface'], ['pattern', 'fluid'], ['pattern', 'clocks fold'], ['pattern', 'ripples'], ['pattern', 'clocks shutter'], ['pattern', 'clocks ball']];
  for (const names of order) show(names);
  browser.run(5000);
  assert.equal(browser.live.length, 7, 'the page has not rested');
  show(['pattern', 'clocks ball'], 3000);
  assert.equal(browser.live.length, 6);
  const { letGo } = rooms.roomsNow().told;
  show(['pattern', 'draw tiles']);
  assert.deepEqual([browser.live.length, rooms.roomsNow().told.letGo], [7, letGo], 'and nothing had to go for that one');
  browser.run(60_000); show(['pattern', 'draw tiles'], 60_000);
  assert.equal(browser.live.length, 6, 'one at a time, and no more than that');
});

test('on a desk none is ever let go of', () => {
  const browser = browserOf({ keeps: 16 }), { rooms, page, show } = pageOn(browser, { plan: () => planRooms('Macintosh') });
  for (let round = 0; round < 2; round++) for (const names of VISIT) show(names, 2000);
  assert.deepEqual([browser.live.length, rooms.roomsNow().told, rooms.hasRoomForAll()], [14, { opened: 14, letGo: 0, taken: 0, back: 0 }, true]);
  assert.ok(Object.values(page).every((p) => p.opened === 1 && p.made === 1), 'each painter was made once');
});

test('a painter with a canvas of its own opens another in the very picture that asks; one whose canvas is the page\'s is given its own back, and hears of it', () => {
  const browser = browserOf(), { page, show } = pageOn(browser), { unfold, 'clocks fold': fold } = page;
  show(['surface', 'unfold']); show(['pattern', 'clocks fold']);
  const was = [unfold.gl, fold.gl, fold.cv];
  for (const names of [['pattern', 'ripples'], ['pattern', 'clocks shutter'], ['pattern', 'clocks ball'], ['pattern', 'draw shutter'], ['pattern', 'draw mirrors'], ['pattern', 'draw tiles']]) show(names);
  assert.deepEqual([was[0].isLost, was[1].isLost, fold.gl, was[2].isRemoved], [true, true, null, true]);
  assert.equal(fold.draw(), true, 'at once');
  assert.ok(fold.gl !== was[1] && fold.opened === 2);
  assert.deepEqual([unfold.draw(), unfold.draw()], [false, false]);
  browser.run(10);
  assert.deepEqual([unfold.draw(), unfold.gl === was[0], unfold.opened, unfold.made], [true, true, 1, 1]);
  // (let go of and asked for in one turn, before the page has heard that it is gone: the browser gives none back until then)
  const { rooms, page: next, show: put } = pageOn(browserOf(), {});
  put(['surface', 'zip']);
  assert.equal(rooms.roomsNow().held, 2); next.zip.isSeen = false;
  assert.equal(next.zip.draw(), true);
});

test('what the browser takes from a picture in sight comes back by itself, and nobody blinks for one that nobody sees', () => {
  const browser = browserOf(), { rooms, page, show } = pageOn(browser), told = [];
  rooms.whenTaken((...a) => told.push(a));
  show(['surface']); show(['pattern', 'clocks fold']); show(['pattern', 'fluid']);
  browser.take(page.fluid.gl); browser.take(page['clocks fold'].gl); browser.take(page.pattern.gl);
  browser.run(0); browser.run(0); browser.run(0);
  assert.ok(!page.fluid.gl.isLost && page.fluid.made === 1 && page.fluid.asked === 2, 'the Jets\' is there again: a picture was asked for as it went, and as it came');
  assert.ok(!page.pattern.gl.isLost);
  assert.equal(page['clocks fold'].gl, null, 'and the Clocks open another when they are put on again');
  assert.deepEqual(told, [['fluid', true, false], ['clocks fold', false, false], ['pattern', true, false]]);
  assert.equal(show(['pattern', 'clocks fold']), undefined);
  // (the Surface, one press away: back before anybody presses, once the page rests)
  browser.take(page.surface.gl); browser.run(3000);
  assert.equal(page.surface.gl.isLost, true, 'not under a picture that moves');
  show(['pattern', 'clocks fold'], 3000);
  assert.deepEqual([page.surface.gl.isLost, page.surface.made], [false, 1]);
  // (and as a card is reset: all of them at once, which is said of each)
  browser.run(10_000); told.length = 0; for (const gl of browser.live.slice()) browser.take(gl);
  browser.run(100);
  assert.ok(told.length >= 3 && told.every(([, , isAll]) => isAll) && !page.pattern.gl.isLost, JSON.stringify(told));
});

test('where the browser gives none back another of the page\'s is let go of and it is asked for anew; a painter with a canvas of its own takes another', () => {
  const browser = browserOf({ givesBack: false }), { page, show } = pageOn(browser);
  show(['surface']); show(['pattern', 'ripples']); show(['pattern', 'clocks fold']);
  browser.take(page['clocks fold'].gl);
  browser.run(1000);
  assert.equal(page['clocks fold'].gl.isLost, true);
  browser.run(1000);
  assert.deepEqual([page['clocks fold'].gl.isLost, page['clocks fold'].opened], [false, 2]);
  browser.take(page.pattern.gl); browser.run(100_000);
  assert.ok(page.pattern.gl.isLost && browser.refused > 3 && browser.refused < 12, `asked for ${browser.refused} times`);
  assert.equal(browser.live.some((gl) => gl.who === 'ripples'), false, 'the Ripples went for it');
  const n = browser.refused; browser.run(100_000);
  assert.equal(browser.refused, n, 'and then the page waits until somebody needs it');
  page.pattern.draw(); browser.run(0);
  assert.equal(browser.refused, n + 1);
});

test('a browser that keeps fewer than was thought is met as it shows: what it took comes back, and from then on it has to take none', () => {
  const browser = browserOf({ keeps: 8 }), { rooms, page, show } = pageOn(browser, { plan: () => planRooms('X11; Linux x86_64') });
  for (const names of VISIT) show(names);
  const { most } = rooms.roomsNow(), taken = browser.taken.length;
  assert.deepEqual([most, rooms.hasRoomForAll()], [7, false]);
  assert.equal(taken, 1, 'the ninth cost one');
  for (let round = 0; round < 3; round++) for (const names of VISIT) { show(names); assert.ok(names.every((who) => !page[who].gl.isLost)); }
  assert.deepEqual([browser.taken.length, browser.live.length], [taken, 7]);
});

test('out of sight the page takes no room from whoever is looked at', (t) => {
  const doc = new EventTarget(), page = swapGlobals({ document: doc });
  t.after(page.restore);
  let isHidden = false;
  const browser = browserOf(), { page: painter, show } = pageOn(browser, { isHidden: () => isHidden });
  show(['surface']); show(['pattern', 'fluid']);
  isHidden = true;
  browser.take(painter.fluid.gl); browser.run(60_000);
  assert.equal(painter.fluid.gl.isLost, true);
  isHidden = false; doc.dispatchEvent(new Event('visibilitychange')); browser.run(0);
  assert.equal(painter.fluid.gl.isLost, false);
});

// (The second reader's, 28 Dec 2026: four of the page side by side in one, in Chrome with room for eight, took one to three contexts a second from one another for as long as they stood there. Until this day the one that lost stayed blank, and all was still)
test('several of the page side by side in one, whose browser counts their contexts together, do not take them from one another for ever', () => {
  // (there is a room for each that is in sight, and none for those that are not: they come to rest)
  const calm = browserOf(), pages = [1, 2, 3].map(() => pageOn(calm));
  for (const { show, stand } of pages) { show(['surface', 'pattern', 'fluid']); show(['pattern', 'fluid']); stand(); }
  calm.run(60_000);
  const settled = calm.taken.length;
  calm.run(600_000);
  assert.deepEqual([calm.taken.length, settled < 12], [settled, true], `${settled} were taken before that`);
  assert.ok(pages.every(({ page }) => !page.pattern.gl.isLost && !page.fluid.gl.isLost), 'and what is in sight is there');
  // (and none for one that is in sight: that one changes hands less and less often, and not at every moment)
  const full = browserOf(), more = [1, 2, 3].map(() => pageOn(full));
  for (const { show, stand } of more) { show(['surface', 'pattern', 'fluid']); stand(); }
  full.run(600_000);
  const n = full.taken.length;
  full.run(600_000);
  assert.ok(n < 120 && full.taken.length - n <= 60, `${n} in the first ten minutes, ${full.taken.length - n} in the next`);
});

test('one that was let go of and is put on again before anybody has heard that it is gone comes back too, though its painter asks for nothing', () => {
  const browser = browserOf(), rooms = createRooms({ plan: () => roomFor(1), rested: () => 0, isHidden: () => false, wait: browser.wait, now: () => browser.now }), heard = [];
  let isOpen = false;
  const zip = rooms.openContext(browser.canvas(), 'zip', {}, { isUsed: () => isOpen, lost: () => heard.push('lost'), back: () => heard.push('back') });
  rooms.openContext(browser.canvas(), 'ripples', {}, { isUsed: () => true });
  assert.equal(zip.isLost, true); isOpen = true;
  browser.run(100);
  assert.deepEqual([zip.isLost, heard], [false, ['lost', 'back']]);
});

test('one that comes back after its painter has opened another is let go of again: nobody would know of it', () => {
  const browser = browserOf(), { rooms, page, show } = pageOn(browser);
  show(['pattern', 'clocks fold']);
  const { gl } = page['clocks fold'], ext = gl.getExtension('WEBGL_lose_context'), { restoreContext } = ext;
  let asked = 0; ext.restoreContext = () => { asked++; browser.wait(restoreContext, 4000); };
  browser.take(gl); browser.run(2000);
  assert.deepEqual([asked, page['clocks fold'].gl === gl, page['clocks fold'].opened], [1, false, 2]);
  browser.run(4000);
  assert.deepEqual([gl.isLost, browser.live.length, rooms.roomsNow().held], [true, 2, 2]);
});

test('and what was taken out of sight is there again before it is needed, once the page is seen', (t) => {
  const doc = new EventTarget(), globals = swapGlobals({ document: doc });
  t.after(globals.restore);
  let isHidden = false;
  const browser = browserOf(), { page, show, stand } = pageOn(browser, { isHidden: () => isHidden });
  show(['surface']); show(['pattern', 'fluid']); stand();
  isHidden = true; browser.take(page.surface.gl); browser.run(60_000);
  assert.equal(page.surface.gl.isLost, true);
  isHidden = false; doc.dispatchEvent(new Event('visibilitychange')); browser.run(3000);
  assert.equal(page.surface.gl.isLost, false);
});

// (Seen in Chrome alone: a 2D canvas that such a canvas is drawn onto gets nothing, for as long as this has the size that it had before the loss)
test('a canvas whose context has come back has had another size for a moment, so that the browser copies its picture again', () => {
  const browser = browserOf(), { page, show } = pageOn(browser);
  show(['pattern']);
  assert.deepEqual(page.pattern.cv.widths, []);
  browser.take(page.pattern.gl); browser.run(100);
  assert.deepEqual([page.pattern.gl.isLost, page.pattern.cv.widths], [false, [301, 300]]);
});

// (The browser section of this file's subject takes each context from under its picture a moment after the page has had it back: it was asked for a second and a half later, and the picture stood empty until then)
test('one that is taken for the first time is asked for at once, also right after it has been put on again', () => {
  const browser = browserOf(), { page, show } = pageOn(browser);
  show(['surface', 'zip']);
  for (const names of [['pattern', 'ripples'], ['pattern', 'clocks shutter'], ['pattern', 'clocks ball'], ['pattern', 'draw shutter'], ['pattern', 'draw mirrors'], ['pattern', 'draw tiles']]) show(names);
  assert.equal(page.zip.gl.isLost, true, 'the page has let go of it');
  show(['surface', 'zip']); assert.equal(page.zip.gl.isLost, false);
  browser.take(page.zip.gl); browser.run(50);
  assert.equal(page.zip.gl.isLost, false);
  // (and once more within a few seconds: somebody else wants it as much)
  browser.take(page.zip.gl); browser.run(1000); assert.equal(page.zip.gl.isLost, true);
  browser.run(1000); assert.equal(page.zip.gl.isLost, false);
});
