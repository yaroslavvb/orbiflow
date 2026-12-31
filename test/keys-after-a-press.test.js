// keys-after-a-press.test.js — after a press of a hand on any control of the page the keyboard goes on doing what it says. A browser leaves it on the key that was pressed, and until Wed 30 Dec 2026 Space pressed that key once more: the list of the
// prints opened again, the book came back, the whole screen went; and after a slider was drawn no key did anything. His note of Sat 12 Dec 2026, 17:24: "basically, space is there to pause things". With it what else a hand is to find as it was: Escape
// puts the board of the drawings away wherever the keyboard stands, the list of the prints is whole again as its slider is let go, and a pinch is the picture's over whatever lies on it. On the whole built page in Node (tools/lib/page-twin/), over all
// that can be pressed in each of its states: the page is asked for the list. (The rules by themselves: test/page-keyboard.test.js. In Chrome, with a mouse and a finger: tools/check/ui/after-a-click-the-keyboard-goes-on.mjs, and with a trackpad's own pinch: a-pinch-over-a-key-or-a-card-is-the-pictures.mjs beside it.)
import test, { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keys-after-a-press-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

const rest = (n, ms) => Array.from({ length: n }, () => ({ act: 'rest', ...(ms ? { ms } : {}) })), key = (k) => [{ act: 'key', key: k }, ...rest(2)], click = (on, n = 0, wait = 8) => [{ act: 'click', on, n }, ...rest(wait)], run = (js, n = 6) => [{ act: 'run', js }, ...rest(n)];
/** A key held down for longer than a hold takes. */
const hold = (on) => [{ act: 'pointerdown', on }, rest(3, 400), { act: 'pointerup' }, rest(6)];
/** A question to the page, a function that is run there; what it gives is a line of the walk. */
const ask = (fn, ...a) => ({ act: 'run', js: `return JSON.stringify((${fn})(o${a.map((v) => `, ${JSON.stringify(v)}`).join('')}))` });
async function walk(address, steps, device = 'laptop') {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'keys after a press', device, address: `#${address}`, theme: 'dark', brief: true, steps: [...rest(30), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}

const CLOCKS = 'k=632&print=clocks&tab=pattern&dec=0', JETS = 'k=632&print=jets&tab=pattern&dec=0', SURFACE = 'k=oo&print=clocks&tab=surface&dec=0';
/** The states of the page: its address, what opens in it, and where the controls are that this state adds. */
const STATES = {
  'the page as it opens': [CLOCKS, [], '.app'],
  'the short list of prints': [CLOCKS, click('#print-pick'), '#print-menu'],
  'the long one, with the settings of the Jets': [JETS, [hold('#print-pick'), run(`const all = document.getElementById('jet-style-toggle'); if (all.getAttribute('aria-expanded') !== 'true') all.click()`)], '#print-menu'],
  'the long list of views': [CLOCKS, hold('#views-key'), '#views-note'],
  'the short one': [CLOCKS, click('#views-key'), '#views-note'],
  'Time + Color, its first tab': [CLOCKS, [click('#print-tc', 0, 20), click('#tc-tab-color')], '#tc-pop'],
  'its second': [CLOCKS, [click('#print-tc', 0, 20), click('#tc-tab-time')], '#tc-pop'],
  'Play\'s card': [CLOCKS, hold('#go2'), '#path-pop'],
  'the places of the middle key': [CLOCKS, hold('#reset2'), '#centre-pop'],
  'the drawing bar': ['k=632&print=draw&tab=pattern&dec=0', run(`o.drawDo('tool', 'pen'); if (!o.drawDo('items').length) o.drawDo('undo')`), '#draw-bar'],   // (Clear is one of its keys)
  'the scissors': ['k=oo&print=clocks&tab=pattern&dec=1', [], '.bench, .side'],
  'the Surface': [SURFACE, [], '.stage-surface'],
  'the board of drawings': [SURFACE, click('#sv-key', 0, 12), '#sv-board'],
  'Unfold': [SURFACE, click('#unf-open', 0, 20), '.stage-surface'],
  'Zip it up': ['k=22f&print=chain&tab=surface&dec=0', click('#unf-open', 0, 40), '.stage-surface'],
};
/** What can be pressed there, by its name: the page's own list. (Two of one name are told apart by their number.) */
const HERE = (o, root) => [...document.querySelectorAll('button, input:not([type=text]), a[href], summary')].filter((e) => e.closest(root) && !e.closest('[hidden], [inert]') && !e.disabled && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden')
  .map((e, i, all) => { const nameOf = (x) => x.id || `${x.className.split(' ')[0]} ${x.getAttribute('aria-label') || x.title || x.textContent.trim().slice(0, 24)}`, n = all.slice(0, i).filter((x) => nameOf(x) === nameOf(e)).length; e.dataset.key = nameOf(e) + (n ? ` ${n + 1}` : ''); return e.dataset.key; });
const COUNT = () => { window.clicks = []; if (!window.counts) { window.counts = true; document.addEventListener('click', (ev) => window.clicks.push(ev.target.id || ev.target.className || ev.target.localName), true); } return 0; };
/** How the page stands, as far as Space changes anything of it. */
const STANDS = (o) => {
  const s = o.state(), u = o.unfold.state(), z = o.zip.state();
  return { main: s.main, dec: s.dec, held: !!s.printPaused, moves: !document.getElementById('anim-pause').hidden, play: o.play()?.kind === 'go', unf: !!u.open, runs: !!(u.playing || z.busy || z.auto), zip: !!z.open, full: !!s.full, sig: s.sig, print: s.print,
    up: [...document.querySelectorAll('#print-menu, #views-note, #tc-pop, #path-pop, #centre-pop, #sv-board')].filter((e) => !e.hidden).map((e) => e.id).concat([...document.querySelectorAll('dialog')].filter((e) => e.open).map((e) => e.id)).join(), clicks: window.clicks, on: document.activeElement.id || document.activeElement.className || document.activeElement.localName,
    marks: s.marksOn, zoom: s.zoom };
};
/** What is wrong with what Space did, from `a` to `b`; '' where it is as after a press on the picture. */
function wrongIn(a, b) {
  if (b.clicks.length) return `it pressed ${b.clicks.join(', ')}`;
  if (a.unf || a.zip) return a.runs === b.runs && !b.runs ? 'what is open stands still' : '';
  if (a.main === 'surface' && !a.dec) return b.unf || b.zip ? '' : 'nothing opens';
  // (Play's card is Play's own key while it is up: where a path was chosen in it, the first press puts it away and the next one stops Play. page-pops.js, press)
  if (a.play) return b.play && a.up === b.up ? 'Play goes on' : '';
  // (a print that stands still, as the Weave, has nothing to hold)
  if (a.moves && a.held === b.held) return 'the print goes on';
  return a.up === b.up && a.full === b.full && a.sig === b.sig ? '' : `${JSON.stringify(a)} became ${JSON.stringify(b)}`;
}

/** The state once more, whatever a press and Space have made of it: what is up goes, and where the address says something else by then, all goes by another surface and another print and back. */
const again = (address, opens) => [key('Escape'), key('Escape'), run(`o.path.close(); o.path.set({ rate: 1, dir: null }); o.tcCard(false); o.tc(''); o.goOn(false); o.setPrintPaused(false); o.unfold.close(); o.zip.close(); document.activeElement?.blur()`, 1),
  run(`window.home ??= o.state().address; if (o.state().address !== window.home) location.hash = '#k=237&print=quotient&tab=pattern&dec=0'`, 3), run(`if (o.state().address !== window.home) location.hash = ${JSON.stringify(`#${address}`)}`, 8), opens];
/** (So many at the least, where a state that is not there again would go unseen.) */
// (the key of Unfold stands in the stage that is put away as the page opens, and is none of them)
const LEAST = { 'the page as it opens': 11, 'the long one, with the settings of the Jets': 19, 'Time + Color, its first tab': 14, 'its second': 17, 'the drawing bar': 23, 'the scissors': 11, 'the board of drawings': 9 };
/** (What a press leads away from the page with, or shuts: the book and the (i) card have Space themselves.) */
const AWAY = /^(famous-key|info-btn|fps-hide)$/;

/** What G, + and 0 did after it, one after the other, where the pattern is in front: '' where each has done what it says. (Where the picture stands alone on the screen it has no marks to show.) */
const wrongAfter = (b, g, plus, zero) => (b.main !== 'pattern' ? '' : g.marks === b.marks && !b.full ? 'G does nothing' : !(plus.zoom > g.zoom) ? '+ does nothing' : !(zero.zoom < plus.zoom) ? '0 does nothing' : '');

/** Two fingers of a trackpad that part over each thing in sight, as Chrome tells of them, and Safari with `gesture`: [its name, whether the page took it from the browser, which canvases it reached]. */
const PINCH = (o, gesture) => [...document.querySelectorAll('button, input, canvas, .bar, dialog, output, [role=menu], [role=dialog]')].filter((e) => !e.closest('[hidden], [inert]') && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden').map((e) => {
  const got = [], hear = (ev) => { if (ev.target.localName === 'canvas') got.push(ev.target.id); }, r = e.getBoundingClientRect(), at = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  const ev = gesture ? Object.assign(new Event(gesture, at), { isTrusted: true, scale: 1.02, rotation: 0, clientX: at.clientX, clientY: at.clientY }) : Object.assign(new WheelEvent('wheel', { ...at, ctrlKey: true, deltaY: -2 }), { isTrusted: true, wheelDeltaX: 0, wheelDeltaY: 120 });
  window.addEventListener(ev.type, hear, true); e.dispatchEvent(ev); window.removeEventListener(ev.type, hear, true);
  return [e.id || `${String(e.className).split(' ')[0]} ${e.getAttribute('aria-label') || ''}`, ev.defaultPrevented, got.join(), !!e.closest('dialog')];
});
/** What of it went wrong, over all of a state. `front`: the canvas of the picture in front. (Safari's events come of a Mac's trackpad, and of two fingers on the glass of an iPad, which are the browser's over a card.) */
const pinchedWrong = (front, lists) => Object.entries(lists).flatMap(([browser, list]) => list.flatMap(([on, taken, got, covers]) => (!taken ? [`${browser}, a pinch over ${on}: the browser has it`]
  : (covers ? got : !got.split(',').includes(front) && !/^(p2|c2|c3|zipc)$/.test(got)) ? [`${browser}, a pinch over ${on}: it goes to ${got || 'nothing'}`] : [])));

describe('after a press on anything that can be pressed Space pauses what is in front, or goes on with it, and presses nothing again; and G, + and 0 do what they say; and a pinch on a trackpad is the picture\'s in front, over whatever it is made', { concurrency: 4 }, () => {
  Object.entries(STATES).forEach(([name, [address, opens, root]], i) => test(`${name}, by ${i % 2 ? 'a finger' : 'a mouse'}`, async () => {
    const device = i % 2 ? 'ipad-chrome' : 'laptop', [list, chrome, safari] = await walk(address, [opens, again(address, opens), ask(HERE, root), ask(PINCH), rest(4), ask(PINCH, 'gesturechange')], device), mine = list.filter((id) => !AWAY.test(id));
    assert.ok(mine.length >= (LEAST[name] ?? 2), `${mine.length} controls`);
    const said = await walk(address, mine.map((id) => [again(address, opens), ask(HERE, root), { act: i % 2 ? 'tap' : 'click', on: `[data-key="${id}"]` }, rest(12), ask(COUNT), ask(STANDS), key(' '), rest(3), ask(STANDS), key('g'), ask(STANDS), key('+'), rest(3), ask(STANDS), key('0'), rest(5), ask(STANDS)]), device);
    const wrong = mine.flatMap((id, j) => {
      const [there, , a, b, g, plus, zero] = said.slice(7 * j, 7 * j + 7), not = there.includes(id) ? wrongIn(a, b) || wrongAfter(b, g, plus, zero) : 'it is not there again';
      return not ? [`after a press on ${id} (the keyboard on ${a.on}): ${not}`] : [];
    });
    assert.deepEqual(wrong, [], `${wrong.length} of ${mine.length} controls`);
    assert.ok(Math.min(chrome.length, safari.length) > 6, `${chrome.length} and ${safari.length} places`);
    assert.deepEqual(pinchedWrong(/tab=surface/.test(address) ? (name === 'Zip it up' ? 'zipc' : 'c3') : 'c2', { Chrome: chrome, ...(i % 2 ? {} : { Safari: safari }) }), []);
  }));
});

/** What can be seen of the open list of prints: its lines, and what can be pressed or drawn below them. */
const LIST = () => [...document.querySelectorAll('#print-menu .print-opt, #print-rows input, #print-rows button')].filter((e) => !e.closest('[hidden]') && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden').map((e) => e.id || e.dataset.print);
test('the list of the prints makes way for the picture while a hand is on one of its sliders, and is whole again as it lets go, for every slider of every print that has any', async () => {
  const wrong = [];
  for (const [address, device] of [[JETS, 'laptop'], [JETS, 'ipad-chrome'], ['k=oo&print=pants&tab=pattern&dec=0', 'laptop'], ['k=oo&print=pants&tab=pattern&dec=0', 'ipad-chrome']]) {
    const open = [hold('#print-pick'), click('#jet-style-toggle')], [ids] = await walk(address, [open, ask(() => [...document.querySelectorAll('#print-rows input[type=range]')].filter((e) => !e.closest('[hidden]') && e.getBoundingClientRect().width > 0 && !e.disabled).map((e) => e.id))], device);
    assert.ok(ids.length, `${address}: a print with sliders`);
    const ends = ids.flatMap((id) => [[id, 'pointerup'], [id, 'pointercancel']]);
    const said = await walk(address, [open, ends.map(([id, end]) => [ask(LIST), { act: 'pointerdown', on: `#${id}` }, rest(2), ask(LIST), { act: end }, rest(2), ask(LIST)])], device);
    ends.forEach(([id, end], j) => {
      const [whole, held, after] = said.slice(3 * j, 3 * j + 3);
      if (held.length >= whole.length || !held.includes(id)) wrong.push(`${device}, ${id}: ${held.length} of ${whole.length} stay while it is held`);
      if (after.join() !== whole.join()) wrong.push(`${device}, ${id}, ${end}: ${after.length} of ${whole.length} are there again`);
    });
  }
  assert.deepEqual(wrong, []);
});

test('two fingers of a trackpad on a slider of that list: it stays away between two strokes of theirs, and is whole again a moment after the last', async () => {
  // (the fingers are lifted for the next stroke, or gone: nothing tells which. Until later on Wed 30 Dec 2026 the whole list flashed up over the picture between two strokes)
  const STROKE = (o, id) => { const e = document.getElementById(id); for (let i = 0; i < 6; i++) e.dispatchEvent(Object.assign(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: i % 2 ? -9 : -6, deltaY: 0 }), { isTrusted: true, wheelDeltaX: i % 2 ? 27 : 18, wheelDeltaY: 0 })); return [e.value]; };
  const stroke = (id) => [ask(STROKE, id), rest(2)], pause = rest(4, 100), open = hold('#print-pick'), [ids] = await walk(JETS, [open, ask(() => ['nozzle-range', 'visc-range', 'wells-range'].filter((id) => !document.getElementById(id).disabled))]);
  const said = await walk(JETS, [open, ids.map((id) => [ask(LIST), stroke(id), ask(LIST), pause, ask(LIST), stroke(id), pause, ask(LIST), rest(4, 200), ask(LIST)])]), wrong = [];
  ids.forEach((id, j) => {
    const [whole, , held, between, , later, after] = said.slice(7 * j, 7 * j + 7);
    if (held.length >= whole.length || !held.includes(id)) wrong.push(`${id}: ${held.length} of ${whole.length} stay under a stroke`);
    if (between.join() !== held.join() || later.join() !== held.join()) wrong.push(`${id}: ${between.length} and ${later.length} in sight 0.4 s after a stroke, ${held.length} under it`);
    if (after.join() !== whole.join()) wrong.push(`${id}: ${after.length} of ${whole.length} are there again`);
  });
  assert.ok(ids.length > 1, ids.join()); assert.deepEqual(wrong, []);
});

test('Escape puts the board of the drawings away, and what the star tells, wherever the keyboard stands on the Surface', async () => {
  const at = 'k=oo&print=clocks&tab=surface&dec=0&sv=jacobs_ladder', board = run(`o.surfaceViews.open()`), star = run(`document.getElementById('sv-star').click()`), isUp = ask(() => [!document.getElementById('sv-board').hidden, document.getElementById('sv-star').getAttribute('aria-expanded') === 'true']);
  const stands = (o, id) => { const e = [...document.querySelectorAll('button, canvas, input, a[href]')].find((x) => (x.id || x.getAttribute('aria-label')) === id); if (e) e.focus(); else document.activeElement?.blur(); return document.activeElement === (e || document.body); };
  const [all] = await walk(at, [board, ask(() => [...document.querySelectorAll('button, canvas[tabindex], input, a[href]')].filter((e) => !e.closest('dialog, [hidden], [inert]') && !e.disabled && e.tabIndex >= 0 && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden').map((e) => e.id || e.getAttribute('aria-label')))]), places = ['', ...new Set(all)];
  assert.ok(places.includes('c3') && places.length > 12, places.join());
  // (the field that a surface is typed in has Escape for itself: it leaves the field, and the next one is the page's)
  const escape = (id) => (id === 'custom-in' ? [key('Escape'), key('Escape')] : key('Escape'));
  const said = await walk(at, places.map((id) => [board, ask(stands, id), isUp, escape(id), isUp, star, ask(stands, id), isUp, escape(id), isUp])), wrong = [];
  places.forEach((id, j) => {
    const [there, [open], [shut], , [, tells], [, still]] = said.slice(6 * j, 6 * j + 6), name = id || 'nothing';
    // (a press that opened neither has shown nothing)
    if (!there || !open || !tells) wrong.push(`the keyboard on ${name}: there ${there}, the board ${open}, the star ${tells}`);
    if (shut) wrong.push(`the keyboard on ${name}: the board stays`);
    if (still) wrong.push(`the keyboard on ${name}: the star goes on telling`);
  });
  assert.deepEqual(wrong, []);
});

test('a pinch over the book and the (i) card, which lie over all of the page, is nobody\'s, and the page is not magnified; over the picture alone on the screen it is the picture\'s; and two fingers on the glass of an iPad are the browser\'s over a card, as on any page', async () => {
  for (const on of ['#famous-key', '#info-btn', '#full-btn']) {
    const [chrome, safari] = await walk(CLOCKS, [click(on, 0, 20), ask(PINCH), rest(4), ask(PINCH, 'gesturechange')]);
    assert.ok(Math.min(chrome.length, safari.length) > 4, `${on}: ${chrome.length} and ${safari.length} places`);
    assert.deepEqual(pinchedWrong('c2', { Chrome: chrome, Safari: safari }), [], on);
  }
  const [glass] = await walk(CLOCKS, [click('#print-tc', 0, 20), ask(PINCH, 'gesturechange')], 'ipad-chrome'), onCard = glass.filter(([on]) => /tc-/.test(on));
  assert.ok(onCard.length > 6, `${onCard.length} places`); assert.deepEqual(onCard.filter(([, taken]) => taken), []);
  // (and the browser's is a wheel with the key Control held, its own zoom, as Command and + are; and a page that is magnified already, which nothing else would bring back. Over the picture both are the picture's, as ever)
  const [held, magnified] = await walk(CLOCKS, [{ act: 'holdkey', key: 'Control' }, ask(PINCH), { act: 'letkey', key: 'Control' }, run('window.visualViewport.scale = 1.5', 0), ask(PINCH)]);
  for (const [what, list] of [['with the key Control held', held], ['on a page that is magnified', magnified]]) {
    const beside = list.filter(([on]) => !/^(c2|c3|p2|clocks|drawing|tc-over)$/.test(on));
    assert.ok(beside.length > 10 && list.length > beside.length, `${beside.length} of ${list.length} places`); assert.deepEqual(beside.filter(([, taken]) => taken), [], what);
  }
});

/**
 * Two fingers that part from their beginning to their end, as Chrome tells of them or as Safari does, at a place that lies so far (`x`, `y`) along the canvas `front` and down it, over the key that `on` finds; or, `isBare`, over that canvas itself, and where the place lies
 * beside it over its middle. (The place is given, since the page in Node has its keys in no true places.)
 */
const PART = (o, how, front, on, [x, y], isBare) => {
  const canvas = document.querySelector(front), r = canvas.getBoundingClientRect(), [fx, fy] = isBare && !(x > 0 && x < 1 && y > 0 && y < 1) ? [0.5, 0.5] : [x, y], at = { clientX: r.left + fx * r.width, clientY: r.top + fy * r.height };
  const send = (type, more, Kind = Event) => (isBare ? canvas : document.querySelector(on)).dispatchEvent(Object.assign(new Kind(type, { bubbles: true, cancelable: true, ...at, ...more }), { isTrusted: true, ...at, ...more }));
  if (how === 'Chrome') for (let i = 0; i < 8; i++) send('wheel', { ctrlKey: true, deltaY: -4, wheelDeltaX: 0, wheelDeltaY: 120 }, WheelEvent);
  else { send('gesturestart', { scale: 1, rotation: 0 }); for (let i = 1; i <= 8; i++) send('gesturechange', { scale: 1 + 0.05 * i, rotation: 0 }); send('gestureend', { scale: 1.4, rotation: 0 }); }
  return 0;
};
/** How near each of the pictures is, and all that the address says of where they stand. */
const STANDS_AT = (o) => [o.state().zoom, o.stage.view.zoom, o.zip.state().zoom ?? 0].map((z) => +(+z).toFixed(4)).concat(o.state().address);
test('a whole pinch over a key is the one that the picture under it would have had, and beside the picture the one over its middle: as near, about the same place, as Chrome tells of two fingers and as Safari does; under the scissors, at the end of Unfold, where the Pattern stands in the Surface\'s pane, and over the patch of Zip it up', async () => {
  const CUT = ['k=oo&print=clocks&tab=pattern&dec=1', [], '#c2', 0, '#startover'];
  // (the canvas that has the hand there, which of the three numbers is its own, a key, and the place)
  const OVER = { 'the scissors, beside the pane': [...CUT, [0.5, -0.05]], 'the scissors, a key on the picture': [...CUT, [0.7, 0.4]], 'the end of Unfold': ['k=o&print=clocks&tab=surface&dec=0', [run('o.unfold.open()', 40), run('o.unfold.to(1)', 30)], '#c2', 0, '#unf-next', [0.3, 0.8]], 'Zip it up': ['k=o&print=clocks&tab=surface&dec=0', run('o.zip.open()', 50), '#zipc', 2, '#tab-surface', [1.1, 0.1]] };
  await Promise.all(Object.entries(OVER).map(async ([name, [address, opens, front, i, on, place]]) => {
    const said = await walk(address, ['Chrome', 'Safari'].flatMap((how) => [true, false].map((isBare) => [again(address, opens), ask(STANDS_AT), ask(PART, how, front, on, place, isBare), rest(60), ask(STANDS_AT)])));
    ['Chrome', 'Safari'].forEach((how, j) => {
      const [from, , picture, anew, , key] = said.slice(6 * j, 6 * j + 6), what = `${name}, ${how}`;
      assert.deepEqual(anew, from, `${what}: the same view again`); assert.ok(picture[i] > 1.3 * from[i], `${what}: over the picture from ${from[i]} to ${picture[i]}`);
      if (i === 0) assert.equal(/&(v|pan)=/.test(picture[3]), place[1] > 0, `${what}: about its middle, or about the place on it: ${picture[3]}`);
      assert.deepEqual(key, picture, `${what}: over ${on}`);
    });
  }));
});

test('and beside the picture a pinch brings the closed shape, and the patch, nearer about its own middle: not about that of its canvas, which goes on beneath the controls', async () => {
  // (the page in Node has the controls under the picture: here they stand over the right of it, as in a wide window)
  const CONTROLS = run(`const c = document.getElementById('c3').getBoundingClientRect(), box = { left: c.right - 400, right: c.right, top: c.top, bottom: c.bottom, width: 400, height: c.height, x: c.right - 400, y: c.top }; document.documentElement.classList.add('bleed'); document.querySelector('main.app').getBoundingClientRect = () => box; window.dispatchEvent(new Event('resize'));`, 20);
  const SEEN = (o) => { const { zoom, x, y } = o.stage.view, zip = o.zip.state(); return { shift: o.stage.camera().shiftX, zoom: zip.open ? zip.zoom : zoom, aside: zip.open ? zip.lean ?? [0, 0] : [x, y] }; };
  for (const [name, front, opens] of [['the closed shape', '#c3', []], ['the patch', '#zipc', run('o.zip.open()', 50)]]) for (const how of ['Chrome', 'Safari']) {
    const [was, , is] = await walk('k=oo&print=clocks&tab=surface&dec=0', [CONTROLS, opens, ask(SEEN), ask(PART, how, front, '#tab-surface', [1.1, 0.1], false), rest(60), ask(SEEN)]);
    assert.ok(was.shift < -0.1 && is.zoom > 1.3 * was.zoom && Math.hypot(...is.aside) < 1e-3, `${name}, ${how}: from ${JSON.stringify(was)} to ${JSON.stringify(is)}`);
  }
});

test('Home and End go along the list that is up, and the picture stays as near as it is: 0 and Home are its own where no list has the keyboard', async () => {
  const AT = (o, line) => { const all = [...document.querySelectorAll(line)].filter((e) => !e.hidden && e.dataset.away !== '1'); return [all.indexOf(document.activeElement), all.length, o.state().zoom]; };
  for (const [opens, line] of [[hold('#print-pick'), '#print-menu .print-opt'], [hold('#reset2'), '#centre-pop .centre-opt']]) {
    const [end, home] = await walk(CLOCKS, [run('document.activeElement?.blur()', 1), key('+'), rest(30), opens, key('End'), rest(30), ask(AT, line), key('Home'), rest(30), ask(AT, line)]);
    assert.ok(end[1] > 2 && end[2] > 1.1, `${line}: ${end[1]} lines, and the picture at ${end[2]}`); assert.deepEqual([end[0], home[0], home[2]], [end[1] - 1, 0, end[2]], line);
  }
});
