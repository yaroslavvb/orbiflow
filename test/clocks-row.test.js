// clocks-row.test.js — the Clocks as a row of the pane's painters (src/clocks-view.js: clocksPainter, and each view's
// member painter({ setOn })): the painters' lane C, docs/reports/refactor/design/spec-painters.md, sections 2 and 3.
// Nothing calls the row yet; the lane P3 registers it in the place of page.js's block around the pane for the Clocks.
//
// THE CUT: test/legacy/clocks-row.mjs holds that block's lines as git has them at the lane's base (25ee6ed8), held to
// git block for block; and the block is the same text where the spec names it (791c7f8).
// THE TWIN: the row, made by a view's own member and asked as the pane is to ask it, against the block's lines run on
// the same stand-ins, cell by cell:
//   drew(b)   against the block's blurInfo, over the Clocks' answers (shuttered 0 and several, exposedMarks both ways,
//             shutterSteps 0, 1 and several, shutterPasses) and b of every kind the pane gives (its shut shutter,
//             chain-gl's answer, the folding pass's, the globe's sharp marks, none): the same answer (b itself where the
//             block gave b; else a record of the same keys in the same order, each value the same by Object.is), or the
//             same throw; the questions to the pane and to the Clocks alike, in order and count.
//   path(p)   against the block's renderPath, over the Clocks' answers and every word the pane keeps: the same word,
//             the Clocks asked alike. The pane's word comes in handed: the block asked the pane for it only where the
//             Clocks' shutter was off (D.renderPath reads a field of the record: src/disc.js).
//   caps, lend and draw   against the block's draw, with the head the pane is to run around the row (the lend taken
//             where caps() says on, the pane's draw, then the row's draw): the same answer, the same questions of the
//             Clocks, the page and the pane in order and count, `o` written alike (underPaint by what it does: the block
//             lent a wrapper of the Clocks' paintInto, the row lends the member itself), and the record `f` read for
//             `o` and #c2 only.
// A proof that cannot fail proves nothing: tools/plan-mutate.mjs spoils clocksPainter one sign at a time
//   node tools/plan-mutate.mjs src/clocks-view.js --test test/clocks-row.test.js --only 'clocksPainter:'
// and each spoiling must make this file fail (CHANGES_NOTHING lists none: every one does). A few, one of each kind of
// line, are kept below and told by the twin on every run.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import * as CV from '../src/clocks-view.js';
import { drawOld, blurInfoOld, renderPathOld, CUTS, BASE, AT_SPEC } from './legacy/clocks-row.mjs';
import { cutFaults, cutOf, repoOf, hasCommit, show } from '../tools/lib/plan-proof.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULE = path.join(ROOT, 'src', 'clocks-view.js');
const LEGACY = path.join(ROOT, 'test', 'legacy', 'clocks-row.mjs');
// (tools/plan-mutate.mjs runs this file in a scratch copy of the tree, with PLAN_PROOF_NO_GIT)
const REPO = process.env.PLAN_PROOF_NO_GIT ? '' : repoOf(LEGACY);

/** The spoilings of clocksPainter that change nothing (tools/plan-mutate.mjs reads this list): none. */
export const CHANGES_NOTHING = {};

// ---------------------------------------------------------------------------------------------------- the cut

test('the legacy file holds page.js\'s block around the pane for the Clocks as git has it at the lane\'s base, and the spec names the same text', (t) => {
  const r = cutFaults({ legacyText: fs.readFileSync(LEGACY, 'utf8'), levers: CUTS, base: BASE, repo: REPO });
  assert.deepEqual(r.faults, []);
  if (r.skipped) { t.skip(r.skipped); return; }
  assert.equal(r.compared, 4, 'a block was not set against git');
  if (!hasCommit(REPO, AT_SPEC.commit)) { t.skip(`git has no ${AT_SPEC.commit} here`); return; }
  assert.deepEqual(cutOf(REPO, AT_SPEC.commit, AT_SPEC.block), cutOf(REPO, BASE, AT_SPEC.atBase), `page.js's block at ${AT_SPEC.commit} (${AT_SPEC.block}) is not its text at ${BASE} (${AT_SPEC.atBase})`);
});

// ---------------------------------------------------------------------------------------------------- the stand-ins

/** A 2D context that takes every call: enough for a view to be made in Node (test/riemann-walk.test.js makes one so). */
const ctx2d = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
/** A view of a module's createClocksView with a canvas: the full view, its members its own. */
const viewOf = (mod) => mod.createClocksView({ canvas: { getContext: ctx2d } });

const THROWS = Symbol('throws');
/**
 * The cell the stand-ins answer from, and the log they write each question in ('clocks.shuttered', 'pane.blurInfo',
 * 'page.setOn', ...). One record, filled anew for each cell and each side: the stand-ins are made once, so that the
 * block and the row meet the very same functions (the lend's mesh is set against the Clocks' own by ===).
 */
const cell = { log: [] };
const ask = (who, key) => (...args) => {
  cell.log.push(`${who}${args.length ? ` ${args.map(label).join(' ')}` : ''}`);
  const v = cell[key];
  if (v === THROWS) throw new Error(`${who} throws`);
  return v;
};
/** The Clocks: each member the block or the row asks. */
const CLOCKS = {
  isOn: ask('clocks.isOn', 'on'),
  shuttered: ask('clocks.shuttered', 'taps'),
  exposedMarks: ask('clocks.exposedMarks', 'marked'),
  shutterSteps: ask('clocks.shutterSteps', 'steps'),
  shutterPasses: ask('clocks.shutterPasses', 'passes'),
  paintInto: ask('clocks.paintInto', 'into'),
  paintMesh: ask('clocks.paintMesh', 'mesh'),
  sync: (o) => { cell.log.push(`clocks.sync ${snap(o)}`); },
};
/** The page's word on the Clocks (page-copies.js, clocksSync): the row's setOn. */
const setOn = (...args) => { cell.log.push(`page.setOn${args.length ? ` ${args.length} arguments` : ''}`); };
/** The pane as the block finds it (its own draw, blurInfo and renderPath), made anew for each side: the block writes over its members. */
const paneOf = () => ({
  draw(o) {
    cell.log.push(`pane.draw ${snap(o)}`);
    // (the pane paints the Clocks' scrolls through what it was lent, as disc.js does: underPaint(ctx), and the mesh
    // handed to chain-gl's shutter, which calls it with its target)
    if (cell.paneInto && o && typeof o.underPaint === 'function') cell.log.push(`pane.into -> ${label(o.underPaint(G2D))}`);
    if (cell.paneMesh && o && typeof o.underMesh === 'function') cell.log.push(`pane.mesh -> ${label(o.underMesh(GL, 'target', 640, 480, false))}`);
    if (cell.paneThrows) throw new Error('pane.draw throws');
    return R;
  },
  blurInfo: ask('pane.blurInfo', 'b'),
  renderPath: ask('pane.renderPath', 'p'),
});
const C2 = { id: 'c2' }, OTHER_CV = { id: 'another canvas' }, G2D = { id: 'the pane\'s 2D context' }, GL = { id: 'gl' }, R = { id: 'the pane\'s answer' };
const PRESET_INTO = () => 'a painting lent before', PRESET_MESH = () => 'a mesh lent before';
const LABELS = new Map([[C2, 'c2'], [OTHER_CV, 'another canvas'], [G2D, 'g2d'], [GL, 'gl'], [R, 'R'], [PRESET_INTO, 'a painting lent before'], [PRESET_MESH, 'a mesh lent before'], [CLOCKS.paintMesh, 'clocks.paintMesh']]);
/** A value in the log: what is known by its name, a function by what it is (the Clocks' paintInto and the block's wrapper of it are both "a painting"). */
function label(v) {
  if (v === undefined) return '-';
  if (LABELS.has(v)) return LABELS.get(v);
  return typeof v === 'function' ? 'a painting' : show(v);
}
/** What the Clocks are told of `o` when they sync, and what the pane is handed: its fields the block and the row write. */
const snap = (o) => (o ? `kind=${label(o.kind)} under=${label(o.underPaint)} mesh=${label(o.underMesh)} overlay=${label(o.sphereOverlay)}` : `${o}`);

/** What a call gives, or how it fails ({ value } or { error }: two errors are alike by their kind and their words). */
const outcome = (fn) => { try { return { value: fn() }; } catch (e) { return { error: `${e && e.constructor && e.constructor.name}: ${e && e.message}` }; } };
/** The same answer: `handed` itself on both sides, or two records of one prototype with the same keys in the same order and each value the same (Object.is), or the same value, or the same throw. */
function sameAnswer(a, b, handed) {
  if (a.error || b.error) return a.error === b.error;
  const x = a.value, y = b.value;
  if ((x === handed) !== (y === handed)) return false;
  if (x === handed) return true;
  if (x === null || typeof x !== 'object' || y === null || typeof y !== 'object') return Object.is(x, y);
  if (x === y || Object.getPrototypeOf(x) !== Object.getPrototypeOf(y)) return x === y;
  const kx = Reflect.ownKeys(x), ky = Reflect.ownKeys(y);
  return kx.length === ky.length && kx.every((k, i) => k === ky[i] && Object.is(x[k], y[k]));
}
const showAnswer = (a) => (a.error ? `throws ${a.error}` : a.value && typeof a.value === 'object' ? `{ ${Reflect.ownKeys(a.value).map((k) => `${String(k)}: ${label(a.value[k])}`).join(', ')} }` : label(a.value));

// ---------------------------------------------------------------------------------------------------- the grid

// The Clocks' answers: shuttered() is the moments of their own shutter (shutter.moments(), or the ball's taps) or 0, and
// false from a view with no canvas; exposedMarks() a boolean, or a falsy word on the way to it; shutterSteps() 1 to 2
// (1 + its soft end), or the ball's steps, or 0; shutterPasses() the shutter's passes, 1 for the ball.
const TAPS = [0, false, undefined, null, NaN, 0.5, 1, 2, 6, 7, 12, 96];
const MARKED = [true, false, 0, 1, undefined];
const STEPS = [0, undefined, NaN, 1, 1.25, 1.5, 2, 3, 7];
const PASSES = [0, 1, 2, 3, undefined];
// What the pane's own blurInfo gives (src/pane-report.js blurInfoOf): its shut shutter; chain-gl's answer (and one with
// every field the Clocks' answer writes already in it); the folding pass's; each marked where the globe's marks were
// drawn sharp; nothing (chain-gl may answer so); and a record that is no plain one (a field read through a getter,
// which writes in the log when read; a symbol; a field of its own that is not listed; one of its prototype's).
const SHUT = { blurActive: false, blurTaps: 0, blurPasses: 0, drewCones: false, drsScale: 1.0, pxPerCss: 0 };
const CHAIN = { blurActive: true, blurTaps: 6, blurPasses: 2, drewCones: true, drsScale: 0.7, pxPerCss: 1.5, ppt: 1.3 };
const ODD = (() => {
  const o = Object.create({ inherited: 'of its prototype' });
  Object.defineProperty(o, 'unlisted', { value: 'not enumerable', enumerable: false });
  Object.defineProperty(o, 'read', { get() { cell.log.push('b.read'); return 'read through a getter'; }, enumerable: true });
  o[Symbol.for('clocks-row')] = 'a symbol\'s';
  o.blurTaps = 3;
  return o;
})();
const BS = [
  SHUT, { ...SHUT, unblurredMarks: true }, CHAIN, { ...CHAIN, unblurredMarks: true },
  { blurActive: true, blurTaps: 24, effectiveTaps: 12, blurPasses: 3, blurSteps: 2, marksInTex: true, drewCones: true, drsScale: 0.5, pxPerCss: 2 },
  { rendered: true, drsScale: 0.7, ppt: 1.3, drewCones: true }, { rendered: true, atlasPpt: 0.5 }, { rendered: true, atlasPpt: 0.5, unblurredMarks: true },
  {}, null, undefined, ODD,
];
// The words the pane keeps for the painter of its last picture (src/pane-report.js DREW, renderPath), and three it never keeps.
const PS = ['2d', '2d-blur', 'chain-gl', 'domain-gl', 'sphere-gl', 'reproj', '', undefined, 'other'];

/** One side of a cell: its answer and its log. */
function side(fill, run) {
  for (const k of Object.keys(cell)) delete cell[k];
  Object.assign(cell, fill, { log: [] });
  const r = outcome(run);
  return { r, log: cell.log };
}

/** The row of a module as the pane is to have it: made by a view's own member, the view's members the stand-ins. */
function rowOf(mod) {
  const view = viewOf(mod);
  Object.assign(view, CLOCKS);
  return view.painter({ setOn });
}

/** drew(b) against the block's blurInfo: { cells, first } (first: the first difference, or null). */
function twinDrew(mod) {
  const row = rowOf(mod);
  let cells = 0, first = null;
  const differ = (what, a, b) => { if (!first) first = `${what}: ${a} | ${b}`; };
  const one = (fill) => {
    cells++;
    const old = side(fill, () => blurInfoOld({ disc: paneOf(), clocksView: CLOCKS }));
    // (the pane is to fold the row into its own blurInfo: D.blurInfo = () => row.drew(<its own answer>))
    const now = side(fill, () => { const pane = paneOf(); return row.drew(pane.blurInfo()); });
    const at = () => show({ ...fill, b: fill.b === ODD ? 'ODD' : fill.b });
    if (!sameAnswer(old.r, now.r, fill.b)) differ(`drew ${cells} ${at()}: the answer`, showAnswer(old.r), showAnswer(now.r));
    if (old.log.join('\n') !== now.log.join('\n')) differ(`drew ${cells} ${at()}: the questions`, old.log.join(', '), now.log.join(', '));
  };
  for (const taps of TAPS) for (const marked of MARKED) for (const steps of STEPS) for (const passes of PASSES) for (const b of BS) {
    one({ taps, marked, steps, passes, b });
    if (first) return { cells, first };
  }
  // a question that throws, at each place in turn: the same throw, after the same questions
  for (const thrower of ['b', 'taps', 'marked', 'steps', 'passes']) for (const taps of [0, 6]) {
    one({ taps, marked: true, steps: 2, passes: 2, b: CHAIN, [thrower]: THROWS });
    if (first) return { cells, first };
  }
  return { cells, first };
}

/** path(p) against the block's renderPath: { cells, first }. */
function twinPath(mod) {
  const row = rowOf(mod);
  let cells = 0, first = null;
  const differ = (what, a, b) => { if (!first) first = `${what}: ${a} | ${b}`; };
  const clocksOnly = (log) => log.filter((q) => q.startsWith('clocks.')).join(', ');
  for (const taps of [...TAPS, THROWS]) for (const p of PS) {
    cells++;
    const fill = { taps, p };
    const old = side(fill, () => renderPathOld({ disc: paneOf(), clocksView: CLOCKS }));
    // (the pane is to fold the row into its own renderPath: D.renderPath = () => row.path(<its own word>))
    const now = side(fill, () => { const pane = paneOf(); return row.path(pane.renderPath()); });
    const at = show(fill);
    if (!sameAnswer(old.r, now.r, p)) differ(`path ${cells} ${at}: the answer`, showAnswer(old.r), showAnswer(now.r));
    if (clocksOnly(old.log) !== clocksOnly(now.log)) differ(`path ${cells} ${at}: the questions to the Clocks`, clocksOnly(old.log), clocksOnly(now.log));
    // (the pane's own word: the block asked it after the Clocks, and only where their shutter was off; the row is handed it)
    const asked = old.log.filter((q) => q === 'pane.renderPath').length, shut = taps !== THROWS && !!taps;
    if (taps !== THROWS && asked !== (shut ? 0 : 1)) differ(`path ${cells} ${at}: the block asked the pane`, asked, shut ? 0 : 1);
    if (first) return { cells, first };
  }
  return { cells, first };
}

/** caps, lend and draw against the block's draw, with the head the pane is to run around the row: { cells, first }. */
function twinDraw(mod) {
  const row = rowOf(mod);
  let cells = 0, first = null;
  const differ = (what, a, b) => { if (!first) first = `${what}: ${a} | ${b}`; };
  const PLAN = Object.freeze({ world: 'plane', tries: Object.freeze([]), last: '2d', under: 'clocks' }), DREW = Object.freeze({});
  const KINDS = ['S', 'H', 'E', 'B', undefined], MARKS = [true, false, undefined, 0, 'x'];
  const NAMES = [undefined, null, [], [null, ''], [0, 'a'], ['a']];
  const templates = [undefined, null];
  for (const kind of KINDS) for (const marks of MARKS) for (const names of NAMES) for (const under of [false, true]) for (const kept of [false, true]) {
    const t = {};
    if (kind !== undefined) t.kind = kind;
    if (marks !== undefined) t.marks = marks;
    if (names !== undefined) t.names = names;
    // (a painting lent before, by Draw's block or to the first of two draws, and an overlay given to the first)
    if (under) { t.underPaint = PRESET_INTO; t.underMesh = PRESET_MESH; }
    if (kept) t.sphereOverlay = OTHER_CV;
    templates.push(t);
  }
  const copy = (t) => (t && typeof t === 'object' ? { ...t } : t);
  for (const tpl of templates) for (const on of [false, true]) for (const paneInto of [false, true]) for (const paneMesh of [false, true]) for (const paneThrows of [false, true]) {
    cells++;
    const fill = { on, into: 'scrolls painted', mesh: true, paneInto, paneMesh, paneThrows };
    const oOld = copy(tpl), oNew = copy(tpl);
    const dollar = [];
    const old = side(fill, () => drawOld({ disc: paneOf(), clocksView: CLOCKS, clocksSync: setOn, $: (id) => { dollar.push(id); return id === 'c2' ? C2 : null; }, o: oOld }));
    // the head the pane is to run around the row (spec-painters.md, section 3, P2 step 4): the record filled for the
    // draw, the lend taken where caps() says on, the pane's draw, then the row's, whatever caps() said
    const reads = [];
    const record = { o: oNew, c2: C2, G: null, lod: 0, under: null };
    const f = new Proxy(record, {
      get(t, k) { reads.push(String(k)); return t[k]; },
      set(t, k) { throw new TypeError(`the row wrote f.${String(k)}`); },
    });
    let drewAs;
    const now = side(fill, () => {
      const pane = paneOf(), o = oNew;
      if (o && row.caps()) { o.underPaint = row.lend.into; o.underMesh = row.lend.mesh; }
      const r = pane.draw(o);
      drewAs = row.draw(PLAN, f, DREW);
      return r;
    });
    const at = `${show(tpl)} ${show(fill)}`;
    if (!sameAnswer(old.r, now.r, R)) differ(`draw ${cells} ${at}: the answer`, showAnswer(old.r), showAnswer(now.r));
    if (old.log.join('\n') !== now.log.join('\n')) differ(`draw ${cells} ${at}: the questions`, old.log.join(', '), now.log.join(', '));
    if (!old.r.error && drewAs !== true) differ(`draw ${cells} ${at}: the row's draw answered`, true, drewAs);
    // what the block asked of the page for #c2, against what the row read of the record
    const overlaid = !!(oOld && oOld.sphereOverlay === C2 && !(tpl && tpl.sphereOverlay === C2));
    if (dollar.join() !== (overlaid ? 'c2' : '')) differ(`draw ${cells} ${at}: the block asked $ for`, dollar.join() || '-', overlaid ? 'c2' : '-');
    if (!old.r.error && reads.join() !== (overlaid ? 'o,c2' : 'o')) differ(`draw ${cells} ${at}: the row read of f`, overlaid ? 'o,c2' : 'o', reads.join() || '-');
    // `o` as each left it: the same fields in the same order, each the same (underPaint, where the Clocks lent it, by what it does)
    if (oOld && typeof oOld === 'object') {
      const ko = Reflect.ownKeys(oOld), kn = Reflect.ownKeys(oNew);
      if (ko.join() !== kn.join()) differ(`draw ${cells} ${at}: the fields of o`, ko.join(), kn.join());
      for (const k of ko) {
        if (k === 'underPaint' && oOld.underPaint !== PRESET_INTO && typeof oOld.underPaint === 'function') {
          const a = side({ into: 'scrolls painted' }, () => oOld.underPaint(G2D)), b = side({ into: 'scrolls painted' }, () => oNew.underPaint(G2D));
          if (!sameAnswer(a.r, b.r, undefined) || a.log.join() !== b.log.join()) differ(`draw ${cells} ${at}: what o.underPaint does`, `${showAnswer(a.r)} ${a.log}`, `${showAnswer(b.r)} ${b.log}`);
        } else if (!Object.is(oOld[k], oNew[k])) differ(`draw ${cells} ${at}: o.${String(k)}`, label(oOld[k]), label(oNew[k]));
      }
    } else if (!Object.is(oOld, oNew)) differ(`draw ${cells} ${at}: o`, label(oOld), label(oNew));
    if (first) return { cells, first };
  }
  return { cells, first };
}

/** The row's shape, as the spec gives it: the first fault, or null. */
function shapeFault(mod) {
  const view = viewOf(mod), row = view.painter({ setOn });
  const keys = ['name', 'path', 'layer', 'caps', 'draw', 'drew', 'warm', 'release', 'lend'];
  if (Object.keys(row).join() !== keys.join()) return `the row's members: ${Object.keys(row).join()}`;
  if (row.name !== 'clocks') return `its name ${show(row.name)}`;
  if (row.layer !== 'under') return `its layer ${show(row.layer)}`;
  for (const k of ['path', 'caps', 'draw', 'drew']) if (typeof row[k] !== 'function') return `${k} is no function`;
  if (row.warm !== null || row.release !== null) return `warm ${show(row.warm)}, release ${show(row.release)}`;
  if (Object.keys(row.lend).join() !== 'into,mesh' || row.lend.into !== view.paintInto || row.lend.mesh !== view.paintMesh) return 'the lend is not the view\'s paintInto and paintMesh';
  return null;
}

/** Every twin and the shape: the first fault, or null; and how many cells. */
function allOf(mod) {
  const s = shapeFault(mod);
  if (s) return { cells: 0, first: `the shape: ${s}` };
  let cells = 0;
  for (const twin of [twinDrew, twinPath, twinDraw]) {
    const r = twin(mod);
    cells += r.cells;
    if (r.first) return { cells, first: r.first };
  }
  return { cells, first: null };
}

// ---------------------------------------------------------------------------------------------------- the row

test('a view\'s painter is the spec\'s clocks row, made of that view\'s own members, each asked when the row asks it', () => {
  assert.equal(shapeFault(CV), null);
  const said = [];
  const view = viewOf(CV), row = view.painter({ setOn: () => said.push('setOn') });
  // (the view as it stands: off, with no shutter of its own: it lends nothing and leaves the pane's answers as they are)
  const b = { blurActive: false };
  assert.equal(row.caps(), false);
  assert.equal(row.drew(b), b);
  assert.equal(row.path('chain-gl'), 'chain-gl');
  // (a member is looked up on the view when the row asks it, as page.js asks clocksView.<member> each time)
  view.shuttered = () => 6;
  assert.equal(row.path('chain-gl'), '2d-blur');
  // (the row's draw tells the page, then syncs the view; and it answers true, the part done)
  assert.equal(row.draw(null, { o: { kind: 'H' }, c2: C2 }, null), true);
  assert.deepEqual(said, ['setOn']);
  // (two rows of one view are two records)
  assert.notEqual(view.painter({ setOn }), row);
  assert.equal(typeof CV.clocksPainter, 'function');
});

test('a view made with no canvas has the row too: off, lending nothing, leaving the pane\'s answers as they are', () => {
  const said = [];
  const none = CV.createClocksView({}), row = none.painter({ setOn: () => said.push('setOn') });
  assert.deepEqual(Object.keys(row), ['name', 'path', 'layer', 'caps', 'draw', 'drew', 'warm', 'release', 'lend']);
  assert.equal(row.name, 'clocks');
  assert.equal(row.caps(), false);
  assert.equal(row.lend.into, none.paintInto);
  assert.equal(row.lend.mesh, undefined);
  for (const b of BS.filter((x) => x !== ODD)) assert.equal(row.drew(b), b);
  for (const p of PS) assert.equal(row.path(p), p);
  const o = { kind: 'S', underPaint: PRESET_INTO, marks: true };
  assert.equal(row.draw(null, { o, c2: C2 }, null), true);
  assert.equal(o.sphereOverlay, C2, 'a painting lent by another print still has the sphere\'s marks laid open, as the block did');
  assert.deepEqual(said, ['setOn']);
});

// ---------------------------------------------------------------------------------------------------- the twin

test('the twin: drew(b) answers and asks what the block\'s blurInfo did, cell by cell', () => {
  const r = twinDrew(CV);
  assert.equal(r.first, null, r.first);
  assert.ok(r.cells > 30000, `${r.cells} cells`);
});

test('the twin: path(p) answers what the block\'s renderPath did, and asks the Clocks alike', () => {
  const r = twinPath(CV);
  assert.equal(r.first, null, r.first);
  assert.equal(r.cells, (TAPS.length + 1) * PS.length);
});

test('the twin: caps, lend and draw, under the pane\'s head, do what the block\'s draw did, cell by cell', () => {
  const r = twinDraw(CV);
  assert.equal(r.first, null, r.first);
  assert.ok(r.cells > 9000, `${r.cells} cells`);
});

// ---------------------------------------------------------------------------------------------------- the twin seen to fail

// Of the 22 spoilings tools/plan-mutate.mjs makes of clocksPainter, every one fails this file (the lane's run is in its
// report). A few made by hand, one of each kind of line and of what the twin compares, are kept here: each must be told.
/** Spoilings of clocksPainter: [what, the text, what it becomes]. */
export const SPOILED = Object.freeze([
  ['another word for the Clocks\' shutter', "path: (p) => (clocksView.shuttered() ? '2d-blur' : p),", "path: (p) => (clocksView.shuttered() ? '2d' : p),"],
  ['the layer', "layer: 'under',", "layer: 'c2',"],
  ['always on', 'caps: () => clocksView.isOn(),', 'caps: () => true,'],
  ['the lend\'s painting the mesh', 'lend: { into: clocksView.paintInto, mesh: clocksView.paintMesh },', 'lend: { into: clocksView.paintMesh, mesh: clocksView.paintMesh },'],
  ['the overlay with no painting lent', "if (o?.kind === 'S' && o.underPaint && (o.marks || o.names?.some(Boolean))) o.sphereOverlay = f.c2;", "if (o?.kind === 'S' && (o.marks || o.names?.some(Boolean))) o.sphereOverlay = f.c2;"],
  ['the page told after the sync', 'setOn(); clocksView.sync(o);', 'clocksView.sync(o); setOn();'],
  ['the pane\'s answer copied where the shutter is off', 'if (!taps) return b;', 'if (!taps) return { ...b };'],
  ['the passes asked before the marks', 'const marked = clocksView.exposedMarks();', 'const passes = clocksView.shutterPasses(), marked = clocksView.exposedMarks();'],
  ['the steps counted from 0', 'const steps = clocksView.shutterSteps() || 1;', 'const steps = clocksView.shutterSteps() || 0;'],
  ['the two last fields the other way round', 'marksInTex: marked, drewCones: marked };', 'drewCones: marked, marksInTex: marked };'],
]);

/** A module of the text spoiled, its imports taken from this tree's src/ (a data: URL resolves no relative name). */
async function spoiledModule(text) {
  const src = pathToFileURL(path.join(ROOT, 'src')).href;
  const abs = text.replace(/(from\s+')\.\//g, `$1${src}/`);
  return import(`data:text/javascript;base64,${Buffer.from(abs).toString('base64')}`);
}

test('the twin tells a spoiled copy of each kind of line of the row from the block', async (t) => {
  // (in tools/plan-mutate.mjs's runs the module is spoiled already, by the tool: its verdict is the measure there)
  if (process.env.PLAN_PROOF_NO_GIT) { t.skip('tools/plan-mutate.mjs is spoiling the module: its own run is the measure'); return; }
  const text = fs.readFileSync(MODULE, 'utf8');
  assert.equal(allOf(await spoiledModule(text)).first, null, 'the unspoiled text, loaded as the spoiled copies are, is told from nothing');
  for (const [what, from, to] of SPOILED) {
    assert.equal(text.split(from).length - 1, 1, `${what}: the text to spoil is not in src/clocks-view.js once: ${from}`);
    const r = allOf(await spoiledModule(text.replace(from, to)));
    assert.ok(r.first, `${what}: the twin did not tell it (${r.cells} cells)`);
    t.diagnostic(`${what}: told by ${r.first.slice(0, 220)}`);
  }
});
