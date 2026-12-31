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
/** Does the shape wear its sharp pictures, in each picture of the page from here on; and how many of them have been painted, of what is chosen in the Pattern (`lit`) or not. */
const WATCH = (o) => {
  const { stage, disc } = o, W = (window.watched = { seen: '', painted: 0, lit: 0 }), { setFine, layTile } = stage, draw = disc.draw; let chosen = 0;
  disc.draw = (a) => { chosen = (a.sel?.cones.size ?? 0) + (a.sel?.cuts.size ?? 0); return draw(a); };
  const count = () => { W.painted++; if (chosen) W.lit++; };
  stage.setFine = (k, picture) => { if (picture) count(); return setFine(k, picture); }; stage.layTile = (...a) => { count(); return layTile(...a); };
};
const LOOK = (o) => { const c = o.motion.coat(); window.watched.seen += c.on || c.flat.on ? '#' : '.'; };
/** → [what it wore, a sign a picture: # its sharp ones, how many were painted meanwhile, of which with what is chosen, so many the shape has, and what the page says: px of the screen to one, and the word] */
const SAYS = (o) => { const W = window.watched, c = o.motion.coat(), { ppt, grade } = o.fidelity.get(), said = [W.seen, W.painted, W.lit, c.on ? c.pictures : c.flat.parts, ppt, grade]; Object.assign(W, { seen: '', painted: 0, lit: 0 }); return JSON.stringify(said); };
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
    const [[, , , , before], [pressed], [then, painted, , pictures, ppt, grade]] = await walk(device, address, [PRESS, looks(90), inPage(SAYS), looks(420), inPage(SAYS)]), words = `${address} on the ${device}`;
    assert.ok(goes(`#${pressed}`) === 1 && pressed.endsWith('#'), `${words}, 1.5 s from the press on: ${pressed}`);
    assert.equal(without(then), 0, `${words}, in the seven seconds after that: ${goes(`#${then}`)} times soft, for ${without(then)} pictures`);
    // (what the page makes ready has the Pattern painted for as long as it goes on, and they are painted over once behind it)
    assert.ok(pictures > 0 && painted <= 2 * pictures, `${words}: ${painted} painted of ${pictures}`);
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
