// A pane is timed when it has its picture, and as the picture that it is (tools/lib/pane-ready.mjs). From the night of Fri 25 Dec 2026 on the ruler of a frame's cost read 0.1 ms of the card for a print that takes 8 to
// 10: the page makes its programs ahead since two days before, in the card's own time, and the ruler's clock was through before they were there. The class: every tool that turns the page's clock and times its frames, sets
// them side by side or counts what the page says of them, or times a trace in Safari; every trace's address against what the trace says of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { LEAST_PAINTED, cardAtOnce, paintedShare, paneLacks, paneReadyScript, pictureFault, untilPictured } from '../tools/lib/pane-ready.mjs';
import { installSteppedClock } from '../tools/perf/stepped-cost.mjs';
import { buildSafariInitScript } from '../tools/perf/bench-safari.mjs';
import { LAPTOP_WEBKIT_CASES, evaluateGateCase } from '../tools/webkit-fps-gate.mjs';
import { OVERNIGHT_TRACES, TELEMETRY_TRACES, TRACES } from '../tools/perf/traces.mjs';
import { decode, sigText } from '../src/model.js';
import { lookOf } from '../src/page-address.js';
import { euclidChartOf } from '../src/euclid-chart.js';
import { PRINTS } from '../src/print-kinds.js';

const EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, OPTS = { prints: PRINTS, eye0: EYE, flatChartOf: euclidChartOf, defaultTabOf: () => 'pattern' };
/** What a page shows at an address, by the page's own reader of it. */
function shownAt(hash) {
  const m = decode('#' + hash), look = lookOf('#' + hash, m, OPTS);
  return { lacks: [], sig: sigText(m), print: look.named ? look.print : 'the page\'s own', chart: m.kind === 'E' ? look.euclidChart : m.kind === 'S' ? look.sphereChart : look.chart, main: look.tab };
}

test('every trace says what its address shows: the print by its name, the chart and the tab', () => {
  const wrong = [...TRACES, ...TELEMETRY_TRACES, ...OVERNIGHT_TRACES].map((t) => [t.id, pictureFault(t, shownAt(t.hash))]).filter(([, fault]) => fault);
  assert.deepEqual(wrong, []);
  for (const c of LAPTOP_WEBKIT_CASES) assert.equal(shownAt(c.hash).print, c.print, c.id);
});

test('a pane that lacks its picture, or shows another, has no number: the words say which', () => {
  const trace = { sig: '23i', print: 'chain', chart: 'uhp', tab: 'pattern' }, is = { lacks: [], sig: '23∞', print: 'chain', chart: 'uhp', main: 'pattern' };
  assert.equal(pictureFault(trace, is), '');
  assert.equal(pictureFault({}, { ...is, print: 'jets' }), '', 'an address of one\'s own says nothing of itself');
  assert.match(pictureFault(trace, { ...is, print: 'jets' }), /shows the print jets, not chain/);
  assert.match(pictureFault(trace, { ...is, chart: 'disc', main: 'surface' }), /the chart disc, not uhp and the tab surface, not pattern/);
  assert.match(pictureFault(trace, { ...is, lacks: ['the first picture of its fluid'] }), /no picture to time: the pane still waits for the first picture of its fluid/);
  const sixty = { n: 90, fps: 60, min1sFps: 60, p95Ms: 2, moved: true, said: [] };
  assert.equal(evaluateGateCase(sixty).pass, true);
  assert.equal(evaluateGateCase({ ...sixty, fault: 'no picture to time: …' }).pass, false, 'sixty pictures a second of nothing do not pass the WebKit gate');
});

/** A page of which one job after another is in the making, each for so many ms of the machine's time, on a clock that a frame takes a tenth of a ms of. */
function page({ jobs, moving = false, awaited = 0 }) {
  let t = 0, frames = 0;
  const at = () => jobs.some(([from, to]) => t >= from && t < to);
  globalThis.window = { __paneLacks: paneLacks, orbiflow: { state: () => ({ moving, figureWaits: false }), shaders: () => ({ active: at() }), fluid: () => ({ awaited: t < awaited }) } };
  return { hand: { frame: async () => { frames++; t += 0.1; }, breathe: async (ms) => { t += ms; }, real: () => t }, frames: () => frames, now: () => t };
}

test('a clock that a tool turns goes on until nothing is in the making, and says what was missing when its time is over', async (c) => {
  c.after(() => { delete globalThis.window; });
  const rest = page({ jobs: [[0, 400], [404, 700]] }), one = await untilPictured(rest.hand);
  assert.deepEqual(one.lacks, []);
  assert.ok(rest.now() > 700, `it went on at ${rest.now()} ms, between two programs`);
  assert.ok(one.frames >= 75, 'more than a second at rest with nothing in the making');
  const play = page({ jobs: [[0, 400]], moving: true, awaited: 900 }), two = await untilPictured(play.hand);
  assert.deepEqual(two.lacks, []);
  assert.ok(play.now() > 900 && play.now() < 920, `in Play it goes no further than the picture: ${play.now()} ms`);
  const held = page({ jobs: [[0, Infinity]], awaited: Infinity }), three = await untilPictured({ ...held.hand, limitMs: 2000 });
  assert.deepEqual(three.lacks, ['the first picture of its fluid', 'programs that are being made']);
  assert.ok(held.now() < 2100);
  globalThis.window = { __paneLacks: paneLacks };
  assert.deepEqual((await untilPictured({ ...held.hand, limitMs: 0 })).lacks, ['the page itself']);
});

test('a frame of the ruler\'s lasts until the card is through and the programs begun in it are there, and none of that wait is timed', async () => {
  let wall = 0;
  class Card {
    linkProgram(p) { p.at = wall + 120; }
    deleteProgram() {}
    fenceSync() { return { at: wall + 7 }; }
    isContextLost() { return false; }
    isSync() { return true; }
    getSyncParameter(s) { return wall >= s.at ? 2 : 1; }
    getExtension() { return { COMPLETION_STATUS_KHR: 7 }; }
    getProgramParameter(p) { return wall >= p.at; }
  }
  Object.assign(Card.prototype, { SIGNALED: 2, SYNC_STATUS: 5 });
  const later = (f, ms) => { setImmediate(() => { wall += ms; f(); }); };
  class Channel { constructor() { const a = {}, b = { postMessage: () => later(() => a.onmessage?.({}), 0.05) }; this.port1 = a; this.port2 = b; a.postMessage = () => {}; } }
  const env = { performance: { now: () => wall }, setTimeout: (f, ms) => later(f, Math.max(1, ms)), clearTimeout() {}, MessageChannel: Channel, WebGL2RenderingContext: Card };
  const link = Card.prototype.linkProgram, W = installSteppedClock(env, { document: null, realNow: () => wall, quietWarnings: true });
  const gl = new env.WebGL2RenderingContext(), program = {}, dropped = {};
  const row = await W.frame(() => { gl.linkProgram(program); gl.linkProgram(dropped); gl.deleteProgram(dropped); gl.fenceSync(); });
  assert.ok(gl.getProgramParameter(program), `the program is there by the next frame (${wall.toFixed(0)} ms)`);
  assert.deepEqual(row.slice(0, 3), [0, 0, 0]);
  const was = wall; await W.frame(null);
  assert.equal(wall, was, 'and a frame that begins none waits for none');
  W.restore();
  assert.equal(Card.prototype.linkProgram, link);
});

test('every tool that turns the page\'s clock waits for the picture, or has a card that answers at once', () => {
  const root = path.join(import.meta.dirname, '..'), all = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(`${dir}/${e.name}`) : e.name.endsWith('.mjs') ? [`${dir}/${e.name}`] : []));
  const clock = /performance\.now = |virtualClockInitScript|import \{[^}]*\b(clockInit|ownScreen|steppedInit)\b[^}]*\} from/, asks = /pane-ready\.mjs|\b[sS]\.made\(|S\.made = |shaders\(\)\.active|parallel_shader/;
  // (neither has a page: the meters' record and the loop, fed in Node)
  const none = ['tools/lib/meter-tape.mjs', 'tools/lib/page-tape.mjs'], text = (f) => fs.readFileSync(path.join(root, f), 'utf8'), ours = all('tools').filter((f) => !/^tools\/check\/(?!helpers\/(own-screen|stepped)\.mjs)/.test(f) && clock.test(text(f)));
  assert.ok(ours.length >= 14, `the search finds them: ${ours.length}`);
  assert.deepEqual(ours.filter((f) => !none.includes(f) && !asks.test(text(f))), []);
  assert.deepEqual(none.filter((f) => !ours.includes(f)), []);
  // that card says of one thing alone that it has it not
  class Card { getExtension(name) { return { name }; } }
  const page = { WebGL2RenderingContext: Card }; page.window = page;
  vm.runInNewContext(`(${cardAtOnce})()`, page);
  assert.equal(new Card().getExtension('KHR_parallel_shader_compile'), null);
  assert.deepEqual(new Card().getExtension('EXT_color_buffer_float'), { name: 'EXT_color_buffer_float' });
});

test('next to nothing in a pane is no picture: the marks and the edge of a disc on its ground', () => {
  const W = 400, H = 300, still = (paint) => { const rgba = new Uint8Array(4 * W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rgba.set([...(paint(x - W / 2, y - H / 2) || [12, 18, 24]), 255], 4 * (y * W + x)); return { rgba }; };
  const edge = (x, y) => Math.abs(Math.hypot(x, y) - 140) < 1 && [200, 200, 200], marks = (x, y) => (((x + 400) % 60) - 30) ** 2 + (((y + 300) % 60) - 30) ** 2 < 25 && [230, 160, 40];
  assert.equal(paintedShare(still(() => null)), 0);
  const bare = paintedShare(still((x, y) => edge(x, y) || marks(x, y)));
  assert.ok(bare > 0.02 && bare < LEAST_PAINTED, `marks alone: ${bare}`);
  const full = paintedShare(still((x, y) => Math.hypot(x, y) < 140 && [90 + (x & 63), 60, 120 + (y & 63)]));
  assert.ok(full > 0.4, `a disc with a print in it: ${full}`);
});

test('what goes to the page as text can be read by it', () => {
  for (const text of [paneReadyScript, buildSafariInitScript({ stepped: true }), buildSafariInitScript({ stepped: false })]) assert.doesNotThrow(() => new Function(text));
  assert.match(buildSafariInitScript({ stepped: true }), /window\.__untilPictured = async function untilPictured/);
});
