// address-page.test.js — what a hand has chosen, and the page opened again at its own address, or at one that somebody typed: the whole built page in Node (tools/lib/page-twin/), so that each line that writes a word of the
// address and each that reads one is the page's own. (The words by themselves: chosen-address.test.js and its neighbours, page-url.test.js.) DESIGN_PRINCIPLES.md, 5: every piece of state is in the address, and a reload brings it back.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { EQUATIONS, shapeOf } from '../src/fields.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'address-page-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

// ---- what is asked of the page: written here, and run there
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js: `${js}; return '';` }), press = (on, n = 0) => [{ act: 'click', on, n }, ...rest(6)];
/** The words in the browser's bar, and what the page says of itself. */
const SAYS = { act: 'run', js: `const s = o.state(), says = document.getElementById('custom-pop'); return JSON.stringify({ bar: decodeURIComponent(location.hash), sig: s.sig, print: s.print, chart: s.chart, zoom: s.zoom, tab: s.main, dec: s.dec, sel: s.sel, dark: s.dark, address: String(s.address).replace(/^[^#]*#/, ''), field: document.getElementById('custom-in').value, says: says.hidden ? '' : says.textContent, session: Object.fromEntries(Array.from({ length: sessionStorage.length }, (_, i) => [sessionStorage.key(i), sessionStorage.getItem(sessionStorage.key(i))])) });` };
/** Another address typed over the page's own, and the time that the page takes to answer. */
const type = (hash) => [{ act: 'address', hash }, ...rest(50)];
/** Two pages at a time: each takes some 200 MB, and with all of them open at once this file took 3 GB, for which a busy machine ends it. */
let pages = 0;
const waiting = [];
async function inTurn(play) {
  if (pages >= 2) await new Promise((go) => waiting.push(go)); else pages++;
  try { return await play(); } finally { if (waiting.length) waiting.shift()(); else pages--; }
}
/** The page opened at an address (its # with it), and what it says at each SAYS of the steps. kept: { local, session }, what the browser has of its earlier visits. */
async function walk(address, ...steps) { return visit({ address }, ...steps); }
async function visit({ address, kept }, ...steps) {
  const { lines, fell } = await inTurn(() => playApart({ file: builtPage(), walk: { id: 'an address', device: 'laptop', address, kept, theme: 'dark', brief: true, steps: [...rest(40), ...steps.flat(Infinity)] } }));
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
/** The page loaded again in its tab, at the words that are in its bar. */
const again = (s, ...steps) => visit({ address: s.bar, kept: { local: {}, session: s.session } }, SAYS, ...steps);

test('two taps on the figure bring it nearer about the place that was tapped, and the page that its address opens has it so; the next surface of the book and another drawing of this one are as near, and stand where a hand had put it', async () => {
  // (the zoom of two fingers is about the middle, and the next surface stood there. What the taps shift was about a place of the one that they were on: kept, it took the figure of 332's neighbours out of the pane)
  const EYE = { act: 'run', js: `const { zoom, x, y } = o.stage.view, [px, py] = o.stage.place(); return JSON.stringify({ sig: o.state().sig, zoom, x, y, px, py, bar: decodeURIComponent(location.hash), front: o.surfaceViews.state().front })` };
  const taps = (x, y) => [0, 1].flatMap(() => [{ act: 'down', x, y, type: 'mouse' }, { act: 'rest' }, { act: 'up', x, y, type: 'mouse' }, ...rest(4)]), near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const put of ['', '&put=0.2_-0.1']) {
    const [was, one, next, drawn] = await walk(`#k=ooo&tab=surface&print=quotient${put}`, EYE, taps(0.6, 0.42), rest(40), EYE, run('o.famous.walk(1)'), rest(50), EYE, type('k=oo&tab=surface&print=quotient'), run(`o.stage.view = { ...o.stage.view, x: ${put ? 0.2 : 0}, y: ${put ? -0.1 : 0} }`), taps(0.6, 0.42), rest(40), run('o.surfaceViews.set(o.surfaceViews.list().at(-1))'), rest(50), EYE);
    assert.ok(Math.abs(one.zoom - 2) < 1e-9 && near(one, was) > 0.05 && one.px === was.px && one.py === was.py, `${put}: ${JSON.stringify(one)}`); assert.match(one.bar, /&put=(?:-?[\d.]+_){4}[\d.]+(?:&|$)/);
    const [back] = await walk(one.bar, EYE); assert.ok(Math.abs(back.zoom - 2) < 1e-9 && near(back, one) < 2e-3 && Math.hypot(back.px - one.px, back.py - one.py) < 2e-3, `${one.bar} opens ${JSON.stringify(back)}, for ${JSON.stringify(one)}`);
    assert.ok(next.sig !== one.sig && Math.abs(next.zoom - 2) < 1e-9 && near(next, was) < 1e-9, `the next one: ${JSON.stringify(next)}`);
    assert.ok(drawn.sig === 'oo' && drawn.front && Math.abs(drawn.zoom - 2) < 1e-9 && near(drawn, was) < 1e-9, `another drawing: ${JSON.stringify(drawn)}`);
  }
});

test('what is chosen in the row of features is chosen after a reload, with the scissors on: a corner of a mirror, a mirror, the ends of a tube, whatever has no letter of its own', async () => {
  // (∗642 and its like open with the scissors off, and their key is off: a hand comes there from another surface, with them on)
  const ROWS = [['*2223', 0, 2], ['*642', 0], ['*532', 1], ['*2222', 3], ['3*4', 1], ['**', 1], ['ff', 0], ['*5.', 0], ['*33x', 1, 2], ['3333', 1, 3]];
  const chosen = await walk('#k=3333&print=weave', ROWS.map(([sig, ...at]) => [type(`k=${sig}&print=chain`), run('o.setDecompose(true)'), rest(10), at.map((n) => press('#feats .feat', n)), rest(20), SAYS]));
  await Promise.all(ROWS.map(async ([sig, ...at], i) => {
    const s = chosen[i];
    assert.ok(s.bar.startsWith(`#k=${sig}&`), `${sig}: ${s.bar}`); assert.equal(s.sel.length, at.length, `${sig}: ${s.sel}`);
    assert.equal(s.bar, `#${s.address}`, sig);
    const [back] = await again(s, rest(2));
    assert.deepEqual([back.sel, back.dec, back.bar], [s.sel, true, s.bar], `${sig}: the page that ${s.bar} opens`);
  }));
});

test('an address that names no surface, or none that can be read, changes nothing of the page it is typed over: its own words go back into the bar, and what was typed for a surface is said to be wrong', async () => {
  // (it stayed in the bar and put the picture back to the disc, and the page that was loaded again opened ∗642 in the Jets: Fri 25 Dec 2026)
  const HERE = '#k=3333&print=weave&chart=klein&z=1.5', as = (s) => [s.sig, s.print, s.chart, s.zoom, s.dec], shown = (name) => name.replace(/\*/g, '∗');
  /** What is typed, and the name in it that cannot be read: the field has that, with what is wrong with it. */
  const WRONG = [['k=33x3y', '33x3y'], ['k='], ['nonsense'], ['z=2'], ['print=chain'], [''], ['chart=zzz'], ['screen=60'], ['k=1*1&print=jets', '1*1'], ['K=33x3y', '33x3y'],
    // (and with no k= before it)
    ['33x3y', '33x3y'], ['*53q2', '*53q2'], ['%2A53q2&print=jets', '*53q2'], ['(3,3,3,3)', '(3,3,3,3)'], ['11', '11'], ['o3q', 'o3q'], ['s53q2', 's53q2'],
    // (another page's anchors, with a number or without one)
    ['comments'], ['comment-12'], ['requests'], ['req-n-1212-164957'], ['section-2'], ['v3']];
  const [was, ...said] = await walk(HERE, SAYS, WRONG.map(([words]) => [type(words), SAYS])), back = async (s, words) => { const [there] = await again(s); assert.deepEqual(as(there), as(s), `#${words}, loaded again`); };
  assert.match(was.bar, /^#k=3333&/);
  WRONG.forEach(([words, name], i) => {
    const s = said[i];
    assert.deepEqual(as(s), as(was), `#${words}`);
    assert.deepEqual([s.bar, s.address], [was.bar, was.bar.slice(1)], `#${words}: the page's own address is in the bar`);
    // (what was said of the one before stays until something is said of the next, or a surface is opened)
    const last = WRONG.slice(0, i + 1).findLast(([, n]) => n)?.[1];
    assert.deepEqual([s.field, !!s.says], [last ? shown(last) : was.field, !!last], `#${words}: the field says ${s.says}`);
    if (!name && i) assert.deepEqual([s.field, s.says], [said[i - 1].field, said[i - 1].says], `#${words}: nothing is said`);
  });
  await back(said.at(-1), WRONG.at(-1)[0]);
  // (a word that is one of the page's own is taken, and the rest of its address stands beside it)
  const [band, disc, debug] = await walk(HERE, type('chart=band'), SAYS, type('k=1*1&print=jets&chart=disc'), SAYS, type('debug=1'), SAYS);
  assert.deepEqual([as(band), band.bar], [['3333', 'weave', 'band', 1.5, false], `#${band.address}`]); assert.deepEqual([as(disc), disc.bar, disc.field, !!disc.says], [['3333', 'weave', 'disc', 1.5, false], `#${disc.address}`, '1∗1', true]);
  assert.deepEqual([as(debug), debug.bar], [as(disc), `#${debug.address}`]); assert.match(debug.bar, /&debug=1$/);
  await back(debug, 'chart=band and debug=1');
  // a name with no k= before it is that of a surface too, alone or with other words behind it: over a page, and in one of its own
  const NAMES = [['*532', '*532', 'weave'], ['532&print=chain', '532', 'chain'], ['%2A642', '*642', 'chain'], ['K=2223', '2223', 'chain']], opens = (s, [words, sig, print]) => assert.deepEqual([s.sig, s.print, s.field, s.says, s.bar], [sig, print, shown(sig), '', `#${s.address}`], `#${words}`);
  (await walk(HERE, NAMES.map(([words]) => [type(words), SAYS]))).forEach((s, i) => opens(s, NAMES[i]));
  // a surface that can be read opens, whatever else is wrong beside it, over a page and in one of its own; and so says a page that opens at a name that cannot be read
  const [[own], [first, then], [bare, over]] = await Promise.all([walk('#532&print=chain', SAYS), walk('#*53q2', SAYS, type('k=532'), SAYS), walk('#k=*642&p=zz-1-2&print=chain', SAYS, type('k=2222&e=0'), SAYS)]);
  opens(own, NAMES[1]);
  assert.deepEqual([first.sig, first.field, !!first.says, then.field, then.says], ['*642', '∗53q2', true, '532', '']);
  assert.deepEqual([bare.sig, bare.print, over.sig], ['*642', 'chain', '2222']);
});

test('the first key of a reload, a click outside the page and a tab that is put away have the address of what is on the screen written, whatever moves the Pattern', async () => {
  // (only what waited to be written was, and the Pattern says that it has changed once its motion has ended: a reload went back to where Play, a flick or a drag had begun. Fri 25 Dec 2026)
  const drag = (n, type = 'mouse') => [{ act: 'down', x: 0.42, y: 0.5, type }, ...Array.from({ length: n }, (_, i) => ({ act: 'move', x: 0.42 + 0.02 * (i + 1), y: 0.5 + 0.004 * (i + 1), type }))];
  const wheel = (more) => Array.from({ length: 9 }, () => ({ act: 'wheel', x: 0.5, y: 0.45, ...more }));
  const MOVES = { 'a flick': [drag(6), { act: 'up', x: 0.54, y: 0.524, type: 'mouse' }, rest(3)], 'a drag in hand': [drag(7), rest(3)], 'two fingers that slide': wheel({ dx: 14, dy: 6 }), 'a pinch': wheel({ dx: 0, dy: -8, pinch: true }), Play: [{ act: 'click', on: '#go2' }, rest(50)] };
  /** What comes to the page from the browser, and in the same turn the bar and what the page says of the screen. */
  const ends = (js) => ({ act: 'run', js: `const was = location.hash; ${js}; return JSON.stringify({ was: decodeURIComponent(was), bar: decodeURIComponent(location.hash), address: '#' + String(o.state().address).replace(/^[^#]*#/, '') });` });
  const KEYS = [['Meta', "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', metaKey: true }))"], ['a click outside', "window.dispatchEvent(new Event('blur'))"], ['put away', "document.hidden = true; document.visibilityState = 'hidden'; document.dispatchEvent(new Event('visibilitychange'))"]];
  const comesBack = run("Object.assign(document, { hidden: false, visibilityState: 'visible' }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus'))"), HELD = ends("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true, repeat: true }))");
  await Promise.all(['3333', '632', '532'].map(async (sig) => {
    const said = await walk(`#k=${sig}&print=chain`, Object.entries(MOVES).map(([name, moves]) => [moves, name === 'Play' ? HELD : [], KEYS.map(([, js]) => [ends(js), name === 'Play' ? rest(20) : rest(1)]), name === 'a drag in hand' ? { act: 'up', x: 0.56, y: 0.528, type: 'mouse' } : [], comesBack, rest(60)]));
    assert.equal(said.length, 5 * KEYS.length + 1);
    // (a key that is held says it once: each writing is paid for by the motion)
    const [held] = said.splice(4 * KEYS.length, 1); assert.equal(held.bar, held.was, `${sig}: a key held down`);
    said.forEach((s, i) => assert.equal(s.bar, s.address, `${sig}, ${Object.keys(MOVES)[Math.floor(i / KEYS.length)]}, ${KEYS[i % KEYS.length][0]}`));
    Object.keys(MOVES).forEach((name, i) => { const s = said[i * KEYS.length]; assert.notEqual(s.bar, s.was, `${sig}, ${name}: it had changed, or nothing is tried here`); });
  }));
});

test('the theme that an address asks for after its # is that of the page loaded again, whatever has been chosen since; and one that is typed is taken', async () => {
  // (the first change of the address dropped the word, and typed over an open page it did nothing: Fri 25 Dec 2026)
  const opened = walk('#k=642&theme=light', SAYS, run("o.setPrint('weave')"), rest(20), SAYS), typed = walk('#k=642&print=chain', SAYS, type('k=632&print=weave&theme=light'), SAYS, type('theme=dark'), SAYS);
  for (const [first, then, ...more] of await Promise.all([opened, typed])) {
    assert.deepEqual([then.dark, then.print], [false, 'weave']);
    assert.match(then.bar, /&theme=light$/);
    const [back] = await again(then);
    assert.deepEqual([back.dark, back.bar], [false, then.bar]);
    if (!more.length) { assert.equal(first.dark, false); continue; }
    assert.equal(first.dark, true); assert.doesNotMatch(first.bar, /theme/, 'and where nobody asked there is no word of it');
    assert.deepEqual([more[0].dark, more[0].sig, more[0].print], [true, '632', 'weave'], 'typed by itself it changes the theme alone');
  }
});

test('a print that nobody has chosen is still nobody\'s choice once the page has been loaded again: the 3D view opens in the Quotient and the scissors in the Pebbles, and what was chosen stays', async () => {
  // (a reload took the page's own Jets for a choice: his asks of 14 Dec, 10:03, and 20 Dec, 11:21, held until a tab was loaded again. Found Fri 25 Dec 2026)
  const typed = (sig) => [{ act: 'write', on: '#custom-in', text: sig, end: 'Enter' }, ...rest(40)], surface = press('#tab-surface'), scissors = press('#dec'), prints = (list) => list.map((s) => s.print);
  await Promise.all(['3333', '2222'].map(async (sig, i) => {
    const [own, ...straight] = await walk('', typed(sig), SAYS, surface, SAYS, scissors, SAYS, scissors, SAYS);
    assert.equal(own.print, 'jets'); assert.deepEqual(prints(straight), ['quotient', 'pebbles', 'pebbles'], sig);
    assert.match(own.bar, /&print=jets$/, 'the address has no word more for it');
    // at each step a page that is loaded again shows what it showed, and goes on as it would have
    const [after, ...then] = await again(own, surface, SAYS, scissors, SAYS), [in3d, cut] = await again(straight[0], scissors, SAYS), [away] = await again(straight[2]);
    assert.deepEqual([prints([after, ...then]), prints([in3d, cut]), prints([away])], [['jets', 'quotient', 'pebbles'], ['quotient', 'pebbles'], ['pebbles']], sig);
    assert.deepEqual([after.bar, in3d.bar, away.bar], [own.bar, straight[0].bar, straight[2].bar], sig);
    // a link that names the Jets means them, wherever it was made; and so does he who takes them from the list, though the address says the same words then
    if (i) return;
    const tab = { local: {}, session: own.session }, [, link] = await visit({ address: own.bar }, SAYS, surface, SAYS), [other] = await visit({ address: own.bar, kept: tab }, type('k=33333&print=jets'), surface, SAYS), [chosen] = await visit({ address: own.bar, kept: tab }, run("o.setPrint('jets')"), rest(5), SAYS), [, kept] = await again(chosen, surface, SAYS);
    assert.equal(chosen.bar, own.bar);
    assert.deepEqual([other.sig, ...prints([link, other, kept])], ['33333', 'jets', 'jets', 'jets'], sig);
    // while Play goes on each word of the browser's has another address written. As the page is left it writes one more, which the browser that loads it again does not look at: it opens the one before. And one that was put away and thrown
    // away opens the last. (The tab remembered the last alone, and in Chrome a reload in the middle of any motion took the Jets for a choice again: the evening of the same day)
    const told = (js) => run(`window.dispatchEvent(${js})`), hides = run("Object.assign(document, { hidden: true, visibilityState: 'hidden' }); document.dispatchEvent(new Event('visibilitychange'))");
    const [key, left] = await visit({ address: own.bar, kept: tab }, press('#go2'), rest(40), told("new KeyboardEvent('keydown', { key: 'Meta', metaKey: true })"), SAYS, rest(3), told("new Event('blur')"), rest(3), told("new Event('pagehide')"), hides, SAYS);
    assert.notEqual(left.bar, key.bar, 'it went on');
    for (const at of [key.bar, left.bar]) { const [, in3] = await visit({ address: at, kept: { local: {}, session: left.session } }, SAYS, surface, SAYS); assert.equal(in3.print, 'quotient', at); }
  }));
  // and the one that he chose comes back with the next surface that has it, though a reload came between: a rosette has no Quotient, and shows the Jets
  const [rosette, next] = await walk('#k=3333&print=chain', run("o.setPrint('quotient')"), rest(5), typed('5.'), SAYS, typed('3333'), SAYS), [, after] = await again(rosette, typed('3333'), SAYS);
  assert.deepEqual(prints([rosette, next, after]), ['jets', 'quotient', 'quotient']);
});

// The Commas, which old links alone open, are drawn on the disc by a pane of their own in two tones, by night as by day. That pane knows no zoom past 16, and there the page lays the print: in the features' colours on its own ground, so that
// the whole picture went from teal to black at one stroke. (Found Sat 26 Dec 2026, Hub #570. The first cure lost the tones again where the page was loaded anew at the words in its bar, for it asked for the pane's tile by the view that those have
// in seven digits; and it left the names over them, and the figure, as they had not been before.)
test('past 16 times the Commas keep the two tones of their own pane, by hand, by a link and loaded again, on the figure too, and have their pane back on the way out; where they have none they have their own colours at every zoom', async () => {
  const hear = run('const lay = o.disc.draw; o.disc.draw = (q) => { window.__laid = q; return lay(q); }'), says = { act: 'run', js: "const s = o.state(), q = window.__laid; return JSON.stringify({ zoom: s.zoom, pane: s.pane, over: !!q.over, ground: q.ground ?? '', dark: !!q.dark, inks: [...new Set(q.colors)], names: q.nameLook ?? { dark: q.dark, colors: q.colors }, bar: decodeURIComponent(location.hash), session: {} })" };
  const to = (zooms) => zooms.map((z) => [run(`o.setZoom(${z})`), rest(6), says]), at = (hash, zooms) => walk(hash, hear, to(zooms)), seen = ({ over, ground, dark, inks }) => ({ over, ground, dark, inks }), two = { over: false, ground: '#9ad5cc', dark: false, inks: ['#4fa397'] }, own = (s) => s.ground === '' && s.dark && s.inks.length > 1;
  // (by the keys, which zoom about the middle of the window: that of ∗642 had no view any more once it was loaded again. And with no pane: another chart, a cusp, seven handles, and five that open there)
  const [hand, other, link, half, seven, cusp, five] = await Promise.all([at('#k=3333&print=commas', [12, 17, 40, 12]), at('#k=*642&print=commas&dec=1', [12, 40]), at('#k=3333&print=commas&z=40', [41]), at('#k=3333&print=commas&chart=uhp', [12, 40]), at('#k=ooooooo&print=commas', [12, 40]), at('#k=23i&print=commas', [12, 40]), at('#k=ooooo&print=commas&z=40', [41])]);
  assert.deepEqual(hand.map((s) => s.pane), [true, false, false, true], 'the pane goes at 16 and is back on the way out');
  const back = await Promise.all([hand[2], other[1]].map((s) => visit({ address: s.bar }, hear, to([41, 12]), run('o.setZoom(22)'), rest(6), press('#tab-surface'), rest(20), says)));
  for (const s of [hand[1], hand[2], other[1], link[0], ...back.flatMap(([in41, , figure]) => [in41, figure])]) assert.deepEqual(seen(s), two, `at ${s.zoom} times, ${s.bar}`);
  for (const [, out] of back) assert.ok(out.pane && own(out) && out.over, `loaded again and zoomed out to 12: ${JSON.stringify(out)}`);
  assert.ok(own(hand[0]) && own(hand[3]) && hand[0].over, 'what the page lays over the pane is as it was');
  // (and so are the names over it: in the features' colours, on the page's own plate)
  assert.deepEqual([hand[1].names, other[1].names], [hand[0].names, other[0].names]); assert.ok(other[0].names.dark && new Set(other[0].names.colors).size > 1);
  for (const s of [...half, ...seven, ...cusp, ...five]) assert.ok(own(s) && !s.pane, `with no pane, at ${s.zoom} times: ${JSON.stringify(s)}`);
});

// His note of Mon 14 Dec 2026, 15:51, at ×f: "a best view would be a conformal bend, the point-caress strip. So build this visualizer or viewer and make it wire it up where it's default for appropriate OrbiFolds, like the XF." (Which
// surfaces those are: chart.test.js.) The view that he chose stays (principle 5), and so does the picture that a link was made of: until Sun 27 Dec 2026 a tube opened in the disc, and its links named no view for that.
const typed = (sig) => [{ act: 'write', on: '#custom-in', text: sig, end: 'Enter' }, ...rest(20)], inView = (said) => said.map((s) => `${s.sig} ${s.chart}`), chartWord = (s) => /&chart=(\w+)/.exec(s.bar)?.[1] ?? '', inChain = [run("o.setPrint('chain')"), ...rest(5)];
test('n-1214-155117: a tube opens on the band, by its name alone, typed and from the catalogue, and says so in its address; the next surface opens in its own view', async () => {
  const fromBook = (id) => [run("o.famous.open(); o.famous.go('funnels-schottky')"), rest(30), run(`document.querySelector('#famous-list [data-id="${id}"]').click()`), rest(30)];
  const [bare, picked, ...rows] = await walk('#k=xf', SAYS, inChain, fromBook('ff'), SAYS, ['f×', 'f*', '22f', 'of', '23f', '2f*', 'fff', '*|*|*', '3333', '*642', '23∞', '∞∞', 'ff'].map((sig) => [typed(sig), SAYS]));
  assert.deepEqual(inView([bare, picked, ...rows]), ['f× band', 'ff band', 'f× band', 'f* band', '22f band', 'of disc', '23f disc', '2f* disc', 'fff disc', '*|*|* disc', '3333 disc', '*642 disc', '23∞ disc', '∞∞ plane', 'ff band']);
  // (its place there is where it opens: no word of it)
  for (const s of [bare, picked, ...rows]) { assert.equal(chartWord(s), s.chart === 'band' ? 'band' : '', s.bar); assert.doesNotMatch(s.bar, /&(v|z|pan)=/, s.bar); }
  // each address opens the picture that it was taken from, in this tab and in another one
  await Promise.all(rows.slice(0, 4).map(async (s) => { const [here] = await again(s), [there] = await walk(s.bar, SAYS); assert.deepEqual([here.chart, here.bar, there.chart, there.bar], [s.chart, s.bar, s.chart, s.bar], s.bar); }));
});

test('n-1214-155117: a link of before that names no view opens in the disc as it did, whatever else it says, and from then on says so', async () => {
  // (the page's own addresses have always had the Length, `c`; the others are from its record and from the page of the surfaces by their area)
  const OLD = ['k=ff&c=2.4_0_1&print=jets&visc=0&v=0_-0.4523166852_12.0017559755_-0.0000142099', 'k=ff&c=2.4_0_1', 'k=22f&p=01a&c=2.4_0_1_m0&print=chain', 'k=ff&print=pebbles&marks=1', 'k=f*&tab=surface', 'k=xf&z=2', 'k=fx&play=1'];
  const said = await walk('#k=3333&print=chain', OLD.map((words) => [type(words), SAYS]));
  assert.deepEqual(said.map((s) => s.chart), OLD.map(() => 'disc'));
  for (const s of said) assert.equal(chartWord(s), 'disc', s.bar);
  // it was nobody's choice: the next one opens in its own view, and the same one begun anew stays as it is. The link that names the disc has been made since, and means it
  const LINK = '#k=ff&c=2.4_0_1&print=chain', next = [typed('f×'), SAYS, typed('3333'), SAYS], [old, made] = await Promise.all([walk(LINK, press('#startover'), SAYS, next), walk(`${LINK}&chart=disc`, SAYS, next)]);
  assert.deepEqual(inView(old), ['ff disc', 'f× band', '3333 disc']); assert.deepEqual(inView(made), ['ff disc', 'f× disc', '3333 disc']);
});

test('n-1214-155117: the view that he chose stays with every surface, over a reload too; gone back to the one that a surface opens in, each opens in its own again', async () => {
  const take = (chart) => [run(`o.setChart('${chart}')`), rest(5)], BODY = 'k=3333&print=chain', TUBE = 'k=ff&chart=band&print=chain', VIEWS = ['disc', 'log', 'band', 'uhp'], says = (sig) => [typed(sig), SAYS];
  // chosen on a surface with a body, and on a tube; and at the end there and back again, and past a surface of another geometry
  const said = await walk(`#${BODY}`, VIEWS.map((chart) => [type(BODY), take(chart), SAYS, says('ff'), says('237'), type(TUBE), take(chart), SAYS, says('f*'), says('3333')]), type(BODY), take('log'), take('disc'), says('ff'), take('disc'), take('band'), says('f×'), says('3333'), take('klein'), typed('∞∞'), says('ff'));
  const its = Object.fromEntries(VIEWS.map((chart, i) => [chart, said.slice(6 * i, 6 * i + 6)]));
  for (const chart of VIEWS) assert.deepEqual(inView(its[chart]), [`3333 ${chart}`, `ff ${chart === 'disc' ? 'band' : chart}`, `237 ${chart}`, `ff ${chart}`, `f* ${chart}`, `3333 ${chart === 'band' ? 'disc' : chart}`], `${chart}, chosen on 3333 and on ff`);
  assert.deepEqual(inView(said.slice(-4)), ['ff band', 'f× band', '3333 disc', 'ff klein']);
  // (loaded again in the middle of it, the page goes on as it would have: on ff the band is no sign of a choice, and the tab remembers whose it was)
  await Promise.all(['band', 'log'].map(async (chart) => { const at = its[chart][1], [here, on] = await again(at, says('237')); assert.deepEqual([here.bar, ...inView([on])], [at.bar, `237 ${chart}`], chart); }));
});

// His ask, typed Wed 30 Dec 2026, about 21:30: "another layer … with some extra choices of layers using other differential equations … I basically want to play around with novel animations". (The rows by themselves: fields-rows.test.js.)
test('the Waves\' equation, their size and the equation\'s own number, set on the long list: the page and the address have them, a reload has them again, a surface that is typed and another print keep them, and an address that does not say them opens as the page does', async () => {
  const hold = [{ act: 'pointerdown', on: '#print-pick', type: 'touch' }, ...rest(40), { act: 'pointerup', type: 'touch' }, ...rest(3)], away = [{ act: 'click', on: '#print-pick' }, ...rest(6)], set = (js) => [run(js), rest(25)];
  /** A slide of one of the three, to these parts of its way. The rest of the list makes way for it, and is there again with the next hold. */
  const slide = (on, ...places) => [hold, ...places.map((f) => ({ act: 'range', on, f })), { act: 'range', on, f: places.at(-1), last: true }, ...rest(25), away];
  const LOOK = { act: 'run', js: `const s = o.state(), f = o.fields(), row = (id) => { const el = document.getElementById(id); return !el.hidden && !el.parentElement.hidden; }, log = o.skipLog.flush('manual'); return JSON.stringify({ sig: s.sig, print: s.print, look: s.fieldLook, runs: f.on ? [f.equation, f.size, f.shape] : null, t: f.t, rows: ['print-equation', 'print-fsize', 'print-fshape', 'print-nozzle'].filter(row), shown: ['equation-out', 'fsize-out', 'fshape-lab', 'fshape-out'].map((id) => document.getElementById(id).textContent), bar: decodeURIComponent(location.hash), log: (log?.trace ?? []).filter((x) => /^(equation|field)/.test(x.op)).map((x) => [x.op, x.from, x.to]), session: Object.fromEntries(Array.from({ length: sessionStorage.length }, (_, i) => [sessionStorage.key(i), sessionStorage.getItem(sessionStorage.key(i))])) });` };
  const said = (s) => ['eq', 'size', 'shape'].map((word) => new URLSearchParams(s.bar.slice(1)).get(word)), its = (s) => [Object.values(s.look), s.runs, s.shown], NONE = [null, null, null];
  // (whatever equations there are: the page opens in the first of them, and the last stands at the slider's other end)
  const [A, B] = EQUATIONS, Z = EQUATIONS.at(-1), told = ({ shape }, v) => v.toFixed(shape.step < 1 ? 2 : 0), half = shapeOf(B.id, (B.shape.min + B.shape.max) / 2), end = Z.shape.max === Z.shape.value ? Z.shape.min : Z.shape.max;
  /** What a page says of itself that has this equation, this size and this number of its own; and what its address says of them. */
  const stands = (e, size, v) => [[e.id, size, v], [e.id, size, v], [e.name, size.toFixed(2), e.shape.name, told(e, v)]], words = (e, size, v) => [e === A ? null : e.id, size === 1 ? null : String(size), v === e.shape.value ? null : String(v)], first = stands(A, 1, A.shape.value);
  const [opens, held, slid, other, bare, link, api, weave, back] = await walk('#k=3333&print=fields', LOOK, hold, LOOK, away, slide('#equation-range', 0.34, 0.67, 1), slide('#equation-range', 1 / (EQUATIONS.length - 1)), slide('#fsize-range', 0.6, 0.2), slide('#fshape-range', 0.5), LOOK, typed('*642'), LOOK,
    type('k=532&print=fields'), LOOK, type(`k=3333&print=fields&eq=${Z.id}&size=0.7&shape=${end}`), LOOK, set(`o.fieldLook({ equation: '${B.id}', shape: ${half} })`), LOOK, set("o.setPrint('weave')"), LOOK, set("o.setPrint('fields')"), LOOK);
  assert.deepEqual([its(opens), said(opens), opens.rows], [first, NONE, []]); assert.deepEqual(held.rows, ['print-equation', 'print-fsize', 'print-fshape'], 'a hold of the key brings the rows, and none of the Jets\'');
  assert.deepEqual([its(slid), said(slid)], [stands(B, 0.8, half), words(B, 0.8, half)]);
  assert.deepEqual(slid.log, [['equation', A.id, Z.id], ['equation', Z.id, B.id], ['fieldSize', 1, 0.8], ...(half === B.shape.value ? [] : [['fieldShape', B.shape.value, half]])], 'four slides, and one entry of the log for each');
  assert.deepEqual([other.sig, ...its(other), said(other)], ['*642', ...its(slid), said(slid)], 'another surface, typed');
  assert.deepEqual([bare.sig, ...its(bare), said(bare)], ['532', ...first, NONE], 'an address that does not say them');
  assert.deepEqual([its(link), said(link)], [stands(Z, 0.7, end), words(Z, 0.7, end)]);
  assert.deepEqual([its(api), said(api)], [stands(B, 0.7, half), words(B, 0.7, half)]);
  // (they are the Waves', whatever other print is in front for a while: principle 5)
  assert.deepEqual([weave.look, said(weave), its(back), said(back)], [api.look, NONE, its(api), said(api)]);
  const [, loaded] = await again(slid, LOOK);
  assert.deepEqual([its(loaded), loaded.bar], [its(slid), slid.bar], 'loaded again');
  // and stopped they stand at the time that they stood at, in the page of the link too
  const [stopped, there] = await walk(`#k=*642&print=fields&eq=${Z.id}&paused=1&time=2.5`, LOOK, rest(60), LOOK), [, anew] = await again(there, LOOK);
  assert.deepEqual([stopped, there, anew].map((s) => [s.t, new URLSearchParams(s.bar.slice(1)).get('time'), s.bar === there.bar]), Array(3).fill([2.5, '2.5', true]));
});

// His ask, typed Mon 28 Dec 2026, about 16:54, of the very small nozzle that Orbiflow Mini had got that day: "Can you make this a parameter to Jets, which appears on long press? I want to experiment with it." (The row by itself: nozzle-row.test.js.)
test('the size of the Jets\' nozzles, set on the long list: the fluid and the address have it, a reload has it again, a surface that is typed keeps it, and an address that does not say it opens with the page\'s own', async () => {
  const hold = [{ act: 'pointerdown', on: '#print-pick', type: 'touch' }, ...rest(40), { act: 'pointerup', type: 'touch' }, ...rest(3)], set = (v) => [run(`o.fluid.nozzle(${v})`), rest(25)];
  const slide = (...places) => [...places.map((f) => ({ act: 'range', on: '#nozzle-range', f })), { act: 'range', on: '#nozzle-range', f: places.at(-1), last: true }, ...rest(25)];
  /** What the page says of the size, the slider and the bar; and which slides the log has heard of since it was asked last. */
  const SIZE = { act: 'run', js: `const s = o.state(), row = document.getElementById('print-nozzle'), log = o.skipLog.flush('manual'); return JSON.stringify({ size: s.jetsNozzle, api: o.fluid.nozzle(), row: !row.hidden && !row.parentElement.hidden, shown: document.getElementById('nozzle-range').value + ' ' + document.getElementById('nozzle-out').textContent, sig: s.sig, bar: decodeURIComponent(location.hash), log: (log?.trace ?? []).filter((x) => x.op === 'nozzle').map((x) => [x.from, x.to]), session: Object.fromEntries(Array.from({ length: sessionStorage.length }, (_, i) => [sessionStorage.key(i), sessionStorage.getItem(sessionStorage.key(i))])) });` };
  const said = (s) => new URLSearchParams(s.bar.slice(1)).get('nozzle'), its = (s) => [s.size, s.api, s.shown, said(s)];
  const [opens, held, slid, other, bare, link, api, away, back] = await walk('#k=3333&print=jets', SIZE, hold, SIZE, slide(0.8, 0.5, 0.3, 0.11), SIZE, typed('*642'), SIZE, type('k=532&print=jets'), SIZE, type('k=3333&print=jets&nozzle=0.35'), SIZE, set(0.5), SIZE, run("o.setPrint('weave')"), rest(25), SIZE, run("o.setPrint('jets')"), rest(25), SIZE);
  assert.deepEqual([its(opens), opens.row], [[0.8, 0.8, '0.8 0.80', null], false]); assert.ok(held.row, 'a hold of the key brings the row');
  assert.deepEqual([its(slid), slid.log], [[0.2, 0.2, '0.2 0.20', '0.2'], [[0.8, 0.2]]], 'four steps of one slide, and one entry of the log');
  assert.deepEqual([other.sig, ...its(other)], ['*642', 0.2, 0.2, '0.2 0.20', '0.2'], 'another surface, typed');
  assert.deepEqual([bare.sig, ...its(bare)], ['532', 0.8, 0.8, '0.8 0.80', null], 'an address that does not say it');
  assert.deepEqual([its(link), its(api)], [[0.35, 0.35, '0.35 0.35', '0.35'], [0.5, 0.5, '0.5 0.50', '0.5']]);
  // (it is the Jets', whatever other print is in front for a while: principle 5)
  assert.deepEqual([away.size, said(away), ...its(back)], [0.5, null, 0.5, 0.5, '0.5 0.50', '0.5']);
  const [, loaded] = await again(slid, SIZE);
  assert.deepEqual([its(loaded), loaded.bar], [its(slid), slid.bar], 'loaded again');
});
