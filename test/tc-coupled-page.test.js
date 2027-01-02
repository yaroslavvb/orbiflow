// The step of "Coupled" on the whole page (n-1228-182757): the key in the bar in every print, the tab that the card opens at, the way from surface to surface, a link, and the link to Orbiflow Mini. On the built page in
// Node (tools/lib/page-twin/), by addresses, presses and letters typed. What the card offers is test/tc-coupled-card.test.js; what a press puts on is asked there too.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { surface } from '../mini/surface.js';
import { assign } from '../mini/time-color.js';
import { createSkipLogger } from '../src/skip-log.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-coupled-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), go = (hash, n = 24) => [{ act: 'address', hash: `#${hash}` }, ...rest(n)], click = (on, n = 6) => [{ act: 'click', on }, ...rest(n)], run = (js, n = 6) => [{ act: 'run', js }, ...rest(n)];
/** Another surface is typed into the field, letter by letter, as a hand types it. */
const type = (sig) => [...sig].flatMap((_, i) => run(`const f = document.getElementById('custom-in'); f.value = ${JSON.stringify(sig.slice(0, i + 1))}; f.dispatchEvent(new Event('input', { bubbles: true }));`, 14));
/** A question to the page, a function that is run there; what it gives is a line of the walk. */
const ask = (fn) => ({ act: 'run', js: `return JSON.stringify((${fn})(o))` });
/** What is on, as the address has it, on which surface; and the key's name and whether it is gray. */
const NOW = ask((o) => { const key = document.getElementById('print-tc'); return [o.state().sig, /(?:^|&)tc=([^&]*)/.exec(o.state().address)?.[1] ?? '', key.hidden ? 'no key' : key.title, key.dataset.none === '1']; });
/** A walk from an address: what the page answered, in order, and where a press led it. */
async function walk(address, steps, device = 'laptop') {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'coupled', brief: true, device, address: `#${address}`, theme: 'dark', steps: [...rest(40), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return { said: lines.filter((l) => l.startsWith('  gives "')).map((l) => JSON.parse(JSON.parse(l.slice(8)))), left: lines.filter((l) => /location assign/.test(l)) };
}

test('n-1228-182757: on 237, whose group takes no offset, the key is there and not gray in the prints that go by rounds, and opens the card at Coupled; one press colors it by turns; in the Scrolls and Draw it is gray', async () => {
  const card = ask((o) => { const c = o.tc().card; return [c.open, c.tab, c.step]; }), kinds = ['clocks', 'draw', 'scrolls', 'jets'];
  const { said } = await walk('k=237&print=jets', [NOW, click('#print-tc', 12), card, click('#tc-pop [data-act="step"][data-val="1"]', 12), card, NOW, kinds.map((kind) => [run(`o.setPrint(${JSON.stringify(kind)})`, 12), NOW, card])]);
  const ON = '2 colors · ½ period +1';
  assert.deepEqual(said, [
    ['237', '', 'Time + Color', false], [true, 'coupled', 0], [true, 'coupled', 1], ['237', 'g0.1_c2', `Time + Color: ${ON}`, false],
    // (the step waits under Draw and the Scrolls, which are not colored by it: the address keeps it, and the key does not name it)
    ['237', 'g0.1_c2', `Time + Color: ${ON}`, false], [true, 'coupled', 1], ['237', 'g0.1_c2', 'Time + Color: No offsets here', true], [true, 'color', 0], ['237', 'g0.1_c2', 'Color: No offsets here', true], [true, 'color', 0], ['237', 'g0.1_c2', `Time + Color: ${ON}`, false], [true, 'color', 1],
  ]);
});

test('n-1228-182757: the step stays from surface to surface with its colors, over a bad orbifold and one with colors of its own; the offsets go; and a link says all there is', async () => {
  const { said } = await walk('k=*642&print=jets&tc=g0.1_c3_t2.0.0.1', [NOW, type('2223'), NOW, type('23'), NOW, type('532'), NOW, type('*238c'), NOW, type('333'), NOW, run('o.setPrint("chain")', 10), type('442'), NOW, run('o.setPrint("clocks")', 10), NOW, go('k=3333&print=jets'), NOW, type('22'), type('442'), NOW]);
  const ON = 'Time + Color: 3 colors · ⅓ period +1';
  assert.deepEqual(said, [
    ['*642', 'g0.1_c3_t2.0.0.1', `${ON} · period ÷ 2`, false], ['2223', 'g0.1_c3', ON, false], ['23', '', 'no key', false], ['532', 'g0.1_c3', ON, false],
    ['*238c', '', 'Time + Color: This surface has a coloring of its own', true], ['333', 'g0.1_c3', ON, false],
    // (under a print that takes no assignment it waits as an assignment does)
    ['442', '', 'no key', false], ['442', 'g0.1_c3', ON, false], ['3333', '', 'Time + Color', false], ['442', '', 'Time + Color', false],
  ]);
  // (and a link puts down one that waits over a bad orbifold as well)
  const waits = await walk('k=*642&print=jets&tc=g0.1_c3', [type('23'), go('k=333&print=jets'), NOW, type('442'), NOW]);
  assert.deepEqual(waits.said.map(([, tc]) => tc), ['', '']);
});

test('n-1228-182757: Draw has its eight inks while time alone would move the colors, with an offset in time beside it too; two where a generator has two', async () => {
  // (the count of colors is on then, for the prints that show the step. Draw offers as many inks as a coloring has)
  const inks = ask((o) => [o.state().print, document.querySelectorAll('.draw-inks .draw-ink[data-ink^="c"]').length, new Set([...document.querySelectorAll('.draw-inks .draw-ink[data-ink^="c"]')].map((b) => b.style.getPropertyValue('--draw-ink'))).size]);
  const seen = await Promise.all(['', '&tc=g0.1_c2', '&tc=g0.1_c2_t3.1.1.1', '&tc=t3.1.1.1', '&tc=g0.1_c3.1.1.1', '&tc=c3.1.1.1'].map((tc) => walk(`k=3333&print=draw${tc}`, [inks])));
  assert.deepEqual(seen.map(({ said }) => said[0]), [['draw', 8, 8], ['draw', 8, 8], ['draw', 8, 8], ['draw', 8, 8], ['draw', 3, 3], ['draw', 3, 3]]);
});

test('n-1228-182757: M opens the view in Orbiflow Mini with the colors and the times, and no word of the step, which Mini does not know: by the usual generators where the page has others', async () => {
  const cases = [['*642', 'g0.1_c2.0.0.1_t2.0.0.1', 'c2.0.0.1_t2.0.0.1'], ['*642', 'g0.1_c2', null], ['*2223', 'g1.1_c2.0.1.1_t2.1.1.0', 'c2.1.0.1.0_t2.1.1.1.1'], ['*2223', 'g1.1_c2', null], ['*642', 'c2.0.0.1', 'c2.0.0.1'], ['3333', 'g0.1_c3_t3.1.1.1', 't3.1.1.1']];
  const seen = await Promise.all(cases.map(([sig, tc]) => walk(`k=${sig}&print=jets&tc=${tc}`, [NOW, { act: 'key', key: 'm' }, ...rest(4)])));
  seen.forEach(({ said, left }, i) => {
    const [sig, tc, mini] = cases[i], [line] = left, words = new URLSearchParams(/#([^"\s]*)/.exec(line)[1]);
    assert.deepEqual([said[0][1], left.length, words.get('k')], [tc, 1, sig], line);
    // (said as Mini lists its generators: the link tells it what each wall does, and it throws at what it cannot have)
    assert.equal(words.has('tc') ? assign(surface(sig), words.get('tc')).token : null, mini, `${sig} ${tc}: ${line}`);
  });
});

test('n-1228-182757: along every row of the tab the arrow keys go, and back', async () => {
  const ROWS = ask(() => {
    const rows = () => [...document.querySelectorAll('#tc-pop [role=radiogroup], #tc-pop [role=tablist]')], keys = (g) => [...g.children].filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true');
    const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })), lit = (b) => (b.getAttribute('aria-checked') ?? b.getAttribute('aria-selected')) === 'true';
    // (the card is written anew at each press: a row is found again by its place)
    return rows().map((_, i) => {
      const row = () => rows()[i], at = () => keys(row()).indexOf(document.activeElement), name = row().getAttribute('aria-label') || document.getElementById(row().getAttribute('aria-labelledby')).textContent;
      if (keys(row()).length < 2) return null;
      keys(row()).find(lit).focus();
      const from = at();
      press('ArrowRight'); const next = at(); press('ArrowLeft');
      return [name, keys(row()).length, from, next, at()];
    }).filter(Boolean);
  });
  const { said: [rows] } = await walk('k=442&print=jets', [click('#print-tc', 12), click('#tc-tab-coupled'), click('#tc-pop [data-act="n"][data-val="4"]'), ROWS]);
  assert.deepEqual(rows.map(([name, n]) => [name.replace(/ of \w+ in/, ' of … in'), n]).slice(1), [['Colors', 7], ['Advance', 3], ['The offset of … in time and color', 4], ['The offset of … in time and color', 4], ['The offset of Translation 1 in time and color', 2], ['The offset of Translation 2 in time and color', 2]]);
  for (const [name, n, from, next, back] of rows) assert.ok(from >= 0 && next === (from + 1) % n && back === from, `${name}: from ${from} to ${next} and back to ${back} of ${n}`);
});

test('n-1228-182757: the page\'s record measures a switch between any two of the three tabs, and no other pair of words', () => {
  const kept = new Map(), log = createSkipLogger({
    storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) }, now: () => 1000, search: '?skiplog=off', hash: '', flushDelayMs: 0, attachLifecycle: false,
    getSync: () => ({ skips: 0, fps: 60, clockHz: 60, events: [] }), getView: () => ({ sig: '*642', kind: 'H', print: 'jets', chart: 'disc', zoom: 1, url: '#k=*642' }), getDeviceClass: () => 'desktop', getGpuRenderer: () => '', send: () => true,
  });
  const TABS = ['color', 'time', 'coupled'], pairs = TABS.flatMap((from) => TABS.filter((to) => to !== from).map((to) => [from, to]));
  log.onViewChange('init');
  for (const [from, to] of pairs) log.recordEvent('tc-tab', { from, to, offsetPx: to === 'coupled' ? -3 : 0 });
  for (const [from, to] of [['color', 'color'], ['color', 'pants'], ['', 'time']]) log.recordEvent('tc-tab', { from, to, offsetPx: 40 });
  log.flush('marker');
  const { tcTabs } = log.list().at(-1).diagnostics;
  assert.deepEqual(tcTabs, { checked: pairs.length, jumps: 2, maxPx: 3 });
});
