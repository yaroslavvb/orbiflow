#!/usr/bin/env node
// What the screen of the iPad shows. The app knows when it handed a picture over, but not
// whether the graphics chip had drawn it in time for the next refresh. Instruments lists every
// picture that the screen took. This counts the refreshes that got no new one.
//
//   node screen.mjs                      a quarter of a minute, while a finger moves the picture
//     --seconds 15
//     --probe probes/pinch.js            run a script in the app meanwhile
//     --link 'k=3333&print=jets'         in this view
//     --out pinch.trace                  keep the recording, to open it in Instruments
//
// The app has to be on the iPad (node ipad.mjs), and the cable is not needed.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { attached, here, run } from './device.mjs';

const { values: say } = parseArgs({
  options: {
    seconds: { type: 'string', default: '15' },
    probe: { type: 'string' },
    link: { type: 'string', default: '' },
    out: { type: 'string' },
  },
});
const folder = mkdtempSync(join(tmpdir(), 'screen-'));
// Instruments leaves a raw file of up to some gigabytes beside it, and with a folder of its
// own it does not start. So remove what came meanwhile and nobody has open.
const raw = () => readdirSync(tmpdir()).filter((name) => /^instruments\w+\.ktrace$/.test(name));
const others = raw();
process.on('exit', () => {
  rmSync(folder, { recursive: true });
  for (const file of raw().filter((name) => !others.includes(name)).map((name) => join(tmpdir(), name)))
    if (spawnSync('lsof', ['-t', file]).status) rmSync(file);
});
const trace = say.out ? resolve(say.out) : join(folder, 'screen.trace');

// Record, and call `begin` when the recorder is ready, which can take it many seconds.
function record(udid, begin) {
  const instruments = ['Display', 'GPU'].flatMap((name) => ['--instrument', name]);
  const args = ['--device', udid, ...instruments, '--all-processes', '--time-limit', say.seconds + 's'];
  const recorder = spawn('xcrun', ['xctrace', 'record', ...args, '--no-prompt', '--output', trace]);
  let text = '';
  for (const stream of [recorder.stdout, recorder.stderr])
    stream.setEncoding('utf8').on('data', (part) => {
      const ready = /to stop the recording/;
      if (!ready.test(text) && ready.test(text + part)) begin();
      text += part;
    });
  return new Promise((done, fail) =>
    recorder.on('close', (code) => {
      if (!code) done();
      else fail(Error('Instruments did not record. ' + text.replaceAll(udid, 'the iPad')));
    }),
  );
}
// The rows of a table. A value is written out once, with an id, and later ones refer to it.
function table(schema) {
  const path = `/trace-toc/run/data/table[@schema="${schema}"]`;
  const xml = run('xcrun', 'xctrace', 'export', '--input', trace, '--xpath', path);
  const names = [...xml.matchAll(/<mnemonic>(.*?)</g)].map((m) => m[1]);
  const known = {};
  const rows = [];
  let cells, depth;
  for (const [, shut, tag, marks, alone, text] of xml.matchAll(/<(\/?)([\w-]+)((?:\s+[\w:-]+="[^"]*")*)(\/?)>([^<]*)/g)) {
    if (tag === 'row') {
      if (shut) rows.push(Object.fromEntries(cells.map((cell, i) => [names[i], cell])));
      [cells, depth] = [[], 0];
    } else if (!cells) continue;
    else if (shut) depth--;
    else {
      const { id, ref, fmt } = Object.fromEntries([...marks.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
      const value = known[ref] ?? { text, fmt };
      if (id) known[id] = value;
      if (!depth) cells.push(value);
      if (!alone) depth++;
    }
  }
  return rows;
}

const { udid } = attached();
await record(udid, () => {
  if (!say.probe) return console.log('Recording');
  const args = ['ipad.mjs', '--keep', '--probe', resolve(say.probe), '--link', say.link];
  spawn('node', args, { cwd: here, stdio: 'inherit' });
});

// The screen numbers what it takes. So a hole in the recording, where the numbers run on, is
// not a loss. After a sixth of a second without a new picture nothing moved.
const refresh = 1000 / 120;
const swaps = table('display-surface-swap').map((row) => [row.timestamp.text / 1e6, +row['swap-id'].text]);
const seconds = [];
const during = (t) => (seconds[Math.floor((t - swaps[0][0]) / 1000)] ??= { shown: 0, lost: 0, busy: 0 });
swaps.slice(1).forEach(([t, n], i) => {
  const [before, number] = swaps[i];
  const gone = Math.round((t - before) / refresh);
  if (gone > 20) return;
  const second = during(before);
  second.shown += n - number;
  second.lost += Math.max(0, gone - (n - number));
});
for (const row of table('metal-gpu-intervals')) {
  const t = row.start.text / 1e6;
  if (t < swaps[0][0] || row.state.fmt !== 'Active' || !row.process.fmt?.includes('WebKit.GPU')) continue;
  during(t).busy += row.duration.text / 1e6;
}

console.log('second  shown  lost  chip');
seconds.forEach(({ shown, lost, busy }, i) => {
  if (shown) console.log(`${i + 1}`.padStart(6), `${shown}`.padStart(6), `${lost}`.padStart(5), `${Math.round(busy / 10)} %`.padStart(5));
});
