#!/usr/bin/env node
// pacer-beats.mjs — what the page's pacer makes of the frame clock of every screen and engine: the table.
//
//   node tools/pacer-beats.mjs                        this tree's pacer
//   node tools/pacer-beats.mjs --beside <folder>      and another tree's beside it (a checkout of another commit, or the
//                                                     `src` of one unpacked: git archive <commit> src | tar -x -C <folder>)
//   node tools/pacer-beats.mjs --filter WebKit        the clocks whose name has that in it
//
// Under the table, the page's whole loop on Chrome on Android, whose clock a finger turns (tools/lib/phone-clock.mjs): what a
// lift and a press cost.
//
// No browser: the clocks are numbers (tools/lib/beats.mjs says whose), the pacer is the real one, with the page's meter on
// the same frames. For each clock: pictures a second; how many pictures stood for one, two, three, four refreshes of the
// screen; how many pictures' times were lost, and how many the page's own count says; the swings of the pacer between one
// refresh a picture and two; and the pictures whose motion was not that of the time since the one before.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CLOCKS, capOf, drive, knowing } from './lib/beats.mjs';
import { FINGERS, underFingers } from './lib/phone-clock.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(fileURLToPath(import.meta.url)), trees = [path.join(here, '..')], argv = process.argv.slice(2);
let filter = '';
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--beside') trees.unshift(path.resolve(argv[++i] || ''));
  else if (argv[i] === '--filter') filter = (argv[++i] || '').toLowerCase();
  else { console.error(`unknown argument ${argv[i]}`); process.exit(2); }
}

/** A tree's pacer, its loop and its meter. */
const modulesOf = async (root) => Object.assign({}, ...await Promise.all(['vendor/motion/motion-60hz.js', 'loop.js', 'vsync.js'].map((f) => import(pathToFileURL(path.join(root, 'src', f)).href))));
function pacerOf({ createMotionPacer, attachFastStepUpPacer, createSyncMonitor }) {
  return (o) => {
    const late = !!o.webkit, maxClockHz = capOf(o), mon = createSyncMonitor({ targetHz: 60, maxClockHz: Number.isFinite(maxClockHz) ? maxClockHz : 240, late });
    const r = drive(attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late, byFinger: !!o.android }), { maxClockHz }), { ...o, mon }), st = mon.stats();
    return [r.fps.toFixed(1).padStart(5), r.by.slice(1, 5).join(' / ').padEnd(21), r.lost.toFixed(1).padStart(6), `${st.lostPictures.toFixed(1)} (${st.skips})`.padStart(12), String(r.swings).padStart(3), String(r.steps).padStart(5)].join(' ');
  };
}
const modules = await Promise.all(trees.map(modulesOf)), pacers = modules.map(pacerOf);
const head = [' /sec', 'stood 1 / 2 / 3 / 4  ', '  lost', 'the page says', 'swings', 'steps'].join(' ');
console.log(`${''.padEnd(86)} one that knows   ${trees.map((t) => path.relative(process.cwd(), t).split('/').slice(-2).join('/') || 'this tree').map((s) => `| ${s.padEnd(head.length)}`).join(' ')}`);
console.log(`${'the clock'.padEnd(86)}  /sec    lost    ${trees.map(() => `| ${head}`).join(' ')}`);
for (const [engine, name, o] of CLOCKS) {
  const title = `${engine}, ${name}`;
  if (filter && !title.toLowerCase().includes(filter)) continue;
  const k = drive(knowing(), { ...o, told: true });
  console.log(`${title.padEnd(86)} ${k.fps.toFixed(1).padStart(5)} ${k.lost.toFixed(1).padStart(7)}    ${pacers.map((run) => `| ${run(o).padEnd(head.length)}`).join(' ')}`);
}
const kinds = Object.keys(FINGERS).filter((name) => `Android, ${name}`.toLowerCase().includes(filter));
if (kinds.length) {
  const phones = modules.map((m) => underFingers(m, { kinds, n: 200 }));
  console.log(`\n${'a finger on Android: pictures lost at its lift, as it comes down, and drawn too soon'.padEnd(86)} ${''.padEnd(16)} ${trees.map(() => `| ${'  lift    down    soon   the page says'.padEnd(head.length)}`).join(' ')}`);
  for (const [i, name] of kinds.entries()) console.log(`${name.padEnd(86)} ${''.padEnd(16)} ${phones.map((rows) => rows[i]).map((r) => `| ${[r.lift, r.land, r.soon].map((x) => x.toFixed(2).padStart(6)).join('  ')}   ${`${r.says.toFixed(1)} of ${r.lost.toFixed(1)}`.padStart(13)}`.padEnd(head.length + 2)).join(' ')}`);
}
