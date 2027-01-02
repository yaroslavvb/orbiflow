// pattern-draws-page.test.js — how often the Pattern is drawn in one picture while the scissors are on, on the whole built page in Node (tools/lib/page-twin/).
// A flat shape has a picture of its own then, with no names and a weave strand by strand, painted on the very stage that the small pane shows (src/torus-print.js, paint; src/page-loop.js, takePatternsTurn). Until Wed 30 Dec 2026 the pane's
// was drawn first, and once more after the shape's: three in each picture under a slider, on a phone too, where nobody sees the pane. The Twist of 2222 in the Pebbles went at 19 to 25 pictures a second on his phone (Wed 23 Dec 2026).
// Counted, and never timed. That each of them is the picture that it was, Chrome has to say.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pattern-draws-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;                                // (the runner would take the build for a test)
const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });

// ---- what is asked of the page: written here as functions, and run there
/** From here on each picture of the page has a line: how many names each drawing of the Pattern was given, in their order, whether it was exposed to a motion (moved) and whether it was one at rest; and after how many of them the figure was given its print. */
const WATCH = (o) => {
  const { disc, stage } = o, draw = disc.draw, wear = stage.setTorusTile, W = (window.watched = { lines: [], read: 0, next() { W.lines.push({ names: [], worn: [], moved: [], rest: [] }); }, now: () => W.lines.at(-1) });
  W.next();
  disc.draw = (a) => { const r = draw(a); W.now().names.push((a.names ?? []).filter(Boolean).length); W.now().moved.push(!!a.motion); W.now().rest.push(!!a.rest); return r; };
  // (which drawing it was read from: the last before its canvas took it over)
  const P = CanvasRenderingContext2D.prototype, lay = P.drawImage, pane = document.getElementById('stage2');
  P.drawImage = function (from, ...more) { if (from.nodeType && pane.contains(from) && !pane.contains(this.canvas)) W.read = W.now().names.length; return lay.call(this, from, ...more); };
  stage.setTorusTile = (tile, ...more) => { if (tile) W.now().worn.push(W.read); return wear(tile, ...more); };
};
const inPage = (fn, ...given) => ({ act: 'run', js: `return (${fn})(o${given.map((v) => `, ${JSON.stringify(v)}`).join('')})` });
/** The next picture is a new line; and what is done in it. */
const NEXT = () => { window.watched.next(); }, PULL = (_, id, to) => { window.watched.next(); const el = document.getElementById(id); el.value = String(to); el.dispatchEvent(new Event('input', { bubbles: true })); };
const PRESS = (o, what, ...how) => { window.watched.next(); o[what](...how); }, SAYS = (o) => JSON.stringify([window.watched.lines.splice(0, window.watched.lines.length - 1), o.disc.names().map(({ a, seen }) => [a, seen])]);
const next = (n) => Array.from({ length: n }, () => inPage(NEXT)), pull = (id, from, to, n = 8) => Array.from({ length: n + 1 }, (_, i) => inPage(PULL, id, +(from + ((to - from) * i) / n).toFixed(3))), press = (...how) => inPage(PRESS, ...how), says = [inPage(NEXT), inPage(SAYS)];
/** A walk under the scissors, with the Surface in front: what each `says` in it gave, [the lines since the last one, the names as they stand]. */
async function walk(device, address, steps) {
  assert.equal(build.status, 0, build.stderr);
  const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'the drawings of a picture', device, address: `#${address}&dec=1&tab=surface&marks=0`, theme: 'dark', brief: true, steps: [...Array.from({ length: 80 }, () => ({ act: 'rest' })), inPage(WATCH), ...steps.flat()] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "[')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
const CUT = 'k=2222&e=01.32_2_0_1', FLAT = [[`${CUT}&print=pebbles`, 'len1', 1.2, 3], [`${CUT}&print=weave`, 'tw1', 0.1, 0.4], ['k=*2222&print=rings', 'len1', 1, 2], ['k=xx&print=weave', 'len1', 1, 2], ['k=o&print=chain', 'len1', 1, 2]];

test('under a slider on a phone, where nobody sees the small pane, the Pattern is drawn once in a picture: for the shape, with no name on it', async () => {
  for (const [address, id, from, to] of FLAT) {
    const [[lines]] = await walk('pixel-10', address, [pull(id, from, to), says]), drawn = lines.filter((l) => l.names.length);
    assert.ok(drawn.length >= 8, `${address}: ${drawn.length} pictures`);
    for (const l of drawn) assert.deepEqual([l.names, l.worn], [[0], [1]], `${address}: the names in each of its drawings, and which one the shape was given`);
  }
});

test('beside the small pane it is drawn twice: first for the shape, and then as the pane shows it, with its names, which stays', async () => {
  for (const [address, id, from, to] of FLAT) {
    const [[lines]] = await walk('laptop', address, [pull(id, from, to), says]), drawn = lines.filter((l) => l.names.length);
    assert.ok(drawn.length >= 8, `${address}: ${drawn.length} pictures`);
    for (const l of drawn) assert.ok(l.names.length === 2 && l.names[0] === 0 && l.names[1] > 0 && `${l.worn}` === '1', `${address}: ${JSON.stringify(l)}`);
  }
});

test('and so it is with whatever comes in the middle of a pull: another print, the light theme, the scissors away and on again, a cut joined', async () => {
  for (const [device, most] of [['pixel-10', 1], ['laptop', 2]]) {
    const [[lines]] = await walk(device, `${CUT}&print=pebbles`, [pull('len1', 1.2, 2, 4), press('setPrint', 'weave'), pull('len1', 2, 2.4, 4), press('setTheme', 'light'), pull('len1', 2.4, 2.2, 4), press('setDecompose', false), next(20), press('setDecompose', true), next(20), pull('tw1', 0.1, 0.3, 4), press('join', 1), next(40), says]);
    const often = Math.max(...lines.map((l) => l.names.length));
    assert.equal(often, most, `${device}: ${JSON.stringify(lines.filter((l) => l.names.length > most).slice(0, 4))}`);
    assert.ok(lines.filter((l) => l.worn.length).length >= 20, 'and the shape has its pictures');
  }
});

test('the tab pressed in the middle of a pull: the Pattern has its names in its first picture on a phone, and the shape has none in its next', async () => {
  const [[before], [first, names], [, later], [back]] = await walk('pixel-10', `${CUT}&print=pebbles`, [pull('len1', 1.2, 2, 6), says.slice(1), press('setMain', 'pattern'), says, next(30), says, press('setMain', 'surface'), pull('len1', 2, 1.4, 4), says]);
  assert.ok(before.every((l) => l.names.every((n) => n === 0)), 'none while the shape alone is drawn');
  assert.deepEqual(first.at(-1).names, [4], JSON.stringify(first));
  assert.ok(names.length === 4 && names.every(([a, s]) => a === 1 && s > 0), `each stands there at once: ${JSON.stringify(names)}`);
  assert.deepEqual(later, names, 'and stays');
  assert.ok(back.some((l) => l.worn.length) && back.every((l) => l.names.every((n) => n === 0)), JSON.stringify(back));
});

// (a name rides with its copy, and one that a slider carries farther than so much in a step has lost it, disc-paint-2d.js: until it was seen to here all four were gone in the first picture, and came as the page rested)
test('the Pattern in front, then the Surface and a long pull, and the Pattern again: all its names stand where they belong in its first picture, on a flat surface and on a hyperbolic one, in a print that the shape wears as a picture, as a rule, and in one that runs', async () => {
  const PLACES = (o) => JSON.stringify([o.disc.names().map(({ f, x, y, a }) => [f, Math.round(x), Math.round(y), a]).sort((p, q) => p[0] - q[0])]), places = inPage(PLACES);
  for (const [k, id, from, to, ...prints] of [[CUT, 'len1', 1.2, 3.6, 'pebbles', 'quotient'], ['k=oo', 'len2', 1, 5, 'pebbles', 'jets'], ['k=5555&p=01a.a23&c=3.23384_0.244_1', 'len1', 1, 6, 'pebbles']]) for (const print of prints) {
    const [[before], [first], [later]] = await walk('pixel-10', `${k}&print=${print}`, [press('setMain', 'pattern'), next(30), places, press('setMain', 'surface'), next(4), pull(id, from, to), press('setMain', 'pattern'), places, next(40), places]);
    assert.equal(first.length, 4, `${k}, ${print}: ${first.length} names`); assert.deepEqual(first, later, `${k}, ${print}: they stand there at once, and stay`); assert.notDeepEqual(first, before, `${k}, ${print}: the pull has moved them`);
  }
});

// A print that runs is read off the small pane as it stands there, and the names of the ends stand on the topmost canvas of that: until Wed 30 Dec 2026 a letter on a dark plate lay at each tip of 2222 in the four of them.
test('a shape in a print that runs is given what stands on the pane\'s canvas before the names are laid there; and on a phone, where nobody sees that pane, none are', async () => {
  // (the names are words on the topmost canvas of the pane, and go with it to whatever that is laid on. So many are on the picture that the shape is given, each time. The light theme has them laid anew)
  const LISTEN = () => {
    const P = CanvasRenderingContext2D.prototype, { fillText, drawImage, fillRect, clearRect } = P, top = document.getElementById('c2'), W = (window.heard = { laid: 0, handed: [] }), { disc, stage } = window.orbiflow, draw = disc.draw, wear = stage.setTorusTile;
    disc.draw = (o) => { top.words = 0; return draw(o); };
    P.fillText = function (...a) { if (this.canvas === top) { top.words++; W.laid++; } return fillText.apply(this, a); };
    P.drawImage = function (from, ...more) { this.canvas.words = Math.max(this.canvas.words ?? 0, from.words ?? 0); return drawImage.call(this, from, ...more); };
    P.fillRect = function (...a) { if (this.canvas !== top) this.canvas.words = 0; return fillRect.apply(this, a); };
    P.clearRect = function (...a) { if (this.canvas !== top) this.canvas.words = 0; return clearRect.apply(this, a); };
    stage.setTorusTile = (tile, ...more) => { if (tile) W.handed.push(tile.words ?? 0); return wear(tile, ...more); };
  };
  const HEARD = () => { const { laid, handed } = window.heard; window.heard.laid = 0; return JSON.stringify([[laid, handed.splice(0)]]); };
  for (const [print, device] of [['jets', 'laptop'], ['fluid', 'laptop'], ['waves', 'laptop'], ['draw', 'laptop'], ['jets', 'pixel-10'], ['draw', 'pixel-10']]) {
    const [[[laid, handed]], [[, later]]] = await walk(device, `${CUT}&print=${print}`, [inPage(LISTEN), press('setTheme', 'light'), next(40), inPage(HEARD), pull('len1', 1.2, 2, 6), next(3), inPage(HEARD)]), words = `${print} on the ${device}: ${laid} words laid, and so many on each picture of the shape: ${handed}; under a slider: ${later}`;
    if (device === 'laptop') assert.ok(laid >= 4, words); else assert.equal(laid, 0, words);
    assert.ok(handed.length && later.length >= 6 && [...handed, ...later].every((n) => n === 0), words);
  }
  // (and the tab brings them all at once, as in any print)
  const [[first, names]] = await walk('pixel-10', `${CUT}&print=jets`, [pull('len1', 1.2, 2, 6), press('setMain', 'pattern'), says]);
  assert.deepEqual(first.at(-1).names, [4]); assert.ok(names.length === 4 && names.every(([a]) => a === 1), JSON.stringify(names));
});

// (it goes with the largest copy of its funnel, disc-paint-2d.js, and 22f has two alike: which of them that is goes by the last digit, and where it was the other one as the tab was pressed the name was gone until the pattern was moved. On the page
// of before it was so on the Pixel 9 and in the frame, and not on the Pixel 10)
test('a page that opens with the Surface in front: the first look at the Pattern has the name of a funnel, too, on each of the phones', async () => {
  const NAMED = (o) => JSON.stringify(o.disc.names().map(({ kind, a }) => [kind, a]).sort());
  for (const device of ['pixel-10', 'pixel-9', 'pixel-10-frame']) {
    const [names] = await walk(device, 'k=22f&print=pebbles', [press('setMain', 'pattern'), inPage(NAMED)]);
    assert.deepEqual(names, [['n', 1], ['p', 1], ['p', 1]], device);
  }
});

test('a name that is half faded in as the tab goes to the Surface does not keep a phone drawing', async () => {
  const LEAVE = (o) => { window.watched.next(); if (!window.left && o.disc.fading()) { window.left = true; o.setMain('surface'); } }, LEFT = () => JSON.stringify([!!window.left]);
  const hand = (act, x) => ({ act, type: 'touch', x, y: 0.5 }), slid = [0.36, 0.45, 0.55, 0.62, 0.66, 0.68, 0.69].map((x) => hand('move', x));
  const [[left], [lines]] = await walk('pixel-10', `${CUT}&print=pebbles`, [press('setMain', 'pattern'), next(20), hand('down', 0.3), slid, hand('up', 0.69), Array.from({ length: 60 }, () => inPage(LEAVE)), inPage(LEFT), next(80), says]);
  assert.ok(left, 'it left in the middle of that'); assert.ok(lines.slice(-40).every((l) => !l.names.length), `and nothing is drawn at the end: ${JSON.stringify(lines.slice(-4))}`);
});

test('a hand slides the pane of a strip beside the Surface: what it shows is exposed to that motion, what the shape is given is not, and both are sharp once the hand has gone', async () => {
  const hand = (act, dx = 0) => ({ act, type: 'mouse', dx, dy: 0, ...(act === 'pointerdown' && { on: '#c2' }) }), going = Array.from({ length: 6 }, (_, i) => [inPage(NEXT), hand('pointerslip', 5 * (i + 1))]).flat();
  const [[lines], [rested]] = await walk('laptop', 'k=*%E2%88%9E%E2%88%9E&print=pebbles', [hand('pointerdown'), going, says, hand('pointerup', 30), next(120), says]), drawn = lines.filter((l) => l.moved.some(Boolean)), last = rested.filter((l) => l.names.length).at(-1);
  // (a line has two pictures here, the hand's step being one of its own)
  assert.ok(drawn.length >= 4, JSON.stringify(lines)); for (const l of drawn) assert.ok(l.moved.every((m, i) => m === (i % 2 === 1)) && l.worn.length === l.moved.length / 2 && l.worn.every((n, i) => n === 2 * i + 1), JSON.stringify(l));
  // (behind the last that it is given its sharp one is painted, a part in a frame, and the pane has its own picture back after each: flat-coat.js)
  const given = rested.filter((l) => l.worn.length).at(-1);
  assert.deepEqual([last.moved, last.rest, given.rest, given.worn], [[false, false], [true, true], [true, true], [1]], JSON.stringify([last, given]));
});

test('a pull that is over on a phone: the shape is given its picture once more when the page has come to rest, as without the scissors, and then no more is drawn', async () => {
  const [[pulled], [rested]] = await walk('pixel-10', `${CUT}&print=pebbles`, [pull('len1', 1.2, 2), next(60), says, next(60), says]);
  assert.deepEqual(pulled.filter((l) => l.worn.length).at(-1).rest, [true], JSON.stringify(pulled)); assert.ok(rested.every((l) => !l.names.length), JSON.stringify(rested));
});

// (the Quotient, in which the Surface opens, the Pants, and the Swirls and the Scrolls that a closed figure works out for itself: skin-print.js, skin-scrolls.js)
test('in a print that the shape wears as a rule the Pattern is not drawn on a phone under a slider, but once in a pull to say whether that moved anything in sight; and beside the small pane it is, once', async () => {
  // (`far`: the target on the card of a cut that moved with nothing of it in sight is lit. That goes by what the Pattern shows, page-cuts.js, hint; of ooo, from over its first handle, the second one's is out of sight)
  const FAR = () => JSON.stringify(['far', document.querySelectorAll('#cards .card .show[data-far="1"]').length]), far = inPage(FAR);
  for (const [k, print, id, from, to, lit] of [[CUT, 'quotient', 'len1', 1.2, 2, 0], [CUT, 'clocks', 'tw1', 0.1, 0.3, 0], ['k=oo', 'quotient', 'len2', 2, 3, 0], ['k=ooo&v=0_-1.5707963268_0.5554884231_1.5707963268', 'pants', 'len2', 2, 3, 1]]) {
    const pulled = pull(id, from, to), [[lines], [, is]] = await walk('pixel-10', `${k}&print=${print}`, [pulled, says, far]), often = lines.map((l) => l.names.length);
    assert.ok(often.length > 8 && often.reduce((a, b) => a + b) <= 1, `${k}, ${print}, on a phone: ${often}`);
    assert.equal(is, lit, `${k}, ${print}: the targets that are lit`);
  }
  const [[lines]] = await walk('laptop', `${CUT}&print=quotient`, [pull('len1', 1.2, 2), says]);
  assert.deepEqual(lines.filter((l) => l.names.length).map((l) => l.names), Array(lines.filter((l) => l.names.length).length).fill([4]), 'beside the pane'); assert.ok(lines.filter((l) => l.names.length).length >= 8);
  // the tab in the middle of a pull: all of the names at once, though nobody has drawn one since the page opened
  const [[first, names]] = await walk('pixel-10', `${CUT}&print=quotient`, [pull('len1', 1.2, 2, 6), press('setMain', 'pattern'), says]);
  assert.deepEqual(first.at(-1).names, [4]); assert.ok(names.length === 4 && names.every(([a, s]) => a === 1 && s > 0), JSON.stringify(names));
});

test('a window that grows until there is room for the small pane has the Pattern in it at once, with its names, though nothing else asks for a picture', async () => {
  for (const print of ['pebbles', 'quotient']) {
    const [[before], [grown, names]] = await walk('laptop', `${CUT}&print=${print}`, [{ act: 'size', dw: -900, dh: 0 }, next(20), says, { act: 'size', dw: 0, dh: 0 }, says]);
    assert.ok(before.every((l) => l.names.every((n) => n === 0)), `${print}, narrow: ${JSON.stringify(before)}`);
    assert.equal(grown.flatMap((l) => l.names).at(-1), 4, `${print}, wide: ${JSON.stringify(grown)}`); assert.ok(names.length === 4 && names.every(([a]) => a === 1), JSON.stringify(names));
  }
});

// (each is painted on the stage outside of any frame, seen from a place of its own: fine-coat.js, torus-print.js, paintApart. Until Wed 30 Dec 2026 a phone had the stage given back after each of them, too, though nobody sees it there)
test('at rest a hyperbolic shape on a phone has its sharp pictures, and the stage is given back once, after the last of them. The target of a cut that is pressed between two of them brings that cut to the middle all the same', async () => {
  const PRESSED = (o, id) => { const { painted, pictures } = o.motion.coat(); window.watched.next(); if (!window.aimed && painted > 0 && painted < pictures) { window.aimed = true; o.show(id); } };
  const LIES = (o, id) => JSON.stringify([!!window.aimed, ...o.scene().lines.filter((l) => String(l.c) === String(id)).map((l) => Math.abs(l.n[2])).sort((a, b) => a - b).slice(0, 1)]), SAYS_COAT = (o) => JSON.stringify(Object.values(o.motion.coat()));
  for (const [address, id] of [['k=oo&print=pebbles', 2], ['k=of&print=rings', 1]]) {
    const [[lines], [on, pictures, painted]] = await walk('pixel-10', address, [press('setTheme', 'light'), next(60), says, inPage(SAYS_COAT)]), drawn = lines.flatMap((l) => l.names);
    assert.ok(on && painted === pictures && pictures > 2, `${address}: ${painted} of ${pictures} are painted`);
    assert.equal(drawn.filter((n) => n === 0).length, pictures, `${address}: ${drawn}`); assert.equal(drawn.slice(drawn.indexOf(0)).filter((n) => n > 0).length, 1, `${address}: and once more as the page has it, at the end: ${drawn}`);
    const [[aimed, off]] = await walk('pixel-10', address, [press('setTheme', 'light'), Array.from({ length: 90 }, () => inPage(PRESSED, id)), press('setTheme', 'dark'), inPage(LIES, id)]);
    assert.ok(aimed, 'it was pressed between two'); assert.ok(off < 0.01, `${address}: the line of the cut lies ${off} from the middle`);
  }
});
