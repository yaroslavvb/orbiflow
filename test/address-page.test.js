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
/** The page opened at an address (its # with it), and what it says at each SAYS of the steps. kept: { local, session }, what the browser has of its earlier visits. */
async function walk(address, ...steps) { return visit({ address }, ...steps); }
async function visit({ address, kept }, ...steps) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'an address', device: 'laptop', address, kept, theme: 'dark', steps: [...rest(40), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
/** The page loaded again in its tab, at the words that are in its bar. */
const again = (s, ...steps) => visit({ address: s.bar, kept: { local: {}, session: s.session } }, SAYS, ...steps);

test('what is chosen in the row of features is chosen after a reload, with the scissors on: a corner of a mirror, a mirror, the ends of a tube, whatever has no letter of its own', async () => {
  // (∗642 and its like open with the scissors off, and their key is off: a hand comes there from another surface, with them on)
  const ROWS = [['*2223', 0, 2], ['*642', 0], ['*532', 1], ['*2222', 3], ['3*4', 1], ['**', 1], ['ff', 0], ['*5.', 0], ['*33x', 1, 2], ['3333', 1, 3]];
  await Promise.all(ROWS.map(async ([sig, ...at]) => {
    const [s] = await walk(`#k=${sig}&print=chain`, run('o.setDecompose(true)'), rest(10), at.map((n) => press('#feats .feat', n)), rest(20), SAYS);
    assert.equal(s.sel.length, at.length, `${sig}: ${s.sel}`);
    assert.equal(s.bar, `#${s.address}`, sig);
    const [back] = await again(s, rest(2));
    assert.deepEqual([back.sel, back.dec, back.bar], [s.sel, true, s.bar], `${sig}: the page that ${s.bar} opens`);
  }));
});

test('an address that names no surface, or none that can be read, changes nothing of the page it is typed over: its own words go back into the bar, and what was typed for a surface is said to be wrong', async () => {
  // (it stayed in the bar and put the picture back to the disc, and the page that was loaded again opened ∗642 in the Jets: Fri 25 Dec 2026)
  const HERE = '#k=3333&print=weave&chart=klein&z=1.5', as = (s) => [s.sig, s.print, s.chart, s.zoom, s.dec];
  await Promise.all(['k=33x3y', 'k=', 'nonsense', 'z=2', 'print=chain', '', 'chart=band', 'chart=zzz', 'debug=1', 'screen=60', 'k=1*1&print=jets&chart=band'].map(async (words) => {
    const [was, s] = await walk(HERE, SAYS, type(words), SAYS), names = new URLSearchParams(words), band = names.get('chart') === 'band';
    assert.deepEqual(as(s), band ? ['3333', 'weave', 'band', 1.5, false] : as(was), `#${words}`);
    assert.equal(s.bar, `#${s.address}`, `#${words}: the page's own address is in the bar`);
    assert.match(s.bar, /^#k=3333&/);
    if (!band && words !== 'debug=1') assert.equal(s.bar, was.bar, `#${words}`);
    assert.deepEqual([s.field, !!s.says], names.get('k') ? [names.get('k').replace('*', '∗'), true] : [was.field, false], `#${words}: the field says ${s.says}`);
    const [back] = await again(s);
    assert.deepEqual(as(back), as(s), `#${words}, loaded again`);
  }));
  // a name by itself, without its k=, is that of a surface too: over a page, and in one of its own
  for (const [s] of await Promise.all([walk(HERE, type('*532'), SAYS), walk('#*532', SAYS)])) assert.deepEqual([s.sig, s.field, s.says, s.bar], ['*532', '∗532', '', `#${s.address}`]);
  // a surface that can be read opens, whatever else is wrong beside it, over a page and in one of its own; and so says a page that opens at a name that cannot be read
  const [over, own, first] = (await Promise.all([walk(HERE, type('k=2222&e=0'), SAYS), walk('#k=*642&p=zz-1-2&print=chain', SAYS), walk('#k=33x3y', SAYS, type('k=532'), SAYS)]));
  assert.deepEqual([over[0].sig, own[0].sig, own[0].print], ['2222', '*642', 'chain']);
  assert.deepEqual([first[0].sig, first[0].field, !!first[0].says, first[1].field, first[1].says], ['*642', '33x3y', true, '532', '']);
});

test('the first key of a reload, a click outside the page and a tab that is put away have the address of what is on the screen written, whatever moves the Pattern', async () => {
  // (only what waited to be written was, and the Pattern says that it has changed once its motion has ended: a reload went back to where Play, a flick or a drag had begun. Fri 25 Dec 2026)
  const drag = (n, type = 'mouse') => [{ act: 'down', x: 0.42, y: 0.5, type }, ...Array.from({ length: n }, (_, i) => ({ act: 'move', x: 0.42 + 0.02 * (i + 1), y: 0.5 + 0.004 * (i + 1), type }))];
  const wheel = (more) => Array.from({ length: 9 }, () => ({ act: 'wheel', x: 0.5, y: 0.45, ...more }));
  const MOVES = { 'a flick': [drag(6), { act: 'up', x: 0.54, y: 0.524, type: 'mouse' }, rest(3)], 'a drag in hand': [drag(7), rest(3)], 'two fingers that slide': wheel({ dx: 14, dy: 6 }), 'a pinch': wheel({ dx: 0, dy: -8, pinch: true }), Play: [{ act: 'click', on: '#go2' }, rest(50)] };
  /** What comes to the page from the browser, and in the same turn the bar and what the page says of the screen. */
  const ends = (js) => ({ act: 'run', js: `const was = location.hash; ${js}; return JSON.stringify({ was: decodeURIComponent(was), bar: decodeURIComponent(location.hash), address: '#' + String(o.state().address).replace(/^[^#]*#/, '') });` });
  const KEYS = [['Meta', "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', metaKey: true }))"], ['a click outside', "window.dispatchEvent(new Event('blur'))"], ['put away', "document.hidden = true; document.visibilityState = 'hidden'; document.dispatchEvent(new Event('visibilitychange'))"]];
  await Promise.all(['3333', '632', '532'].flatMap((sig) => Object.entries(MOVES).map(async ([name, moves]) => {
    const said = await walk(`#k=${sig}&print=chain`, moves, KEYS.map(([, js]) => [ends(js), name === 'Play' ? rest(20) : rest(1)]));
    assert.equal(said.length, KEYS.length);
    said.forEach((s, i) => assert.equal(s.bar, s.address, `${sig}, ${name}, ${KEYS[i][0]}`));
    assert.notEqual(said[0].bar, said[0].was, `${sig}, ${name}: it had changed, or nothing is tried here`);
    // (a key that is held says it once: each writing is paid for by the motion)
    if (name !== 'Play') return;
    const [held] = await walk(`#k=${sig}&print=chain`, moves, ends("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true, repeat: true }))"));
    assert.equal(held.bar, held.was, `${sig}: a key held down`);
  })));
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
    const [, link] = await visit({ address: own.bar }, SAYS, surface, SAYS), [chosen] = await visit({ address: own.bar, kept: { local: {}, session: own.session } }, run("o.setPrint('jets')"), rest(5), SAYS), [, kept] = await again(chosen, surface, SAYS);
    assert.equal(chosen.bar, own.bar);
    assert.deepEqual(prints([link, kept]), ['jets', 'jets'], sig);
  }));
  // and the one that he chose comes back with the next surface that has it, though a reload came between: a rosette has no Quotient, and shows the Jets
  const [rosette, next] = await walk('#k=3333&print=chain', run("o.setPrint('quotient')"), rest(5), typed('5.'), SAYS, typed('3333'), SAYS), [, after] = await again(rosette, typed('3333'), SAYS);
  assert.deepEqual(prints([rosette, next, after]), ['jets', 'quotient', 'quotient']);
});
