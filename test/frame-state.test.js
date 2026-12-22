// frame-state.test.js — src/frame-state.js held to the lines it was moved from (docs/reports/refactor/design/
// spec-state.md, lane G): the frame's record against the loop's old fstate literal, field for field; FRAME_STATE
// against the lines it names at BASE; and every form of "is the picture moving?" (the eight of the report's r2) found
// in the table. tools/plan-mutate.mjs src/frame-state.js spoils the module one sign at a time: this test must fail on
// each spoiling, or name it in CHANGES_NOTHING with a reason a reader can check.
//
// The old lines are test/legacy/frame-state.mjs, cut from git at BASE. Without git (PLAN_PROOF_NO_GIT, as
// tools/plan-mutate.mjs runs this, or a copy of the tree with no repository) the blocks are judged by their shape and
// each home by the tree's own file, and the test says so.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as FS from '../src/frame-state.js';
import * as legacy from './legacy/frame-state.mjs';
import { pageSrc, uiSrc, loopSrc } from './support/page-src.js';
import { purityFaults, cutFaults, repoOf, fromOf, blocksOf, sameValue, hasCommit, codeOf } from '../tools/lib/plan-proof.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const MODULE = path.join(ROOT, 'src', 'frame-state.js');
const LEGACY = path.join(HERE, 'legacy', 'frame-state.mjs');
const REPO = process.env.PLAN_PROOF_NO_GIT ? '' : repoOf(MODULE);
const GIT = !!REPO && hasCommit(REPO, FS.BASE);
const NO_GIT = !REPO ? 'no git repository around this tree (or PLAN_PROOF_NO_GIT)' : `git has no commit ${FS.BASE} here`;

/** Spoilings of src/frame-state.js that change nothing, by tools/plan-mutate.mjs's ids, each with its reason. */
export const CHANGES_NOTHING = {};

/** The eight answers to "is the picture moving?" that the report counted in one file (skips-ghosts-refactors, r2). */
const EIGHT = ['patAnim', 'movingOverlay', 'rest', 'restS', 'restNow', 'isAutonomous', 'activeDraw', 'keepGoing'];

const NAME = /^[A-Za-z_$][\w$]*$/;
const word = (name) => new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`);
/** (a file whose parts have files of their own by now is read with them) */
const WITH_PARTS = { 'src/page.js': pageSrc, 'src/page-ui-input.js': uiSrc, 'src/page-loop.js': loopSrc };
const gitLines = new Map();
/** A file's lines at BASE, as git has them. */
function linesAtBase(file) {
  if (!gitLines.has(file)) gitLines.set(file, execFileSync('git', ['-C', REPO, 'show', `${FS.BASE}:${file}`], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n'));
  return gitLines.get(file);
}
/** The sub-records of the record, in the order the stages name them. */
const recordsOf = () => [...new Set(Object.values(FS.FRAME_STATE.stages).map((st) => st.record))];
/** What the stages write under a sub-record, in their order. */
const writesUnder = (rec) => Object.values(FS.FRAME_STATE.stages).flatMap((st) => st.writes).filter((w) => w.startsWith(`${rec}.`)).map((w) => w.slice(rec.length + 1));
/** Every object reachable from v is frozen. */
function frozenThrough(v, at = 'FRAME_STATE') {
  if (v === null || typeof v !== 'object') return [];
  const out = Object.isFrozen(v) ? [] : [at];
  for (const [k, x] of Object.entries(v)) out.push(...frozenThrough(x, `${at}.${k}`));
  return out;
}

test('frame-state.js imports nothing, and names no window, document, clock or GL', () => {
  const text = fs.readFileSync(MODULE, 'utf8'), code = codeOf(text);
  assert.doesNotMatch(code, /(?<![\w$.])import(?![\w$])|\brequire\s*\(/, 'it imports nothing');
  // (one name of the browser stands in it, `performance`, and only as a name a stage is handed in `ask`: afterStep's
  //  clock, read where the old line read it. Any other `performance` would be the global's)
  assert.deepEqual(purityFaults(text).filter((f) => !/: names performance$/.test(f)), []);
  const from = code.indexOf('export function afterStep('), to = code.indexOf('export function', from + 1);
  const body = from < 0 ? '' : code.slice(from, to < 0 ? code.length : to);
  for (const m of code.matchAll(/(?<![\w$.])performance(?![\w$])/g)) assert.ok(m.index > from && from >= 0 && (to < 0 || m.index < to), `performance outside afterStep, at ${m.index}`);
  if (/(?<![\w$.])performance(?![\w$])/.test(code)) assert.match(body, /const\s*\{[^}]*(?<![\w$.])performance(?![\w$])[^}]*\}\s*=\s*ask\s*;/, 'afterStep takes performance from ask');
});

// ------------------------------------------------------------------------------------------------- the twins
//
// Each stage beside its old lines (test/legacy/frame-state.mjs, cut from git at BASE), over every answer its questions
// can be given (spec-state, section 3, "twin": booleans both ways; phases 0, 1; now - movedAt 47, 48, 49; lastActiveAt
// 0 and recent; idleTicks 1, 2, 3). A question is a call of a function or a part the lines are handed (by its name
// and its arguments), or a read of a field of a record they are handed (the frame's state, lodGov, the surface's
// state, the meters' answer). The walk is depth first over the old lines' questions in the order they ask them: the
// first time a question is heard on a path each of its edges is tried in turn, and heard again it gets the same answer
// (a cell is one answer a question). Every cell of the product of the edges is thereby reached, for a question that
// is not asked cannot tell two cells apart. The stage is then run on the same cell, and must ask the same questions in
// the same order and as often, write the same fields of the records with the same values, and give the same answers.

const BOOL = [false, true];
let run = null;                            // the run being made: { log, answers, choose, written, unheard }
const shown = new Map();
const showArg = (v) => (v !== null && typeof v === 'object' ? (shown.get(v) || '{…}') : typeof v === 'string' ? JSON.stringify(v) : String(v));
/** An object an answer may be, by its name on the log. */
const named = (name, o) => { shown.set(o, name); return o; };
function heard(key, edges) {
  run.log.push(key);
  if (!run.answers.has(key)) run.answers.set(key, run.choose(key, edges));
  return run.answers.get(key);
}
/** A function the lines are handed: each call is heard, by its arguments, and answered from the cell. */
const asked = (name, edges) => (...args) => heard(`${name}(${args.map(showArg).join(', ')})`, edges);
/** A record the lines are handed: a read is a question; a write is told, and the field is read as written after it. */
function record(name, edges) {
  return named(name, new Proxy({}, {
    get(_, k) {
      if (typeof k === 'symbol') return undefined;
      const key = `${name}.${k}`;
      if (run.written.has(key)) { run.log.push(key); return run.written.get(key); }
      if (!Object.hasOwn(edges, k)) { run.log.push(`${key} (a field with no edges)`); return undefined; }
      return heard(key, edges[k]);
    },
    set(_, k, v) {
      const key = `${name}.${k}`;
      run.log.push(`${key} ← ${showArg(v)}`);
      run.written.set(key, v);
      return true;
    },
  }));
}
function outcome(fn) {
  try { return { value: fn() }; } catch (e) { return { error: e }; }
}

/**
 * A stage's twin. `values`: the loop's own values it is handed in s, each with its edges; `records`: the records it is
 * handed in s ({ name: { field: edges } }; `fstate` is the frame's state); `ask`: the questions it is handed (made
 * with `asked` and `record`); `legacyOut`: the names the old lines leave in a record of the loop's own rather than in
 * a constant (keep's `_endInfo`). Returns { cells, heard }: how many cells, and every question heard.
 */
function twin(name, { values = {}, records = {}, ask = {}, legacyOut = null }) {
  const st = FS.FRAME_STATE.stages[name];
  const outNames = st.writes.filter((w) => w.startsWith(`${st.record}.`)).map((w) => w.slice(st.record.length + 1));
  const ownNames = st.writes.filter((w) => !w.includes('.'));
  const recs = Object.fromEntries(Object.entries(records).map(([r, e]) => [r, record(r, e)]));
  const stack = [];
  let cells = 0;
  const everHeard = new Set();
  for (;;) {
    let depth = 0;
    const choose = (key, edges) => {
      if (depth < stack.length) {
        const c = stack[depth++];
        assert.equal(c.key, key, 'the walk asks its questions in one order');
        return c.edges[c.i];
      }
      assert.ok(Array.isArray(edges) && edges.length > 0, `${key}: no edges`);
      stack.push({ key, edges, i: 0 });
      depth++;
      return edges[0];
    };
    // the cell's values of the loop's own, then the old lines, then the stage on the same answers
    const v = {};
    for (const [k, edges] of Object.entries(values)) v[k] = choose(`s.${k}`, edges);
    run = { log: [], answers: new Map(), choose, written: new Map(), unheard: [] };
    const legacyIn = { ...v, ...recs, ...ask }, lout = legacyOut ? { [legacyOut]: {} } : {};
    const old = outcome(() => legacy[name]({ ...legacyIn, ...lout }));
    const oldRun = run;
    run = { log: [], answers: oldRun.answers, choose: (key, edges) => { run.unheard.push(key); return edges[0]; }, written: new Map(), unheard: [] };
    const out = {};
    const now = outcome(() => FS[name]({ ...v, ...recs }, ask, out));
    const newRun = run;
    run = null;
    cells++;
    for (const k of oldRun.answers.keys()) everHeard.add(k.replace(/\(.*\)$/, '()'));
    const cell = () => [...Object.entries(v).map(([k, x]) => `${k}=${showArg(x)}`), ...[...oldRun.answers].map(([k, x]) => `${k}→${showArg(x)}`)].join(', ');
    assert.deepEqual(newRun.unheard, [], `${name}: it asks what the old lines did not, on the cell ${cell()}`);
    assert.deepEqual(newRun.log, oldRun.log, `${name}: its questions and writes, in order, on the cell ${cell()}`);
    assert.equal(!!now.error, !!old.error, `${name}: one throws and the other does not, on the cell ${cell()}: ${now.error || old.error}`);
    if (old.error) {
      assert.equal(now.error.constructor, old.error.constructor);
      assert.equal(now.error.message, old.error.message);
    } else {
      const answers = { ...old.value, ...(legacyOut ? lout[legacyOut] : {}) };
      assert.deepEqual(Object.keys(out), outNames, `${name}: it writes ${st.record}'s answers, ${outNames.join(', ')}, in their order`);
      for (const k of outNames) assert.ok(sameValue(out[k], answers[k]), `${name}: ${st.record}.${k} is ${showArg(out[k])}, the old lines ${showArg(answers[k])}, on the cell ${cell()}`);
      const wrote = [...new Set(newRun.log.filter((l) => l.startsWith('fstate.') && l.includes(' ← ')).map((l) => l.slice(7, l.indexOf(' '))))];
      assert.deepEqual(wrote, ownNames, `${name}: the frame state's own fields it writes, in their order`);
    }
    // the next cell: the last question with an edge left takes its next one
    while (stack.length && stack[stack.length - 1].i === stack[stack.length - 1].edges.length - 1) stack.pop();
    if (!stack.length) break;
    stack[stack.length - 1].i++;
  }
  return { cells, heard: [...everHeard].sort() };
}

const PHASES = [named('[]', []), named('[phase]', [{}])];

test('gate is its old lines on every cell: the same questions in order and as often, the same answers', (t) => {
  // (the surface's state: one record whatever the time it is asked at; a field read twice is one question)
  const st3 = record('st3', { wantTick: BOOL, dirty: BOOL, animating: BOOL, smeared: BOOL, autonomous: BOOL });
  const r = twin('gate', {
    values: { t: [1000], lastFrameBlurred: BOOL, lastFrameReproj: BOOL },
    records: { lodGov: { justRestored: BOOL } },
    ask: {
      fluid: { isRunning: asked('fluid.isRunning', BOOL), getNeedsRender: asked('fluid.getNeedsRender', BOOL) },
      getPhases: asked('getPhases', PHASES),
      getGlide: asked('getGlide', [null, named('glide', {})]),
      playCtrl: { getPlay: asked('playCtrl.getPlay', [null, named('play', {})]) },
      disc: { moving: asked('disc.moving', BOOL), holding: asked('disc.holding', BOOL), isAutonomous: asked('disc.isAutonomous', BOOL), hasHand: asked('disc.hasHand', BOOL) },
      getPendingSlide: asked('getPendingSlide', [null, named('slide', {})]),
      fluidy: asked('fluidy', BOOL), getDirty2: asked('getDirty2', BOOL), getDirty3: asked('getDirty3', BOOL),
      shown2: asked('shown2', BOOL), shown3: asked('shown3', BOOL),
      stage: { loopState: asked('stage.loopState', [st3]) },
    },
  });
  t.diagnostic(`${r.cells} cells, every one; heard: ${r.heard.join(', ')}`);
});

test('afterStep is its old lines on every cell: the same questions in order, the same writes, the same answers', (t) => {
  const r = twin('afterStep', {
    values: { phases: PHASES, gliding: BOOL, swiping: BOOL, playing: BOOL, didMove: BOOL, lastFrameBlurred: BOOL, lastFrameReproj: BOOL },
    records: { fstate: { zoomChanged: BOOL }, lodGov: { justRestored: BOOL } },
    // (now - movedAt: 49, 48, 47 ms)
    ask: { disc: { holding: asked('disc.holding', BOOL) }, performance: { now: asked('performance.now', [1000]) }, getMovedAt: asked('getMovedAt', [951, 952, 953]) },
  });
  t.diagnostic(`${r.cells} cells, every one; heard: ${r.heard.join(', ')}`);
});

test('drawn is its old lines on every cell: the same questions in order, the same answers', (t) => {
  const r = twin('drawn', {
    values: { animatedScrollFallback: BOOL },
    records: { fstate: { didMove: BOOL, zoomChanged: BOOL, hadSlide: BOOL, hadPhase: BOOL, restSnap: BOOL, fluidRunning: BOOL }, lodGov: { justRestored: BOOL } },
    ask: { fluid: { isRunning: asked('fluid.isRunning', BOOL) }, shown2: asked('shown2', BOOL) },
  });
  t.diagnostic(`${r.cells} cells, every one; heard: ${r.heard.join(', ')}`);
});

test('keep is its old lines on every cell: the same questions in order, the same answers', (t) => {
  // (the meters' streak: lastActiveAt 0 and 1, and 46, 45, 44 ms before the frame; idleTicks 1, 2, 3. A frame at 40 ms
  //  as well as at 1000, so that a streak begun at 0 or 1 is still recent)
  const st3 = record('st3', { wantTick: BOOL });
  const r = twin('keep', {
    values: { t: [1000, 40], blurNow: BOOL, lastFrameReproj: BOOL, fluidActiveNow: BOOL },
    records: { fstate: { keepMoving: BOOL, fluidShutNow: BOOL }, fidRes: { lastActiveAt: [0, 1, 954, 955, 956, -6, -5, -4], idleTicks: [1, 2, 3] } },
    ask: { shown3: asked('shown3', BOOL), stage: { loopState: asked('stage.loopState', [st3]) } },
    legacyOut: '_endInfo',
  });
  t.diagnostic(`${r.cells} cells, every one; heard: ${r.heard.join(', ')}`);
});

test('the record is the loop\'s old fstate: its fields in their order with their first values, and a new record at each call', () => {
  const old = legacy.fields(), rec = FS.createFrameState(), records = recordsOf();
  assert.equal(Object.getPrototypeOf(rec), Object.prototype, 'a plain record, as the literal was');
  assert.deepEqual(Object.keys(rec), [...Object.keys(old), ...records], 'the literal\'s fields, then the stages\' records');
  for (const k of Object.keys(old)) assert.ok(sameValue(rec[k], old[k]), `${k}: ${String(rec[k])} where the literal had ${String(old[k])}`);
  for (const r of records) {
    assert.equal(Object.getPrototypeOf(rec[r]), Object.prototype, `${r}: a plain record`);
    assert.deepEqual(Object.keys(rec[r]), writesUnder(r), `${r}: the answers its stages write, in their order`);
    for (const k of Object.keys(rec[r])) assert.equal(rec[r][k], null, `${r}.${k}: null until its stage has run`);
  }
  // (as the literal: open to the loop's writes and the meters'; and the loop's own, made once a loop)
  assert.ok(Object.isExtensible(rec) && !Object.isSealed(rec), 'the record is open, as the literal was');
  const again = FS.createFrameState();
  assert.notEqual(again, rec, 'each call makes a record of its own');
  for (const r of records) assert.notEqual(again[r], rec[r], `${r}: each record has its own`);
});

test('FRAME_STATE.fields: each field is its line of the old literal at BASE, in the literal\'s order', () => {
  const lit = blocksOf(fs.readFileSync(LEGACY, 'utf8')).find((b) => b.name === 'fields');
  assert.ok(lit, 'test/legacy/frame-state.mjs holds the literal in fields()');
  const at = fromOf(lit.spec), [a, b] = at.ranges[0], lines = lit.text.split('\n');
  const names = Object.keys(FS.FRAME_STATE.fields);
  assert.deepEqual(names, Object.keys(legacy.fields()), 'the table\'s fields are the literal\'s, in its order');
  names.forEach((name, i) => {
    const from = fromOf(FS.FRAME_STATE.fields[name].from);
    assert.ok(from && from.file === at.file && from.ranges.length === 1 && from.ranges[0][0] === from.ranges[0][1], `${name}: from ${FS.FRAME_STATE.fields[name].from} is one line of ${at.file}`);
    const n = from.ranges[0][0];
    assert.equal(n, a + 1 + i, `${name}: field ${i + 1} of the literal stands on line ${a + 1 + i}`);
    assert.match(lines[n - a], new RegExp(`^\\s*${name}:`), `${name}: line ${n} of the literal`);
  });
  assert.equal(b, a + names.length + 1, 'the block is the literal, from its first line to its last');
});

test('the old lines are git\'s at BASE, byte for byte', (t) => {
  const names = Object.keys(FS.FRAME_STATE.fields);
  const first = fromOf(FS.FRAME_STATE.fields[names[0]].from), last = fromOf(FS.FRAME_STATE.fields[names[names.length - 1]].from);
  const levers = { fields: { from: `${first.file}:${first.ranges[0][0] - 1}-${last.ranges[0][0] + 1}` }, ...FS.FRAME_STATE.stages };
  const r = cutFaults({ legacyText: fs.readFileSync(LEGACY, 'utf8'), levers, base: FS.BASE, repo: REPO });
  assert.deepEqual(r.faults, []);
  t.diagnostic(r.skipped ? `THE CUT WAS NOT SET AGAINST GIT: ${r.skipped}. The blocks' shape alone was judged.` : `${r.compared} blocks, each git's lines at ${FS.BASE} byte for byte`);
});

test('FRAME_STATE.elsewhere: each form stands in its home', (t) => {
  const seen = new Set();
  for (const { form, home } of FS.FRAME_STATE.elsewhere) {
    assert.match(form, NAME, `${form}: a name`);
    const h = fromOf(home);
    assert.ok(h, `${form}: its home ${home} reads as src/<file>.js:<lines>`);
    assert.ok(!seen.has(`${form} ${home}`), `${form} in ${home} twice`);
    seen.add(`${form} ${home}`);
    if (GIT) {
      const lines = linesAtBase(h.file);
      for (const [a, b] of h.ranges) assert.match(lines.slice(a - 1, b).join('\n'), word(form), `${form}: in ${h.file}:${a}-${b} at ${FS.BASE}`);
    } else {
      assert.match(WITH_PARTS[h.file] ? WITH_PARTS[h.file]() : fs.readFileSync(path.join(ROOT, h.file), 'utf8'), word(form), `${form}: in this tree's ${h.file}`);
    }
  }
  if (!GIT) t.diagnostic(`THE HOMES WERE NOT READ AT ${FS.BASE}: ${NO_GIT}. Each form was looked for in this tree's file.`);
});

test('every form of the eight has its home in the table: a stage\'s answer, or elsewhere, not both', () => {
  const answered = new Set(Object.values(FS.FRAME_STATE.stages).flatMap((st) => st.writes.map((w) => w.split('.').pop())));
  const away = new Set(FS.FRAME_STATE.elsewhere.map((e) => e.form));
  for (const f of EIGHT) {
    assert.ok(answered.has(f) || away.has(f), `${f}: no stage answers it, and elsewhere does not name it`);
    assert.ok(!(answered.has(f) && away.has(f)), `${f}: a stage answers it, and elsewhere names it too`);
  }
});

test('the table is frozen through and through', () => {
  assert.deepEqual(frozenThrough(FS.FRAME_STATE), []);
});

test('page-loop.js makes its frame state once, by createFrameState, and keeps no literal of its own', () => {
  // (the meters write into the loop's record through pageLoop.fstate: a second record would part them; spec-state,
  //  section 6, risk 4. The loop's parts are read with it: each is handed the record, and none makes one)
  const code = codeOf(loopSrc());
  assert.equal((code.match(/(?<![\w$.])createFrameState\s*\(/g) || []).length, 1, 'one call of createFrameState');
  assert.match(code, /\bconst\s+fstate\s*=\s*createFrameState\s*\(\s*\)/, 'fstate is that record');
  assert.doesNotMatch(code, /(?<![\w$.])fstate\s*=\s*\{/, 'no literal of fstate');
});
