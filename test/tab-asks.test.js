// tab-asks.test.js: what the page asks of its graphics card from the press of a tab to the third picture after it, and as it makes its picture softer or coarser because that card is late: the whole page of this tree, in Node, on a card with time in it (tools/card-asks.mjs).
//
// His ask of Wed 23 Dec 2026: "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches, fix the most impactful problems". Of the first pictures that were lost while he was at the page in the week to 30 Dec the largest share, 178 of 811, went as he pressed the Surface's tab for the first time
// in a visit: 42 of 50 such presses on his laptop lost some, two or three each, and where the page said what it had stood for, that was the size of a canvas and an error. Each is answered when the card has come to it, behind all that it was given; and the steps down of a wheel on ∗442, taken because the card was 33 and
// 74 ms behind, stood for 64 and 53 ms for the size of the smaller canvas. TAB_PAGE=<a built page> tries another one than this tree's.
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
  if (process.env.TAB_PAGE) return process.env.TAB_PAGE;
  if (!dir) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tab-asks-'));
    const build = spawnSync(process.execPath, [path.join(TOOLS, 'build.mjs'), '--no-minify', '--skip-gen', '--quiet', '--out', path.join(dir, 'page.html')], { encoding: 'utf8', env });
    assert.equal(build.status, 0, build.stderr);
  }
  return path.join(dir, 'page.html');
}
const MOST = 4, line = [];                                   // (so many pages are played at a time, for each holds 0.3 GB)
let on = 0;
/** What the page asked on a second visit at that address: { asked, stands, errors }. */
async function asks(address, ...flags) {
  if (on >= MOST) await new Promise((mayGo) => { line.push(mayGo); }); else on++;
  try { return await played(address, flags); } finally { if (line.length) line.shift()(); else on--; }
}
const played = (address, flags) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [path.join(TOOLS, 'card-asks.mjs'), builtPage(), '--json', ...flags, address], { env });
  let out = '', err = '';
  child.stdout.on('data', (s) => { out += s; }); child.stderr.on('data', (s) => { err += s; });
  child.on('close', (code) => (code ? reject(new Error(err || `exit ${code}`)) : resolve(JSON.parse(out)[0])));
});
/** A question in a word: in the press or in which picture after it, for what, on whose canvas, and whether the card had been given anything of that picture yet. */
const said = ({ asked }) => [...new Set(asked.map((x) => `${x.picture ? `picture ${x.picture}` : 'the press'}: ${x.asked} on ${x.on}${x.behind ? ', behind what the card had been given of it' : ''}`))];
const SIZE = (canvas) => [`picture 1: the size of the canvas on ${canvas}`];

test('from the press of the Surface\'s tab to the third picture after it the card is asked for one thing at the most, the size of the picture that the figure wears, and before it is given anything of the first; nothing in the press', async () => {
  // (by what is asked: the prints of an engine and the Swirls have their canvas in the size of the figure\'s picture, a strand and a row of stones are laid on the pane\'s painter\'s, the Swirls of a ball on nobody\'s, and the Quotient is a rule)
  const LIST = [
    ['laptop', '#k=3333&print=jets', SIZE('fluid-gl')], ['laptop', '#k=2222&print=jets', SIZE('fluid-gl')], ['laptop', '#k=432&print=jets', SIZE('fluid-gl')], ['laptop', '#k=*442&print=fields', SIZE('fields-gl')],
    ['laptop', '#k=23∞&print=weave', SIZE('chain-gl')], ['laptop', '#k=432&print=clocks', []], ['laptop', '#k=23∞&print=quotient', []],
    // (a torus wears its picture as a strip, which has a size of its own: torus-raster.js, rasterBox)
    ['laptop', '#k=o&print=jets', SIZE('fluid-gl')],
    // (behind the figure the Pattern's own painter was made ready for a hand, and had its canvas's size with the third picture: page-draw2.js, isCardTaken)
    ['laptop', '#k=3333&print=clocks', SIZE('clocks')],
    ['pixel-10', '#k=2222&print=jets', SIZE('fluid-gl')], ['pixel-10', '#k=432&print=clocks', []],
  ];
  // (a press that comes straight to the key. Under a mouse that rests there before, the stage makes its first draws, up to a quarter of a second each on a card that is new to them, and where the card is at one as the button comes down the press asks for the size of the Surface's canvas as it always did)
  const got = await Promise.all(LIST.map(([device, address]) => asks(address, '--device', device, '--hover', '0')));
  assert.deepEqual(got.map((visit, i) => [...LIST[i].slice(0, 2), visit.errors, said(visit)]), LIST.map(([device, address, its]) => [device, address, [], its]));
});

test('on an iPad, whose figure has the picture of a flow as bytes, no error and no program is asked for with the second and the third that it wears: that way is gone once before the press', async () => {
  // (in WebKit another size of a canvas is no question, and the Surface's has its own in the press: page-boot.js, askAhead. The stand-in card is asked for it all the same)
  const got = await Promise.all(['#k=3333&print=jets', '#k=2222&print=jets', '#k=432&print=jets'].map((address) => asks(address, '--device', 'ipad-chrome', '--hover', '0')));
  assert.deepEqual(got.map((visit) => [visit.errors, said(visit)]), got.map(() => [[], ['the press: the size of the canvas on c3', ...SIZE('fluid-gl')]]));
});

test('and so on the way back to the Pattern, and as another surface is chosen with the Surface in front', async () => {
  // (2222's picture on the Surface is 1826 by 1369 px on that laptop where 3333's is 2048 by 1536, and since 2 Jan 2027 the page asks for nothing as it takes the one after the other)
  const LIST = [['#k=3333&print=jets&tab=surface', 'pattern', SIZE('fluid-gl')], ['#k=*442&print=jets&tab=surface', 'pattern', SIZE('fluid-gl')], ['#k=3333&print=jets&tab=surface', 'go:#k=2222&print=jets&tab=surface', []]];
  const got = await Promise.all(LIST.map(([address, act]) => asks(address, '--act', act)));
  assert.deepEqual(got.map((visit, i) => [...LIST[i].slice(0, 2), visit.errors, said(visit)]), LIST.map(([address, act, its]) => [address, act, [], its]));
});

test('a picture that is made softer or coarser because the card is late stands for nothing; its canvas has the size as a picture begins that finds the card free', async () => {
  const SOFTER = 'run:o.knobs.set({"fluid.softer": 1})', COARSER = 'run:o.perf.tier(1)', LIST = [[SOFTER, '#k=*442&print=jets'], [SOFTER, '#k=3333&print=jets&tab=surface'], [COARSER, '#k=3333&print=jets'], [COARSER, '#k=3333&print=jets&tab=surface']];
  const [late, quick] = await Promise.all([[], ['--quick']].map((more) => Promise.all(LIST.map(([act, address]) => asks(address, '--act', act, '--pictures', '12', ...more)))));
  const stood = ({ asked }) => asked.filter((x) => x.behind || x.ms > 0.01);
  assert.deepEqual([late, quick].map((visits) => visits.map((visit) => [visit.errors, stood(visit)])), [late, quick].map((visits) => visits.map(() => [[], []])));
  // (the Surface over the running Jets has more than that card can do in time, and it is never free: the canvas stays as it is)
  assert.deepEqual([late[1], late[3], ...quick].map(({ asked }) => asked.some((x) => x.asked === 'the size of the canvas')), [false, false, true, true, true, true]);
});
