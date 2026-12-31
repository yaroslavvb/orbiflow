// The whole page on a phone whose browser keeps eight drawing contexts (src/rooms.js; the browser: tools/lib/few-contexts.mjs), in plain Node (tools/lib/page-twin/): a visit through every print, every view, the Surface, Unfold and
// Zip it up on surfaces of five kinds. The page has never more than seven at a time, the browser has none to take, and each painter that is in front has its own.
//
// And what the browser takes all the same comes back by itself. A new painter that opens a context without rooms.js, or that does not find its way back once it was let go of, fails here. (Until Mon 28 Dec 2026 the page had eight of them on
// this visit, its browser took four, the Commas', the mirrors' under a drawing and both of the Clocks', and nothing that was taken from under a picture ever came back.)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { fewContextsScript } from '../tools/lib/few-contexts.mjs';
import { PRINTS } from '../src/print-kinds.js';
import { CHARTS } from '../src/chart.js';
import { EUCLID_FRIEZE_CHARTS, EUCLID_WALLPAPER_CHARTS } from '../src/euclid-chart.js';
import { SPHERE_CENTRO_CHARTS } from '../src/sphere-chart.js';
import { PAINTERS } from '../src/plan-rooms.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), KEEPS = 8;
let dir = '';
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
/** The page of this tree, on such a browser. */
function builtPage() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rooms-page-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  const file = path.join(dir, 'index.html'), html = process.env.ROOMS_PAGE ? fs.readFileSync(process.env.ROOMS_PAGE, 'utf8') : fs.readFileSync(file, 'utf8');   // (ROOMS_PAGE: another page, to see this fail)
  fs.writeFileSync(file, html.replace(/<head[^>]*>/, (head) => `${head}<script>${fewContextsScript(KEEPS)}</script>`));
  return file;
}
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js });
/** What is asked of it once its picture is there. `who`: the painters that are to be in front. */
const looked = (what, who = []) => run(`const c = window.__contexts, r = o.rooms?.().rooms ?? [], names = (list) => list.map((it) => it.who); return JSON.stringify({ what: ${JSON.stringify(what)}, who: ${JSON.stringify(who)}, open: c.open(), most: c.most, taken: c.taken, lost: c.lost(),
  all: names(r), used: names(r.filter((it) => it.used)), away: names(r.filter((it) => it.used && it.is !== 'open')), told: o.rooms?.().told })`);
/** By which painter a print is drawn on a surface of that kind, beside the pattern's own. (The Commas have one of their own on the disc of a closed surface: page-pane.js, takesPane.) */
const painterOf = (print, kind, chart, sig) => ({ jets: ['fluid'], fluid: ['fluid'], waves: ['ripples'], fields: ['fields'] }[print] ?? (['clocks', 'scrolls'].includes(print) ? kind === 'H' ? ['clocks fold'] : ['riemann', 'proj'].includes(chart) ? ['clocks ball'] : []
  : print === 'draw' && kind === 'H' ? ['draw mirrors'] : print === 'commas' && kind === 'H' && chart === 'disc' && !sig.includes('i') ? ['commas'] : []));
const SURFACES = [['*642', 'H', CHARTS], ['*23i', 'H', ['uhp', 'band']], ['442', 'E', EUCLID_WALLPAPER_CHARTS], ['*22i', 'E', EUCLID_FRIEZE_CHARTS], ['532', 'S', SPHERE_CENTRO_CHARTS]];
const HOME = { H: 'disc', E: 'plane', S: 'globe' };
/** All the painters there are, but for Unfold's sheet of paper: that opens only where a surface has no figure of its own to open (open-unfold.js), and Zip it up has the same painter. */
const MET = ['clocks ball', 'clocks fold', 'clocks shutter', 'commas', 'draw mirrors', 'draw shutter', 'draw tiles', 'fields', 'fluid', 'pattern', 'ripples', 'surface', 'zip'];
assert.equal(MET.length, PAINTERS - 1);
/** A turn of the ball under a hand: the shutter of the prints that lie on it. */
const turn = [{ act: 'down', x: 0.5, y: 0.5, type: 'touch' }, ...[0.53, 0.57, 0.61, 0.65, 0.69].map((x) => ({ act: 'move', x, y: 0.5, type: 'touch' })), { act: 'up', x: 0.69, y: 0.5, type: 'touch' }];
/** One surface: the prints that have a painter of their own there, and one that has none; its charts; the Surface, Unfold and Zip it up. (A painter that is new to the picture is made in some twenty pictures) */
function visit([sig, kind, charts]) {
  let last = '';
  const at = (what, who, js, n = `${who}` === last ? 6 : 24) => { last = `${who}`; return [run(js), ...rest(n), looked(`${sig}: ${what}`, who)]; };
  const own = PRINTS.map((p) => [p, painterOf(p, kind, HOME[kind], sig)]).filter(([p, who]) => who.length || p === 'quotient' || p === 'draw' || p === 'clocks');
  return [
    { act: 'address', hash: `#k=${sig}&print=quotient&tab=pattern&dec=0` }, ...rest(12),
    // (the mirrors under a drawing are lines among the marks, which the Jets put away)
    ...own.flatMap(([p, who]) => (p === 'draw' ? [...at(p, who, `o.setPrint('draw'); o.setMarks(true)`), run(`o.drawDo('tiles', 'on')`), ...rest(4)] : at(p, who, `o.setPrint(${JSON.stringify(p)})`))),
    ...charts.flatMap((c) => at(`the Clocks as ${c}`, painterOf('clocks', kind, c, sig), `o.setPrint('clocks'); o.setChart(${JSON.stringify(c)})`)),
    ...(kind === 'S' ? [run(`o.setChart('globe')`), ...rest(12), ...turn, looked(`${sig}: the Clocks as a hand turns them`, ['clocks shutter']), run(`o.setPrint('draw')`), ...rest(12), ...turn] : []),
    ...at('the Surface', ['surface'], `o.setPrint('quotient'); o.setMain('surface')`), ...at('Unfold', ['surface'], `o.unfold.open(0.5)`), ...at('Zip', ['zip'], `o.unfold.close(); o.zip.open(1)`),
    run(`o.zip.close(); o.setMain('pattern')`), ...rest(4),
  ];
}
const played = {};
let file = '';
/** A visit to these surfaces, one after the other, and what was said at each stop. */
async function walk(id, device, surfaces) {
  if (played[id]) return played[id];
  const steps = [...rest(40), ...surfaces.flatMap(visit)];
  const { lines, fell } = await playApart({ file: file ||= builtPage(), walk: { id, device, address: '#k=*642&print=quotient', theme: 'dark', brief: true, steps } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], 'the page runs without an error');
  return played[id] = lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
const onPhone = () => walk('a phone', 'pixel-10', [...SURFACES, SURFACES[0], SURFACES[2]]);
const saysOf = (stops, key) => stops.filter((s) => s[key].length).map((s) => `${s.what}: ${s[key]}`);

test('on a phone the page has seven drawing contexts at a time at the most, whatever a visit opens, and its browser takes none', async () => {
  const stops = await onPhone(), last = stops.at(-1);
  assert.ok(stops.length > 80, `${stops.length} stops`);
  assert.deepEqual([last.most <= KEEPS - 1, last.taken], [true, []], `${last.most} at a time, and the browser took ${last.taken}`);
  assert.deepEqual(saysOf(stops, 'lost'), [], 'no canvas in sight has lost its context');
});

test('and at each stop of the visit the painter of the print that is in front has its context, however long it had been put away', async () => {
  const stops = await onPhone();
  assert.deepEqual(saysOf(stops, 'away'), []);
  assert.deepEqual(stops.filter((s) => s.who.some((who) => !s.used.includes(who))).map((s) => `${s.what}: ${s.who}, and there are ${s.used}`), []);
  const met = new Set(stops.flatMap((s) => s.all));
  assert.deepEqual([...met].sort(), MET, 'the visit meets them all');
  assert.ok(stops.at(-1).told.letGo >= 6, `and in it the page lets go of a good many: ${JSON.stringify(stops.at(-1).told)}`);
});

// (the page takes this one for a desk's, which keeps sixteen: rooms.js, seeTaken)
test('a browser that keeps fewer than the page takes it for takes one or two, and has what it took back in sight; from then on the page keeps to what there is room for', async () => {
  const stops = await walk('a browser that keeps fewer', 'laptop', [SURFACES[0], SURFACES[2], SURFACES[4], SURFACES[0]]), last = stops.at(-1);
  assert.ok(last.taken.length >= 1 && last.taken.length <= 2, `it took ${last.taken}`);
  assert.deepEqual([saysOf(stops, 'lost'), saysOf(stops, 'away')], [[], []]);
  assert.ok(last.open.length < KEEPS, `${last.open} at the end`);
});

test('a context that is taken from under the picture in sight comes back by itself, whichever painter\'s it is; and the telemetry counts it', async () => {
  const IN_SIGHT = [['fluid', 'fluid-gl', 'k=*642&print=jets'], ['clocks fold', 'clocks-fold', 'k=*642&print=clocks'], ['ripples', 'waves-gl', 'k=*642&print=waves'], ['fields', 'fields-gl', 'k=*642&print=fields'], ['commas', 'pat-gl', 'k=*642&print=commas'], ['pattern', 'chain-gl', 'k=*642&print=quotient'],
    ['clocks ball', 'clocks-ball', 'k=442&print=clocks&chart=riemann'], ['draw mirrors', 'clocks-lines', 'k=*642&print=draw'], ['surface', 'c3', 'k=*642&print=quotient&tab=surface'], ['zip', 'zipc', 'k=*642&print=quotient&tab=surface&zip=1']];
  const goTo = (address) => [{ act: 'address', hash: `#${address}` }, ...rest(50)];
  const { lines, fell } = await playApart({ file: file ||= builtPage(), walk: { id: 'taken in sight', device: 'pixel-10', address: '#k=*642&print=quotient', theme: 'dark', brief: true, steps: [
    ...rest(40), ...IN_SIGHT.flatMap(([who, canvas, address]) => [...goTo(address), run(`return JSON.stringify({ what: 'taken from ${who}', was: window.__contexts.take('${canvas}') })`), ...rest(50), looked(who, [who])]),
    run(`return JSON.stringify({ what: 'told', anomalies: o.fidelity.get().anomalies.filter((a) => a.kind === 'context-lost').map((a) => a.context) })`),
    // (and all of them at once, as the card is reset under the Jets)
    ...goTo(IN_SIGHT[0][2]), run(`const c = window.__contexts; return JSON.stringify({ what: 'taken from all', was: c.open().filter((name) => c.take(name)).length > 5 })`), ...rest(50), looked('fluid', ['fluid']),
    ...IN_SIGHT.slice(1).flatMap(([who, , address]) => [...goTo(address), looked(who, [who])]),
  ] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), []);
  const said = lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
  assert.deepEqual(said.filter((s) => s.was !== undefined && !s.was).map((s) => s.what), [], 'each is there to be taken');
  assert.deepEqual(said.filter((s) => s.who && (s.away.length || !s.used.includes(s.what))).map((s) => `${s.what}: ${s.away} away, there are ${s.used}`), []);
  assert.deepEqual(said.find((s) => s.what === 'told').anomalies, IN_SIGHT.map(([who]) => who));
});
