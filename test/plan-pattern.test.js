// The plan of a frame of the Pattern pane (src/plan-pattern.js), set against the conditions it was made from.
//
// Until Sun 13 Dec 2026 draw2 (src/page-loop.js) chose the painter, the scene, what is laid over and what is warmed by
// some forty conditions of its own, between its builds and its draws. They moved into the plan that day (his words:
// "The 706 places to decide how to draw frame is too much. It needs to be centralized"), and no frame was to change
// by it. Here is the proof, and what it does not prove is said at the foot of this comment.
//
//   legacy()        is the body of draw2 as it stood on main before the move (791c7f8; the same text at df5c945 and at
//                   7c72383), plus the generator options from d8944238, without the retired rosette strip's pan,
//                   and with the wallpaper Weave atlas on Riemann's sphere (n-1213-094926) and the Quotient's and the
//                   Pants' painter (one condition of strandsOnly, 1b17372c to c1575114), and with the radius toward which
//                   the painters let their picture go (built.rFade, n-1222-125955: in a radial view it is no more the
//                   radius of the walk, built.rBase). And since his note of Tue 22 Dec 2026, 12:10 (n-1222-121046, "the
//                   Riemann sphere doesn't go all the way to infinity"), with the folding painter for all of a flat
//                   surface's whole plane, Riemann's sphere and the projective disc: a slider's way, those two prints and
//                   the disc's Weave (askFolding, strandsOnly), and the marks over a fluid's canvas, which then want no
//                   scene (marksFolded). And since 24 Dec 2026 with a ball's marks made ahead at rest over a fluid too, and
//                   for each zoom that comes to rest, not by halves of it (warmKeyS; n-1223-125114). And since 25 Dec 2026
//                   with the marks laid over the folded picture on the disc and on Klein's chart too, wherever the painter
//                   says so (marksLaid, marksOverUhp: domain-gl.js, marksOf; Hub #570), and with its picture of the cell
//                   with them and the one without, and their list, made ahead at rest (both). And since 27 Dec 2026 with how
//                   far out a scene would go told where none is walked: by the rim the folding painter comes to the picture
//                   that the strands' has there (sceneR; chain-gl-rim.js); and with the painters told by what a sharp picture
//                   of the view is told apart (pictureKey): in a flick they read the two before it too (chain-gl-kept.js;
//                   QUEUE.md, item 52). And since 28 Dec 2026 with what is chosen shown on a ball: with the marks off those
//                   of the chosen features are drawn all the same (marksS, omitS), as on the other surfaces, and a chosen
//                   mirror or cross-cap tells its lines, there and on the plane (linesOfChosen).
//                   The lines ending in `// ~` tell the test what the old conditions came to, and change nothing.
//   planned()       and the functions after it are draw2 and its steps as src/ has them (COPIES, below, says in which
//                   file), pasted the same way: what a frame gathers, the stages it asks in their order, the answers it
//                   has for the plan's questions, what it then builds and draws.
//   legacyStage()   and plannedStage() are the same two for the stage 'pattern.render', from its reading of the clock
//                   to the end of that branch: may draw2 be left out of a frame of the fluid's, and what follows.
// Both sides run on the fakes of this file, which answer from one combination of what the page can be in (X): the
// model, the print, the charts, what is chosen, what the hand does, what the painters say they can do, what is in hand
// from the frames before. A run is compared with the other in three things, each entry for entry and in order:
//   what was decided  every named condition of the old code against the plan's field of that name, and against the
//                     name the plan gives the outcome (painter, scene, overlay, commas, ...);
//   what was done     every call to a builder and to a painter with ALL it was handed (one number for the whole of a
//                     painter's options, down to what the fakes are made of), the anchor, the collar, the timers and
//                     what each does when it comes, and what the frame left behind in the page's own state;
//   what was asked    every call to a getter of the page, to the pane, to the fluid, to Play and to the clock. A
//                     question asked where it was not, or left out, or asked in another order, fails here.
// The whole product of the inputs cannot be walked (they are about a hundred). So each stage's own inputs are walked
// whole, behind a path that leads to the stage, and a random walk goes over all of them at once. A count of what each
// walk reached is kept, and a walk that reached nothing of what it is for fails; and at the end every named condition
// must have been seen both true and false, and every outcome the plan names with each of its names.
//
// HOW THIS FILE WAS MADE, AND HOW IT IS KEPT. A generator pasted the four bodies into a template (Sun 13 Dec 2026). The
// generator and the old page-loop.js are not in the repository: this file stands on its own, and its first test holds
// the copies to their sources. planned(), its steps and plannedStage() must be, line for line, what src/ has today;
// legacy() and legacyStage() must have the fingerprint of the old text (sha1 of their lines without the `// ~` ones:
// `git show 791c7f8:src/page-loop.js`, the body of draw2 two spaces to the left, the stage's lines six). So:
//   - a change of draw2 that changes nothing a frame is drawn by (the refactor's next steps) is made in its copy too,
//     which is the source two spaces to the left plus the lines that end in `// ~`. The first test says where the two
//     part. The walks then prove the new draw2 as they proved this one;
//   - a change that means to change what a frame is drawn by fails here, as it should. Make it in legacy() too, with
//     the new fingerprint, in the same commit, and say so there: legacy() is from then on the record of what was meant,
//     and the walks hold everything else to it.
//
// Then the plan is spoiled on purpose, one condition at a time, and each spoiling must be found: a check that cannot
// fail proves nothing. (Beside the fourteen spoilings this file makes of itself, its builder made some twelve hundred
// of the plan and of draw2 in scratch copies of the tree, by rule and by hand, and widened the walks until every one
// that changes what a frame does was found: the commit that brought this file says how many, and which changed
// nothing.) And the real draw2, as src/page-draw2.js has it today, is run on real surfaces against the same legacy (the
// last test but one): the fakes stand for draw2's imports and neighbours, and there they are the real ones.
//
// WHAT IS NOT PROVEN HERE. That the fakes answer as the page does: a combination is any mix of answers, most of which
// the page can never be in, and both sides are held to agree on all of them. That disc.js draws what it is told: this
// stops at what draw2 hands it (the golden frames go on from there: tools/golden-frames.mjs). And ten predicates are
// read once a frame now, where draw2 read each up to ten times and sometimes not at all (fluidy, strandy, figured,
// woven, marksOn, isFrieze, isRosette, isMotif, activeEuclidChart and the flags): they are plain reads of the print's
// name, of the model, of the page's settings and of the flags' table (marksOn reads the fluid's domain for the Jets:
// a plain read too), and their calls are not counted here. Every other call is.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import * as plan from '../src/plan-pattern.js';
import { createPageLoop } from '../src/page-loop.js';
import { createPageAnswers } from '../src/page-answers.js';
import { decode, encode as encodeModel } from '../src/model.js';
import { loop } from '../src/loop.js';
import { setFlags } from '../src/flags.js';
import { keyOf, areaOfState as areaOfStateReal } from '../src/tree.js';
import { psuMaxTravel as psuMaxTravelReal } from '../src/vendor/motion/motion-60hz.js';
import { psuI, psuInv } from '../src/vendor/psu.js';
import { geoWorker as geoWorkerReal } from '../src/geo-worker-client.js';
import { MOTIFS, isMotif as isMotifReal } from '../src/motifs.js';
import { isFlow, usesScrollLayout as usesScrollLayoutReal } from '../src/print-kinds.js';
import { CELL_PRINTS } from '../src/prints.js';
import { NO_INK, isRingOrder } from '../src/marks.js';
import { startsOf } from '../src/page-scene.js';
import { linesOfChosen, mirrorCorners, ordersOf, ordersWith } from '../src/scene-by-feature.js';
import { allBut } from '../src/gen-omit.js';
import { untilRest } from '../src/page-lod.js';
import { isSheetChart } from '../src/sphere-chart.js';
import { pageOf, withPage } from './support/page-of.js';

// PLAN_PATTERN_DEEP=1: every walk at its full width and six million combinations at random, for a machine with minutes to spare
const DEEP = process.env.PLAN_PATTERN_DEEP === '1';

// ════════════════════════════════════ the world both sides run in ════════════════════════════════════════════════
let X = null;                      // the combination in hand
let PHASE = 0;                     // 0 before the frame's picture is drawn, 1 after it, 2 in the warming's timer, 3 in the rest's
let FULL = true;                   // false where the real draw2 runs: only what can be seen of it from outside is kept
let VALS = [], N = 0, NAMES = null;   // what a run decided and did, in order (NAMES: only when a difference is being told)
let QS = [], QN = 0;               // what it asked, in order
let TNOW = 1000, TIMER_ID = 0, LAST = null;      // (LAST: the record the plan last gave: the stage does not name all of its own)
const TIMERS = [];                 // the timers a frame set: { id, fn, ms, off }
const COVER = Object.create(null);     // how often a walk came to each thing worth coming to (counted on the old side: the new one agrees, or the walk has failed)
let COUNTING = false;
const seen = (what) => { if (COUNTING) COVER[what] = (COVER[what] || 0) + 1; };

const put = (name, v) => { VALS[N] = v; if (NAMES) NAMES[N] = name; N++; };
const eff = put;                                         // something done
const full = (name, v) => { if (FULL) put(name, v); };   // ... that only this file's fakes can see (the real draw2 calls an import there)
const hear = (q) => { QS[QN++] = q; };
const hearFull = (q) => { if (FULL) QS[QN++] = q; };
const GROUPS = {
  base: ['fluidOn', 'effectiveStrands', 'outlineStrands', 'wantCollar', 'key', 'sliding', 'fastCollar', 'world', 'painter', 'nonFluidDraw'],
  collar: ['builtCollars', 'source'],
  sphere: ['useSphereGL', 'skipViewScene', 'painter', 'scene', 'commas', 'weave', 'kagome', 'named'],
  sphereRest: ['restS'],
  phase: ['movingOverlay', 'rest'],
  painter: ['isWallpaper', 'askFolding', 'domainGLSupported', 'isDomainGLCrisp', 'ringsAtRest', 'ticksAtRest', 'allowFiguredRest', 'symPainted', 'onePainter', 'zoomStretchedDom', 'cellTooLarge', 'strandsOnly', 'steadyVoronoi', 'useDomainGLNow', 'painter', 'marksFolded', 'marksLaid'],
  reproject: ['pureRot', 'fastDragAlt', 'zoomAlt', 'slowOrTouchReproj', 'reproject', 'why', 'painter'],
  lines: ['useOnlyLines'],
  scene: ['needMarkUnitsNow', 'marksOverUhp', 'needSceneForMore', 'needOverlayScene', 'marksAlone', 'skippedSceneForDomain', 'simpleMovingScrolls', 'carryNames', 'scene', 'overlay', 'useOnlyLines'],
  draw: ['weaving', 'bare', 'needMarkUnits', 'captureSharp', 'fullOverlay', 'commas'],
  load: ['jsEma'],
  warm: ['folding', 'marksAhead'],
  skip: ['restNow', 'canSkipFluidDraw2'],
};
// Of every named condition: was it seen true, and false, and as something else (a name, a number)? Counted on the old side.
const CENSUS = Object.fromEntries(Object.entries(GROUPS).map(([g, names]) => [g, names.map(() => 0)]));
// ... and of every outcome the plan names: each of its names, seen.
const NAMED = {
  'base.world': ['bad', 'sphere', 'plane'], 'base.painter': ['bad', null], 'collar.source': ['kept', 'worker', 'walk'],
  'sphere.painter': ['sphere-gl', 'sphere-2d'], 'sphere.scene': ['none', 'full'], 'painter.painter': ['folding', 'strands'],
  'reproject.why': ['turn', 'fast-drag', 'zoom', null], 'reproject.painter': ['reproject', null],
  'scene.scene': ['none', 'marks-only', 'only-lines', 'full'], 'scene.overlay': ['none', 'marks', 'more'], 'draw.commas': ['none', 'fixed', 'fitted'],
};
const NAMES_SEEN = Object.fromEntries(Object.entries(GROUPS).map(([g, names]) => [g, names.map((name) => (NAMED[`${g}.${name}`] ? new Set() : null))]));
function note(group, ...vals) {
  if (!FULL) return;
  const names = GROUPS[group];
  if (vals.length !== names.length) throw new Error(`note('${group}') has ${vals.length} values for ${names.length} names`);
  for (let i = 0; i < vals.length; i++) put(NAMES ? `${group}.${names[i]}` : '', vals[i]);
  if (COUNTING) { const c = CENSUS[group], seenNames = NAMES_SEEN[group]; for (let i = 0; i < vals.length; i++) { c[i] |= vals[i] === true ? 1 : vals[i] === false ? 2 : 4; if (seenNames[i]) seenNames[i].add(vals[i]); } }
  if (group === 'painter') seen('painter:' + vals[14]);
  else if (group === 'scene') seen('scene:' + vals[8]);
  else if (group === 'draw') seen('commas:' + vals[5]);
  else if (group === 'reproject') seen('reproject:' + vals[5]);
  else if (group === 'base') seen('world:' + vals[7]);
  else if (group === 'collar') seen('collar:' + vals[1]);
  else if (group === 'sphere') seen(vals[2] + ':' + vals[3]);
  else if (group === 'skip') seen(vals[1] ? 'draw2 left out' : 'draw2 not left out');
}

// One number for all of a thing that was handed over: a painter's options, a builder's arguments. Two things that are
// made alike, of the same fakes in the same order, have the same number; and where they differ, almost surely another.
const STR_H = new Map(), F64 = new Float64Array(1), U32 = new Uint32Array(F64.buffer);
const strH = (str) => { let h = STR_H.get(str); if (h === undefined) { h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); STR_H.set(str, h); } return h; };
function digest(v, h = 2166136261) {
  if (v === null) return Math.imul(h ^ 1, 16777619);
  switch (typeof v) {
    case 'undefined': return Math.imul(h ^ 2, 16777619);
    case 'boolean': return Math.imul(h ^ (v ? 3 : 4), 16777619);
    case 'number': F64[0] = v; return Math.imul(Math.imul(h ^ U32[0], 16777619) ^ U32[1], 16777619);
    case 'string': return Math.imul(h ^ strH(v), 16777619);
    case 'function': return Math.imul(h ^ 5, 16777619);
    default: break;
  }
  if (Array.isArray(v) || ArrayBuffer.isView(v)) { h = Math.imul(h ^ (6 + v.length), 16777619); for (let i = 0; i < v.length; i++) h = digest(v[i], h); return h; }
  if (v instanceof Set) { h = Math.imul(h ^ (7 + v.size), 16777619); for (const e of v) h = digest(e, h); return h; }
  h = Math.imul(h ^ 8, 16777619);
  for (const k in v) { h = Math.imul(h ^ strH(k), 16777619); h = digest(v[k], h); }
  return h;
}
/** All of what was handed over, for the fakes alone to see: one entry, or (when a difference is being told) one for each of its parts. */
function all(name, o) {
  if (!FULL) return;
  if (NAMES && o && typeof o === 'object' && !Array.isArray(o)) { for (const k in o) put(`${name}.${k} (all of it)`, digest(o[k])); return; }
  put(NAMES ? `${name} (all of it)` : '', digest(o));
}

// ── plain things the two bodies name ──
const NAME_REST = 180;
const NOOP_GPU = () => {};
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1], I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const CORNER_SIZE = 1;
const EMPTY_COMMAS = { polys: [], frames: [], size: [], usesRims: [] };
const TILER_SYNC_COSH = Math.cosh(0.12);
const BOX = { width: 800, height: 600, left: 0, top: 0 };
const window = { get devicePixelRatio() { return X.dpr; } };
const density = () => Math.min(2, window.devicePixelRatio || 1);   // (browser.js's, of this window)
const perf = { startSpan() {}, endSpan() {}, setCount(name, n) { full('perf.setCount.' + name, n); }, addCount(name, n) { full('perf.addCount.' + name, n); } };
const spanDiscDraw = undefined, spanCollars = undefined, spanScene = undefined, spanWeave = undefined;
const finishChainGl = () => {};
const times = {};
const protoStats = { blurPasses: 0, minScale: 1, _scaleSum: 0, _coneSum: 0, _frames: 0, avgScale: 1, avgCones: 0 };
const fstate = { zoomChanged: false, fastCollar: false, inLodStill: false, drewNonFluid2: false, drewPattern2: false, hadSlide: false, didMove: false, moved0: 7, preScene: null, motion: null };
const lodGov = { jsEma: 0, lod: 0, drsTier: 0 };
// (the stage calls draw2: here that is heard, with what it was handed. The two bodies only keep their key on it.)
const PRE_SCENE = { pre: true };
function draw2(preRaw = null, motion = null, allowOnlyLines = false) {
  hear('draw2'); eff('draw2.preRaw', preRaw === null ? 'none' : preRaw === PRE_SCENE ? 'the frame\'s' : 'another'); eff('draw2.motion', motion === X.motion); eff('draw2.onlyLines', allowOnlyLines);
  seen('draw2 called by the stage');
}
draw2.warmedKey = '';
const wv = { W: null, at: '', picked: null, pile: null };
const tilerSync = { model: null, epoch: 0, r: 4.2, cam: null };
const sceneCtrl = { sceneRadius: () => 4, sceneEnd: () => 4 };
let bareFluidRimKey = '', lastDrawnDark = true, sphereCanonCache = null, sphereViewSceneCache = null;
let markUnitsFor = '', markUnitsCached = null, lastFrameReproj = false, geoWorkerSeq = 0, inLodStill = false, restTimer = 0;
const isInLodStill = () => inLodStill;
// (what the last picture was, as page-loop.js keeps it now: the two of these that draw2 leaves)
const last = { set reproj(v) { lastFrameReproj = v; }, set dark(v) { lastDrawnDark = v; } };
// (and the Pattern is drawn for itself here, and for no figure of the Surface: page-loop.js)
const coat = { apart: '', px: null };
const invalidateBareFluidRimKey = () => { bareFluidRimKey = ''; };

// ── what stands for the page's own things ──
const GEO = { camEpoch: 0, cam: null }, OTHER_GEO = {};
// The features: one of each kind the two bodies tell apart, and (FEATS_RING) with an order that has its number in a ring.
// A crown's order is not counted, whatever it is; a port has none.
const featsWith = (cornerOrder) => {
  const f = [
    { kind: 'cone', order: 2, name: 'A', color: '#111', key: 'f0', i: 0 },
    { kind: 'corner', order: cornerOrder, name: 'B', color: '#222', key: 'f1', i: 1 },
    { kind: 'crown', order: 12, name: 'C', color: '#333', key: 'f2', i: 2, corners: [0] },
    { kind: 'port', name: 'D', color: '#444', key: 'f3', i: 3 },
  ];
  f.some = (is) => { hear('feats.some'); return Array.prototype.some.call(f, is); };          // (asked of the features: is an order 10 or more)
  return f;
};
const FEATS_PLAIN = featsWith(3), FEATS_RING = featsWith(12);
assert.ok(!isRingOrder(3) && isRingOrder(12), 'an order of 3 has no ring, one of 12 has');
const FEAT_AT = { get: (key) => FEATS_PLAIN[Number(String(key).slice(1))] || FEATS_PLAIN[0], has: () => true };
const POLY = [[0, 0]], UNDER = [[1, 1]];
const SC0 = { kind: 'H', cones: [{ f: 0, p: [0, 0, 1] }], lines: [], tag: 'before' };
const SC1 = { kind: 'H', cones: [{ f: 0, p: [0, 0, 1] }, { f: 0, p: [0.3, 0, Math.hypot(1, 0.3)] }], lines: [], tag: 'built' };
const SC2 = { kind: 'H', cones: [{ f: 0, p: [0, 0, 1] }, { f: 0, p: [0.3, 0, Math.hypot(1, 0.3)] }, { f: 0, p: [0, 0.4, Math.hypot(1, 0.4)] }], lines: [], tag: 'built again' };
const FRAMES = [ID];
const FIXED = { polys: [POLY], frames: [ID], size: [1], usesRims: [false], under: [UNDER] };
const OLD_COLLAR = [1, 2, 3], COLLAR = [1, 2], WORKER_COLLAR = [1, 2, 3, 4];
const UNITS0 = [0.08], WOVEN = [{}], THETA = [0];
let CUR_SC = SC0, CUR_COLLAR = OLD_COLLAR;

const phased = (a, b, c) => (PHASE === 0 ? a : PHASE === 1 ? b : c);
const keyCase = (k) => (k === 0 ? 'chain|' + X.encKey : k === 1 ? 'outlines|' + X.encKey : k === 2 ? X.print + '|' + X.encKey : 'another');
const anchorKeyNow = () => `${X.encKey}|${X.print}|${X.chart}|${X.dark ? 1 : 0}|${X.marks ? 1 : 0}|${BOX.width}|${BOX.height}|${Math.min(2, X.dpr || 1)}`;

// the page's getters (each call is heard)
const getModel = () => { hear('getModel'); return PHASE === 2 && !X.model3 ? null : X.m; };
const getFeats = () => { hear('getFeats'); return X.ringOrders ? FEATS_RING : FEATS_PLAIN; };
const getFeatAt = () => { hear('getFeatAt'); return FEAT_AT; };
const getPrint = () => { hear('getPrint'); return X.printObj; };
const getSel = () => { hear('getSel'); return X.sel; };
const getActive = () => { hear('getActive'); return X.active; };
const getPv = () => { hear('getPv'); return X.preview; };
const getProbe = () => { hear('getProbe'); return X.probe; };
const getMoves = () => { hear('getMoves'); return 7; };
const getMovedAt = () => { hear('getMovedAt'); return 1000 - X.sinceMoved; };
const getSlideUntil = () => { hear('getSlideUntil'); return X.slideUntil; };
const getPendingSlide = () => { hear('getPendingSlide'); return X.pendingSlide; };
const getGlide = () => { hear('getGlide'); return PHASE === 2 ? X.glide3 : X.glide; };
const getChartKind = () => { hear('getChartKind'); return X.chartKind; };
const getSphereChart = () => { hear('getSphereChart'); return 'globe'; };
const RIEMANN_VIEW = { riemann: true };
const getUhpAngle = () => { hear('getUhpAngle'); return 0.25; };
const getRiemannView = () => { hear('getRiemannView'); return RIEMANN_VIEW; };
const getPatZoom = () => { hear('getPatZoom'); return X.zoom; };
const isDecomposing = () => { hear('isDecomposing'); return X.decomposing; };
const getTimes = () => { hear('getTimes'); return times; };
const ensureGeoFresh = () => { hear('ensureGeoFresh'); };
const setScStale = (v) => { hear('setScStale'); eff('setScStale', v); };
const setSc = (v) => { hear('setSc'); eff('setSc', v.cones.length === 0 ? 'an empty scene' : FULL ? v.cones.length : 'a scene'); CUR_SC = v; };
const getSc = () => { hear('getSc'); return CUR_SC; };
const getCollarFor = () => { hear('getCollarFor'); return keyCase(X.collarForCase); };
const getCollarFast = () => { hear('getCollarFast'); return X.collarFast; };
const setCollar = (v) => { hear('setCollar'); eff('setCollar', v.length); CUR_COLLAR = v; };
const setCollarFor = (k) => { hear('setCollarFor'); eff('setCollarFor', k); };
const setCollarFast = (v) => { hear('setCollarFast'); eff('setCollarFast', v); };
const getCollar = () => { hear('getCollar'); return CUR_COLLAR; };
const getSharpAnchor = () => { hear('getSharpAnchor'); return X.hasAnchor ? ANCHOR : null; };
const setSharpAnchor = (a) => {
  hear('setSharpAnchor');
  eff('anchor.kept', a !== null);
  if (a) { seen('anchor kept'); eff('anchor.key', a.key); eff('anchor.geo', a.geo === X.m.geo); eff('anchor.moves', a.moves); eff('anchor.zoom', a.zoom); eff('anchor.Rpx', a.Rpx); eff('anchor.fullDisc', a.fullDisc); eff('anchor.reused', a.reused); eff('anchor.accH', a.accH.join()); }
};
const getTagsSeeded = () => { hear('getTagsSeeded'); return X.tagsSeeded; };
const setTagsSeeded = (v) => { hear('setTagsSeeded'); eff('setTagsSeeded', v); };
const carvedSide = (c) => { hear('carvedSide'); return c === 'carves' || c === 3 ? [1] : []; };          // (what a cut carves off: the cut 'carves', and the active cut 3)
const figureTheta = () => { hear('figureTheta'); return THETA; };
const getCutInkCached = () => { hear('getCutInkCached'); return '#0f766e'; };
const isFeat = (e) => { hear('isFeat'); return e.f !== undefined; };
const styleOf = () => { hear('styleOf'); return 'commas'; };
const ensureCommas = () => { hear('ensureCommas'); };
const clearProbe = () => { hear('clearProbe'); };
const setProbe = (v) => { assert.equal(v, null); clearProbe(); };     // (the page's record: the probe is only ever let go here)
const shown2 = () => { hear('shown2'); return X.shown2; };
let isInSight = true;                                    // (the Pattern, and not only painted for the Surface that wears it: "what is made ahead", below)
const isPaneSeen = () => isInSight;
const hint = (id, moved) => { hear('hint'); eff('hint', id + ' ' + moved); seen('a probe answered'); };
const movedInSight = (before, cones) => `${before} ${cones.length}`;
const isDark = () => { hear('isDark'); return X.dark; };
const activeChart = () => { hear('activeChart'); return X.chart; };
const setDirty2 = (v) => { hear('setDirty2'); eff('setDirty2', v); };
// (the page's records, as draw2 reads and writes them now: each field through the getter or the setter above, so that
// both bodies are heard asking the same things)
const page = pageOf({
  getModel, getFeats, getFeatAt, getPrint, getSel, getActive, getPv, getProbe, setProbe, getMoves, getMovedAt, getSlideUntil, getPendingSlide, getGlide, getChartKind, getUhpAngle, getRiemannView,
  isDecomposing, setScStale, setSc, getSc, getCollarFor, getCollarFast, setCollar, setCollarFor, setCollarFast, getCollar, getSharpAnchor, setSharpAnchor, getTagsSeeded, setTagsSeeded,
  getCutInkCached, setDirty2,
});
const deps = { schedulePlayWarm: (ms) => { hear('schedulePlayWarm'); eff('playWarm', ms); seen('play warmed'); } };
const chainOf = (o = {}) => { hear('chainOf'); eff('chainOf', (o.fast ? 'fast ' : '') + (o.slider ? 'slider ' : '') + (o.outlines ? 'outlines' : '')); all('chainOf', o); return COLLAR; };
const weaveOf = (raw, lit) => { hear('weaveOf'); eff('weaveOf.lit', lit.size); eff('weaveOf.raw', raw === CUR_SC); all('weaveOf.lit', lit); return WOVEN; };
const buildSceneForCurrent = (preRaw = null, sliding = false, moving = false, allowOnlyLines = false, marksAlone = false) => {
  hear('buildSceneForCurrent');
  eff('build.preRaw', preRaw === null ? 'none' : preRaw === X.preRaw); eff('build.sliding', sliding); eff('build.moving', moving); eff('build.onlyLines', allowOnlyLines); eff('build.marksAlone', marksAlone);
  if (marksAlone === 'ahead') { seen('marks walked ahead'); return null; }
  const again = PHASE === 1;          // (after the frame's first draw: the folding painter did not draw, and the other one is given its scene)
  if (again) seen('drawn again, by the other painter');
  CUR_SC = again ? SC2 : SC1;
  return { raw: CUR_SC, frames: FRAMES, euclidCommas: (again ? X.builtFixed2 : X.builtFixed) ? FIXED : null, onlyLines: again ? X.builtOnlyLines2 : X.builtOnlyLines, rBase: X.rBase, rFade: X.rBase && X.rBase + 0.25 };
};

// (the cusps alone, for a picture of the folding painter: a list that the old draw2 did not ask for, since that painter had their marks: test/cusp-marks.test.js asks for it. No surface here has any)
const cusped = () => false, cuspsNow = () => [];

// the predicates read once a frame now (their calls are not counted: see the head of this file)
const fluidy = () => X.fluidy, strandy = () => X.strandy, figured = () => X.figured, woven = () => X.woven;
const marksOn = () => X.marks, isFrieze = () => X.frieze, isRosette = () => X.rosette, activeEuclidChart = () => X.euclidChart;
// The fake painter records callback presence in its options digest.
function onGeneratorDraw(drawn, exposed = false) {
  fstate.generatorDraw = drawn ? (exposed ? 'exposed' : 'sharp') : 'empty';
}
const isMotif = () => X.motif, usesScrollLayout = () => X.scrollLayout;
const euclidSubtype = (m0) => (X.rosette ? 'rosette' : X.frieze ? 'frieze' : m0.kind === 'E' ? 'wallpaper' : null);     // (euclid-chart.js, by the combination)
const flag = (name) => (name === 'domain.gl' ? X.flagDomainGL : name === 'sphere.gl' ? X.flagSphereGL : name === 'commas.glRest' ? X.flagCommasGlRest : name === 'slider.worker' ? X.flagSliderWorker : undefined);
const paneBridge = { get on() { return X.pane; } };

// the pane, the fluid, Play, the device
const DISC_CAN = {
  canUseDomainGL: (o) => { hear('disc.canUseDomainGL'); eff('folding asked of', o.kind + ' ' + o.chart + ' ' + o.collar.length + ' ' + o.marks + ' ' + o.fluid + ' ' + o.over); all('folding asked of', o); ASKED_OF = o; return X.folding; },
  isDomainGLCrisp: (o) => { hear('disc.isDomainGLCrisp'); eff('sharp asked of the same', o === ASKED_OF); return X.crisp; },
  isDomainGLCoarse: (o) => { hear('disc.isDomainGLCoarse'); eff('coarse asked of the same', o === ASKED_OF); return X.coarse; },
  laysMarks: (o) => { hear('disc.laysMarks'); eff('where the marks are asked of the same', o === ASKED_OF); return X.laid; },
  canReprojectGL: () => { hear('disc.canReprojectGL'); return PHASE ? X.canReproject2 : X.canReproject; },
  lodInfo: () => { hear('disc.lodInfo'); return LOD_INFO[X.lodInfo]; },
  warmSphereMarks: (o) => { hear('disc.warmSphereMarks'); eff('warmSphereMarks.kind', o.kind); eff('warmSphereMarks: what was drawn', o === DRAWN); seen('sphere marks warmed'); },
  prepareGLTargets: () => { hear('disc.prepareGLTargets'); },
  warmDomainGL: (o) => { hear('disc.warmDomainGL'); eff('warmDomainGL', String(o.useDomainGL) + ' ' + String(o.motion)); all('warmDomainGL', o); seen('folding painter warmed'); },
};
const LOD_INFO = [{ blurPasses: 0, drsScale: 1, patScale: 1 }, null, { blurPasses: 2, drsScale: 0.5, patScale: 0.75 }, { blurPasses: 0, drsScale: 0, patScale: undefined },
  { blurPasses: 1, drsScale: 0, patScale: 1.5 }, { blurPasses: 0, drsScale: 1.5, patScale: 0 }];     // (1: the pane has no such method; 4 and 5: a scale above one, which no pane gives)
let ASKED_OF = null, DRAWN = null;      // what the folding painter was asked about, and what a painter was last handed
// (newer than legacy(), and off in every combination here: a print painted on the torus, which has a chart of its own,
// and the deep zoom, which has a scale of its own: disc.deep. With both off the two bodies must agree.)
const chartOnDisc = () => activeChart(), turnOnDisc = (uhpAngle) => uhpAngle;
const disc = {
  kind: '', cellScale: 1,
  setChart: (c, angle) => { hear('disc.setChart'); eff('setChart', c + ' ' + angle); },
  setPeircePan: (pan) => { hear('disc.setPeircePan'); eff('setPeircePan: the surface\'s', pan === X.m.st.peircePan); },
  setEuclidSubtype: (sub0) => { hear('disc.setEuclidSubtype'); eff('setEuclidSubtype', sub0); },
  setRiemannView: (v) => { hear('disc.setRiemannView'); eff('setRiemannView: the page\'s', v === RIEMANN_VIEW); },
  rect: () => { hear('disc.rect'); return BOX; },
  moving: () => { hear('disc.moving'); return phased(X.moving, X.moving2, X.moving3); },
  holding: () => { hear('disc.holding'); return X.holding; },
  fading: () => { hear('disc.fading'); return PHASE ? X.fading2 : X.fading; },
  chainGL: () => { hear('disc.chainGL'); return PHASE ? X.glDrew : X.chainGL; },
  canCarryNames: () => { hear('disc.canCarryNames'); return X.canCarryNames; },
  Rpx: () => { hear('disc.Rpx'); return PHASE ? X.rpx : 1; },

  draw: (o) => { hear('disc.draw'); noteDraw(o); DRAWN = o; PHASE = 1; },
  reprojectGL: (o) => { hear('disc.reprojectGL'); eff('reproject', o.chart + ' ' + o.zoom + ' ' + (o.motion === X.motion)); all('reproject', o); seen(X.reprojectOk ? 'shown again' : 'could not be shown again'); return X.reprojectOk; },
  get canUseDomainGL() { return X.hasFolding ? DISC_CAN.canUseDomainGL : undefined; },
  get isDomainGLCrisp() { return X.hasCrisp ? DISC_CAN.isDomainGLCrisp : undefined; },
  get isDomainGLCoarse() { return X.hasCoarse ? DISC_CAN.isDomainGLCoarse : undefined; },
  get laysMarks() { return DISC_CAN.laysMarks; },
  get canReprojectGL() { return X.hasReproject ? DISC_CAN.canReprojectGL : undefined; },
  get warmSphereMarks() { return X.canWarmMarks ? DISC_CAN.warmSphereMarks : undefined; },
  get prepareGLTargets() { return X.canPrepare ? DISC_CAN.prepareGLTargets : undefined; },
  prepareGL: () => { hear('disc.prepareGL'); },
  get warmDomainGL() { return DISC_CAN.warmDomainGL; },
  get lodInfo() { return X.lodInfo === 1 ? undefined : DISC_CAN.lodInfo; },
};
const DOMAIN = { domain: true };
const fluid = {
  hasDomain: () => { hear('fluid.hasDomain'); return X.fluidHasDomain; },
  setOverlayDirty: (v) => { hear('fluid.setOverlayDirty'); eff('fluid.setOverlayDirty', v); },
  domain: () => { hear('fluid.domain'); return DOMAIN; },
};
const playCtrl = {
  getPlay: () => { hear('playCtrl.getPlay'); return phased(X.play, X.play2, X.play3); },
  hasWarmLine: () => { hear('playCtrl.hasWarmLine'); return X.warmLine; },
};
const pageFidelity = { isMobileFidelityDevice: () => { hear('isMobileFidelityDevice'); return X.mobile; } };
const ANCHOR = {
  get key() { return X.anchorKeySame ? anchorKeyNow() : 'another view'; },
  get geo() { return X.anchorGeoSame ? X.m.geo : OTHER_GEO; },
  get moves() { return X.anchorMovesSame ? 7 : 8; },
  get fullDisc() { return X.anchorFullDisc; },
  get accH() { return X.anchorAcc; },
  get zoom() { return X.anchorZoom; },
  reused: 0,
};
const workerCollarCache = {
  get key() { return keyCase(X.workerKeyCase); },
  get fast() { return X.workerFast; },
  get collar() { return X.workerCollar ? WORKER_COLLAR : null; },
};
const geoWorker = { warmUp: () => { hear('geoWorker.warmUp'); }, submit: (job) => { hear('geoWorker.submit'); eff('submit', job.key + ' ' + job.wantRims + ' ' + job.wantDomain); all('submit', { ...job, m: null }); seen('sent to the worker'); } };

// the clock, and the timers
const clock = () => { hear('clock'); const t = TNOW; TNOW += X.tick; return t; };
const performance = { now: clock };
const setTimeoutFake = (fn, ms) => { hear('setTimeout'); eff('timer', ms); TIMERS.push({ id: ++TIMER_ID, fn, ms, off: false }); return TIMER_ID; };
const clearTimeoutFake = (id) => { for (const t of TIMERS) if (t.id === id) t.off = true; };
const setTimeout = setTimeoutFake, clearTimeout = clearTimeoutFake;
const request = () => {};
const later = () => { seen('later'); };

// what draw2 imports (the real draw2 calls the real ones: what only a fake can see is kept by `full`)
const encode = () => X.encKey;
const badDiagram = (st0) => { all('badDiagram', st0); return 'the bad diagram'; };
const isCardTaken = () => false;                             // (the card is at nothing here. What waits while it is: test/first-second.test.js)
const sceneSphere = (st0) => { all('sceneSphere', st0); return { canon: true }; };
const scene = (m0, n) => { full('scene walked', n); full('scene walked: of the model', m0 === X.m); return { kind: 'S', cones: [{ f: 0, p: [0, 0, 1] }], lines: [] }; };
const commasSphere = (st0, style) => { full('commasSphere', (st0 === X.m.st) + ' ' + style); return { commas: true }; };
const BANDS2 = { bands: [{ color: 'a', index: 0 }, { color: 'b', index: 1 }, { color: 'a', index: 2 }] };
const BANDS3 = { bands: [{ color: 'a', index: 0 }, { color: 'b', index: 1 }, { color: 'c', index: 2 }] };
const weave = (m0) => { full('weave: of the model', m0 === X.m); return X.bands3 ? BANDS3 : BANDS2; };
const ribOf = (m0) => { full('ribOf: of the model', m0 === X.m); return null; };
const usesRimsFor = (m0) => { full('usesRimsFor: of the model', m0 === X.m); return [false, false, false, false]; };
const rippleStep = (m0) => { full('rippleStep: of the model', m0 === X.m); return 0.5; };
const markUnits = (cones, n, hyperbolic) => { full('markUnits made', cones.length + ' ' + n + ' ' + hyperbolic); seen('mark units made'); return [0.05]; };
const fixedEuclidFigures = (st0, style) => { full('fixedEuclidFigures', (st0 === X.m.st) + ' ' + style); return FIXED; };
const serializeModel = () => null;
const psuMaxTravel = (gen, open) => { hearFull('psuMaxTravel'); full('psuMaxTravel', (gen === X.motion.X) + ' ' + open); return X.travelPx; };
const areaOfState = (st0) => { hearFull('areaOfState'); full('areaOfState: of the state', st0 === X.m.st); return X.cellArea; };
const fluidHasStructuralOverlay = () => { getModel(); hearFull('fluidHasStructuralOverlay'); return X.structuralOverlay; };
// what the plan is answered with: the page's own answers, given of the things above
const answers = createPageAnswers({ page, disc, fluid, playCtrl, pageFidelity, marksOn, fluidHasStructuralOverlay });
const { moving, holding, play, fading, canReproject, mobile } = answers;

// draw2's neighbours in page-loop.js, as they stand there (they did not move): what they ask of the page is heard too
function makeEmptyScene(kind) {
  seen('scene left out');
  return { kind, cones: [], lines: [], segs: [], glides: [], ideal: [], funnels: [], rims: [], rungs: [] };
}
function recordConesTiming(scNow, tStart) {
  const times = getTimes();
  times.scene = tStart === null ? 0 : performance.now() - tStart;
  times.cones = scNow.cones.length;
  perf.setCount('cones', scNow.cones.length);
}
function scheduleRestRedraw(delayMs, overlay = false) {
  clearTimeout(restTimer);
  restTimer = setTimeout(() => {
    restTimer = 0;
    // (since Fri 25 Dec 2026: only once it has rested. A hand slides the open tile with no picture that would set the timer anew)
    const now = performance.now();
    if (now - getMovedAt() < NAME_REST) { scheduleRestRedraw(untilRest(now, getMovedAt()), overlay); return; }
    setDirty2(true);
    if (overlay) fluid.setOverlayDirty(true);
    request();
  }, delayMs);
}
function finishRestTimer(restNow, tNow, fluidOn) {
  clearTimeout(restTimer); restTimer = 0;
  if (disc.fading()) { setDirty2(true); if (fluidOn) fluid.setOverlayDirty(true); request(); }
  else if (!restNow) scheduleRestRedraw(Math.max(16, NAME_REST - (tNow - getMovedAt())) + 8, fluidOn);
}
function noteTilerSceneBuilt(rVal) {
  full('tiler', 'note');
  const m = getModel();
  tilerSync.model = m || null;
  tilerSync.epoch = m && m.geo ? (m.geo.camEpoch || 0) : 0;
  tilerSync.cam = m && m.geo && m.geo.cam ? m.geo.cam.slice() : null;
  if (Number.isFinite(rVal) && rVal > 0) tilerSync.r = rVal;
}
function tilerNeedsSync() {
  const m = getModel();
  if (!m || m !== tilerSync.model || m.kind !== 'H' || m.st.elementary || !m.geo || !m._tiler) return false;
  if ((m.geo.camEpoch || 0) !== tilerSync.epoch) return true;
  if (!m.geo.cam) return false;
  const p = tilerSync.cam, c = m.geo.cam;
  if (!p) return true;
  return (p[8] * c[8] - p[6] * c[6] - p[7] * c[7]) > TILER_SYNC_COSH;
}
function scheduleTilerEpochSyncIfNeeded(chartNow) {
  full('tiler', 'sync');
  if (chartNow === 'uhp' || !tilerNeedsSync()) return;
  later('tiler.epochSync', () => {}, 2.0);
}

/** What a painter was handed, of all that draw2 decides. */
function noteDraw(o) {
  eff('draw.kind', o.kind);
  all('draw', o);
  if (o.kind === 'B') { seen('the bad diagram drawn'); return; }
  eff('draw.rest', o.rest); eff('draw.fluid', o.fluid); eff('draw.marks', o.marks); eff('draw.zoom', o.zoom);
  eff('draw.collar', o.collar.length); eff('draw.woven', o.woven); eff('draw.names', o.names[0]);
  eff('draw.motion', o.motion === null ? 'none' : o.motion === X.motion ? 'the hand\'s' : o.motion.keepTent === true && o.motion.open === X.motion.open ? 'the hand\'s, the tent kept' : 'another');
  if (o.kind === 'S') {
    eff('draw.scene', o.scene === null ? 'none' : FULL ? o.scene.cones.length : 'a scene'); eff('draw.commas', !!o.sphereCommas); eff('draw.weave', !!o.sphereWeave);
    eff('draw.chosen', o.sel.cones.size);
    return;
  }
  eff('draw.scene', o.scene.cones.length); eff('draw.chart', o.chart); eff('draw.weave', o.weave === null ? 0 : 1);
  eff('draw.levelGap', o.levelGap !== 0);
  eff('draw.commas', 'under' in o.commas ? 'figures' : 'none');
  full('draw.commas.under', 'under' in o.commas && o.commas.under !== null);
  full('draw.commas.bare', o.commas.polys.length ? o.commas.polys[0] === null : 'no figure');
  full('draw.commas.whose', o.commas === EMPTY_COMMAS ? 'none' : o.commas.frames === FIXED.frames ? 'fixed' : 'fitted');
  eff('draw.markUnit', o.markUnit === null ? 0 : 1); eff('draw.chosen', o.sel.cones.size + ' ' + o.sel.cuts.size); eff('draw.mark', o.mark === null ? 'none' : o.mark.size);
  eff('draw.preview', o.preview === null ? 'none' : o.preview === X.preview);
  eff('draw.carryNames', o.carryNames); eff('draw.over', o.over); eff('draw.lod', o.lod); eff('draw.drsTier', o.drsTier);
  eff('draw.fluidOverlaySkip', o.fluidOverlaySkip); eff('draw.sceneR', o.sceneR); eff('draw.captureSharp', o.captureSharp); eff('draw.useDomainGL', o.useDomainGL);
  eff('draw.print', o.print); eff('draw.model', o.model === X.m);
  seen(o.useDomainGL === true ? 'drawn, the folding painter told' : 'drawn, the other painter told');
  if (o.markUnit !== null && !X.marks && X.active === null) seen('mark units handed for what is chosen alone');
  if (o.colors.length > 4) seen('a corner of a mirror surface handed');
}

// The plan the new body asks: the real one, or one spoiled on purpose, or one that is watched.
let ask, planCanvas, planBase, planCollar, planSphere, planSphereRest, planSphereWarm, planPhase, planPainter, planReproject, planLines, planScene, planTiler, planDraw, planFallback, planRedraw, planAnchor, planLoad, planWarm, planWarmDue, planPlayWarm, planFluidSkip;
function usePlan(p) {
  ({ planCanvas, planBase, planCollar, planSphere, planSphereRest, planSphereWarm, planPhase, planPainter, planReproject, planLines, planScene, planTiler, planDraw, planFallback, planRedraw, planAnchor, planLoad, planWarm, planWarmDue, planPlayWarm, planFluidSkip } = p);
  ask = (steps, page) => (LAST = p.ask(steps, page));
}
usePlan(plan);

// ════════════════════════════════ draw2 as it stood at df5c945, and as it stands ═════════════════════════════════
function legacy(preRaw = null, motion = null, allowOnlyLines = false) {
  bareFluidRimKey = '';
  setScStale(false);
  ensureGeoFresh();
  const m = getModel();
  const feats = getFeats();
  const featAt = getFeatAt();
  const print = getPrint();
  const sel = getSel();
  const active = getActive();
  const pv = getPv();
  const probe = getProbe();
  const moves = getMoves();
  const movedAt = getMovedAt();
  const slideUntil = getSlideUntil();
  const pendingSlide = getPendingSlide();
  const glide = getGlide();
  const chartKind = getChartKind();
  const sphereChart = getSphereChart();
  const uhpAngle = getUhpAngle();
  const riemannView = getRiemannView();
  const patZoom = getPatZoom();
  const decomposing = isDecomposing();
  const times = getTimes();

  // Clocks and Scrolls share a canvas under the marks, as the fluid prints do.
  const scrollLayout = usesScrollLayout(print.kind);
  const fluidOn = (fluidy() && fluid.hasDomain()) || scrollLayout;
  const effectiveStrands = strandy() || (fluidy() && !fluidOn);
  const outlineStrands = !effectiveStrands && figured(print.kind) && !fluidOn && m.kind !== 'B';
  const wantCollar = effectiveStrands || outlineStrands;
  const encKey = encode(m), key = (fluidy() && !fluidOn ? 'chain' : outlineStrands ? 'outlines' : print.kind) + '|' + encKey, t0 = performance.now();
  const sliding = !inLodStill && t0 < slideUntil;
  // Only hyperbolic Voronoi uses the shorter neighbour search. Other
  // prints have no worker refinement, so keep the ordinary outlines.
  const fastCollar = effectiveStrands && sliding && m.kind === 'H' && (fluidy() || print.kind === 'chain');
  fstate.fastCollar = Boolean(fastCollar);
  fstate.inLodStill = Boolean(inLodStill);
  note('base', fluidOn, effectiveStrands, outlineStrands, wantCollar, key, sliding, fastCollar, m.kind === 'B' ? 'bad' : m.kind === 'S' ? 'sphere' : 'plane', m.kind === 'B' ? 'bad' : null, !fluidOn && !inLodStill); // ~
  if (m.kind === 'B') {
    disc.kind = 'B';
    const badSc = { kind: 'B', cones: [], lines: [] };
    setSc(badSc);
    perf.startSpan(spanDiscDraw);
    try {
      disc.draw({ kind: 'B', bad: badDiagram(m.st), scene: badSc, collar: [], colors: feats.map((x) => x.color), names: [], dark: isDark(), zoom: patZoom });
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    return;
  }
  const builtCollars = wantCollar && (key !== getCollarFor() || getCollarFast() !== fastCollar);
  note('collar', builtCollars, !builtCollars ? 'kept' : (!fastCollar && workerCollarCache.key === key && !workerCollarCache.fast && workerCollarCache.collar) ? 'worker' : 'walk'); // ~
  if (builtCollars) {
    perf.startSpan(spanCollars);
    try {
      if (!fastCollar && workerCollarCache.key === key && !workerCollarCache.fast && workerCollarCache.collar) {
        setCollar(workerCollarCache.collar);
        setCollarFor(key);
        setCollarFast(false);
        times.collars = performance.now() - t0;
      } else {
        setCollar(chainOf({ ...(fastCollar ? { fast: true, slider: true } : null), ...(outlineStrands ? { outlines: true } : null) }));
        setCollarFor(key);
        setCollarFast(fastCollar);
        times.collars = performance.now() - t0;
        if (fastCollar && flag('slider.worker')) {
          const starts = {};
          for (const x of feats) starts[x.key] = print.theta[x.i] || 0;
          geoWorker.warmUp();
          geoWorker.submit({ key, m: serializeModel(m), starts, wantRims: true, wantDomain: false, seq: ++geoWorkerSeq });
        }
      }
    } finally {
      perf.endSpan(spanCollars, NOOP_GPU);
    }
  } else times.collars = 0;
  if (!wantCollar) { setCollarFast(false); fstate.fastCollar = false; }
  const collar = getCollar();
  disc.kind = m.kind;
  const subE = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : null;
  if (subE && disc.setEuclidSubtype) disc.setEuclidSubtype(subE);
  disc.setChart(activeChart(), uhpAngle);
  lastDrawnDark = isDark();
  if (m.kind === 'E') {
    if (disc.setRiemannView) disc.setRiemannView(riemannView);
  }
  if (m.kind === 'S') {
    disc.setPeircePan(m.st.peircePan);
    const sKey = m.st.key || encode(m);
    if (!sphereCanonCache || sphereCanonCache.key !== sKey) {
      sphereCanonCache = {
        key: sKey,
        canonScene: sceneSphere({ ...m.st, view: I3.slice() }),
        commas: null,
        weave: null,
      };
    }
    const useSphereGL = !fluidOn && disc.chainGL() && flag('sphere.gl');
    const marksS = marksOn() || sel.length > 0;
    const skipViewScene = (useSphereGL || (fluidOn && !marksS && !decomposing)) && !!(motion || disc.moving() || glide || playCtrl.getPlay());
    note('sphere', useSphereGL, skipViewScene, useSphereGL ? 'sphere-gl' : 'sphere-2d', skipViewScene ? 'none' : 'full', !!(figured(print.kind) && !fluidOn), !!(woven() && !fluidOn), print.kind === 'kagome', decomposing); // ~
    const t1 = performance.now();
    let sc = getSc();
    if (skipViewScene) {
      setScStale(true);
      times.scene = 0;
    } else {
      const vS = m.st.view;
      const cv = sphereViewSceneCache && sphereViewSceneCache.view;
      const hitViewSc = !!(sphereViewSceneCache && sphereViewSceneCache.key === sKey && vS && cv && vS.every((v, i) => v === cv[i]));
      if (hitViewSc) {
        sc = sphereViewSceneCache.sc;
        setSc(sc);
        recordConesTiming(sc, null);
      } else {
        perf.startSpan(spanScene);
        try {
          sc = scene(m, 2);
          setSc(sc);
          sphereViewSceneCache = { key: sKey, view: vS ? vS.slice() : null, sc };
          recordConesTiming(sc, t1);
        } finally {
          perf.endSpan(spanScene, NOOP_GPU);
        }
      }
    }
    const t2 = performance.now();
    const cones = new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i)), selS = { cones, cuts: new Set(linesOfChosen(feats, cones)) }, omitS = !marksOn() && marksS ? { omit: allBut(selS) } : null;
    let sphereCommas = null;
    if (figured(print.kind) && !fluidOn) {
      if (!sphereCanonCache.commas || sphereCanonCache.commasStyle !== styleOf()) { sphereCanonCache.commas = commasSphere(m.st, styleOf()); sphereCanonCache.commasStyle = styleOf(); }
      sphereCommas = sphereCanonCache.commas;
    }
    let sphereWeave = null;
    if (woven() && !fluidOn) {
      if (!sphereCanonCache.weave) {
        perf.startSpan(spanWeave);
        try {
          sphereCanonCache.weave = weave(m);
        } finally {
          perf.endSpan(spanWeave, NOOP_GPU);
        }
      }
      sphereWeave = sphereCanonCache.weave;
    }
    if (sphereWeave) {
      wv.W = sphereWeave; wv.at = encKey; times.bands = (sphereWeave.bands || []).length;
      perf.setCount('bands', times.bands);
      if (print.kind === 'kagome') {
        const byCol = new Map();
        for (const b of sphereWeave.bands || []) {
          let g = byCol.get(b.color);
          if (!g) byCol.set(b.color, (g = { color: b.color, classes: [] }));
          g.classes.push({ key: 'S:' + b.index, k: b.index, len: 2 * Math.PI, drawn: 1, fade: 1 });
        }
        wv.picked = [...byCol.values()];
        const cols = wv.picked.map((g) => g.color);
        wv.pile = cols.map((c, i) => ({ color: c, over: cols.filter((_, j) => j !== i && (cols.length === 3 ? (i + 1) % 3 === j : j > i)) }));
      } else {
        wv.picked = null; wv.pile = null;
      }
    } else {
      wv.W = null; wv.picked = null; wv.pile = null;
    }
    const restS = !disc.moving() && !disc.holding() && !glide && !playCtrl.getPlay() && !pendingSlide && performance.now() - movedAt >= NAME_REST;
    note('sphereRest', restS); // ~
    const sphereDrawOpts = {
      kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: skipViewScene ? null : sc, sphereCanonScene: sphereCanonCache.canonScene,
      sphereView: m.st.view, sphereCommas, sphereWeave,
      woven: print.kind === 'kagome',
      collar: wantCollar ? collar : [],
      ribbon: ribOf(m),
      colors: feats.map((x) => x.color),
      orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)),
      sel: selS,
      names: feats.map((x) => (!decomposing ? null : x.name)),
      dark: isDark(), motion, rest: restS,
      fluid: fluidOn, marks: marksS, zoom: patZoom,
      ...(omitS ? { omitGen: omitS } : null),
      onGeneratorDraw: (fluidy() || scrollLayout) && marksOn() ? onGeneratorDraw : null,
    };
    perf.startSpan(spanDiscDraw);
    try {
      disc.draw(sphereDrawOpts);
    } finally {
      perf.endSpan(spanDiscDraw, finishChainGl);
    }
    if (!fluidOn && !inLodStill) fstate.drewNonFluid2 = true;
    const tEndS = performance.now();
    finishRestTimer(restS, tEndS, fluidOn);
    if (restS && (!fluidOn || isFlow(print.kind)) && marksS && disc.warmSphereMarks) {
      const box2S = disc.rect();
      const dprS = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
      // (each zoom that comes to rest: the painter says whether the marks' size has changed by it)
      const warmKeyS = `${encKey}|${print.kind}|${sphereChart}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}${omitS ? '|' + omitS.omit.key : ''}|${[...cones].join()}|${Math.round(box2S.width)}|${Math.round(box2S.height)}|${dprS}|${patZoom.toFixed(3)}`;
      if (draw2.warmedKey !== warmKeyS) {
        draw2.warmedKey = warmKeyS;
        setTimeout(() => {
          if (getModel() && draw2.warmedKey === warmKeyS && !disc.moving() && !getGlide() && !playCtrl.getPlay()) {
            try { if (disc.prepareGLTargets) disc.prepareGLTargets(); } catch { /* ignore */ }
            try { if (disc.warmSphereMarks) disc.warmSphereMarks(sphereDrawOpts); } catch { /* ignore */ }
          }
        }, 16);
      }
    }
    if (restS && !playCtrl.hasWarmLine()) deps.schedulePlayWarm(380);
    times.paint = tEndS - t2;
    return;
  }

  const t1 = performance.now();
  let raw, frames, euclidCommas = null, onlyLinesUsed = false, sceneR = 0;
  const nF = feats.length;
  const isMD = m.kind === 'H' && !!m.st.mirrorDouble;
  const extraCorners = m.kind === 'H' && !isMD ? m.st.corners || [] : [];
  const crownOf = (k) => feats.find((x) => x.kind === 'crown' && x.corners.includes(k));
  const movingOverlay = !!(motion || disc.moving() || disc.holding() || glide || playCtrl.getPlay() || fstate.zoomChanged);
  const rest = !disc.moving() && !disc.holding() && !glide && !playCtrl.getPlay() && !pendingSlide && t1 - movedAt >= NAME_REST;
  note('phase', movingOverlay, rest); // ~
  const box2 = disc.rect();
  const dpr2 = Math.min(2, window.devicePixelRatio || 1);
  const chartNow = activeChart();
  const anchorKey = `${encKey}|${print.kind}|${chartNow}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}|${Math.round(box2.width)}|${Math.round(box2.height)}|${dpr2}`;
  const isWallpaper = m.kind === 'E' && !isFrieze(m) && !isRosette(m);
  const domProbeOpts = (
    flag('domain.gl') &&
    disc.canUseDomainGL &&
    !inLodStill &&
    !fluidOn &&
    !paneBridge.on &&
    (!woven() || (isWallpaper && activeEuclidChart() !== 'plane' && (print.kind === 'weave' || (print.kind === 'kagome' && !m.euclid)))) &&
    !probe &&
    ((!sliding && !pendingSlide) || (isWallpaper && activeEuclidChart() !== 'plane')) &&
    (m.kind === 'H' || (isWallpaper && !(activeEuclidChart() === 'plane' && patZoom < 0.6)))
  ) ? {
    kind: m.kind,
    chart: chartNow,
    model: m,
    domain: fluid.domain ? fluid.domain() : null,
    marks: marksOn(),
    fluid: fluidOn,
    print: print.kind,
    over: paneBridge.on,
    sel: { cones: new Set(), cuts: new Set() },
    preview: null,
    names: null,
    collar: wantCollar ? collar : [],
    ...(m.kind === 'E' ? { riemannView, cellScale: disc.cellScale, euclidSubtype: 'wallpaper' } : null),
  } : null;
  const domainGLSupported = !!(domProbeOpts && disc.canUseDomainGL(domProbeOpts));
  const isDomainGLCrisp = !!(domainGLSupported && disc.isDomainGLCrisp && disc.isDomainGLCrisp(domProbeOpts));
  // (the number in the ring of an order of 10 or more, and the ticks across the waist of a surface with two ends:
  // the pane lays them over the picture at rest, and the folding painter has neither in its picture of one cell. So
  // the pane needs the list of their places, at every rest)
  const ringsAtRest = !!(rest && marksOn() && feats.some((x) => (x.kind === 'cone' || x.kind === 'corner') && isRingOrder(x.order)));
  const ticksAtRest = !!(rest && m.kind === 'H' && m.st && m.st.elementary && marksOn() && print.kind === 'chain');
  const allowFiguredRest = !(rest && figured(print.kind) && !flag('commas.glRest'));
  // (a colour symmetry, color-sym.js: the folding painter is the one that knows which triangle shows which
  // permutation of the inks. So it paints the pattern at every zoom and at rest too: where its picture of the
  // ground is stretched it is a little soft, and still in the right colours. Until Wed 9 Dec 2026 the other
  // painter took over there, and the colouring went out as the zoom came in.)
  const symPainted = !!(m.kind === 'H' && m.st && m.st.colorSym);
  // (the half-plane moves by the folding painter, whose bands and thin lines come out as wide there as in the still
  // picture, domain-gl.js, bakeField and bakeLines. A funnel's tint and the line at its edge are in no such field: they
  // swelled as a hand came down. Where a surface has one, the painter of the still picture draws the moving one too, in
  // every print: there are few copies to draw.)
  const onePainter = m.kind === 'H' && chartNow === 'uhp' && !symPainted && !!m.st && ((m.st.F || 0) > 0 || (m.st.halfFunnels || 0) > 0);
  const zoomStretchedDom = !isDomainGLCrisp && !symPainted && ((m.kind === 'H' && chartNow !== 'uhp') || (m.kind === 'E' && activeEuclidChart() === 'plane'));
  // ONE PAINTER FOR THE PICTURE AT REST AND IN MOTION: the two do not draw one thickness (a band is held to 11 px on
  // the screen by the one, and in the cell's own picture by the other), so wherever one took over from the other the
  // bands, the marks and the outlines changed. Until Sat 12 Dec 2026 the folding one drew every motion and the other
  // one the rest: with the scissors on (since Thu 10 Dec: 4 to 28 % of the picture changed as a hand came down and
  // again when it let go, and the chosen features lost their yellow line meanwhile), and with them off where an
  // order is 10 or more (5 to 10 %) and on the surfaces with two ends (1 %). Now the folding one draws both wherever
  // it is sharp enough for rest.
  // Except with the scissors on where there is a cut, seen or not yet: a slider makes a new surface at every step, too
  // fast for an atlas of its cell, so the other painter draws a slider's way, and with it the rest before and after
  // and every drag. It costs no more there (the copies are walked at each frame for their names), but for the prints
  // with figures on the few smallest mirror surfaces (*2223, 2*23 and their like), where it draws so many that the
  // folding one keeps them, in the charts where that one draws the rest too.
  // And except where the cell is so large that its picture is coarse at the cell's ends (domain-gl.js, farTexels): the
  // other painter draws such a surface always. It has few copies in the picture.
  const cellTooLarge = !!(domainGLSupported && m.kind === 'H' && !symPainted && disc.isDomainGLCoarse && disc.isDomainGLCoarse(domProbeOpts));
  const manyFigures = () => { const area = figured(print.kind) && chartNow !== 'uhp' ? areaOfState(m.st) : 0; return area > 0 && area < 1; };
  const strandsOnly = cellTooLarge || ((m.kind === 'H' || (m.kind === 'E' && !(isWallpaper && activeEuclidChart() !== 'plane'))) && (print.kind === 'quotient' || print.kind === 'pants')) || (decomposing && (m.kind === 'E'
    ? isWallpaper && activeEuclidChart() === 'plane'
    : m.kind === 'H' && !symPainted && !!m.st.cuts && Object.keys(m.st.cuts).length > 0 && !manyFigures()));
  // The Voronoi of the hyperbolic plane and of the flat one goes by one rule under Play, in its last exposure and at
  // rest (n-1208-141348: "3333's Voronoi animation pops when paused"). On the half-plane too the folding painter draws
  // it at rest and in motion where no mark is shown, with the bands as wide as the other painter has them (domain-gl.js,
  // bakeField). With the marks shown it draws the motion, the marks over it (marksOverUhp), and the other one the rest:
  // that one takes four times as long for a frame of a drag there.
  const steadyVoronoi = print.kind === 'chain' && (m.kind === 'H' || chartNow === 'plane');
  const useDomainGLNow = domainGLSupported && !strandsOnly && !onePainter && (symPainted || (steadyVoronoi
    ? isDomainGLCrisp || (chartNow === 'uhp' && (!marksOn() || !rest || movingOverlay))
    : (!rest && !zoomStretchedDom)
    || (movingOverlay && !zoomStretchedDom)
    || (allowFiguredRest && isDomainGLCrisp)
    || (m.kind === 'E' && activeEuclidChart() !== 'plane')
  ));
  const marksFolded = !!(isWallpaper && activeEuclidChart() !== 'plane' && fluidOn && marksOn() && flag('domain.gl') && disc.canUseDomainGL && !inLodStill && !paneBridge.on);
  const marksLaid = !!(useDomainGLNow && marksOn() && m.kind === 'H' && chartNow !== 'uhp' && disc.laysMarks(domProbeOpts));
  const sharpAnchor = getSharpAnchor();
  note('painter', isWallpaper, !!domProbeOpts, domainGLSupported, isDomainGLCrisp, ringsAtRest, ticksAtRest, allowFiguredRest, symPainted, onePainter, zoomStretchedDom, cellTooLarge, strandsOnly, steadyVoronoi, useDomainGLNow, useDomainGLNow ? 'folding' : 'strands', marksFolded, marksLaid); // ~
  // (since Tue 22 Dec 2026 every picture of what is laid tile by tile is drawn: "it's quite slow, but it's still showing up as
  // 60 fps", Sat 19 Dec, ∗842 in the Quotient on his iPad, where one in three was and two were the last one moved)
  if (
    print.kind !== 'quotient' && print.kind !== 'pants' &&
    !useDomainGLNow &&
    m.kind === 'H' &&
    (chartKind === 'disc' || chartKind === 'klein') &&
    !fluidOn &&
    !paneBridge.on &&
    !decomposing &&
    !sel.length &&
    active === null &&
    !pv &&
    !probe &&
    !rest &&
    !sliding &&
    !pendingSlide &&
    !inLodStill &&
    !disc.fading() &&
    !builtCollars &&
    sharpAnchor &&
    sharpAnchor.key === anchorKey &&
    sharpAnchor.geo === m.geo &&
    sharpAnchor.moves === moves &&
    sharpAnchor.fullDisc &&
    disc.canReprojectGL && disc.canReprojectGL()
  ) {
    const acc = sharpAnchor.accH;
    const dCum = 2 * Math.asinh(Math.hypot(acc[2], acc[3]));
    const zRatio = patZoom / Math.max(1e-6, sharpAnchor.zoom);
    const travelPx = motion && motion.open > 0 ? psuMaxTravel(motion.X, motion.open) * disc.Rpx() : 0;
    const isRotGen = !!(motion && motion.X && Math.abs(motion.X.k || 0) > 1e-4 && Math.hypot(motion.X.br || 0, motion.X.bi || 0) <= 0.25 * Math.abs(motion.X.k || 0));
    const pureRot = isRotGen && dCum <= 0.08 && Math.abs(zRatio - 1) < 1e-4 && travelPx >= 0.75;
    const slowOrTouchReproj = (lodGov && lodGov.jsEma > 4.5) || pageFidelity.isMobileFidelityDevice();
    const fastDragAlt = slowOrTouchReproj && !!motion && travelPx >= 1.5 && patZoom <= 1.05 && Math.abs(zRatio - 1) < 1e-4 && dCum <= 0.35 && sharpAnchor.reused < 2;
    const zoomAlt = fstate.zoomChanged && patZoom <= 1.15 && zRatio >= 0.85 && zRatio <= 1.18 && dCum <= 0.22 && sharpAnchor.reused < 1;
    note('reproject', pureRot, fastDragAlt, zoomAlt, slowOrTouchReproj, !!(pureRot || fastDragAlt || zoomAlt), pureRot ? 'turn' : fastDragAlt ? 'fast-drag' : zoomAlt ? 'zoom' : null, (pureRot || fastDragAlt || zoomAlt) ? 'reproject' : null); // ~
    if (pureRot || fastDragAlt || zoomAlt) {
      const reprojPsu = psuInv(acc);
      let ok = false;
      perf.startSpan(spanDiscDraw);
      try {
        ok = disc.reprojectGL({
          chart: chartKind,
          uhpAngle,
          dark: isDark(),
          // (a pinch that also drags has its own drag, as the drawn frames on either side of this one have)
          motion,
          zoom: patZoom,
          reprojPsu,
        });
      } finally {
        perf.endSpan(spanDiscDraw, finishChainGl);
      }
      if (ok) {
        sharpAnchor.reused++;
        setScStale(true);
        lastFrameReproj = true;
        times.scene = 0;
        times.weave = 0;
        times.paint = performance.now() - t1;
        perf.addCount('reprojFrames', 1);
        const liR = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
        protoStats.blurPasses += liR.blurPasses || 0;
        if (liR.blurPasses) perf.addCount('blurPasses', liR.blurPasses);
        if (!fluidOn && !inLodStill) fstate.drewNonFluid2 = true;
        scheduleRestRedraw(Math.max(16, NAME_REST - (performance.now() - movedAt)) + 8, false);
        return;
      }
    }
  }
  lastFrameReproj = false;
  const useOnlyLines = !!(
    allowOnlyLines &&
    !inLodStill &&
    fluidOn &&
    !marksOn() &&
    !sel.length &&
    active === null &&
    !pv &&
    !probe &&
    !disc.fading() &&
    !rest &&
    (!decomposing || getTagsSeeded())
  );
  note('lines', useOnlyLines); // ~
  const cones = new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i)), cuts = new Set(sel.filter((e) => !isFeat(e)).map((e) => e.c));
  const lines = new Set([...cuts, ...linesOfChosen(feats, cones)]);
  for (const c of cuts) for (const f of carvedSide(c)) cones.add(f);
  for (const x of feats) if (x.kind === 'crown' && cones.has(x.i)) for (const k of x.corners) cones.add(nF + k);
  const needMarkUnitsNow = marksOn() || cones.size > 0 || active !== null;
  // (the half-plane's marks are never in the folding painter's picture: they are drawn over it, from a scene of the
  // marks alone. Until Sat 12 Dec 2026 it moved without one, and the marks went as a hand came down and came back when
  // it let go.)
  const marksOverUhp = marksOn() && m.kind === 'H' && (chartNow === 'uhp' || marksLaid);
  const needSceneForMore = !!(decomposing || cones.size > 0 || cuts.size > 0 || active !== null || (sel.length === 2 && pv) || disc.fading() || ringsAtRest || ticksAtRest);
  const needOverlayScene = marksOverUhp || needSceneForMore || (useDomainGLNow && woven() && !m.euclid);
  const marksAlone = useDomainGLNow && marksOverUhp && !needSceneForMore && !preRaw && !rest;
  const skippedSceneForDomain = (useDomainGLNow && !needOverlayScene && (!rest || !needMarkUnitsNow || (encKey === markUnitsFor && !!markUnitsCached))) || (marksFolded && !needSceneForMore);
  // Clocks walks its own tiles. An unmarked view needs no second walk
  // while its only labels are settled points already moved by disc.carry.
  // Rebuild at rest to pick new labels, and before any hit test.
  const simpleMovingScrolls = scrollLayout && movingOverlay && !rest &&
    !inLodStill && !paneBridge.on && !preRaw && !sliding && !pendingSlide &&
    !needMarkUnitsNow && !sel.length && !pv && !probe && !disc.fading() && !fluidHasStructuralOverlay();
  const carryNames = simpleMovingScrolls && decomposing && m.kind === 'H' && !!motion &&
    !fstate.zoomChanged && getTagsSeeded() && disc.canCarryNames();
  note('scene', needMarkUnitsNow, marksOverUhp, needSceneForMore, needOverlayScene, marksAlone, skippedSceneForDomain, simpleMovingScrolls, carryNames, (skippedSceneForDomain || (simpleMovingScrolls && (!decomposing || carryNames))) ? 'none' : marksAlone ? 'marks-only' : useOnlyLines ? 'only-lines' : 'full', needSceneForMore ? 'more' : marksOverUhp ? 'marks' : 'none', useOnlyLines); // ~
  if (skippedSceneForDomain || (simpleMovingScrolls && (!decomposing || carryNames))) {
    const emptySc = makeEmptyScene(m.kind);
    setSc(emptySc);
    raw = emptySc;
    frames = [];
    euclidCommas = (m.kind === 'E' && m.euclid && figured(print.kind)) ? fixedEuclidFigures(m.st, styleOf()) : null;
    onlyLinesUsed = false;
    sceneR = m.kind === 'H' ? sceneCtrl.sceneEnd() : 0;
    setScStale(true);
    times.scene = 0;
    times.cones = 0;
    if (rest) scheduleTilerEpochSyncIfNeeded(chartNow);
  } else {
    perf.startSpan(spanScene);
    try {
      const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines, marksAlone);
      raw = built.raw;
      frames = built.frames;
      euclidCommas = built.euclidCommas;
      onlyLinesUsed = !!built.onlyLines;
      sceneR = built.rFade || 0;
      if (onlyLinesUsed) scheduleTilerEpochSyncIfNeeded(chartNow);
      else if (!marksAlone) noteTilerSceneBuilt(built.rBase);
      recordConesTiming(getSc(), t1);
    } finally {
      perf.endSpan(spanScene, NOOP_GPU);
    }
  }
  let scNow = getSc();
  if (probe) { const pr = probe; clearProbe(); if (shown2()) hint(pr.id, movedInSight(pr.before, scNow.cones)); }
  const t2 = performance.now();
  const weaving = woven(), bare = effectiveStrands || weaving || fluidOn;
  let commasArg;
  if (onlyLinesUsed) {
    commasArg = EMPTY_COMMAS;
  } else if (euclidCommas) {
    commasArg = {
      polys: bare ? euclidCommas.polys.map(() => null) : euclidCommas.polys,
      frames: euclidCommas.frames,
      size: euclidCommas.size,
      usesRims: euclidCommas.usesRims,
      under: bare || !isMotif(print.kind) ? null : euclidCommas.under,
    };
  } else {
    if (!bare) ensureCommas();
    const polysSrc = bare ? null : print.polys;
    const polys = (polysSrc ? polysSrc : feats.map(() => null)).map((pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp)).concat(bare ? extraCorners.map(() => null) : print.corner);
    commasArg = {
      polys,
      frames: frames.concat(extraCorners.map(() => ID)),
      size: print.size.concat(extraCorners.map((_, k) => print.cornerSize[k] ?? CORNER_SIZE)),
      usesRims: usesRimsFor(m).concat(extraCorners.map(() => false)),
      under: bare || !print.under ? null : print.under.map((pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp)).concat(print.cornerUnder || extraCorners.map(() => null)),
    };
  }
  let wovenGroups = null;
  if (weaving) {
    const t3 = performance.now(), lit = new Set([...cuts].map(String));
    if (active !== null) lit.add(String(active));
    perf.startSpan(spanWeave);
    try {
      wovenGroups = weaveOf(raw, lit);
      times.weave = performance.now() - t3;
      perf.setCount('bands', times.bands);
    } finally {
      perf.endSpan(spanWeave, NOOP_GPU);
    }
  } else times.weave = 0;
  const marked = active !== null ? new Set(carvedSide(active)) : null, mark = weaving && cones.size ? new Set([...cones, ...(marked || [])]) : marked;
  const needMarkUnits = !onlyLinesUsed && (marksOn() || cones.size > 0 || active !== null);
  if (needMarkUnits && !skippedSceneForDomain && (encKey !== markUnitsFor || !markUnitsCached)) {
    markUnitsCached = markUnits(scNow.cones, nF + extraCorners.length, m.kind === 'H');
    markUnitsFor = encKey;
  }
  const thetaNow = figureTheta();
  const fluidDomainNow = fluid.domain ? fluid.domain() : null;
  const captureSharp = !!(
    fstate.zoomChanged &&
    m.kind === 'H' &&
    (chartKind === 'disc' || chartKind === 'klein') &&
    !fluidOn &&
    !paneBridge.on &&
    !decomposing &&
    !sel.length &&
    active === null &&
    !pv &&
    patZoom <= 1.05
  );
  // The pane takes the Clocks at full resolution throughout the shutter (disc.js).
  // Keep the marks in that same detail tier. In particular, a change of speed
  // should not resample their curves or switch the labels to a coarser layout.
  const fullOverlay = scrollLayout;
  note('draw', weaving, bare, needMarkUnits, captureSharp, fullOverlay, onlyLinesUsed ? 'none' : euclidCommas ? 'fixed' : 'fitted'); // ~
  const drawOptsBase = {
    kind: m.kind, chart: chartNow, uhpAngle, scene: scNow, weave: wovenGroups, woven: print.kind === 'kagome',
    ...(m.kind === 'E' ? { euclidSubtype: subE || 'wallpaper', riemannView, cellScale: disc.cellScale } : null),
    collar: wantCollar ? collar : [],
    levelGap: print.kind === 'ripples' ? rippleStep(m) : 0,
    commas: commasArg,
    colors: feats.map((x) => x.color).concat(extraCorners.map((_, k) => (crownOf(k) || { color: '#555' }).color)),
    orders: feats.map((x) => ((x.kind === 'cone' || x.kind === 'corner') && Number.isFinite(x.order) ? x.order : 0)).concat(extraCorners.map((p) => (Number.isFinite(p) ? p : 0))),
    markUnit: needMarkUnits && markUnitsFor === encKey ? markUnitsCached : null, sel: { cones, cuts: lines }, mark,
    preview: sel.length === 2 ? pv : null,
    names: feats.map((x) => (!decomposing || x.kind === 'crown' ? null : x.name)).concat(extraCorners.map(() => null)),
    carryNames,
    rest, dark: isDark(), over: paneBridge.on, cutInk: getCutInkCached(),
    motion: fullOverlay && motion ? { ...motion, keepTent: true } : motion,
    lod: fullOverlay ? 0 : onlyLinesUsed ? Math.max(lodGov.lod, 0.3) : lodGov.lod,
    drsTier: fullOverlay ? 0 : lodGov.drsTier, fluid: fluidOn, fluidOverlaySkip: false, marks: marksOn(), zoom: patZoom, sceneR,
    onGeneratorDraw: fluidy() && marksOn() ? onGeneratorDraw : null,
    exposeGenerators: fluidy() && marksOn() && fstate.fluidShutNow,
    captureSharp, pictureKey: anchorKey,
    model: m, theta: thetaNow, domain: fluidDomainNow, print: print.kind, st: m.st,
    useDomainGL: useDomainGLNow, sliding,
  };
  perf.startSpan(spanDiscDraw);
  try {
    disc.draw(drawOptsBase);
    if (skippedSceneForDomain && !disc.chainGL()) {
      const built = buildSceneForCurrent(preRaw, sliding, movingOverlay, useOnlyLines);
      raw = built.raw;
      frames = built.frames;
      euclidCommas = built.euclidCommas;
      onlyLinesUsed = !!built.onlyLines;
      sceneR = built.rFade || 0;
      if (!onlyLinesUsed) noteTilerSceneBuilt(built.rBase);
      scNow = getSc();
      recordConesTiming(scNow, t1);
      if (needMarkUnits && (encKey !== markUnitsFor || !markUnitsCached)) {
        markUnitsCached = markUnits(scNow.cones, nF + extraCorners.length, m.kind === 'H');
        markUnitsFor = encKey;
      }
      disc.draw({ ...drawOptsBase, scene: scNow, markUnit: needMarkUnits ? markUnitsCached : null, sceneR, useDomainGL: false });
    }
    if (!onlyLinesUsed && decomposing) setTagsSeeded(true);
    if (
      m.kind === 'H' &&
      (chartKind === 'disc' || chartKind === 'klein') &&
      !fluidOn &&
      !paneBridge.on &&
      !decomposing &&
      !sel.length &&
      active === null &&
      !pv &&
      disc.canReprojectGL && disc.canReprojectGL()
    ) {
      const rpxNow = disc.Rpx();
      setSharpAnchor({
        key: anchorKey,
        geo: m.geo,
        moves,
        accH: psuI(),
        zoom: patZoom,
        Rpx: rpxNow,
        fullDisc: 2 * rpxNow <= Math.min(box2.width, box2.height) - 4,
        reused: 0,
      });
    } else {
      setSharpAnchor(null);
    }
  } finally {
    perf.endSpan(spanDiscDraw, finishChainGl);
  }
  times.paint = performance.now() - t2;
  const jsFrame = times.scene + times.paint + times.weave + times.collars;
  if ((!!motion || disc.moving() || !!glide || !!playCtrl.getPlay()) && !builtCollars && times.collars === 0) {
    lodGov.jsEma = 0.25 * jsFrame + 0.75 * lodGov.jsEma;
  }
  note('load', lodGov.jsEma); // ~
  const li = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
  const actualScale = Math.min(li.drsScale || 1, li.patScale || 1);
  protoStats.blurPasses += li.blurPasses || 0;
  if (li.blurPasses) perf.addCount('blurPasses', li.blurPasses);
  if (actualScale < protoStats.minScale) protoStats.minScale = actualScale;
  protoStats._scaleSum += actualScale;
  protoStats._coneSum += scNow.cones.length;
  protoStats._frames++;
  protoStats.avgScale = protoStats._scaleSum / protoStats._frames;
  protoStats.avgCones = protoStats._coneSum / protoStats._frames;
  if (!fluidOn && !inLodStill) fstate.drewNonFluid2 = true;
  finishRestTimer(rest, performance.now(), fluidOn);
  if (rest && (domainGLSupported || disc.prepareGLTargets)) {
    const warmKey = anchorKey;
    if (draw2.warmedKey !== warmKey) {
      draw2.warmedKey = warmKey;
      // (what the folding painter will move: nothing, where the painter of the still picture moves it too)
      const folding = domainGLSupported && !useDomainGLNow && !strandsOnly && !onePainter, both = useDomainGLNow && marksOn() && m.kind === 'H' && chartNow !== 'uhp';
      const warmOpts = folding || both ? { ...drawOptsBase, motion: null, useDomainGL: true } : null, marksAhead = (folding && marksOverUhp) || (both && !marksOverUhp);
      note('warm', !!warmOpts, !!marksAhead); // ~
      setTimeout(() => {
        if (getModel() && draw2.warmedKey === warmKey && !disc.moving() && !getGlide() && !playCtrl.getPlay()) {
          try { if (disc.prepareGLTargets) disc.prepareGLTargets(); } catch { /* ignore */ }
          try { if (warmOpts && disc.warmDomainGL) disc.warmDomainGL(warmOpts); } catch { /* ignore */ }
          try { if (marksAhead) buildSceneForCurrent(null, false, true, false, 'ahead'); } catch { /* ignore */ }
        }
      }, 16);
    }
  }
  if (rest && m && m.kind !== 'B' && !playCtrl.hasWarmLine()) deps.schedulePlayWarm(380);
}

function planned(preRaw = null, motion = null, allowOnlyLines = false) {
  // A frame of the pattern. What it is drawn by, from what scene, with what over it, and what is warmed after it, is
  // the plan's to say (plan-pattern.js): draw2 gathers what the page knows, asks, and carries the answer out. It
  // builds and it draws; it holds no condition that chooses.
  invalidateBareFluidRimKey();
  page.pane.scStale = false;
  ensureGeoFresh();
  const f = frameOf(preRaw, motion, allowOnlyLines);
  fstate.fastCollar = Boolean(f.base.fastCollar);
  fstate.inLodStill = Boolean(f.inLodStill);
  note('base', f.base.fluidOn, f.base.effectiveStrands, f.base.outlineStrands, f.base.wantCollar, f.key, f.base.sliding, f.base.fastCollar, f.base.world, f.base.painter, f.base.nonFluidDraw); // ~
  if (f.base.world === 'bad') { drawBad(f); return; }
  f.collars = collarsOf(f);
  f.subE = tellDisc(f.m, f.uhpAngle, f.riemannView);
  if (f.base.world === 'sphere') drawSphere(f);
  else drawPlane(f);
}

function frameOf(preRaw, motion, allowOnlyLines) {
  const m = page.view.m;
  const feats = page.view.feats;
  const featAt = page.view.featAt;
  const print = page.print;
  const sel = page.choice.sel;
  const active = page.choice.active;
  const pv = page.choice.pv;
  const probe = page.hand.probe;
  const moves = page.view.moves;
  const movedAt = page.view.movedAt;
  const slideUntil = page.hand.slideUntil;
  const pendingSlide = page.hand.pendingSlide;
  const glide = page.hand.glide;
  const chartKind = page.view.chartKind;
  const sphereChart = getSphereChart();
  const uhpAngle = page.view.uhpAngle;
  const riemannView = page.view.riemannView;
  const patZoom = getPatZoom();
  const decomposing = page.layout.decomposing;
  const times = getTimes();
  const scrollLayout = usesScrollLayout(print.kind), fluidyPrint = fluidy();
  const fluidOn = ask(planCanvas({ fluidy: fluidyPrint, scrollLayout }), answers).fluidOn;
  const encKey = encode(m), t0 = performance.now();
  const figuredPrint = figured(print.kind);
  const base = planBase({ kind: m.kind, print: print.kind, fluidy: fluidyPrint, strandy: strandy(), figured: figuredPrint, fluidOn, inLodStill, now: t0, slideUntil });
  return {
    preRaw, motion, allowOnlyLines, m, feats, featAt, print, sel, active, pv, probe, moves, movedAt, pendingSlide, glide,
    chartKind, sphereChart, uhpAngle, riemannView, patZoom, decomposing, times, scrollLayout, fluidyPrint, encKey, t0,
    figuredPrint, inLodStill, base, key: base.collarOf + '|' + encKey,
    // (and what draw2 finds out on its way: collarsOf, tellDisc)
    collars: null, subE: null,
  };
}

function drawBad({ m, feats, patZoom }) {
  disc.kind = 'B';
  const badSc = { kind: 'B', cones: [], lines: [] };
  page.pane.sc = badSc;
  perf.startSpan(spanDiscDraw);
  try {
    disc.draw({ kind: 'B', bad: badDiagram(m.st), scene: badSc, collar: [], colors: feats.map((x) => x.color), names: [], dark: isDark(), zoom: patZoom });
  } finally {
    perf.endSpan(spanDiscDraw, finishChainGl);
  }
}

function tellDisc(m, uhpAngle, riemannView) {
  disc.kind = m.kind;
  const subE = m.kind === 'E' ? (euclidSubtype(m) || 'wallpaper') : null;
  if (subE && disc.setEuclidSubtype) disc.setEuclidSubtype(subE);
  disc.setChart(chartOnDisc(), turnOnDisc(uhpAngle));
  last.dark = isDark();
  if (m.kind === 'E') {
    if (disc.setRiemannView) disc.setRiemannView(riemannView);
  }
  if (m.kind === 'S') disc.setPeircePan(m.st.peircePan);
  return subE;
}

function collarsOf({ m, feats, print, base, key, t0, times }) {
  const { wantCollar, outlineStrands, fastCollar } = base;
  const { builtCollars, source, refine } = ask(planCollar(base, { key, worker: workerCollarCache, sliderWorker: flag('slider.worker') }), answers);
  note('collar', builtCollars, source); // ~
  if (builtCollars) {
    perf.startSpan(spanCollars);
    try {
      page.pane.collar = source === 'worker' ? workerCollarCache.collar
        : chainOf({ ...(fastCollar ? { fast: true, slider: true } : null), ...(outlineStrands ? { outlines: true } : null) });
      page.pane.collarFor = key;
      page.pane.collarFast = fastCollar;
      times.collars = performance.now() - t0;
      if (refine) {
        geoWorker.warmUp();
        geoWorker.submit({ key, m: serializeModel(m), starts: startsOf(feats, print.theta), wantRims: true, wantDomain: false, seq: ++geoWorkerSeq });
      }
    } finally {
      perf.endSpan(spanCollars, NOOP_GPU);
    }
  } else times.collars = 0;
  if (!wantCollar) { page.pane.collarFast = false; fstate.fastCollar = false; }
  return { built: builtCollars, inHand: page.pane.collar };
}

function drawSphere(f) {
  const { m, feats, motion, glide, pendingSlide, movedAt, sphereChart, patZoom, base, collars, times } = f;
  const sKey = m.st.key || f.encKey;
  if (!sphereCanonCache || sphereCanonCache.key !== sKey) {
    sphereCanonCache = {
      key: sKey,
      canonScene: sceneSphere({ ...m.st, view: I3.slice() }),
      commas: null,
      weave: null,
    };
  }
  // (with the group's marks off what is chosen is shown all the same: gen-omit.js, allBut)
  const marks = marksOn() || f.sel.length > 0;
  const spherePlan = ask(planSphere(base, { marks, decomposing: f.decomposing, motion, glide, sphereGL: flag('sphere.gl'), print: f.print.kind, figured: f.figuredPrint, woven: woven() }), answers);
  note('sphere', spherePlan.useSphereGL, spherePlan.skipViewScene, spherePlan.painter, spherePlan.scene, spherePlan.commas, spherePlan.weave, spherePlan.kagome, spherePlan.named); // ~
  const t1 = performance.now();
  const sc = sceneInView(f, sKey, spherePlan.skipViewScene, t1);
  const t2 = performance.now();
  const cones = chosenFeatures(f), sel = { cones, cuts: new Set(linesOfChosen(feats, cones)) };
  const sphereCommas = spherePlan.commas ? commasOnSphere(m) : null;
  const sphereWeave = spherePlan.weave ? weaveOnSphere(m) : null;
  noteWeave(f, sphereWeave, spherePlan.kagome);
  const rest = ask(planSphereRest({ glide, pendingSlide, restAfter: NAME_REST }), { moving, holding, play, sinceMoved: () => performance.now() - movedAt }).rest;
  note('sphereRest', rest); // ~
  const omitGen = marksOn() ? omitGenOf(marks) : marks ? { omit: allBut(sel) } : null;
  const drawOpts = {
    kind: 'S', sphereChart, peircePan: m.st.peircePan, scene: spherePlan.skipViewScene ? null : sc, sphereCanonScene: sphereCanonCache.canonScene,
    sphereView: m.st.view, sphereCommas, sphereWeave: (sphereWeave && coat.inStrands && weaveStrands(m, sphereWeave)) || sphereWeave,
    woven: spherePlan.kagome,
    collar: base.wantCollar ? collars.inHand : [],
    ribbon: ribOf(m),
    colors: feats.map((x) => x.color),
    orders: ordersOf(feats),
    sel,
    names: feats.map((x) => (!spherePlan.named ? null : x.name)),
    dark: isDark(), motion, rest,
    // (a mirror of a ball is dashed. Under the Checkerboard it is the border of two tiles already, which the dashes only fray)
    ...(f.print.kind === 'checker' ? { mirrorInk: NO_INK } : null),
    fluid: base.fluidOn, marks, zoom: patZoom,
    ...(omitGen ? { omitGen } : null),
    onGeneratorDraw: (f.fluidyPrint || f.scrollLayout) && marksOn() ? onGeneratorDraw : null,
  };
  perf.startSpan(spanDiscDraw);
  try {
    disc.draw(drawOpts);
  } finally {
    perf.endSpan(spanDiscDraw, finishChainGl);
  }
  if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
  const tEnd = performance.now();
  finishRestTimer(rest, tEnd, base.fluidOn);
  if (planSphereWarm(base, { flows: isFlow(f.print.kind), marks, canWarmMarks: !!disc.warmSphereMarks }, rest).marks) warmMarks(f, omitGen, drawOpts);
  if (coat.inBoth && sphereWeave) warmOther(f, { ...drawOpts, sphereWeave: coat.inStrands ? sphereWeave : weaveStrands(m, sphereWeave), marks: false });
  warmPlay(rest, m);
  times.paint = tEnd - t2;
}

function sceneInView({ m, times }, sKey, skip, t1) {
  let sc = page.pane.sc;
  if (skip) {
    page.pane.scStale = true;
    times.scene = 0;
    return sc;
  }
  const vS = m.st.view;
  const cv = sphereViewSceneCache && sphereViewSceneCache.view;
  const hitViewSc = !!(sphereViewSceneCache && sphereViewSceneCache.key === sKey && vS && cv && vS.every((v, i) => v === cv[i]));
  if (hitViewSc) {
    sc = sphereViewSceneCache.sc;
    page.pane.sc = sc;
    recordConesTiming(sc, null);
  } else {
    perf.startSpan(spanScene);
    try {
      sc = scene(m, 2);
      page.pane.sc = sc;
      sphereViewSceneCache = { key: sKey, view: vS ? vS.slice() : null, sc };
      recordConesTiming(sc, t1);
    } finally {
      perf.endSpan(spanScene, NOOP_GPU);
    }
  }
  return sc;
}

function commasOnSphere(m) {
  if (!sphereCanonCache.commas || sphereCanonCache.commasStyle !== styleOf()) { sphereCanonCache.commas = commasSphere(m.st, styleOf()); sphereCanonCache.commasStyle = styleOf(); }
  return sphereCanonCache.commas;
}

function weaveOnSphere(m) {
  if (!sphereCanonCache.weave) {
    perf.startSpan(spanWeave);
    try {
      sphereCanonCache.weave = weave(m);
    } finally {
      perf.endSpan(spanWeave, NOOP_GPU);
    }
  }
  return sphereCanonCache.weave;
}

function noteWeave({ encKey, times }, sphereWeave, kagome) {
  if (!sphereWeave) { wv.W = null; wv.picked = null; wv.pile = null; return; }
  wv.W = sphereWeave; wv.at = encKey; times.bands = (sphereWeave.bands || []).length;
  perf.setCount('bands', times.bands);
  if (!kagome) { wv.picked = null; wv.pile = null; return; }
  const byCol = new Map();
  for (const b of sphereWeave.bands || []) {
    let g = byCol.get(b.color);
    if (!g) byCol.set(b.color, (g = { color: b.color, classes: [] }));
    g.classes.push({ key: 'S:' + b.index, k: b.index, len: 2 * Math.PI, drawn: 1, fade: 1 });
  }
  wv.picked = [...byCol.values()];
  const cols = wv.picked.map((g) => g.color);
  wv.pile = cols.map((c, i) => ({ color: c, over: cols.filter((_, j) => j !== i && (cols.length === 3 ? (i + 1) % 3 === j : j > i)) }));
}

function warmMarks({ encKey, print, sphereChart, patZoom }, omitGen, drawOpts) {
  const box = disc.rect();
  const dpr = density();
  // (on a sheet a mark has the size of the place it stands at: sphere-gl.js, sheetInk)
  const stands = isSheetChart(sphereChart) ? '|' + drawOpts.sphereView.map((x) => x.toFixed(3)).join() : '';
  // (each zoom that comes to rest: whether the marks' size has changed by it the painter says, and has nothing to do where it has not. By halves of the zoom, as
  // it was until Thu 24 Dec 2026, a smaller one left the marks to the first picture of the next turn)
  const warmKey = `${encKey}|${print.kind}|${sphereChart}|${isDark() ? 1 : 0}|${marksOn() ? 1 : 0}${omitKeyOf(omitGen)}|${[...drawOpts.sel.cones].join()}|${Math.round(box.width)}|${Math.round(box.height)}|${dpr}|${patZoom.toFixed(3)}${stands}`;
  if (!firstRestOf(warmKey)) return;
  const make = () => {
    try { if (disc.warmSphereMarks && disc.warmSphereMarks(drawOpts) === 'more') warmForHand(warmKey, make); } catch { /* ignore */ }
  };
  warmForHand(warmKey, make);
}

function drawPlane(f) {
  const { probe, base, times } = f;
  const t1 = performance.now();
  const look = lookOf(f, t1);
  const { view, phase } = look;
  const painter = painterOf(f, look);
  note('painter', painter.isWallpaper, painter.askFolding, painter.domainGLSupported, painter.isDomainGLCrisp, painter.ringsAtRest, painter.ticksAtRest, painter.allowFiguredRest, painter.symPainted, painter.onePainter, painter.zoomStretchedDom, painter.cellTooLarge, painter.strandsOnly, painter.steadyVoronoi, painter.useDomainGLNow, painter.painter, painter.marksFolded, painter.marksLaid); // ~
  look.folds = painter.folds || '';
  if (!coat.apart && showAgain(f, look, painter, t1)) return;
  last.reproj = false;
  const linesPlan = ask(planLines(view, phase), answers);
  note('lines', linesPlan.useOnlyLines); // ~
  const chosen = chosenOf(f), cones = chosen.cones.size;
  const scenePlan = ask(planScene(view, phase, painter, linesPlan, { cones, cuts: chosen.cuts.size, markUnitsFor, markUnits: markUnitsCached }), answers);
  note('scene', scenePlan.needMarkUnitsNow, scenePlan.marksOverUhp, scenePlan.needSceneForMore, scenePlan.needOverlayScene, scenePlan.marksAlone, scenePlan.skippedSceneForDomain, scenePlan.simpleMovingScrolls, scenePlan.carryNames, scenePlan.scene, scenePlan.overlay, scenePlan.useOnlyLines); // ~
  const built = scenePlan.scene === 'none' ? noScene(f, look, scenePlan) : walkScene(f, look, scenePlan, t1);
  const scNow = page.pane.sc;
  if (probe) { page.hand.probe = null; if (shown2()) hint(probe.id, movedInSight(probe.before, scNow.cones)); }
  const t2 = performance.now();
  const drawPlan = planDraw(base, view, phase, painter, scenePlan, {
    onlyLinesUsed: !!built.onlyLines, fixedFigures: !!built.euclidCommas, cones, markUnitsFor, markUnits: markUnitsCached, lod: lodGov.lod, drsTier: lodGov.drsTier,
  });
  const drawOpts = optionsOf(f, look, chosen, built, scNow, drawPlan);
  const scDrawn = paintPlane(f, look, scenePlan, drawPlan, drawOpts, t1);
  times.paint = performance.now() - t2;
  // (a picture for the Surface alone, torus-print.js, paintFine: it is no frame of the page's, and nothing follows on it. But one that has the frame to itself is that frame's, and comes once more, whole, at rest)
  if (coat.apart && !coat.alone) return;
  noteCosts(f, scDrawn);
  if (base.nonFluidDraw) fstate.drewNonFluid2 = true;
  finishRestTimer(phase.rest, performance.now(), base.fluidOn);
  warmPlane(look, painter, scenePlan, drawOpts);
  warmPlay(phase.rest, f.m);
}

function lookOf(f, t1) {
  const { m, print, sel, motion, pendingSlide, patZoom, encKey, base } = f;
  const extraCorners = mirrorCorners(m);
  const phase = ask(planPhase({ motion, glide: f.glide, pendingSlide, zoomChanged: fstate.zoomChanged, sinceMoved: t1 - f.movedAt, restAfter: NAME_REST }), answers);
  note('phase', phase.movingOverlay, phase.rest); // ~
  const box = disc.rect();
  const dpr = density();
  const chartNow = chartOnDisc();
  const marks = marksOn();
  const omitGen = omitGenOf(marks);
  // (what a sharp picture of the view is told apart by: showAgain, keepAnchor, warmPlane, and the shutter of a flick, chain-gl-kept.js)
  const anchorKey = `${encKey}|${print.kind}|${chartNow}|${isDark() ? 1 : 0}|${marks ? 1 : 0}${omitKeyOf(omitGen)}|${Math.round(box.width)}|${Math.round(box.height)}|${dpr}`;
  // What the view is, in plain values: every stage of the two planes reads it (plan-pattern.js, planPainter).
  const view = {
    kind: m.kind, st: m.st, euclid: m.euclid, cusped: m.kind === 'H' && cusped(m.st), encKey,
    chart: chartNow, chartKind: f.chartKind, euclidChart: activeEuclidChart(), frieze: isFrieze(m), rosette: isRosette(m), zoom: patZoom,
    print: print.kind, figured: f.figuredPrint, woven: woven(), motif: isMotif(print.kind), scrollLayout: f.scrollLayout, fluidOn: base.fluidOn,
    marks: marksOn(), decomposing: f.decomposing, pane: paneBridge.on,
    selected: sel.length, active: f.active, preview: f.pv, probe: f.probe,
    motion, pendingSlide, zoomChanged: fstate.zoomChanged, sliding: base.sliding, inLodStill: f.inLodStill, preRaw: f.preRaw, allowOnlyLines: f.allowOnlyLines,
    hasFolding: !!disc.canUseDomainGL, worn: !!coat.px, refolds: !!disc.folded, domainGL: flag('domain.gl'), commasGlRest: flag('commas.glRest'),
  };
  return { extraCorners, phase, box, chartNow, omitGen, anchorKey, view };
}

function painterOf({ m, feats, riemannView, base, collars }, { chartNow, view, phase }) {
  // (what the folding painter is asked about: made when the plan first asks it, and not before)
  let domProbeOpts = null;
  const answered = {
    folding: () => disc.canUseDomainGL(domProbeOpts = {
      kind: m.kind,
      chart: chartNow,
      model: m,
      domain: fluid.domain ? fluid.domain() : null,
      marks: marksOn(),
      fluid: base.fluidOn,
      print: view.print,
      over: paneBridge.on,
      sel: { cones: new Set(), cuts: new Set() },
      preview: null,
      names: null,
      collar: base.wantCollar ? collars.inHand : [],
      ...(m.kind === 'E' ? { riemannView, cellScale: disc.cellScale, euclidSubtype: 'wallpaper' } : null),
    }),
    crisp: () => disc.isDomainGLCrisp && disc.isDomainGLCrisp(domProbeOpts),
    ringOrders: () => feats.some((x) => (x.kind === 'cone' || x.kind === 'corner') && isRingOrder(x.order)),
    coarse: () => disc.isDomainGLCoarse && disc.isDomainGLCoarse(domProbeOpts),
    laid: () => disc.laysMarks && disc.laysMarks(domProbeOpts),
    cellArea: () => areaOfState(m.st),
  };
  const plan = ask(planPainter(view, phase), answered);
  // (will it have this picture, once the card has made it? As the same plan has it then. What the Surface wears is painted once, by whoever is there)
  const then = m.kind === 'H' && plan.askFolding && !plan.domainGLSupported && !coat.apart && !view.worn ? disc.willFold?.(domProbeOpts) : null;
  const willFold = then && ask(planPainter(view, phase), { ...answered, folding: () => true, crisp: () => then.crisp, coarse: () => then.coarse, laid: () => false }).useDomainGLNow;
  return willFold ? { ...plan, folds: phase.movingOverlay || !then.stays ? 'moves' : 'stands' } : plan;
}

function showAgain(f, look, painter, t1) {
  const { m, motion, moves, times } = f;
  const sharpAnchor = page.pane.sharpAnchor;
  const reprojectPlan = ask(planReproject(look.view, look.phase, painter, { anchor: sharpAnchor, anchorKey: look.anchorKey, geo: m.geo, moves, builtCollars: f.collars.built, jsEma: lodGov.jsEma }), {
    fading,
    canReproject,
    travelPx: () => {
      const d = typeof disc.deep === 'function' ? disc.deep() : null;
      return psuMaxTravel(motion.X, motion.open) * (d ? d.scalePx : disc.Rpx());
    },
    mobile,
  });
  if (reprojectPlan.mayReproject) note('reproject', reprojectPlan.pureRot, reprojectPlan.fastDragAlt, reprojectPlan.zoomAlt, reprojectPlan.slowOrTouchReproj, reprojectPlan.reproject, reprojectPlan.why, reprojectPlan.painter); // ~
  if (!reprojectPlan.reproject) return false;
  const reprojPsu = psuInv(sharpAnchor.accH);
  let ok = false;
  perf.startSpan(spanDiscDraw);
  try {
    ok = disc.reprojectGL({
      chart: f.chartKind,
      uhpAngle: f.uhpAngle,
      dark: isDark(),
      // (a pinch that also drags has its own drag, as the drawn frames on either side of this one have)
      motion,
      zoom: f.patZoom,
      reprojPsu,
    });
  } finally {
    perf.endSpan(spanDiscDraw, finishChainGl);
  }
  if (!ok) return false;
  sharpAnchor.reused++;
  page.pane.scStale = true;
  last.reproj = true;
  times.scene = 0;
  times.weave = 0;
  times.paint = performance.now() - t1;
  perf.addCount('reprojFrames', 1);
  noteBlurPasses();
  if (f.base.nonFluidDraw) fstate.drewNonFluid2 = true;
  scheduleRestRedraw(untilRest(performance.now(), f.movedAt), false);
  return true;
}

function chosenOf(f) {
  const { sel, feats } = f;
  const cones = chosenFeatures(f), cuts = new Set(sel.filter((e) => !isFeat(e)).map((e) => e.c)), lines = new Set([...cuts, ...linesOfChosen(feats, cones)]);
  for (const c of cuts) for (const i of carvedSide(c)) cones.add(i);
  for (const x of feats) if (x.kind === 'crown' && cones.has(x.i)) for (const k of x.corners) cones.add(feats.length + k);
  return { cones, cuts, lines };
}

function noScene({ m, times }, { chartNow, phase }, scenePlan) {
  const raw = makeEmptyScene(m.kind);
  page.pane.sc = raw;
  const euclidCommas = scenePlan.fixedFigures ? fixedEuclidFigures(m.st, styleOf()) : null;
  page.pane.scStale = true;
  times.scene = 0;
  times.cones = 0;
  // (but for the cusps, whose marks are no painter's: disc.js, layCusps)
  if (scenePlan.cusps) { const t0 = performance.now(); raw.ideal = cuspsNow(); times.scene = performance.now() - t0; }
  if (!coat.apart) tendTiler(planTiler(scenePlan, phase, false), chartNow);
  return { raw, frames: [], euclidCommas, onlyLines: false, rBase: 0, rFade: m.kind === 'H' ? sceneCtrl.sceneEnd() : 0 };
}

function walkScene({ preRaw, base }, { chartNow, phase }, scenePlan, t1) {
  perf.startSpan(spanScene);
  try {
    const built = buildSceneForCurrent(preRaw, base.sliding, phase.movingOverlay, scenePlan.useOnlyLines, scenePlan.marksAlone);
    if (!built.kept && !coat.apart) tendTiler(planTiler(scenePlan, phase, !!built.onlyLines), chartNow, built.rBase);     // (the kept marks and the kept tiles walk none of the tiler's list)
    recordConesTiming(page.pane.sc, t1);
    return built;
  } finally {
    perf.endSpan(spanScene, NOOP_GPU);
  }
}

function figuresOf({ m, feats, print }, extraCorners, { frames, euclidCommas }, { commas, bare, fixedUnder }) {
  if (commas === 'none') return EMPTY_COMMAS;
  if (commas === 'fixed') {
    return {
      polys: bare ? euclidCommas.polys.map(() => null) : euclidCommas.polys,
      frames: euclidCommas.frames,
      size: euclidCommas.size,
      usesRims: euclidCommas.usesRims,
      under: fixedUnder ? euclidCommas.under : null,
    };
  }
  if (!bare) ensureCommas();
  // (a crown has no figure of its own: its corners have theirs, behind the features')
  const notCrowns = (pp, i) => (feats[i] && feats[i].kind === 'crown' ? null : pp);
  const polysSrc = bare ? null : print.polys;
  return {
    polys: (polysSrc ? polysSrc : feats.map(() => null)).map(notCrowns).concat(bare ? extraCorners.map(() => null) : print.corner),
    frames: frames.concat(extraCorners.map(() => I3)),
    size: print.size.concat(extraCorners.map((_, k) => print.cornerSize[k] ?? CORNER_SIZE)),
    usesRims: usesRimsFor(m).concat(extraCorners.map(() => false)),
    under: bare || !print.under ? null : print.under.map(notCrowns).concat(print.cornerUnder || extraCorners.map(() => null)),
  };
}

function bandGroupsOf({ active, times }, cuts, raw) {
  const t3 = performance.now(), lit = new Set([...cuts].map(String));
  if (active !== null) lit.add(String(active));
  perf.startSpan(spanWeave);
  try {
    const groups = weaveOf(raw, lit, coat.inStrands);
    times.weave = performance.now() - t3;
    perf.setCount('bands', times.bands);
    return groups;
  } finally {
    perf.endSpan(spanWeave, NOOP_GPU);
  }
}

function makeMarkUnits({ m, feats, encKey }, extraCorners, sc) {
  markUnitsCached = markUnits(sc.cones, feats.length + extraCorners.length, m.kind === 'H');
  markUnitsFor = encKey;
}

function optionsOf(f, { extraCorners, chartNow, omitGen, anchorKey, folds }, { cones, cuts, lines }, built, sc, drawPlan) {
  const { m, feats, print, active, motion, fluidyPrint, base } = f;
  const commas = figuresOf(f, extraCorners, built, drawPlan);
  let bandGroups = null;
  if (drawPlan.weaving) bandGroups = bandGroupsOf(f, cuts, built.raw);
  else f.times.weave = 0;
  const marked = active !== null ? new Set(carvedSide(active)) : null, mark = drawPlan.markChosen ? new Set([...cones, ...(marked || [])]) : marked;
  if (drawPlan.makeMarkUnits) makeMarkUnits(f, extraCorners, sc);
  const thetaNow = figureTheta();
  const fluidDomainNow = fluid.domain ? fluid.domain() : null;
  note('draw', drawPlan.weaving, drawPlan.bare, drawPlan.needMarkUnits, drawPlan.captureSharp, drawPlan.fullOverlay, drawPlan.commas); // ~
  const crownOf = (k) => feats.find((x) => x.kind === 'crown' && x.corners.includes(k));
  // (the commas' own pane has two tones, by night as by day, and past 16 times they are drawn here in the same: page-pane.js. The names over them stay as they are over the pane)
  const tones = paneBridge.tones?.() ?? null;
  return {
    kind: m.kind, chart: chartNow, uhpAngle: turnOnDisc(f.uhpAngle), scene: sc, weave: bandGroups, woven: drawPlan.kagome,
    ...(m.kind === 'E' ? { euclidSubtype: f.subE || 'wallpaper', riemannView: f.riemannView, cellScale: disc.cellScale } : null),
    collar: base.wantCollar ? f.collars.inHand : [],
    // (the Surface shows its far places from nearer by than the picture has them: they keep their rings)
    levelGap: drawPlan.ripples ? rippleStep(m) * (coat.px && coat.px[1] < 1 ? 4 : 1) : 0,
    commas,
    colors: tones ? [...feats, ...extraCorners].map(() => tones[1]) : feats.map((x) => x.color).concat(extraCorners.map((_, k) => (crownOf(k) || { color: '#555' }).color)),
    orders: ordersWith(feats, extraCorners),
    markUnit: drawPlan.needMarkUnits && markUnitsFor === f.encKey ? markUnitsCached : null, sel: { cones, cuts: lines }, mark,
    preview: drawPlan.preview ? f.pv : null,
    names: feats.map((x) => (!drawPlan.named || coat.apart === 'plain' || coat.names === 'none' || x.kind === 'crown' ? null : x.name)).concat(extraCorners.map(() => null)),
    ...(coat.names === 'last' && { beforeNames: coat.beforeNames }),
    carryNames: drawPlan.carryNames,
    rest: drawPlan.rest, dark: isDark() && !tones, ...(tones && { ground: tones[0], nameLook: { dark: isDark(), colors: feats.map((x) => x.color) } }), over: paneBridge.on, cutInk: page.pane.cutInkCached,
    motion: drawPlan.keepTent ? { ...motion, keepTent: true } : motion,
    lod: drawPlan.lod,
    drsTier: drawPlan.drsTier, fluid: base.fluidOn, fluidOverlaySkip: false, marks: marksOn(), zoom: f.patZoom, sceneR: built.rFade || 0,
    ...(omitGen ? { omitGen } : null),
    onGeneratorDraw: fluidyPrint && marksOn() ? onGeneratorDraw : null,
    // Only a moving print whose own camera shutter ran needs a second,
    // transparent pass for the marks on top.
    exposeGenerators: fluidyPrint && marksOn() && fstate.fluidShutNow,
    captureSharp: drawPlan.captureSharp, pictureKey: anchorKey,
    model: m, theta: thetaNow, domain: fluidDomainNow, print: print.kind, st: m.st,
    useDomainGL: drawPlan.useDomainGL, sliding: base.sliding, ...(coat.px && { px: coat.px }), ...(folds && { folds }),
  };
}

function paintPlane(f, look, scenePlan, drawPlan, drawOpts, t1) {
  let sc = drawOpts.scene, seedTags = drawPlan.seedTags;
  perf.startSpan(spanDiscDraw);
  try {
    disc.draw(drawOpts);
    if (ask(planFallback(scenePlan), answers).redraw) ({ sc, seedTags } = paintWithScene(f, look, scenePlan, drawPlan, drawOpts, t1));
    if (seedTags && coat.apart !== 'plain') page.pane.tagsSeeded = true;
    keepAnchor(f, look);
  } finally {
    perf.endSpan(spanDiscDraw, finishChainGl);
  }
  return sc;
}

function paintWithScene(f, look, scenePlan, drawPlan, drawOpts, t1) {
  const built = buildSceneForCurrent(f.preRaw, f.base.sliding, look.phase.movingOverlay, scenePlan.useOnlyLines);
  const redraw = planRedraw(look.view, drawPlan, { onlyLinesUsed: !!built.onlyLines, markUnitsFor, markUnits: markUnitsCached });
  if (!coat.apart) tendTiler(redraw.tiler, look.chartNow, built.rBase);
  const sc = page.pane.sc;
  recordConesTiming(sc, t1);
  if (redraw.makeMarkUnits) makeMarkUnits(f, look.extraCorners, sc);
  disc.draw({ ...drawOpts, scene: sc, markUnit: redraw.needMarkUnits ? markUnitsCached : null, sceneR: built.rFade || 0, useDomainGL: redraw.useDomainGL });
  return { sc, seedTags: redraw.seedTags };
}

function keepAnchor({ m, moves, patZoom }, { view, box, anchorKey }) {
  const anchorPlan = ask(planAnchor(view, box), answers);
  page.pane.sharpAnchor = anchorPlan.keep ? {
    key: anchorKey,
    geo: m.geo,
    moves,
    accH: psuI(),
    zoom: patZoom,
    Rpx: anchorPlan.rpx,
    fullDisc: anchorPlan.fullDisc,
    reused: 0,
  } : null;
}

function noteBlurPasses() {
  const li = disc.lodInfo ? disc.lodInfo() : { blurPasses: 0, drsScale: 1, patScale: 1 };
  protoStats.blurPasses += li.blurPasses || 0;
  if (li.blurPasses) perf.addCount('blurPasses', li.blurPasses);
  return li;
}

function noteCosts({ motion, glide, collars, times }, sc) {
  const jsFrame = times.scene + times.paint + times.weave + times.collars;
  if (ask(planLoad({ motion, glide, builtCollars: collars.built, collarsMs: times.collars }), answers).feedJsEma) {
    lodGov.jsEma = 0.25 * jsFrame + 0.75 * lodGov.jsEma;
  }
  note('load', lodGov.jsEma); // ~
  const li = noteBlurPasses();
  const actualScale = Math.min(li.drsScale || 1, li.patScale || 1);
  if (actualScale < protoStats.minScale) protoStats.minScale = actualScale;
  protoStats._scaleSum += actualScale;
  protoStats._coneSum += sc.cones.length;
  protoStats._frames++;
  protoStats.avgScale = protoStats._scaleSum / protoStats._frames;
  protoStats.avgCones = protoStats._coneSum / protoStats._frames;
}

function warmPlane({ phase, anchorKey, view }, painter, scenePlan, drawOpts) {
  const warmPlan = planWarm(view, phase, painter, scenePlan, { canPrepare: !!disc.prepareGLTargets });
  if (!warmPlan.warm || !firstRestOf(anchorKey)) return;
  const warmOpts = warmPlan.folding ? { ...drawOpts, motion: null, useDomainGL: true } : null;
  note('warm', !!warmOpts, warmPlan.marksAhead); // ~
  warmForHand(anchorKey, () => {
    try { if (warmOpts && disc.warmDomainGL) disc.warmDomainGL(warmOpts); } catch { /* ignore */ }
    try { if (warmPlan.marksAhead) buildSceneForCurrent(null, false, true, false, 'ahead'); } catch { /* ignore */ }
  });
}

function tendTiler(tiler, chartNow, rVal) {
  if (tiler === 'sync') scheduleTilerEpochSyncIfNeeded(chartNow);
  else if (tiler === 'note') noteTilerSceneBuilt(rVal);
}

function omitGenOf(marks) {
  return marks && typeof getOmitGen === 'function' ? getOmitGen() : null;
}

function omitKeyOf(omitGen) {
  return omitGen && omitGen.omit ? '|' + omitGen.omit.key : '';
}

function chosenFeatures({ sel, featAt }) {
  return new Set(sel.filter(isFeat).map((e) => featAt.get(keyOf(e)).i));
}

function firstRestOf(warmKey) {
  if (draw2.warmedKey === warmKey) return false;
  draw2.warmedKey = warmKey;
  return true;
}

function warmSoon(warmKey, more, wait = 16) {
  setTimeout(() => {
    if (!ask(planWarmDue(), { model: answers.model, sameKey: () => draw2.warmedKey === warmKey, moving, glide: answers.glide, play }).due) return;
    if (isCardTaken()) { warmSoon(warmKey, more, 50); return; }
    more();
  }, wait);
}

function warmForHand(warmKey, more) {
  warmSoon(warmKey, () => {
    const isForHand = isPaneSeen();
    if (!isForHand) draw2.warmedKey = '';
    try { if (isForHand) disc.prepareGLTargets?.(); else disc.prepareGL?.(); } catch { /* ignore */ }
    if (isForHand) more();
  });
}

function warmPlay(rest, m) {
  if (ask(planPlayWarm({ rest, kind: m.kind }), answers).warm) deps.schedulePlayWarm(380);
}

// The stage 'pattern.render', from its reading of the clock to the end of that branch: may draw2 be left out of a frame
// of the fluid's, and what follows. As it stood, and as it stands.
function legacyStage() {
  const nowT = performance.now();
  const restNow = !disc.moving() && !getGlide() && !playCtrl.getPlay() && !getPendingSlide() && nowT - getMovedAt() >= NAME_REST;
  const canSkipFluidDraw2 = !!(
    !inLodStill &&
    !fluidHasStructuralOverlay() &&
    !marksOn() &&
    !getSel().length &&
    getActive() === null &&
    !getPv() &&
    !getProbe() &&
    !disc.fading() &&
    (!isDecomposing() || getTagsSeeded()) &&
    (fstate.hadSlide || nowT < getSlideUntil()) &&
    !fstate.didMove &&
    !fstate.zoomChanged &&
    !restNow
  );
  note('skip', restNow, canSkipFluidDraw2); // ~
  setDirty2(false);
  fluid.setOverlayDirty(false);
  if (canSkipFluidDraw2) {
    setScStale(true);
    scheduleRestRedraw(Math.max(16, NAME_REST - (performance.now() - getMovedAt())) + 8, true);
  } else {
    draw2(getMoves() === fstate.moved0 ? fstate.preScene : null, fstate.motion, true);
    fstate.drewPattern2 = true;
  }
}

function plannedStage() {
  const nowT = performance.now();
  // (may draw2 be left out of this frame: plan-pattern.js, planFluidSkip, which asks each of these when it comes to it)
  const { canSkipFluidDraw2 } = ask(planFluidSkip({ inLodStill: isInLodStill(), now: nowT, restAfter: NAME_REST, hadSlide: fstate.hadSlide, didMove: fstate.didMove, zoomChanged: fstate.zoomChanged }), answers);
  note('skip', LAST.restNow, canSkipFluidDraw2); // ~
  page.pane.dirty2 = false;
  fluid.setOverlayDirty(false);
  if (canSkipFluidDraw2) {
    page.pane.scStale = true;
    scheduleRestRedraw(untilRest(performance.now(), page.view.movedAt), true);
  } else {
    draw2(page.view.moves === fstate.moved0 ? fstate.preScene : null, fstate.motion, true);
    fstate.drewPattern2 = true;
  }
}

// ══════════════════════════════════════ a combination, and a run of it ═══════════════════════════════════════════
const PRINTS = ['chain', 'commas', ...MOTIFS, 'weave', 'kagome', ...CELL_PRINTS, 'quotient', 'pants', 'fluid', 'jets', 'fields', 'waves', 'clocks'];   // (print-kinds.js, PRINTS)
// (page-ask.js: strandy, fluidy, woven; print-kinds.js: figured)
const jetsLike = (kind) => kind === 'jets' || kind === 'fields' || kind === 'waves';
const figuredOf = (kind) => kind === 'commas' || (isMotifReal(kind) && !usesScrollLayoutReal(kind));
const strandyOf = (kind) => !figuredOf(kind) && kind !== 'weave' && kind !== 'kagome' && kind !== 'fluid' && !jetsLike(kind) && !usesScrollLayoutReal(kind);
const fluidyOf = (kind) => kind === 'fluid' || jetsLike(kind);
const wovenOf = (kind) => kind === 'weave' || kind === 'kagome';
const PRINT_OBJ = Object.create(null);
const printObjOf = (kind) => PRINT_OBJ[kind] || (PRINT_OBJ[kind] = { kind, theta: [0, 0.1, 0.2, 0.3], size: [1, 1.1, 1.2, 1.3], cornerSize: [0.5], polys: [POLY, POLY, POLY, POLY], under: [UNDER, UNDER, UNDER, UNDER], corner: [POLY, POLY], cornerUnder: null });
/** A print as the page has it: its name, and what follows from the name. `domain`: the fluid has made its domain. */
const P = (kind, domain = false) => ({
  print: kind, printObj: printObjOf(kind), fluidy: fluidyOf(kind), strandy: strandyOf(kind), figured: figuredOf(kind), woven: wovenOf(kind),
  motif: isMotifReal(kind), scrollLayout: usesScrollLayoutReal(kind), fluidHasDomain: domain,
});
const ALL_PRINTS = PRINTS.flatMap((k) => (fluidyOf(k) ? [P(k, false), P(k, true)] : [P(k)]));

const ST = [];      // the surface's state: every mix of what the plan reads of it (one half funnel: the least that counts)
for (const elementary of [false, true]) for (const colorSym of [undefined, { basis: 1 }]) for (const F of [0, 1]) for (const halfFunnels of [undefined, 1]) for (const cuts of [undefined, {}, { a: 1 }]) ST.push({ elementary, colorSym, F, halfFunnels, cuts });
// ... and what draw2 itself reads of it: the corners of a mirror surface (stExtra 1), which a mirror double has none of (2)
// ... and of a sphere: its view, its key and its pan (3)
const ST_EXTRA = [new Map(), new Map(), new Map(), new Map(), new Map()];
const stOf = (st0, extra) => {
  if (!extra) return st0;
  let got = ST_EXTRA[extra].get(st0);
  if (!got) ST_EXTRA[extra].set(st0, (got = extra >= 3 ? { ...st0, view: extra === 3 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : [0, 1, 0, -1, 0, 0, 0, 0, 1], key: 'S|a key of its own', peircePan: [0.1, 0.2] } : { ...st0, corners: [5, Infinity], mirrorDouble: extra === 2 }));
  return got;
};
/** One of them: st({ colorSym: true, cuts: 1 }). cuts: none kept (left out), 0 (an empty list), 1. */
const st = (o = {}) => {
  const hit = ST.find((s) => s.elementary === !!o.elementary && !!s.colorSym === !!o.colorSym && s.F === (o.F || 0) && !!s.halfFunnels === !!o.halfFunnels
    && (o.cuts === undefined ? s.cuts === undefined : s.cuts !== undefined && Object.keys(s.cuts).length === o.cuts));
  assert.ok(hit, 'a state of the surface');
  return { st: hit };
};
const SEL = {
  none: [], feature: [{ f: 0 }], cut: [{ c: 'plain' }], carving: [{ c: 'carves' }], crown: [{ f: 2 }],
  features: [{ f: 0 }, { f: 1 }], featureCut: [{ f: 0 }, { c: 'plain' }], cuts: [{ c: 'plain' }, { c: 'other' }],
};
const TURN = { k: 1, br: 0.1, bi: 0.1 }, SLIDE = { k: 0, br: 0.5, bi: 0 };
const MOTION = {
  none: null,
  slide: { kind: 'H', open: 1 / 60, X: SLIDE, tent: true },
  turn: { kind: 'H', open: 1 / 60, X: TURN, tent: true },
  shut: { kind: 'H', open: 0, X: TURN, tent: true },
  edge: { kind: 'H', open: 1 / 60, X: { k: 1, br: 0.25, bi: 0 }, tent: true },
  past: { kind: 'H', open: 1 / 60, X: { k: 1, br: 0.2501, bi: 0 }, tent: true },
  slowTurn: { kind: 'H', open: 1 / 60, X: { k: 1e-5, br: 0, bi: 0 }, tent: true },
  bare: { kind: 'H', open: 1 / 60, tent: true },
  kEdge: { kind: 'H', open: 1 / 60, X: { k: 1e-4, br: 0, bi: 0 }, tent: true },
  kJust: { kind: 'H', open: 1 / 60, X: { k: 1.5e-4, br: 0, bi: 0 }, tent: true },
  still: { kind: 'H', open: 1 / 60, X: { k: 0, br: 0, bi: 0 }, tent: true },
  kOnly: { kind: 'H', open: 1 / 60, X: { k: 1 }, tent: true },
};
const accOf = (d) => [1, 0, Math.sinh(d / 2), 0];
const farOf = (acc) => 2 * Math.asinh(Math.hypot(acc[2], acc[3]));   // (how far that is, as the two bodies work it out)
const ACC = [accOf(0.05), accOf(0.15), accOf(0.22), accOf(0.3), accOf(0.5)];     // how far the picture has gone since the sharp one: on each side of 0.08, 0.22, 0.35, and at 0.22
assert.equal(farOf(ACC[2]), 0.22, 'a distance of exactly 0.22 (no number gives exactly 0.08 or 0.35: the walk of the numbers says so)');
const THING = { id: 1 };                                             // stands for a glide, a pending slide, a preview, a probe, Play
const MODEL = { kind: 'H', st: ST[0], euclid: false, geo: GEO };     // the model of a combination that is not a real surface

const BASE = () => ({
  // the surface and the view
  kind: 'H', st: ST[0], euclid: false, encKey: 'k=test', m: MODEL,
  chart: 'disc', chartKind: 'disc', euclidChart: 'plane', frieze: false, rosette: false, zoom: 1,
  // the print
  print: 'chain', printObj: printObjOf('chain'), fluidy: false, strandy: true, figured: false, woven: false, motif: false, scrollLayout: false, fluidHasDomain: false,
  // the page
  marks: false, decomposing: false, pane: false, sel: SEL.none, active: null, preview: null, probe: null, shown2: false, stExtra: 0, bands3: false, dpr: 2, dark: true, lodInfo: 0, rBase: 3,
  twice: false,      // the frame is drawn again at once: what the first left in the page's own state is in hand for the second
  turned: false,     // ... and between the two the sphere was turned (its view is another, its key the same)
  first: null,       // a frame of another combination comes first (these of its fields laid for it alone): what it left in the page's own state is in hand for this one
  // the hand
  motion: null, glide: null, pendingSlide: null, zoomChanged: false, inLodStill: false, preRaw: null, allowOnlyLines: false,
  slideUntil: 900, sinceMoved: 400, tick: 0,
  moving: false, moving2: false, moving3: false, holding: false, play: null, play2: null, play3: null, glide3: null, model3: true, sameKey3: true,
  // the flags
  flagDomainGL: true, flagSphereGL: true, flagCommasGlRest: true, flagSliderWorker: true,
  // what the painters say
  hasFolding: true, folding: false, hasCrisp: true, crisp: false, hasCoarse: true, coarse: false, cellArea: 2, ringOrders: false, laid: false,
  chainGL: false, glDrew: true, fading: false, fading2: false, canCarryNames: false, structuralOverlay: false, tagsSeeded: false,
  hasReproject: true, canReproject: false, canReproject2: false, travelPx: 0, mobile: false, reprojectOk: true, rpx: 100,
  canWarmMarks: true, canPrepare: true, warmLine: true,
  // what is in hand from the frames before
  collarForCase: 3, collarFast: false, workerKeyCase: 3, workerFast: false, workerCollar: false,
  hasAnchor: false, anchorKeySame: true, anchorGeoSame: true, anchorMovesSame: true, anchorFullDisc: true, anchorZoom: 1, anchorAcc: ACC[0], anchorReused: 0,
  markUnitsSame: false, markUnitsCached: false, jsEma: 0, lod: 0, drsTier: 0,
  // the builder's word
  builtOnlyLines: false, builtFixed: false, builtOnlyLines2: false, builtFixed2: false,
  // the stage 'pattern.render'
  hadSlide: false, didMove: false, moved0Same: true,
});
const PLAIN = BASE();
const WORK = BASE();      // every combination is laid in this one record: its shape never changes
const model = () => { MODEL.kind = X.kind; MODEL.st = stOf(X.st, X.stExtra); MODEL.euclid = X.euclid; X.m = MODEL; };

/** One run of a body on X: the world is set as it was before the frame, the frame is drawn, its timers come. */
function run(body, vals, qs, own = null) {
  // (`first`: the frame before this one is of another combination, these of its fields laid on X for it alone; the page's
  //  own state is not set again between the two, so what the first left is in hand for this one. The review of
  //  plan/pattern, Sun 13 Dec 2026, F2: a line that stopped setting what a frame of one kind leaves, for the next frame of
  //  another kind, passed every walk, each of which set the page's state afresh before each combination)
  const after = X.first ? Object.fromEntries(Object.keys(X.first).map((k) => [k, X[k]])) : null;
  if (after) { Object.assign(X, X.first); model(); }
  PHASE = 0; TNOW = 1000; TIMERS.length = 0; LAST = null; ASKED_OF = null; DRAWN = null;
  VALS = vals; N = 0; QS = qs; QN = 0;
  CUR_SC = SC0; CUR_COLLAR = OLD_COLLAR; ANCHOR.reused = X.anchorReused; disc.kind = '';
  times.collars = 0; times.scene = 0; times.paint = 0; times.weave = 0; times.cones = 0; times.bands = 0;
  const F = own ? own.fstate : fstate, L = own ? own.lodGov : lodGov;
  F.zoomChanged = X.zoomChanged; F.fastCollar = false; F.inLodStill = false; F.drewNonFluid2 = false;
  F.fluidShutNow = !!X.fluidShutNow;
  F.hadSlide = X.hadSlide; F.didMove = X.didMove; F.moved0 = X.moved0Same ? 7 : 6; F.preScene = PRE_SCENE; F.motion = X.motion; F.drewPattern2 = false;
  L.jsEma = X.jsEma; L.lod = X.lod; L.drsTier = X.drsTier;
  if (own) own.reset();
  else {
    inLodStill = X.inLodStill;
    markUnitsFor = X.markUnitsSame ? X.encKey : 'another surface'; markUnitsCached = X.markUnitsCached ? UNITS0 : null;
    sphereCanonCache = null; sphereViewSceneCache = null; lastFrameReproj = 'as the frame before left it'; draw2.warmedKey = ''; bareFluidRimKey = 'a rim'; lastDrawnDark = null;
    tilerSync.model = null; tilerSync.cam = null; tilerSync.epoch = 0; tilerSync.r = 4.2; restTimer = 0; geoWorkerSeq = 0;
    protoStats.blurPasses = 0; protoStats.minScale = 1; protoStats._scaleSum = 0; protoStats._coneSum = 0; protoStats._frames = 0; protoStats.avgScale = 1; protoStats.avgCones = 0;
    wv.W = null; wv.at = ''; wv.picked = null; wv.pile = null;
  }
  let stWas = X.m.st;
  for (let n = X.twice || after ? 2 : 1; n > 0; n--) {
    PHASE = 0;
    if (n === 1 && after) {
      // (the combination of this frame; of the page's state only what a caller hands draw2 each time is set again)
      Object.assign(X, after); model(); stWas = X.m.st;
      if (!own) inLodStill = X.inLodStill;
      seen('a frame of another combination before');
      if (F.fastCollar) seen('the frame before left a fast collar');
      if (F.inLodStill !== X.inLodStill) seen('the frame before left another still');
    }
    if (n === 1 && X.twice && X.turned && X.m === MODEL) { MODEL.st = stOf(X.st, X.stExtra === 3 ? 4 : 3); seen('a sphere turned between two frames'); }
    body(X.preRaw, X.motion, X.allowOnlyLines);
    // the timers the frame set come: the warming's (16 ms on), then the rest's redraw
    const due = TIMERS.filter((t) => !t.off); TIMERS.length = 0;
    const warming = due.filter((t) => t.ms === 16), redraw = due.filter((t) => t.ms !== 16);
    if (warming.length) {
      seen('a warming set');
      PHASE = 2;
      if (!X.sameKey3) (own ? own.draw2 : draw2).warmedKey = 'another view by now';
      for (const t of warming) t.fn();
    }
    if (redraw.length) { seen('the rest\'s redraw came'); PHASE = 3; for (const t of redraw) t.fn(); }
    if (n === 2) seen('a second frame');
  }
  X.m.st = stWas;
  // what the frame left behind
  put('left.drewNonFluid2', F.drewNonFluid2); put('left.fastCollar', F.fastCollar); put('left.inLodStill', F.inLodStill); put('left.drewPattern2', F.drewPattern2);
  put('left.jsEma', L.jsEma); put('left.anchor.reused', ANCHOR.reused); put('left.disc.kind', disc.kind); put('left.warmedKey', (own ? own.draw2 : draw2).warmedKey);
  put('left.times.collars', times.collars); put('left.times.scene', times.scene); put('left.times.weave', times.weave); put('left.times.paint', times.paint); full('left.times.cones', times.cones); full('left.times.bands', times.bands);
  put('left.clock', TNOW);
  if (!own) {
    full('left.lastFrameReproj', lastFrameReproj); full('left.markUnitsFor', markUnitsFor); full('left.markUnits', markUnitsCached === null ? 'none' : markUnitsCached === UNITS0 ? 'as before' : 'made');
    full('left.bareFluidRimKey', bareFluidRimKey); full('left.lastDrawnDark', lastDrawnDark); all('left.protoStats', protoStats); all('left.wv', wv);
    all('left.sphereCanonCache', sphereCanonCache); full('left.sphereViewSceneCache', sphereViewSceneCache === null ? 'none' : sphereViewSceneCache.key + ' ' + (sphereViewSceneCache.sc === CUR_SC));
    full('left.tiler', (tilerSync.model === X.m) + ' ' + tilerSync.epoch + ' ' + tilerSync.r);
  }
}

const WAS = { vals: [], qs: [] }, IS = { vals: [], qs: [] };
let nWas = 0, qWas = 0, nIs = 0, qIs = 0;
/** Run both on X. Do they agree in all they decided, did and asked? */
function both(oldBody, newBody, own = null) {
  COUNTING = true; run(oldBody, WAS.vals, WAS.qs); nWas = N; qWas = QN; COUNTING = false;
  run(newBody, IS.vals, IS.qs, own); nIs = N; qIs = QN;
  if (nWas !== nIs || qWas !== qIs) return false;
  for (let i = 0; i < nWas; i++) if (!Object.is(WAS.vals[i], IS.vals[i])) return false;
  for (let i = 0; i < qWas; i++) if (WAS.qs[i] !== IS.qs[i]) return false;
  ENTRIES += nWas; ASKED += qWas;
  return true;
}
let ENTRIES = 0, ASKED = 0, TOTAL = 0;
const label = (v) => (v === null || typeof v !== 'object' ? String(v) : Array.isArray(v) ? '[' + v.map((e) => (typeof e === 'object' ? JSON.stringify(e) : e)).join(', ') + ']' : JSON.stringify(v));
/** Say where the two differ: run both again with every entry's name kept. */
function tell(oldBody, newBody, own = null) {
  const names = [[], []];
  NAMES = names[0]; run(oldBody, WAS.vals, WAS.qs); nWas = N; qWas = QN;
  NAMES = names[1]; run(newBody, IS.vals, IS.qs, own); nIs = N; qIs = QN;
  NAMES = null;
  const out = [];
  for (let i = 0; i < Math.max(nWas, nIs) && out.length < 6; i++) {
    if (i >= nWas || i >= nIs || names[0][i] !== names[1][i] || !Object.is(WAS.vals[i], IS.vals[i])) out.push(`  decided or done, entry ${i}: as it stood ${i < nWas ? names[0][i] + ' = ' + label(WAS.vals[i]) : '(nothing more)'}; the plan ${i < nIs ? names[1][i] + ' = ' + label(IS.vals[i]) : '(nothing more)'}`);
  }
  for (let i = 0; i < Math.max(qWas, qIs); i++) {
    if (i >= qWas || i >= qIs || WAS.qs[i] !== IS.qs[i]) { out.push(`  asked, entry ${i}: as it stood ${i < qWas ? WAS.qs[i] : '(nothing more)'}; the plan ${i < qIs ? IS.qs[i] : '(nothing more)'}\n    before it: ${WAS.qs.slice(Math.max(0, i - 6), i).join(', ')}`); break; }
  }
  const x = {};
  for (const k of Object.keys(X)) if (k !== 'm' && k !== 'printObj' && !Object.is(X[k], PLAIN[k])) x[k] = label(X[k]);
  return `${out.join('\n')}\n  the combination (what differs from the plain one): ${JSON.stringify(x)}`;
}

/** The whole product of some axes over a background: an axis is a list of pieces, laid on X one after another. */
const each = (field, ...values) => values.map((v) => ({ [field]: v }));
const yesNo = (...fields) => fields.map((f) => each(f, false, true));
const less = (some, all) => (DEEP ? all : some);        // an axis as the short run has it, and as the deep one has it
const more = (...axes) => (DEEP ? axes : []);           // axes of the deep run alone
function product(background, axes, visit) {
  const start = Object.assign(BASE(), background), at = axes.map(() => 0), n = axes.length;
  const lays = axes.map((axis) => [...new Set(axis.flatMap((piece) => Object.keys(piece)))]);      // the fields an axis lays
  let count = 0, from = 0;
  X = Object.assign(WORK, start);
  for (;;) {
    // the axes from `from` on have moved: what they had laid goes back to the background, and every piece is laid again in order
    for (let i = from; i < n; i++) { const keys = lays[i]; for (let k = 0; k < keys.length; k++) X[keys[k]] = start[keys[k]]; }
    for (let i = 0; i < n; i++) Object.assign(X, axes[i][at[i]]);
    model();
    visit();
    count++;
    let i = n - 1;
    while (i >= 0 && ++at[i] === axes[i].length) at[i--] = 0;
    if (i < 0) return count;
    from = i;
  }
}
const uncover = () => { for (const k of Object.keys(COVER)) delete COVER[k]; };
function walk(t, name, background, axes, { must = [], halves = null, bodies = [legacy, planned] } = {}) {
  uncover();
  const [was, is] = bodies;
  const visit = () => { if (!both(was, is)) assert.fail(`${name}: the plan and ${was === legacy ? 'draw2' : 'the stage'} as it stood part ways\n${tell(was, is)}`); };
  // `halves`: a chain of many conditions, each of which shuts the way. The deep run walks them all against each other; the
  // short one walks each half whole while the other half stands open (the background), and the random walk crosses them.
  const count = halves && !DEEP ? halves.reduce((n, half) => n + product(background, [...axes, ...half], visit), 0) : product(background, [...axes, ...(halves || []).flat()], visit);
  for (const what of must) assert.ok(COVER[what] > 0, `${name}: the walk never reached "${what}" (it reached: ${Object.keys(COVER).sort().join(', ')})`);
  t.diagnostic(`${name}: ${count} combinations${halves && !DEEP ? ' (two halves of a chain, each whole)' : ''}${must.length ? '; reached: ' + must.map((w) => `${w} ${COVER[w]}`).join(', ') : ''}`);
  TOTAL += count;
}

// the four phases of a hand, as raw answers: at rest; at rest with the picture still moving in the frame (a step of
// the zoom); in motion; and neither (a slide is pending)
const PHASES = [
  { sinceMoved: 400 },
  { sinceMoved: 400, zoomChanged: true },
  { moving: true, moving2: true, motion: MOTION.slide, sinceMoved: 0 },
  { pendingSlide: THING, sinceMoved: 400 },
];
const AT_REST = PHASES[0], IN_MOTION = PHASES[2];
// what the folding painter says of itself: it cannot; it can, and is neither sharp nor coarse; coarse; sharp; sharp and coarse; sharp, with the marks laid over its picture
const FOLDING = [{ folding: false }, { folding: true }, { folding: true, coarse: true }, { folding: true, crisp: true }, { folding: true, crisp: true, coarse: true }, { folding: true, crisp: true, laid: true }];
const CANNOT = FOLDING[0], SHARP = FOLDING[3];
const VIEWS_H = ['disc', 'klein', 'uhp'].map((c) => ({ kind: 'H', chart: c, chartKind: c }));
const VIEWS_E = ['plane', 'proj', 'riemann', 'ring'].map((c) => ({ kind: 'E', chart: c, euclidChart: c }));
const DISC = VIEWS_H[0], UHP = VIEWS_H[2], PLANE = VIEWS_E[0], RIEMANN = VIEWS_E[2];
const OPEN = { flagDomainGL: true, hasFolding: true };       // the folding painter may be asked
const SOME_PRINTS = [P('chain'), P('commas'), P('weave'), P('kagome'), P('jets', false), P('jets', true), P('clocks'), P('scrolls')];
// one print of each kind there is: by what follows from its name, and by the three names the plan knows
const ONE_OF_EACH = [P('chain'), P('commas'), P('scrolls'), P('drops'), P('weave'), P('kagome'), P('pebbles'), P('ripples'), P('jets', false), P('jets', true), P('clocks')];

// ══════════════════════════════════════ this file's copies are the code ═════════════════════════════════════════
// planned() (draw2 in its file), the steps of draw2 that it calls and plannedStage() (drawOverFluid in the loop), by
// their names, and the file that each is in.
const COPIES = {
  'page-draw2.js': ['planned', 'frameOf', 'drawBad', 'omitGenOf', 'omitKeyOf', 'chosenFeatures', 'firstRestOf', 'warmSoon', 'warmForHand', 'warmPlay'],
  'page-loop.js': ['tellDisc', 'plannedStage'],
  'page-collars.js': ['collarsOf'],
  'page-draw2-sphere.js': ['drawSphere', 'sceneInView', 'commasOnSphere', 'weaveOnSphere', 'noteWeave', 'warmMarks'],
  'page-draw2-plane.js': [
    'drawPlane', 'lookOf', 'painterOf', 'showAgain', 'chosenOf', 'noScene', 'walkScene', 'figuresOf', 'bandGroupsOf',
    'makeMarkUnits', 'optionsOf', 'paintPlane', 'paintWithScene', 'keepAnchor', 'noteBlurPasses', 'noteCosts', 'warmPlane',
  ],
  'page-tiler.js': ['tendTiler'],
};
test('the copies are their sources: planned() is draw2 and its steps as src/ has them, line for line, and legacy() the old text', () => {
  const self = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n');
  const head = (name) => self.find((l) => l.startsWith(`function ${name}(`));
  const copy = (name) => { const a = self.findIndex((l) => l.startsWith(`function ${name}(`)), b = self.indexOf('}', a); assert.ok(a > 0 && b > a, name); return self.slice(a + 1, b).filter((l) => !l.endsWith(' // ~')); };
  const first = (was, is) => { const i = was.findIndex((l, k) => l !== is[k]); return i < 0 && was.length === is.length ? '' : `line ${(i < 0 ? Math.min(was.length, is.length) : i) + 1} of the body: the copy has "${(was[i < 0 ? is.length : i] || '(nothing)').trim().slice(0, 110)}", the source "${(is[i < 0 ? was.length : i] || '(nothing)').trim().slice(0, 110)}"`; };
  // draw2, its steps and the stage's: each from its head to its closing brace
  const HOW = 'make the same change in the copy (it is the source two spaces to the left, plus the lines that end in // ~), or see the head of this file';
  for (const [file, name] of Object.entries(COPIES).flatMap(([file, names]) => names.map((name) => [file, name]))) {
    const its = name === 'planned' ? 'draw2' : name === 'plannedStage' ? 'drawOverFluid' : name;
    const lines = fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').split('\n');
    const a = lines.findIndex((l) => l.startsWith(`  function ${its}(`)), b = lines.indexOf('  }', a);
    assert.ok(a > 0 && b > a, `${its} stands in src/${file}`);
    assert.equal(head(name), lines[a].slice(2).replace(`function ${its}(`, `function ${name}(`), `${name}() takes what ${its} takes`);
    assert.equal(first(copy(name), lines.slice(a + 1, b).map((l) => l.slice(2))), '', `${name}() is not ${its} as src/${file} has it: ${HOW}`);
  }
  // Fingerprints of the old draw2 with the documented changes above, and of the original stage.
  const sha1 = (lines) => crypto.createHash('sha1').update(lines.join('\n')).digest('hex');
  const beforeGeneratorOptions = copy('legacy').filter(l => !/^ +(onGeneratorDraw|exposeGenerators):/.test(l));
  assert.equal(sha1(beforeGeneratorOptions), 'ac351bb9e4673e419f744e4d0568fb53cc6a34f0', 'legacy() without generator options includes the Riemann Weave, the Quotient and the Pants, every picture of them drawn, rFade (where no scene is walked too), the whole plane by one painter, a ball\'s marks made at rest for each zoom and over a fluid, the marks laid over the folded picture and the picture\'s key, and omits the retired strip pan');
  assert.equal(copy('legacy').length, 599); assert.equal(sha1(copy('legacy')), '60b495397925b115e903b40efb302a0c62708e9e', 'legacy() includes the generator options of d8944238, the Riemann Weave, the Quotient and the Pants, every picture of them drawn, rFade (where no scene is walked too), the whole plane by one painter, a ball\'s marks made at rest for each zoom and over a fluid, the marks laid over the folded picture and the picture\'s key, without the retired strip pan');
  assert.equal(copy('legacyStage').length, 26); assert.equal(sha1(copy('legacyStage')), 'cb4f62f2dafe971ea8424c766b618a9998a1433d', 'legacyStage() is the stage as it stood at 791c7f8, untouched');
});

test('the plan is what draw2 decided: every kind of surface, the print and the outlines', (t) => {
  walk(t, 'what the print wants', {}, [
    each('kind', 'H', 'E', 'S', 'B'), ALL_PRINTS, ...yesNo('inLodStill'), each('slideUntil', 900, 999.75, 1000, 1000.25, 1100),
    ...more(each('collarForCase', 0, 1, 2, 3), each('tick', 0, 1), ...yesNo('collarFast')),
  ], { must: ['world:bad', 'world:sphere', 'world:plane', 'the bad diagram drawn'] });
  walk(t, 'the collar: kept, the worker\'s, or made now', {}, [
    less(each('kind', 'H', 'S'), each('kind', 'H', 'E', 'S')), less([P('chain'), P('commas'), P('weave'), P('jets', false)], [P('chain'), P('commas'), P('weave'), P('jets', false), P('pebbles'), P('drops'), P('fluid', true)]),
    each('slideUntil', 900, 1100), each('collarForCase', 0, 1, 2, 3), ...yesNo('collarFast'),
    each('workerKeyCase', 0, 1, 2, 3), ...yesNo('workerFast', 'workerCollar', 'flagSliderWorker'), ...more(each('tick', 0, 1), ...yesNo('inLodStill')),
  ], { must: ['collar:kept', 'collar:worker', 'collar:walk', 'sent to the worker'] });
  // ... and with what follows from a print's name let loose: any mix of the seven, under four names
  walk(t, 'the same, a print being any mix of what a print can be', {}, [
    each('kind', 'H', 'E', 'S', 'B'), each('print', 'chain', 'kagome', 'ripples', 'drops').map((p) => ({ ...p, printObj: printObjOf(p.print) })),
    ...yesNo('fluidy', 'fluidHasDomain', 'strandy', 'figured', 'woven', 'motif', 'scrollLayout'), each('slideUntil', 900, 1100), ...more(each('collarForCase', 0, 1, 2, 3), ...yesNo('collarFast')),
  ]);
});

test('the plan is what draw2 decided: the sphere', (t) => {
  const globe = { kind: 'S', chart: 'globe' };
  walk(t, 'the sphere: its painter, its scene', globe, [
    [P('chain'), P('commas'), P('kagome'), P('weave'), P('jets', true), P('jets', false), P('clocks')], ...yesNo('chainGL', 'flagSphereGL', 'marks', 'decomposing'), each('motion', null, MOTION.slide), ...yesNo('moving'),
    each('glide', null, THING), each('play', null, THING), ...more(...yesNo('holding', 'inLodStill'), each('pendingSlide', null, THING), each('sinceMoved', 100, 400)),
  ], { must: ['sphere-gl:none', 'sphere-gl:full', 'sphere-2d:none', 'sphere-2d:full'] });
  walk(t, 'the sphere: at rest, and what is warmed then', globe, [
    [P('chain'), P('jets', true), P('clocks')], ...yesNo('marks', 'moving', 'holding'), each('glide', null, THING), each('play', null, THING), each('pendingSlide', null, THING), less(each('sinceMoved', 179, 179.75, 180, 180.25, 400), each('sinceMoved', 100, 179, 179.75, 180, 180.25, 400)),
    ...yesNo('canWarmMarks', 'warmLine'), less(each('tick', 0), each('tick', 0, 1)), ...more(...yesNo('fading2', 'chainGL'), each('motion', null, MOTION.slide)),
  ], { must: ['a warming set', 'sphere marks warmed', 'play warmed'] });
  walk(t, 'the sphere: the weave and its colours, the names, what is chosen', globe, [
    [P('kagome'), P('weave'), P('chain'), P('commas')], ...yesNo('bands3', 'decomposing', 'marks', 'ringOrders'), each('sel', SEL.none, SEL.feature, SEL.crown, SEL.featureCut), each('motion', null, MOTION.slide),
  ]);
  walk(t, 'the sphere: two frames in a row, with what the first left in hand (its scenes, its figures, its weave, the warming)', globe, [
    ...yesNo('twice'), each('stExtra', 0, 3), [P('chain'), P('commas'), P('kagome'), P('jets', true)], ...yesNo('marks', 'chainGL', 'sameKey3', 'dark'), [AT_REST, IN_MOTION], each('dpr', 0, 1, 2, 3), each('zoom', 1, 1.2),
  ], { must: ['a second frame', 'sphere marks warmed'] });
  walk(t, 'the sphere: turned between two frames, or not', { ...globe, twice: true }, [
    ...yesNo('turned'), each('stExtra', 0, 3), [P('chain'), P('commas'), P('jets', true)], ...yesNo('marks', 'chainGL'), [AT_REST, IN_MOTION],
  ], { must: ['a second frame', 'a sphere turned between two frames'] });
  walk(t, 'the sphere: the warming\'s timer', { ...globe, marks: true }, [
    ...yesNo('model3', 'sameKey3', 'moving3'), each('glide3', null, THING), each('play3', null, THING), ...yesNo('canPrepare'), [P('chain'), P('commas')], ...more(each('sel', SEL.none, SEL.feature, SEL.featureCut), each('tick', 0, 1)),
  ], { must: ['sphere marks warmed'] });
});

test('the plan is what draw2 decided: the two planes, the hand and the painter', (t) => {
  walk(t, 'the hand: moving, at rest', {}, [
    each('motion', null, MOTION.slide), ...yesNo('moving', 'holding'), each('glide', null, THING), each('play', null, THING), ...yesNo('zoomChanged'), each('pendingSlide', null, THING),
    each('sinceMoved', 100, 179, 179.75, 180, 180.25, 400), each('tick', 0, 1), ...more(each('kind', 'H', 'E'), [P('chain'), P('clocks')]),
  ]);
  const everyView = [...VIEWS_H, ...VIEWS_E.flatMap((v) => [v, { ...v, frieze: true }, { ...v, rosette: true }, { ...v, frieze: true, rosette: true }])];
  walk(t, 'the painter: may the folding one be asked, of this view', SHARP, [
    everyView, each('zoom', 0.5, 0.599, 0.6, 0.601, 1), ...yesNo('flagDomainGL', 'hasFolding'), ...more(...yesNo('folding'), SOME_PRINTS, ...yesNo('inLodStill', 'pane')),
  ], { must: ['painter:folding', 'painter:strands'] });
  walk(t, 'the painter: may the folding one be asked, with the page and the hand as they are', SHARP, [
    [DISC, PLANE, { ...PLANE, frieze: true }], ...yesNo('flagDomainGL', 'hasFolding', 'inLodStill'), SOME_PRINTS, ...yesNo('pane'), each('probe', null, THING), each('slideUntil', 900, 1100), each('pendingSlide', null, THING),
    ...more(each('zoom', 0.5, 1), ...yesNo('folding')),
  ], { must: ['painter:folding', 'painter:strands'] });
  // the surface's state: a colour symmetry or none; no funnel, or a whole one, or a half one; no list of cuts, or an empty one, or a cut.
  // (The short run has the half funnel and the flag 'commas.glRest' in a narrower product of their own, below.)
  const whole = (s) => !s.elementary && !(s.F && s.halfFunnels);
  const states = ST.filter((s) => whole(s) && (DEEP || !s.halfFunnels)).map((s) => ({ st: s }));
  walk(t, 'the painter: which of the two, on the hyperbolic plane', OPEN, [
    VIEWS_H, states, [P('chain'), P('commas'), P('pebbles')], ...yesNo('marks', 'decomposing'), PHASES, FOLDING, less(each('cellArea', 0.5, 2), each('cellArea', 0, 0.5, 1, 2)),
    ...more(...yesNo('ringOrders', 'flagCommasGlRest')),
  ], { must: ['painter:folding', 'painter:strands', 'folding painter warmed', 'marks walked ahead'] });
  walk(t, 'the painter: a funnel, whole or half, and the figures at rest with their flag off', OPEN, [
    VIEWS_H, ST.filter((s) => whole(s) && s.cuts === undefined).map((s) => ({ st: s })), [P('chain'), P('commas'), P('drops')], ...yesNo('marks', 'flagCommasGlRest'), PHASES, [CANNOT, FOLDING[1], SHARP],
  ]);
  walk(t, 'the painter: the cell\'s size, the rings and the ticks of a rest', OPEN, [
    less([DISC, UHP], VIEWS_H), [st(), st({ cuts: 0 }), st({ cuts: 1 }), st({ cuts: 1, colorSym: true }), st({ elementary: true, cuts: 1 })], less([P('chain'), P('commas')], [P('chain'), P('commas'), P('drops'), P('pebbles')]), ...yesNo('marks', 'decomposing', 'ringOrders'), [AT_REST, IN_MOTION],
    less([CANNOT, SHARP], FOLDING), each('cellArea', 0, 0.001, 0.5, 0.999, 1, 1.001, 2),
  ]);
  walk(t, 'the painter: which of the two, on the flat plane', OPEN, [
    VIEWS_E, each('zoom', 0.5, 1), [P('chain'), P('commas'), P('pebbles'), P('drops')], ...yesNo('marks', 'decomposing', 'flagCommasGlRest'), PHASES, less([CANNOT, FOLDING[1], SHARP], FOLDING),
    ...more(...yesNo('ringOrders', 'euclid')),
  ], { must: ['painter:folding', 'painter:strands'] });
  walk(t, 'the painter: a pane that cannot say whether it is sharp, or coarse', OPEN, [
    VIEWS_H, [st(), st({ colorSym: true }), st({ cuts: 1 })], [P('chain'), P('commas')], ...yesNo('decomposing', 'hasCrisp', 'hasCoarse'), less([AT_REST, IN_MOTION], PHASES), FOLDING,
  ]);
});

test('the plan is what draw2 decided: a frame of another kind before it, what that one left in the page\'s state in hand', (t) => {
  // (the review of plan/pattern, F2: the slider's fast collar left by a frame of the hyperbolic plane, then a bad
  // orbifold's frame, which returns early; a still, then a frame that is none; the marks and the sphere's caches, the
  // fluid's frame, the weave, each before a frame of every kind)
  const firsts = [
    { kind: 'H', chart: 'disc', chartKind: 'disc', ...P('chain'), slideUntil: 1100 },
    { kind: 'H', chart: 'disc', chartKind: 'disc', ...P('chain'), inLodStill: true },
    { kind: 'H', chart: 'uhp', chartKind: 'uhp', ...P('commas'), marks: true, ...IN_MOTION },
    { kind: 'E', chart: 'plane', euclidChart: 'plane', ...P('drops'), marks: true },
    { kind: 'S', chart: 'globe', stExtra: 3, ...P('commas'), marks: true },
    { kind: 'B', ...P('chain') },
    { kind: 'H', chart: 'disc', chartKind: 'disc', ...P('jets', true), ...IN_MOTION },
    { kind: 'H', chart: 'klein', chartKind: 'klein', ...P('weave'), sel: SEL.feature },
  ].map((first) => ({ first }));
  const kinds = [DISC, UHP, PLANE, { kind: 'S', chart: 'globe', stExtra: 3 }, { kind: 'B' }];
  walk(t, 'a frame of another combination before it', OPEN, [firsts, kinds, [P('chain'), P('commas'), P('jets', true)], [AT_REST, IN_MOTION], ...yesNo('marks'), each('slideUntil', 900, 1100)], {
    must: ['a frame of another combination before', 'the frame before left a fast collar', 'the frame before left another still', 'world:bad', 'world:sphere', 'world:plane'],
  });
});

test('the plan is what draw2 decided: the last sharp picture shown again', (t) => {
  // the way in: a drag over the whole disc, nothing chosen, the collar in hand, the sharp picture of this view kept
  const way = { motion: MOTION.turn, moving: true, moving2: true, sinceMoved: 0, hasAnchor: true, canReproject: true, travelPx: 2, collarForCase: 0 };
  const collared = [{ ...P('chain'), collarForCase: 0 }, { ...P('commas'), collarForCase: 1 }, P('weave'), P('jets', true), P('clocks')];
  walk(t, 'shown again: what the view must be', way, [...yesNo('reprojectOk')], {
    halves: [
      [[CANNOT, SHARP], [...VIEWS_H, PLANE], less([collared[0], collared[3], collared[4]], collared)],
      [...yesNo('pane', 'decomposing'), each('sel', SEL.none, SEL.feature, SEL.features), each('active', null, 0, 3), each('preview', null, THING), each('probe', null, THING)],
    ],
    must: ['shown again', 'could not be shown again', 'reproject:turn'],
  });
  walk(t, 'shown again: what the hand and the kept picture must be', way, more(...yesNo('moving', 'reprojectOk')), {
    halves: [
      [each('sinceMoved', 0, 400), each('slideUntil', 900, 1100), each('pendingSlide', null, THING), ...yesNo('inLodStill', 'fading'), each('collarForCase', 0, 3)],
      yesNo('hasAnchor', 'anchorKeySame', 'anchorGeoSame', 'anchorMovesSame', 'anchorFullDisc', 'hasReproject', 'canReproject'),
    ],
    must: ['shown again'],
  });
  // On each side of every number of the three reasons, and on the number itself where one can be given. (How far the
  // picture has gone is worked out through Math.asinh: some number gives exactly 0.22, and here none gives exactly
  // 0.08 or 0.35, so at those two `<=` and `<` are one rule. Nor can a ratio of two zooms be 1 + 1e-4 exactly.)
  const zooms = (...pairs) => pairs.map(([zoom, anchorZoom]) => ({ zoom, anchorZoom }));
  assert.ok(farOf(accOf(0.0799)) < 0.08 && farOf(accOf(0.0801)) > 0.08 && farOf(accOf(0.3499)) < 0.35 && farOf(accOf(0.3501)) > 0.35 && farOf(accOf(0.2201)) > 0.22);
  assert.ok(0.59 / 0.5 === 1.18 && 0.5905 / 0.5 > 1.18 && 1.00009 / 1 - 1 < 1e-4 && 1.00011 / 1 - 1 > 1e-4);
  // (and every number of the three reasons a hair inside and outside it: a number moved by a hair lived where the walk
  // had nothing between it and its neighbour, the review of plan/pattern, Sun 13 Dec 2026, F1. A hair is a thousandth
  // here, the pixels of travelPx too (the lane's review, S5: at a hundredth, 0.75 made 0.745 and 1.5 made 1.495 lived),
  // and a quarter of a millisecond on the clock)
  assert.ok(0.8499 / 1 < 0.85 && 0.59005 / 0.5 > 1.18 && 0.59005 / 0.5 < 1.1805 && 1.051 / 1.051 === 1 && 1.151 / 1.151 === 1);
  walk(t, 'shown again, a turn: on each side of its numbers', way, [
    [accOf(0.05), accOf(0.0799), accOf(0.0801)].map((a) => ({ anchorAcc: a })), zooms([1, 1], [1.00009, 1], [1.00011, 1]), each('travelPx', 0.74, 0.749, 0.75, 0.751, 0.76), Object.values(MOTION).map((m) => ({ motion: m })),
  ], { must: ['reproject:turn', 'reproject:null'] });
  walk(t, 'shown again, a fast drag: on each side of its numbers', { ...way, motion: MOTION.slide }, [
    [{ jsEma: 4.499, mobile: false }, { jsEma: 4.5, mobile: false }, { jsEma: 4.501, mobile: false }, { jsEma: 4.6, mobile: false }, { jsEma: 4.5, mobile: true }], each('travelPx', 1.49, 1.499, 1.5, 1.501, 1.51),
    zooms([1, 1], [1.049, 1.049], [1.05, 1.05], [1.051, 1.051], [1.06, 1.06], [1.00009, 1], [1.00011, 1]),
    [accOf(0.15), accOf(0.3499), accOf(0.3501)].map((a) => ({ anchorAcc: a })), each('anchorReused', 0, 1, 2), each('motion', MOTION.slide, null),
  ], { must: ['reproject:fast-drag', 'reproject:null'] });
  walk(t, 'shown again, a step of the zoom: on each side of its numbers', { ...way, motion: null }, [
    ...yesNo('zoomChanged'), zooms([1, 1], [1.149, 1.149], [1.15, 1.15], [1.151, 1.151], [1.16, 1.16], [0.85, 1], [0.8499, 1], [0.849, 1], [0.59, 0.5], [0.59005, 0.5], [0.5905, 0.5]), [accOf(0.05), accOf(0.22), accOf(0.2201)].map((a) => ({ anchorAcc: a })), each('anchorReused', 0, 1),
  ], { must: ['reproject:zoom', 'reproject:null'] });
  const motions = Object.values(MOTION).map((m) => ({ motion: m }));
  const slow = [{ jsEma: 4.5, mobile: false }, { jsEma: 5, mobile: false }, { jsEma: 4.5, mobile: true }, { jsEma: 5, mobile: true }];
  walk(t, 'shown again: how far, how fast, on what device', way, [
    ACC.map((a) => ({ anchorAcc: a })), less(each('anchorZoom', 1, 1.1, 0.84), each('anchorZoom', 1, 1.1, 1.25, 0.84)), less(each('zoom', 1, 1.1, 1.2), each('zoom', 0.5, 1, 1.1, 1.2)), less(motions.slice(0, 4), motions),
    less(each('travelPx', 0.5, 1, 2), each('travelPx', 0.5, 0.75, 1, 1.5, 2)), less(slow.slice(0, 3), slow), ...yesNo('zoomChanged'), each('anchorReused', 0, 1, 2), ...more(...yesNo('reprojectOk')),
  ], { must: ['reproject:turn', 'reproject:fast-drag', 'reproject:zoom', 'reproject:null', 'shown again'] });
});

test('the plan is what draw2 decided: the scene, and what is laid over', (t) => {
  walk(t, 'the scene of lines alone', { allowOnlyLines: true, ...P('jets', true), ...IN_MOTION }, [...yesNo('builtOnlyLines'), ...more(each('sel', SEL.cut))], {
    halves: [
      [...yesNo('allowOnlyLines', 'inLodStill'), less([P('jets', true), P('chain')], [P('jets', true), P('chain'), P('clocks'), P('fluid', false)]), ...yesNo('marks'), each('sel', SEL.none, SEL.feature), each('active', null, 0)],
      [each('preview', null, THING), each('probe', null, THING), ...yesNo('fading'), less([IN_MOTION, AT_REST], PHASES), ...yesNo('decomposing', 'tagsSeeded')],
    ],
    must: ['scene:only-lines', 'scene:full'],
  });
  walk(t, 'the Clocks and the Scrolls in motion: when no scene is walked', { ...P('clocks'), ...IN_MOTION }, more(each('pendingSlide', null, THING), each('sel', SEL.cut)), {
    halves: [
      [less([P('clocks'), P('jets', true)], [P('clocks'), P('scrolls'), P('jets', true)]), PHASES, ...yesNo('inLodStill', 'pane'), each('preRaw', null, THING), each('slideUntil', 900, 1100)],
      [...yesNo('marks'), each('sel', SEL.none, SEL.feature), each('active', null, 0), each('preview', null, THING), each('probe', null, THING), ...yesNo('fading', 'structuralOverlay')],
    ],
    must: ['scene:none', 'scene:full', 'scene left out'],
  });
  walk(t, 'the Clocks and the Scrolls in motion: the names that ride', { moving: true, moving2: true, sinceMoved: 0 }, [
    [P('clocks'), P('scrolls')], ...yesNo('decomposing'), each('kind', 'H', 'E'), each('motion', null, MOTION.slide, MOTION.turn), ...yesNo('zoomChanged', 'tagsSeeded', 'canCarryNames', 'structuralOverlay'),
    ...more(...yesNo('fading', 'moving'), each('sinceMoved', 0, 400)),
  ], { must: ['scene:none', 'scene:full'] });
  walk(t, 'what needs a scene besides the picture', { ...OPEN, ...SHARP }, [
    [DISC, UHP], ...yesNo('marks'), less(each('sel', SEL.none, SEL.feature, SEL.cut, SEL.carving, SEL.features), Object.values(SEL).map((chosen) => ({ sel: chosen }))), less(each('active', null, 0), each('active', null, 0, 3)), each('preview', null, THING), ...yesNo('decomposing', 'fading'), [AT_REST, IN_MOTION],
    [{}, { ringOrders: true }, st({ elementary: true, cuts: 1 })], ...more([CANNOT, SHARP], [P('chain'), P('commas')]),
  ], { must: ['scene:none', 'scene:marks-only', 'scene:full'] });
  walk(t, 'the scene left out for the folding painter, and the marks\' scene alone', OPEN, [
    [CANNOT, SHARP], [DISC, UHP], ...yesNo('marks'), [{}, { decomposing: true }, { fading: true }], each('preRaw', null, THING), PHASES, each('sel', SEL.none, SEL.feature), each('active', null, 0),
    ...yesNo('markUnitsSame', 'markUnitsCached'), ...more([P('chain'), P('commas')]),
  ], { must: ['scene:none', 'scene:marks-only', 'scene:full', 'mark units made', 'scene left out'] });
  walk(t, 'the folding painter\'s scene, on the flat plane', OPEN, [
    [CANNOT, SHARP], [PLANE, RIEMANN], ...yesNo('marks'), each('sel', SEL.none, SEL.feature), each('active', null, 0), ...yesNo('decomposing', 'fading'), PHASES, ...yesNo('euclid'), [P('chain'), P('commas'), P('drops')],
    ...more(...yesNo('markUnitsSame', 'markUnitsCached', 'ringOrders'), each('preview', null, THING)),
  ], { must: ['scene:none', 'scene:full', 'commas:fixed', 'commas:fitted'] });
});

test('the plan is what draw2 decided: what the painter is told, and what follows the draw', (t) => {
  walk(t, 'generator marks with and without a camera shutter', {}, [
    [P('jets', true), P('jets', false), P('clocks'), P('scrolls'), P('chain')], each('kind', 'H', 'E'),
    ...yesNo('marks', 'fluidShutNow'),
  ]);
  walk(t, 'the figures, the weave, the levers of a motion', {}, [
    less(ONE_OF_EACH, ALL_PRINTS), ...yesNo('builtOnlyLines', 'builtFixed'), less(each('sel', SEL.none, SEL.carving), each('sel', SEL.none, SEL.carving, SEL.feature, SEL.featureCut)), less(each('active', null, 0), each('active', null, 0, 3)), ...yesNo('marks'), each('motion', null, MOTION.slide), each('lod', 0, 0.2, 0.5), each('drsTier', 0, 2),
    ...more(each('kind', 'H', 'E')),
  ], { must: ['commas:none', 'commas:fixed', 'commas:fitted'] });
  walk(t, 'what the painter is handed of the surface: its corners and crowns, what is chosen, what is marked', {}, [
    each('stExtra', 0, 1, 2), [DISC, UHP, PLANE], [P('chain'), P('commas'), P('weave'), P('drops')], each('sel', SEL.none, SEL.feature, SEL.crown, SEL.carving, SEL.features), each('active', null, 0, 3),
    ...yesNo('marks', 'decomposing', 'ringOrders'), [AT_REST, IN_MOTION], ...more(...yesNo('builtFixed', 'builtOnlyLines')),
  ], { must: ['a corner of a mirror surface handed', 'mark units made'] });
  walk(t, 'a probe is answered once the scene stands', {}, [
    each('probe', null, THING), ...yesNo('shown2', 'marks'), [AT_REST, IN_MOTION], [P('chain'), P('clocks'), P('jets', true)], [DISC, PLANE],
  ], { must: ['a probe answered'] });
  const views = [...VIEWS_H, PLANE], prints = [P('chain'), P('jets', true), P('clocks')];
  assert.deepEqual(new Set(ALL_PRINTS.map((p) => JSON.stringify([p.fluidy, p.strandy, p.figured, p.woven, p.motif, p.scrollLayout, p.fluidHasDomain, ['chain', 'kagome', 'ripples'].includes(p.print) ? p.print : '']))),
    new Set(ONE_OF_EACH.map((p) => JSON.stringify([p.fluidy, p.strandy, p.figured, p.woven, p.motif, p.scrollLayout, p.fluidHasDomain, ['chain', 'kagome', 'ripples'].includes(p.print) ? p.print : '']))), 'one print of each kind: no kind is left out');
  walk(t, 'the sharp picture taken at a step of the zoom', {}, [
    ...yesNo('zoomChanged'), views, prints, ...yesNo('pane', 'decomposing'), each('sel', SEL.none, SEL.feature), less(each('active', null, 0), each('active', null, 0, 3)), each('preview', null, THING), each('zoom', 1, 1.049, 1.05, 1.051, 1.1),
  ]);
  walk(t, 'the sharp picture kept, to be shown again', { canReproject2: true }, [
    views, less(prints.slice(0, 2), prints), ...yesNo('pane', 'decomposing'), each('sel', SEL.none, SEL.feature), each('active', null, 0), each('preview', null, THING), ...yesNo('hasReproject', 'canReproject2'), each('rpx', 290, 298, 299, 300),
  ], { must: ['anchor kept'] });
  walk(t, 'two frames in a row on the planes: the mark units, the sharp picture, the warming, the average of the frames', { ...OPEN, canReproject: true, canReproject2: true, hasAnchor: true, travelPx: 2, collarForCase: 0 }, [
    ...yesNo('twice', 'marks'), [CANNOT, FOLDING[1], SHARP], [DISC, UHP, PLANE], PHASES, each('motion', null, MOTION.turn), each('sel', SEL.none, SEL.feature), each('dpr', 1, 3), each('jsEma', 0, 8), each('tick', 0, 1),
  ], { must: ['a second frame', 'shown again', 'mark units made', 'folding painter warmed'] });
  walk(t, 'the mark units', OPEN, [
    ...yesNo('marks'), each('sel', SEL.none, SEL.feature, SEL.carving), each('active', null, 0), ...yesNo('builtOnlyLines', 'markUnitsSame', 'markUnitsCached', 'allowOnlyLines'), [CANNOT, SHARP], PHASES, [P('chain'), P('jets', true)],
  ], { must: ['mark units made'] });
  walk(t, 'the folding painter did not draw: the other one does, with its scene', { ...OPEN, ...SHARP }, [
    ...yesNo('glDrew', 'builtOnlyLines2', 'builtFixed2', 'marks'), each('sel', SEL.none, SEL.feature), each('active', null, 0), ...yesNo('markUnitsSame', 'markUnitsCached'), [AT_REST, IN_MOTION], [DISC, UHP, RIEMANN],
    ...more([P('chain'), P('commas')], ...yesNo('decomposing')),
  ], { must: ['drawn again, by the other painter', 'drawn, the folding painter told', 'mark units made'] });
  walk(t, 'what the pane says of its level of detail, the builder\'s radius, the theme', { ...OPEN, canReproject: true, hasAnchor: true, travelPx: 2, collarForCase: 0 }, [
    each('lodInfo', 0, 1, 2, 3, 4, 5), each('rBase', 3, 0), ...yesNo('dark', 'twice', 'marks'), [CANNOT, SHARP], [DISC, UHP, PLANE], [AT_REST, IN_MOTION], each('motion', null, MOTION.turn), each('dpr', 0, 2, 3),
  ], { must: ['shown again', 'a second frame'] });
  walk(t, 'the frame\'s own time, into the average', {}, [
    each('motion', null, MOTION.slide), ...yesNo('moving', 'moving2'), each('glide', null, THING), each('play', null, THING), each('play2', null, THING), each('collarForCase', 0, 3), each('tick', 0, 1), each('jsEma', 0, 8),
    ...more([P('chain'), P('clocks'), P('commas')], each('kind', 'H', 'E')),
  ]);
  walk(t, 'what is warmed at rest', OPEN, [
    PHASES, FOLDING, ...yesNo('canPrepare'), less([st(), st({ colorSym: true }), st({ F: 1 })], [st(), st({ colorSym: true }), st({ F: 1 }), st({ cuts: 1 })]), ...yesNo('decomposing', 'marks'), less([DISC, UHP, PLANE], [DISC, UHP, PLANE, RIEMANN]), ...yesNo('warmLine'),
    ...more([P('chain'), P('commas')]),
  ], { must: ['a warming set', 'folding painter warmed', 'marks walked ahead', 'play warmed'] });
  walk(t, 'the warming\'s timer', { ...OPEN, marks: true }, [
    ...yesNo('model3', 'sameKey3', 'moving3'), each('glide3', null, THING), each('play3', null, THING), [CANNOT, FOLDING[1], SHARP], [DISC, UHP], ...yesNo('canPrepare'), ...more([P('chain'), P('commas')]),
  ], { must: ['folding painter warmed', 'marks walked ahead'] });
});

// ── every input at once, at random ──
function mulberry(a) { return () => { let t = (a += 0x6D2B79F5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ANY = {
  kind: ['H', 'H', 'H', 'E', 'E', 'S', 'B'], st: ST, euclid: [false, true], zoom: [0.5, 0.6, 1, 1, 1.05, 1.1, 1.2],
  marks: [false, true], decomposing: [false, true], pane: [false, false, true], sel: Object.values(SEL), active: [null, null, 0, 3], preview: [null, THING], probe: [null, null, THING],
  shown2: [false, true], stExtra: [0, 0, 1, 2, 3], bands3: [false, true], dpr: [0, 1, 2, 2, 3], twice: [false, false, true], turned: [false, true], dark: [true, true, false], lodInfo: [0, 0, 1, 2, 3, 4, 5], rBase: [3, 3, 0],
  motion: Object.values(MOTION), glide: [null, null, THING], pendingSlide: [null, null, THING], zoomChanged: [false, true], inLodStill: [false, false, true], preRaw: [null, THING], allowOnlyLines: [false, true],
  slideUntil: [900, 1000, 1100], sinceMoved: [0, 100, 179, 180, 400], tick: [0, 1],
  moving: [false, true], moving2: [false, true], moving3: [false, true], holding: [false, true], play: [null, null, THING], play2: [null, THING], play3: [null, THING], glide3: [null, THING], model3: [true, true, false], sameKey3: [true, true, false],
  flagDomainGL: [true, true, false], flagSphereGL: [true, false], flagCommasGlRest: [true, false], flagSliderWorker: [true, false],
  hasFolding: [true, true, false], folding: [false, true, true], hasCrisp: [true, true, false], crisp: [false, true], hasCoarse: [true, true, false], coarse: [false, false, true], cellArea: [0, 0.5, 1, 2], ringOrders: [false, true], laid: [false, true],
  chainGL: [false, true], glDrew: [true, false], fading: [false, false, true], fading2: [false, true], canCarryNames: [false, true], structuralOverlay: [false, true], tagsSeeded: [false, true],
  hasReproject: [true, true, false], canReproject: [false, true, true], canReproject2: [false, true], travelPx: [0.5, 0.75, 1, 1.5, 2], mobile: [false, true], reprojectOk: [true, false], rpx: [290, 298, 300],
  canWarmMarks: [true, false], canPrepare: [true, false], warmLine: [true, false],
  collarForCase: [0, 1, 2, 3], collarFast: [false, true], workerKeyCase: [0, 1, 2, 3], workerFast: [false, true], workerCollar: [false, true],
  hasAnchor: [false, true, true], anchorKeySame: [true, true, false], anchorGeoSame: [true, true, false], anchorMovesSame: [true, true, false], anchorFullDisc: [true, true, false], anchorZoom: [1, 1, 1.1, 0.84], anchorAcc: ACC, anchorReused: [0, 1, 2],
  markUnitsSame: [false, true], markUnitsCached: [false, true], jsEma: [0, 4.5, 5], lod: [0, 0.2, 0.5], drsTier: [0, 1, 2],
  builtOnlyLines: [false, true], builtFixed: [false, true], builtOnlyLines2: [false, true], builtFixed2: [false, true],
};
const ANY_KEYS = Object.keys(ANY);
// a drag over the whole disc with the sharp picture in hand: a path behind some twenty doors, which a walk at random
// would hardly ever go through
const DRAG = {
  kind: 'H', pane: false, probe: null, pendingSlide: null, inLodStill: false, slideUntil: 900, sel: SEL.none, active: null, preview: null, decomposing: false, fading: false,
  moving: true, hasAnchor: true, anchorKeySame: true, anchorGeoSame: true, anchorMovesSame: true, anchorFullDisc: true, hasReproject: true, canReproject: true,
};
/** A combination at random, laid in the one record. */
function anyX(rnd) {
  const x = Object.assign(WORK, PLAIN);
  for (let i = 0; i < ANY_KEYS.length; i++) { const k = ANY_KEYS[i], v = ANY[k]; x[k] = v[(rnd() * v.length) | 0]; }
  Object.assign(x, ALL_PRINTS[(rnd() * ALL_PRINTS.length) | 0]);
  if (rnd() < 0.2) { Object.assign(x, DRAG, rnd() < 0.5 ? P('weave') : P('kagome')); if (rnd() < 0.5) x.zoom = x.anchorZoom; }
  if (x.kind === 'H') { x.chart = x.chartKind = ['disc', 'klein', 'uhp'][(rnd() * 3) | 0]; }
  else if (x.kind === 'E') { x.chart = x.euclidChart = VIEWS_E[(rnd() * VIEWS_E.length) | 0].chart; x.chartKind = ['disc', 'klein', 'uhp'][(rnd() * 3) | 0]; x.frieze = rnd() < 0.15; x.rosette = rnd() < 0.15; }
  else x.chart = 'globe';
  X = x;
  model();
  return x;
}
const OFTEN = ['world:bad', 'world:sphere', 'world:plane', 'painter:folding', 'painter:strands', 'reproject:turn', 'reproject:zoom', 'shown again', 'could not be shown again', 'the rest\'s redraw came',
  'scene:none', 'scene:only-lines', 'scene:full', 'commas:none', 'commas:fixed', 'commas:fitted', 'anchor kept', 'mark units made',
  'a warming set', 'play warmed', 'sent to the worker', 'collar:worker', 'collar:walk', 'collar:kept', 'a second frame', 'a probe answered'];
const SELDOM = ['reproject:fast-drag', 'scene:marks-only', 'drawn again, by the other painter', 'folding painter warmed', 'sphere marks warmed'];   // (the walks above reach these; at random, the deep run does.
// The marks' scene walked ahead comes once in some forty million at random: the walks reach it, the deep run's six million do not)
const EVERYWHERE = DEEP ? [...OFTEN, ...SELDOM] : OFTEN;

test('the plan is what draw2 decided: every input at once, at random', (t) => {
  const rnd = mulberry(20261213), count = DEEP ? 6000000 : 25000;
  uncover();
  for (let i = 0; i < count; i++) {
    anyX(rnd);
    if (!both(legacy, planned)) assert.fail(`at random, combination ${i}: the plan and draw2 as it stood part ways\n${tell(legacy, planned)}`);
  }
  TOTAL += count;
  for (const what of EVERYWHERE) assert.ok(COVER[what] > 0, `the random walk never reached "${what}"`);
  t.diagnostic(`at random: ${count} combinations of all ${ANY_KEYS.length + 13} inputs; reached: ${EVERYWHERE.map((w) => `${w} ${COVER[w]}`).join(', ')}`);
});

test('the plan is what the stage \'pattern.render\' decided: may draw2 be left out of a frame of the fluid\'s, and what follows', (t) => {
  const stage = { bodies: [legacyStage, plannedStage] };
  // is the picture at rest (five things), and the thirteen that must hold besides
  const rest = [...yesNo('moving'), each('glide', null, THING), each('play', null, THING), each('pendingSlide', null, THING), each('sinceMoved', 100, 179, 179.75, 180, 180.25, 400)];
  const besides = [
    ...yesNo('inLodStill', 'structuralOverlay', 'marks'), each('sel', SEL.none, SEL.feature), each('active', null, 0), each('preview', null, THING), each('probe', null, THING),
    ...yesNo('fading', 'decomposing', 'tagsSeeded', 'hadSlide'), each('slideUntil', 900, 1000, 1100), ...yesNo('didMove', 'zoomChanged'),
  ];
  if (DEEP) walk(t, 'the fluid\'s frame: the whole product of its nineteen inputs', {}, [...rest, ...besides], { ...stage, must: ['draw2 left out', 'draw2 not left out'] });
  else {
    walk(t, 'the fluid\'s frame: is the picture at rest', { slideUntil: 1100 }, [...rest, ...yesNo('marks', 'hadSlide', 'didMove'), each('tick', 0, 1)], { ...stage, must: ['draw2 left out', 'draw2 not left out'] });
    walk(t, 'the fluid\'s frame: the thirteen that must hold besides, at rest and not', {}, [each('sinceMoved', 100, 400), ...besides], { ...stage, must: ['draw2 left out', 'draw2 not left out'] });
  }
  // (the slide's end a quarter of a millisecond on each side of the clock, the rest holding besides: the review of
  // plan/pattern's F1, a number moved by a hair)
  walk(t, 'the fluid\'s frame: the slide\'s end by a hair', {}, [each('slideUntil', 999.75, 1000, 1000.25), ...yesNo('hadSlide', 'didMove', 'zoomChanged'), each('sinceMoved', 100, 400)], { ...stage, must: ['draw2 left out', 'draw2 not left out'] });
  walk(t, 'the fluid\'s frame: what follows, draw2 with what it is handed or the rest\'s redraw', { slideUntil: 1100 }, [
    ...yesNo('moved0Same', 'hadSlide', 'didMove', 'marks', 'moving'), each('motion', null, MOTION.slide), each('sinceMoved', 0, 100, 179, 400), each('tick', 0, 1),
  ], { ...stage, must: ['draw2 left out', 'draw2 called by the stage', 'the rest\'s redraw came'] });
});

// ══════════════════════════════════════ the check can fail ═══════════════════════════════════════════════════════
// A plan spoiled in one place, the rest as it is. `over`: a stage whose result has a field changed. The last three ask
// otherwise than draw2 did, and decide the same.
const over = (stageName, change) => ({ ...plan, [stageName]: (...args) => {
  const made = plan[stageName](...args);
  if (made && typeof made.next === 'function') return (function* () { const r = yield* made; return Object.freeze({ ...r, ...change(r, ...args) }); })();
  return Object.freeze({ ...made, ...change(made, ...args) });
} });
const SPOILED = {
  'the folding painter where the other was planned, and the other where it was': over('planPainter', (r) => ({ useDomainGLNow: !r.useDomainGLNow })),
  'a rest that begins a millisecond late': { ...plan, planPhase: (h) => plan.planPhase({ ...h, restAfter: h.restAfter + 1 }) },
  'no scene where one was planned': over('planScene', (r) => (r.scene === 'full' && !r.needMarkUnitsNow ? { scene: 'none' } : {})),
  'the marks\' scene where the whole one was planned': over('planScene', (r) => (r.needOverlayScene && !r.marksAlone ? { marksAlone: true } : {})),
  'the sharp picture shown again where it was not to be': over('planReproject', (r) => (r.mayReproject && !r.reproject ? { reproject: true } : {})),
  'the collar never made anew': over('planCollar', () => ({ builtCollars: false, source: 'kept' })),
  'the names not carried': over('planScene', (r) => (r.carryNames ? { carryNames: false } : {})),
  'the lever of the scene of lines let go': over('planDraw', (r) => ({ lod: r.lod === 0.3 ? 0.2 : r.lod })),
  'the sharp picture kept as one of the whole disc when it is not': over('planAnchor', (r) => (r.keep ? { fullDisc: true } : {})),
  'the sphere\'s scene always walked': over('planSphere', () => ({ skipViewScene: false })),
  'the frame\'s time fed to the average while the collar was made': { ...plan, planLoad: (l) => plan.planLoad({ ...l, builtCollars: false, collarsMs: 0 }) },
  'the folding painter asked whether it is coarse, where draw2 did not ask': { ...plan, planPainter: (v, phase) => (function* () {
    const steps = plan.planPainter(v, phase); let s = steps.next(), once = false;
    while (!s.done) { const q = s.value, answer = yield q; if (q === 'crisp' && !once) { once = true; yield 'coarse'; } s = steps.next(answer); }
    return s.value;
  })() },
  'the pane not asked whether a name is fading, where draw2 asked': { ...plan, planLines: (v, phase) => (function* () {
    const steps = plan.planLines(v, phase); let s = steps.next();
    while (!s.done) s = steps.next(s.value === 'fading' ? X.fading : yield s.value);
    return s.value;
  })() },
  'the clock read before the sphere is known to be still': { ...plan, planSphereRest: (s0) => (function* () {
    yield 'sinceMoved';
    return yield* plan.planSphereRest(s0);
  })() },
};

test('a plan spoiled in one place is found, whichever place', (t) => {
  const found = [];
  const lookFor = () => {
    const rnd = mulberry(7);
    for (let i = 0; i < 12000; i++) { anyX(rnd); if (!both(legacy, planned)) return `at random, combination ${i}`; }
    // ... and where at random is seldom: the Clocks' names that ride, a collar made while the picture moves
    let where = null;
    const look = (name, background, axes) => { product(background, axes, () => { if (!where && !both(legacy, planned)) where = name; }); };
    look('among the names that ride', { ...P('clocks'), moving: true, moving2: true, sinceMoved: 0, decomposing: true, motion: MOTION.slide }, [...yesNo('tagsSeeded', 'canCarryNames', 'structuralOverlay')]);
    look('among the collars made in motion', { moving: true, moving2: true, motion: MOTION.slide }, [each('collarForCase', 0, 3), each('tick', 0, 1), each('jsEma', 0, 8)]);
    return where;
  };
  for (const [what, spoiled] of Object.entries(SPOILED)) {
    usePlan(spoiled);
    try {
      const where = lookFor();
      assert.ok(where, `spoiled (${what}), and nothing showed it`);
      found.push(`${what}: ${where}`);
    } finally { usePlan(plan); }
  }
  anyX(mulberry(1)); assert.ok(both(legacy, planned), 'unspoiled, the two agree again');
  t.diagnostic(`${found.length} spoilings, each found. ${found.join('; ')}`);
});

// ══════════════════════════════════════ the plan as a tool reads it ══════════════════════════════════════════════
test('a stage\'s result is a frozen record of plain values, and a stage asks what its list says and nothing else', () => {
  const STEPS = ['planCanvas', 'planCollar', 'planSphere', 'planSphereRest', 'planPhase', 'planPainter', 'planReproject', 'planLines', 'planScene', 'planFallback', 'planAnchor', 'planLoad', 'planWarmDue', 'planPlayWarm', 'planFluidSkip'];
  const DIRECT = ['planBase', 'planSphereWarm', 'planTiler', 'planDraw', 'planRedraw', 'planWarm'];
  assert.deepEqual(Object.keys(plan).filter((k) => k.startsWith('plan')).sort(), [...STEPS, ...DIRECT].sort(), 'every stage is on one of the two lists');
  const asked = Object.fromEntries(STEPS.map((s) => [s, new Set()]));
  const plain = (r, where) => {
    if (typeof r === 'string') return;
    assert.ok(r && Object.getPrototypeOf(r) === Object.prototype && Object.isFrozen(r), `${where}: a frozen plain record`);
    for (const [k, v] of Object.entries(r)) assert.ok(v === null || ['boolean', 'number', 'string', 'undefined'].includes(typeof v), `${where}.${k} is a plain value (${typeof v})`);
  };
  const watched = { ...plan };
  for (const s of DIRECT) watched[s] = (...args) => { const r = plan[s](...args); plain(r, s); return r; };
  for (const s of STEPS) {
    assert.ok(Object.isFrozen(plan[s].asks) && plan[s].asks.length > 0, `${s}.asks`);
    watched[s] = (...args) => Object.assign(plan[s](...args), { stageName: s });
  }
  watched.ask = (steps, page) => {
    const name = steps.stageName;
    const r = plan.ask(steps, new Proxy(page, { get: (target, q) => { assert.ok(plan[name].asks.includes(q), `${name} asks "${String(q)}", which is not on its list`); asked[name].add(q); return target[q]; } }));
    plain(r, name);
    return r;
  };
  usePlan(watched);
  try {
    const rnd = mulberry(99);
    for (let i = 0; i < (DEEP ? 200000 : 8000); i++) { anyX(rnd); assert.ok(both(legacy, planned), 'watched, the two still agree'); }
    // (what a walk at random seldom comes to: the folding painter that did not draw, the sharp picture kept, the warming's timer)
    product({ ...OPEN, ...SHARP }, [...yesNo('glDrew', 'canReproject2'), PHASES, [DISC, UHP]], () => { assert.ok(both(legacy, planned)); });
    // (the Clocks' names that ride, and the fluid's frame: reached on purpose)
    product({ ...P('clocks'), moving: true, moving2: true, sinceMoved: 0, decomposing: true, motion: MOTION.slide }, [...yesNo('tagsSeeded', 'canCarryNames')], () => { assert.ok(both(legacy, planned)); });
    product({ slideUntil: 1100 }, [...yesNo('tagsSeeded', 'decomposing')], () => { assert.ok(both(legacyStage, plannedStage)); });
    // (the fluid asked for its domain: a print of the fluid's; and the scene of lines alone, with the scissors on)
    product({ ...P('jets', true) }, [...yesNo('fluidHasDomain')], () => { assert.ok(both(legacy, planned)); });
    product({ allowOnlyLines: true, ...P('jets', true), ...IN_MOTION }, [...yesNo('decomposing', 'tagsSeeded')], () => { assert.ok(both(legacy, planned)); });
  } finally { usePlan(plan); }
  for (const s of STEPS) assert.deepEqual([...asked[s]].sort(), [...plan[s].asks].sort(), `${s}: every question on its list was asked somewhere, and no other`);
});

test('settle gives a stage every answer as a plain value, and says which one is missing', () => {
  const view = {
    kind: 'H', st: { cuts: { a: 1 } }, euclid: false, encKey: 'k', chart: 'disc', chartKind: 'disc', euclidChart: 'plane', frieze: false, rosette: false, zoom: 1,
    print: 'commas', figured: true, woven: false, motif: false, scrollLayout: false, fluidOn: false, marks: true, decomposing: true, pane: false,
    selected: 0, active: null, preview: null, probe: null, motion: null, pendingSlide: null, zoomChanged: false, sliding: false, inLodStill: false, preRaw: null, allowOnlyLines: false,
    hasFolding: true, domainGL: true, commasGlRest: true,
  };
  const heard = [];
  const phase = plan.settle(plan.planPhase({ motion: null, glide: null, pendingSlide: null, zoomChanged: false, sinceMoved: 500, restAfter: 180 }), { moving: false, holding: false, play: null }, (q) => heard.push(q));
  assert.deepEqual(phase, { movingOverlay: false, rest: true });
  assert.deepEqual(heard, ['moving', 'holding', 'play', 'moving', 'holding', 'play'], 'the hand is asked twice over, as draw2 asked it');
  // the scissors on, a cut, a print with figures: the other painter, unless the cell is one of the small ones
  const answers = { folding: true, crisp: true, ringOrders: false, coarse: false, laid: false };
  const small = plan.settle(plan.planPainter(view, phase), { ...answers, cellArea: 0.5 }), large = plan.settle(plan.planPainter(view, phase), { ...answers, cellArea: 4.2 });
  assert.equal(small.painter, 'folding'); assert.equal(small.strandsOnly, false);
  assert.equal(large.painter, 'strands'); assert.equal(large.strandsOnly, true);
  assert.throws(() => plan.settle(plan.planPainter(view, phase), answers), /the plan asks "cellArea", and no answer was given/);
  assert.throws(() => plan.ask(plan.planPainter(view, phase), { folding: () => true }), /the plan asks "crisp", and the page was given no answer to it/);
  // where the marks are is asked of the folding painter where it draws a round chart with marks: laid over its picture they want their list, and at rest both its pictures of the cell are made
  const marked = (more, laid) => { heard.length = 0; const v = { ...view, decomposing: false, marks: true, ...more }, painter = plan.settle(plan.planPainter(v, phase), { ...answers, cellArea: 0.5, laid }, (q) => heard.push(q)); return [heard.includes('laid'), painter.marksLaid, plan.settle(plan.planScene(v, phase, painter, { useOnlyLines: false }, { cones: 0, cuts: 0, markUnitsFor: '', markUnits: null }), { fading: false, structuralOverlay: false, tagsSeeded: false, canCarryNames: false }).marksOverUhp, painter]; };
  assert.deepEqual([marked({}, true), marked({}, false), marked({ chart: 'klein', chartKind: 'klein' }, true), marked({ marks: false }, true), marked({ chart: 'uhp', chartKind: 'uhp' }, true)].map((r) => r.slice(0, 3)), [[true, true, true], [true, false, false], [true, true, true], [false, false, false], [false, false, true]]);
  for (const laid of [true, false]) { const [, , over, painter] = marked({}, laid), w = plan.planWarm({ ...view, decomposing: false, marks: true }, phase, painter, { marksOverUhp: over }, { canPrepare: true }); assert.deepEqual([w.folding, w.marksAhead], [true, !laid], `laid ${laid}`); }
  // a painter that cannot be asked is not asked
  heard.length = 0;
  const away = plan.settle(plan.planPainter({ ...view, hasFolding: false, decomposing: false }, phase), { ringOrders: false }, (q) => heard.push(q));
  assert.equal(away.painter, 'strands'); assert.deepEqual(heard, ['ringOrders'], 'only the rings of a rest are looked for');
});

test('a finer part of a picture that the Surface wears is drawn by whoever drew the picture, where that one can as sharply', () => {
  const view = {
    kind: 'H', st: {}, chart: 'disc', chartKind: 'disc', euclidChart: 'plane', zoom: 1, print: 'chain', figured: false, woven: false, fluidOn: false, marks: false, decomposing: false, pane: false, probe: null, sliding: false, inLodStill: false, hasFolding: true, domainGL: true, commasGlRest: true, worn: true,
  }, by = (more, crisp) => plan.settle(plan.planPainter({ ...view, ...more }, { rest: true, movingOverlay: false }), { folding: true, crisp, coarse: false, ringOrders: false }).painter;
  assert.equal(by({}, true), 'strands', 'the tile\'s own picture has its bands by the plane\'s measure, which the folding painter has not');
  for (const print of ['chain', 'rings', 'pebbles']) { assert.equal(by({ print, refolds: true }, true), 'folding', print); assert.equal(by({ print, refolds: true }, false), 'strands', print); }
});

// ══════════════════════════════════════ the real draw2, on real surfaces ═════════════════════════════════════════
// planned() above is a copy of draw2's body, and the fakes stand for its imports. Here src/page-loop.js runs as the
// page has it: its own imports, its own neighbours, its own state, on models the page can open. Of it only what
// leaves it can be seen: every call to the page, the pane, Play, the clock and the timers, and what the builders and
// the painters are handed. That is set against legacy() on the same combination, one frame or two in a row.
const QUIET = { pane: false, probe: null, pendingSlide: null, inLodStill: false, slideUntil: 900, sel: SEL.none, active: null, preview: null, decomposing: false, fading: false };   // nothing chosen, nothing pending
const SURFACES = ['k=3333', 'k=237', 'k=*237', 'k=*2223', 'k=2222f', 'k=23f', 'k=ff', 'k=oo', 'k=*442', 'k=333', 'k=2222', 'k=22x', 'k=532', 'k=*532', 'k=7*', 'k=23'];

test('the real draw2, on surfaces the page opens, does and asks what draw2 did before the plan', (t) => {
  globalThis.window = window;
  globalThis.__perfRealNow = () => 0;                      // (perf.js times its spans by a clock of its own here, and leaves the frame's alone)
  t.after(() => { delete globalThis.window; delete globalThis.__perfRealNow; });
  // (the runner keeps every call of a mocked function, with where it was called from: they are let go as the frames
  // pass, or four hundred thousand frames of the deep run keep four gigabytes of them)
  const mocked = [
    t.mock.method(globalThis, 'setTimeout', setTimeoutFake), t.mock.method(globalThis, 'clearTimeout', clearTimeoutFake), t.mock.method(globalThis.performance, 'now', clock),
    t.mock.method(loop, 'request', () => {}), t.mock.method(geoWorkerReal, 'warmUp', geoWorker.warmUp), t.mock.method(geoWorkerReal, 'submit', geoWorker.submit),
  ];
  X = Object.assign(WORK, PLAIN); X.m = decode('k=3333');
  const pageLoop = createPageLoop(withPage({
    disc, fluid, playCtrl, paneBridge, pageFidelity, spans: {}, finishChainGl,
    sceneCtrl: { wv, weaveOf, chainOf, buildSceneForCurrent, sceneRadius: () => 4, sceneEnd: () => 4 },
    getModel, getFeats, getFeatAt, getPrint, getSel, getActive, getPv, getProbe, setProbe, getMoves, getMovedAt, getChartKind, getSphereChart, getUhpAngle, getRiemannView,
    getPatZoom, getSlideUntil, getPendingSlide, getGlide, getSharpAnchor, setSharpAnchor, getCollar, setCollar, getCollarFor, setCollarFor, getCollarFast, setCollarFast,
    getSc, setSc, setScStale, getTagsSeeded, setTagsSeeded, setDirty2, getCutInkCached, ensureGeoFresh, ensureCommas, figureTheta, activeChart, activeEuclidChart, isFrieze, isRosette, isDark,
    shown2, isPaneSeen, isDecomposing, fluidy, strandy, woven, figured, styleOf, marksOn, carvedSide, hint, movedInSight, getTimes, isFeat, schedulePlayWarm: deps.schedulePlayWarm,
  }));
  const own = {
    fstate: pageLoop.fstate, lodGov: pageLoop.lodGov, draw2: pageLoop.draw2In,
    reset() { pageLoop.setInLodStill(X.inLodStill); pageLoop.invalidateMarkUnits(); pageLoop.invalidateSphereCaches(); pageLoop.draw2In.warmedKey = ''; },
  };
  const models = SURFACES.map((s) => decode(s)).flatMap((m) => (m.kind === 'H' && !m.st.elementary ? [m, { ...m, st: { ...m.st, colorSym: { basis: 1 } } }] : [m]));
  for (const m of models) assert.ok(!m._tiler, 'a model fresh from its address has no list of tiles yet');
  const encKeys = new Map(models.map((m) => [m, encodeModel(m)]));
  const rnd = mulberry(424242), count = DEEP ? 400000 : 5000;
  const flags = {}, kinds = {};
  FULL = false;
  uncover();
  try {
    for (let i = 0; i < count; i++) {
      const x = anyX(rnd), m = models[(rnd() * models.length) | 0];
      // what a real surface settles: its kind, its state, what is asked of it
      Object.assign(x, { m, kind: m.kind, st: m.st, euclid: m.euclid, encKey: encKeys.get(m), frieze: !!(m.kind === 'E' && m.st.frieze), rosette: !!(m.kind === 'E' && m.st.rosette) });
      if (m.kind === 'H') x.chart = x.chartKind = ['disc', 'klein', 'uhp'][(rnd() * 3) | 0];
      else if (m.kind === 'E') x.chart = x.euclidChart = ['plane', 'proj', 'riemann'][(rnd() * 3) | 0];
      else x.chart = 'globe';
      x.cellArea = m.kind === 'H' ? areaOfStateReal(m.st) : 0;
      if (x.motion && !x.motion.X) x.motion = MOTION.slide;
      x.travelPx = x.motion && x.motion.open > 0 ? psuMaxTravelReal(x.motion.X, x.motion.open) : 0;
      // (a walk at random seldom comes to these two: a picture the folding painter draws with no scene, and a rest with something to warm)
      const turn = rnd();
      if (turn < 0.15) Object.assign(x, QUIET, OPEN, SHARP, { marks: false, hasCrisp: true, coarse: false }, [P('chain'), P('commas'), P('pebbles')][(rnd() * 3) | 0]);
      else if (turn < 0.3) Object.assign(x, QUIET, OPEN, { folding: true, crisp: false, coarse: false, sinceMoved: 400, moving: false, holding: false, glide: null, play: null, motion: null, zoomChanged: false, canWarmMarks: true, canPrepare: true, model3: true, sameKey3: true, moving3: false, glide3: null, play3: null }, P('chain'));
      // what cannot be set from outside: the mark units in hand (none), the worker's collar (none)
      Object.assign(x, { markUnitsSame: false, markUnitsCached: false, workerKeyCase: 3, workerCollar: false, workerFast: false });
      PHASE = 0; QS = IS.qs; QN = 0; VALS = IS.vals; N = 0;
      x.structuralOverlay = pageLoop.fluidHasStructuralOverlay();
      for (const [name, v] of [['domain.gl', x.flagDomainGL], ['sphere.gl', x.flagSphereGL], ['commas.glRest', x.flagCommasGlRest], ['slider.worker', x.flagSliderWorker]]) if (flags[name] !== v) { flags[name] = v; setFlags({ [name]: v }); }
      if (!both(legacy, pageLoop.draw2, own)) assert.fail(`the real draw2, frame ${i} (${encKeys.get(m)}): it and draw2 as it stood part ways\n${tell(legacy, pageLoop.draw2, own)}`);
      kinds[m.kind] = (kinds[m.kind] || 0) + 1;
      if ((i & 255) === 255) for (const fn of mocked) fn.mock.resetCalls();
    }
  } finally { FULL = true; setFlags({ 'domain.gl': true, 'sphere.gl': true, 'commas.glRest': true, 'slider.worker': true }); }
  const must = ['the bad diagram drawn', 'drawn, the folding painter told', 'drawn, the other painter told', 'shown again', 'could not be shown again', 'scene left out', 'drawn again, by the other painter', 'the rest\'s redraw came', 'a probe answered',
    'anchor kept', 'a warming set', 'folding painter warmed', 'marks walked ahead', 'sphere marks warmed', 'play warmed', 'sent to the worker',
    // (draw2 counts what is chosen before the plan is asked what the count needs: with the marks off and no cut active, only a
    // chosen feature has the painter handed mark units. Until Sun 13 Dec 2026 test/fidelity.test.js read draw2's text for it.)
    'mark units handed for what is chosen alone'];
  for (const what of must) assert.ok(COVER[what] > 0, `the real draw2 never reached "${what}"`);
  assert.ok(!COVER.later, 'no list of tiles was made again behind the test\'s back');
  t.diagnostic(`the real draw2: ${count} frames on ${models.length} surfaces (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')}); reached: ${must.map((w) => `${w} ${COVER[w]}`).join(', ')}`);
});

// (behind the Surface the pane's canvas had its size 16 ms after the first picture that this wore, a question to a card that was at the dearest pictures there are: his ask of Wed 23 Dec 2026, "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches")
test('what is made ahead for a hand on the Pattern waits until that is in sight, and comes with the first picture at rest that is', () => {
  const ahead = (view, inSight) => {
    X = Object.assign(WORK, BASE(), view); model();
    isInSight = inSight;
    const asked = [];
    try { run(planned, [], asked); } finally { isInSight = true; }
    return [asked.slice(0, QN).filter((q) => /^disc\.(prepareGL|warm)/.test(q)), draw2.warmedKey === ''];
  };
  for (const [view, ways] of [[{}, []], [{ ...OPEN, ...SHARP, marks: true }, ['disc.warmDomainGL']], [{ kind: 'E', chart: 'plane' }, []], [{ kind: 'S', chart: 'globe', st: ST[2] ?? ST[0], marks: true }, ['disc.warmSphereMarks']]]) {
    const name = `${view.kind ?? 'H'}${view.folding ? ', by the painter that folds' : ''}`;
    assert.deepEqual(ahead(view, false), [['disc.prepareGL'], true], `${name} behind the Surface: the painter alone, which the figure may have a use for, and the rest is not taken for made`);
    assert.deepEqual(ahead(view, true), [['disc.prepareGLTargets', ...ways], false], name);
  }
});

test('how much was compared, and every named condition was seen both ways', (t) => {
  t.diagnostic(`the plan against draw2 and the stage as they stood: ${TOTAL} combinations${DEEP ? ' (the deep run)' : ''}, ${ENTRIES} things decided or done and ${ASKED} questions, each the same on both sides`);
  assert.ok(TOTAL > 100000, 'well over a hundred thousand');
  // every condition the two sides name: true somewhere and false somewhere (a name or a number: seen at all)
  const oneWay = [], never = [];
  for (const [group, names] of Object.entries(GROUPS)) names.forEach((name, i) => { const c = CENSUS[group][i]; if (c === 0) never.push(`${group}.${name}`); else if ((c & 3) && (c & 3) !== 3) oneWay.push(`${group}.${name} (only ${c & 1 ? 'true' : 'false'})`); });
  assert.deepEqual(never, [], 'a named condition no walk came to');
  assert.deepEqual(oneWay, [], 'a named condition the walks saw one way only');
  // every outcome the plan names: each of its names seen, and no other
  const label0 = (v) => (v === null ? 'null' : String(v));
  for (const [group, names] of Object.entries(GROUPS)) names.forEach((name, i) => { const want = NAMED[`${group}.${name}`]; if (want) assert.deepEqual([...NAMES_SEEN[group][i]].map(label0).sort(), want.map(label0).sort(), `${group}.${name}: every name the plan can give it was seen, and no other`); });
  t.diagnostic(`${Object.values(GROUPS).flat().length} named conditions and outcomes in ${Object.keys(GROUPS).length} groups, each seen true and false; of the ${Object.keys(NAMED).length} outcomes the plan names, every name seen (${Object.values(NAMED).flat().length} in all)`);
});
