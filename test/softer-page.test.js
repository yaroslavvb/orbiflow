// softer-page.test.js — what the built page does with a picture that a late card has made softer, played in Node (tools/lib/page-twin/). When a step is taken: test/governor-softer.test.js. That another
// surface and another print are whole again the governor sees by itself. Of these three the page has to tell it, each in a file of its own: another chart (page-charts.js), another layout (page-layout.js), and a stop of the print
// (page-play.js). As first built, on Mon 28 Dec 2026, a flow that was stopped stood at .7 of its width for as long as it was stopped, with nothing left for the card to do, and so did the Jets on the figure while the Surface was
// alone in sight, for there nobody gives a step back. The Twin's card is never late, so the page is told here how late it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { loop } from '../src/loop.js';
import { pageOnBeats, steady } from './support/page-on-beats.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js });
/** The steps that the picture is softer by, and how wide the flow is drawn. */
const SAY = (words) => run(`return ${JSON.stringify(words)} + ': ' + o.perf.tier().softer + ', ' + document.querySelector('#stage2 .fluid-gl').width`);
/** The card is late until the picture has its four steps, and in time from then on. */
const LATE = [run('o.late = 0.5'), ...rest(330), run('o.late = -0.05'), ...rest(4)];

test('another chart, another layout and a print that is stopped are whole at once, and with the Surface alone in sight the pattern gets no softer', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'softer-page-')), file = path.join(dir, 'index.html'), env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  try {
    const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
    assert.equal(build.status, 0, build.stderr);
    const html = fs.readFileSync(file, 'utf8'), asked = /= (lateness\w*\([\w$.]+, \w+, [\w$.]+\))/g;
    assert.equal(html.match(asked)?.length, 1, 'the governor asks once how late the card is (governor.js, sampleSoft)');
    fs.writeFileSync(file, html.replace(asked, (_, call) => `= globalThis.orbiflow?.late ?? ${call}`));
    const steps = [
      ...rest(60), SAY('whole'), ...LATE, SAY('late'),
      run('o.setChart("riemann")'), ...rest(3), SAY('another chart'), run('o.setChart("plane")'), ...rest(120), ...LATE, SAY('late again'),
      run('o.setMain("surface")'), ...rest(3), SAY('the Surface alone'), ...rest(120), run('o.late = 0.5'), ...rest(200), SAY('the Surface alone, the card late'), run('o.late = -0.05'), run('o.setMain("pattern")'), ...rest(120), SAY('the pattern'),
      ...LATE, SAY('late a third time'), run('o.setPrintPaused(true)'), ...rest(3), SAY('stopped'),
    ];
    const { lines, fell } = await playApart({ file, walk: { id: 'a softer picture', device: 'ipad-chrome', address: '#k=2222&print=jets', theme: 'dark', steps } });
    assert.equal(fell, undefined);
    assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], 'the page runs without an error');
    const said = Object.fromEntries(lines.filter((l) => l.startsWith('  gives "')).map((l) => l.slice(9, -1).split(': ')).map(([words, rest]) => [words, rest.split(', ').map(Number)])), [, whole] = said.whole, soft = Math.round(0.7 * whole);
    for (const words of ['late', 'late again', 'late a third time']) assert.ok(said[words][0] === 4 && Math.abs(said[words][1] - soft) <= 1, `${words}: ${said[words]} of ${whole}`);
    for (const words of ['whole', 'another chart', 'the pattern', 'stopped']) assert.deepEqual(said[words], [0, whole], words);
    for (const words of ['the Surface alone', 'the Surface alone, the card late']) assert.equal(said[words][0], 0, words);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('in Chrome the page\'s meter tells how many pictures were begun while the card had the one before, and whose a late one was', async (t) => {
  // (the laptop and the phones go by it alone: plan-late.js, lateness)
  for (const [inFlight, want] of [[1, { atWork: true, cardLate: 2 }], [0, { atWork: false, cardLate: 0 }]]) await t.test(`${inFlight} on the card as each is begun`, (t) => {
    const page = pageOnBeats(t);
    let fence = 0;
    t.after(loop.registerStage('the card', ({ t: at }) => page.meter.noteGpuMetrics({ source: 'painter', timerSupported: true, gpuInFlight: inFlight, gpuFenceSeq: ++fence }, at)));
    page.play([...steady(60), 2000 / 60, ...steady(20), 2000 / 60, ...steady(20)]);
    const { frames, atWork, cardLate, lost } = page.meter.syncMon.runStats();
    assert.deepEqual({ atWork: atWork > 0.9 * frames, cardLate, lost }, { ...want, lost: 2 });
  });
});
