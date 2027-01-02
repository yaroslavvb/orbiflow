// scissors-stay-sharp.test.js — under the scissors a closed shape that is sharp stays sharp, on the whole built page in Node (tools/lib/page-twin/).
// His word, Mon 7 Dec 2026: "I don't want to have these sharp transitions between qualities while I'm looking at the picture". A printed shape at rest is read off several sharp pictures of its print (src/fine-coat.js; on the plane one, laid in parts:
// src/flat-coat.js). Beside the small pane the page has the Pattern painted again and again with nothing in it another: once a second for what it makes ready, and at every end that is chosen. Each time the shape took that for another print: until Thu 31 Dec 2026 ooo went soft
// five times in the seven seconds after the press, a third of a second each time, and once more at every choice. And the page said that it was blurry for as long as one looked at it.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scissors-stay-sharp-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;                                // (the runner would take the build for a test)
const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });

// ---- what is asked of the page: written here as functions, and run there
/** Does the shape wear its sharp pictures, in each picture of the page from here on, by what the stage is told; and how many of them have been painted, of what is chosen in the Pattern (`lit`) or not. */
const WATCH = (o) => {
  const { stage, disc } = o, W = (window.watched = { seen: '', painted: 0, lit: 0, given: 0, fine: o.motion.coat().on }), { setFine, layTile, setTorusUnfold, setTorusTile } = stage, draw = disc.draw; let chosen = 0;
  stage.setTorusTile = (tile, ...more) => { if (tile) W.given++; return setTorusTile(tile, ...more); };
  stage.setTorusUnfold = (frame, ...more) => { W.fine = !!frame?.fine; return setTorusUnfold(frame, ...more); };
  disc.draw = (a) => { chosen = (a.sel?.cones.size ?? 0) + (a.sel?.cuts.size ?? 0); return draw(a); };
  const count = () => { W.painted++; if (chosen) W.lit++; };
  stage.setFine = (k, picture) => { if (picture) count(); return setFine(k, picture); }; stage.layTile = (...a) => { count(); return layTile(...a); };
};
const LOOK = (o) => { const W = window.watched; W.seen += W.fine || o.motion.coat().flat.on ? '#' : '.'; };
/** → [what it wore, a sign a picture: # its sharp ones, how many were painted meanwhile, of which with what is chosen, so many the shape has, and what the page says: px of the screen to one, and the word; and how often the shape was given its one picture] */
const SAYS = (o) => { const W = window.watched, c = o.motion.coat(), { ppt, grade } = o.fidelity.get(), said = [W.seen, W.painted, W.lit, c.on ? c.pictures : c.flat.parts, ppt, grade, W.given]; Object.assign(W, { seen: '', painted: 0, lit: 0, given: 0 }); return JSON.stringify(said); };
const inPage = (fn, ...given) => ({ act: 'run', js: `return (${fn})(o${given.map((v) => `, ${JSON.stringify(v)}`).join('')})` }), rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), looks = (n) => Array.from({ length: n }, () => inPage(LOOK));
const CHOOSE = (o, key) => { o.choose(key); }, DO = (o, js) => { new Function('o', js)(o); };
async function walk(device, address, steps) {
  assert.equal(build.status, 0, build.stderr);
  const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'under the scissors', device, address: `#${address}&tab=surface&dec=0`, theme: 'dark', brief: true, steps: [...rest(200), inPage(WATCH), inPage(LOOK), inPage(SAYS), ...steps.flat()] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "[')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
const PRESS = { act: 'click', on: '#dec' }, goes = (seen) => seen.match(/#(?=\.)/g)?.length ?? 0, without = (seen) => seen.split('.').length - 1;
/** A surface of each kind in each family of prints that is read off a picture, with two of its ends; the devices that he has. */
const SHAPES = [
  ['laptop', 'k=ooo&print=pebbles', { c: 1, s: 0 }, { c: 2, s: 0 }], ['ipad-chrome', 'k=oo&print=weave', { c: 1, s: 0 }, { c: 2, s: 1 }], ['laptop', 'k=3333&print=chain', { f: 0 }, { f: 2 }], ['pixel-10', 'k=*2323&print=drops', { k: 0 }, { k: 2 }],
  ['laptop', 'k=2222&e=05.0_2_0_1&print=pebbles', { f: 0 }, { f: 1 }], ['ipad-chrome', 'k=*2222&e=5&print=weave', { k: 0 }, { k: 1 }], ['pixel-9', 'k=2222&e=03.0_2_0_1&print=drops', { f: 0 }, { f: 3 }],
];

test('the scissors pressed on a shape that stands sharp: it has other pictures for the small pane once, and from then on it is sharp; and the page says so', async () => {
  await Promise.all(SHAPES.map(async ([device, address]) => {
    const [[, , , , before], [pressed], [then, painted, , pictures, ppt, grade, given]] = await walk(device, address, [PRESS, looks(90), inPage(SAYS), looks(420), inPage(SAYS)]), words = `${address} on the ${device}`;
    assert.ok(goes(`#${pressed}`) === 1 && pressed.endsWith('#'), `${words}, 1.5 s from the press on: ${pressed}`);
    assert.equal(without(then), 0, `${words}, in the seven seconds after that: ${goes(`#${then}`)} times soft, for ${without(then)} pictures`);
    // (what the page makes ready has the small Pattern painted over each program's first draw, as it stands: the shape has all of that, and is given nothing)
    assert.ok(pictures > 0); assert.deepEqual([painted, given], [0, 0], `${words}: painted for it, and given to it`);
    // (the small Pattern has a px of its own to one of the screen, and the page's word is the coarser of the two)
    assert.ok(ppt < Math.max(1, before) + 0.1, `${words}: ${ppt} px of the screen to one, ${grade}; ${before} without the scissors`);
  }));
});

test('an end chosen under them, another, and none: the shape is as sharp in each picture, and what is chosen is lit in its sharp ones a moment after the press', async () => {
  await Promise.all(SHAPES.map(async ([device, address, a, b]) => {
    const said = (await walk(device, address, [PRESS, rest(500), inPage(LOOK), inPage(SAYS), ...[a, b, null].flatMap((key) => [inPage(CHOOSE, key), looks(24), inPage(SAYS), rest(60), inPage(SAYS)])])).slice(2);
    for (const [i, what] of ['one', 'another', 'none'].entries()) {
      const [seen, painted, lit, pictures] = said[2 * i], [, later] = said[2 * i + 1], words = `${address} on the ${device}, ${what}`;
      assert.ok(without(seen) <= 6, `${words}: ${without(seen)} pictures without them, ${seen}`);
      // (or once more than that, where the press came in the middle of what the page does by itself)
      assert.ok((i < 2 ? lit : painted) >= pictures && painted < 2 * pictures + 2 && !(i > 1 && lit) && !later, `${words}: in 0.4 s ${painted} have been painted of the ${pictures} there are, ${lit} of them with what is chosen, and ${later} after that`);
    }
  }));
});

// (his Pixel 9 has the lines of a print as wide with the scissors as without, and there the page had no word that said that the picture was another: until Thu 31 Dec 2026 the end stayed lit on the shape, for good)
test('an end is chosen, and the scissors are put away: what was lit in the print of the shape goes with them', async () => {
  await Promise.all([['pixel-9', 'k=22f&print=pebbles', { c: 1 }], ['pixel-9', 'k=*2323&print=drops', { k: 0 }], ...[0, 3, 4, 6].map((i) => SHAPES[i])].map(async ([device, address, a]) => {
    const [, [, , lit, pictures], [seen, painted, left, now]] = await walk(device, address, [PRESS, rest(200), inPage(CHOOSE, a), rest(60), inPage(SAYS), PRESS, rest(90), inPage(LOOK), inPage(SAYS)]), words = `${address} on the ${device}`;
    assert.ok(lit >= pictures && pictures > 0, `${words}: it is lit`); assert.deepEqual([seen, left], ['#', 0], `${words}: sharp a second and a half after that`); assert.ok(painted >= now, `${words}: ${painted} painted of ${now}`);
  }));
});

// (each picture of theirs is seen from a place of its own, and the shape lies in the pattern where it lay: a slide of that is none of the shape's. So far, too, that the pattern is told from another pair of pants, as in the first two)
test('a hand slides the small pane, and a cut is brought to its middle: a hyperbolic shape beside it is as sharp all the while', async () => {
  const hand = (act, dx = 0) => ({ act, type: 'mouse', dx, dy: 0, ...(act === 'pointerdown' && { on: '#c2' }) }), slides = [hand('pointerdown'), ...Array.from({ length: 12 }, (_, i) => [hand('pointerslip', 6 * (i + 1)), inPage(LOOK)]).flat(), hand('pointerup', 72)];
  await Promise.all([['k=33333&print=weave', null], ['k=o33&print=pebbles', null], ['k=oo&print=chain', 2]].map(async ([address, cut]) => {
    const [, , [seen, painted], [brought, more]] = await walk('laptop', address, [PRESS, rest(500), inPage(SAYS), slides, looks(240), inPage(SAYS), ...(cut ? [inPage((o, id) => { o.show(id); }, cut)] : []), looks(120), inPage(SAYS)]);
    assert.equal(without(seen), 0, `${address}: a slide, and four seconds after it: ${seen}`); assert.equal(without(brought), 0, `${address}: ${brought}`);
    assert.deepEqual([painted, more], [0, 0], `${address}: and nothing is painted for it`);
  }));
});

// (what he drew goes on by itself, and the page has no word for how far. Until a reader tried it, Thu 31 Dec 2026, before it was live, the shape kept the sharp pictures of the moment before: the wheel turned in the Pattern, and stood on the shape, or was not there. And at an end that was chosen
// while one turned the page began to paint the sharp pictures anew in every sixtieth of a second, for as long as it stood there, and wore none of them)
test('a wheel that he drew is brought back beside a line, or taken away: the shape has it in each picture as the Pattern goes on, with the scissors and without, and stands sharp again once nothing moves', async () => {
  const draw = (tool, x, y, dx, dy) => [inPage(DO, `o.drawDo('tool', '${tool}')`), { act: 'down', x, y, type: 'mouse' }, ...Array.from({ length: 8 }, (_, i) => ({ act: 'move', x: x + (dx * (i + 1)) / 8, y: y + (dy * (i + 1)) / 8, type: 'mouse' })), { act: 'up', x: x + dx, y: y + dy, type: 'mouse' }, rest(4)];
  await Promise.all([[], [PRESS, rest(90)]].map(async (first) => {
    const drawn = [inPage(DO, "o.setMain('pattern'); o.drawDo('clear')"), ...rest(2), draw('pen', 0.42, 0.4, 0.1, 0.07), draw('wheel', 0.55, 0.45, 0.03, 0.02), inPage(DO, "o.drawDo('undo'); o.setMain('surface')"), rest(60)].flat(3);
    const [, , [still], [turns, , , , , , given], [chosen, painted], [then]] = await walk('laptop', 'k=3333&print=draw', [...drawn, ...first.flat(), inPage(SAYS), inPage(LOOK), inPage(SAYS), inPage(DO, "o.drawDo('redo')"), looks(60), inPage(SAYS), inPage(CHOOSE, { f: 0 }), looks(60), inPage(SAYS), inPage(CHOOSE, null), inPage(DO, "o.drawDo('undo')"), rest(60), inPage(LOOK), inPage(SAYS)]), words = first.length ? 'under the scissors' : 'without them';
    assert.equal(still, '#', `${words}: the line alone, at rest`);
    assert.ok(!turns.slice(3).includes('#') && given > 50, `${words}: a second of the wheel: ${turns}, and ${given} pictures of it`); assert.ok(!chosen.slice(3).includes('#') && !painted, `${words}, and an end is chosen: ${painted} sharp pictures are painted, ${chosen}`);
    assert.equal(then, '#', `${words}: and the line alone again`);
  }));
});

// (there the page draws with its programs, too, and the shape has let go of its picture)
test('the Pattern in front for some seconds at rest, and the Surface again: the shape is given its picture, and has its sharp ones', async () => {
  for (const [device, address] of [['laptop', 'k=oo&print=pebbles'], ['pixel-10', 'k=2222&e=05.0_2_0_1&print=weave']]) for (const n of [90, 160, 260]) {
    const [, , [, , , , , , given], [then]] = await walk(device, address, [inPage(DO, "o.setMain('pattern')"), rest(n), inPage(SAYS), inPage(DO, "o.setMain('surface')"), rest(3), inPage(SAYS), rest(60), inPage(LOOK), inPage(SAYS)]);
    assert.ok(given > 0, `${address} on the ${device}, after ${n} pictures`); assert.equal(then, '#', `${address} on the ${device}, after ${n} pictures`);
  }
});

// (the name of an open funnel stands at the copy of it whose waist is nearest to the middle, and goes with that copy. On 22f, as it opens, the waist of two goes through the very middle, and the last digit of a number said which of them it was: the shape's
// own pictures lend the view and give it back, and with that digit the small pane had lost its f, half a second after the press or with the next choice, until Thu 31 Dec 2026)
test('the names in the small pane stand as the shape rests beside it, and after an end has been chosen and let go', async () => {
  const NAMES = (o) => JSON.stringify(o.names().filter((name) => name.seen > 0.01).map(({ kind, f }) => kind + f).sort());
  await Promise.all(['k=22f&print=pebbles', 'k=2f*&print=weave', 'k=fff&print=chain'].map(async (address) => {
    const [, first, rested, after] = await walk('laptop', address, [PRESS, rest(8), inPage(NAMES), rest(200), inPage(NAMES), inPage(CHOOSE, { f: 0 }), rest(20), inPage(CHOOSE, null), rest(80), inPage(NAMES)]);
    assert.ok(first.some((name) => name[0] === 'n'), `${address}: a funnel has its name, ${first}`); assert.deepEqual([rested, after], [first, first], address);
  }));
});
