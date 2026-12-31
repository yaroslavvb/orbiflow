// page-says.test.js — what the page says where few look: the titles of its keys, what a reader of the screen is told, what the card behind the ⓘ has of an open Unfold, the names in the book; and where the
// keyboard goes. On the whole built page in Node (tools/lib/page-twin/), by addresses, presses and keys as a browser tells of them, over the lists that each of them belongs to. A pass over the page
// on Thu 24 Dec 2026 found words here that were not true, and keys that nobody could reach or see: each stood beside a dozen of its kind that were right.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { CARDS } from '../src/cards-data.js';
import { FAMOUS } from '../src/famous-data.js';
import { parseSignature } from '../src/signature.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-says-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

const rest = (n, ms) => Array.from({ length: n }, () => ({ act: 'rest', ...(ms ? { ms } : {}) })), key = (k) => ({ act: 'key', key: k });
const go = (hash, n = 30) => [{ act: 'address', hash: `#${hash}` }, ...rest(n)], click = (on, n = 6) => [{ act: 'click', on }, ...rest(n)], run = (js, n = 6) => [{ act: 'run', js }, ...rest(n)];
/** A key held down for longer than a hold takes: the whole list of the prints, or of the views. */
const hold = (on) => [{ act: 'pointerdown', on }, rest(3, 400), { act: 'pointerup' }, rest(6)];
/** A question to the page, a function that is run there; what it gives is a line of the walk. */
const ask = (fn, ...a) => ({ act: 'run', js: `return JSON.stringify((${fn})(o${a.map((v) => `, ${JSON.stringify(v)}`).join('')}))` });
/** A walk from an address: what the page answered to each question, in their order. */
async function walk(address, steps, device = 'laptop') {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'what the page says', device, address: address[0] === '?' ? address : `#${address}`, theme: 'dark', steps: [...rest(40), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  const said = lines.filter((l) => l.startsWith('  gives "')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
  assert.equal(said.length, steps.flat(Infinity).filter((s) => s.act === 'run' && s.js.startsWith('return ')).length, `${address}: every question is answered`);
  return said;
}

// ---------------------------------------------------------------------------------------------- the keyboard

/** The rows of choices in sight: where the keyboard stands in each on its chosen line, and where an arrow takes it, and one back. (A list that hangs from its key goes up and down.) */
const ROWS = () => {
  const seen = (e) => !e.closest('[hidden]') && e.getBoundingClientRect().width > 0;
  const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  // (a card that is written anew at a press has its rows in the same order)
  const rows = () => [...document.querySelectorAll('[role=radiogroup], [role=menu]')];
  return rows().map((g, i) => {
    if (!seen(g)) return null;
    const lines = () => [...rows()[i].querySelectorAll('[role=radio], [role=menuitemradio], [role=menuitem]')].filter((b) => seen(b) && !b.disabled), at = () => lines().indexOf(document.activeElement);
    (lines().find((b) => b.getAttribute('aria-checked') === 'true') ?? lines()[0]).focus();
    const from = at(), [on, back] = g.getAttribute('role') === 'menu' ? ['ArrowDown', 'ArrowUp'] : ['ArrowRight', 'ArrowLeft'];
    press(on); const next = at(); press(back);
    return { name: g.getAttribute('aria-label') || document.getElementById(g.getAttribute('aria-labelledby')).textContent, n: lines().length, from, next, back: at() };
  }).filter(Boolean);
};
test('the arrow keys go along every row of choices on the page, the tools and the inks of Draw among them', async () => {
  const [draw, views, prints, allViews, tc, reload, forms] = (await Promise.all([
    walk('k=3333&print=draw', [ask(ROWS)]),
    walk('k=3333&print=quotient', [click('#views-key'), ask(ROWS)]),
    walk('k=3333&print=quotient', [click('#print-pick'), ask(ROWS)]),
    walk('k=3333&print=quotient', [hold('#views-key'), ask(ROWS)]),
    walk('k=442&print=jets', [click('#print-tc', 20), ask(ROWS)]),
    walk('k=3333&print=quotient', [run('o.centre.open()'), ask(ROWS)]),
    walk('k=ooo&print=quotient&tab=surface', [click('#sv-key', 12), ask(ROWS)]),
  ])).flat();
  assert.deepEqual(draw.map((r) => [r.name, r.n]), [['Tool', 6], ['Color', 11]]);
  for (const [name, rows] of Object.entries({ draw, views, prints, allViews, tc, reload, forms })) {
    assert.ok(rows.length >= 1, `${name}: a row of choices is in sight`);
    for (const r of rows) assert.ok(r.from >= 0 && r.next >= 0 && r.next !== r.from && r.back === r.from, `${name}, ${r.name}: ${r.n} choices, from the ${r.from} to the ${r.next} and back to the ${r.back}`);
  }
});
test('along the tools of Draw an arrow chooses, round their ends, and Home and End go to the first and the last; and nothing of it reaches the page', async () => {
  const at = ask((o) => [document.activeElement.dataset.tool ?? document.activeElement.dataset.ink, o.draw().tool, document.querySelector('.draw-inks [aria-checked=true]')?.dataset.ink, o.state().address.split('&')[0]]);
  const chosen = ask(() => { document.querySelector('.draw-tools [aria-checked=true]').focus(); return document.activeElement.dataset.tool; }), ink = ask(() => { document.querySelector('.draw-inks [aria-checked=true]').focus(); return document.activeElement.dataset.ink; });
  const [first, ...said] = await walk('k=3333&print=draw', [chosen, ...['ArrowRight', 'ArrowDown', 'End', 'ArrowRight', 'ArrowLeft', 'Home', 'ArrowRight'].map((k) => [key(k), at]), ink, ...['ArrowRight', 'End', 'ArrowDown', 'ArrowUp'].map((k) => [key(k), at])]);
  assert.equal(first, 'pen');
  assert.deepEqual(said.slice(0, 7).map(([focus]) => focus), ['eraser', 'wheel', 'pulse', 'hand', 'pulse', 'hand', 'pen']);
  assert.deepEqual(said.slice(8).map(([focus]) => focus), ['c1', '#111318', 'c0', '#111318']);
  for (const [focus, tool, color, sig] of said.slice(0, 7)) assert.deepEqual([tool ?? focus, sig], [focus, 'k=3333'], `${color}: the tool is the one that the keyboard is on, and the surface is the same`);
  for (const [focus, , color] of said.slice(8)) assert.equal(color, focus);
});

/** What the Tab key goes to, in the page's order: what shows, is not gray, is not left out of its way, and lies in nothing that is dead. */
const STOPS = () => [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')]
  .filter((e) => e.getBoundingClientRect().width > 0 && !e.closest('[hidden]') && !e.disabled && e.tabIndex >= 0 && ![...document.querySelectorAll('[inert]')].some((x) => x.contains(e)))
  .map((e) => [e.id || e.className, e.closest('#slot-main, .draw-bar, .fps-row') ? 'seen' : 'under']);
test('with the picture alone on the whole screen the Tab key goes to nothing that lies under it, and to all of it again afterwards', async () => {
  const CASES = [['k=3333&print=quotient', 'laptop'], ['k=3333&print=draw', 'laptop'], ['k=3333&print=quotient&tab=surface', 'laptop'], ['k=3333&print=quotient&tab=surface&unf=0.5', 'laptop'], ['k=3333&print=quotient&dec=1', 'laptop'],
    ['k=3333&print=quotient', 'pixel-10'], ['k=3333&print=quotient&dec=1', 'pixel-10'], ['k=3333&print=draw', 'ipad-chrome'], ['k=5&print=quotient', 'laptop-frame']];
  const said = await Promise.all(CASES.map(([address, device]) => walk(address, [ask(STOPS), click('#full-btn'), ask(STOPS), ask(() => [document.documentElement.classList.contains('full'), document.activeElement.id]), click('#full-exit'), ask(STOPS), ask(() => document.activeElement.id)], device)));
  CASES.forEach(([address, device], i) => {
    const [before, alone, [isFull, focus], after, focusAfter] = said[i], under = (stops) => stops.filter(([, where]) => where === 'under').map(([id]) => id);
    assert.ok(isFull && under(before).length >= 5, `${address} on ${device}: ${under(before).length} keys of the page come to lie under the picture`);
    assert.deepEqual(under(alone), [], `${address} on ${device}: what Tab goes to under the picture`);
    assert.ok(focus === 'full-exit' && alone.some(([id]) => id === 'full-exit'), `${address} on ${device}: the way back is among the ${alone.length} that are left`);
    assert.deepEqual([after, focusAfter], [before, 'full-btn'], `${address} on ${device}: afterwards`);
  });
});
test('Zip it up lies over the figure, and the Tab key does not go to it there: by its key and from an address, from Unfold and back to it, on the whole screen; and it does again as soon as the figure is back, however that comes', async () => {
  // (Unfold is the figure itself as it opens: that stays among them. The keyboard goes to the strip as the patch comes, and back to the key that opened it)
  const pictures = ask((o) => [...document.querySelectorAll('canvas[tabindex]')].filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden], [inert]')).map((e) => e.id).concat(o.zip.state().open ? 'zip' : o.unfold.state().open ? 'unf' : '', document.activeElement.id));
  const WAYS = [
    ['k=22f&tab=surface', click('#unf-open', 60), ['zipc', 'zip', 'zip-next'], key('Escape'), ['c3', '', 'unf-open']],
    ['k=3333&print=quotient&tab=surface&zip=1', rest(30), ['zipc', 'zip', 'zip-next'], click('#zip-kind', 60), ['c3', 'unf', '*'], click('#unf-kind', 60), ['zipc', 'zip', '*'], click('#tab-pattern', 20), click('#tab-surface', 40), ['c3', '', '*']],
    ['k=3333&print=quotient&tab=surface&zip=1', click('#full-btn', 10), ['zipc', 'zip', 'full-exit'], key('Escape'), ['zipc', 'zip', 'full-btn'], go('k=22222&print=quotient&tab=surface', 40), ['c3', '', '*']],
  ];
  const said = await Promise.all(WAYS.map(([address, ...steps]) => walk(address, steps.map((s) => (typeof s[0] === 'string' ? [rest(20), pictures] : s)))));
  WAYS.forEach(([address, ...steps], i) => steps.filter((s) => typeof s[0] === 'string').forEach((want, k) => { const at = said[i][k]; assert.deepEqual(want.at(-1) === '*' ? at.slice(0, -1) : at, want.at(-1) === '*' ? want.slice(0, -1) : want, `${address}, the ${k + 1}. look`); }));
});
test('and its patch has the keys + and −, with the keyboard on nothing too: the figure under it stays as large as it was', async () => {
  const zooms = ask((o) => [o.stage.view.zoom, o.zip.state().zoom].map((v) => +v.toFixed(2))), nowhere = run('document.activeElement.blur()', 2);
  assert.deepEqual(await walk('k=3333&print=quotient&tab=surface&zip=1', [rest(20), nowhere, zooms, key('+'), rest(4), zooms, key('-'), key('-'), rest(4), zooms]), [[1, 1], [1, 1.2], [1, 0.83]]);
});
test('a card or a list that is open goes as the picture goes onto the whole screen: Tab finds nothing of it there, and one Escape brings the page back', async () => {
  const OPENS = { 'path-pop': run('o.path.open()', 10), 'centre-pop': run('o.centre.open()', 10), 'tc-pop': click('#print-tc', 20), 'print-menu': click('#print-pick'), 'views-note': click('#views-key'), 'sv-board': click('#sv-key', 12) };
  const up = ask(() => [...document.querySelectorAll('#path-pop, #centre-pop, #tc-pop, #print-menu, #views-note, #sv-board')].filter((e) => !e.hidden).map((e) => e.id)), isFull = ask(() => document.documentElement.classList.contains('full'));
  // (the key pressed by the keyboard, which moves no pointer: a press beside it shuts most of them by itself. And the list of prints takes 180 ms to shut)
  const press = run(`const b = document.getElementById('full-btn'); b.focus(); b.click();`, 16), CASES = Object.keys(OPENS).flatMap((id) => ['laptop', 'pixel-10'].map((device) => [id, device]));
  const said = await Promise.all(CASES.map(([id, device]) => walk({ 'tc-pop': 'k=442&print=jets', 'sv-board': 'k=ooo&print=quotient&tab=surface' }[id] ?? 'k=3333&print=quotient', [OPENS[id], up, press, up, isFull, ask(STOPS), key('Escape'), rest(2), isFull], device)));
  CASES.forEach(([id, device], i) => {
    const [before, alone, full, stops, after] = said[i];
    assert.deepEqual([before, alone, full], [[id], [], true], `${id} on ${device}: what is open before, and under the picture`);
    assert.deepEqual(stops.filter(([, where]) => where === 'under'), [], `${id} on ${device}: what Tab goes to under the picture`);
    assert.equal(after, false, `${id} on ${device}: one Escape`);
  });
});
// (a reader's find of Wed 30 Dec 2026: a link of the picture alone pasted over an open page, and the browser's Back. The picture of before was there again, over the whole window and without the page's keys, and `full=1` had come into its address. "gone back to" is to a page an address like any
// other. What the key in the corner has asked for is no address: it stays as the catalogue goes on to the next surface)
test('an address has the picture alone where it says so, and the page with its keys where it does not, whatever the one before it said; and no address gets the word by itself', async () => {
  const how = ask((o) => [o.state().full, document.querySelector('.ctrl-bar').inert, document.activeElement?.id || '', /(?:^|&)full=1(?:&|$)/.test(o.state().address)]), next = run(`document.body.focus?.(); document.activeElement.blur(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));`, 40);
  const [was, alone] = [[false, false, false], [true, true, true]], CASES = [['k=*642&print=pebbles', 'laptop'], ['k=532&print=quotient&dec=1', 'pixel-10'], ['k=3333&print=quotient&tab=surface', 'laptop']];
  const said = await Promise.all(CASES.map(([address, device]) => walk(address, [how, go('k=442&chart=inverted&print=pebbles&full=1', 12), how, go(address, 12), how, go('k=*532&print=quotient&full', 12), how, go('k=532&print=quotient&full=0', 12), how, go('k=442&print=pebbles&full=1', 12), how, go('532', 12), how,
    click('#full-btn', 10), how, next, how, go(address, 12), how], device)));
  CASES.forEach(([address, device], i) => {
    const got = said[i].map(([full, inert, , word]) => [full, inert, word]);
    assert.deepEqual(got, [was, alone, was, alone, was, alone, was, alone, alone, was], `${address} on ${device}: as it opens; a link of the picture alone, and back; another, and one that says no; another, and a name; the key, the next surface of the catalogue, and an address`);
    // (nobody has pressed anything where an address has done it: the keyboard is not taken to the key, where the next Space would press it)
    for (const k of [2, 4, 6, 9]) assert.notEqual(said[i][k][2], 'full-btn', `${address} on ${device}, ${k}`);
  });
  // (and the word may stand before the #, where it holds for each address after it that says nothing, until one says no or a hand brings the page back)
  const next442 = go('k=442&print=pebbles', 12), [no, hand] = await Promise.all([go('k=632&print=quotient&full=0', 12), click('#full-exit', 10)].map((ends) => walk('?full=1#k=632&print=pebbles', [how, next442, how, ends, how, next442, how, go('k=333&print=pebbles', 12), how])));
  for (const [name, got] of Object.entries({ no, hand })) assert.deepEqual(got.map(([full, inert]) => [full, inert]), [true, true, false, false, false].map((on) => [on, on]), `?full=1, ${name}`);
});
test('on the whole screen what has faded away comes back into sight with a step of the Tab key', async () => {
  const seen = ask(() => document.documentElement.dataset.fullSeen);
  assert.deepEqual(await walk('k=3333&print=quotient', [click('#full-btn'), seen, rest(6, 600), seen, key('Tab'), rest(2), seen]), ['1', '0', '1']);
});
/** Nothing is laid out in Node: the controls are given the box that they have in a laptop's window. */
const beside = run(`document.documentElement.classList.add('bleed'); document.querySelector('main.app').getBoundingClientRect = () => ({ left: 1346, right: 1705, top: 0, bottom: 1082, x: 1346, y: 0, width: 359, height: 1082 });`, 1);
test('the Commas, which a pane of their own draws, go with the middle of the picture: alone on the whole screen, and back beside the controls', async () => {
  // (the other prints with a canvas of their own: test/picture-middle.test.js)
  const where = ask((o) => { const { left, width } = document.querySelector('canvas.pat-gl').style; return [o.paintView().cx, parseFloat(left) + parseFloat(width) / 2]; });
  const said = await walk('k=3333&print=commas', [beside, ['#full-btn', '#full-exit', '#full-btn', '#full-exit'].map((key) => [click(key, 12), where])]);
  assert.deepEqual(said.map(([middle]) => Math.round(middle)), [853, 673, 853, 673]);
  for (const [middle, commas] of said) assert.ok(Math.abs(commas - middle) <= 1, `the middle is at ${middle}, and that of the Commas at ${commas}`);
});
test('the plain plane has the middle of the window, the controls over it, and is plane to its four corners; a rosette stands about its point in the room beside them; by whatever surface the page comes to one', async () => {
  // (his note of Sat 5 Dec 2026, 17:03: "the dot should just be an infinite Euclidean plane, not a circle". The ink of its fluid is whole as far as 2.88 from its middle: src/open-space.js, src/page-load.js)
  const where = ask((o) => { const { cx, W, H, scaleE } = o.paintView(); return [Math.round(cx), +(Math.hypot(Math.max(cx, W - cx), H / 2) / scaleE).toFixed(3)]; });
  const said = await walk('k=3333&print=draw', [beside, run(`window.dispatchEvent(new Event('resize'));`, 4), ['.', '5.', '.', '*7.', '2222', '.'].map((k) => [go(`k=${k}&print=draw`, 14), where])]);
  assert.deepEqual(said.map(([cx]) => cx), [853, 673, 853, 673, 853, 853]);
  assert.deepEqual([0, 2, 5].map((i) => said[i][1]), [2.88, 2.88, 2.88], 'the farthest corner of the window');
});
test('the figure reads the canvas of the Commas in the very frame in which their pane has drawn: from the Pattern, each time, and after another theme, also on a phone, whose picture stands as large and in the same place under both tabs', async () => {
  // (a card's canvas is empty once it has been seen. In WebKit that is so for every canvas, in Chrome for one that is in sight. In Node the picture would have another box under each tab: this is the Pixel 10's,
  //  and a browser tells the pane of no new size there)
  const box = run(`window.ResizeObserver = undefined; for (const id of ['stage2', 'c2', 'p2']) document.getElementById(id).getBoundingClientRect = () => ({ left: 11, right: 432, top: 104, bottom: 525, x: 11, y: 104, width: 421, height: 421 }); window.dispatchEvent(new Event('resize'));`, 12);
  const watch = run(`const pat = document.querySelector('canvas.pat-gl'), gl = pat.getContext('webgl2'), draw = gl.drawArrays, proto = CanvasRenderingContext2D.prototype, lay = proto.drawImage;
    let full = false; window.read = [];
    gl.drawArrays = function (...a) { full = true; return draw.apply(this, a); };
    proto.drawImage = function (from, ...a) { if (from === pat) window.read.push(full); return lay.call(this, from, ...a); };
    const begins = () => { full = false; requestAnimationFrame(begins); }; begins();`, 2);
  const read = ask((o) => { const said = window.read; window.read = []; return [document.getElementById('work').dataset.torus ?? '', said.length > 0, said.every(Boolean), o.paintView().cx]; });
  const said = await walk('k=3333&print=quotient', [box, go('k=3333&print=commas', 40), watch, read, [click('#tab-surface', 40), run(`o.theme('light')`, 30), click('#tab-pattern', 40), click('#tab-surface', 40)].map((step) => [step, read])], 'pixel-10');
  assert.deepEqual(said, [['', false, true, 210.5], ['paint', true, true, 210.5], ['paint', true, true, 210.5], ['', false, true, 210.5], ['paint', true, true, 210.5]]);
});

// ---------------------------------------------------------------------------------------------- the titles and the lines

test('the scissors say why there is nothing to adjust, and say it anew from one surface to the next: one shape only, or no geometry at all', async () => {
  const WAY = ['237', '5', '532', '*5', '632', '23', '*23', '1', 'i', '(12)'], said = await walk('k=3333&tab=surface', [ask(() => { const b = document.getElementById('dec'); return [b.dataset.none, b.title, b.getAttribute('aria-label')]; }),
    ...WAY.map((k) => [go(`k=${k}&tab=surface`, 12), ask((o) => { const b = document.getElementById('dec'); return [b.dataset.none, b.title, b.getAttribute('aria-label'), o.model().kind]; })])]);
  assert.deepEqual(said[0], ['0', 'Cut the surface into pairs of pants', 'Cut the surface into pairs of pants']);
  WAY.forEach((k, i) => {
    const [none, title, label, kind] = said[i + 1], why = kind === 'B' ? 'this surface has no geometry' : 'this surface has one shape only';
    assert.deepEqual([none, title, label], ['1', `No adjustable parameters: ${why}`, `Cut the surface into pairs of pants: no adjustable parameters, ${why}`], `${k}, of the kind ${kind}`);
  });
  assert.ok(said.filter(([, , , kind]) => kind === 'B').length >= 5 && said.filter(([, , , kind]) => 'HES'.includes(kind)).length >= 4);
});
test('under the scissors the line of a surface names what that surface has: 2222 is a sphere with four cone points, and no torus with a handle', async () => {
  const LIST = ['3333', '2222', '22222', 'o33', '22∗', 'oo', '2∗22', 'o', '333*', '22ff', '2∞∞∞'].map((k) => k.replace(/∗/g, '*').replace(/∞/g, 'i')), said = await walk('k=237', LIST.map((k) => [go(`k=${k}&dec=1`, 14), ask(() => document.getElementById('status').textContent)]));
  assert.deepEqual([said[0], said[1]], ['A sphere with 4 cone points', 'A sphere with 4 cone points']);
  LIST.forEach((k, i) => {
    const s = parseSignature(k), has = { handle: s.handles > 0 || k === 'o', torus: k === 'o', funnel: s.funnels > 0, mirror: s.mirrors.length > 0, cusp: s.orders.includes(Infinity) };
    for (const [word, is] of Object.entries(has)) if (!is) assert.doesNotMatch(said[i], new RegExp(`\\b${word}`), `${k}: "${said[i]}"`);
  });
});
test('a rigid surface with a cone point or a cusp inside its mirror is no polygon: the line beside the features and the one in the place of the cards say what it is', async () => {
  const LIST = { '*237': 'mirror polygon', '*iii': 'mirror polygon', '*245': 'mirror polygon', '3*4': 'mirror disc', '4*3': 'mirror disc', 'i*i': 'mirror disc', 'i*3': 'mirror disc' };
  const said = await walk('k=237', Object.keys(LIST).map((k) => [go(`k=${k}&dec=1`, 14), ask(() => [document.getElementById('sub3').textContent, document.getElementById('cards').textContent.trim()])]));
  Object.entries(LIST).forEach(([k, is], i) => assert.deepEqual(said[i], [`Rigid ${is}: nothing to cut`, `No cuts: this ${is} is rigid.`], k));
});
test('the page has one spelling for its own words, that of its "Color": on its keys, in its lists and lines, and for a reader of the screen; and what the Time tab calls an offset is one in all that is said there', async () => {
  // (the stories in the (i) card and in the book have a spelling of their own; a worker and a shader say nothing)
  const { transformSync } = await import('esbuild'), STORIES = /^(?:about-html|cards|cards-data|describe|famous-data|\w+-worker-data)\.js$/, SHADER = /\b(?:vec[234]|uniform|float|gl_\w+)\b/;
  const OTHER = /(?<![-\w#."=])(?:re|un)?(?:colou|neighbou|favou)r\w*(?![-="(])|(?<![-\w#."=])centr(?:e|ing)\w*(?![-="(])|\bcross-cap/gi, found = [];
  const look = (file, words) => { for (const w of words) for (const [is] of w.matchAll(/^tc-/.test(file) ? new RegExp(`${OTHER.source}|\\bdelay(?:s|ed)?\\b`, 'gi') : OTHER)) found.push(`${file}: "${is}" in ${w.slice(0, 120)}`); };
  for (const file of fs.readdirSync(path.join(REPO, 'src')).filter((f) => f.endsWith('.js') && !STORIES.test(f))) {
    const { code } = transformSync(fs.readFileSync(path.join(REPO, 'src', file), 'utf8'), { charset: 'utf8', minifyWhitespace: true, legalComments: 'none' });      // (its comments go)
    look(file, (code.match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? []).filter((w) => / /.test(w) && !SHADER.test(w)));
  }
  const html = fs.readFileSync(path.join(REPO, 'src', 'page.template.html'), 'utf8').replace(/<!--[^]*?-->/g, '');
  look('page.template.html', [...html.matchAll(/(?:aria-label|title|placeholder)="([^"]*)"|>([^<>]+)</g)].map(([, said, text]) => said ?? text));
  assert.deepEqual(found, []);
});
test('Play\'s key says along what the pattern will slide only while that is the page\'s own path, on every geometry', async () => {
  const title = ask(() => document.getElementById('go2').title), ways = '#path-ways .path-way', LIST = { 3333: /along its shortest closed geodesic$/, 632: /along its shortest closed geodesic$/, 532: /about its axis$/, '5.': /about its point$/, o33: /along its shortest closed geodesic$/, '23i': /along its shortest closed geodesic$/ };
  const said = await Promise.all(Object.keys(LIST).map((k) => walk(`k=${k}&print=quotient`, [title, run('o.path.open()', 10), { act: 'click', on: ways, n: 1 }, rest(10), title, ask((o) => o.path.get().dir), run('o.path.close()'), click('#go2', 10), title, run('o.path.set({ dir: null })'), title])));
  Object.entries(LIST).forEach(([k, own], i) => {
    const [first, going, dir, chosen, last] = said[i];
    assert.match(first, own, k); assert.equal(going, 'Stop the pattern', `${k}: ${dir} is chosen, and Play goes`);
    assert.ok(dir !== null && /^Let the \w+ (slide|turn) on$/.test(chosen), `${k}: stopped, with ${dir} chosen: "${chosen}"`);
    assert.equal(last, first, `${k}: the page's own path again`);
  });
});
/** Of each slider in sight that has a number beside it: what a reader is told, and that number. */
const SLIDERS = () => [...document.querySelectorAll('input[type=range]')].filter((e) => !e.closest('[hidden]') && !e.disabled && e.getBoundingClientRect().width > 0)
  .map((e) => [e.getAttribute('aria-label') || e.id, e.getAttribute('aria-valuetext') ?? e.value, (document.querySelector(`output[for="${e.id}"]`) ?? e.parentElement.querySelector('output'))?.textContent ?? null]).filter(([, , shown]) => shown !== null);
test('a slider tells a reader of the screen the number that it shows, also where it goes by a logarithm', async () => {
  const pace = [[0, 1].map((f) => [{ act: 'range', on: '#path-rate', f }, ask(SLIDERS)]), [0.33, 0.5, 1, 4, 8].map((r) => [click(`#path-ticks [data-rate="${r}"]`), ask(SLIDERS)])];
  const list = hold('#print-pick');                                                                                   // (the whole list, with what the print has of its own)
  const said = await Promise.all([
    walk('k=3333&print=quotient', [run('o.path.open()', 10), ask(SLIDERS), pace]),
    walk('k=*642&print=jets', [list, ask(SLIDERS), click('#jet-style-toggle'), ask(SLIDERS)]), walk('k=ooo&print=pants', [list, ask(SLIDERS)]), walk('k=o33&dec=1&print=quotient', [ask(SLIDERS)]),
  ]);
  const names = new Set();
  for (const [name, told, shown] of said.flat(2)) {
    names.add(name);
    const [hears, sees] = [told, shown].map((t) => (t.match(/\d+(\.\d+)?/g) ?? []).map(Number));
    assert.ok(told === shown || (sees.length && sees.every((v) => hears.some((u) => Math.abs(u - v) <= 0.0051))), `${name}: it shows ${shown}, and a reader is told ${told}`);
  }
  assert.ok(names.size >= 8, [...names].join(', '));
  assert.deepEqual(said[0].slice(1).map(([[, told]]) => told), ['¼', '16', '⅓', '½', '1', '4', '8']);
});

// ---------------------------------------------------------------------------------------------- what Unfold has open, on the card behind the (i); and the book

test('while Unfold is open the card behind the ⓘ says what the edges of its tile are, in the words of each kind of surface; and shut, it says nothing of it', async () => {
  // (a question mark on Unfold's strip said so until Sun 27 Dec 2026: his note of Mon 14 Dec, 21:22, "whereas unfolding doesn't need to say anything")
  const CUT = 'Cut open from its front, it is one tile: edges of one colour are one cut.', SEAM = 'Opened along its seams, it is one tile: edges of one colour are one seam.', MIRRORS = 'It is cut nowhere: all of it is one tile, edged by mirrors, in red.';
  const ENDLESS = ' An edge with no colour is cut off: there the surface runs on without end.', FAR = ' ∞ is no point of the tile: toward it the tile narrows to a needle.';
  const LIST = {
    3333: CUT, 442: CUT, 532: CUT, x: CUT, '*22222': MIRRORS, '*532': MIRRORS, '23i': CUT + FAR, '*23i': MIRRORS + FAR, '5.': CUT + ENDLESS, '*5.': MIRRORS + ENDLESS, ii: CUT + ENDLESS, '23f': CUT + ENDLESS,
    ifo: CUT + ENDLESS + FAR, o: SEAM, '**': SEAM, ooxxxxxxx: SEAM,
  };
  const card = ask((o) => { o.about.open(); const said = [...document.querySelectorAll('#about-body .ab-unfolded')].map((x) => x.textContent); o.about.close(); return { said, open: o.unfold.state().open }; });
  await Promise.all([0, 1, 2, 3].map(async (part) => {
    const mine = Object.entries(LIST).filter((_, i) => i % 4 === part), said = await walk('k=237&print=quotient', mine.map(([k]) => [go(`k=${k}&print=quotient&tab=surface&unf=1`, 8), card, run('o.unfold.close()', 2), card]));
    mine.forEach(([k, words], i) => {
      assert.deepEqual(said[2 * i], { said: ['Unfolded' + words], open: true }, k);
      assert.deepEqual(said[2 * i + 1], { said: [], open: false }, `${k}, shut`);
    });
  }));
  // (and where an address has both of them open, as a page has that is loaded again there: the card was written before the tile lay open, and said nothing of it)
  const [both] = await walk('k=23f&print=quotient&tab=surface&unf=0.5&info=1', [rest(8), ask((o) => ({ said: [...document.querySelectorAll('#about-body .ab-unfolded')].map((x) => x.textContent), open: o.unfold.state().open, card: o.about.state().open }))]);
  assert.deepEqual(both, { said: ['Unfolded' + CUT + ENDLESS], open: true, card: true });
});
test('Zip it up says on its ground whose proof it is: it comes up with the patch, and stands there as a step plays', async () => {
  // (his note of Mon 14 Dec 2026, 21:22: "on the black background, it should, it should say something ... Maybe in the background it'll stylishly say that it's Conway's zip proof". Where it stands on his screens:
  // tools/check/unfold/the-zip-proof-says-its-name-on-the-ground-behind-the-patch.mjs)
  const name = ask(() => { const el = document.querySelector('.zip-name'), { opacity } = el.closest('.zip-stage').style; return { says: el.getAttribute('aria-label'), up: !el.closest('[hidden]'), under: el.nextElementSibling.id, seen: opacity === '' ? 1 : Number(opacity), own: el.getAttribute('style') }; });
  const [shut, press, there, step, gone] = await walk('k=532&print=quotient&tab=surface&gk=zip', [name, { act: 'click', on: '#unf-open' }, name, rest(60), name, run('o.zip.play()', 20), name, run('o.zip.close()', 30), name]);
  for (const s of [shut, press, there, step, gone]) assert.deepEqual([s.says, s.under, s.own], ['Conway’s ZIP proof', 'zipc', null]);
  assert.deepEqual([shut, press, there, step, gone].map((s) => s.up), [false, true, true, true, false]);
  assert.deepEqual([press.seen, there.seen, step.seen], [0, 1, 1], 'nothing of it before the patch is there');
});
test('the book tells a reader of the screen the name of every surface that is on its card', async () => {
  const labels = ask(() => [...document.querySelectorAll('#famous-list .famous-tile')].map((b) => [b.dataset.id, b.getAttribute('aria-label')]));
  const said = await walk('k=237&print=quotient', [run('o.famous.open()', 20), FAMOUS.categories.map(({ id }) => [run(`o.famous.go(${JSON.stringify(id)})`, 20), labels])]);
  const told = new Map(said.flat());
  assert.equal(told.size, FAMOUS.entries.length);
  for (const e of FAMOUS.entries) assert.equal(told.get(e.id), `${e.sig}, ${CARDS[e.id].name}${e.id === '237' ? ': on the page now' : ''}`, e.id);
});
