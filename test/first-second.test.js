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
import { SHIPPED } from '../src/film-list.js';
import { COARSE, wordOf } from '../tools/films.mjs';
import { zoomPasses } from '../src/fluid-zoom-step.js';
import { ZOOM_PASSES } from '../src/fluid-flat-zoom-shaders.js';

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
/** What the page asked of the card behind something that was being made there: the passes of a picture alone take it up to 15 ms here. */
const asked = ({ waits }, from = -Infinity, to = Infinity) => waits.filter((w) => w.at >= from && w.at < to && w.ms > PICTURE).map((w) => `${w.asked}: ${w.ms.toFixed(0)} ms at ${w.at.toFixed(0)}`);
const links = ({ told }, to = Infinity) => told.filter((x) => x.what === 'link' && x.at >= 0 && x.at < to);
/** One of those that only a picture that moves is drawn with: they have 19,770 signs and more on ∗642, 25,761 on ∗442. (The finer window's ink, which a zoomed view lays from its first second on, has 16,959 since the slim streams of Wed 30 Dec 2026, and had 15,515.) */
const isOfMotion = (x) => x.on === 'fluid-gl' && x.size > 18000;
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

// (a reader's find, before it was live: the two programs that make the pictures of a time reversal the sooner were begun under the first pictures of a film that is known. This card stood for them four times for 0.1 to 0.14 s, its page once for 0.14 for whether it takes a depth beside a picture, the film came half a second
//  later, and who came back had the longer of the two made anew under the pictures of every visit: the two tests of that are below. And the first picture of the film was a first draw, for the program had been drawn with ahead with a depth beside it, and that picture had none yet: Thu 31 Dec 2026)
test('what makes the pictures of a time reversal the sooner holds none of a film that is known: a stranger has it once a picture has moved, who comes back and a card that links beside its line after a second of pictures; where the film is to be solved it comes meanwhile, as the picture stands', async () => {
  const known = '#k=*642&print=jets&tc=c2.0.0.1_t2.0.0.r1', unkept = 'k=2222&tc=t2.0.r0', free = ({ told }, what) => told.filter((x) => x.what === what && x.on === 'fluid-gl' && x.by.includes('freeProgram')), late = (visit) => visit.told.filter((x) => x.at > 0 && x.on === 'fluid-gl' && x.what === 'draw' && !x.isAhead && x.size > 7000).map((x) => `${x.size} signs at ${x.at.toFixed(0)}`);
  assert.ok(!SHIPPED.has(wordOf(unkept + COARSE)), 'the view that is to be solved has no kept flow');
  const [[looked], [dragged], [back], [held], [mac], [solved], [ball]] = await Promise.all([
    opened('--seconds', '4', '--pass', '0.2', '--address', known), opened('--seconds', '5', '--pass', '0.2', '--address', known, '--drag', '1500'), ...[[], ['--drag', '900']].map((acts) => opened('--seconds', '5', '--pass', '0.2', '--back', '--address', known, ...acts)), opened('--seconds', '4', '--device', 'laptop', '--links', 'beside', '--address', known),
    ...[`#${unkept.replace('&', '&print=jets&')}`, '#k=432&print=jets&tc=t2.r0.0'].map((at) => opened('--seconds', '6', '--pass', '0.2', '--address', at)),
  ]);
  for (const [name, visit] of Object.entries({ looked, dragged, back, held, mac, solved, ball })) assert.deepEqual([name, visit.errors, asked(visit).filter((x) => !x.startsWith('has it linked')), late(visit)], [name, [], [], []]);
  assert.deepEqual([asked(looked), free(looked, 'link').length, free(looked, 'draw').length], [[], 0, 0], 'a stranger who only looks');
  // (nor does the first picture wait for them: 0.48 s of this card)
  assert.ok(looked.firstAt < 3200 && longest(looked.stands) < 4 * PICTURE && lost(looked.stands) <= 12, `the first picture after ${looked.firstAt.toFixed(0)} ms, ${lost(looked.stands)} pictures lost, the longest stand ${longest(looked.stands).toFixed(0)} ms`);
  // (its film is there 0.6 s after the first picture. A drag takes 0.51 s, and none is made under it)
  for (const [name, visit, from] of [['one who has moved the picture', dragged, 2010], ['who comes back', back, 950], ['and has a finger on it by then', held, 1410], ['a Mac', mac, 950]]) assert.ok(free(visit, 'draw').length === 2 && free(visit, 'draw').every((x) => x.isAhead && x.at >= from), `${name}: ${free(visit, 'draw').map((x) => x.at.toFixed(0))}`);
  for (const visit of [solved, ball]) assert.ok(free(visit, 'draw').length === 2 && free(visit, 'draw').every((x) => x.isAhead), 'and a solve has them on its way');
});

// (their first pictures come with the painters of the marks beside them, which open a context each, and ask what the card can draw into. Before, the page stood for 3.3, 2.1 and 1.9 s in these three)
test('nor does it stand as another print opens there: the Fluid, the Ripples, the Quotient', async () => {
  const names = ['fluid', 'waves', 'quotient'], runs = await Promise.all(names.map((name) => opened('--seconds', '2.5', '--address', `#k=3333&print=${name}`)));
  assert.deepEqual(runs.map(([visit], i) => [names[i], visit.errors, asked(visit)]), names.map((name) => [name, [], []]));
  for (const [i, [{ told }]] of runs.entries()) assert.ok(told.some((x) => x.what === 'draw' && x.on === 'chain-gl'), `${names[i]}: the marks have their painter`);
});

// (his ask of Mon 28 Dec 2026 of a view that he had found: "slow to open … on the phone first time I boot it up (compiling kernels, and then solving for equations)". Its first picture, and the solve after it, waited for 4.3 s here,
// 2.3 of them for programs that draw nothing until somebody turns the sphere; ∗642's for 3.9, and 1.7)
const FOUND = '#k=*442&chart=inverted&print=jets&tc=c2.1.0.0_t2.r0.0.0&v=-2_0_0&ball=0.999999_0.0000028_-0.0013702_0.0001575&z=1.751&pan=-0.2133567_-0.0049849&at=k2';
// (his ask of Wed 23 Dec 2026, "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches". What is seen in the window of that view is the film's, and the four programs of the window's own ink were made too, and waited for: his phone stood for them for half a second after each release that had
//  changed them, and lost 58 pictures in four seconds here, for 13 without: Thu 31 Dec 2026)
test('a window over his view of ∗442, whose film is known, comes with the one program that shows the film; what its own ink is laid and carried by a card that links beside its line has linked, and none has drawn with it until the assignment is about to change. A card that has kept all of it makes the window whole, before the film is there', async () => {
  const ofWindow = ({ told }, what, to = Infinity) => told.filter((x) => x.at < to && x.on === 'fluid-gl' && x.what === what && x.by.some((name) => /(^|\.)(warmStep|warmForFilm|showFilm)$/.test(name))).length;
  const near = '#k=2222&print=jets&tc=c2.0.0.1_t2.0.0.r0&z=9', disc = '#k=*642&print=jets&tc=c2.0.0.1_t2.0.0.r1&z=3', phone = ['--seconds', '4', '--pass', '0.2', '--address'], mac = ['--seconds', '6', '--device', 'laptop', '--links', 'beside', '--address'];
  const twice = ['--visits', '2', '--again', '0.5'], all = (await Promise.all([[...phone, FOUND], [...phone, near], [...phone, disc, ...twice], [...mac, FOUND], [...phone, FOUND, '--press', '#print-tc@2500', ...twice]].map((at) => opened(...at)))).flat(), [his, , , , , card, again] = all;
  // (all that a window of the plane has: what shows the film, what lays its own ink, and the passes that fill it and carry that. The one that fills it draws into two kinds of picture; by it in the disc the film's inks are brought over to the window's own frame too)
  const whole = 2 + zoomPasses(ZOOM_PASSES, false).length;
  assert.deepEqual(all.slice(0, 5).map((x) => [ofWindow(x, 'link'), ofWindow(x, 'draw')]), [[1, 1], [1, 1], [2, 3], [2, 3], [whole, 1]], 'on the phone, there on the plane, in the disc and in that once more, and on a Mac');
  // (the card of "Time + Color" is opened, by which the film may go: the others come, one in a picture)
  assert.deepEqual([[2500], [Infinity]].map(([to]) => [ofWindow(card, 'link', to), ofWindow(card, 'draw', to)]), [[1, 1], [whole, whole + 1]], 'the assignment\'s card is opened');
  // (its next visit: the film is there 0.6 s after the first picture)
  assert.deepEqual([ofWindow(again, 'link', 500), ofWindow(again, 'draw', 500)], [whole, whole + 1], 'who comes back after that');
  assert.ok(lost(his.stands) <= 24, `${lost(his.stands)} pictures lost`);
  // (whether one is linked is asked behind the passes of the picture before, which take all of the time that there is at the size of a laptop here)
  assert.deepEqual(all.map((x) => [x.errors, asked(x).filter((what) => !what.startsWith('has it linked'))]), all.map(() => [[], []]));
});

test('the first picture waits for no program that only a picture that moves is drawn with; those come once it has moved, each once, and until then it is drawn without them', async () => {
  const views = [[FOUND.replace(/&tc=[^&]*/, ''), 2000, 5], ['#k=*642&print=jets', 2500, 2]], [looks, drags] = await Promise.all([[], ['--drag', '700']].map((acts) => Promise.all(views.map(([at]) => opened('--seconds', '7', '--address', at, ...acts)))));
  for (const [i, [at, soon, many]] of views.entries()) {
    const [looked] = looks[i], [dragged] = drags[i], name = at.slice(0, 24), isLong = isOfMotion;
    assert.deepEqual([looked.errors, dragged.errors, asked(looked), asked(dragged)], [[], [], [], []], name);
    assert.ok(looked.firstAt < soon, `${name}: the first picture after ${looked.firstAt.toFixed(0)} ms`);
    assert.deepEqual(looked.told.filter((x) => x.at > 0 && isLong(x)).length, 0, `${name}: nothing of it for one who only looks`);
    const links = dragged.told.filter((x) => x.what === 'link' && x.at > 0 && isLong(x));
    assert.equal(links.length, many, `${name}: ${links.map((x) => x.size)}`);
    assert.ok(links.every((x) => x.at > 700 + 510), `${name}: none under the hand: ${links.map((x) => x.at.toFixed(0))}`);
    assert.deepEqual(dragged.told.filter((x) => x.what === 'draw' && x.at > 0 && isLong(x) && !x.isAhead).map((x) => x.size), [], `${name}: each is drawn with ahead of the picture that needs it`);
  }
});

// (what brings the ink over to another grid is one of those that come later, and the quality steps down two seconds into this visit: asked for in that picture it held the page for 0.14 s)
test('the ink goes over to another grid once the program for it is there, and no picture waits for that', async () => {
  const [visit] = await opened('--seconds', '3', '--address', '#k=3333&chart=uhp&print=jets'), its = visit.told.filter((x) => x.on === 'fluid-gl' && x.at > 0 && x.size > 11000 && x.size < 12500);
  assert.deepEqual([visit.errors, asked(visit)], [[], []]);
  assert.deepEqual(its.map(({ what, isAhead }) => [what, !!isAhead]), [['link', false], ['draw', true], ['draw', true]]);
});

// (from the evening of Mon 28 Dec 2026 to the morning after they had it as a stranger has: the first drag in a view after a release went sharp to its end, and its ghosts were counted, on his laptop 8 in 29 pictures)
test('whoever was here before, with another build of the page, has it unasked within some seconds, and no later a first picture: the first drag finds it there; and so has everybody whose card links beside its line', async () => {
  const views = [[FOUND.replace(/&tc=[^&]*/, ''), 2000, 5], ['#k=*642&print=jets', 2500, 2]], ways = [['--back'], ['--links', 'beside']];
  const runs = await Promise.all(ways.flatMap((way) => views.map(([at]) => opened('--seconds', '8', '--drag', '6000', '--address', at, ...way))));
  for (const [i, [visit]] of runs.entries()) {
    const [at, soon, many] = views[i % 2], name = `${at.slice(0, 24)} ${ways[i >> 1].join(' ')}`, isLong = isOfMotion, after = visit.told.filter((x) => x.at > 0 && isLong(x)), held = after.filter((x) => i < 2 || x.what === 'draw');
    assert.deepEqual([visit.errors, asked(visit)], [[], []], name);
    assert.ok(visit.firstAt < soon, `${name}: the first picture after ${visit.firstAt.toFixed(0)} ms`);
    if (i < 2) assert.ok(held.filter((x) => x.what === 'link').length >= many - 1, `${name}: ${held.map((x) => x.size)}`);
    assert.ok(held.every((x) => x.at > 900), `${name}: nothing holds the card in the first second: ${held.map((x) => `${x.what} ${x.size} at ${x.at.toFixed(0)}`)}`);
    assert.deepEqual(after.filter((x) => x.at >= 6000).map((x) => `${x.what} ${x.size} at ${x.at.toFixed(0)}`), [], `${name}: all of it is there before the hand`);
    assert.ok(after.some((x) => x.what === 'draw'), `${name}: and has been drawn with`);
  }
});

test('the next visit has all of it before its first picture, and that comes no later', async () => {
  const [first, next] = await opened('--seconds', '9', '--visits', '2', '--address', FOUND, '--drag', '700');
  assert.deepEqual([next.errors, asked(next), next.told.filter((x) => x.what === 'link' && x.at > 0 && isOfMotion(x)).map((x) => x.size)], [[], [], []]);
  assert.ok(first.firstAt < 2300, `the first after ${first.firstAt.toFixed(0)} ms`);
  assert.ok(next.firstAt < 700 && next.firstAt < first.firstAt, `after ${next.firstAt.toFixed(0)} ms`);
});

// (Mon 28 Dec 2026: at 15,000 times by the rim no chart can tell a slide to the shutter's passes, and the display exposes it, in a program of its own. The first hand asked for it: 40 sharp pictures, and then a stand of 333 ms in the middle of the drag)
test('where the Jets are seen so deep that the display itself exposes a slide, its program is made while the picture stands; and nowhere else', async () => {
  const views = ['&lz=9.6&dr=0.97&da=0.6', '&lz=3.2&dr=0.9', ''], runs = await Promise.all(views.map((view) => opened('--seconds', '2', '--device', 'laptop', '--links', 'beside', '--address', `#k=3333&print=jets${view}`)));
  assert.deepEqual(runs.map(([{ told, errors }]) => [errors, told.filter((x) => x.what === 'link' && x.by.includes('prepareDeepSlide')).length]), [[[], 1], [[], 0], [[], 0]]);
});

// The telemetry's episode 47193 and nine more first visits from iPhones in the seven days before Wed 30 Dec 2026: 70 to 240 pictures lost in their first seven seconds, with a stand of 0.3 to 0.9 s among them, in one of 760 ms the page's own script had 2 to do. What a program draws with is built there by the hands that link the others,
// behind all of those, and the meter's programs were drawn with while fourteen to eighteen were being linked. (This card has four hands for both: tools/lib/page-twin/timed.mjs. A short link may hold the hand that a first draw needs for a moment longer: 23 ms, once in these visits. Until then it was 58, 64, 74 and 143.)
const drawnLate = ({ told }, from = 0) => told.filter((x) => x.what === 'draw' && x.at >= from && x.waited > 30).map((x) => `${x.on}, ${x.size} signs at ${x.at.toFixed(0)}: ${x.ms.toFixed(0)} ms, and ${x.waited.toFixed(0)} for a hand`);
test('on a card that links beside its line no first draw after the first picture waits for a hand of the card, for none is made in a crowd of links: the Jets on the disc, the plane and the ball, still prints, the figure in front; on a laptop, a tablet and a phone', async () => {
  const views = ['', '#k=*442&print=jets', '#k=*532&print=jets', '#k=3333&print=quotient', '#k=2222&print=pebbles', '#k=2222&print=pebbles&tab=surface', '#k=ooo&print=jets&tab=surface', '#k=23i&print=clocks', '#k=632&print=weave'], cases = [...views.map((at) => ['laptop', at]), ['ipad-chrome', ''], ['ipad-chrome', '#k=*442&print=jets'], ['pixel-9', '']];
  const runs = [];
  while (runs.length < cases.length) runs.push(...await Promise.all(cases.slice(runs.length, runs.length + 6).map(([device, at]) => opened('--device', device, '--links', 'beside', '--seconds', '4', ...(at ? ['--address', at] : [])))));
  assert.deepEqual(runs.map(([visit], i) => [cases[i].join(' '), visit.errors, drawnLate(visit)]), cases.map((one) => [one.join(' '), [], []]));
  // (the opening: by lots, in which a hand is left for the first draws, the first picture comes no later than all at once. It came after 1550 ms)
  assert.ok(runs[0][0].firstAt <= 1500, `the first picture after ${runs[0][0].firstAt.toFixed(0)} ms`);
  // (and what the pictures of the first second lost to the meter's: 23 of 111 in the first six)
  const early = runs[0][0].stands.filter((x) => x.at < 900);
  assert.ok(lost(early) <= 8 && longest(early) < 60, `${lost(early)} pictures lost in the first second, the longest stand ${longest(early).toFixed(0)} ms`);
});

/** One of the programs by which a flow and its ink go over from one piece to another, by their sizes here: REMAP_FS (11,927 signs until Thu 31 Dec 2026) and SYNC_DYE_FS. */
const isCarrier = (x) => x.on === 'fluid-gl' && [122, 52].includes(Math.round(x.size / 100));

test('what only a slider under the scissors draws with is drawn with on such a card once a hand is at their key, and not in a visit that touches none', async () => {
  // (REMAP_FS and SYNC_DYE_FS, by their sizes here: 0.29 s of this card. The scissors on a flat surface: the closed figure of a hyperbolic one has a use for them itself, below)
  const isByHand = isCarrier, sliders = ['--press', '#tab-surface@2500', '--press', '#dec@3300'], [[looked], [cut], [back]] = await Promise.all([
    opened('--device', 'laptop', '--links', 'beside', '--seconds', '6', '--address', '#k=oo&print=jets'), opened('--device', 'laptop', '--links', 'beside', '--seconds', '5', '--address', '#k=2222&print=jets', ...sliders), opened('--device', 'laptop', '--links', 'beside', '--back', '--seconds', '5', '--address', '#k=oo&print=jets'),
  ]), drawn = ({ told }) => told.filter((x) => x.what === 'draw' && isByHand(x));
  assert.deepEqual([looked.errors, cut.errors, back.errors], [[], [], []]);
  assert.deepEqual([drawn(looked), drawn(back)].map((list) => list.map((x) => `${x.size} at ${x.at.toFixed(0)}`)), [[], []], 'nobody has asked for it');
  assert.ok(looked.told.some((x) => x.what === 'link' && isByHand(x)), 'though it is linked');
  // (as the scissors come on, behind what the figure itself is drawn with for the first time)
  const at = drawn(cut).map((x) => Math.round(x.at));
  assert.ok(at.length >= 2 && at.every((x) => x >= 3300 && x < 4800), `after the scissors, pressed at 3300: ${at}`);
});

// (a reader's find of Thu 31 Dec 2026: a phone had them all the same, a second after its first picture where somebody comes back after a release that changed one of their texts, and after his first drag where a stranger had come. Of the 16 pictures that his view of ∗442 lost at such an opening here all were for them)
test('nor is it on a card that links in its line, a phone\'s: not at the opening for who comes back after a release, nor after a drag. There too it comes once the scissors are on, one program in a picture', async () => {
  const phone = ['--pass', '0.2', '--back', '--address'], views = ['#k=*642&print=jets', '#k=*442&print=jets', FOUND], ofIt = ({ told }, what, from = 0, to = Infinity) => told.filter((x) => x.what === what && isCarrier(x) && x.at >= from && x.at < to);
  const [cut, ...visits] = (await Promise.all([[...phone, '#k=2222&print=jets', '--seconds', '7', '--press', '#tab-surface@2500', '--press', '#dec@3500'], ...views.flatMap((at) => [[], ['--drag', '1500']].map((acts) => [...phone, at, '--seconds', '5', ...acts]))].map((args) => opened(...args)))).map(([visit]) => visit);
  assert.deepEqual(visits.map((x) => [x.errors, ofIt(x, 'link').length, ofIt(x, 'draw').length]), visits.map(() => [[], 0, 0]), 'who looks, and who drags');
  assert.deepEqual([cut.errors, ofIt(cut, 'draw', 0, 2500).length], [[], 0]);
  const drawn = ofIt(cut, 'draw', 2500);
  assert.ok(drawn.length >= 2 && drawn.every((x) => x.isAhead), `on the Surface with the scissors: ${drawn.map((x) => `${x.size} at ${x.at.toFixed(0)}${x.isAhead ? '' : ' in a picture'}`)}`);
  assert.equal(new Set(drawn.map((x) => x.picture)).size, drawn.length, 'one in a picture');
});

// (the figure of a hyperbolic surface wears the flow from about a place of its own, and the piece goes there as it comes into sight: it was all made in the picture of that moment, 262 ms of this card, and the page stood for 333 where it had stood for 183 at the most)
test('and the piece that goes to a place of its own as the Surface is pressed under the Jets waits for them: they come one in a picture, and no picture stands for what the fluid makes', async () => {
  const views = ['oo', '3333'], runs = await Promise.all(views.map((k) => opened('--device', 'laptop', '--links', 'beside', '--seconds', '6', '--address', `#k=${k}&print=jets`, '--press', '#tab-surface@2500')));
  for (const [i, [{ told, stands, errors }]] of runs.entries()) {
    const drawn = told.filter((x) => x.what === 'draw' && x.on === 'fluid-gl' && x.at >= 2500), carried = drawn.filter(isCarrier);
    assert.deepEqual(errors, [], views[i]);
    assert.deepEqual(drawn.filter((x) => !x.isAhead).map((x) => `${x.size} signs at ${x.at.toFixed(0)}`), [], `${views[i]}: none is drawn with for the first time as a picture needs it`);
    assert.ok(carried.length >= 4 && new Set(carried.map((x) => Math.round(x.at))).size === carried.length, `${views[i]}: ${carried.map((x) => `${x.size} at ${x.at.toFixed(0)}`)}`);
    // (from the moment on in which the figure itself is there: its own first draws take a quarter of a second each on this card)
    assert.ok(longest(stands.filter((s) => s.at > 3000)) < 215, `${views[i]}: it stands for ${longest(stands.filter((s) => s.at > 3000)).toFixed(0)} ms`);
  }
});

// (a press comes no later for it: in the crowd of the first moments the figure was there after 0.37 s, and the Weave out of the Jets after 1.03. Of a press in the middle of a long first draw chance has a say, so three moments are taken together)
test('and what a hand presses in the first seconds is there as soon as it was with all of it linked at once, or sooner: the Surface, and another print out of the running Jets', async () => {
  const at = [150, 400, 800], sum = (list) => list.reduce((n, x) => n + x, 0), tab = await Promise.all(at.map((ms) => opened('--device', 'laptop', '--links', 'beside', '--seconds', '3', '--press', `#tab-surface@${ms}`))), weave = await Promise.all(at.map((ms) => opened('--device', 'laptop', '--links', 'beside', '--seconds', '4', '--address', '#k=632&print=jets', '--go', `#k=632&print=weave@${ms}`)));
  const figure = tab.map(([{ told }], i) => told.find((x) => x.what === 'draw' && x.on === 'c3' && x.at >= at[i] && !x.isAhead).at - at[i]), print = weave.map(([{ firstAt, painted }], i) => firstAt + painted.find((x) => x.at >= at[i] && x.isOnCard).at);
  assert.ok(sum(figure) <= 660, `the figure after ${figure.map((x) => x.toFixed(0))} ms, where it was after 367, 283 and 17`);
  // (by the visit's clock: the press comes so long after the first picture, and that comes sooner since it waits for nothing that it is not drawn with. From the press on it is 917, 950 and 817 ms for 1033, 817 and 817)
  assert.ok(sum(print) <= 7170, `the Weave ${print.map((x) => x.toFixed(0))} ms into the visit, where it was there at 2233, 2267 and 2667`);
});

// (for some hours of Wed 30 Dec 2026 it was after 783, 517, 883 and 783 ms: the pane and the figure shared eight places at the card, and the pane is begun first. In Safari's engine on an M4 that was 1.2 to 2.6 s. The tool that watched over it took the picture of the pane, which stands beside the window there, for the first one)
test('where the page opens on the Surface, alone or beside the Jets that it wears, the figure is there as soon as with all of it linked at once, and its ink too', async () => {
  const views = ['#k=2222&print=jets&tab=surface', '#k=o&print=jets&tab=surface', '#k=*532&print=jets&tab=surface', '#k=2222&print=jets&dec=1'], runs = await Promise.all(views.map((at) => opened('--device', 'laptop', '--links', 'beside', '--seconds', '1', '--address', at)));
  const sum = (list) => list.reduce((n, x) => n + x, 0), say = (list) => list.map((x) => x.toFixed(0)).join(', '), figure = runs.map(([{ firstAt, told }]) => firstAt + told.find((x) => x.what === 'draw' && x.on === 'c3' && !x.isAhead).at), ink = runs.map(([{ firstAt }]) => firstAt);
  assert.deepEqual(runs.map(([{ errors }]) => errors), views.map(() => []));
  assert.ok(sum(figure) <= 1650, `the figure after ${say(figure)} ms, where it was after 450, 267, 450 and 450`);
  assert.ok(sum(ink) <= 6200, `the pane's first picture after ${say(ink)} ms, where it was after 1717, 1267, 1667 and 1350`);
});

// (such a figure asks for a finer ink than the pane has, and the program that brings it over to that grid was one of those that wait for a hand at the scissors: the first picture linked it itself, on every visit)
test('and its first picture finds the program there by which its ink goes over to a finer grid', async () => {
  const [, again] = await opened('--device', 'laptop', '--links', 'beside', '--visits', '2', '--first', '7', '--seconds', '1', '--address', '#k=ooo&print=jets&tab=surface');
  assert.deepEqual([again.errors, again.told.filter((x) => x.what === 'link' && x.by.includes('fitGrids') && !x.by.includes('beginBatch')).map((x) => `${x.on}, ${x.size} signs at ${x.at.toFixed(0)}`)], [[], []]);
});

// (there it stood for 0.12 s with a cusp to come, and for 0.15 from a flat surface to a hyperbolic one)
test('nor as another surface is chosen under the running Jets', async () => {
  const ways = [['#k=*642&print=jets', '#k=23i&print=jets'], ['#k=632&print=jets', '#k=3333&print=jets']], runs = await Promise.all(ways.map(([from, to]) => opened('--seconds', '3', '--address', from, '--go', `${to}@800`)));
  assert.deepEqual(runs.map(([visit], i) => [ways[i][1], visit.errors, asked(visit)]), ways.map(([, to]) => [to, [], []]));
  assert.ok(runs.every(([visit], i) => decodeURI(`#${visit.address}`).startsWith(ways[i][1].split('&')[0])), `there: ${runs.map(([visit]) => visit.address)}`);
});

test('what that card has made is made ahead again on the next visit, and costs nothing; and one that links beside its line has all of it ahead on the first', async () => {
  // (on the first the pattern is moved and the Surface is pressed, and what each is drawn with is made then. The press comes once all is there that a motion is drawn with. At 6.5 s the last two of that were on their way, and the next visit had what was
  //  left of them to make: a first draw, and both of them whole since the Jets' programs have some words more, of a tube's ring, on Tue 29 Dec 2026)
  const acts = ['--drag', '2500', '--press', '#tab-surface@7500'], [[first, next], [mac]] = await Promise.all([opened('--seconds', '9', '--visits', '2', ...acts), opened('--seconds', '2.5', '--device', 'laptop', '--links', 'beside')]);
  const worn = (visit) => links(visit, 2400).filter((x) => x.on === 'c3'), isPrint = (x) => x.size > 25000;
  assert.ok(!worn(first).some(isPrint), 'the program by which the Surface wears a print');
  for (const [name, visit] of [['the next visit', next], ['a Mac', mac]]) assert.ok(worn(visit).some(isPrint) && worn(visit).length >= 13, `${name}: that one, and all others of the Surface`);
  assert.ok(links(mac).some((x) => x.on === 'fluid-gl' && isPrint(x)), 'and what a picture of the other geometry is drawn with');
  const isAnew = (x) => x.at >= 0 && x.at < 2400 && x.ms >= 1;
  assert.deepEqual(next.told.filter(isAnew).map((x) => [x.on, x.what, x.size, x.at]), []);
  assert.deepEqual([asked(next, -Infinity, 2400), lost(next.stands.filter((x) => x.at < 900))], [[], 0]);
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
    // (once this card has what a motion is drawn with: that comes in the second second, unasked, and a mouse that is at the tab by then waits for the first draw that is under way)
    opened('--seconds', '4.5', '--device', 'laptop', '--links', 'beside', '--hover', '#tab-surface@3000', '--press', '#tab-surface@3300'),
    opened('--seconds', '2.5', '--device', 'laptop', '--links', 'beside'),
  ]);
  const drawn = ({ told }) => told.find((x) => x.what === 'draw' && x.on === 'c3' && x.size > 25000);
  assert.ok(drawn(phone) && !drawn(phone).isAhead, 'the phone has its figure');
  assert.deepEqual([asked(phone, 1500), asked(mac, 3000)], [[], []]);
  assert.ok(drawn(mac).isAhead && drawn(mac).at < 3300, `the print's program is drawn with before the press: at ${drawn(mac).at.toFixed(0)}`);
  assert.equal(drawn(passes), undefined, 'and not before a hand comes, under a print that never rests');
  // (a visit stood for each of those programs, 13 to 15 ms: 14 times in this half of a second)
  const stood = passes.waits.filter(({ by }) => by.some((x) => x.includes('finishSome')));
  assert.ok(stood.length <= 2, `the stage's programs are asked for ${stood.length} times where the card has a picture's work before the question`);
});

// (out of the running Jets, which never rest, a press found nothing made until Sun 27 Dec 2026: the canvas's painter stood in for the print's own for 0.9 s on
//  this card, softer, and then it jumped. LISTED in src/plan-pane.js names what the short list's prints are drawn with: a print that needs more than that shows here)
// His Pixel 10 at every visit to the first of these, Tue 29 Dec 2026 (episodes 46816, 46841, 46972 and 46978): 0.12 s at the first picture, for the size of its canvas behind the first draws of forty programs, and twice within half a second of it 0.07 to 0.11 s, 4 to 10 pictures, for whether
// a program had linked, behind the flow of a time reversal that was laid whole in one picture. This card has its pace: a fifth of a ms for a pass, and half a one for a thousand signs of what it is drawn with anew at each visit; the older page stood on it for 84 ms at the first picture, and for 109 and 100 ms 0.25 and 0.45 s
// after it. With what it has drawn with kept as well, 87 and 78 ms.
test('who comes back on a phone stands for no answer, and after the first picture none is later than two pictures\' time: the Jets that turn round in time on the plane, the disc, the ball, a strip and a rosette, and a still print; and the figure in front, whose large program has three of them late', async () => {
  const views = { found: FOUND, home: '', plane: '#k=442&print=jets&tc=t2.r0.0', disc: '#k=*642&print=jets&tc=c2.0.0.1_t2.0.0.r0', ball: '#k=*532&print=jets&tc=t2.r0.r0.r0', strip: '#k=*22i&print=jets&tc=c2.0.0.1_t2.0.0.r0', rosette: '#k=*.&print=jets&tc=c2.1_t2.r0', quotient: '#k=442&print=quotient', figure: '#k=ooo&print=jets&tab=surface' };
  // (the visits before are long ones, or some of what nobody waits for is new to the card; and in the last one what is said is of its first second)
  const visit = (name, ...more) => opened('--first', '7', '--seconds', '1.2', '--visits', '3', '--pass', '0.2', ...more, '--address', views[name]), said = (name, { errors, stands, ...it }) => [name, errors, asked({ ...it }), stands.filter((s) => s.at < 1100 && s.ms > (name === 'figure' ? 3 : 2) * PICTURE + 1).map((s) => `${s.ms.toFixed(0)} ms at ${s.at.toFixed(0)}`)];
  const names = Object.keys(views), [anew, kept] = await Promise.all([Promise.all(names.map((name) => visit(name, '--again', '0.5'))), Promise.all(['found', 'plane'].map((name) => visit(name)))]);
  assert.deepEqual(names.map((name, i) => said(name, anew[i][2])), names.map((name) => [name, [], [], []]), 'with first draws anew');
  assert.deepEqual(['found', 'plane'].map((name, i) => said(name, kept[i][2])), ['found', 'plane'].map((name) => [name, [], [], []]), 'with all of it kept');
});

// (the pane beside it is drawn with first there, for the figure wears its Jets: what an earlier visit made of that goes to the card in one, and since that has a fence the figure's own programs waited until the page had heard of it, and then for the next picture's beginning.
//  A phone hears of a fence some 40 ms late: 167 ms after the opening here, where the page of before had its figure at 133; and 67 for 50 where the card has kept all of it. Nothing stands there yet that a question would hold up)
test('and the first picture of a figure that wears the Jets waits for nobody\'s word that the card is through with what an earlier visit made: it comes with the first picture after that', async () => {
  const visit = (...more) => opened('--first', '7', '--seconds', '0.5', '--visits', '3', '--pass', '0.2', '--fence', '40', '--address', '#k=*442&print=jets&tab=surface', ...more), figureAt = ([, , { firstAt, told }]) => Math.round(firstAt + told.find((x) => x.what === 'draw' && x.on === 'c3' && !x.isAhead).at);
  const [anew, kept] = (await Promise.all([visit('--again', '0.5'), visit()])).map(figureAt);
  assert.ok(anew <= 134 && kept <= 50, `the figure is drawn ${anew} ms after the opening with first draws anew, and ${kept} with all of it kept`);
});

test('and the visit\'s own episode says what the page stood for', async () => {
  const [visit] = await opened('--seconds', '2', '--pass', '0.2', '--seen', '--address', '#k=*532&print=jets&tc=t2.r0.r0.r0&z=1.75'), notes = visit.episodes.flatMap((e) => e.slowNotes).filter((n) => n.startsWith('stood for its card: ')), after = visit.waits.filter((w) => w.at > 0 && w.ms >= 4);
  assert.ok(after.length > 0 && notes.length > 0, `${after.length} waits, and in the notes ${notes}`);
  const told = notes.join(', '), most = Math.max(...after.map((w) => w.ms));
  assert.ok(told.includes(` ${Math.round(most)} ms at `), `the longest, ${most.toFixed(0)} ms: ${told}`);
});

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

// (n-1229-164402, and what its mend left: the first press of a print showed the 2D canvas's picture, coarser and with hard edges, until the card had been drawn with its programs once. Two to six pictures here for each of the first twelve
//  before that evening, three to seven for the others; eleven to thirteen in Chrome on an M4)
test('a print that is pressed as the page rests is drawn by the card at once, and the 2D canvas has not one picture of it: a second and a half into a visit where the system has kept the programs, also out of the Jets and the Clocks; and three to five into the first of all', async () => {
  const kept = ['--device', 'laptop', '--links', 'beside', '--link', '0.3', '--draw', '0.1'], mac = ['--device', 'laptop', '--links', 'beside'], ways = [
    ...[['2222', 'quotient', 'weave'], ['2222', 'weave', 'quotient'], ['2345', 'quotient', 'weave'], ['2345', 'weave', 'quotient'], ['22∞', 'quotient', 'weave'], ['2222', 'jets', 'weave'], ['2345', 'jets', 'quotient'],
      ['2222', 'clocks', 'quotient'], ['2222', 'quotient', 'pebbles'], ['2345', 'weave', 'chain']].map((way) => [...way, 1500, kept]),
    ...[['2222', 'quotient', 'weave'], ['2345', 'weave', 'quotient'], ['22∞', 'weave', 'quotient']].map((way) => [...way, 3000, mac]), ...[['2222', 'quotient', 'pebbles'], ['2345', 'weave', 'rings']].map((way) => [...way, 5000, mac]),
    ...[['2222', 'weave', 'quotient'], ['2345', 'quotient', 'weave']].map((way) => [...way, 4000, []]),
  ], said = [];
  while (ways.length) {
    said.push(...await Promise.all(ways.splice(0, 6).map(async ([sig, from, to, at, card]) => {
      const [{ painted, told, errors }] = await opened(...card, '--seconds', String((at + 700) / 1000), '--address', `#k=${sig}&print=${from}`, '--go', `#k=${sig}&print=${to}@${at}`), after = painted.filter((x) => x.at >= at);
      // (and the Surface's own programs are there as early as they were without all this: they waited for each of these links, and four of fifteen were still to come)
      if (from === 'jets') assert.ok(told.filter((x) => x.what === 'link' && x.on === 'c3' && x.at < at).length >= 14, `the Surface's programs on ${sig}`);
      return [`${sig}, ${from} to ${to} at ${at} ms`, errors, after.filter((x) => !x.isOnCard).length, after.length > 10];
    })));
  }
  assert.deepEqual(said, said.map(([way]) => [way, [], 0, true]));
});

// (his own visits: the same browser at the same address. All that such a visit opens with is in the page's record, nobody looks how long it takes, and so none of the above began there before its time; nor was what had been made under a picture in that record.
//  Out of the Jets and the Clocks the 2D canvas had two to four pictures in each of these on the second visit, where the page without all this had none to two: Wed 30 Dec 2026)
test('who comes back finds it so too, out of the Jets and the Clocks, and on a ball, whose painter is another', async () => {
  const card = ['--device', 'laptop', '--links', 'beside', '--link', '0.3', '--draw', '0.1', '--visits', '2', '--seconds', '3.5'], ways = [
    ['2222', 'jets', 'weave'], ['2222', 'jets', 'quotient'], ['2345', 'jets', 'quotient'], ['235', 'jets', 'weave'], ['2222', 'clocks', 'quotient'], ['2345', 'clocks', 'weave'], ['235', 'clocks', 'quotient'], ['2222', 'quotient', 'pebbles'], ['2222', 'pants', 'rings'],
  ], said = [];
  while (ways.length) {
    said.push(...await Promise.all(ways.splice(0, 5).map(async ([sig, from, to]) => {
      const [, { painted, told, errors }] = await opened(...card, '--address', `#k=${sig}&print=${from}`, '--go', `#k=${sig}&print=${to}@1500`), after = painted.filter((x) => x.at >= 1500);
      // (a hyperbolic surface's Clocks have a painter with a context of its own: beside the Jets it is made too, where the last visit had it)
      const isWhole = sig !== '2345' || from !== 'jets' || told.some((x) => x.what === 'link' && x.on === 'clocks' && x.at < 1500);
      return [`${sig}, ${from} to ${to}`, errors, after.filter((x) => !x.isOnCard).length, after.length > 10 && isWhole];
    })));
  }
  assert.deepEqual(said, said.map(([way]) => [way, [], 0, true]));
});

// (Hub #680. The strands' painter is there sooner than the folding one, and had some ten pictures between the canvas's and that one's, with a few of the canvas's again after them: on Klein's disc with bands half as wide. And where the marks are shown, as a page opens, the folding one may be there before the
//  strands' has made what it lays its cell with: for those pictures the canvas had bands of 11 px again, after some that were as they were to stay, until later on Thu 31 Dec 2026)
test('a picture that the folding painter is to have goes over to it from the 2D canvas, which lays it as that one will, and to nobody between the two: at a visit, and at a press out of the running Jets', async () => {
  const mac = ['--device', 'laptop', '--links', 'beside'], runs = await Promise.all([
    ['3333&print=chain', ['--seconds', '1']], ['3333&print=chain', [...mac, '--seconds', '1']], ['433&print=chain&chart=klein', ['--seconds', '1']], ['433&print=chain&chart=klein', [...mac, '--seconds', '1']], ['433&print=pebbles', [...mac, '--seconds', '1']], ['433&print=jets&chart=klein', [...mac, '--seconds', '3.8', '--go', '#k=433&print=chain&chart=klein@1500'], 1500],
  ].map(async ([k, more, from = -Infinity]) => { const [visit] = await opened('--address', `#k=${k}`, ...more), who = visit.painted.map((x) => x.by), last = who.lastIndexOf('2d'), wide = visit.painted.filter((x, i) => x.at >= from && i <= last && x.widest > 0).map((x) => x.widest); return [k, visit.errors, who.filter((x, i) => x !== who[i - 1]), [...new Set(wide.map((w) => (w / wide[0]).toFixed(2)))]]; }));
  assert.deepEqual(runs, runs.map(([k]) => [k, [], ['2d', 'domain-gl'], ['1.00']]), 'and the widest line has one width in all of the canvas\'s pictures');
});

// (an older one than those, met beside them in Chrome: the page makes no scene for a picture that is to be folded, and where chain-gl had programs to make for it the canvas painted it without one. The same picture comes again at once, with its scene; but where the empty one had taken 8 ms it stood for four times
//  as long, and then for as long as the programs took: a black ball in place of the stones, 0.17 s on a Mac and 0.3 on a phone here)
test('no picture of the canvas is an empty one: as the Pebbles are pressed on Riemann\'s sphere it has all its stones from the first picture on, also where the canvas takes its time', async () => {
  const runs = await Promise.all([['laptop', 'beside'], ['pixel-10', 'line']].map(async ([device, links]) => { const [visit] = await opened('--device', device, '--links', links, '--paint', '0.1', '--seconds', '2.4', '--address', '#k=442&print=chain&chart=riemann', '--go', '#k=442&print=pebbles&chart=riemann@1200'); return [device, visit]; }));
  for (const [device, { errors, painted }] of runs) {
    const first = painted.findIndex((x) => x.at > 1200), laid = painted.slice(first).filter((x) => x.by === '2d').map((x) => x.laid);
    assert.deepEqual(errors, [], device); assert.ok(laid.length > 2 && Math.min(...laid) > 100, `${device}: ${laid}`); assert.equal(painted.at(-1).by, 'domain-gl', device);
  }
});

// (the page's record is each address's own, and the system's is not: what it has kept is what somebody has seen elsewhere. From the time that the Jets' opening took the page had drawn that the rest was kept too: 2345's lost 57 pictures in three seconds, and stood for 0.2 s)
test('and where the system has what the Jets, or the Clocks, are opened with and nothing of the other prints, these run on as they do without: nothing is drawn with beside them that no visit has made', async () => {
  const runs = await Promise.all(['2345&print=jets', '2222&print=jets', '3333&print=jets', '2345&print=clocks', '632&print=jets'].map(async (k) => [k, await opened('--device', 'laptop', '--links', 'beside', '--visits', '2', '--elsewhere', '--seconds', '3', '--address', `#k=${k}`)]));
  for (const [k, [, visit]] of runs) {
    const late = visit.stands.filter((x) => x.at > 100);
    assert.deepEqual(visit.errors, [], k);
    // (beside the Clocks they are all begun 70 ms after the first picture, since a Mac's card is known by the first programs that it is through with: Wed 30 Dec 2026. It was 330)
    assert.ok(visit.told.some((x) => x.what === 'link' && x.on === 'chain-gl' && x.at > 30), `${k}: what a press may bring is linked beside it, or nothing is tried here`);
    assert.ok(lost(late) <= 2, `${k}: ${lost(late)} lost, the longest stand ${longest(late).toFixed(0)} ms`);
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
