// The pane's tape (tools/pane-tape.mjs, tools/lib/pane-tape.mjs, tools/lib/pane-cells.mjs), in three parts, one for
// each file as it came: the recorder (its canonical form; a short script of its own, played twice to one tape, that
// passes every setVisible of D.draw, each of which turned round it sees); the script (the same steps for a seed;
// two recordings of the quick runs are one tape); the command (the Clocks' block and D.draw found; what the spec asks
// to be written down is on the tape; each setVisible of D.draw turned round, and one put after the anchor's drop it
// came before, seen by the runs; D.draw cut into its four worlds by S/design/ps2_cut.mjs the same tape, and the five
// spoilings of that cut seen). Node only, each run in a thread of its own; about a minute on the mini (63 s at a load
// of 7, Mon 14 Dec 2026; the looks before measured up to two and a half minutes at a load of 20).
// Since Mon 14 Dec 2026 (the review of plan/pane-tape, its musts M1 to M3) also: the probes after each run's tour, the
// same for a pane whatever the seed; a value a painter draws seen through the stand-ins (an argument of a call, a
// property's value, a point of a Path2D: spoiled copies of disc.js and disc-paint-2d.js on a script of the test's
// own); canUseChainGL's calls on the tape; and the command run as a lane runs it, whose exit code is the proof the
// painters' lanes give (a spoiled copy through --disc ends 1, the tree's own disc.js 0). Each of these was seen to
// fail on a copy of the tool blinded in the way it guards against (the review's TS1 to TS5).
// Since the second look of Mon 14 Dec 2026 (R2-M2), for five more ways of blinding the tool (TS8 to TS12): a value
// seen only in a try's arguments (the globe's phone rule) and one only in a pool's digest (the print under the pattern
// painted after it); page.js's block without what it writes on `o` for the Clocks, seen only at their sync line; the
// command's --disc of a value drawn and nothing else, and its --base, the painters' lanes' proof, against HEAD's own
// src/ with one value drawn otherwise, each ending 1 at a 2D digest line. And a tree named through a link (macOS's
// /tmp and /var) played through the hooks, as the tree is: it was not, and that --base test found it.
// Since the third look of Mon 14 Dec 2026 (R3-M2, R3-M4): no test asserts D.draw's present shape where the painters'
// lane P1 will run it (the setVisible sweeps are of src/disc.js, not of D.draw's braces; D.draw's length and its count
// of spoilings are asserted only for the text CHANGES_NOTHING is of; the spoilings are found at any indentation and
// under either name of the lets), so that the whole file passes on today's tree and on P1's cut of it; and THE CORPUS
// (below): the spoilings the reviews have shown the tool sees, each held to the place where it is first seen, played
// in the recorder and through the command (--base and --record of a commit that is not HEAD, --compare, --spoil).
// It takes the place of the guards written for one blinding each; the DROPPED list of the round before is in it.
// Since the fourth look of Mon 14 Dec 2026 (R4-M1, R4-S1 to R4-S3): the corpus is played on a fixed src/, that of the
// commit CORPUS_SRC taken out of git, with this tree's tool doing the recording, so that it holds the TOOL and never
// the tree's src/ (it failed on the painters' P1 step 2, a tree the tool proves the same tape); its command part is of
// that commit too. And: every run's script ends with its pane's probes, the five whole runs as much as the quick ones;
// a command given no --runs plays every run, and one that meets a run it cannot play ends 2 and says so; the corpus
// holds a property set moved past the call it styles (G1).
//
// CHANGES_NOTHING: the spoilings of D.draw (node tools/pane-tape.mjs --spoil) that leave the tape as it is, each with
// the reason it changes nothing the page does, or why no cell can tell it. The command reads this list from this
// file's text; a spoiling that lives and is not named here fails it. Since the painters' lane P1 D.draw is its head
// and four calls: the functions its worlds were moved into are spoiled through `--spoil --lines <a-b>`, and their
// survivors are not listed here, for the command's run of D.draw would call another span's ids stale (the painters'
// P2, step 0, Tue 15 Dec 2026: their survivors and reasons are in its report). Since P2's last step the list is of its
// D.draw (the plan's world asked, and the walks called).

import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

import { feed, createHasher, digestOf, textOf, label, countCanUse, CAN_USE_DEF } from '../tools/lib/pane-tape.mjs';
import { paneScript, probeSteps, RUNS, QUICK, PANES } from '../tools/lib/pane-cells.mjs';
import { runsOf, clocksBlockOf, drawSpanOf, spoilingsOfSpan, recordTree, playAll, firstDifference, textDigest, takeOut } from '../tools/pane-tape.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'tools', 'lib', 'pane-tape.mjs');
const CMD = path.join(ROOT, 'tools', 'pane-tape.mjs');
const DISC = fs.readFileSync(path.join(ROOT, 'src', 'disc.js'), 'utf8');
const PAINT2D = fs.readFileSync(path.join(ROOT, 'src', 'disc-paint-2d.js'), 'utf8');
/** A text with `from` put as `to`, where `from` is there exactly `times` times (else the test's spoiling is lost). */
function spoilText(text, from, to, times = 1) {
  assert.equal(text.split(from).length - 1, times, `the text to spoil is not where it was (${times} times): ${from}`);
  return text.split(from).join(to);
}
/**
 * The same by a pattern (`to` as String.replace takes it): for a text inside D.draw's worlds, which the painters'
 * lane P1 moves into functions of their own two spaces in (step 1) and whose thirteen lets it makes one record,
 * `drew` (step 4: lastPatScale is drew.patScale): the patterns take any indentation and either name, so that those
 * steps leave the spoilings where they find them. Asserts the pattern is there `times` times.
 */
function spoilAt(text, re, to, times = 1) {
  const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  assert.equal((text.match(all) || []).length, times, `the text to spoil is not where it was (${times} times): ${re}`);
  return text.replace(all, to);
}
/** The thirteen lets' names, as they are and as P1 step 4 names them in `drew`. */
const LET = (name) => `(?:last${name[0].toUpperCase()}${name.slice(1)}|drew\\.${name})`;

// (the text of D.draw the list is of: the first sixteen hex digits of its SHA-256, tools/pane-tape.mjs textDigest)
export const CHANGES_NOTHING_FOR = '0c076532f178248d';
export const CHANGES_NOTHING = {
  "D.draw: if turned round #1": "the flat subtype is read only when a flat surface is drawn, and the page sets it at each load of one (page.js load: D.setEuclidSubtype) and hands the same in each of its draws: a draw that sets it again, or one of another kind that sets it to 'wallpaper' (the next load sets it back), changes no picture",
  "D.draw: !== -> === #1": "the flat subtype is read only when a flat surface is drawn, and the page sets it at each load of one (page.js load: D.setEuclidSubtype) and hands the same in each of its draws: a draw that sets it again, or one of another kind that sets it to 'wallpaper' (the next load sets it back), changes no picture",
  "D.draw: && -> || #2": "only a flat surface's draw hands a flat chart's name in `chart` (draw2 hands a hyperbolic chart's for H, none for S and B)",
  "D.draw: === -> !== #4": "normSphereChart keeps 'projdisc' and 'lambert' as they are (sphere-chart.js): the special case and the normalising give the same chart for every name the page hands",
  "D.draw: 'projdisc' -> 'projdisc~' #1": "normSphereChart keeps 'projdisc' and 'lambert' as they are (sphere-chart.js): the special case and the normalising give the same chart for every name the page hands",
  "D.draw: || -> && #2": "normSphereChart keeps 'projdisc' and 'lambert' as they are (sphere-chart.js): the special case and the normalising give the same chart for every name the page hands",
  "D.draw: || -> ?? #2": "normSphereChart keeps 'projdisc' and 'lambert' as they are (sphere-chart.js), so the chart is the same whichever way the test goes",
  "D.draw: === -> !== #5": "normSphereChart keeps 'projdisc' and 'lambert' as they are (sphere-chart.js): the special case and the normalising give the same chart for every name the page hands",
  "D.draw: 'lambert' -> 'lambert~' #1": "normSphereChart keeps 'projdisc' and 'lambert' as they are (sphere-chart.js): the special case and the normalising give the same chart for every name the page hands",
  "D.draw: ?: turned round #3": "normSphereChart keeps 'projdisc' and 'lambert' as they are (sphere-chart.js): the special case and the normalising give the same chart for every name the page hands",
  "D.draw: 0 -> (-1) #4": "draw2 and the Fluid's bare draw hand a finite uhpAngle always (chart.js defaultUhpAngle): Number.isFinite never fails",
  "D.draw: 0 -> 1 #4": "draw2 and the Fluid's bare draw hand a finite uhpAngle always (chart.js defaultUhpAngle): Number.isFinite never fails",
  "D.draw: 0 -> (-1) #5": "draw2 hands a level of detail from 0 to 1 (the governor's lod): the clamps at -1, 2 and the default -1 (clamped to 0) give the same level",
  "D.draw: 1 -> 2 #1": "draw2 hands a level of detail from 0 to 1 (the governor's lod): the clamps at -1, 2 and the default -1 (clamped to 0) give the same level",
  "D.draw: || -> ?? #3": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: 0 -> (-1) #6": "draw2 hands a level of detail from 0 to 1 (the governor's lod): the clamps at -1, 2 and the default -1 (clamped to 0) give the same level",
  "D.draw: || -> ?? #4": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: || -> ?? #5": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: 'S' -> 'S~' #1": "activeChartKey only names the chart for withZoomStep, which never gives a sphere a step (zoomShuts is false) and also compares the frame's model, never one of another kind",
  "D.draw: && -> || #10": "a zoom's step is read only on the plane (effMotion: disc.js:1002, handed to src/plan-pane.js planStrands at :1018): a projected chart, the sphere and the bad orbifold never read it, and withZoomStep keeps the frame alike either way",
  "D.draw: || -> ?? #8": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: || -> ?? #9": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: && -> || #16": "the colours are empty only in the Fluid's bare draw (page-bare-fluid.js, draw2BareFluid), whose names and collar are empty too: n is 0 either way",
  "D.draw: || -> ?? #10": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: || -> ?? #11": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: || -> ?? #12": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: || -> ?? #14": "a scene always has its lines (pattern.js scene, page-scene.js makeEmptyScene): with the marks off the right side is false either way",
  "D.draw: || -> ?? #15": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: || -> ?? #16": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: || -> ?? #17": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: || -> ?? #18": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
  "D.draw: || -> ?? #19": "`x || d` and `x ?? d` differ only where x is 0, '', false or NaN; here x is a list, an object, a positive number or nothing whenever the page hands it",
};

// (a deep comparison of tapes or scripts is asked through isDeepStrictEqual, with a message of its own: assert's own
// message for a failure would set two scripts of a thousand steps side by side, which took the process past the
// memory it had and it was killed (SIGKILL) when the probes were dropped, the review's TS7, on Mon 14 Dec 2026)

// ---------------------------------------------------------------------------------------------------- the recorder

/** One recording in a thread of its own (the recorder's worker body): { ok, lines, throws, seen, error }. */
function play(job) {
  return new Promise((resolve) => {
    const w = new Worker(LIB, { workerData: { paneTape: job } });
    w.once('message', (m) => { w.terminate(); resolve(m); });
    w.once('error', (e) => resolve({ ok: false, error: String((e && e.stack) || e) }));
  });
}

test('the canonical form: keys sorted, numbers exact, -0 kept, an object met again by where it was first met, labels', () => {
  const h = (v) => { const x = createHasher(); feed(x, v); return x.hex(); };
  assert.equal(h({ a: 1, b: 2 }), h({ b: 2, a: 1 }));
  assert.notEqual(h({ a: 0 }), h({ a: -0 }));
  assert.notEqual(h(0.1 + 0.2), h(0.3));
  assert.notEqual(h([1, 2]), h([2, 1]));
  const strands = Object.assign([[0, 0, 1]], { look: 'mail' }), other = Object.assign([[0, 0, 1]], { look: 'fill' });
  assert.notEqual(h(strands), h(other), 'an array\'s other keys are part of it');
  const loop = { x: 1 }; loop.self = loop;
  assert.match(digestOf(loop), /^#[0-9a-f]{16}$/);
  const shared = { p: [1, 2] };
  assert.notEqual(h({ a: shared, b: shared }), h({ a: shared, b: { p: [1, 2] } }), 'the same object twice is told from two alike');
  const named = label({ big: new Array(1000).fill(0) }, 'model:x');
  assert.equal(textOf({ m: named }), '{m:@model:x}');
  assert.equal(textOf(new Set([1])), digestOf(new Set([1])));
  assert.notEqual(digestOf(new Set([1, 2])), digestOf(new Set([2, 1])), 'a Set in its order');
  assert.notEqual(digestOf(new Float64Array([0.1])), digestOf(new Float64Array([0.1 + 1e-16])));
  assert.equal(textOf({ b: [1, 'x', null, undefined, true], a: -0 }), '{a:-0,b:[1,"x",null,undefined,true]}');
});

// A script of the recorder's own: each world of D.draw and each painter's answer in turn, so that every setVisible
// of D.draw is passed (lines of 791c7f8: 550 the bad orbifold, 615 the globe in 2D, 646 the Fluid, 715 the projected
// chart folded, 762 the ring's shutter, 768 the ring's refused shutter with a print under it, 775 the projected chart
// in 2D, 818 the plane folded, 1023 the plane in 2D, 1058 the plane's refused shutter).
const OK = { ready: true, strands: { draw: true, anchor: true, cones: true, lines: true, segs: true, ideal: true }, blur: { reach: true, draw: true }, mesh: { reach: true, draw: true, marks: {} }, sphere: { draw: true }, reproj: { draw: true }, pass: { ready: true, can: true, draw: true, info: { cones: true, lines: true, segs: true } }, clocks: {} };
const NO = { ready: true, strands: { draw: false }, blur: { reach: true, draw: false }, mesh: { reach: true, draw: false }, sphere: { draw: false }, reproj: { draw: false }, pass: { ready: true, can: false, draw: false, reason: 'bake-failed' }, clocks: {} };
const step = (op, v, a, dt = 16.667) => ({ op, v, a, dt, label: `${op} ${v.sig} ${v.chart}`, readMarks: true });
export const RECORDER_SCRIPT = Object.freeze({
  seed: 7,
  pane: { W: 900, H: 700, dpr: 2, screen: [1440, 900], inner: [1440, 860], coarse: false },
  steps: [
    step('load', { sig: '3333', chart: 'disc' }, OK, 300),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true }, OK),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true }, OK),
    step('reproject', { sig: '3333', chart: 'disc', motion: 'none' }, OK),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true, motion: 'big' }, { ...OK, pass: NO.pass }),
    step('draw', { sig: '3333', chart: 'disc', print: 'odd', marks: true, motion: 'big' }, NO),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true }, { ...NO, ready: false }),
    step('draw', { sig: '3333', chart: 'uhp', print: 'chain', fluid: true }, OK),
    step('load', { sig: '532', chart: 'globe' }, OK, 300),
    step('draw', { sig: '532', chart: 'globe', canon: true, marks: false }, OK),
    step('draw', { sig: '532', chart: 'globe', canon: true }, NO),
    step('load', { sig: '*632', chart: 'proj' }, OK, 300),
    step('draw', { sig: '*632', chart: 'proj', print: 'none', marks: true }, OK),
    step('draw', { sig: '*632', chart: 'proj', print: 'none' }, NO),
    step('load', { sig: '*22∞', chart: 'ring' }, OK, 300),
    step('draw', { sig: '*22∞', chart: 'ring', print: 'none', motion: 'turn' }, { ...OK, pass: NO.pass }),
    step('draw', { sig: '*22∞', chart: 'ring', fluid: true, under: 'paint', motion: 'turn' }, NO),
    step('load', { sig: '23', chart: 'disc' }, OK, 300),
    step('draw', { sig: '23', chart: 'disc' }, OK),
  ],
});

test('the recorder: its own script played twice in two threads is one tape, and it writes the tries, the clears and the readers', async () => {
  const one = await play({ root: ROOT, script: RECORDER_SCRIPT });
  const two = await play({ root: ROOT, script: RECORDER_SCRIPT });
  assert.ok(one.ok, one.error);
  assert.equal(one.throws, 0, 'a step threw on the unspoiled tree');
  assert.ok(isDeepStrictEqual(two.lines, one.lines), `two recordings of the recorder's script differ: ${JSON.stringify(firstDifference(one.lines, two.lines, 2))}`);
  const has = (re) => one.lines.some((l) => re.test(l));
  for (const re of [/^try folding #/, /^try strands-gl #/, /^try 2d-blur #/, /^try sphere-gl #/, /^try reproj #/, /^-> drew$/, /^-> no/, /^make folding pass$/,
    /^vis 0$/, /^vis 1$/, /^anchor drop$/, /^clear c2 /, /^clear pool\d /, /^image pool\d -> c2 /, /^under paint ctx:pool0$/, /^now$/, /^read path /, /^read marks #/]) assert.ok(has(re), `no line ${re}`);
});

/**
 * Every setVisible(true) and setVisible(false) of src/disc.js: where in the text each stands. All ten are D.draw's at
 * 791c7f8 and after (550 the bad orbifold, 615, 646, 715, 762, 768, 775, 818, 1023, 1058); the painters' lane P1 moves
 * nine of them out of D.draw's braces into its worlds' functions (step 1), so the sweep is of the file, not of
 * D.draw's braces (the third look of Mon 14 Dec 2026, its R3-M2: a sweep of the braces saw one site of ten on P1's
 * tree, and asserted ten).
 */
function setVisibleSites(text) {
  const sites = [...text.matchAll(/setVisible\((true|false)\)/g)].map((m) => m.index);
  assert.ok(sites.length > 0, 'src/disc.js: no setVisible(true) or setVisible(false) to turn round');
  return sites;
}

test('the recorder sees each setVisible of src/disc.js turned round, on its own script', async () => {
  const clean = (await play({ root: ROOT, script: RECORDER_SCRIPT })).lines;
  const sites = setVisibleSites(DISC);
  const res = await Promise.all(sites.map((at) => {
    const was = /setVisible\((true|false)\)/.exec(DISC.slice(at))[1];
    return play({ root: ROOT, script: RECORDER_SCRIPT, discText: DISC.slice(0, at) + `setVisible(${was === 'true' ? 'false' : 'true'})` + DISC.slice(at + `setVisible(${was})`.length), against: clean });
  }));
  res.forEach((r, i) => assert.ok(r.seen, `setVisible at line ${DISC.slice(0, sites[i]).split('\n').length} turned round: the tape did not see it (${r.error || 'the same tape'})`));
});

// A script of the test's own for the values a painter draws: the hyperbolic plane's rim laid in the light theme and
// then in the dark (the pane keeps it: disc.js, the plane's kept rim), then the chain print drawn in 2D, every GL
// painter refusing, whose strands the 2D painter lays into paths (disc-paint-2d.js, the collar's buckets). Since the
// second look of Mon 14 Dec 2026 (R2-M2) also: the globe drawn in GL (the sphere painter's try and its arguments), and
// the chain under the Fluid with a print of its own under it, the hand moving (the plane's 2D shutter: the print under
// it and the pattern painted into the pool, every GL painter refusing).
export const DRAWN_SCRIPT = Object.freeze({
  seed: 9,
  pane: { W: 900, H: 700, dpr: 2, screen: [1440, 900], inner: [1440, 860], coarse: false },
  steps: [
    step('load', { sig: '3333', chart: 'disc' }, OK, 300),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true }, OK),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true }, OK),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true, dark: true }, OK),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true }, NO),
    step('load', { sig: '532', chart: 'globe' }, OK, 300),
    step('draw', { sig: '532', chart: 'globe', canon: true, marks: false }, OK),
    step('load', { sig: '3333', chart: 'disc' }, OK, 300),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true, fluid: true, under: 'paint', motion: 'big' }, NO),
  ],
});

test('a value a painter draws is on the tape: an argument of a call, a property set, a point of a path', async () => {
  const clean = await play({ root: ROOT, script: DRAWN_SCRIPT });
  assert.ok(clean.ok, clean.error);
  assert.equal(clean.throws, 0, 'a step threw on the unspoiled tree');
  const at = (r) => { let k = r.seen.at; while (k > 0 && !clean.lines[k].startsWith('# ')) k--; return clean.lines[k]; };
  // (an argument: the plane's kept rim drawn one pixel wider, an argument of arc; the review's H51, disc.js:999 at 791c7f8)
  const wider = await play({ root: ROOT, script: DRAWN_SCRIPT, against: clean.lines, discText: spoilText(DISC, '} else baseCtx.arc(cx, cy, Rpx, 0, TAU);', '} else baseCtx.arc(cx, cy, Rpx + 1, 0, TAU);') });
  assert.ok(wider.seen, 'the rim one pixel wider: the tape did not see it');
  assert.match(wider.seen.line, /^2d c2 /);
  assert.match(at(wider), /^# 2 /, 'seen where the rim is laid');
  // (a property's value: the rim's ink in the dark theme one shade off; H50, disc.js:1000)
  const ink = /(else baseCtx\.arc\(cx, cy, Rpx, 0, TAU\);\n[ \t]*baseCtx\.lineWidth = 1\.2; baseCtx\.strokeStyle = dark \? )'#5d6b68'/;
  const shade = await play({ root: ROOT, script: DRAWN_SCRIPT, against: clean.lines, discText: spoilAt(DISC, ink, "$1'#5d6b69'") });
  assert.ok(shade.seen, 'the dark rim one shade off: the tape did not see it');
  assert.match(shade.seen.line, /^2d c2 /);
  assert.match(at(shade), /^# 3 /, 'seen where the rim is laid in the dark');
  // (a point of a path: a strand of the chain laid half a pixel aside into the 2D painter's path for its width)
  const aside = await play({ root: ROOT, script: DRAWN_SCRIPT, against: clean.lines, srcTexts: { 'disc-paint-2d.js': spoilText(PAINT2D, 'entry.d.moveTo(X2[a], Y2[a]);', 'entry.d.moveTo(X2[a] + 0.5, Y2[a]);') } });
  assert.ok(aside.seen, 'a point of a path half a pixel aside: the tape did not see it');
  assert.match(aside.seen.line, /^2d c2 /);
  assert.match(at(aside), /^# 4 /, 'seen where the chain is drawn in 2D');
  // (an argument of a try, and nothing else: the globe's phone rule turned round, which the sphere painter's stand-in
  // does not read: seen only by the try's line, `try sphere-gl #<its arguments>`; the review's H22 is of this kind)
  // (by a pattern that takes the rule under any name, called or not: P2 step 2 names it phoneForGlobeDraw)
  const phone = await play({ root: ROOT, script: DRAWN_SCRIPT, against: clean.lines, discText: spoilAt(DISC, /(motion: o\.motion \|\| null, isPhone: )([A-Za-z_$][\w$]*(?:\(\))?),/, '$1!$2,') });
  assert.ok(phone.seen, 'the globe\'s phone rule turned round: the tape did not see it');
  assert.match(phone.seen.line, /^try sphere-gl #/);
  assert.match(at(phone), /^# 6 /, 'seen where the globe is drawn in GL');
  // (what is painted into a pool, and nothing else: the print under the pattern painted after it, into the plane's
  // 2D shutter, the review's H02; seen only by the pool's digest line, `2d pool<n> <calls> #<digest>`)
  const under = new RegExp(`\\n[ \\t]*if \\(underPaint\\) underPaint\\(ctx\\);(\\n[ \\t]*\\}\\n[ \\t]*${LET('patScale')} = patScale;)`);
  const swapped = spoilAt(spoilAt(DISC, under, '$1'), /(\n([ \t]*)const funnelArt = painter2D\.paintPattern\(ctx, p2d\);)/, '$1\n$2if (wants2DBlur && underPaint) underPaint(ctx);');
  const late = await play({ root: ROOT, script: DRAWN_SCRIPT, against: clean.lines, discText: swapped });
  assert.ok(late.seen, 'the print under the pattern painted after it: the tape did not see it');
  assert.match(late.seen.line, /^2d pool\d /);
  assert.match(at(late), /^# 8 /, 'seen where the chain is drawn under the Fluid');
});

test('canUseChainGL is asked where it stands: each call on the tape, one more call seen, a tree without it named', async () => {
  const c = countCanUse(DISC);
  assert.ok(c.counted, `src/disc.js: no "${CAN_USE_DEF}"`);
  assert.equal(countCanUse('const x = 1;').counted, false);
  const clean = await play({ root: ROOT, script: RECORDER_SCRIPT });
  assert.equal(clean.lines[0], 'canUseChainGL counted');
  assert.ok(clean.lines.some((l) => /^ask canUseChainGL [#@].* -> (yes|no)$/.test(l)), 'no call of canUseChainGL on the tape');
  // (one more call a draw, of no effect: the review's H32)
  const more = spoilText(DISC, '    const effMotion = withZoomStep(', '    canUseChainGL(o.collar); const effMotion = withZoomStep(');
  const r = await play({ root: ROOT, script: RECORDER_SCRIPT, discText: more, against: clean.lines });
  assert.ok(r.seen, 'one more call of canUseChainGL: the tape did not see it');
  assert.match(r.seen.line, /^ask canUseChainGL /);
  // (a tree where it is not found, under another name: the first line says so)
  const renamed = await play({ root: ROOT, script: RECORDER_SCRIPT, discText: DISC.split('canUseChainGL').join('canUseChainGLx'), against: clean.lines });
  assert.ok(r.seen && renamed.seen && renamed.seen.at === 0, 'a tree without canUseChainGL does not part from one with it at the first line');
});

// (the script hands the pane a folding pass, takes it away, or hands it one with nothing to ask, through
// D.setDomainGLPass, which take-out disc-02 deletes once the painters' P2 has made the tape's seam painters.add. A tree
// without the door is handed nothing, and the tape says so at each such step: it plays on, and parts there from a
// tree with the door. Until the fourth look of Mon 14 Dec 2026 the step threw, and every test here that wants a clean
// tree to play cleanly failed on a tree that had made that take-out)
const PASS_SCRIPT = Object.freeze({
  seed: 5,
  pane: { W: 900, H: 700, dpr: 2, screen: [1440, 900], inner: [1440, 860], coarse: false },
  steps: [
    step('load', { sig: '3333', chart: 'disc' }, OK, 300),
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true }, OK),
    { op: 'pass', how: 'hand', n: 1, a: OK, dt: 0, label: 'pass hand' },
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true }, OK),
    { op: 'pass', how: 'lose', n: 2, a: OK, dt: 0, label: 'pass lose' },
    step('draw', { sig: '3333', chart: 'disc', print: 'chain', marks: true }, OK),
  ],
});
test('a tree whose pane has no D.setDomainGLPass is handed no folding pass: the tape says so at each such step, plays on, and parts there from a tree with the door', async () => {
  const has = /\bD\.setDomainGLPass = /.test(DISC);
  const withDoor = has ? DISC : null, without = has ? DISC.split('D.setDomainGLPass').join('D.setDomainGLPassGone') : DISC;
  const NOT = 'pass not handed: the pane has no setDomainGLPass';
  const gone = await play({ root: ROOT, script: PASS_SCRIPT, discText: without });
  assert.ok(gone.ok, gone.error);
  assert.equal(gone.throws, 0, 'a step threw on a tree whose pane has no setDomainGLPass');
  assert.equal(gone.lines.filter((l) => l === NOT).length, 2, 'not one line a step that hands the pane a pass');
  if (!withDoor) return;
  const door = await play({ root: ROOT, script: PASS_SCRIPT, discText: withDoor });
  assert.ok(door.ok && door.throws === 0, door.error);
  assert.ok(!door.lines.includes(NOT), 'a tree with the door says it has none');
  const d = firstDifference(door.lines, gone.lines, 0);
  assert.ok(d && gone.lines[d.at] === NOT && /^# 2 pass hand$/.test(d.mark), `the two trees part elsewhere than at the first pass handed: ${JSON.stringify(d)}`);
});

test('a tree named through a link is played as the tree is: the same tape, and a text handed for its disc.js played', async () => {
  // (Node loads a module by its file's real path; until Mon 14 Dec 2026 the hooks knew the tree by the path they were
  // given, so that a tree named through a link, as /tmp and /var are on macOS, was played with no hook: one tape for a
  // spoiled copy and the tree. Found by this file's --base test, whose tree was taken out under the system's /tmp)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pane-tape-link-'));
  try {
    const link = path.join(dir, 'tree');
    fs.symlinkSync(ROOT, link, 'dir');
    const clean = await play({ root: ROOT, script: RECORDER_SCRIPT });
    const through = await play({ root: link, script: RECORDER_SCRIPT });
    assert.ok(through.ok, through.error);
    assert.ok(isDeepStrictEqual(through.lines, clean.lines), `the tree through a link is another tape: ${JSON.stringify(firstDifference(clean.lines, through.lines, 2))}`);
    const more = spoilText(DISC, '    const effMotion = withZoomStep(', '    canUseChainGL(o.collar); const effMotion = withZoomStep(');
    const r = await play({ root: link, script: RECORDER_SCRIPT, discText: more, against: clean.lines });
    assert.ok(r.seen, 'a spoiled copy handed for the disc.js of a tree named through a link: the tape did not see it');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------------------------------- the script

test('the script: the same steps for a seed, on every tree; the runs and the panes; the probes after the tour', () => {
  const a = paneScript(QUICK[0]), b = paneScript(QUICK[0]);
  assert.ok(isDeepStrictEqual(a, b), 'the script of one seed made twice is not the same');
  // (the tour is the run's count of steps, made by the seed; the probes come after it, the same for a pane whatever the seed)
  assert.equal(a.probesAt, QUICK[0].steps);
  assert.ok(isDeepStrictEqual(a.steps.slice(a.probesAt), probeSteps(PANES[QUICK[0].pane])), `the steps after the tour (${a.steps.length - a.probesAt}) are not the probes of the pane (${probeSteps(PANES[QUICK[0].pane]).length})`);
  assert.ok(a.steps.length - a.probesAt > 100, `${a.steps.length - a.probesAt} probes`);
  const other = paneScript({ ...QUICK[0], seed: QUICK[0].seed + 1 });
  assert.ok(!isDeepStrictEqual(other.steps.slice(0, other.probesAt), a.steps.slice(0, a.probesAt)), 'another seed made the same tour');
  assert.ok(isDeepStrictEqual(other.steps.slice(other.probesAt), a.steps.slice(a.probesAt)), 'the probes are not the same for two seeds of one pane');
  for (const r of [...RUNS, ...QUICK]) assert.ok(PANES[r.pane], r.id);
  assert.equal(new Set([...RUNS, ...QUICK].map((r) => r.id)).size, RUNS.length + QUICK.length);
  // (every run, the five whole ones a lane's proof plays with no --runs as much as the quick ones, ends its tour with
  // its pane's probes: a script that played the probes on the quick runs alone (the fourth look's MB2) passed every
  // test here and hid, from every --base a lane runs, what only the probes tell)
  for (const r of [...RUNS, ...QUICK]) {
    const s = paneScript(r);
    assert.equal(s.probesAt, r.steps, `${r.id}: its tour is not ${r.steps} steps`);
    assert.ok(isDeepStrictEqual(s.steps.slice(s.probesAt), probeSteps(PANES[r.pane])), `${r.id}: the steps after its tour (${s.steps.length - s.probesAt}) are not the probes of its pane (${probeSteps(PANES[r.pane]).length})`);
  }
  // (every kind of step, the surfaces the spec names, and the screen both ways, in the whole script)
  const all = RUNS.flatMap((r) => paneScript(r).steps);
  const ops = new Set(all.map((s) => s.op));
  for (const op of ['load', 'draw', 'chart', 'redraw', 'reproject', 'pass', 'env', 'resize', 'restored', 'flags', 'warm', 'drop', 'names']) assert.ok(ops.has(op), op);
  const sigs = new Set(all.filter((s) => s.v && s.v.sig).map((s) => s.v.sig));
  for (const sig of ['3333', '*632', '2222', '*22∞', '532']) assert.ok(sigs.has(sig), sig);
  const envs = all.filter((s) => s.op === 'env');
  assert.ok(envs.some((s) => Math.min(...s.screen) <= 500) && envs.some((s) => Math.min(...s.screen) > 500), 'the screen both ways');
  assert.ok(envs.some((s) => s.coarse) && envs.some((s) => !s.coarse), 'matchMedia both ways');
  assert.ok(all.some((s) => s.op === 'draw' && s.v.fallback), 'draw2\'s second draw');
});

test('two recordings of the quick runs are one tape, each run in a thread of its own', async () => {
  for (const run of QUICK) {
    const [one, two] = await Promise.all([play({ root: ROOT, run }), play({ root: ROOT, run })]);
    assert.ok(one.ok, `${run.id}: ${one.error}`);
    assert.equal(one.throws, 0, `${run.id}: a step threw`);
    assert.ok(isDeepStrictEqual(two.lines, one.lines), `${run.id}: two recordings differ: ${JSON.stringify(firstDifference(one.lines, two.lines, 2))}`);
  }
});

// ---------------------------------------------------------------------------------------------------- the command

test('what the page lays round the pane for the Clocks is cut from this tree, and D.draw is found where it stands', () => {
  assert.throws(() => runsOf('no-such-run'), /no run/);
  const block = clocksBlockOf(ROOT);
  assert.match(block, /const paneDraw = disc\.draw/);
  assert.match(block, /disc\.renderPath = \(\) =>/);
  assert.doesNotThrow(() => new Function('disc', 'clocksView', 'clocksSync', '$', block));
  // (D.draw's braces, whatever its length: P1 step 1 cuts it from 560 lines to under 80, its worlds moved into
  // functions of their own; its length and its count of spoilings are asserted only for the text CHANGES_NOTHING is
  // of, the painters' P2's (its head, the plan's world and the walks' calls), which has 209 (8ac5eda9's had 198,
  // aa7e4bf's 1,320, 791c7f8's 1,338: P1 and the take-out lane disc-painters moved lines out of D.draw).
  // Until the third look of Mon 14 Dec 2026 (R3-M2) this test asserted more than 100 lines and 500 spoilings, and
  // failed on the very tree it is to prove)
  const span = drawSpanOf(DISC);
  assert.ok(span.last > span.first, `D.draw at ${span.first}-${span.last}`);
  assert.match(DISC.slice(span.from, span.to), /^ {2}D\.draw = \(o\) => \{[\s\S]*\n {2}\};$/);
  const s = spoilingsOfSpan(DISC, span);
  assert.ok(s.length > 0, 'no spoiling of D.draw');
  assert.ok(s.every((x) => x.from >= span.from && x.to <= span.to && /^D\.draw: .+ #\d+$/.test(x.id)));
  assert.equal(new Set(s.map((x) => x.id)).size, s.length, 'ids are unique');
  if (textDigest(DISC.slice(span.from, span.to)) === CHANGES_NOTHING_FOR) assert.equal(s.length, 209, 'the spoilings of the text CHANGES_NOTHING is of');
});

// A script of the test's own for page.js's block around the pane (spec-painters.md, risk 6: "the Clocks' calls
// reordered, or `o` no longer written"): the Clocks on, under the Fluid, the globe drawn in GL with its marks, and the
// flat plane with the hand moving. What the block writes on `o` that the pane does not read is told by the Clocks'
// sync line alone (`clocks sync under=… mesh=… overlay=…`), since draw2's second draw spreads it (page-draw2-plane.js, paintWithScene).
const CLOCKS_ON = { ...OK, clocks: { on: true, mesh: true, shuttered: 0, exposed: false, steps: 0, passes: 2, layout: true, scrolls: false } };
export const CLOCKS_SCRIPT = Object.freeze({
  seed: 11,
  pane: { W: 900, H: 700, dpr: 2, screen: [1440, 900], inner: [1440, 860], coarse: false },
  steps: [
    step('load', { sig: '532', chart: 'globe' }, CLOCKS_ON, 300),
    step('draw', { sig: '532', chart: 'globe', canon: true, marks: true, fluid: true }, CLOCKS_ON),
    step('load', { sig: '*632', chart: 'plane' }, CLOCKS_ON, 300),
    step('draw', { sig: '*632', chart: 'plane', print: 'none', marks: true, fluid: true, motion: 'big' }, CLOCKS_ON),
  ],
});

test('what page.js\'s block writes on o for the Clocks is on their sync line: the block without the sphere\'s overlay, or the mesh, is seen there', async () => {
  const block = clocksBlockOf(ROOT);
  const clean = await play({ root: ROOT, script: CLOCKS_SCRIPT, clocksBlock: block });
  assert.ok(clean.ok, clean.error);
  assert.equal(clean.throws, 0, 'a step threw on the unspoiled tree');
  assert.ok(clean.lines.includes('clocks sync under=under mesh=clocks.paintMesh overlay=canvas:c2'), 'the globe\'s sync line, with what the block wrote on o');
  for (const [what, from] of [
    ['the sphere\'s overlay', "    if (o?.kind === 'S' && o.underPaint && o.marks && !disc.marksOnly()) o.sphereOverlay = $('c2');\n"],
    ['the mesh', '      o.underMesh = view.paintMesh;\n'],
  ]) {
    const r = await play({ root: ROOT, script: CLOCKS_SCRIPT, clocksBlock: spoilText(block, from, ''), against: clean.lines });
    assert.ok(r.seen, `the block without ${what}: the tape did not see it`);
    assert.match(r.seen.line, /^clocks sync /, `the block without ${what}: seen at another line than the Clocks' sync`);
  }
});

/** What the last step of a turned (or standing) sphere put on #c2, call by call, and the Clocks' sync line, with the Clocks under it (`rim`: they have an edge on Lambert's disc). */
async function sphereUnderClocks(sig, chart, v, a = CLOCKS_ON) {
  const steps = [step('load', { sig, chart }, a, 300), step('draw', { sig, chart, canon: true, fluid: true, ...v }, a), step('draw', { sig, chart, canon: true, fluid: true, ...v }, a)];
  const r = await play({ root: ROOT, script: { ...CLOCKS_SCRIPT, steps }, clocksBlock: clocksBlockOf(ROOT), full: true });
  assert.ok(r.ok, r.error);
  assert.equal(r.throws, 0, `${chart}: a step threw`);
  const sync = r.lines.filter((l) => l.startsWith('clocks sync')), c2 = r.lines.filter((l) => /^ {2}c2\.(arc|stroke|fill)\(|^clear c2/.test(l));
  return { sync: sync[sync.length - 1], c2, gl: r.lines.filter((l) => l.startsWith('try sphere-gl')).length };
}

test('a sphere that a hand turns under the Clocks keeps its marks and the line round it: chain-gl has the marks, and nothing is taken off #c2', async () => {
  // Until Thu 24 Dec 2026 #c2 was handed to the Clocks' own shutter there, uploaded for a line and wiped: the globe's edge went out for as
  // long as a hand turned it, and so did the marks, which chain-gl had drawn on the canvas under theirs (page.css).
  const turned = { ...CLOCKS_ON, sphere: { draw: true, blur: true } };
  for (const [sig, chart] of [['532', 'globe'], ['*532', 'projdisc'], ['532', 'lambert']]) {
    const moved = await sphereUnderClocks(sig, chart, { marks: true, motion: 'big' }, turned);
    assert.equal(moved.gl, 2, `${chart}: chain-gl was asked for the marks`);
    assert.match(moved.sync, / overlay=-$/, `${chart}: with the marks in chain-gl's exposure the Clocks' shutter is handed nothing`);
    // (laid once, and kept)
    assert.equal(moved.c2.filter((l) => l.includes('.arc(')).length, 1, `${chart}: the line round the picture is on #c2, and nothing else: ${moved.c2.join(' | ')}`);
    assert.equal(moved.c2.filter((l) => l.startsWith('clear')).length, 1, `${chart}: #c2 is cleared for it once`);
  }
  // where chain-gl does not take them, the marks stand on #c2, and are exposed with the scrolls as they were
  const refused = await sphereUnderClocks('532', 'globe', { marks: true, motion: 'big' }, { ...CLOCKS_ON, sphere: { draw: false } });
  assert.match(refused.sync, / overlay=canvas:c2$/);
  // the names alone are no marks: they stay above, sharp, as on the other charts
  const named = await sphereUnderClocks('532', 'globe', { marks: false, names: true, motion: 'big' }, turned);
  assert.match(named.sync, / overlay=-$/);
});

test('CHANGES_NOTHING is of this text of D.draw, and names only spoilings the command makes of it, each with a reason', (t) => {
  const span = drawSpanOf(DISC);
  // (the list is of one text of D.draw, by its digest; a lane that changes D.draw's text, as P1 does from its first
  // step, has other spoilings with other ids: this part is then skipped, and says so)
  if (textDigest(DISC.slice(span.from, span.to)) !== CHANGES_NOTHING_FOR) { t.skip(`D.draw is another text than the one CHANGES_NOTHING was made for (${CHANGES_NOTHING_FOR}): its spoilings are other ones, so the list is not held to it; \`node tools/pane-tape.mjs --spoil\` says which of them live, and a lane that keeps the new text makes the list anew`); return; }
  const ids = new Set(spoilingsOfSpan(DISC, span).map((x) => x.id));
  for (const [id, why] of Object.entries(CHANGES_NOTHING)) {
    assert.ok(ids.has(id), `${id}: no such spoiling of D.draw`);
    assert.ok(typeof why === 'string' && why.trim().length >= 12, `${id}: no reason`);
  }
});

// (the clean tapes of this tree, recorded once a run and kept for the spoiled copies; the quick runs first)
const clean = new Map();
const quick = runsOf('quick'), whole = runsOf('all');
async function cleanTapes(runs = quick) {
  const want = runs.filter((r) => !clean.has(r.id));
  if (want.length) for (const r of (await recordTree(ROOT, { runs: want, jobs: 4, quiet: true })).runs) clean.set(r.id, r);
  return { runs: runs.map((r) => clean.get(r.id)) };
}

test('two recordings of this tree are one tape, byte for byte, each run in a thread of its own', async () => {
  const one = await cleanTapes(quick);
  const two = await recordTree(ROOT, { runs: quick, jobs: 4, quiet: true });
  for (const [i, r] of one.runs.entries()) {
    assert.ok(r.ok, `${r.id}: ${r.error}`);
    assert.equal(r.throws, 0, `${r.id}: a step threw on the unspoiled tree`);
    assert.equal(two.runs[i].sha, r.sha, `${r.id}: ${JSON.stringify(firstDifference(r.lines, two.runs[i].lines))}`);
  }
});

test('what the spec asks to be written down is on the tape: the tries, the questions, setVisible, the clears, the Clocks, the readers', async () => {
  const lines = (await cleanTapes(quick)).runs.flatMap((r) => r.lines);
  const has = (re) => lines.some((l) => re.test(l));
  for (const re of [
    /^try strands-gl #/, /^try folding #/, /^try sphere-gl #/, /^try 2d-blur #/, /^-> drew$/, /^-> no/, /^ask folding\.can #/, /^ask blurInfo$/,
    /^make folding pass$/, /^vis 0$/, /^vis 1$/, /^anchor drop$/, /^clear c2 /, /^clear pool\d /, /^image pool\d -> c2 /, /^2d c2 \d+ #/,
    /^size c2\.w /, /^prep2D #/, /^now$/, /^uhp viewport #/, /^uhp collar /, /^clocks isOn\? -> 1$/, /^clocks paintInto /, /^clocks setOn 1 /, /^clocks sync /,
    /^under paint /, /^draw2 draws again$/, /^reprojectGL -> /, /^read path /, /^read blur \{/, /^read lodState \{/, /^read chainGL (true|false) rimOnly (true|false)$/,
    /^read shown /, /^read commas \{/, /^read names \d+ #/, /^read marks #/, /^# \d+ /,
    /^canUseChainGL counted$/, /^ask canUseChainGL [#@].* -> yes$/, /^ask canUseChainGL [#@].* -> no$/, /^# \d+ probe \d+: /,
  ]) assert.ok(has(re), `no line ${re}`);
  assert.ok(!has(/^throw/), 'no step throws on the unspoiled tree');
});

/**
 * The tapes of this tree with src/disc.js served as `discText`, each run against its clean tape until one differs:
 * the quick runs, then (if none of them saw it) the whole runs; or `only` these. Gives where it was seen ([] where
 * nothing differed).
 */
async function playAgainst(discText, { quickOnly = false, only = null } = {}) {
  const clocksBlock = clocksBlockOf(ROOT);
  for (const runs of only ? [only] : quickOnly ? [quick] : [quick, whole]) {
    const c = await cleanTapes(runs);
    const res = await playAll(runs.map((run, i) => ({ root: ROOT, run, clocksBlock, discText, against: c.runs[i].lines, limitMs: 180000 })), { jobs: 4 });
    const seen = res.map((r, i) => (r.seen ? `${runs[i].id}:${r.seen.at + 1} ${r.seen.line}` : r.ok ? null : `${runs[i].id}: ${r.hung ? 'hung' : 'failed ' + String(r.error).split('\n')[0]}`)).filter(Boolean);
    if (seen.length) return seen;
  }
  return [];
}

test('each setVisible of src/disc.js turned round is seen, and so is setVisible put after the anchor\'s drop it came before', async () => {
  for (const at of setVisibleSites(DISC)) {
    const was = /setVisible\((true|false)\)/.exec(DISC.slice(at))[1];
    const text = DISC.slice(0, at) + `setVisible(${was === 'true' ? 'false' : 'true'})` + DISC.slice(at + `setVisible(${was})`.length);
    const seen = await playAgainst(text);
    assert.ok(seen.length > 0, `setVisible(${was}) at line ${DISC.slice(0, at).split('\n').length} turned round: the tape did not see it`);
  }
  // the folding painter drew: the anchor is dropped, then the canvas shown (disc.js:714-715 at 791c7f8); the other way round
  const pair = /( +)if \(chainGL && chainGL\.invalidateSharpAnchor\) chainGL\.invalidateSharpAnchor\(\);\n( +)if \(chainGL && chainGL\.setVisible\) chainGL\.setVisible\(true\);\n/;
  const m = pair.exec(DISC);
  assert.ok(m, 'the folding painter\'s anchor and setVisible are where 791c7f8 had them');
  const [first, second] = m[0].split('\n');
  const swapped = DISC.replace(m[0], `${second}\n${first}\n`);
  assert.notEqual(swapped, DISC);
  assert.ok((await playAgainst(swapped)).length > 0, 'setVisible(true) before the anchor\'s drop: the tape did not see it');
});

/**
 * S/design/ps2_cut.mjs, as it was run on 791c7f8: D.draw's four worlds (B 548-557, S 562-637, the projected charts
 * 672-781, the plane 784-1067) moved as they stand into inner functions of createDisc, each opening with the names of
 * D.draw's it uses, and D.draw returning their call. Null where D.draw is not where 791c7f8 had it.
 */
function cutWorlds(src) {
  const L = src.split('\n'), at = (n) => L[n - 1];
  if (at(509) !== '  D.draw = (o) => {' || at(1068) !== '  };' || at(547) !== "    if (o.kind === 'B') {" || at(558) !== '    }'
    || at(561) !== "    if (o.kind === 'S') {" || at(638) !== '    }' || at(671) !== "    if (o.kind === 'E' && D.euclidChart !== 'plane') {" || at(782) !== '    }') return null;
  const decl = [];
  for (let n = 510; n <= 1067; n++) {
    const m = /^ {4}(?:const|let) (.+)$/.exec(at(n));
    if (!m) continue;
    let depth = 0, cur = '';
    const names = [];
    for (const ch of m[1]) {
      if ('([{'.includes(ch)) depth++;
      if (')]}'.includes(ch)) depth--;
      if (ch === ',' && depth === 0) { names.push(cur); cur = ''; } else cur += ch;
    }
    names.push(cur);
    for (const p of names) {
      const d = /^\s*\{([^}]*)\}\s*=/.exec(p);
      if (d) d[1].split(',').map((s) => s.trim()).filter(Boolean).forEach((x) => decl.push([x, n]));
      else { const q = /^\s*([A-Za-z_$][\w$]*)/.exec(p); if (q) decl.push([q[1], n]); }
    }
  }
  const before = (n) => decl.filter(([, d]) => d < n).map(([x]) => x);
  const fnOf = (name, [a, b], avail) => {
    const t = L.slice(a - 1, b).join('\n');
    const used = avail.filter((x) => new RegExp('(?<![\\w$.])' + x.replace('$', '\\$') + '(?![\\w$])').test(t));
    return { name, used, text: [`  function ${name}(o, { ${used.join(', ')} }) {`, ...L.slice(a - 1, b).map((s) => s.replace(/^ {2}/, '')), '  }'] };
  };
  const fB = fnOf('drawBad', [548, 557], before(547)), fS = fnOf('drawSphere', [562, 637], before(561));
  const fE = fnOf('drawProjected', [672, 781], before(671)), fP = fnOf('drawPlane', [784, 1067], before(784));
  const call = (f) => `return ${f.name}(o, { ${f.used.join(', ')} });`;
  const out = [
    ...L.slice(0, 508), ...fB.text, ...fS.text, ...fE.text, ...fP.text, ...L.slice(508, 546),
    `    if (o.kind === 'B') { ${call(fB)} }`, ...L.slice(558, 560),
    `    if (o.kind === 'S') { ${call(fS)} }`, ...L.slice(638, 670),
    `    if (o.kind === 'E' && D.euclidChart !== 'plane') { ${call(fE)} }`, `    ${call(fP)}`, ...L.slice(1067),
  ];
  const SPOIL = [
    ['drawBad', "lastRenderPath = '2d';", "lastRenderPath = 'chain-gl';"],
    ['drawSphere', "lastRenderPath = 'sphere-gl';", "lastRenderPath = '2d';"],
    ['drawProjected', "lastRenderPath = 'domain-gl';", "lastRenderPath = '2d';"],
    ['drawPlane', "lastRenderPath = '2d-blur';", "lastRenderPath = '2d';"],
    ['drawPlane', 'lastUsedRimOnly = true;', 'lastUsedRimOnly = false;'],
  ];
  const spoils = SPOIL.map(([fn, from, to]) => {
    const i = out.findIndex((s) => s.startsWith(`  function ${fn}(`)), j = out.findIndex((s, k) => k > i && s.includes(from));
    const o2 = out.slice();
    o2[j] = o2[j].replace(from, to);
    return { what: `${fn}: ${from} -> ${to} (cut line ${j + 1})`, text: o2.join('\n') };
  });
  return { text: out.join('\n'), spoils, drawLines: out.indexOf('  };', out.indexOf('  D.draw = (o) => {')) - out.indexOf('  D.draw = (o) => {') + 1 };
}

test('D.draw cut into its four worlds (ps2_cut.mjs) is the same tape; each of ps2_cut\'s five spoilings of the cut is seen', async (t) => {
  const cut = cutWorlds(DISC);
  if (!cut) { t.skip('D.draw is no longer where 791c7f8 had it: the cut of that text is a proof of that text'); return; }
  assert.ok(cut.drawLines < 100, `D.draw cut to ${cut.drawLines} lines`);
  // (on the quick runs here; on every run by `node tools/pane-tape.mjs --disc <the cut>`, in the lane's report)
  assert.deepEqual(await playAgainst(cut.text, { quickOnly: true }), [], 'the cut, a refactor that changes nothing, writes the same tape');
  for (const s of cut.spoils) assert.ok((await playAgainst(s.text)).length > 0, `${s.what}: the tape did not see it`);
});


// ---------------------------------------------------------------------------------------------------- the corpus
//
// THE CORPUS (since the third look of Mon 14 Dec 2026, its R3-M4): the spoilings of the pane that the reviews and the
// fixes have shown the tool sees, each with the place where this tool first sees it: the tool must still see every
// one of them there or before it. Three looks in a row found narrow blindings of the tool that each passed every
// guard written for the one before (TS1-TS5, TS8-TS12, TB1-TB29: a value left off one kind of line, one kind of step
// not played, a command that records the wrong tree); a guard for each blinding has no end. A corpus of what the tool
// has been seen to see does: any blinding that hides one of these fails here, whichever it is.
//
// THE CORPUS IS PLAYED ON A FIXED src/ (since the fourth look of Mon 14 Dec 2026, its R4-M1): src/ of the commit
// CORPUS_SRC, taken out of git once a run of this file (tools/pane-tape.mjs takeOut, as --base takes a tree), with
// this tree's recorder, cells and command doing the recording. Its texts and its places are of that src/: a lane that
// edits src/disc.js leaves the corpus as it is (the painters' P1 moves seam f into a file of its own at its step 2,
// renames the lets at its step 4 and moves D.lodState's body at its step 5; take-out disc-02 deletes
// D.setDomainGLPass, where one entry's text stands), and what the corpus holds is the TOOL: a change of the recorder,
// the cells or the command that hides one of these spoilings fails here, on whatever tree it is made. Until then the
// corpus was played on the tree's own src/disc.js, and failed on P1's own step 2, which the tool proves the same tape.
// A clone without that commit (a shallow one) skips the corpus, and says why.
//
// An entry: [id, what, edits, run, step, kind, n].
//   edits  [from, to] texts of CORPUS_SRC's src/disc.js, whole lines, applied in order, each found exactly once at
//          any indentation; `{ <a file of src/>: edits }` for another file of its src/. A text not found once fails
//          with "the text to spoil is not where it was" (an entry made wrong: its src/ never moves).
//   place  the run, the step (its line `# <step> …`), the kind of the clean tape's line where the two tapes part
//          (kindOf: `try sphere-gl`, `read names`, `2d c2`...), and how many lines of that kind the step had up to it
//          and with it: a place a tool keeps when it adds lines of other kinds, and loses when it writes less.
// The ids are the reviews': H the first review's (H01-H51), J the second look's, K the round-2 fixer's, L, F, V, W,
// CR, I, S, R, B, P, KC, Q, D, N, Z, T the third look's (pane-tape.review3.md: its own spoilings, and those of "one
// kind of line each" it measured each blinding against), CUT1-CUT5 the five spoilings of ps2_cut.mjs's cut and C6
// its swapped pair, NM and TM the round-3 fixer's (the names' class, R3-M3; work put onto a timer), G1 the fourth
// look's (a property set moved past the call it styles, R4-S3). Each entry's edits were made from the review's own
// spoiled copy and give it back byte for byte; left out: those that lived rightly (H10, J12, J14, J59, L15, L17) and
// H29 (the projected world's own last `return`). A play stops at the end of the entry's step (the script cut there,
// and the clean tape recorded only as far as the corpus needs it), so most cost a few hundred steps.
//
// To measure the places anew (a tool that sees an entry earlier, or a new entry): `PANE_TAPE_CORPUS=<file> node
// --test --test-name-pattern corpus test/pane-tape.test.js` plays each entry on every quick run, then the whole
// ones, and writes { id: [run, step, kind, n] } of the first place to <file> (the test then fails: it is not a check).
// A new CORPUS_SRC is a new corpus: every text found anew in its src/, every place measured anew.
export const CORPUS_SRC = 'd41fa2443b36f31539588cc8fc4d6ae94cb3d63c';

// <corpus: made by the round-3 fixer from the reviews' spoiled copies; see the comment above>
export const CORPUS = [
  ["H01", "two draws swapped: the ring's shutter lays the print under it after the pattern", [["          if (underPaint) underPaint(pat2dCtx);", ""], ["          if (chainGL.blurCanvas2D({ sourceCanvas: pat2d, W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: 'E', chart: 'plane', uhpAngle: 0, motion: o.motion, travelPx: ringTravel, patScale })) {", "          if (underPaint) underPaint(pat2dCtx);\n          if (chainGL.blurCanvas2D({ sourceCanvas: pat2d, W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: 'E', chart: 'plane', uhpAngle: 0, motion: o.motion, travelPx: ringTravel, patScale })) {"]], "phone-q", 6, "under paint", 1],
  ["H02", "two draws swapped: the plane's 2D shutter lays the print under it after paintPattern", [["      if (underPaint) underPaint(ctx);", ""], ["    const funnelArt = painter2D.paintPattern(ctx, p2d);", "    const funnelArt = painter2D.paintPattern(ctx, p2d);\n    if (wants2DBlur && underPaint) underPaint(ctx);"]], "desk-q", 27, "under paint", 1],
  ["H03", "two calls swapped: the refused 2D shutter hides the GL canvas after laying the picture on #c2", [["        chainGL.setVisible(false);\n        ctx.drawImage(pat2d, 0, 0, W, H);", "        ctx.drawImage(pat2d, 0, 0, W, H);"], ["        ctx.drawImage(pat2d, 0, 0, W, H);", "        ctx.drawImage(pat2d, 0, 0, W, H);\n        chainGL.setVisible(false);"]], "phone-q", 31, "vis", 1],
  ["H04", "setVisible(false) dropped: the plane drawn in 2D", [["        chainGL.setVisible(false);\n        if (!over && !isFluid && chainGL.prepare2DTargets) chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, Math.max(2, Math.round(W * dpr)), Math.max(2, Math.round(H * dpr)), dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));", "        if (!over && !isFluid && chainGL.prepare2DTargets) chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, Math.max(2, Math.round(W * dpr)), Math.max(2, Math.round(H * dpr)), dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));"]], "desk-q", 25, "vis", 2],
  ["H05", "setVisible(true) doubled: the plane folded", [["          if (chainGL.setVisible) chainGL.setVisible(true);\n        } else {", "          if (chainGL.setVisible) chainGL.setVisible(true);\n          if (chainGL.setVisible) chainGL.setVisible(true);\n        } else {"]], "desk-q", 24, "2d c2", 1],
  ["H06", "setVisible(false) dropped: the Fluid", [["      if (chainGL && !underPaint) chainGL.setVisible(false);", ""]], "desk-q", 2, "vis", 2],
  ["H07", "rim key not written: the plane's rim redrawn at every rim-only frame", [["          c2RimKey = rimKey;\n        }\n        if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }", "        }\n        if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }"]], "desk-q", 52, "clocks setOn", 1],
  ["H08", "rim key without the theme: the plane's kept rim keeps its colour when the theme changes", [["        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);", "        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);"]], "phone-q", 308, "2d c2", 1],
  ["H09", "rim key without the zoom: the plane's kept rim keeps its radius while a zoom runs", [["        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);", "        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0);"]], "phone-q", 311, "clocks setOn", 1],
  ["H11", "the sphere's kept rim compared without its guard: an empty key matches an empty key", [["      if (rimKey && c2RimKey === rimKey) { setSphereShown(scS); return; }", "      if (c2RimKey === rimKey) { setSphereShown(scS); return; }"]], "phone-q", 134, "2d c2", 1],
  ["H12", "a reader kept across a draw: lastUsedRimOnly not cleared at the head", [["    lastUsedRimOnly = false;\n    lastUnblurredMarks = false;", "    lastUnblurredMarks = false;"]], "phone-q", 43, "read chainGL", 1],
  ["H13", "a reader kept across a draw: lastUnblurredMarks not cleared at the head", [["    lastUnblurredMarks = false;", ""]], "phone-q", 286, "read blur", 1],
  ["H14", "a reader kept across a draw: the folding result kept when the plane tries no GL", [["      lastDomainOpts = null;\n      lastDomainInfo = null;\n    }\n    // In H, names are painted by paintOverlay *after* the shutter on", "    }\n    // In H, names are painted by paintOverlay *after* the shutter on"]], "desk-q", 25, "read blur", 1],
  ["H15", "a reader kept across a draw: lastPatScale not written on the plane", [["    lastPatScale = patScale;", ""]], "phone-q", 25, "read lod", 1],
  ["H16", "a reader kept across a draw: lastLod and lastDrsTier not written", [["    lastLod = lod;\n    lastDrsTier = drsTier;", ""]], "desk-q", 1, "read lodState", 1],
  ["H17", "a reader kept across a draw: pendingMarkStats not cleared when GL drew no cones", [["    } else {\n      pendingMarkStats = null;", "    } else {"]], "desk-q", 29, "read marks", 1],
  ["H18", "the 2D fallback where WebGL2 was: commas alone never by the strands' painter", [["        if (glChain || glWeave || glCommas) {", "        if (glChain || glWeave) {"]], "desk-q", 37, "try strands-gl", 1],
  ["H19", "the 2D fallback where WebGL2 was: the folded flat chart refused when commas are on", [["      if (!isFluid && !over && !hasAnyWeaveE && (!hasAnyCollarE || canUseChainGL(o.collar)) && o.useDomainGL !== false) {", "      if (!isFluid && !over && !hasAnyWeaveE && !(o.commas && o.commas.polys && o.commas.polys.some(Boolean)) && (!hasAnyCollarE || canUseChainGL(o.collar)) && o.useDomainGL !== false) {"]], "desk-q", 13, "ask folding.can", 1],
  ["H20", "the 2D fallback where WebGL2 was: the sphere drawn in 2D when names are on", [["      if (!isFluid && o.sphereCanonScene && chainGL && chainGL.isReady() && typeof chainGL.renderSphere === 'function') {", "      if (!isFluid && o.sphereCanonScene && !(o.names && o.names.some(Boolean)) && chainGL && chainGL.isReady() && typeof chainGL.renderSphere === 'function') {"]], "desk-q", 135, "try sphere-gl", 1],
  ["H21", "the 2D fallback where WebGL2 was: the Clocks' mesh shutter on the hyperbolic plane only", [["    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {", "    if (underPaint && o.underMesh && o.kind === 'H' && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {"]], "desk-q", 28, "try mesh", 1],
  ["H22", "the globe's phone rule read from the window where it read the screen", [["          (typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) <= 500) ||", "          (typeof screen !== 'undefined' && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500) ||"]], "phone-q", 150, "try sphere-gl", 1],
  ["H23", "a clear moved after a draw: the bad orbifold's picture wiped", [["      resetBaseCtx();\n      ctx = baseCtx;\n      spherePainter.paintBad(ctx, { o, W, H, cx, cy, Rpx, dark, ground, ink });", "      ctx = baseCtx;\n      spherePainter.paintBad(ctx, { o, W, H, cx, cy, Rpx, dark, ground, ink });"], ["      spherePainter.paintBad(ctx, { o, W, H, cx, cy, Rpx, dark, ground, ink });", "      spherePainter.paintBad(ctx, { o, W, H, cx, cy, Rpx, dark, ground, ink });\n      resetBaseCtx();"]], "desk-q", 149, "2d c2", 1],
  ["H24", "a clear moved after a draw: the ring's refused shutter with a print under it lays the picture, then clears", [["            resetBaseCtx();\n            baseCtx.drawImage(pat2d, 0, 0, W, H);", "            baseCtx.drawImage(pat2d, 0, 0, W, H);"], ["            baseCtx.drawImage(pat2d, 0, 0, W, H);", "            baseCtx.drawImage(pat2d, 0, 0, W, H);\n            resetBaseCtx();"]], "phone-q", 6, "2d c2", 1],
  ["H25", "a question asked elsewhere: ensureDomainGLPass dropped from the plane", [["      ensureDomainGLPass();\n      if (o.useDomainGL !== false && !hasAnyWeave && (!hasAnyCommas || !!flag('commas.gl')) && (!hasAnyCollar || canUseChainGL(o.collar)) && domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady())) {", "      if (o.useDomainGL !== false && !hasAnyWeave && (!hasAnyCommas || !!flag('commas.gl')) && (!hasAnyCollar || canUseChainGL(o.collar)) && domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady())) {"]], "desk-1", 144, "chain getGL", 1],
  ["H26", "a question dropped: syncChainGLSize before the plane's folding render", [["        syncChainGLSize();\n        const domOpts = buildDomOpts(o, { ...commonGLOpts, mark: null });", "        const domOpts = buildDomOpts(o, { ...commonGLOpts, mark: null });"]], "phone-2", 1, "size gl.w", 1],
  ["H27", "the zoom's step lost: the frame keeps the hand's motion (the step still noted)", [["    const effMotion = withZoomStep(o.motion || null, zoomShuts, o.kind, activeChartKey, o.model || null);", "    withZoomStep(o.motion || null, zoomShuts, o.kind, activeChartKey, o.model || null); const effMotion = o.motion || null;"]], "desk-q", 37, "try strands-gl", 1],
  ["H28", "a body's return lost: the rim-only frame goes on to draw the pattern in 2D too", [["        lastUsedRimOnly = true;\n        return;", "        lastUsedRimOnly = true;"]], "desk-q", 37, "clocks setOn", 1],
  ["H30", "a question asked twice: the folded flat chart asks canRender again before it renders", [["          if (domainGLPass.canRender(domProbe)) {", "          if (domainGLPass.canRender(domProbe) && domainGLPass.canRender(domProbe)) {"]], "desk-q", 13, "size gl.w", 1],
  ["H31", "a reader's rule changed outside D.draw: lodState takes the pool's scale on the 2D shutter only", [["    if (path === '2d-blur' || path === '2d') {", "    if (path === '2d-blur') {"]], "phone-q", 31, "read lodState", 1],
  ["H32", "canUseChainGL asked once more at the head of every draw (the spec: it stays where it is)", [["    const effMotion = withZoomStep(o.motion || null, zoomShuts, o.kind, activeChartKey, o.model || null);", "    canUseChainGL(o.collar); const effMotion = withZoomStep(o.motion || null, zoomShuts, o.kind, activeChartKey, o.model || null);"]], "desk-q", 1, "now", 1],
  ["H33", "a refusal's effects lost: the plane's refused folding render keeps the last result", [["          lastDomainOpts = null;\n          lastDomainInfo = null;\n        }\n      } else {", "        }\n      } else {"]], "phone-q", 43, "ask blurInfo", 1],
  ["H34", "the anchor dropped twice: the plane folded drops it again after showing the canvas", [["          if (chainGL.setVisible) chainGL.setVisible(true);\n        } else {", "          if (chainGL.setVisible) chainGL.setVisible(true);\n          if (chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();\n        } else {"]], "desk-q", 24, "2d c2", 1],
  ["H35", "rim key without the theme, in the plane's key and reprojectGL's alike: the kept rim keeps its colour when the theme changes", [["        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);", "        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);"], ["    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|0|' + D.zoom.toFixed(4);", "    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + uhpAngle + '|0|' + D.zoom.toFixed(4);"]], "phone-q", 308, "2d c2", 1],
  ["H36", "rim key without the zoom, in the plane's key and reprojectGL's alike: the kept rim keeps its radius while a zoom runs", [["        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);", "        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0);"], ["    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|0|' + D.zoom.toFixed(4);", "    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|0';"]], "phone-q", 530, "2d c2", 1],
  ["H37", "the plane's kept rim (992): hasSelOverlay without the cones chosen", [["      const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);\n      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasIdeal && !hasNames && !hasRingOrder && !hasSelOverlay) {", "      const hasSelOverlay = selK.size > 0 || !!(o.mark && o.mark.size > 0);\n      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasIdeal && !hasNames && !hasRingOrder && !hasSelOverlay) {"]], "phone-q", 360, "2d c2", 2],
  ["H38", "the plane's kept rim (992): hasSelOverlay without the cuts chosen", [["      const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);\n      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasIdeal && !hasNames && !hasRingOrder && !hasSelOverlay) {", "      const hasSelOverlay = selC.size > 0 || !!(o.mark && o.mark.size > 0);\n      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasIdeal && !hasNames && !hasRingOrder && !hasSelOverlay) {"]], "desk-q", 75, "2d c2", 2],
  ["H39", "the plane's kept rim (992): hasSelOverlay without the marked feature", [["      const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);\n      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasIdeal && !hasNames && !hasRingOrder && !hasSelOverlay) {", "      const hasSelOverlay = selC.size > 0 || selK.size > 0;\n      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasIdeal && !hasNames && !hasRingOrder && !hasSelOverlay) {"]], "phone-q", 114, "2d c2", 2],
  ["H40", "the folded flat chart's rim (722): hasSelOverlay without the cuts chosen", [["              const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);\n              const needRim = D.euclidChart === 'proj' || D.euclidChart === 'riemann';", "              const hasSelOverlay = selC.size > 0 || !!(o.mark && o.mark.size > 0);\n              const needRim = D.euclidChart === 'proj' || D.euclidChart === 'riemann';"]], "phone-q", 381, "2d c2", 2],
  ["H41", "the marks off with something chosen (657): chosen without the cuts", [["    const lit = o.mark || null, chosen = marksOff && (selC.size > 0 || selK.size > 0 || !!(lit && lit.size));", "    const lit = o.mark || null, chosen = marksOff && (selC.size > 0 || !!(lit && lit.size));"]], "desk-q", 74, "try folding", 1],
  ["H42", "the Clocks' mesh (859): hasSelOverlay without the cones chosen", [["    const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);\n    // In H/E, marks (cones, lines, segs, glides, ideal) render directly into the shutter's", "    const hasSelOverlay = selK.size > 0 || !!(o.mark && o.mark.size > 0);\n    // In H/E, marks (cones, lines, segs, glides, ideal) render directly into the shutter's"]], "phone-q", 400, "2d c2", 1],
  ["H43", "the sphere's kept rim in 2D (622) without the theme", [["        ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}|${dark}` : '';", "        ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}` : '';"]], "nogl-q", 193, "2d c2", 1],
  ["H44", "the folded flat chart's kept rim (725) without the theme", [["                const rimKey = `E|${D.euclidChart}|${W}|${H}|${dpr}|${dark}|${D.zoom.toFixed(4)}`;", "                const rimKey = `E|${D.euclidChart}|${W}|${H}|${dpr}|${D.zoom.toFixed(4)}`;"]], "phone-q", 328, "2d c2", 1],
  ["H45", "a reader kept across a draw: shownRef not written for the plane and the flat charts", [["    shownRef = { off: marksOff, cones: conesShown, lines: linesShown, segs: segsShown, glides: glidesShown, ideal: idealShown };", ""]], "desk-q", 1, "read shown", 1],
  ["H46", "a reader kept across a draw: commaStats not made anew at the head", [["    commaStats = { round: 0, plain: 0, sizes: o.commas && o.commas.size ? Array.from(o.commas.size) : [], maxSpanFrac: 0 };", ""]], "desk-q", 13, "read commas", 1],
  ["H47", "a reader kept across a draw: markStats not emptied when GL drew no cones", [["    if (!glDrewCones) markStats = { n: {}, big: {}, dots: 0 };", ""]], "phone-q", 25, "read marks", 1],
  ["H48", "a reader kept across a draw: the bad orbifold keeps the names of the surface before it", [["      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;\n      lastDomainOpts = null; lastDomainInfo = null;", "      lastDomainOpts = null; lastDomainInfo = null;"]], "desk-q", 149, "read names", 1],
  ["H49", "rim key not revisited: the theme dropped from both of the sphere's rim keys alike (:599 and :622)", [["            const sRimKey = needRim ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}|${dark}` : `SGL|${W}|${H}|${dpr}`;", "            const sRimKey = needRim ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}` : `SGL|${W}|${H}|${dpr}`;"], ["        ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}|${dark}` : '';", "        ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}` : '';"]], "nogl-q", 193, "2d c2", 1],
  ["H50", "a drawn value: the plane's kept rim one shade off in the dark theme (a property's value, :1000)", [["            baseCtx.lineWidth = 1.2; baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; baseCtx.stroke();\n          }", "            baseCtx.lineWidth = 1.2; baseCtx.strokeStyle = dark ? '#5d6b69' : '#7d8a87'; baseCtx.stroke();\n          }"]], "phone-q", 308, "2d c2", 2],
  ["H51", "a drawn value: the plane's kept rim one pixel wider (an argument of arc, :999)", [["            if (isUhp) { baseCtx.moveTo(0, G.y0); baseCtx.lineTo(W, G.y0); } else baseCtx.arc(cx, cy, Rpx, 0, TAU);", "            if (isUhp) { baseCtx.moveTo(0, G.y0); baseCtx.lineTo(W, G.y0); } else baseCtx.arc(cx, cy, Rpx + 1, 0, TAU);"]], "desk-q", 59, "2d c2", 2],
  ["J01", "seam f (the half-plane's collar info, :883-946) moved before the Clocks' mesh try: its is2D read before the mesh decides usedGL", [["    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {\n      const marksOpts = marksOff ? null : {\n        ground, edge, dark, ribbon: RIB, byF, colors: o.colors, selC, selK, n,\n        cones: conesShown, mark: o.mark || null, ink, mirrorInk: o.mirrorInk || null,\n        orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,\n        lines: linesShown, segs: segsShown, glides: glidesShown, ideal: idealShown, lod, sceneR: o.sceneR || 0,\n      };\n      usedGL = chainGL.blurCanvas2D({ paintMesh: o.underMesh, marks: marksOpts, W, H, dpr, cx, cy, Rpx,\n        scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, chart, uhpAngle, motion: o.motion });\n      if (usedGL) lastRenderPath = '2d-blur';\n    }\n    const glInfo = usedGL ? (lastDomainInfo || (chainGL && chainGL.blurInfo ? chainGL.blurInfo() : null)) : null;\n    const glDrewCones = !!(glInfo && glInfo.drewCones);\n    const glDrewLines = !!(glInfo && (glInfo.drewLines || glInfo.drewOverlay));\n    const glDrewSegs = !!(glInfo && (glInfo.drewSegs || glInfo.drewOverlay));\n    const glDrewIdeal = !!(glInfo && (glInfo.drewIdeal || glInfo.drewOverlay));\n", ""], ["    if (usedGL && glDrewCones) {", "    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {\n      const marksOpts = marksOff ? null : {\n        ground, edge, dark, ribbon: RIB, byF, colors: o.colors, selC, selK, n,\n        cones: conesShown, mark: o.mark || null, ink, mirrorInk: o.mirrorInk || null,\n        orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,\n        lines: linesShown, segs: segsShown, glides: glidesShown, ideal: idealShown, lod, sceneR: o.sceneR || 0,\n      };\n      usedGL = chainGL.blurCanvas2D({ paintMesh: o.underMesh, marks: marksOpts, W, H, dpr, cx, cy, Rpx,\n        scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, chart, uhpAngle, motion: o.motion });\n      if (usedGL) lastRenderPath = '2d-blur';\n    }\n    const glInfo = usedGL ? (lastDomainInfo || (chainGL && chainGL.blurInfo ? chainGL.blurInfo() : null)) : null;\n    const glDrewCones = !!(glInfo && glInfo.drewCones);\n    const glDrewLines = !!(glInfo && (glInfo.drewLines || glInfo.drewOverlay));\n    const glDrewSegs = !!(glInfo && (glInfo.drewSegs || glInfo.drewOverlay));\n    const glDrewIdeal = !!(glInfo && (glInfo.drewIdeal || glInfo.drewOverlay));\n\n    if (usedGL && glDrewCones) {"]], "desk-q", 197, "try mesh", 1],
  ["J02", "what GL drew (glInfo, glDrewCones/Lines/Segs/Ideal) asked before the Clocks' mesh try, not after it", [["    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {", "    const glInfo = usedGL ? (lastDomainInfo || (chainGL && chainGL.blurInfo ? chainGL.blurInfo() : null)) : null;\n    const glDrewCones = !!(glInfo && glInfo.drewCones);\n    const glDrewLines = !!(glInfo && (glInfo.drewLines || glInfo.drewOverlay));\n    const glDrewSegs = !!(glInfo && (glInfo.drewSegs || glInfo.drewOverlay));\n    const glDrewIdeal = !!(glInfo && (glInfo.drewIdeal || glInfo.drewOverlay));\n    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {"], ["    const glInfo = usedGL ? (lastDomainInfo || (chainGL && chainGL.blurInfo ? chainGL.blurInfo() : null)) : null;\n    const glDrewCones = !!(glInfo && glInfo.drewCones);\n    const glDrewLines = !!(glInfo && (glInfo.drewLines || glInfo.drewOverlay));\n    const glDrewSegs = !!(glInfo && (glInfo.drewSegs || glInfo.drewOverlay));\n    const glDrewIdeal = !!(glInfo && (glInfo.drewIdeal || glInfo.drewOverlay));\n", ""], ["    if (o.kind === 'H' && isUhp && !over && sc && sc.tiles) {", "\n    if (o.kind === 'H' && isUhp && !over && sc && sc.tiles) {"]], "desk-q", 28, "ask blurInfo", 1],
  ["J03", "disc-paint-2d.js paintPattern: the lines and rungs drawn before the cones (cones over lines become lines over cones)", { "disc-paint-2d.js": [["    paintCones(ctx, p);\n    paintFunnelCuffs(ctx, p, funnelArt);", ""], ["    paintLinesAndRungs(ctx, p);", "    paintLinesAndRungs(ctx, p);\n    paintFunnelCuffs(ctx, p, funnelArt);\n    paintCones(ctx, p);"]] }, "nogl-q", 23, "2d c2", 2],
  ["J04", "disc-paint-2d.js paintOverlay: the names drawn before the cut preview", { "disc-paint-2d.js": [["    paintPreview(ctx, p);", ""], ["    paintRimAndCusps(ctx, p, ideal);", "    paintPreview(ctx, p);\n    paintRimAndCusps(ctx, p, ideal);"]] }, "desk-4", 147, "2d c2", 2],
  ["J05", "disc-paint-sphere.js paintSphereGlobe: the commas drawn over the collars, not under", { "disc-paint-sphere.js": [["    else { paintSphereCommas2D(); paintSphereCollars2D(); }", "    else { paintSphereCollars2D(); paintSphereCommas2D(); }"]] }, "phone-2", 959, "2d c2", 2],
  ["J06", "the folded flat chart's commas count moved into the branch that lays the rim: a kept rim leaves round 0", [["                }\n                if (o.commas && o.commas.polys) { commaStats.round = o.commas.polys.reduce((s, p) => s + (p ? p.length : 0), 0); commaStats.plain = 0; }", "                  if (o.commas && o.commas.polys) { commaStats.round = o.commas.polys.reduce((s, p) => s + (p ? p.length : 0), 0); commaStats.plain = 0; }\n                }\n                if (o.commas && o.commas.polys) { commaStats.round = o.commas.polys.reduce((s, p) => s + (p ? p.length : 0), 0); commaStats.plain = 0; }"], ["                if (o.commas && o.commas.polys) { commaStats.round = o.commas.polys.reduce((s, p) => s + (p ? p.length : 0), 0); commaStats.plain = 0; }\n                lastPatScale = 1.0; lastUsedRimOnly = false;", "                lastPatScale = 1.0; lastUsedRimOnly = false;"]], "phone-q", 93, "read commas", 1],
  ["J07", "the sphere drawn in 2D (:615): the GL canvas left as it was", [["\n      if (chainGL) chainGL.setVisible(false);", ""], ["      lastRenderPath = '2d';\n      lastPatScale = 1.0;", "\n      lastRenderPath = '2d';\n      lastPatScale = 1.0;"]], "desk-q", 124, "vis", 1],
  ["J08", "the ring's shutter drew (:762): setVisible(true) twice", [["            lastRenderPath = '2d-blur'; lastPatScale = patScale;", "            if (chainGL.setVisible) chainGL.setVisible(true);\n            lastRenderPath = '2d-blur'; lastPatScale = patScale;"]], "phone-q", 1, "clocks setOn", 1],
  ["J09", "the plane's refused 2D shutter (:1058): the GL canvas left shown over the picture laid on #c2", [["        chainGL.setVisible(false);\n        ctx.drawImage(pat2d, 0, 0, W, H);", "        ctx.drawImage(pat2d, 0, 0, W, H);"]], "phone-q", 31, "vis", 1],
  ["J10", "the projected chart in 2D (:775): setVisible(false) twice", [["        }\n        if (chainGL) chainGL.setVisible(false);", "        }\n        if (chainGL) chainGL.setVisible(false);\n        if (chainGL) chainGL.setVisible(false);"]], "desk-q", 1, "2d c2", 1],
  ["J11", "the bad orbifold (:550): the GL canvas left as it was", [["      lastDomainOpts = null; lastDomainInfo = null;\n      if (chainGL) chainGL.setVisible(false);", "      lastDomainOpts = null; lastDomainInfo = null;"]], "desk-q", 149, "vis", 1],
  ["J13", "the half-plane's turn dropped from the plane's kept-rim key and reprojectGL's alike", [["        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);", "        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);"], ["    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|0|' + D.zoom.toFixed(4);", "    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|0|' + D.zoom.toFixed(4);"]], "phone-2", 33, "2d c2", 1],
  ["J15", "the sphere's chart dropped from both its rim keys alike (:599, :622): a chart changed keeps the other chart's rim", [["            const sRimKey = needRim ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}|${dark}` : `SGL|${W}|${H}|${dpr}`;", "            const sRimKey = needRim ? `|${W}|${H}|${dpr}|${Rpx}|${dark}` : `SGL|${W}|${H}|${dpr}`;"], ["        ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}|${dark}` : '';", "        ? `|${W}|${H}|${dpr}|${Rpx}|${dark}` : '';"]], "desk-1", 347, "2d c2", 1],
  ["J16", "the sphere's chart dropped from its 2D rim key alone (:622)", [["        ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}|${dark}` : '';", "        ? `|${W}|${H}|${dpr}|${Rpx}|${dark}` : '';"]], "phone-q", 198, "clocks setOn", 1],
  ["J17", "the sphere's GL rim key not written (:603): the rim laid again every frame", [["              c2RimKey = sRimKey;", ""]], "phone-q", 196, "clocks setOn", 1],
  ["J18", "the canvas restored keeps the rim key (:72, the contextrestored listener dropped): a kept rim not laid again on the restored canvas", [["  canvas.addEventListener('contextrestored', () => { c2RimKey = ''; });", ""]], "phone-q", 247, "2d c2", 1],
  ["J19", "the plane's rim-only frame clears #c2 every frame, and lays the rim only when the key changed (:996 moved out of the test)", [["        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);", "        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);\n        resetBaseCtx();"], ["          resetBaseCtx();\n          if (o.kind === 'H' && !over) {", "          if (o.kind === 'H' && !over) {"]], "desk-q", 52, "clocks setOn", 1],
  ["J20", "the folded flat chart's rim-only frame clears #c2 every frame (:727 moved out of the test)", [["                const rimKey = `E|${D.euclidChart}|${W}|${H}|${dpr}|${dark}|${D.zoom.toFixed(4)}`;", "                const rimKey = `E|${D.euclidChart}|${W}|${H}|${dpr}|${dark}|${D.zoom.toFixed(4)}`;\n                resetBaseCtx();"], ["                  resetBaseCtx();\n                  if (needRim) {", "                  if (needRim) {"]], "phone-q", 93, "clocks setOn", 1],
  ["J21", "the sphere's 2D kept rim cleared before it is kept (:623)", [["      if (rimKey && c2RimKey === rimKey) { setSphereShown(scS); return; }", "      if (rimKey && c2RimKey === rimKey) { resetBaseCtx(); setSphereShown(scS); return; }"]], "desk-q", 126, "clocks setOn", 1],
  ["J22", "the ring's shutter: the pool cleared after the Clocks painted into it, before the pattern (:758)", [["          if (underPaint) underPaint(pat2dCtx);", "          if (underPaint) underPaint(pat2dCtx); pat2dCtx.clearRect(0, 0, W, H);"]], "phone-q", 1, "2d pool1", 2],
  ["J23", "the plane's 2D shutter: the pool cleared after the Clocks painted into it, before the pattern (:1033)", [["      if (underPaint) underPaint(ctx);", "      if (underPaint) { underPaint(ctx); ctx.clearRect(0, 0, W, H); }"]], "desk-q", 27, "2d pool0", 2],
  ["J24", "the sphere's GL overlay: #c2 cleared after the overlay is painted, not before (:608-610)", [["          resetBaseCtx();\n          ctx = baseCtx;\n          spherePainter.paintSphereGLOverlay(ctx, { o, refSc, useViewOnRef, viewS, nS, sphereChart: D.sphereChart, G: Gs, W, H, cx, cy, Rpx, dark, ground, edge, ink, skipMarksDraw, hasNamesS, commaStats, markStats });", "          ctx = baseCtx;\n          spherePainter.paintSphereGLOverlay(ctx, { o, refSc, useViewOnRef, viewS, nS, sphereChart: D.sphereChart, G: Gs, W, H, cx, cy, Rpx, dark, ground, edge, ink, skipMarksDraw, hasNamesS, commaStats, markStats });"], ["          spherePainter.paintSphereGLOverlay(ctx, { o, refSc, useViewOnRef, viewS, nS, sphereChart: D.sphereChart, G: Gs, W, H, cx, cy, Rpx, dark, ground, edge, ink, skipMarksDraw, hasNamesS, commaStats, markStats });", "          spherePainter.paintSphereGLOverlay(ctx, { o, refSc, useViewOnRef, viewS, nS, sphereChart: D.sphereChart, G: Gs, W, H, cx, cy, Rpx, dark, ground, edge, ink, skipMarksDraw, hasNamesS, commaStats, markStats });\n          resetBaseCtx();"]], "desk-q", 133, "2d c2", 1],
  ["J25", "the folded flat chart's GL overlay: #c2 cleared after the overlay is drawn, not before (:739-741)", [["              c2RimKey = ''; lastPatScale = 1.0;\n              resetBaseCtx();", "              c2RimKey = ''; lastPatScale = 1.0;"], ["              drawEuclidProjected(ctx, { ...euclidBaseOpts, isFluid: false, overlayOnly: true, glDrewCones: glCones && !hasSelOverlay, glDrewLines: glLines, glDrewSegs: glSegs });", "              drawEuclidProjected(ctx, { ...euclidBaseOpts, isFluid: false, overlayOnly: true, glDrewCones: glCones && !hasSelOverlay, glDrewLines: glLines, glDrewSegs: glSegs });\n              resetBaseCtx();"]], "desk-q", 14, "2d c2", 1],
  ["J26", "lastCoarseCollar not written (:537): lodState keeps the coarse collar of an earlier frame", [["    lastCoarseCollar = collarFast || !!o.coarseCollar;", ""]], "phone-2", 43, "read lodState", 1],
  ["J27", "the sphere drawn in GL keeps the last patScale (:585)", [["          lastPatScale = 1.0;\n          const refSc = scS && scS.cones && scS.cones.length ? scS : o.sphereCanonScene;", "          const refSc = scS && scS.cones && scS.cones.length ? scS : o.sphereCanonScene;"]], "phone-q", 469, "read lod", 1],
  ["J28", "the folded flat chart's kept rim keeps the last patScale (:735)", [["                lastPatScale = 1.0; lastUsedRimOnly = false;", "                lastUsedRimOnly = false;"]], "desk-4", 361, "read lod", 1],
  ["J29", "the bad orbifold keeps the last patScale (:553)", [["      c2RimKey = '';\n      lastPatScale = 1.0;", "      c2RimKey = '';"]], "phone-q", 485, "read lod", 1],
  ["J30", "the bad orbifold keeps the folding pass's last result (:549): chainGL() and blurInfo() answer from it", [["      lastDomainOpts = null; lastDomainInfo = null;\n      if (chainGL) chainGL.setVisible(false);", "      if (chainGL) chainGL.setVisible(false);"]], "phone-q", 525, "read blur", 1],
  ["J31", "the sphere keeps the folding pass's last result (:562)", [["      lastDomainOpts = null; lastDomainInfo = null;\n      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;", "      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;"]], "phone-q", 284, "read blur", 1],
  ["J32", "the folded flat chart drawn by the folding pass keeps the pass's earlier result (:713)", [["              lastDomainInfo = domRes;\n              if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();", "              if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();"]], "desk-q", 14, "read blur", 1],
  ["J33", "redrawGL keeps the coarse collar (:1170, lastCoarseCollar not cleared)", [["    lastLod = 0; lastDrsTier = 0; lastCoarseCollar = false;", "    lastLod = 0; lastDrsTier = 0;"]], "desk-1", 344, "read lodState", 1],
  ["J34", "the Fluid's frame keeps the last path (:647): a frame that skips the overlay answers the path before it", [["      lastRenderPath = '2d';\n      if (o.fluidOverlaySkip) return;", "      if (o.fluidOverlaySkip) return;"]], "desk-1", 245, "read path", 1],
  ["J35", "the sphere drawn in GL: lastUnblurredMarks not written (:596)", [["          lastUnblurredMarks = !!(!skipMarksDraw && sphereInfo && sphereInfo.blurActive);", ""]], "phone-q", 284, "read blur", 1],
  ["J36", "the sphere drawn in GL: its commas not counted (:591)", [["          if (o.sphereCommas && o.sphereCommas.polys) { commaStats.round = o.sphereCommas.polys.length; commaStats.plain = 0; }", ""]], "desk-q", 147, "read commas", 1],
  ["J37", "the Kagome weave refused by the strands painter when weave.gl is off (the plain weave alone obeys it, :831)", [["        const glKagome = !glChain && hasAnyWeave && !!o.woven && !hasAnyCollar && !hasAnyCommas;", "        const glKagome = !glChain && hasAnyWeave && !!o.woven && !hasAnyCollar && !hasAnyCommas && !!flag('weave.gl');"]], "phone-q", 538, "try strands-gl", 1],
  ["J38", "commas over outlines never in GL (outlineOnly taken as false, :829)", [["        const outlineOnly = isOutlineOnlyCollar(o.collar);", "        const outlineOnly = false && isOutlineOnlyCollar(o.collar);"]], "phone-q", 43, "try strands-gl", 1],
  ["J39", "the plane's folding pass refused with commas when commas.glRest is off (it reads commas.gl, :807)", [["      if (o.useDomainGL !== false && !hasAnyWeave && (!hasAnyCommas || !!flag('commas.gl')) && (!hasAnyCollar || canUseChainGL(o.collar)) && domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady())) {", "      if (o.useDomainGL !== false && !hasAnyWeave && (!hasAnyCommas || !!flag('commas.glRest')) && (!hasAnyCollar || canUseChainGL(o.collar)) && domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady())) {"]], "phone-q", 38, "try folding", 1],
  ["J40", "the sphere's GL try refused when the sphere has commas (:571)", [["      if (!isFluid && o.sphereCanonScene && chainGL && chainGL.isReady() && typeof chainGL.renderSphere === 'function') {", "      if (!isFluid && !o.sphereCommas && o.sphereCanonScene && chainGL && chainGL.isReady() && typeof chainGL.renderSphere === 'function') {"]], "desk-q", 147, "try sphere-gl", 1],
  ["J41", "the ring's shutter refused at a coarse level of detail (:753)", [["        const ringCanBlur = !!(D.euclidChart === 'ring' && (!isFluid || underPaint) && !over && o.motion && o.motion.open > 0 && chainGL && chainGL.isReady());", "        const ringCanBlur = !!(D.euclidChart === 'ring' && (!isFluid || underPaint) && !lod && !over && o.motion && o.motion.open > 0 && chainGL && chainGL.isReady());"]], "phone-q", 1, "2d pool1", 1],
  ["J42", "the strands' painter not tried with the marks off (:840)", [["        if (glChain || glWeave || glCommas) {", "        if ((glChain || glWeave || glCommas) && !marksOff) {"]], "desk-q", 37, "try strands-gl", 1],
  ["J43", "the folded flat chart's folding pass not tried on Riemann's sphere (:692)", [["      if (!isFluid && !over && !hasAnyWeaveE && (!hasAnyCollarE || canUseChainGL(o.collar)) && o.useDomainGL !== false) {", "      if (!isFluid && !over && !hasAnyWeaveE && (!hasAnyCollarE || canUseChainGL(o.collar)) && o.useDomainGL !== false && D.euclidChart !== 'riemann') {"]], "desk-q", 1, "ask folding.can", 1],
  ["J44", "the Clocks' mesh shutter not tried while names are on (:866)", [["    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {", "    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && !o.names?.some(Boolean) && o.motion?.open > 0 && chainGL?.isReady()) {"]], "desk-q", 28, "try mesh", 1],
  ["J45", "the Clocks' mesh shutter not tried on a frame that says it is not at rest (:866)", [["    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {", "    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.rest !== false && o.motion?.open > 0 && chainGL?.isReady()) {"]], "desk-q", 28, "try mesh", 1],
  ["J46", "the plane's folding pass not tried in Klein's disc (:807)", [["      if (o.useDomainGL !== false && !hasAnyWeave && (!hasAnyCommas || !!flag('commas.gl')) && (!hasAnyCollar || canUseChainGL(o.collar)) && domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady())) {", "      if (o.useDomainGL !== false && !isKlein && !hasAnyWeave && (!hasAnyCommas || !!flag('commas.gl')) && (!hasAnyCollar || canUseChainGL(o.collar)) && domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady())) {"]], "desk-q", 55, "try folding", 1],
  ["J47", "the plane's 2D shutter not tried in the half-plane (:1015): plain 2D where the GL blur was", [["    const wants2DBlur = (!isFluid || !!underPaint) && !usedGL && !over && !!(o.motion && o.motion.open > 0 && chainGL && chainGL.isReady()) && (", "    const wants2DBlur = (!isFluid || !!underPaint) && !usedGL && !over && !isUhp && !!(o.motion && o.motion.open > 0 && chainGL && chainGL.isReady()) && ("]], "desk-q", 189, "2d pool0", 1],
  ["J48", "the ring's shutter refused with the Clocks under it (:753)", [["        const ringCanBlur = !!(D.euclidChart === 'ring' && (!isFluid || underPaint) && !over && o.motion && o.motion.open > 0 && chainGL && chainGL.isReady());", "        const ringCanBlur = !!(D.euclidChart === 'ring' && (!isFluid) && !over && o.motion && o.motion.open > 0 && chainGL && chainGL.isReady());"]], "phone-q", 6, "2d pool0", 1],
  ["J49", "reprojectGL's undo dropped (:1197): a refused move leaves its own zoom step's memory", [["    if (!ok) { [prevDrawZoom, prevDrawKind, prevDrawChart, prevDrawModel, prevDrawAt] = was; return false; }", "    if (!ok) { return false; }"]], "phone-q", 530, "try folding", 1],
  ["J50", "reprojectGL never given the zoom's shutter (:1195, shuts false)", [["    const stepped = withZoomStep(motion, true, 'H', chart, prevDrawModel);", "    const stepped = withZoomStep(motion, false, 'H', chart, prevDrawModel);"]], "phone-q", 529, "try reproj", 1],
  ["J51", "reprojectGL never takes a new zoom (:1187, !== turned ===)", [["    if (Number.isFinite(zoom) && zoom > 0 && zoom !== D.zoom) {", "    if (Number.isFinite(zoom) && zoom > 0 && zoom === D.zoom) {"]], "phone-q", 529, "try reproj", 1],
  ["J52", "reprojectGL at a new zoom keeps the flat scale (:1190 dropped)", [["      D.scaleE = scaleEOf();\n    }", "    }"]], "phone-q", 530, "try folding", 1],
  ["J53", "the sphere's shown marks leave pendingMarkStats as the frame before left it (setSphereShown, :567)", [["        pendingMarkStats = null;\n        markStats = { n: {}, big: {}, dots: 0 };", "        markStats = { n: {}, big: {}, dots: 0 };"]], "phone-q", 287, "read marks", 1],
  ["J54", "the sphere drawn in 2D keeps the last patScale (:617)", [["      lastPatScale = 1.0;\n      // The globe (or projective/Lambert disc) turns under a fixed rim. When the print has its own canvas", "      // The globe (or projective/Lambert disc) turns under a fixed rim. When the print has its own canvas"]], "phone-q", 477, "read lod", 1],
  ["J55", "the projected chart drawn in 2D keeps the last patScale (:776)", [["        }\n        if (chainGL) chainGL.setVisible(false);\n        lastPatScale = 1.0;", "        }\n        if (chainGL) chainGL.setVisible(false);"]], "phone-q", 2, "read lod", 1],
  ["J56", "the folded flat chart's GL overlay keeps the last patScale (:738)", [["              c2RimKey = ''; lastPatScale = 1.0;", "              c2RimKey = '';"]], "desk-q", 314, "read lod", 1],
  ["J57", "the ring's refused shutter with the Clocks under it keeps the last patScale (:769)", [["            lastPatScale = 1.0;\n            resetBaseCtx();\n            baseCtx.drawImage(pat2d, 0, 0, W, H);", "            resetBaseCtx();\n            baseCtx.drawImage(pat2d, 0, 0, W, H);"]], "desk-q", 296, "read lod", 1],
  ["J58", "the plane's rim-only frame keeps the last patScale (:1005)", [["        lastPatScale = 1.0;\n        lastUsedRimOnly = true;", "        lastUsedRimOnly = true;"]], "desk-q", 50, "read lod", 1],
  ["K1", "the bad orbifold keeps the path of the frame before", [["      lastRenderPath = '2d';\n      c2RimKey = '';\n      lastPatScale = 1.0;", "      c2RimKey = '';\n      lastPatScale = 1.0;"]], "desk-q", 149, "read path", 1],
  ["K2", "the sphere drawn in 2D keeps the path of the frame before", [["      lastRenderPath = '2d';\n      lastPatScale = 1.0;", "      lastPatScale = 1.0;"]], "desk-q", 124, "read path", 1],
  ["K3", "the sphere drawn in GL keeps the path of the frame before", [["          lastRenderPath = 'sphere-gl';", ""]], "desk-q", 122, "read path", 1],
  ["Z1", "the sphere's GL try handed RpxBase for Rpx", [["          canonScene: o.sphereCanonScene, viewS, W, H, dpr, cx, cy, Rpx, RpxBase,", "          canonScene: o.sphereCanonScene, viewS, W, H, dpr, cx, cy, Rpx: RpxBase, RpxBase,"]], "phone-q", 545, "try sphere-gl", 1],
  ["Z2", "the sphere's GL try handed the zoom 1", [["          sphereChart: D.sphereChart, peircePan: o.peircePan || D.peircePan, zoom: o.zoom || D.zoom,", "          sphereChart: D.sphereChart, peircePan: o.peircePan || D.peircePan, zoom: 1,"]], "phone-q", 545, "try sphere-gl", 1],
  ["Z4", "the sphere's GL rim drawn at RpxBase", [["              if (needRim) spherePainter.drawSphereDiscRim(baseCtx, cx, cy, Rpx, dark, D.sphereChart === 'projdisc');", "              if (needRim) spherePainter.drawSphereDiscRim(baseCtx, cx, cy, RpxBase, dark, D.sphereChart === 'projdisc');"]], "phone-q", 554, "2d c2", 2],
  ["Z5", "the globe in 2D painted at RpxBase", [["      spherePainter.paintSphereGlobe(ctx, { o, scS, viewS, nS, W, H, cx, cy, Rpx, collarWmax, dark, ground, edge, ink, isFluid, marksOff, commaStats, markStats });", "      spherePainter.paintSphereGlobe(ctx, { o, scS, viewS, nS, W, H, cx, cy, Rpx: RpxBase, collarWmax, dark, ground, edge, ink, isFluid, marksOff, commaStats, markStats });"]], "nogl-q", 395, "2d c2", 2],
  ["Z6", "the sphere's marks warmed at the zoom 1", [["      W, H, dpr, Rpx, RpxBase,", "      W, H, dpr, Rpx: RpxBase, RpxBase,"]], "phone-q", 552, "warm sphere-marks", 1],
  ["T1", "the folding pass handed no figure's angle (theta: o.theta || null -> null)", [["    theta: o.theta || null,", "    theta: null,"]], "phone-q", 721, "try folding", 1],
  ["T2", "the folding pass handed the Fluid's domain only by its other name", [["    domain: o.domain || o.fluidDomain || null,", "    domain: o.fluidDomain || null,"]], "phone-q", 721, "try folding", 1],
  ["L01", "the sphere in GL: its marks counted before what was shown is reset (setSphereShown after computeSphereGLMarkStats: the count lost)", [["          setSphereShown(refSc);", ""], ["          if (o.sphereCommas && o.sphereCommas.polys) { commaStats.round = o.sphereCommas.polys.length; commaStats.plain = 0; }", "          setSphereShown(refSc);\n          if (o.sphereCommas && o.sphereCommas.polys) { commaStats.round = o.sphereCommas.polys.length; commaStats.plain = 0; }"]], "desk-q", 133, "read marks", 1],
  ["L02", "the plane in 2D: the marks' count emptied after the pattern is painted, not before (the count lost)", [["    if (!glDrewCones) markStats = { n: {}, big: {}, dots: 0 };", ""], ["    const funnelArt = painter2D.paintPattern(ctx, p2d);", "    const funnelArt = painter2D.paintPattern(ctx, p2d);\n    if (!glDrewCones) markStats = { n: {}, big: {}, dots: 0 };"]], "phone-q", 25, "read marks", 1],
  ["L03", "the folded flat chart drawn by the folding pass: its result kept only when it draws the overlay (moved past the kept rim's return)", [["              lastDomainOpts = domProbe;\n              lastDomainInfo = domRes;", ""], ["              c2RimKey = ''; lastPatScale = 1.0;", "              lastDomainOpts = domProbe;\n              lastDomainInfo = domRes;\n              c2RimKey = ''; lastPatScale = 1.0;"]], "phone-q", 73, "read blur", 1],
  ["L04", "the sphere's GL rim-only frame clears #c2 every frame (resetBaseCtx out of the key's test)", [["            if (c2RimKey !== sRimKey) {", "            resetBaseCtx();\n            if (c2RimKey !== sRimKey) {"], ["              resetBaseCtx();\n              if (needRim) spherePainter.drawSphereDiscRim(baseCtx, cx, cy, Rpx, dark, D.sphereChart === 'projdisc');", "              if (needRim) spherePainter.drawSphereDiscRim(baseCtx, cx, cy, Rpx, dark, D.sphereChart === 'projdisc');"]], "phone-q", 196, "clocks setOn", 1],
  ["L05", "reprojectGL clears #c2 at every move (resetBaseCtx out of the key's test)", [["    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|0|' + D.zoom.toFixed(4);", "    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|0|' + D.zoom.toFixed(4);\n    resetBaseCtx();"], ["      resetBaseCtx();\n      baseCtx.beginPath();", "      baseCtx.beginPath();"]], "phone-2", 257, "reprojectGL", 1],
  ["L06", "the sphere's GL overlay leaves the rim key as it was (:607): a kept rim after it is not laid again", [["            return;\n          }\n          c2RimKey = '';", "            return;\n          }"]], "desk-1", 313, "2d c2", 1],
  ["L07", "the folded flat chart's GL overlay leaves the rim key as it was (:738)", [["              c2RimKey = ''; lastPatScale = 1.0;", "              lastPatScale = 1.0;"]], "phone-q", 383, "2d c2", 1],
  ["L08", "the folded flat chart in 2D leaves the rim key as it was (:750)", [["        c2RimKey = '';\n        let patScale = 1.0;", "        let patScale = 1.0;"]], "desk-4", 57, "2d c2", 1],
  ["L09", "the sphere in 2D leaves the rim key as it was before it draws (:624)", [["      if (rimKey && c2RimKey === rimKey) { setSphereShown(scS); return; }\n      c2RimKey = '';", "      if (rimKey && c2RimKey === rimKey) { setSphereShown(scS); return; }"]], "desk-4", 447, "2d c2", 1],
  ["L10", "the plane's full frame leaves the rim key as it was (:1010): a kept rim after it is not laid again", [["      }\n    }\n    c2RimKey = '';", "      }\n    }"]], "desk-q", 97, "2d c2", 1],
  ["L11", "the folded flat chart in 2D keeps the folding pass's last result (:748)", [["        lastDomainOpts = null; lastDomainInfo = null;\n        lastRenderPath = '2d';", "        lastRenderPath = '2d';"]], "desk-q", 17, "read blur", 1],
  ["L12", "the plane, the folding pass not tried (a weave, commas, a collar it cannot draw): its last result kept (:824)", [["        lastDomainOpts = null;\n        lastDomainInfo = null;\n      }\n      if (!usedGL) {", "      }\n      if (!usedGL) {"]], "desk-q", 44, "read blur", 1],
  ["L13", "redrawGL keeps the level of detail and the tier (:1170, lastLod and lastDrsTier not cleared)", [["    lastLod = 0; lastDrsTier = 0; lastCoarseCollar = false;", "    lastCoarseCollar = false;"]], "tablet-3", 350, "read lodState", 1],
  ["L14", "redrawGL by the folding pass keeps the pass's earlier result (lastDomainInfo = res dropped)", [["      if (res && res.rendered) { lastDomainInfo = res; lastRenderPath = 'domain-gl'; return; }", "      if (res && res.rendered) { lastRenderPath = 'domain-gl'; return; }"]], "phone-2", 524, "read blur", 1],
  ["L16", "the folding pass taken away (setDomainGLPass(null)): its last result kept", [["    if (!domainGLPass) { lastDomainOpts = null; lastDomainInfo = null; }", ""]], "desk-q", 603, "read blur", 1],
  ["L18", "the ring's shutter drew: the pool's scale not written (lastPatScale = patScale dropped, :764)", [["            lastRenderPath = '2d-blur'; lastPatScale = patScale;", "            lastRenderPath = '2d-blur';"]], "phone-q", 1, "read lod", 1],
  ["L19", "the folded flat charts keep the names of the frame before (:672, the tags not emptied)", [["      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;\n      const Ge = D.euclidGeom();", "      const Ge = D.euclidGeom();"]], "desk-q", 1, "read names", 1],
  ["L20", "the sphere keeps the names of the frame before (:563, the tags not emptied)", [["      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;\n      const scS = o.scene, viewS = o.sphereView || (scS && scS.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];", "      const scS = o.scene, viewS = o.sphereView || (scS && scS.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];"]], "desk-q", 122, "read names", 1],
  ["L21", "the plane's kept rim at rest leaves the names fresh (:1004, the tags not settled)", [["        if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }", ""]], "phone-q", 612, "read names", 1],
  ["L22", "the ring's shutter drew: #c2 not cleared (the picture before left under the shutter's)", [["            resetBaseCtx();\n            if (chainGL.setVisible) chainGL.setVisible(true);", "            if (chainGL.setVisible) chainGL.setVisible(true);"]], "phone-q", 1, "2d c2", 1],
  ["L23", "syncChainGLSize dropped before the folded flat chart's folding render (:707; H26 was the plane's)", [["            syncChainGLSize();\n            const domRes = domainGLPass.render(domProbe);", "            const domRes = domainGLPass.render(domProbe);"]], "desk-q", 13, "size gl.w", 1],
  ["L24", "ensureDomainGLPass dropped from the folded flat chart (:694; H25 was the plane's)", [["        ensureDomainGLPass();\n        if (domainGLPass && domainGLPass.canRender && domainGLPass.render) {", "        if (domainGLPass && domainGLPass.canRender && domainGLPass.render) {"]], "tablet-3", 30, "chain getGL", 1],
  ["L25", "the folded flat chart drawn by the folding pass: the sharp anchor not dropped (:714)", [["              if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();\n              if (chainGL && chainGL.setVisible) chainGL.setVisible(true);", "              if (chainGL && chainGL.setVisible) chainGL.setVisible(true);"]], "desk-q", 14, "anchor", 1],
  ["L26", "the zoom's step forgets when the frame before was (prevDrawAt not written)", [["    prevDrawAt = at;", ""]], "desk-q", 37, "try strands-gl", 1],
  ["L27", "the zoom's step forgets the frame before's surface (prevDrawModel not written)", [["    prevDrawModel = model;", ""]], "desk-q", 37, "try strands-gl", 1],
  ["L28", "the folded flat chart drawn by the folding pass (:715): the GL canvas not shown", [["              if (chainGL && chainGL.setVisible) chainGL.setVisible(true);", ""]], "desk-q", 14, "vis", 1],
  ["L29", "the ring's refused shutter with a print under it (:768): setVisible(false) twice", [["            // (no blur after all: the picture that was made for it, the print in it, as it is)\n            if (chainGL) chainGL.setVisible(false);", "            // (no blur after all: the picture that was made for it, the print in it, as it is)\n            if (chainGL) chainGL.setVisible(false);\n            if (chainGL) chainGL.setVisible(false);"]], "phone-q", 6, "2d c2", 1],
  ["L30", "the plane's 2D shutter: the picture laid on #c2 (refused blur) after the clip is set, not before", [["        ctx.drawImage(pat2d, 0, 0, W, H);", ""], ["      ctx.lineJoin = 'round'; ctx.lineCap = 'round';", "      if (!blurred2D) ctx.drawImage(pat2d, 0, 0, W, H);\n      ctx.lineJoin = 'round'; ctx.lineCap = 'round';"]], "phone-q", 31, "image pool0", 1],
  ["L31", "the plane's 2D shutter refused: the path left '2d-blur' from the try (lastRenderPath = '2d' dropped, :1056)", [["        lastRenderPath = '2d';\n        chainGL.setVisible(false);", "        chainGL.setVisible(false);"]], "desk-q", 182, "read path", 1],
  ["L32", "the sphere in GL: its commas counted only when it draws the overlay (moved past the kept rim's return)", [["          if (o.sphereCommas && o.sphereCommas.polys) { commaStats.round = o.sphereCommas.polys.length; commaStats.plain = 0; }", ""], ["            return;\n          }\n          c2RimKey = '';", "            return;\n          }\n          if (o.sphereCommas && o.sphereCommas.polys) { commaStats.round = o.sphereCommas.polys.length; commaStats.plain = 0; }\n          c2RimKey = '';"]], "desk-1", 25, "read commas", 1],
  ["L33", "the plane's kept rim: the names settled only when the rim is laid anew (moved into the key's test)", [["        }\n        if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }", "          if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }\n        }\n        if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }"], ["        if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }\n        lastPatScale = 1.0;", "        lastPatScale = 1.0;"]], "phone-q", 612, "read names", 1],
  ["F1", "seam f: a feature with no sample (no copy, no rim of it) reaches one unit further (rO + 1.0 -> 1.1)", [["                rP = rO + 1.0;", "                rP = rO + 1.1;"]], "nogl-q", 60, "uhp collar", 1],
  ["F2", "seam f: the least reach 0.4 -> 0.41", [["          let maxR = 0.4;", "          let maxR = 0.41;"]], "nogl-q", 75, "uhp collar", 1],
  ["F3", "seam f: the weave alone reaches 0.5 -> 0.51", [["        setUhpCollarForTiles(sc.tiles, { maxR: 0.5, coneR: null, originR: null, is2D: !usedGL, hasWeave: true });", "        setUhpCollarForTiles(sc.tiles, { maxR: 0.51, coneR: null, originR: null, is2D: !usedGL, hasWeave: true });"]], "phone-2", 304, "uhp collar", 1],
  ["F4", "seam f: the commas' size not counted in the reach", [["              if (cs > rP) rP = cs;", ""]], "nogl-q", 75, "uhp collar", 1],
  ["F5", "seam f: is2D handed the other way round", [["          info = { maxR, coneR, originR, is2D: !usedGL, hasWeave, complete };", "          info = { maxR, coneR, originR, is2D: usedGL, hasWeave, complete };"]], "nogl-q", 60, "uhp collar", 1],
  ["CR1", "resetBaseCtx clears one pixel short of the bottom", [["    baseCtx.clearRect(0, 0, W, H);", "    baseCtx.clearRect(0, 0, W, H - 1);"]], "desk-q", 1, "clear c2", 1],
  ["CR2", "prep2DPool clears the pool one pixel short of the right", [["    pat2dCtx.clearRect(0, 0, W, H);", "    pat2dCtx.clearRect(0, 0, W - 1, H);"]], "phone-q", 1, "clear pool1", 1],
  ["I1", "the plane's refused 2D shutter lays the pool on #c2 one pixel short", [["        ctx.drawImage(pat2d, 0, 0, W, H);", "        ctx.drawImage(pat2d, 0, 0, W, H - 1);"]], "phone-q", 31, "image pool0", 1],
  ["R1", "the strands' painter handed null for no collar (NONE)", [["            collar: glChain ? o.collar : NONE,", "            collar: glChain ? o.collar : null,"]], "desk-q", 37, "try strands-gl", 1],
  ["B1", "the ring's shutter handed a travel 1 % longer", [["          if (chainGL.blurCanvas2D({ sourceCanvas: pat2d, W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: 'E', chart: 'plane', uhpAngle: 0, motion: o.motion, travelPx: ringTravel, patScale })) {", "          if (chainGL.blurCanvas2D({ sourceCanvas: pat2d, W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: 'E', chart: 'plane', uhpAngle: 0, motion: o.motion, travelPx: ringTravel * 1.01, patScale })) {"]], "phone-q", 1, "try 2d-blur", 1],
  ["P1", "prepare2DTargets handed a target one pixel wider (D.draw's call)", [["        if (!over && !isFluid && chainGL.prepare2DTargets) chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, Math.max(2, Math.round(W * dpr)), Math.max(2, Math.round(H * dpr)), dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));", "        if (!over && !isFluid && chainGL.prepare2DTargets) chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, Math.max(2, Math.round(W * dpr)) + 1, Math.max(2, Math.round(H * dpr)), dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));"]], "desk-q", 36, "prep2D", 1],
  ["KC1", "canUseChainGL handed a copy of the collar (the plane's strands)", [["        const glChain = !hasAnyWeave && canUseChainGL(o.collar);", "        const glChain = !hasAnyWeave && canUseChainGL(o.collar && o.collar.slice());"]], "phone-q", 25, "ask canUseChainGL", 2],
  ["N1", "D.carry leaves the names picked", [["  D.carry = (S) => { for (const t of tags.list) t.v = apply(S, t.v); tags.picked = false; };", "  D.carry = (S) => { for (const t of tags.list) t.v = apply(S, t.v); };"]], "phone-q", 246, "read names", 1],
  ["W1", "a window resized leaves the pane's size as it was (sizeDirty not set)", [["    window.addEventListener('resize', () => { sizeDirty = true; rectDirty = true; }, { passive: true });", "    window.addEventListener('resize', () => { rectDirty = true; }, { passive: true });"]], "desk-q", 21, "prep2D", 1],
  ["V1", "the uhp viewport handed a floor of 0.001", [["        xMin: -G.cx / G.S, xMax: (G.W - G.cx) / G.S, yMin: Math.max(0, (G.y0 - G.H) / G.S), yMax: G.y0 / G.S,", "        xMin: -G.cx / G.S, xMax: (G.W - G.cx) / G.S, yMin: Math.max(0.001, (G.y0 - G.H) / G.S), yMax: G.y0 / G.S,"]], "nogl-q", 59, "uhp viewport", 1],
  ["Q1", "the folded chart's canRender handed the probe at lod 0 (the render as it was)", [["          if (domainGLPass.canRender(domProbe)) {", "          if (domainGLPass.canRender({ ...domProbe, lod: 0 })) {"]], "desk-q", 1, "ask folding.can", 1],
  ["D1", "the plane's folding try handed the marked feature (mark: null -> o.mark)", [["        const domOpts = buildDomOpts(o, { ...commonGLOpts, mark: null });", "        const domOpts = buildDomOpts(o, { ...commonGLOpts, mark: o.mark || null });"]], "desk-q", 24, "try folding", 1],
  ["S1", "syncChainGLSize sets the GL canvas one pixel wider", [["      chainGL.canvas.width = wPx;", "      chainGL.canvas.width = wPx + 1;"]], "desk-q", 13, "size gl.w", 1],
  ["CUT1", "drawBad: its path '2d' written as 'chain-gl'", [["    lastRenderPath = '2d';\n    c2RimKey = '';\n    lastPatScale = 1.0;", "    lastRenderPath = 'chain-gl';\n    c2RimKey = '';\n    lastPatScale = 1.0;"]], "desk-q", 149, "read path", 1],
  ["CUT2", "drawSphere: its path 'sphere-gl' written as '2d'", [["        lastRenderPath = 'sphere-gl';", "        lastRenderPath = '2d';"]], "desk-q", 122, "read path", 1],
  ["CUT3", "drawProjected: its path 'domain-gl' written as '2d'", [["            lastRenderPath = 'domain-gl';\n            lastDomainOpts = domProbe;", "            lastRenderPath = '2d';\n            lastDomainOpts = domProbe;"]], "desk-q", 14, "read path", 1],
  ["CUT4", "drawPlane: the mesh's path '2d-blur' written as '2d'", [["    if (usedGL) lastRenderPath = '2d-blur';", "    if (usedGL) lastRenderPath = '2d';"]], "desk-q", 28, "read path", 1],
  ["CUT5", "drawPlane: the kept rim says it is not (lastUsedRimOnly true written as false)", [["      lastUsedRimOnly = true;", "      lastUsedRimOnly = false;"]], "desk-q", 60, "now", 1],
  ["C6", "the folded flat chart drawn by the folding pass: its canvas shown before the sharp anchor is dropped (disc.js:714-715 swapped)", [["              if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();\n              if (chainGL && chainGL.setVisible) chainGL.setVisible(true);", "              if (chainGL && chainGL.setVisible) chainGL.setVisible(true);"], ["              const glCones = !!domRes.drewCones;", "              if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();\n              const glCones = !!domRes.drewCones;"]], "desk-q", 14, "anchor", 1],
  ["NM1", "the sphere's frame leaves settleNames' force (tags.force not cleared): the names pending over a still sphere", [["      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;\n      const scS = o.scene, viewS = o.sphereView || (scS && scS.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];", "      tags.list = []; tags.fresh = false; tags.picked = true;\n      const scS = o.scene, viewS = o.sphereView || (scS && scS.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];"]], "nogl-q", 556, "read names", 1],
  ["NM2", "a folded flat chart leaves the names unpicked (tags.picked not set): pending after namesMoved", [["      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;\n      const Ge = D.euclidGeom();", "      tags.list = []; tags.fresh = false; tags.force = false;\n      const Ge = D.euclidGeom();"]], "desk-q", 1, "read names", 1],
  ["NM3", "the bad orbifold leaves settleNames' force", [["      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;\n      lastDomainOpts = null; lastDomainInfo = null;\n      if (chainGL) chainGL.setVisible(false);", "      tags.list = []; tags.fresh = false; tags.picked = true;\n      lastDomainOpts = null; lastDomainInfo = null;\n      if (chainGL) chainGL.setVisible(false);"]], "nogl-q", 567, "read names", 1],
  ["NM4", "D.carryFlat leaves the names picked (the flat plane's drag: no pick owed)", [["  D.carryFlat = (dx, dy) => { for (const t of tags.list) if (t.kind === 'p') t.v = [t.v[0] + dx, t.v[1] + dy, 1]; tags.picked = false; };", "  D.carryFlat = (dx, dy) => { for (const t of tags.list) if (t.kind === 'p') t.v = [t.v[0] + dx, t.v[1] + dy, 1]; };"]], "nogl-q", 499, "read names", 1],
  ["NM6", "D.namesMoved leaves the names picked", [["  D.namesMoved = () => { tags.picked = false; tags.carried = MAX_NAME_CARRY; };", "  D.namesMoved = () => { tags.carried = MAX_NAME_CARRY; };"]], "nogl-q", 464, "read names", 1],
  ["NM7", "D.settleNames does nothing", [["  D.settleNames = () => { tags.force = true; };", "  D.settleNames = () => {};"]], "phone-q", 54, "read names", 1],
  ["TM1", "the plane's kept rim: #c2 cleared after the frame, by a timer (the picture wiped once shown)", [["        lastPatScale = 1.0;\n        lastUsedRimOnly = true;\n        return;", "        lastPatScale = 1.0;\n        lastUsedRimOnly = true;\n        setTimeout(() => resetBaseCtx(), 0);\n        return;"]], "desk-q", 38, "#", 1],
  ["G1", "the plane's kept rim stroked before its width and ink are set: a property set moved past the call it styles (on the page, the rim in the style of whatever was set before; the fourth look's R4-S3)", [["            if (isUhp) { baseCtx.moveTo(0, G.y0); baseCtx.lineTo(W, G.y0); } else baseCtx.arc(cx, cy, Rpx, 0, TAU);\n            baseCtx.lineWidth = 1.2; baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; baseCtx.stroke();", "            if (isUhp) { baseCtx.moveTo(0, G.y0); baseCtx.lineTo(W, G.y0); } else baseCtx.arc(cx, cy, Rpx, 0, TAU);\n            baseCtx.stroke(); baseCtx.lineWidth = 1.2; baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87';"]], "desk-q", 59, "2d c2", 2],
];
// </corpus>

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * `text` with the whole lines `from` (found exactly once, at any indentation) made `to`, its lines indented as they
 * were against `from`'s first line, from where that was found. (Until the fourth look the corpus was found in the
 * tree's own src/disc.js, so this also took the lets under P1 step 4's names, `drew.…`: its src/ is fixed now.)
 */
export function editLines(text, from, to) {
  const base = /^[ \t]*/.exec(from)[0].length;
  const re = new RegExp('(^|\\n)([ \\t]*)' + from.split('\n').map((l, i) => (i ? '[ \\t]*' : '') + escRe(l.trimStart())).join('\\n') + '(?=\\n|$)', 'g');
  const n = (text.match(re) || []).length;
  assert.equal(n, 1, `the text to spoil is not where it was (found ${n} times): ${from.split('\n').map((l) => l.trim()).join(' / ').slice(0, 200)}`);
  return text.replace(re, (m, pre, ind) => (to === '' ? '' : pre + to.split('\n').map((l) => (l.trim() ? ' '.repeat(Math.max(0, ind.length + /^ */.exec(l)[0].length - base)) + l.trimStart() : '')).join('\n')));
}
/** What an entry's edits make of the corpus's tree (corpusTreeOf): { discText, srcTexts } for the recorder. */
function spoiledOf(edits, tree) {
  if (Array.isArray(edits)) return { discText: edits.reduce((t, [f, x]) => editLines(t, f, x), tree.disc), srcTexts: null };
  let discText = null;
  const srcTexts = {};
  for (const [file, list] of Object.entries(edits)) {
    const t = list.reduce((x, [f, y]) => editLines(x, f, y), file === 'disc.js' ? tree.disc : fs.readFileSync(path.join(tree.dir, 'src', file), 'utf8'));
    if (file === 'disc.js') discText = t; else srcTexts[file] = t;
  }
  return { discText, srcTexts };
}

/**
 * The corpus's tree: src/ (and package.json) of CORPUS_SRC taken out of this clone's git, once a run of this file, by
 * the tool's own takeOut, as --base takes a tree; with its src/disc.js, page.js's block around the pane, and the
 * commit's full id. `{ missing }` where the clone does not have the commit. Removed when the file's tests end (and,
 * by takeOut's own hooks, when the process is stopped by a signal).
 */
let corpusTree = null;
function corpusTreeOf() {
  if (corpusTree) return corpusTree;
  let t;
  try {
    t = takeOut(CORPUS_SRC, ROOT);
  } catch (e) {
    corpusTree = { missing: `the corpus is played on src/ of ${CORPUS_SRC.slice(0, 9)}, which this clone does not have (${String(e.message).split('\n').filter(Boolean).pop()}): play it in a clone with main's history` };
    return corpusTree;
  }
  corpusTree = { dir: t.dir, full: t.full, disc: fs.readFileSync(path.join(t.dir, 'src', 'disc.js'), 'utf8'), clocksBlock: clocksBlockOf(t.dir) };
  return corpusTree;
}
after(() => { if (corpusTree && corpusTree.dir) fs.rmSync(corpusTree.dir, { recursive: true, force: true }); });
/**
 * A line's kind: its first word, or its first two where the second says what of (`2d c2`, `clear pool0`, `try
 * folding`, `ask canUseChainGL`, `read names`, `uhp collar`, `clocks sync`, `warm sphere-marks`, `size gl.w`...);
 * '#' a step's own line; '(end)' past a tape's end.
 */
export function kindOf(line) {
  if (line === undefined || line === null) return '(end)';
  const w = String(line).split(' ');
  return /^(2d|clear|image|size|try|ask|read|uhp|clocks|warm|chain|under|make|folding)$/.test(w[0]) ? `${w[0]} ${w[1]}` : w[0];
}
/** Where line `at` of a tape stands: [step, kind, n] (n: the lines of that kind in its step up to it, with it). */
export function placeOf(lines, at) {
  let k = Math.min(at, lines.length - 1);
  while (k > 0 && !lines[k].startsWith('# ')) k--;
  const step = Number(/^# (\d+) /.exec(lines[k])[1]);
  if (at >= lines.length) return [step, '(end)', 1];
  const kind = kindOf(lines[at]);
  let n = 0;
  for (let i = k; i <= at; i++) if (kindOf(lines[i]) === kind) n++;
  return [step, kind, n];
}
/** The line of a tape at a place ([step, kind, n]): its index, or -1. */
export function lineAt(lines, step, kind, n) {
  const m = lines.findIndex((l) => l.startsWith(`# ${step} `));
  if (m < 0) return -1;
  if (kind === '(end)') { const e = lines.findIndex((l, i) => i > m && l.startsWith('# ')); return e < 0 ? lines.length : e; }
  let c = 0;
  for (let i = m; i < lines.length && (i === m || !lines[i].startsWith('# ')); i++) if (kindOf(lines[i]) === kind && ++c === n) return i;
  return -1;
}
/** One recording in a thread of its own, given `ms` to end. */
function playFor(job, ms = 240000) {
  return new Promise((resolve) => {
    const w = new Worker(LIB, { workerData: { paneTape: job }, stdout: false, stderr: false });
    let done = false;
    const finish = (m) => { if (done) return; done = true; clearTimeout(timer); w.terminate(); resolve(m); };
    const timer = setTimeout(() => finish({ ok: false, hung: true, error: `no tape in ${ms / 1000} s` }), ms);
    w.once('message', finish);
    w.once('error', (e) => finish({ ok: false, error: String((e && e.stack) || e) }));
    w.once('exit', (code) => finish({ ok: false, error: `the thread ended with code ${code} and no tape` }));
  });
}
/** Jobs played `n` at once, in a pool: their results in their order. */
async function pool(jobs, n = 4) {
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, jobs.length)) }, async () => {
    for (;;) { const i = next++; if (i >= jobs.length) return; out[i] = await playFor(jobs[i]); }
  }));
  return out;
}
const RUN_OF = new Map([...runsOf('quick'), ...runsOf('all')].map((r) => [r.id, r]));
/** A run's script, the seed with it, cut after a step (or whole). */
const scriptOf = (run, upTo = Infinity) => { const r = RUN_OF.get(run), s = { ...paneScript(r), seed: r.seed }; s.steps = s.steps.slice(0, upTo + 1); return s; };

/**
 * The clean tapes of the corpus's tree: each run's script cut after a step (Infinity: whole), recorded once a run of
 * this file, in a pool. Gives their lines in the order asked; a run that could not be played, or threw, fails.
 */
const corpusClean = new Map();
async function corpusCleanOf(tree, wants) {
  const todo = wants.filter(([run, upTo]) => !corpusClean.has(`${run}@${upTo}`));
  const res = await pool(todo.map(([run, upTo]) => ({ root: tree.dir, script: scriptOf(run, upTo), clocksBlock: tree.clocksBlock })));
  todo.forEach(([run, upTo], i) => {
    assert.ok(res[i].ok, `the corpus's tree (${CORPUS_SRC.slice(0, 9)}), ${run}: could not be played: ${res[i].error}`);
    assert.equal(res[i].throws, 0, `the corpus's tree (${CORPUS_SRC.slice(0, 9)}), ${run}: a step threw on the unspoiled tree`);
    corpusClean.set(`${run}@${upTo}`, res[i].lines);
  });
  return wants.map(([run, upTo]) => corpusClean.get(`${run}@${upTo}`));
}

/**
 * The corpus measured on its tree: each entry on every quick run, then (where none saw it) on the whole runs; the
 * first place. PANE_TAPE_CORPUS_ONLY=<id,id,...>: those alone, the file's other places kept.
 */
async function measureCorpus(file, tree) {
  const only = (process.env.PANE_TAPE_CORPUS_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
  const rec = only.length && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  for (const id of only) delete rec[id];
  const want = CORPUS.filter((e) => !only.length || only.includes(e[0]));
  for (const group of [runsOf('quick'), runsOf('all')]) {
    const left = want.filter((e) => !rec[e[0]]);
    if (!left.length) break;
    const c = await corpusCleanOf(tree, group.map((r) => [r.id, Infinity]));
    const jobs = left.flatMap((e) => group.map((r, i) => ({ e, r, lines: c[i], job: { root: tree.dir, script: scriptOf(r.id), clocksBlock: tree.clocksBlock, ...spoiledOf(e[2], tree), against: c[i] } })));
    const res = await pool(jobs.map((j) => j.job));
    jobs.forEach((j, i) => {
      const r = res[i];
      if (!r.seen) return;
      const [step, kind, n] = placeOf(j.lines, r.seen.at);
      const was = rec[j.e[0]];
      if (!was || step < was[1]) rec[j.e[0]] = [j.r.id, step, kind, n];
    });
  }
  fs.writeFileSync(file, JSON.stringify(rec, null, 1) + '\n');
  return rec;
}

test('the corpus: every spoiling the reviews and the fixes showed the tool sees is still seen, at its place or before, on the corpus\'s own src/', async (t) => {
  assert.ok(CORPUS.length > 0, 'the corpus is empty');
  assert.equal(new Set(CORPUS.map((e) => e[0])).size, CORPUS.length, 'the corpus\'s ids are unique');
  const tree = corpusTreeOf();
  if (tree.missing) { t.skip(tree.missing); return; }
  assert.equal(tree.full, CORPUS_SRC, 'the corpus\'s tree is not of the commit it names: the tool took out another');
  if (process.env.PANE_TAPE_CORPUS) {
    const rec = await measureCorpus(process.env.PANE_TAPE_CORPUS, tree);
    assert.fail(`the corpus measured, not checked: ${Object.keys(rec).length} of ${CORPUS.length} places written to ${process.env.PANE_TAPE_CORPUS}; not seen anywhere: ${CORPUS.filter((e) => !rec[e[0]]).map((e) => e[0]).join(' ') || 'none'}`);
  }
  // (the clean tape of each run the corpus plays, recorded as far as its farthest entry: a play costs its steps)
  const upTo = new Map();
  for (const e of CORPUS) upTo.set(e[3], Math.max(upTo.get(e[3]) ?? 0, e[4]));
  const tapes = await corpusCleanOf(tree, [...upTo]);
  const cleanOf = new Map([...upTo.keys()].map((run, i) => [run, tapes[i]]));
  const lost = [];
  const jobs = [];
  for (const [id, what, edits, run, step, kind, n] of CORPUS) {
    // (the script cut after the entry's step, and the clean tape with it)
    const full = cleanOf.get(run);
    const next = full.findIndex((l) => l.startsWith(`# ${step + 1} `));
    const cut = next < 0 ? full : full.slice(0, next);
    const p = lineAt(cut, step, kind, n);
    if (p < 0) { lost.push(`${id}: its place (${run}, step ${step}, '${kind}' #${n}) is not on this tool's tape of the corpus's src/ | ${what}`); continue; }
    jobs.push({ id, what, run, step, kind, n, p, cut, job: { root: tree.dir, script: scriptOf(run, step), clocksBlock: tree.clocksBlock, ...spoiledOf(edits, tree), against: cut } });
  }
  const res = await pool(jobs.map((j) => j.job));
  jobs.forEach((j, i) => {
    const r = res[i], want = `${j.run}, step ${j.step}, '${j.kind}' #${j.n}`;
    if (!r.ok) lost.push(`${j.id}: could not be played (${String(r.error).split('\n')[0]}) | ${j.what}`);
    else if (!r.seen) lost.push(`${j.id}: NOT SEEN by step ${j.step} (the corpus: ${want}) | ${j.what}`);
    else if (r.seen.at > j.p) { const [s, k, m] = placeOf(j.cut, r.seen.at); lost.push(`${j.id}: seen later, at step ${s}, '${k}' #${m} (the corpus: ${want}) | ${j.what}`); }
  });
  assert.ok(lost.length === 0, `${lost.length} of the corpus's ${CORPUS.length} spoilings lost:\n  ${lost.join('\n  ')}`);
});

/** The command run as a lane runs it: its exit code and what it printed. */
function command(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CMD, ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { out += b; });
    child.on('close', (code) => resolve({ code, out }));
  });
}

// The length of every run a lane's proof plays, with neither --runs nor --steps (the fifth look of Mon 14 Dec 2026,
// R5-S2): the tours are written here, not read from tools/lib/pane-cells.mjs, so that runs cut in the cells (its RB5)
// or a command that cuts them (its RB2) is seen. Each run plays its pane's probes after its tour. 2,900 of the 5,300
// tour steps could go with every other test of this file green.
const WHOLE_TOURS = Object.freeze({ 'desk-1': 1400, 'phone-2': 1100, 'tablet-3': 1100, 'desk-4': 1100, 'nogl-5': 600 });
test('the command plays every whole run at its whole length when it is given neither --runs nor --steps: --list says each run\'s steps, its tour and its pane\'s probes, and each run played as the command plays it leaves a mark for every step, the last its pane\'s last probe', async () => {
  const list = await command(['--list']);
  assert.equal(list.code, 0, list.out);
  const said = Object.fromEntries([...list.out.matchAll(/^([\w-]+): seed \d+, the (\w+) pane .*?, (\d+) steps: /gm)].map((m) => [m[1], { pane: m[2], steps: Number(m[3]) }]));
  assert.deepEqual(Object.keys(said), Object.keys(WHOLE_TOURS), list.out);
  for (const [id, tour] of Object.entries(WHOLE_TOURS)) assert.equal(said[id].steps, tour + probeSteps(PANES[said[id].pane]).length, `${id}: ${said[id].steps} steps, where its tour is ${tour} with its pane's probes after it`);
  // Three generator probes per chart (load, highlighted, restored), over three charts.
  assert.deepEqual(Object.values(said).map((s) => s.steps), [1845, 1545, 1545, 1545, 1045]);
  // (and what is played, not only what is listed: the lane's review of Mon 14 Dec 2026, S6. A player that stopped after
  // 1000 steps of any run, its R5S2-b, passed every test of this file while a lane's proof of the five whole runs lost
  // 2,480 of their 7,480 steps. The five, played as the command plays them with no --runs: about 7 s on the mini)
  const played = await recordTree(ROOT, { runs: runsOf(), jobs: 4, quiet: true });
  assert.deepEqual(played.runs.map((r) => r.id), Object.keys(WHOLE_TOURS));
  for (const r of played.runs) {
    assert.ok(r.ok, `${r.id}: could not be played: ${r.error}`);
    const marks = r.lines.filter((l) => /^# \d+ /.test(l)), want = said[r.id].steps, probes = probeSteps(PANES[said[r.id].pane]), last = probes[probes.length - 1];
    assert.equal(marks.length, want, `${r.id}: ${marks.length} steps played of ${want}`);
    assert.ok(marks.every((m, i) => m.startsWith(`# ${i} `)), `${r.id}: its steps were not played one after another from the first`);
    assert.equal(marks[want - 1], `# ${want - 1} ${last.label || last.op}`, `${r.id}: its tape does not end with its pane's last probe`);
  }
});

test('the command, as a lane runs it: --disc of a spoiled copy ends 1 at the first difference, of the tree\'s own disc.js 0; --base against another tree ends 1; --twice of a tree that does not repeat itself ends 1; --compare of two records of them ends 1', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pane-tape-test-'));
  try {
    // (the theme dropped from the plane's kept-rim key and from reprojectGL's alike: the review's H35, seen only by the probes)
    const spoiledFile = path.join(dir, 'disc.js');
    fs.writeFileSync(spoiledFile, spoilText(DISC, "dpr + '|' + dark + '|' + uhpAngle", "dpr + '|' + uhpAngle", 2));
    const bad = await command(['--disc', spoiledFile, '--runs', 'desk-q', '--jobs', '2']);
    assert.equal(bad.code, 1, bad.out);
    assert.match(bad.out, /desk-q: the tapes part at line \d+, in the step\n {2}# \d+ probe \d+: theme: /);
    assert.match(bad.out, /1 runs \(\d+ lines on src\/disc\.js\): 0 the same, 1 differ/);
    const good = await command(['--disc', path.join(ROOT, 'src', 'disc.js'), '--runs', 'desk-q', '--jobs', '2']);
    assert.equal(good.code, 0, good.out);
    assert.match(good.out, /1 runs \(\d+ lines on src\/disc\.js\): 1 the same, 0 differ/);
    // (a value drawn and nothing else, through the command: the plane's kept rim one pixel wider, the review's H51,
    // seen only at a 2D digest line, which the command's first difference must not pass over)
    const wider = path.join(dir, 'disc-wider.js');
    fs.writeFileSync(wider, spoilText(DISC, '} else baseCtx.arc(cx, cy, Rpx, 0, TAU);', '} else baseCtx.arc(cx, cy, Rpx + 1, 0, TAU);'));
    const drawn = await command(['--disc', wider, '--runs', 'desk-q', '--jobs', '2']);
    assert.equal(drawn.code, 1, drawn.out);
    assert.match(drawn.out, /≠ 2d c2 \d+ #[0-9a-f]{16}/, 'the first difference is a 2D digest line');
    // (--base, the painters' lanes' proof: the commit this tree stands on against another tree of src/, here that
    // commit's own src/ taken out as the command takes a base, with the rim one pixel wider (--root): the two sides
    // must be the two trees, and part at that line)
    const other = path.join(dir, 'tree');
    fs.mkdirSync(other);
    // (by a file, not a child's stdin: see the corpus's command test)
    const tarFile = path.join(dir, 'head.tar');
    execFileSync('git', ['-C', ROOT, 'archive', '--format=tar', '-o', tarFile, 'HEAD', 'src', 'package.json'], { stdio: ['ignore', 'ignore', 'pipe'] });
    execFileSync('tar', ['-x', '-f', tarFile, '-C', other], { stdio: ['ignore', 'ignore', 'pipe'] });
    const headDisc = fs.readFileSync(path.join(other, 'src', 'disc.js'), 'utf8');
    fs.writeFileSync(path.join(other, 'src', 'disc.js'), spoilText(headDisc, '} else baseCtx.arc(cx, cy, Rpx, 0, TAU);', '} else baseCtx.arc(cx, cy, Rpx + 1, 0, TAU);'));
    const base = await command(['--base', 'HEAD', '--root', other, '--runs', 'desk-q', '--jobs', '2']);
    assert.equal(base.code, 1, base.out);
    assert.match(base.out, /1 runs \(\d+ lines on HEAD\): 0 the same, 1 differ/);
    assert.match(base.out, /≠ 2d c2 \d+ #[0-9a-f]{16}/);
    // (--twice, the proof that two recordings of one tree are one tape: of a tree whose rim is drawn by a clock that
    // runs on (process.hrtime, which no stand-in holds), the two recordings must differ)
    fs.writeFileSync(path.join(other, 'src', 'disc.js'), spoilText(headDisc, '} else baseCtx.arc(cx, cy, Rpx, 0, TAU);', '} else baseCtx.arc(cx, cy, Rpx + Number(process.hrtime.bigint() % 1000003n) / 1e9, 0, TAU);'));
    const twice = await command(['--twice', '--root', other, '--runs', 'desk-q', '--jobs', '2']);
    assert.equal(twice.code, 1, twice.out);
    assert.match(twice.out, /THE TWO RECORDINGS DIFFER/);
    // (--record and --compare, records kept on the disk: HEAD's tree, taken out as a base is, and the other tree with
    // the rim one pixel wider part at that line; a record set against itself is the same)
    fs.writeFileSync(path.join(other, 'src', 'disc.js'), spoilText(headDisc, '} else baseCtx.arc(cx, cy, Rpx, 0, TAU);', '} else baseCtx.arc(cx, cy, Rpx + 1, 0, TAU);'));
    const recA = path.join(dir, 'rec-head'), recB = path.join(dir, 'rec-wider');
    const ra = await command(['--record', recA, '--base', 'HEAD', '--runs', 'desk-q', '--jobs', '2']);
    const rb = await command(['--record', recB, '--root', other, '--runs', 'desk-q', '--jobs', '2']);
    assert.equal(ra.code, 0, ra.out);
    assert.equal(rb.code, 0, rb.out);
    const cmp = await command(['--compare', recA, recB]);
    assert.equal(cmp.code, 1, cmp.out);
    assert.match(cmp.out, /1 runs \(\d+ lines on .*rec-head\): 0 the same, 1 differ/);
    assert.match(cmp.out, /≠ 2d c2 \d+ #[0-9a-f]{16}/);
    const self = await command(['--compare', recA, recA]);
    assert.equal(self.code, 0, self.out);
    // (a run that could not be played is never "the same", and a command given no --runs plays every run: --disc of
    // a copy that imports a file no tree has, every run's tour one step long (--steps 1; the probes come after it),
    // ends 2 and names each of the five whole runs as not played. The fourth look's MB4, compareTapes counting such a
    // run with the same, made it "5 the same", exit 0, and every proof of a tree that cannot be loaded would have
    // passed; its MB3, the quick runs played when no --runs is named, hid from a lane's proof the nineteen spoilings
    // of the corpus that only the whole runs see)
    const unloadable = path.join(dir, 'disc-unloadable.js');
    fs.writeFileSync(unloadable, "import './pane-tape-no-such-file.js';\n" + DISC);
    const none = await command(['--disc', unloadable, '--steps', '1', '--jobs', '2']);
    assert.equal(none.code, 2, none.out);
    for (const r of RUNS) assert.match(none.out, new RegExp(`^${escRe(r.id)}: could not be played on `, 'm'), `${r.id}: ${none.out}`);
    assert.match(none.out, new RegExp(`^${RUNS.length} runs \\(\\d+ lines on src/disc\\.js\\): 0 the same, 0 differ, ${RUNS.length} could not be played$`, 'm'), none.out);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// The corpus through the command's own ways of choosing what it records (the third look of Mon 14 Dec 2026: TB27,
// TB28 and TB29 blind the command, not the recorder). The base a lane names is a commit that is not HEAD: a command
// that took HEAD whatever it was named recorded one tree on both sides, and every proof of every lane said "the same".
// Since the fourth look (R4-M1 and its note) every tree of it is of the corpus's commit, CORPUS_SRC, not of this
// tree's HEAD and working tree: the spoiled commit is that commit with one entry's edits, the other side that commit
// itself (--head), the records both of commits, and --spoil plays the corpus's tree taken out (--root).
test('the corpus through the command, as a lane runs it: --base of a commit that holds one of its spoilings, the same by --record and --compare, and --spoil\'s verdicts of one spoiling it sees and one that changes nothing', async (t) => {
  const tree = corpusTreeOf();
  if (tree.missing) { t.skip(tree.missing); return; }
  assert.equal(tree.full, CORPUS_SRC, 'the corpus\'s tree is not of the commit it names: the tool took out another');
  // (the corpus's entry seen soonest on desk-q, committed: the corpus's commit with its src/disc.js so spoiled,
  // written into the repository's objects by git's plumbing through an index of the test's own; no ref moves, and
  // git's own clean-up takes the objects away in time)
  const [id, what, edits, run, step] = CORPUS.filter((e) => e[3] === 'desk-q' && Array.isArray(e[2])).sort((a, b) => a[4] - b[4])[0];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pane-tape-corpus-'));
  try {
    const who = { GIT_AUTHOR_NAME: 'pane-tape test', GIT_AUTHOR_EMAIL: 'pane-tape@invalid', GIT_COMMITTER_NAME: 'pane-tape test', GIT_COMMITTER_EMAIL: 'pane-tape@invalid' };
    const env = { ...process.env, ...who, GIT_INDEX_FILE: path.join(dir, 'index') };
    // (no child is handed anything on its stdin: execFileSync's `input` to git hash-object once hung for good on the
    // loaded mini, the two ends each waiting on the other; the blob is written from a file)
    const git = (args) => execFileSync('git', ['-C', ROOT, ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).trim();
    const spoiledFile = path.join(dir, 'disc.js');
    fs.writeFileSync(spoiledFile, spoiledOf(edits, tree).discText);
    const blob = git(['hash-object', '-w', '--', spoiledFile]);
    git(['read-tree', tree.full]);
    git(['update-index', '--cacheinfo', `100644,${blob},src/disc.js`]);
    const commit = git(['commit-tree', git(['write-tree']), '-p', tree.full, '-m', `pane-tape test: the corpus's ${id}`]);
    const stepOf = (out) => { const m = /the tapes part at line \d+, in the step\n {2}# (\d+) /.exec(out); return m ? Number(m[1]) : Infinity; };
    // (--base: that commit, against the corpus's commit named by --head; the lanes' proof, both trees taken out)
    const base = await command(['--base', commit, '--head', tree.full, '--runs', run, '--jobs', '2']);
    assert.equal(base.code, 1, `--base of a commit that holds ${id} (${what}), --head ${tree.full.slice(0, 9)}: ${base.out}`);
    assert.ok(stepOf(base.out) <= step, `--base of a commit that holds ${id}: seen after its step ${step}: ${base.out}`);
    // (and the lanes' own call, --base and nothing else, this tree the head (the fifth look's R5-S1: a command that
    // recorded the base on both sides passed every test of the file). Where the two tapes part depends on this tree;
    // that they part at all does not: no tree holds the entry's edits but the spoiled commit)
    const own = await command(['--base', commit, '--runs', run, '--jobs', '2']);
    assert.equal(own.code, 1, `--base of a commit that holds ${id} (${what}), this tree the head: ${own.out}`);
    assert.match(own.out, /the head: this tree \(/, own.out);
    // (--record of that commit by --base, --record of the corpus's commit by --base, --compare of the two)
    const recA = path.join(dir, 'rec-spoiled'), recB = path.join(dir, 'rec-corpus');
    const ra = await command(['--record', recA, '--base', commit, '--runs', run, '--jobs', '2']);
    const rb = await command(['--record', recB, '--base', tree.full, '--runs', run, '--jobs', '2']);
    assert.equal(ra.code, 0, ra.out);
    assert.equal(rb.code, 0, rb.out);
    const cmp = await command(['--compare', recA, recB]);
    assert.equal(cmp.code, 1, `--record --base of a commit that holds ${id}, --compare with --record --base ${tree.full.slice(0, 9)}: ${cmp.out}`);
    assert.ok(stepOf(cmp.out) <= step, `--compare: seen after its step ${step}: ${cmp.out}`);
    // (--spoil, of the corpus's tree (--root): of D.draw's own spoilings, two of the line that clamps the level of
    // detail: its floor turned into a ceiling, which it sees at desk-q's first step, and its ceiling 1 made 2, which
    // CHANGES_NOTHING names as changing nothing the page does (draw2 hands 0 to 1), and which must live; found by that
    // line of the corpus's src/disc.js)
    const json = path.join(dir, 'spoil.json');
    const lodAt = tree.disc.split('\n').findIndex((l) => l.trim() === 'const lod = Math.max(0, Math.min(1, o.lod || 0));') + 1;
    const onLod = spoilingsOfSpan(tree.disc, drawSpanOf(tree.disc)).filter((s) => s.line === lodAt);
    const seenId = (onLod.find((s) => / Math\.max -> Math\.min #\d+$/.test(s.id)) || {}).id, livesId = (onLod.find((s) => / 1 -> 2 #\d+$/.test(s.id)) || {}).id;
    assert.ok(lodAt > 0 && seenId && livesId, `the level of detail's clamp is not on a line of D.draw (line ${lodAt}): ${onLod.map((s) => s.id).join(', ')}`);
    const sp = await command(['--spoil', '--root', tree.dir, '--only', seenId, '--only', livesId, '--runs', 'desk-q', '--jobs', '2', '--json', json]);
    assert.ok(fs.existsSync(json), sp.out);
    const rows = JSON.parse(fs.readFileSync(json, 'utf8')).rows, row = (x) => rows.find((r) => r.id === x) || {};
    assert.match(String(row(seenId).verdict), /^seen/, `${seenId}: ${JSON.stringify(row(seenId))}`);
    assert.ok(Number((/^# (\d+) /.exec(row(seenId).step || '') || [])[1]) <= 1, `${seenId}: seen after desk-q's step 1: ${JSON.stringify(row(seenId))}`);
    assert.equal(row(livesId).verdict, 'lived', `${livesId} (the governor's lod clamped at 2, not 1: the page hands 0 to 1) said ${row(livesId).verdict}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
