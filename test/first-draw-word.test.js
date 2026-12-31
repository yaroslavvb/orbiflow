// first-draw-word.test.js: whoever has the card draw with a program for the first time asks one word before it (src/first-draw.js, mayDrawFirst), or hands the draw to the page's one line of them (turnsOf), which asks it for him.
//
// Ten first visits from iPhones in the seven days before Wed 30 Dec 2026 lost 70 to 240 pictures each in their first seven seconds, with a stand of 0.3 to 0.9 s among them (episode 47193: 760 ms in which the page's own script had 2 to do). What a program draws with is built at its first draw, on a Mac, an iPad and an iPhone by
// the hands that link the others, behind all of those; and the meter's programs were drawn with while fourteen to eighteen were being linked, for the meter drew by itself and asked nobody. What a visit does by that, on a card with time in it, is in first-second.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../src/', import.meta.url));
const FILES = fs.readdirSync(ROOT, { recursive: true }).map(String).filter((name) => /\.js$/.test(name) && !/worker-data\.js$/.test(name));
/** A file's code: without its comments, but for what stands in a string. */
const codeOf = (name) => fs.readFileSync(ROOT + name, 'utf8').split('\n').map((line) => line.replace(/^\s*(?:\/\/|\*|\/\*\*).*$|(?:^|\s)\/\/ ?\(.*$|\s\/\/ .*$/g, '')).join('\n');
/** What takes a program from the card. */
const TAKES = /\b(?:finalizeStagedProgram|finalizeReadyBatch|compileProgramBatch|compileProgramWithUniforms|linkProgram|compileBatchAsync|compileAside|createPassPrograms|programsAhead|painterAhead|programsAtOnce)\(|\(asyncCompile \? programsAhead : programsAtOnce\)|(?<!\.)\bcreateProgram\(gl,/;

/**
 * Every file that takes programs from the card, and how the first draws with them are made:
 *   line    handed to the page's line of first draws, by the batch that they are made in (`firstDraws`) or by turnsOf(…).add
 *   ahead   in the steps of programs-ahead.js, which asks the word before each
 *   asks    by itself, and it asks the word
 * or why none of these.
 */
const MAKERS = {
  'chain-gl-programs.js': 'line asks', 'domain-gl.js': 'line', 'pixel-print.js': 'line', 'fluid-gl-compile.js': 'line', 'fluid-cusp-programs.js': 'line', 'fluid-sphere-programs.js': 'line', 'fluid-sphere-hand.js': 'line', 'fluid-zoom-runtime.js': 'line',
  'clocks-ball-gl.js': 'ahead', 'clocks-fold-gl.js': 'ahead', 'clocks-mesh-gl.js': 'ahead', 'clocks-shutter-gl.js': 'ahead', 'draw-prims-gl.js': 'ahead', 'draw-tile-gl.js': 'ahead', 'chain-gl.js': 'ahead', 'fluid-sphere-render.js': 'ahead',
  'programs-ahead.js': 'asks', 'fidelity-gl.js': 'ahead asks', 'canvas-bytes.js': 'asks', 'gl3.js': 'asks', 'sphere-gl.js': 'line ahead asks',
  'gl-utils.js': 'what the others take them by', 'shader-compile.js': 'the queue that hands the first draws of a batch to the line', 'fluid-pass-gl.js': 'what the passes over a finished picture take them by',
  'fluid-bloom-gl.js': 'given them made, and drawn with, by fluid-gl-compile.js', 'fluid-sphere-tent.js': 'given them made, and drawn with, by the ball\'s first batch', 'fluid-shock-gl.js': 'for a print that stands: no picture runs beside it',
  'sphere-chart.js': 'given it made by who asks for the table (fluid-sphere-render.js, sphere-gl.js)', 'skin-bake.js': 'for the pane that a press of Unfold opens, whose first picture is what the hand waits for', 'vendor/zipper/render3d-passes.js': 'the same pane',
  'vendor/motion/pattern-gl.js': 'the engine of the still patterns, with its first picture', 'vendor/motion/flow-blur.js': 'the shutter of a pane that Orbiflow has from elsewhere, with its first picture',
};
const SIGNS = { line: /\bfirstDraws\b|turnsOf\([^\n]*\)\.add\(|\bturns\.add\(/, ahead: /\b(?:programsAhead|painterAhead)\(|\? programsAhead :/, asks: /\b(?:mayDrawFirst|isInCrowd)\(/ };

test('every file of src/ that takes a program from the card says how its first draw is made, and makes it so', () => {
  const found = FILES.filter((name) => TAKES.test(codeOf(name).replace(/export (?:const|function) \w+/g, '')));
  assert.deepEqual(found.filter((name) => !MAKERS[name]), [], 'none that the table does not know: a program\'s first draw asks mayDrawFirst, or is handed to the line (src/first-draw.js)');
  assert.deepEqual(Object.keys(MAKERS).filter((name) => !found.includes(name)), [], 'and none in the table that has no program any more');
  for (const [name, how] of Object.entries(MAKERS)) for (const word of how.split(' ').filter((x) => x in SIGNS && /^(?:line|ahead|asks)(?: (?:line|ahead|asks))*$/.test(how))) assert.match(codeOf(name), SIGNS[word], `${name}: ${word}`);
});

test('nobody draws by himself, and tells the line of it, who has not asked; and who asks only whether the card is busy has a question for it, and no first draw', () => {
  // (of a picture that cannot do without a program, and has been drawn with it for the first time, the line is told: gl3.js, at the end of a frame. And of what is sent to the card and no draw: behindIt)
  const told = [], asked = [];
  for (const name of FILES) {
    if (name === 'first-draw.js') continue;
    const code = codeOf(name);
    if (/\.sent\(/.test(code) && !SIGNS.asks.test(code)) told.push(name);
    for (const line of code.split('\n')) if (/\bcardIsBusy\(\)/.test(line)) asked.push(name);
  }
  assert.deepEqual(told, []);
  assert.deepEqual([...new Set(asked)].sort(), ['canvas-probe.js', 'disc.js', 'domain-gl.js', 'gl3.js', 'meter-probes.js', 'page-draw2.js'], 'looks at a picture, a context opened, what a card can draw into, the size of a canvas, programs begun');
});
