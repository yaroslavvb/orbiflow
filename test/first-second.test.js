// first-second.test.js: the first seconds of a visit on a graphics card that has never met the page's programs: the whole page of this tree, in
// Node, on a card with time in it (tools/cold-opening.mjs), which links in its line, as his Pixel 10 does, or beside it, as a Mac's.
//
// The telemetry of 24 to 26 Dec 2026: at the first visit after each release the page on that phone stood for 0.3 to 1.6 s before its first
// picture, and the Jets once for 0.40 to 0.67 s within half a second after it: 25 to 41 pictures, where later visits lost 1 to 4. And the first press of the
// Surface stood for 0.2 s on his M5, and for 0.5 s on a visitor's card. COLD_PAGE=<a built page> tries another one than this tree's.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOLS = fileURLToPath(new URL('../tools/', import.meta.url)), env = { ...process.env };
delete env.NODE_TEST_CONTEXT;                                // (the runner would take a tool for a test)
let dir = '';
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
/** The page of this tree, built once for this file. */
function builtPage() {
  if (process.env.COLD_PAGE) return process.env.COLD_PAGE;
  if (!dir) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-second-'));
    const build = spawnSync(process.execPath, [path.join(TOOLS, 'build.mjs'), '--no-minify', '--skip-gen', '--quiet', '--out', path.join(dir, 'page.html')], { encoding: 'utf8', env });
    assert.equal(build.status, 0, build.stderr);
  }
  return path.join(dir, 'page.html');
}
/** The visits of one run of the tool, each { firstAt, told, waits, stands, errors }. */
const opened = (...args) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [path.join(TOOLS, 'cold-opening.mjs'), builtPage(), '--json', ...args], { env });
  let out = '', err = '';
  child.stdout.on('data', (s) => { out += s; }); child.stderr.on('data', (s) => { err += s; });
  child.on('close', (code) => (code ? reject(new Error(err || `exit ${code}`)) : resolve(JSON.parse(out))));
});
const PICTURE = 1000 / 60, longest = (stands) => Math.max(0, ...stands.map((s) => s.ms)), lost = (stands) => stands.reduce((n, { ms }) => n + Math.round(ms / PICTURE) - 1, 0);
/** What the page asked of the card behind something that was being made there: the passes of a picture alone take it up to 15 ms here. (The size of a canvas is asked for behind the first step's as well.) */
const asked = ({ waits }, from = -Infinity, to = Infinity) => waits.filter((w) => w.at >= from && w.at < to && w.ms > PICTURE && !(w.picture <= 0 && /size of the canvas/.test(w.asked))).map((w) => `${w.asked}: ${w.ms.toFixed(0)} ms at ${w.at.toFixed(0)}`);
const links = ({ told }, to = Infinity) => told.filter((x) => x.what === 'link' && x.at >= 0 && x.at < to);
/** The long ones among those that no picture waits for. (What is asked for, as the meter's own are, comes in a batch: shader-compile.js.) */
const long = (list) => list.filter((x) => x.size >= 3000 && !x.by.includes('stageSlice')).map((x) => `${x.on}, ${x.size} signs at ${x.at.toFixed(0)} ms`);

test('on a card that links in its line the page never stands for an answer, and no picture of the Jets for what nobody has asked for: the home view, a flat surface and a ball', async () => {
  const runs = await Promise.all([[], ['--address', '#k=632&print=jets'], ['--address', '#k=*532&print=jets']].map((at) => opened('--seconds', '2.5', ...at)));
  for (const [i, [visit]] of runs.entries()) {
    const name = ['home', '632', '*532'][i];
    assert.deepEqual(visit.errors, [], name);
    assert.ok(visit.firstAt > 1000 && visit.told.length > 40, `${name}: a card that has much to make, or nothing is tried here`);
    assert.deepEqual(asked(visit), [], `${name}: what the page stood for`);
    assert.deepEqual(long(links(visit)), [], `${name}: long programs that were linked ahead of any need`);
    assert.ok(longest(visit.stands) < 4 * PICTURE + 0.01 && lost(visit.stands) < 15, `${name}: ${lost(visit.stands)} pictures lost, the longest stand ${longest(visit.stands).toFixed(0)} ms`);
  }
});

// (their first pictures come with the painters of the marks beside them, which open a context each, and ask what the card can draw into. Before, the page stood for 3.3, 2.1 and 1.9 s in these three)
test('nor does it stand as another print opens there: the Fluid, the Ripples, the Quotient', async () => {
  const names = ['fluid', 'waves', 'quotient'], runs = await Promise.all(names.map((name) => opened('--seconds', '2.5', '--address', `#k=3333&print=${name}`)));
  assert.deepEqual(runs.map(([visit], i) => [names[i], visit.errors, asked(visit)]), names.map((name) => [name, [], []]));
  for (const [i, [{ told }]] of runs.entries()) assert.ok(told.some((x) => x.what === 'draw' && x.on === 'chain-gl'), `${names[i]}: the marks have their painter`);
});

// (Mon 28 Dec 2026: at 15,000 times by the rim no chart can tell a slide to the shutter's passes, and the display exposes it, in a program of its own. The first hand asked for it: 40 sharp pictures, and then a stand of 333 ms in the middle of the drag)
test('where the Jets are seen so deep that the display itself exposes a slide, its program is made while the picture stands; and nowhere else', async () => {
  const views = ['&lz=9.6&dr=0.97&da=0.6', '&lz=3.2&dr=0.9', ''], runs = await Promise.all(views.map((view) => opened('--seconds', '2', '--device', 'laptop', '--links', 'beside', '--address', `#k=3333&print=jets${view}`)));
  assert.deepEqual(runs.map(([{ told, errors }]) => [errors, told.filter((x) => x.what === 'link' && x.by.includes('prepareDeepSlide')).length]), [[[], 1], [[], 0], [[], 0]]);
});

// (there it stood for 0.12 s with a cusp to come, and for 0.15 from a flat surface to a hyperbolic one)
test('nor as another surface is chosen under the running Jets', async () => {
  const ways = [['#k=*642&print=jets', '#k=23i&print=jets'], ['#k=632&print=jets', '#k=3333&print=jets']], runs = await Promise.all(ways.map(([from, to]) => opened('--seconds', '3', '--address', from, '--go', `${to}@800`)));
  assert.deepEqual(runs.map(([visit], i) => [ways[i][1], visit.errors, asked(visit)]), ways.map(([, to]) => [to, [], []]));
  assert.ok(runs.every(([visit], i) => decodeURI(`#${visit.address}`).startsWith(ways[i][1].split('&')[0])), `there: ${runs.map(([visit]) => visit.address)}`);
});

test('what that card has made is made ahead again on the next visit, and costs nothing; and one that links beside its line has all of it ahead on the first', async () => {
  // (on the first the Surface is pressed, and what it is drawn with is made then)
  const press = ['--press', '#tab-surface@2400'], [[first, next], [mac]] = await Promise.all([opened('--seconds', '4', '--visits', '2', ...press), opened('--seconds', '2.5', '--device', 'laptop', '--links', 'beside')]);
  const worn = (visit) => links(visit, 2400).filter((x) => x.on === 'c3'), isPrint = (x) => x.size > 25000;
  assert.ok(!worn(first).some(isPrint), 'the program by which the Surface wears a print');
  for (const [name, visit] of [['the next visit', next], ['a Mac', mac]]) assert.ok(worn(visit).some(isPrint) && worn(visit).length >= 13, `${name}: that one, and all others of the Surface`);
  assert.ok(links(mac).some((x) => x.on === 'fluid-gl' && isPrint(x)), 'and what a picture of the other geometry is drawn with');
  assert.deepEqual([asked(next, -Infinity, 2400), lost(next.stands.filter((x) => x.at < 2400))], [[], 0]);
});

test('on the card that links in its line what a surface of the other geometry is drawn with is made while the catalogue is open, once that has come up', async () => {
  const [visit] = await opened('--seconds', '3', '--press', '#famous-key@600');
  assert.deepEqual([visit.errors, asked(visit), long(links(visit, 1600))], [[], [], []]);
  const made = links(visit).filter((x) => x.on === 'fluid-gl' && x.at > 1600);
  assert.ok(made.some((x) => x.size > 25000), `made then: ${made.map((x) => x.size)}`);
  for (let i = 1; i < made.length; i++) assert.ok(made[i].picture > made[i - 1].picture, 'one after another, with pictures between them');
});

// (what is linked is finished together: at one program a turn the last of the stage's fifteen came after this mouse had, Mon 28 Dec 2026, and a question to this card waits for a picture's work each time)
test('the first press of the Surface: a finger has its programs begun as it comes down, a mouse that rests on the tab has them drawn with, and the page stands for no answer', async () => {
  const [[phone], [mac], [passes]] = await Promise.all([
    opened('--seconds', '3', '--press', '#tab-surface@1500'),
    opened('--seconds', '3', '--device', 'laptop', '--links', 'beside', '--hover', '#tab-surface@1500', '--press', '#tab-surface@1800'),
    opened('--seconds', '2.5', '--device', 'laptop', '--links', 'beside'),
  ]);
  const drawn = ({ told }) => told.find((x) => x.what === 'draw' && x.on === 'c3' && x.size > 25000);
  assert.ok(drawn(phone) && !drawn(phone).isAhead, 'the phone has its figure');
  assert.deepEqual([asked(phone, 1500), asked(mac, 1500)], [[], []]);
  assert.ok(drawn(mac).isAhead && drawn(mac).at < 1800, `the print's program is drawn with before the press: at ${drawn(mac).at.toFixed(0)}`);
  assert.equal(drawn(passes), undefined, 'and not before a hand comes, under a print that never rests');
  // (a visit stood for each of those programs, 13 to 15 ms: 14 times in this half of a second)
  const stood = passes.waits.filter(({ by }) => by.some((x) => x.includes('finishSome')));
  assert.ok(stood.length <= 2, `the stage's programs are asked for ${stood.length} times where the card has a picture's work before the question`);
});

// (out of the running Jets, which never rest, a press found nothing made until Sun 27 Dec 2026: the canvas's painter stood in for the print's own for 0.9 s on
//  this card, softer, and then it jumped. LISTED in src/plan-pane.js names what the short list's prints are drawn with: a print that needs more than that shows here)
test('another print out of the running Jets comes at once and by its own painter: what its first picture is drawn with is made while the list is open', async () => {
  const cases = [['*642', 'quotient'], ['*642', 'weave'], ['*642', 'clocks'], ['632', 'quotient'], ['632', 'weave'], ['*532', 'weave']];
  const runs = await Promise.all(cases.map(([sig, print]) => opened('--seconds', '3.6', '--device', 'laptop', '--links', 'beside', '--address', `#k=${sig}&print=jets`, '--press', '#print-pick@600', '--press', `.print-opt[data-print="${print}"]@3000`)));
  for (const [i, [visit]] of runs.entries()) {
    const name = `${cases[i][1]} on ${cases[i][0]}`, isFirst = (x) => x.at >= 2990 && x.at < 3000 + 2 * PICTURE;
    assert.deepEqual(visit.errors, [], name);
    const made = visit.told.filter((x) => x.what === 'link' && x.on === 'chain-gl' && x.at > 600 && x.at < 3000).length;
    assert.ok(made >= (cases[i][0] === '*532' ? 4 : 5), `${name}: ${made} programs of the pattern's painter are made while the list is open, and the canvas's would have to stand in for it`);
    // (what a painter makes between two pictures for the first turn of a hand is none of it: drainSlack, loop.js)
    assert.deepEqual(visit.told.filter((x) => x.what === 'draw' && !x.isAhead && !x.by.includes('drainSlack') && isFirst(x)).map((x) => `${x.on}, ${x.size} signs, by ${x.by.slice(0, 9).join(' < ')}`), [], `${name}: what its first pictures draw with for the first time`);
    // (a look of the page's meter comes in a rhythm of its own, and beside a program that is being linked it waits: at a press at 3.1 s it did so on 28 Dec 2026, and since the Jets' programs are some signs longer at this one)
    assert.deepEqual(asked({ waits: visit.waits.filter((w) => isFirst(w) && !(w.asked === 'getBufferSubData' && w.ms < 2 * PICTURE)) }), [], `${name}: what the page stands for in them`);
  }
});

test('and on a card that links in its line nothing is made for the open list but what it has made before, and the picture under it goes on', async () => {
  const [[first, next], [alone]] = await Promise.all([opened('--seconds', '2.5', '--visits', '2', '--press', '#print-pick@600'), opened('--seconds', '2.5')]), late = (visit) => lost(visit.stands.filter((x) => x.at > 600));
  const since = (visit, what) => visit.told.filter((x) => x.what === what && x.at > 600 && /^(chain-gl|clocks)/.test(x.on));
  assert.deepEqual([since(first, 'link'), since(first, 'draw')], [[], []]);
  // (how many the Jets lose by themselves is theirs: one here in the afternoon of Sun 27 Dec 2026, and two that evening, for a meter's program)
  assert.ok(late(first) <= late(alone), `no picture but those that the Jets lose without a list: ${late(first)} lost, and ${late(alone)}`);
  assert.ok(late(next) <= 2, `the next visit: ${late(next)} lost`);
});
