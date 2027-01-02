// open-side-page.test.js — which side of its closed figure a surface opens on, when that side is made, and what a link says of it, on the whole built page in Node (tools/lib/page-twin/).
//
// His note of Fri 1 Jan 2027, 14:04, of ooo, which he had turned round with Unfold up: "I'm unfolding the OOO right now, and the cut happens on the side away from the camera, which is not what I wanted." test/open-side.test.js has the law, by parts of the page that
// are put together in the test. In the first page that had it every one of those tests passed, and this very view of his stood for half a second as he took the slider: the address asks which side is to open, and whoever asked first had the answer, so that the one who was to
// make the other side heard that nothing had changed. And with a print that runs nobody asked. So these go over the page itself, with a mouse, and see what it makes, and when.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-side-page-')), file = path.join(dir, 'index.html');
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;                                // (the runner would take the build for a test)
const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
assert.equal(build.status, 0, build.stderr);
// (the page tells of each opening as it begins to make it: on which side, and is it the one into Klein's disc, which comes last, in spare time, with Unfold up)
const html = fs.readFileSync(file, 'utf8'), begins = /function\* openFrom\w*\(\w+, \w+, (\w+), (\w+)\) \{/;
assert.match(html, begins, 'src/open-unfold.js, openFrom, makes an opening');
fs.writeFileSync(file, html.replace(begins, (all, pole, behind) => `${all} (globalThis.__made ??= []).push((${behind} ? 'back' : 'front') + (${pole} ? '' : ', Klein'));`));

const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js: `${js}; return '';` });
/** What the stage is told of the figure is kept. */
const LISTEN = run('const { stage } = o, tell = stage.setTorusUnfold; stage.setTorusUnfold = (f) => { globalThis.__told = f; return tell(f); }; if (o.unfold.state().open) o.unfold.to(o.unfold.state().j)');
/** What has been made since it was asked last; which side lies open, and by how much it has; where its tile ends, and how it is turned there; the print that the figure wears, and the address. */
const SAYS = { act: 'run', js: `const f = globalThis.__told, s = f?.shape; return JSON.stringify({ made: (globalThis.__made ?? []).splice(0), open: f ? 1 - f.t + f.tile : 0, behind: s?.behind ?? null, aside: s?.goes ? Math.hypot(s.goes[2], s.goes[5]) : null, turn: s?.turn ?? null, hand: f?.hand ? [...f.hand.by] : null, print: o.state().surfacePrint, az: o.stage.view.az, address: String(o.state().address).replace(/^#/, '') });` };
/** A mouse goes down on the figure and along by dx of the pane's width; `still`: and holds it there for so many pictures; and lets go. */
const turned = (dx, still = 0, n = 18) => [{ act: 'down', x: 0.3, y: 0.5, type: 'mouse' }, ...Array.from({ length: n }, (_, k) => ({ act: 'move', x: 0.3 + (dx * (k + 1)) / n, y: 0.5 + (0.01 * (k + 1)) / n, type: 'mouse' })), ...rest(still), ...(still ? [SAYS] : []), { act: 'up', x: 0.3 + dx, y: 0.51, type: 'mouse' }];
/** So much of the pane's width is half a turn of the figure. */
const ROUND = 0.27;
async function walk(address, ...steps) {
  const { lines, fell } = await playApart({ file, walk: { id: 'the side', device: 'laptop', brief: true, address: `#${address}`, theme: 'dark', steps: [...rest(60), LISTEN, ...rest(40), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
const word = (s, name) => new URLSearchParams(s.address).get(name), all = (list, play) => Promise.all(list.map(play));
const BACK = 'eye=2.8_0.3_1', FRONT = 'eye=-0.32_0.2_1';

test('turned round by a hand, a figure has its other side made as it comes to rest: nothing under the hand, and nothing in the picture in which the way sets out, with Unfold up and away, in a print that stands and in one that runs', async () => {
  await all([['ooo', 'quotient', 0], ['oo', 'jets', 0], ['532', 'fields', 0], ['oooo', 'waves'], ['oo', 'pebbles']], async ([sig, print, unf]) => {
    const isUp = unf === 0, what = `${sig} in the ${print}, Unfold ${isUp ? 'up' : 'away'}`;
    const [, held, rested, sets] = await walk(`k=${sig}&print=${print}&tab=surface${isUp ? '&unf=0' : ''}`, rest(60), SAYS, turned(ROUND, 12), rest(90), SAYS, run(isUp ? 'o.unfold.to(0.03)' : 'o.unfold.open(0.03)'), SAYS);
    assert.ok(Math.abs(held.az) > 2, `${what}: turned to ${held.az}`);
    assert.deepEqual(held.made, [], `${what}: under the hand, which holds it still`);
    assert.deepEqual(rested.made, isUp && sig !== '532' ? ['back', 'back, Klein'] : ['back'], `${what}: as it rests it makes ${rested.made}`);
    assert.ok(!sets.made.some((one) => isUp || !/Klein/.test(one)) && sets.open > 0 && sets.behind, `${what}: the way sets out, and makes ${sets.made}`);
  });
});

// (His view: "k=532&print=clocks&eye=-2.183_-0.748_1_0.376&tab=surface&unf=0.878", REQUESTS.md. On main, where each of these was made, the front lay open)
test('a link that has the figure part of the way open opens the side that it says, and the front where it says none, as every link did; shut it goes by the eye; and the page says the side wherever it is not the front as one sees it', async () => {
  const opens = (address, ...more) => walk(address, rest(40), SAYS, ...more);
  await all(['k=532&print=clocks&eye=-2.183_-0.748_1_0.376&tab=surface&unf=0.878', `k=ooo&print=quotient&${BACK}&tab=surface&unf=0.7`, `k=oo&print=jets&${BACK}&tab=surface&unf=1`], async (address) => {
    const [s, back] = await opens(address, run('o.unfold.to(0.5)'), rest(20), SAYS);
    assert.deepEqual([back.behind, word(back, 'side')], [false, 'front'], `${address}: ${back.address}`); if (word(s, 'unf') !== '1') assert.deepEqual([s.behind, word(s, 'side')], [false, 'front'], s.address);
  });
  // (and a hand that had slid what lay open has the same tile: of 532 the other one lay half a unit from there)
  const slid = (name, side) => walk(`k=${name}&print=quotient&${BACK}&tab=surface&unf=0.7${side}`, turned(0.06, 8), rest(50), SAYS);
  await all(['532', 'ooo'], async (name) => {
    const [[, front], [, back]] = await all(['', '&side=back'], (side) => slid(name, side));
    assert.ok(front.hand && back.hand && !front.behind && back.behind, name); assert.deepEqual([front, back].map((s) => word(s, 'side')), ['front', 'back'], name);
    for (const s of [front, back]) { const [again] = await opens(s.address); assert.equal(again.address, s.address, name); assert.equal(again.behind, s.behind, name); again.hand.forEach((v, i) => assert.ok(Math.abs(v - s.hand[i]) < 1e-5 * (1 + Math.abs(v)), name)); }
  });
  const [up, gone] = await opens(`k=ooo&print=quotient&${BACK}&tab=surface&unf=0`, run('o.unfold.to(0.3)'), rest(20), SAYS);
  assert.ok(word(up, 'side') === null && gone.behind && word(gone, 'side') === 'back', gone.address);
  const [round] = await opens(`k=ooo&print=quotient&${FRONT}&tab=surface&unf=0.3&side=back`); assert.ok(round.behind && word(round, 'side') === 'back', round.address);
  const [plain] = await opens(`k=ooo&print=quotient&${FRONT}&tab=surface&unf=0.3`); assert.ok(!plain.behind && word(plain, 'side') === null, plain.address);
});

// (The Swirls and Draw: the page has the figure stand with their ink toward the eye, oo and ooo so that one sees their backs, and the cut went through the drawing: it lay at the tile's tips in three to ten pieces, for one in its middle)
test('a print that is one drawing at one place of a copy is opened on the front, wherever one looks from, and lies whole on the tile, also where it is taken while the back lies open; another layer has the side that lies open; and by the key, which opens it in the Quotient, it is cut where one sees it, with nothing left to be made', async () => {
  const set = (kind) => [run(`o.setPrint('${kind}')`), rest(50)];
  await all(['clocks', 'draw', 'scrolls'], async (print) => {
    const [own, chain, shut, back, still] = await walk(`k=oo&print=${print}&tab=surface`, run('o.unfold.open(0.5)'), rest(40), SAYS, set('chain'), SAYS, run('o.unfold.to(0)'), rest(60), run('o.unfold.to(0.5)'), rest(20), SAYS, set(print), SAYS, run('o.unfold.to(0)'), rest(60), run('o.unfold.to(0.5)'), rest(20), SAYS);
    assert.ok(Math.abs(own.az) > 1.6, `${print}: the page has oo stand with its ink toward the eye, which sees its back: ${own.az}`);
    assert.deepEqual([own, chain, shut, back, still].map((s) => s.behind), [false, false, true, false, false], `oo in ${print}, then the chainmail put on, shut and opened anew, ${print} put on again, and shut and opened anew`);
  });
  // (a rosette has no Quotient, and keeps the Swirls as it opens)
  const [cone] = await walk(`k=3.&print=clocks&tab=surface&${BACK}`, run("document.getElementById('unf-open').click()"), rest(150), run('o.unfold.pause()'), SAYS);
  assert.ok(cone.print === 'clocks' && cone.open > 0 && cone.behind === false, JSON.stringify(cone));
  const [, made, pressed] = await walk('k=oo&print=clocks&tab=surface', SAYS, rest(60), SAYS, run("document.getElementById('unf-open').click()"), rest(150), run('o.unfold.pause()'), SAYS);
  assert.ok(pressed.print === 'quotient' && pressed.open > 0 && pressed.behind && pressed.made.every((one) => /Klein/.test(one)), `by the key: ${JSON.stringify({ made, pressed })}`);
});

// (Of 3333, turned by a flick of 270 px, the front was cut as the slider set out in the next picture, and the figure came to rest on its back with nothing of the cut in sight)
test('where the way sets out while the figure still runs on from a flick, it opens on the side that one sees as it rests', async () => {
  const front = (az) => Math.cos(az) > 0;
  await all([['3333', 0.15, 0], ['ooo', 0.17, 0], ['o2', 0.15, 6], ['532', -0.16, 14]], async ([sig, dx, later]) => {
    const [went, rested] = await walk(`k=${sig}&print=weave&marks=0&unf=0&tab=surface`, rest(30), turned(dx), rest(later), run('o.unfold.to(0.02)'), rest(1), SAYS, rest(200), SAYS), what = `${sig}, ${later} pictures after the flick: the way sets out with the eye at ${went.az.toFixed(2)}, and it rests at ${rested.az.toFixed(2)}`;
    assert.ok(Math.abs(rested.az - went.az) > 0.2, what); assert.equal(went.behind, rested.behind, what);
    if (Math.abs(Math.cos(rested.az)) > 0.25) assert.equal(rested.behind, !front(rested.az), `${what}: the ${rested.behind ? 'back' : 'front'} is cut`);
  });
});
