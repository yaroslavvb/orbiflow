// What the pane drew (src/pane-report.js), set against the lines it took the place of in src/disc.js
// (test/legacy/disc-cut.mjs, cut from git; their cut is checked in test/disc-uhp-collar.test.js): the painters' lane
// P1, docs/reports/refactor/design/spec-painters.md, section 3.
// Step 4: the record a disc begins with is the thirteen lets' first values, field for field, under DREW's names.
// Step 5, THE TWIN: blurInfoOf and lodStateOf, with disc.js's lines around their calls, against D.blurInfo's and
// D.lodState's old lines, over the six paths a picture is drawn by (and an empty one, and one no painter has), the
// record's fields at and about each number the lines compare them with, and chain-gl's answers (its canvas shown or
// not, a blurInfo with every field the lines read at and about their numbers, or none): every value the same
// (Object.is, field by field), the same object answered where one is, and the same questions of chain-gl, of what
// D.blurInfo answers and of the folding pass's answer, in order. A spoiled copy of the module must be told by it.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DREW, createDrew, blurInfoOf, blurInfoUnder, lodStateOf } from '../src/pane-report.js';
import { hasUnblurredPatternMarks } from '../src/ghost-model.js';
import { drewAtFirst, blurInfoOld, lodStateOld } from './legacy/disc-cut.mjs';
import { sameValue, show } from '../tools/lib/plan-proof.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULE = path.join(ROOT, 'src', 'pane-report.js');

test('a disc\'s record begins as the thirteen lets began, field for field, and each disc\'s counts are its own', () => {
  const a = createDrew(), b = createDrew(), old = drewAtFirst();
  assert.deepEqual(Object.keys(a), [...DREW], 'the record\'s fields, in DREW\'s order');
  assert.deepEqual(Object.keys(old).sort(), [...DREW].sort(), 'the legacy\'s names are DREW\'s');
  assert.ok(sameValue(a, old), `the first values: ${show(a)} | ${show(old)}`);
  for (const k of ['markStats', 'commaStats']) assert.notEqual(a[k], b[k], `${k}: two discs share one`);
  assert.notEqual(a.markStats.n, b.markStats.n);
  assert.notEqual(a.commaStats.sizes, b.commaStats.sizes);
  assert.ok(Object.isFrozen(DREW));
});

// ---------------------------------------------------------------------------------------------------- the twin

/** A value watched: each field read of it is written in `log`, by its name (`who.field`). */
const watch = (v, who, log) => (v && typeof v === 'object' ? new Proxy(v, { get(t, k, r) { log.push(`${who}.${String(k)}`); return Reflect.get(t, k, r); } }) : v);

/** chain-gl as the pane asks it for blurInfo: absent, or its canvas shown or not, with an answer or none. */
function chainOf(kind, answer, log) {
  if (kind === 'none') return null;
  if (kind === 'bare') return {};
  const c = { isActive: () => { log.push('chain.isActive'); return kind === 'shown'; } };
  if (answer !== 'missing') c.blurInfo = () => { log.push('chain.blurInfo'); return answer; };
  return watch(c, 'chain', log);
}

/** Every value of every field D.blurInfo's lines read, at and about the numbers D.lodState's compare them with. */
const BLURS = (() => {
  const out = [null, undefined];
  for (const drsScale of [undefined, NaN, 0, 0.03, 0.05, 0.1, 0.5, 0.984, 0.985, 1, 1.3]) {
    for (const ppt of [undefined, NaN, 0, 0.5, 1, 1.15, 1.151, 1.4285714, 3, 25]) {
      for (const atlasPpt of [undefined, 0, 0.5, 2]) {
        const b = { blurActive: true, blurTaps: 6, blurPasses: 2, drewCones: true, pxPerCss: 1.5 };
        if (drsScale !== undefined) b.drsScale = drsScale;
        if (ppt !== undefined) b.ppt = ppt;
        if (atlasPpt !== undefined) b.atlasPpt = atlasPpt;
        out.push(b);
      }
    }
  }
  return out;
})();
const PATHS = ['2d', '2d-blur', 'chain-gl', 'domain-gl', 'sphere-gl', 'reproj', '', undefined, 'other'];
const PAT_SCALES = [1, 0.985, 0.984, 0.5, 0, NaN];
const DRS_TIERS = [0, 1, 2.5, -1];
const LODS = [0.249, 0.25];

/** What a call gives, or how it fails: { value } or { error } (two errors are alike by their kind and their words). */
const outcome = (fn) => { try { return { value: fn() }; } catch (e) { return { error: `${e && e.constructor && e.constructor.name}: ${e && e.message}` }; } };

/** What the twin played, and the first difference; `info`/`state`: the new side's two answers, as disc.js asks them. */
function twin({ info = blurInfoOf, state = lodStateOf } = {}) {
  let cells = 0, first = null;
  const differ = (what, a, b) => { if (!first) first = `${what}: ${show(a)} | ${show(b)}`; };
  // D.blurInfo: the folding pass's answer or none, the globe's sharp marks, chain-gl in every way it may answer
  const domains = [null, { rendered: true, drsScale: 0.7, ppt: 1.3, drewCones: true }, { rendered: true, atlasPpt: 0.5 }];
  const answers = ['missing', null, BLURS[2], BLURS[200], { blurActive: false }];
  for (const domain of domains) for (const marks of [false, true, 0, 1]) for (const kind of ['none', 'bare', 'hidden', 'shown']) for (const answer of answers) {
    cells++;
    const lo = [], ln = [];
    const dO = watch(domain, 'domain', lo), dN = watch(domain, 'domain', ln);
    const chainO = chainOf(kind, answer, lo), chainGL = chainOf(kind, answer, ln);
    const o = outcome(() => blurInfoOld({ lastDomainInfo: dO, lastUnblurredMarks: marks, chainGL: chainO }));
    const drew = { ...createDrew(), domainInfo: dN, unblurredMarks: marks };
    const n = outcome(() => info(drew, chainGL));   // (disc.js: D.blurInfo = () => blurInfoOf(drew, chainGL))
    if (!sameValue(lo, ln)) differ(`blurInfo ${cells}: the questions`, lo, ln);
    if (!sameValue(o, n)) differ(`blurInfo ${cells}: the answer`, o, n);
    // (the same object answered where one was: the folding pass's, or chain-gl's own)
    const old = o.value, now = n.value;
    if (!sameValue([old === dO, old === answer], [now === dN, now === answer])) differ(`blurInfo ${cells}: which object`, [old === dO, old === answer], [now === dN, now === answer]);
  }
  // D.lodState: over the paths, the record's fields and what D.blurInfo answered
  for (const renderPath of PATHS) for (const patScale of PAT_SCALES) for (const drsTier of DRS_TIERS) for (const lod of LODS) for (const coarseCollar of [false, true]) {
    const drew = { ...createDrew(), renderPath, patScale, drsTier, lod, coarseCollar };
    for (const bi of BLURS) {
      cells++;
      const lo = [], ln = [];
      const old = outcome(() => lodStateOld({ blurInfo: () => { lo.push('D.blurInfo'); return watch(bi, 'bi', lo); }, lastRenderPath: renderPath, lastPatScale: patScale, lastDrsTier: drsTier, lastLod: lod, lastCoarseCollar: coarseCollar }));
      const D = { blurInfo: () => { ln.push('D.blurInfo'); return watch(bi, 'bi', ln); } };
      const now = outcome(() => state(D.blurInfo() || {}, drew));   // (disc.js: D.lodState = () => lodStateOf(D.blurInfo() || {}, drew))
      if (!sameValue(lo, ln)) differ(`lodState ${cells} (${show({ renderPath, patScale, drsTier, lod, coarseCollar, bi })}): the questions`, lo, ln);
      if (!sameValue(old, now)) differ(`lodState ${cells} (${show({ renderPath, patScale, drsTier, lod, coarseCollar, bi })}): the answer`, old, now);
      if (first) return { cells, first };
    }
  }
  return { cells, first };
}

test('the twin: blurInfoOf and lodStateOf, as disc.js asks them, answer and ask what D.blurInfo and D.lodState did, cell by cell', () => {
  const r = twin();
  assert.equal(r.first, null, r.first);
  assert.ok(r.cells > 380000, `${r.cells} cells`);
});

// ---------------------------------------------------------------------------------------------------- the twin seen to fail

// Of all 192 spoilings of the two answers (tools/lib/plan-proof.mjs spoilingsOf, played against the twin by a scratch
// probe when P1 step 5 was made), the twin tells 187. The five it cannot change nothing: `||` to `??` before the folding
// pass's answer (it is an object or null), and four in `scale`'s line, all under its outer Math.min(1, …), which the
// inner value never passes (`ppt > 1 ? 1 / ppt : 1` is at most 1): its own 1 as 2, `ppt > 1` as `ppt >= 1` or
// `ppt > 0`, and the arm's 1 as 2. A few of the 187, one of each kind of line, are kept here:
/** Spoilings of the two answers, one of each kind of line they hold: each must be told by the twin. */
export const SPOILED = Object.freeze([
  ['the folding pass\'s answer not first', 'const base = drew.domainInfo || (chainGL', 'const base = null || (chainGL'],
  ['chain-gl asked with its canvas hidden', 'chainGL && chainGL.isActive && chainGL.isActive() && chainGL.blurInfo ?', 'chainGL && chainGL.isActive && chainGL.blurInfo ?'],
  ['the shut shutter\'s scale', 'drewCones: false, drsScale: 1.0, pxPerCss: 0 }', 'drewCones: false, drsScale: 0.99, pxPerCss: 0 }'],
  ['the sharp marks not said', 'return drew.unblurredMarks ? { ...base, unblurredMarks: true } : base;', 'return base;'],
  ['an empty path not 2d', "const path = drew.renderPath || '2d';", "const path = drew.renderPath || '2d-blur';"],
  ['the pool\'s scale for the GL\'s paths', "if (path === '2d-blur' || path === '2d') {\n    drsScale", "if (path === '2d-blur' || path === 'chain-gl') {\n    drsScale"],
  ['the sphere\'s ppt by another floor', "if (path === 'sphere-gl' && Number.isFinite(bi.ppt) && bi.ppt > 0) {", "if (path === 'sphere-gl' && Number.isFinite(bi.ppt) && bi.ppt > 0.5) {"],
  ['the atlas\'s ppt taken as it is', 'ppt = +Math.max(1 / bi.atlasPpt, 1 / Math.max(0.1, drsScale)).toFixed(3);', 'ppt = +Math.max(bi.atlasPpt, 1 / Math.max(0.1, drsScale)).toFixed(3);'],
  ['the stretch\'s onset', "const domainStretched = path === 'domain-gl' && ppt > 1.15;", "const domainStretched = path === 'domain-gl' && ppt >= 1.15;"],
  ['a speed hint for the folding pass', "const drsActive = drsScale < 0.985 || (path !== 'domain-gl' && (drew.drsTier > 0 || drew.lod >= 0.25));", "const drsActive = drsScale < 0.985 || (drew.drsTier > 0 || drew.lod >= 0.25);"],
  ['the coarse collar\'s onset', "const coarseCollar = drew.coarseCollar || (path !== 'domain-gl' && drew.lod >= 0.25);", "const coarseCollar = drew.coarseCollar || (path !== 'domain-gl' && drew.lod > 0.25);"],
  ['the tier not made whole', 'drsTier: drew.drsTier | 0,', 'drsTier: drew.drsTier,'],
  ['the causes in another order', "if (coarseCollar) causes.push('coarse-collar');", "if (coarseCollar) causes.unshift('coarse-collar');"],
]);

test('the twin tells a spoiled copy of each kind of line of the two answers from the old lines', async () => {
  const text = fs.readFileSync(MODULE, 'utf8');
  for (const [what, from, to] of SPOILED) {
    assert.equal(text.split(from).length - 1, 1, `${what}: the text to spoil is not in src/pane-report.js once: ${from}`);
    const mod = await import(`data:text/javascript;base64,${Buffer.from(text.replace(from, to)).toString('base64')}`);
    const r = twin({ info: mod.blurInfoOf, state: mod.lodStateOf });
    assert.ok(r.first, `${what}: the twin did not tell it (${r.cells} cells)`);
  }
});

// (the Clocks on 632's Riemann's sphere, marks on: 14 moving pictures of 15 counted as severe ghosts under a drag, and all under a zoom)
test('under a view of copies with a shutter of its own the marks are exposed by that shutter, or by one of the pane\'s own', () => {
  const view = (taps, marked, steps = 1) => ({ shuttered: () => taps, exposedMarks: () => marked, shutterSteps: () => steps, shutterPasses: () => 1 }), shut = blurInfoOf(createDrew(), null);
  const ghosts = (b, path) => hasUnblurredPatternMarks({ blurActive: b.blurActive, renderPath: path, marksVisible: true, marksShown: { off: false, cones: 6, lines: 2, segs: 1, glides: 0 }, blurInfo: b });
  assert.equal(blurInfoUnder(view(0, false), shut, '2d'), shut, 'its shutter shut: the pane\'s own answer');
  for (const [what, marked, path, sharp] of [['a flat surface\'s ball, whose marks the pane exposed', false, '2d-blur', false], ['a ball, whose marks the view took through its shutter', true, '2d', false], ['marks that were not made yet', false, '2d', true]]) {
    const b = blurInfoUnder(view(98, marked, 2), shut, path);
    assert.deepEqual([b.blurActive, b.blurTaps, b.effectiveTaps, b.blurSteps, b.drewCones, b.marksInTex], [true, 98, 49, 2, !sharp, !sharp], what);
    assert.equal(ghosts(b, '2d-blur'), sharp, `${what}: ${sharp ? 'ghosts' : 'none'}`);
  }
  assert.equal(blurInfoUnder(view(98, true), { ...shut, unblurredMarks: true }, '2d-blur').unblurredMarks, true, 'what the pane says it left sharp is still said');
});
