// unfold-in-the-quotient.test.js — Unfold opens in the Quotient whatever print is up, and the print of before is back once it is shut: on the whole built page in Node (tools/lib/page-twin/), by the keys that a hand presses.
// His note of Sun 27 Dec 2026, 11:49: "I think when I switch to unfold, it should use the quotient view by default. Unless I've, specifically... Yeah, I think it should always just default to the quotient view. But I have
// an option to change the layer later". (src/page-print.js, forUnfold and fromUnfold; what is seen of it: tools/check/unfold/unfold-opens-in-the-quotient.mjs)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { FAMOUS } from '../src/famous-data.js';
import { decode, makeModel, parseSignature } from '../src/model.js';
import { PRINTS } from '../src/print-kinds.js';
import { noPrintOn } from '../src/print-on.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unfold-quotient-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

// ---- what is asked of the page: written here, and run there
/** What the stage is told of the print that the figure wears, a rule or a picture; and whether its last picture goes over what comes. */
const LISTEN = `const W = globalThis.wears = { rule: null, picture: false, over: 0 }, { stage } = o;
for (const [k, f] of [['setSkin', (rule) => { W.rule = rule?.kind ?? null; }], ['setTorusTile', (tile) => { W.picture = !!tile; }], ['keepLast', () => { W.over++; }]]) { const was = stage[k]; stage[k] = (...a) => { f(...a); return was(...a); }; }`;
/** What is on the figure, by the page's own word and by the stage's: 'quotient', another print, or 'plane'. (At the end of Unfold the Pattern itself stands there, and the stage has no print) */
const SAYS = `const s = o.state(), u = o.unfold.state(), W = globalThis.wears, torus = document.getElementById('work').dataset.torus ?? '';
return JSON.stringify({ worn: s.surfacePrint, by: torus === 'tiled' ? 'the Pattern' : W.rule ?? (W.picture ? 'a picture' : ''), over: W.over, print: s.print, torus, open: !!u.open, j: u.open ? u.j : null, marks: s.marksOn, main: s.main, dec: s.dec, zip: !!o.zip.state().open, sig: s.sig, why: s.unfoldWhy, address: String(s.address).replace(/^#/, ''), kept: Object.fromEntries(Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i)).map((k) => [k, sessionStorage.getItem(k)])) });`;
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js: `${js}; return '';` }), says = { act: 'run', js: SAYS };
const press = (on) => ({ act: 'click', on }), key = (name) => ({ act: 'key', key: name }), KEY = press('#unf-open'), to = (j) => run(`o.unfold.to(${j})`);
/** Play it, and hand over what the page said at each `says`. */
async function walk(address, steps, { device = 'laptop', kept } = {}) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'Unfold in the Quotient', device, address: `#${address}`, theme: 'dark', brief: true, kept, steps: [...rest(50), run(LISTEN), run('o.stage.request()'), ...rest(3), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
const each = (n) => Array.from({ length: n }, () => [rest(1), says]);
const word = (s, name) => new URLSearchParams(s.address).get(name);
/** The address without what an open Unfold adds to it, and without how the print is named by. */
const model = (sig) => { const m = decode(`k=${sig}`); return m ?? makeModel(parseSignature(sig)); };

test('whatever print is up on the Surface, a press of the key has it in the Quotient from that press to the end, and it is back as it was once Unfold is shut', async () => {
  // (the prints of the list, those that a link brings, and Plain; each on a surface of the disc, of the plane and of the globe)
  const ways = ['3333', '442', '432'].flatMap((sig) => [...PRINTS.filter((p) => p !== 'quotient' && !noPrintOn(model(sig), p)), 'plane'].map((kind) => [sig, kind]));
  assert.ok(ways.length > 40, `${ways.length} of them`);
  // (two pages at once: with four this file asks for 1.9 GB, with two for 1.4, and it is no slower)
  const lanes = Array.from({ length: 2 }, (_, i) => ways.filter((_, k) => k % 2 === i));
  await Promise.all(lanes.map(async (lane) => {
    const steps = lane.map(([sig, kind]) => [{ act: 'address', hash: `k=${sig}&print=${kind === 'plane' ? 'weave&coat=plane' : kind}&tab=surface` }, rest(24), says, KEY, says, each(3), to(0.3), each(2), to(0.75), each(2), to(1), rest(3), says, KEY, says, rest(12), says]);
    const all = await walk('k=3333&print=quotient&tab=surface', steps), n = all.length / lane.length;
    lane.forEach(([sig, kind], i) => {
      const what = `${sig} in ${kind}`, [was, ...way] = all.slice(i * n, (i + 1) * n), back = way.splice(-2);
      assert.equal(was.worn, kind, `${what}: it is worn`); assert.ok(!was.open, what);
      way.forEach((s, k) => {
        assert.ok(s.open && s.print === 'quotient' && s.worn === 'quotient', `${what}, picture ${k}: ${s.worn}`);
        assert.equal(s.by, s.torus === 'tiled' ? 'the Pattern' : 'quotient', `${what}, picture ${k}: the stage has it`);
        assert.equal(word(s, 'print'), 'quotient', `${what}: the address says what is on the figure`); assert.equal(word(s, 'coat'), null, what);
      });
      assert.ok(way[0].over > was.over, `${what}: what stood there goes over it, and is not gone at a stroke`);
      assert.equal(way.at(-1).torus, 'tiled', `${what}: to the end`);
      // (the picture of what lay open fades over it, and nothing else does: for a third of a second it was the bare shape, which stands between two prints and is not to be seen)
      assert.equal(back.at(-1).over, way.at(-1).over, `${what}: the closed figure has it from the first picture on`);
      for (const s of back) { assert.ok(!s.open, what); assert.deepEqual([s.worn, s.print, s.marks, s.address], [was.worn, was.print, was.marks, was.address], `${what}: back`); assert.notEqual(s.by, 'quotient', `${what}: the stage has it no more`); }
    });
  }));
});

test('so it is on every surface of the catalogue that unfolds; a rosette has no Quotient, and opens in the print that it wears', async () => {
  const sigs = [...new Set(FAMOUS.entries.map((e) => e.ascii ?? e.sig))], few = [];
  const lanes = Array.from({ length: 2 }, (_, i) => sigs.filter((_, k) => k % 2 === i));
  let opened = 0, kept = 0;
  await Promise.all(lanes.map(async (lane) => {
    const all = await walk('k=3333&print=quotient&tab=surface', lane.map((sig) => [{ act: 'address', hash: `k=${encodeURIComponent(sig)}&print=jets&tab=surface&dec=0` }, rest(6), says, KEY, says, rest(2), says, run('o.unfold.close()'), says, rest(2), says])), n = all.length / lane.length;
    lane.forEach((sig, i) => {
      const [was, at, after, shut, later] = all.slice(i * n, (i + 1) * n), rosette = noPrintOn(model(sig), 'quotient');
      if (was.why || !at.open) { few.push(`${sig}: ${was.why || (at.zip ? 'Zip it up' : 'nothing')}`); return; }
      opened++; if (rosette) kept++;
      for (const s of [at, after]) assert.deepEqual([s.open, s.print, s.worn], [true, rosette ? was.print : 'quotient', rosette ? was.worn : 'quotient'], sig);
      for (const s of [shut, later]) assert.deepEqual([s.open, s.print, s.worn, s.address], [false, was.print, was.worn, was.address], `${sig}: back`);
    });
  }));
  assert.ok(opened > 135 && kept > 5, `${opened} open, ${kept} of them rosettes`);
  assert.ok(few.length < 12, `no Unfold on ${few.join('; ')}`);
});

test('a print that he takes from the list while it is open is what he sees, and stays once it is shut; Plain too, and the Pattern has under it the print of before', async () => {
  const at = 'k=3333&print=jets&tab=surface', pick = (kind) => run(`o.setPrint('${kind}')`);
  await Promise.all([['weave', 'weave'], ['jets', 'jets'], ['quotient', 'quotient'], ['plane', 'jets'], ['clocks', 'clocks']].map(async ([kind, pattern]) => {
    const [opened, picked, later, shut, again, inFront] = await walk(at, [KEY, rest(30), says, pick(kind), rest(20), says, to(0.6), rest(10), says, KEY, rest(30), says, KEY, rest(4), says, press('#tab-pattern'), rest(20), says]);
    assert.equal(opened.worn, 'quotient', kind);
    for (const s of [picked, later]) assert.deepEqual([s.open, s.worn], [true, kind], `${kind}: it opens on in it`);
    assert.deepEqual([shut.open, shut.worn, shut.print], [false, kind, kind === 'plane' ? pattern : kind], `${kind}: it stays`);
    // (and each time that he goes there it is the Quotient again: "it should always just default to the quotient view")
    assert.deepEqual([again.open, again.worn], [true, 'quotient'], `${kind}: the next time`);
    assert.deepEqual([inFront.main, inFront.print], ['pattern', pattern], `${kind}: the Pattern`);
  }));
});

test('an address opens in the print that it names, and so does a place on the way that is asked for: that is no switch of his', async () => {
  for (const kind of ['jets', 'pebbles']) {
    const [there, shut, placed] = await walk(`k=3333&print=${kind}&tab=surface&unf=0.5`, [says, KEY, rest(20), says, run('o.unfold.open(0.3)'), rest(20), says]);
    assert.deepEqual([there.open, there.worn, word(there, 'print')], [true, kind, kind], `${kind}: by its address`);
    assert.deepEqual([shut.open, shut.worn], [false, kind], `${kind}: shut`); assert.deepEqual([placed.open, placed.worn], [true, kind], `${kind}: at a place`);
  }
});

test('a page that is loaded again while Unfold is open stays as it was, and has the print of before once it is shut, with all that was set of it; another page has what the address says alone', async () => {
  const set = 'k=3333&print=jets&tune=0_36_1_1.3_0&visc=0.4&tc=c2.1.0.0&tab=surface', plain = 'k=3333&print=clocks&coat=plane&paused=1&time=2.5&tab=surface';
  for (const address of [set, plain]) {
    const [was, open] = await walk(address, [says, KEY, rest(30), to(0.4), rest(60), says]);
    assert.deepEqual([open.open, open.worn, word(open, 'tc'), word(open, 'coat')], [true, 'quotient', null, null], address);
    const shutAgain = [says, KEY, rest(60), says], [again, shut] = await walk(open.address, shutAgain, { kept: { local: {}, session: open.kept } });
    assert.deepEqual([again.open, again.worn, again.address], [true, 'quotient', open.address], `${address}: it is as it was`);
    assert.deepEqual([shut.open, shut.worn, shut.print, shut.address], [false, was.worn, was.print, was.address], `${address}: and as it was before that`);
    const [other, left] = await walk(open.address, shutAgain);
    assert.deepEqual([other.open, other.worn, left.worn, left.print], [true, 'quotient', 'quotient', 'quotient'], `${address}: another page`);
  }
});

test('with the scissors put away for it, and folded up by them: the print that he chose is on the shape that is cut, and where he chose none the Pebbles are', async () => {
  const [cut, opened, shut] = await walk('k=3333&tab=surface', [run('o.setDecompose(true)'), rest(40), says, run('o.unfold.open()'), rest(20), says, KEY, rest(30), says]);
  assert.deepEqual([cut.dec, cut.worn], [true, 'pebbles']); assert.deepEqual([opened.open, opened.dec, opened.worn], [true, false, 'quotient']); assert.deepEqual([shut.open, shut.worn], [false, 'pebbles'], 'they were there before');
  for (const [address, print] of [['k=3333&print=weave&tab=surface', 'weave'], ['k=3333&tab=surface', 'pebbles']]) {
    const [open, taken] = await walk(address, [KEY, rest(30), says, press('#dec'), rest(100), says]);
    assert.deepEqual([open.open, open.worn], [true, 'quotient'], address);
    assert.deepEqual([taken.open, taken.dec, taken.print, taken.worn], [false, true, print, print], address);
  }
});

test('he leaves it by the Pattern’s tab, by another surface, and by Zip it up, and comes from that', async () => {
  const at = 'k=3333&print=clocks&tab=surface', typed = (sig) => [{ act: 'write', on: '#custom-in', text: sig, end: 'Enter' }, rest(60)], none = 'k=3333&print=clocks&coat=plane&tab=surface';
  const [tab, back] = await walk(at, [KEY, rest(20), to(1), rest(30), press('#tab-pattern'), rest(30), says, press('#tab-surface'), rest(40), says]);
  assert.deepEqual([tab.main, tab.open, tab.print], ['pattern', false, 'clocks']); assert.deepEqual([back.main, back.worn], ['surface', 'clocks']);
  for (const [address, worn] of [[at, 'clocks'], [none, 'plane']]) {
    const [next] = await walk(address, [KEY, rest(20), to(0.5), rest(10), typed('442'), says]);
    assert.deepEqual([next.sig, next.open, next.worn], ['442', false, worn], `${address}: the next surface has what he chose`);
  }
  const [zip, opened, shut] = await walk(at, [run('o.zip.open()'), rest(40), says, press('#zip-kind'), rest(20), says, press('#unf-kind'), rest(40), KEY, rest(40), says]);
  assert.ok(zip.zip && !zip.open); assert.deepEqual([opened.zip, opened.open, opened.worn], [false, true, 'quotient']); assert.deepEqual([shut.zip, shut.open, shut.worn], [false, false, 'clocks']);
});

// (By that switch the open pattern was taken away at a stroke, and for one picture its edges stood alone in the pane, with nothing between them. Found on Mon 28 Dec 2026, as the kaleidoscopes got the switch: their proof has a single zip)
test('from Unfold over to Zip it up what lay open fades as the patch comes, wherever it stood, and the figure does not come back over the patch', async () => {
  const over = { act: 'run', js: `const last = [...document.getElementById('unfview').children].find((e) => e.className === 'unf-last'), z = o.zip.state(); return JSON.stringify({ zip: z.open, there: z.drawn && !z.busy, unf: !!o.unfold.state().open, last: last ? Number(last.style.opacity || 1) : null, figure: document.getElementById('c3').style.opacity, patch: document.getElementById('zip-stage').style.opacity, away: document.getElementById('unfview').hidden });` };
  const lanes = [['*642', '*22', '*2222'], ['*|*|*', '*5.', '532', '3333']];
  await Promise.all(lanes.map(async (lane) => {
    const ways = lane.flatMap((sig) => [0.3, 0.6, 1].map((at) => [sig, at])), all = await walk('k=2222&tab=surface', ways.map(([sig, at]) => [{ act: 'address', hash: `k=${encodeURIComponent(sig)}&tab=surface&dec=0` }, rest(24), run(`o.unfold.open(${at})`), rest(12), press('#unf-kind'), over, rest(5), over, rest(60), over]));
    ways.forEach(([sig, at], i) => {
      const what = `${sig} from ${at}`, [press1, soon, end] = all.slice(3 * i, 3 * i + 3);
      assert.deepEqual([press1.zip, press1.unf, press1.last], [true, false, 1], `${what}: at the press all of it is still there`);
      assert.ok(soon.last > 0 && soon.last < 1, `${what}: five pictures on it is on its way out, ${soon.last}`);
      assert.deepEqual([end.zip, end.there, end.last, end.away, end.figure, end.patch], [true, true, null, true, '0', ''], `${what}: it is gone, and the patch stands there alone`);
    });
  }));
});

test('the marks stay as he has them, on or off, whichever way he turns them there', async () => {
  // (the Jets and the Pants open without the group's marks where he chooses them. That is no reason to put them out as those come back)
  for (const print of ['jets', 'pants', 'clocks']) for (const on of [true, false]) {
    const [was, open, shut] = await walk(`k=3333&print=${print}&marks=${+on}&tab=surface`, [says, KEY, rest(20), says, KEY, rest(30), says]);
    assert.deepEqual([was.marks, open.marks, shut.marks], [on, on, on], `${print}, ${on ? 'with' : 'without'} its marks`); assert.equal(shut.address, was.address, print);
  }
  const [end, turned, shut] = await walk('k=3333&print=clocks&tab=surface', [KEY, rest(20), to(1), rest(40), says, key('g'), rest(20), says, KEY, rest(30), says]);
  assert.deepEqual([end.marks, turned.marks, shut.marks], [true, false, false]); assert.equal(shut.worn, 'clocks');
});

test('a flow that makes way keeps its ink out of sight, and goes on from there: once Unfold is shut, and where he takes it from the list meanwhile; another print has it begin anew', async () => {
  const CLOCK = { act: 'run', js: `const s = o.state(); return JSON.stringify({ clock: o.jets()?.clock ?? null, runs: s.fluidActive, worn: s.surfacePrint });` }, pick = (kind) => run(`o.setPrint('${kind}')`);
  for (const print of ['jets', 'fluid']) {
    const [was, away, , back, on] = await walk(`k=3333&print=${print}&tab=surface`, [rest(60), CLOCK, KEY, rest(40), CLOCK, rest(40), CLOCK, KEY, rest(1), CLOCK, rest(20), CLOCK]);
    assert.deepEqual([was.runs, away.runs, away.worn, back.runs, back.worn], [true, false, 'quotient', true, print], print);
    if (print === 'fluid') continue;
    assert.ok(was.clock > 0.5 && Math.abs(away.clock - was.clock) < 0.1, `it stands still meanwhile: ${was.clock} s, and ${away.clock}`);
    assert.ok(back.clock >= away.clock && back.clock < away.clock + 0.2 && on.clock > back.clock + 0.1, `and goes on: from ${away.clock} to ${back.clock} and ${on.clock}`);
  }
  const [was, taken, , , again] = await walk('k=3333&print=jets&tab=surface', [rest(60), CLOCK, KEY, rest(20), pick('jets'), rest(2), CLOCK, pick('weave'), rest(4), CLOCK, KEY, rest(20), CLOCK, pick('jets'), rest(2), CLOCK]);
  assert.ok(taken.clock >= was.clock && taken.worn === 'jets', `taken from the list: ${taken.clock} s, after ${was.clock}`);
  assert.ok(again.clock < 0.2 && again.worn === 'jets', `after another print: ${again.clock} s`);
});
