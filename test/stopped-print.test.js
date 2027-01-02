// stopped-print.test.js — a print that is stopped, on the whole built page in Node (tools/lib/page-twin/): the page comes to rest under every one that it
// has, as the Pattern and on the Surface, and what the Surface wears is the print as it is.
// Until Fri 25 Dec 2026 five did not rest. The Clocks and Draw asked for a frame at every refresh of the screen (test/draw-own-motion.test.js has the two by
// themselves). And a figure at rest is read off several sharp pictures of its print (fine-coat.js), until the print is another one. The page draws a flow in
// every frame, whatever that is for, and each time was another picture to the figure: under the Jets, the Fluid and the Ripples the sharp ones were painted,
// thrown away in the frame that showed them and painted again, about four times a second. What makes a flow another picture is that it has run, or that its
// look was changed (page-loop.js, flowWord). After each of those it has to be painted anew, or the figure wears an old one. And what goes on in it by the clock has to
// be over before the page rests: the light of a stroke stood on the figure for good.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { PRINTS } from '../src/print-kinds.js';
import { EQUATIONS } from '../src/fields.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stopped-print-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js }), mark = (words) => ({ act: 'mark', words });
const COAT = run('const { on, painted, pictures } = o.motion.coat(); return `${on ? "sharp" : "soft"} ${painted} of ${pictures}`');
/** `n` frames, and what the figure is read off in each. */
const looks = (n) => Array.from({ length: n }, () => COAT);
const STOP = 'o.setPrintPaused(true)', GO = 'o.setPrintPaused(false)', PATTERN = 'o.setMain("pattern")', SURFACE = 'o.setMain("surface")', CANVAS = 'document.querySelector("#stage2 .fluid-gl")', FLUID = 'canvas(#stage2>2)', RIPPLES = 'canvas(#stage2>3)', WAVES = 'canvas(#stage2>4)';

/** The print stopped in the Pattern, where its key is, and then worn by the Surface; and after that each part, [name, steps]: → how much was painted of the flow in it, and what the figure was read off, one entry for each stretch. */
async function parts(address, device, list) {
  const steps = [...rest(50), run(STOP), ...rest(10), run(SURFACE), ...rest(110), ...list.flatMap(([name, part]) => [mark(name), ...part])];
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a flow that is stopped', device, address, theme: 'dark', steps } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  const begins = [...list.map(([name]) => lines.indexOf(`-- ${name}`)), lines.findIndex((l) => l === '> the page is left')];
  return Object.fromEntries(list.map(([name], i) => {
    const part = lines.slice(begins[i], begins[i + 1]), said = part.filter((l) => /^ {2}gives "(sharp|soft) /.test(l)).map((l) => l.slice(9, -1));
    return [name, { drawn: part.filter((l) => [FLUID, RIPPLES, WAVES].some((canvas) => l.startsWith(`paint ${canvas} `))).length, said: said.filter((s, k) => s !== said[k - 1]) }];
  }));
}

test('whatever print is stopped, the page asks for no frame: every one that it has, as the Pattern and on the Surface', async () => {
  // (the Waves' field forms first, some twenty steps of it to a picture, and does so while the print is stopped too: it is given the time)
  const file = builtPage(), stands = (p) => [run(`o.setPrint(${JSON.stringify(p)})`), ...rest(p === 'fields' ? 320 : 80), mark(p), run('return "as " + o.state().print'), ...rest(20), mark(`${p}, over`)];
  // (the Checkerboard by itself, on a surface that has it)
  const walks = [['3333', PRINTS.filter((p) => p !== 'checker')], ['*3333', ['checker']]].flatMap(([sig, prints]) => ['', '&tab=surface'].map((tab) => [sig, prints, tab]));
  await Promise.all(walks.map(async ([sig, prints, tab]) => {
    const { lines, fell } = await playApart({ file, walk: { id: 'each print stopped', device: 'laptop', address: `#k=${sig}&print=chain${tab}`, theme: 'dark', steps: [...rest(40), run(STOP), ...rest(120), ...prints.flatMap(stands)] } });   // (what one press can ask is made meanwhile: page-copies.js, prepareAhead)
    assert.equal(fell, undefined);
    const parts = prints.map((p) => lines.slice(lines.indexOf(`-- ${p}`), lines.indexOf(`-- ${p}, over`)));
    prints.forEach((p, i) => assert.ok(parts[i].includes(`  gives "as ${p}"`), `${p}: it is the print`));
    assert.deepEqual(prints.filter((p, i) => parts[i].some((l) => /^frame \d+ runs/.test(l))), [], `${tab ? 'on the Surface' : 'as the Pattern'}: nobody asks for a frame`);
  }));
});

test('a flow that is stopped on the Surface comes to rest: the Jets, the Fluid and the Waves sharp, in Chrome and in the browser of an iPad, and the Ripples as they are', async () => {
  for (const [address, device] of [['#k=3333&print=jets', 'laptop'], ['#k=23i&print=fluid', 'ipad-chrome'], ['#k=2223&print=waves', 'laptop'], ['#k=3333&print=fields', 'laptop'], [`#k=2223&print=fields&eq=${EQUATIONS.at(-1).id}`, 'ipad-chrome']]) {
    const { left } = await parts(address, device, [...(address.includes('fields') ? [['it forms', rest(320)]] : []), ['left', looks(60)]]), words = `${address}, ${device}`;
    assert.equal(left.said.length, 1, `${words}: ${left.said.slice(0, 6).join(', ')}`);
    // (the Ripples' rings are so many px wide in every picture: from nearer by they would be thinner, by half on 3333, all at once)
    assert.match(left.said[0], address.includes('waves') ? /^soft 0 of 0$/ : /^sharp ([1-9]\d*) of \1$/, words);
    assert.equal(left.drawn, 0, `${words}: the flow is not drawn`);
  }
});

test('the pictures of that rest have the ink as it is, and none of its average, which is brighter and is in the coarser ones alone: on a card that has finer ink for the figure, and on the others as it was', async () => {
  // (for some hours of Wed 30 Dec 2026, when the ink of 23∞ had 2,048 cells a side for 1,408, a stop laid a row of teeth across its thin streams where one picture met the next)
  const HEARS = run(`const gl = ${CANVAS}.getContext("webgl2"), tell = gl.uniform1f; const l = []; gl.uniform1f = function (where, v) { if (where?.uniform_ === "uCoarser") l.push(v); return tell.call(this, where, v); }; window.levels = l`);
  for (const [device, has] of [['laptop', false], ['ipad-chrome', true]]) {
    const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'the pictures of a rest', device, address: '#k=23i&print=jets&tab=surface&dec=0', theme: 'dark', steps: [...rest(60), HEARS, ...rest(4), run('return `runs ${levels.splice(0).map((v) => Math.round(v))}`'), run(STOP), ...rest(120), run('return `rests ${o.motion.coat().painted}: ${levels.map((v) => Math.round(v))}`')] } });
    assert.equal(fell, undefined); const said = lines.filter((l) => /^ {2}gives "(runs|rests) /.test(l)).map((l) => l.slice(9, -1)), [, painted, all] = said[1].match(/^rests (\d+): (.*)$/), without = all.split(',').filter((v) => +v > 16).length;
    assert.ok(+painted > 1 && without === (has ? 0 : +painted), `${device}: ${without} of the ${painted} without it, ${said[1]}`); assert.ok(said[0].slice(5).split(',').every((v) => +v < 4), `${device}: and as it runs it has it, ${said[0]}`);
  }
});

test('on a surface that is all funnel a print that stands is read off the one picture that it has: its rings are so many px wide in every picture, as the Ripples\' are', async () => {
  // (for some hours of Tue 29 Dec 2026 the ring at the waist of ff in the Chain went from 11 px of the laptop's screen to 2 as the page came to rest. A surface with an area of its own has its sharp pictures in the same print)
  for (const [sig, look] of [['ff', /^soft 0 of 0$/], ['f*', /^soft 0 of 0$/], ['3333', /^sharp ([1-9]\d*) of \1$/]]) {
    const { left } = await parts(`#k=${sig}&print=chain`, 'laptop', [['left', looks(60)]]);
    assert.equal(left.said.length, 1, `${sig}: ${left.said.slice(0, 6).join(', ')}`); assert.match(left.said[0], look, sig);
  }
});

test('it stays sharp as Unfold opens it, and is painted anew when it has run or has another look', async () => {
  const until = 60, UNFOLD = [run('o.unfold.open(0)'), ...looks(12), ...[0.1, 0.2, 0.3, 0.4].flatMap((j) => [run(`o.unfold.to(${j})`), ...looks(14)])];
  const jets = await parts('#k=3333&print=jets', 'laptop', [
    ['Unfold', UNFOLD], ['shut', [run('o.unfold.close()'), ...rest(100)]],
    ['it has run', [run(PATTERN), run(GO), ...rest(20), run(STOP), run(SURFACE), ...looks(2 * until)]],
    // (a card that lost its context gives it back with no ink in it, and the Jets are made anew)
    ['its context was lost', [run(`${CANVAS}.dispatchEvent(new Event("webglcontextlost", { cancelable: true }))`), ...rest(20), run(`${CANVAS}.dispatchEvent(new Event("webglcontextrestored"))`), ...looks(3 * until)]],
    // (at the end of Unfold the Pattern itself stands there, and nothing on the stage hears of what it does)
    ['the end of Unfold', [run('o.unfold.open(0)'), ...rest(20), run('o.unfold.to(1)'), ...rest(60), run(GO), ...rest(30), run(STOP), ...rest(20), run('o.unfold.to(0.3)'), ...looks(4), run('o.unfold.close()'), ...looks(130)]],
    // (their style with every number of its own, which is then the same in either look. Last, for as they run in it 3333 has a finer window of the ink: below)
    ['another style', [run("o.jetStyle('kick')"), ...looks(until)]], ['another look', [run("o.setJetsLook('fill')"), ...looks(until)]],
    // (a stopped print grows on with the ink of another size, 360 steps at two to a picture: fluid-step.js, growOn)
    ['other nozzles', [run('o.fluid.nozzle(0.2)'), ...looks(4 * until)]],
    ['colours', [run("o.tc('c2.1')"), ...looks(20)]], ['no colours', [run("o.tc('')"), ...looks(until)]],
  ]);
  assert.deepEqual(jets.Unfold.said.map((s) => s.split(' ')[0]), ['sharp'], 'from the press of Unfold on');
  for (const name of ['another style', 'another look', 'other nozzles', 'no colours', 'it has run', 'its context was lost', 'the end of Unfold']) {
    const { said } = jets[name];
    assert.match(said.at(-1), /^sharp (\d+) of \1$/, `${name}: sharp again`);
    assert.ok(said.some((s) => s.startsWith('soft 0 of ')), `${name}: painted anew (${said.join(', ')})`);
  }
  assert.match(jets.colours.said.at(-1), /^soft 0 /, 'with an assignment no two copies are alike, and the figure is read off the one picture');
});

// (their word, page-loop.js, fieldWord: the equation, its two numbers and how many steps its field has taken. Wed 30 Dec 2026)
test('the Waves stay sharp too as Unfold opens them, and are painted anew with another equation, another size, another number of its own, once they have run, and where their context was lost: each time only when their field stands again', async () => {
  const until = 120, { id, shape } = EQUATIONS.at(-1), own = 'document.querySelector("#stage2 .fields-gl")', LOOK = run('const { on, painted, pictures } = o.motion.coat(); return `${on ? "sharp" : "soft"} ${painted} of ${pictures}${on && o.fields().forming ? ", of a field that still forms" : ""}`'), looks = (n) => Array.from({ length: n }, () => LOOK);
  const waves = await parts('#k=3333&print=fields', 'laptop', [
    ['Unfold', [run('o.unfold.open(0)'), ...looks(12), ...[0.1, 0.2, 0.3, 0.4].flatMap((j) => [run(`o.unfold.to(${j})`), ...looks(14)])]], ['shut', [run('o.unfold.close()'), ...rest(100)]],
    ['another equation', [run(`o.fieldLook({ equation: '${id}' })`), ...looks(3 * until)]], ['another size', [run('o.fieldLook({ size: 1.4 })'), ...looks(3 * until)]], ['another number of its own', [run(`o.fieldLook({ shape: ${shape.value === shape.max ? shape.min : shape.max} })`), ...looks(3 * until)]],
    ['it has run', [run(PATTERN), run(GO), ...rest(20), run(STOP), run(SURFACE), ...looks(2 * until)]],
    ['its context was lost', [run(`${own}.dispatchEvent(new Event("webglcontextlost", { cancelable: true }))`), ...rest(20), run(`${own}.dispatchEvent(new Event("webglcontextrestored"))`), ...looks(4 * until)]],
    ['colours', [run("o.tc('c3.0.1.2')"), ...looks(2 * until)]], ['no colours', [run("o.tc('')"), ...looks(3 * until)]],
  ]);
  assert.deepEqual(waves.Unfold.said.map((s) => s.split(' ')[0]), ['sharp'], 'from the press of Unfold on');
  for (const name of ['another equation', 'another size', 'another number of its own', 'it has run', 'its context was lost', 'no colours']) {
    const { said } = waves[name];
    assert.match(said.at(-1), /^sharp (\d+) of \1$/, `${name}: sharp again (${said.join(', ')})`);
    assert.ok(said.some((s) => s.startsWith('soft 0 of ')), `${name}: painted anew (${said.join(', ')})`);
  }
  // (an assignment is the loop's with its next frame, and in that one the figure has the picture of before, as under the Jets)
  for (const [name, { said }] of Object.entries(waves)) assert.ok(!said.some((s, k) => s.includes('still forms') && !(name === 'colours' && k === 0)), `${name}: ${said.join(', ')}`);
  assert.match(waves.colours.said.at(-1), /^soft 0 /, 'with an assignment no two copies are alike, and the figure is read off the one picture');
});

test('and so is the Fluid whose context was lost, which nothing makes anew: the figure does not go on wearing the ink that is gone', async () => {
  const { lost } = await parts('#k=23i&print=fluid', 'ipad-chrome', [['lost', [run(`${CANVAS}.dispatchEvent(new Event("webglcontextlost", { cancelable: true }))`), ...rest(20), run(`${CANVAS}.dispatchEvent(new Event("webglcontextrestored"))`), ...looks(180)]]]);
  assert.ok(lost.said.some((s) => s.startsWith('soft 0 of ')), lost.said.join(', '));
  assert.match(lost.said.at(-1), /^sharp (\d+) of \1$/);
});

/** From here on the pictures of the fluid are told apart by what the card is told of a stroke's light in them: how often there was some, and how often there was none since. */
const WATCH = run(`const gl = ${CANVAS}.getContext("webgl2"), tell = gl.uniform1i; let lit = 0, dark = 0; gl.uniform1i = function (where, v) { if (where?.uniform_ === "uShineCount") { if (v) { lit++; dark = 0; } else dark++; } return tell.call(this, where, v); }; window.lights = () => [lit, dark]`);
/** A stroke of the pencil from the middle of the Pattern's own pane, in front or beside the figure. */
const STROKE = [{ act: 'pointerdown', on: '#c2', type: 'mouse' }, ...Array.from({ length: 10 }, (_, i) => ({ act: 'pointerslip', type: 'mouse', dx: 5 * i + 5, dy: 3 * i + 3 })), { act: 'pointerup', type: 'mouse', dx: 50, dy: 30 }];

test('the light that a stroke of the pencil gives off goes out under a print that is stopped, in the Pattern and beside the figure, and the page rests then', async () => {
  for (const [address, device] of [['#k=oo&print=fluid&dec=1&tab=surface', 'laptop'], ['#k=23i&print=jets', 'ipad-chrome'], ['#k=442&print=fluid', 'laptop'], ['#k=532&print=jets', 'laptop']]) {
    const steps = [...rest(50), run(STOP), ...rest(110), run('o.setFluidMode("draw")'), ...rest(3), WATCH, ...STROKE, ...rest(110), mark('left'), run('const { on, painted } = o.motion.coat(), [lit, dark] = lights(); return [lit, dark, on, painted].join()'), ...rest(20), mark('over')];
    const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a stroke on what is stopped', device, address, theme: 'dark', steps } }), words = `${address}, ${device}`;
    assert.equal(fell, undefined);
    const left = lines.slice(lines.indexOf('-- left'), lines.indexOf('-- over')), [lit, dark, on, painted] = left.find((l) => l.startsWith('  gives ')).slice(9, -1).split(',');
    assert.ok(+lit > 0 && +dark > 0, `${words}: it shone, and it is out (${lit}, ${dark})`);
    assert.deepEqual(left.filter((l) => /^frame \d+ runs/.test(l)), [], `${words}: nobody asks for a frame`);
    // (each of the figure's sharp pictures is one more, and has none of it. Until Fri 25 Dec 2026 all of them had: three green glows with torn edges on oo)
    if (address.includes('dec=1')) assert.ok(on === 'true' && +dark > +painted, `${words}: sharp again, ${painted} pictures, ${dark} without the light`);
  }
});

test('where a finer window lies over the ink the figure is read off the one picture: the window is over one copy of the pattern, the other copies have streams of another shape, and read off both the print was torn', async () => {
  const zoomed = [run(PATTERN), run(GO), run('o.setZoom(3)'), ...rest(60), run(STOP), ...rest(10), run(SURFACE)];
  for (const [address, device, how] of [['#k=oi&print=jets', 'laptop', []], ['#k=222f&print=jets', 'laptop', []], ['#k=oi&print=jets', 'ipad-chrome', []], ['#k=3333&print=fluid', 'laptop', zoomed]]) {
    const { left } = await parts(address, device, [['before', [...how, ...rest(110)]], ['left', [run('return `sharp or soft with a window? ${o.fluid().hypZoomActive}`'), ...looks(60)]]]), words = `${address}, ${device}`;
    assert.equal(left.said.shift(), 'sharp or soft with a window? true', words);
    assert.match(left.said.join(), /^soft 0 of \d+$/, words);
    assert.equal(left.drawn, 0, `${words}: and it is not painted in vain`);
  }
});
