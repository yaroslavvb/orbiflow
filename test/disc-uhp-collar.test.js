// The half-plane's collar radii, moved out of D.draw (the painters' lane P1, step 2: spec-painters.md, section 3):
// src/disc-uhp-collar.js uhpCollarInfo, with disc.js's lines around its call, set against seam f's old lines as git has
// them (test/legacy/disc-cut.mjs, seamF): THE TWIN. Every frame of every cell is played on both, each with a cache of
// its own, kept from frame to frame as the disc keeps it, and the two must do the same: the same names of `o` and of the
// scene read in the same order, the same questions of the cache and the same answers kept in it, the same hand-offs
// to setUhpCollarForTiles, every number of what is handed the same (Object.is; the radii's Float64Arrays item by item),
// and the same object handed again wherever one is.
//
// The cells are scenes of the half-plane made as the page makes them (page-scene.js buildSceneForCurrent, on a
// stand-in of the page: the rows, cusps and corners as copies with a `port`, the rims made from the edges, the walk
// culled to the picture), on sixteen hyperbolic surfaces chosen for what each has (cone points, cusps, corners,
// crowns, crosscaps, funnels, handles, mirrors), at two sizes and three views, with the collar of each print (the
// chain of collars-h.js, the outlines, rings, pebbles and ripples of prints.js), the commas' sizes, a weave, a GL
// painter drawing or not; and then those scenes changed by a seeded hand where the page's own seldom go: a feature with
// no copy (told by its rim, or by nothing), with one copy, with its copy of a port first or last, a strand whose first
// point lies farthest out, a copy with no frame, commas of every size, the pieces of a collar missing.
//
// A proof that cannot fail proves nothing: the spoilings of seam f that the pane's tape cannot tell
// (test/pane-tape.test.js, CHANGES_NOTHING: "P1 step 2's twin is its proof") are made of the module here, and the twin
// must tell each from the old lines.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { uhpCollarInfo } from '../src/disc-uhp-collar.js';
import { seamF, CUTS, BASE, AT_LANE_BASE } from './legacy/disc-cut.mjs';
import { cutFaults, cutOf, repoOf, hasCommit, sameValue, show, seeded } from '../tools/lib/plan-proof.mjs';
import { makeModel, parseSignature, featuresOf } from '../src/model.js';
import { createSceneHelper, rimsMapToCollar } from '../src/page-scene.js';
import { rims as collarRims } from '../src/collars-h.js';
import { printOf, voronoiOutlineOf } from '../src/prints.js';
import { sizesFor } from '../src/commas.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEGACY = path.join(ROOT, 'test', 'legacy', 'disc-cut.mjs');
const MODULE = path.join(ROOT, 'src', 'disc-uhp-collar.js');

// ---------------------------------------------------------------------------------------------------- the cut

test('the legacy file (seam f, the lets\' first values, D.blurInfo, D.lodState) holds the old lines as git has them at 791c7f8, and they are the lines aa7e4bf had, which P1 moved', (t) => {
  const repo = repoOf(LEGACY);
  const r = cutFaults({ legacyText: fs.readFileSync(LEGACY, 'utf8'), levers: CUTS, base: BASE, repo });
  assert.deepEqual(r.faults, []);
  if (r.skipped) { t.skip(r.skipped); return; }
  assert.ok(r.compared >= Object.keys(CUTS).length, 'a block was not set against git');
  if (!hasCommit(repo, AT_LANE_BASE.commit)) { t.skip(`git has no ${AT_LANE_BASE.commit} here`); return; }
  for (const name of Object.keys(CUTS)) if (AT_LANE_BASE[name]) assert.deepEqual(cutOf(repo, AT_LANE_BASE.commit, AT_LANE_BASE[name]), cutOf(repo, BASE, CUTS[name].from), `${name}: the lines at ${AT_LANE_BASE.commit} are not those at ${BASE}`);
});

// ---------------------------------------------------------------------------------------------------- the new side

/** disc.js's lines around the call (in drawPlane), as they stand there: the pane's tape holds them in disc.js. */
const around = (uhpCollarInfo) => ({ o, isUhp, over, sc, byF, n, RIB, usedGL, uhpCollarInfoCache, setUhpCollarForTiles }) => {
  if (o.kind === 'H' && isUhp && !over && sc && sc.tiles) {
    const info = uhpCollarInfo(o, sc, byF, n, RIB, usedGL, uhpCollarInfoCache);
    if (info) setUhpCollarForTiles(sc.tiles, info);
  }
};

// ---------------------------------------------------------------------------------------------------- the cells

const SURFACES = ['3333', '23∞', '2*23', '*3×', 'f*', 'ff', 'oo', '2o', '*2223', '22*2', '33f', 'o*', '*2∞3', '4*3', '33∞', '237'];
const PANES = [[900, 700], [412, 640]];
const VIEWS = [{ angle: 0, zoom: 1, R: 4.2 }, { angle: 0.3, zoom: 2.5, R: 3.4 }, { angle: -0.7, zoom: 0.6, R: 5.2 }];
const PRINTS = ['chain', 'outlines', 'rings', 'pebbles', 'ripples'];
const WEAVE = Object.freeze([{ color: '#445566', lines: [], on: false, over: [], classes: [] }]);

/** A surface as the page holds it: its features, the crown's corners counted after them, a collar for each print. */
function surfaceOf(sig) {
  const m = makeModel(parseSignature(sig));
  assert.equal(m.kind, 'H', `${sig} is a surface of the hyperbolic plane`);
  const feats = featuresOf(m), featAt = new Map(feats.map((x) => [x.key, x]));
  const extra = !m.st.mirrorDouble ? m.st.corners || [] : [];
  const starts = {};
  for (const x of feats) starts[x.key] = 0;
  const collars = { chain: rimsMapToCollar(collarRims(m, starts), feats) };
  const outlines = voronoiOutlineOf(m, starts);
  collars.outlines = feats.map((x) => outlines[x.key] || null);
  collars.outlines.outlineOnly = true;
  for (const k of ['rings', 'pebbles', 'ripples']) { const made = printOf(m, starts, k); collars[k] = feats.map((x) => made[x.key] || null); }
  const n = feats.length + extra.length;
  const sizes = sizesFor(m);
  const commas = { polys: Array.from({ length: n }, (_, f) => [[0.05 + 0.01 * f, 0], [0.12, 0.04], [0.16, 0]]), frames: [], size: Array.from({ length: n }, (_, f) => (f < sizes.length ? sizes[f] : 0.62)), usesRims: [] };
  const out = { sig, m, feats, featAt, n, collars, commas, scenes: [] };
  for (const pane of PANES) for (const view of VIEWS) out.scenes.push(sceneOf(out, pane, view));
  return out;
}

/** A scene of the half-plane as page-scene.js makes it for the page, on a stand-in of the page and its disc. */
function sceneOf(s, [W, H], { angle, zoom, R }) {
  const { m, feats, featAt } = s;
  let got = null;
  const disc = { chainGL: () => true, rect: () => ({ width: W, height: H }), Rpx: () => 0.5 * Math.min(W, H) * zoom, radius: () => R, cornerAt: () => Infinity, hasChainGL: () => true, cellScale: 1 };
  const deps = {
    page: {
      view: { m, moves: 0, feats, featAt, chartKind: 'uhp', uhpAngle: angle, patZoom: zoom },
      choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'surface' }, pane: { collar: s.collars.chain },
      print: { kind: 'chain', corner: [], size: [], cornerSize: [] },
    },
    ensureGeoFresh() {}, setSceneState: (sc) => { got = sc; },
    getDisc: () => disc, getFluid: () => ({ hasDomain: () => false }),
    getLodGov: () => ({ jsEma: 0, lod: 0, hasDir: false }), getGovernor: () => null, isPaneOn: () => false, isInLodStill: () => false,
    both: () => false, fluidy: () => false, marksOn: () => true,
    strandy: () => true, fluidHasStructuralOverlay: () => false, figured: () => false, figureTheta: () => feats.map(() => 0),
    ensureCommas() {}, layCorners() {}, activeEuclidChart: () => 'plane', isFrieze: () => false, isRosette: () => false, styleOf: () => 'commas', say() {},
  };
  createSceneHelper(deps).buildSceneForCurrent(null, false, false, false);
  assert.ok(got && got.tiles, `${s.sig}: a scene with its tiles`);
  return got;
}

/** The copies by feature, as D.draw makes them. */
function byFOf(sc, n) {
  const byF = Array.from({ length: n }, () => []);
  for (const c of sc.cones) byF[c.f].push(c);
  return byF;
}

/** A frame: what D.draw has where seam f stands (`commas` said as undefined is no commas, not the surface's). */
const frameOf = (s, sc, opts = {}) => {
  const { collar = [], weave = null, usedGL = true, isUhp = true, over = false, kind = 'H', n = s.n, byF = null, RIB = 0.075 } = opts;
  const commas = 'commas' in opts ? opts.commas : s.commas;
  return { o: { kind, collar, commas, weave }, isUhp, over, sc, byF: byF || byFOf(sc, n), n, RIB, usedGL };
};

/** The page's frames on each of its scenes, one cache kept through them all as the disc keeps it. */
function pageCell(s) {
  const frames = [];
  for (const sc of s.scenes) {
    const byF = byFOf(sc, s.n);
    for (const print of PRINTS) {
      for (const [usedGL, weave, commas] of [[true, null, s.commas], [true, null, s.commas], [false, null, s.commas], [false, WEAVE, s.commas], [true, WEAVE, s.commas], [true, null, { polys: [], frames: [], size: [], usesRims: [] }]]) {
        frames.push(frameOf(s, sc, { collar: s.collars[print], usedGL, weave, commas, byF }));
      }
    }
    // (no collar: the commas are the key; a weave alone; nothing; and frames seam f does not run on)
    frames.push(frameOf(s, sc, { byF }), frameOf(s, sc, { byF, usedGL: false }), frameOf(s, sc, { byF, commas: undefined, weave: WEAVE }));
    frames.push(frameOf(s, sc, { byF, commas: { polys: null, size: s.commas.size }, weave: WEAVE, usedGL: false }), frameOf(s, sc, { byF, commas: undefined }));
    frames.push(frameOf(s, sc, { byF, collar: s.collars.chain, isUhp: false }), frameOf(s, sc, { byF, collar: s.collars.chain, over: true }), frameOf(s, sc, { byF, collar: s.collars.chain, kind: 'E' }));
    frames.push(frameOf(s, { ...sc, tiles: null }, { byF, collar: s.collars.chain }), frameOf(s, null, { byF, collar: s.collars.chain }));
  }
  return frames;
}

/** An array's own names that are no index (a strand's `rib`, `open`, `reach`…; a group's `strands`), put on another. */
function withPropsOf(out, src) {
  for (const k of Object.keys(src)) if (!/^\d+$/.test(k)) out[k] = src[k];
  return out;
}

/** A copy of a strand with its points turned so that the one farthest out comes first. */
function farthestFirst(poly) {
  if (!poly || !poly.length) return poly;
  let k = 0;
  for (let i = 1; i < poly.length; i++) if (poly[i] && (!poly[k] || poly[i][2] > poly[k][2])) k = i;
  return withPropsOf(poly.map((_, i) => poly[(i + k) % poly.length]), poly);
}

/** The scenes changed by a seeded hand: cells of a few frames, each with caches of its own. */
function handCells(s, rnd, count) {
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const scenes = s.scenes;
  const cells = [];
  for (let k = 0; k < count; k++) {
    const sc0 = pick(scenes);
    let cones = sc0.cones.slice(), rims = sc0.rims ? sc0.rims.slice() : sc0.rims;
    const f = Math.floor(rnd() * s.n);
    const how = pick(['none', 'one', 'portFirst', 'portLast', 'noFrame', 'rimsTurned', 'noRims', 'rimShifted', 'plain']);
    if (how === 'none') cones = cones.filter((c) => c.f !== f);
    else if (how === 'one') { let seen = false; cones = cones.filter((c) => (c.f !== f ? true : seen ? false : (seen = true))); }
    else if (how === 'portFirst' || how === 'portLast') {
      const mine = cones.filter((c) => c.f === f), rest = cones.filter((c) => c.f !== f);
      const ports = mine.filter((c) => c.port), plain = mine.filter((c) => !c.port);
      // (a plain copy made a port, or a port made plain, where the feature has copies of one kind only)
      if (!ports.length && plain.length) ports.push({ ...plain.pop(), port: true });
      if (!plain.length && ports.length > 1) { const c = { ...ports.pop() }; delete c.port; plain.push(c); }
      cones = rest.concat(how === 'portFirst' ? ports.concat(plain) : plain.concat(ports));
    } else if (how === 'noFrame') {
      const at = cones.findIndex((c) => c.f === f);
      if (at >= 0) cones[at] = { ...cones[at], [rnd() < 0.5 ? 'T' : 'p']: null };
    } else if (how === 'rimsTurned' && rims) rims.reverse();
    else if (how === 'noRims') rims = null;
    else if (how === 'rimShifted' && rims) {
      // (a rim of the feature told by a point other than its frame's middle: where the strands reach nearer it than
      // the middle, rP is under rO)
      cones = cones.filter((c) => c.f !== f);
      rims = rims.map((r) => (r && r.f === f && r.T ? { ...r, p: [r.T[0] * 0.3 + r.T[2], r.T[3] * 0.3 + r.T[5], Math.hypot(r.T[0] * 0.3 + r.T[2], r.T[3] * 0.3 + r.T[5], 1)] } : r));
    }
    const sc = { ...sc0, cones, rims };
    // the collar of a print, changed or not
    let collar = s.collars[pick(PRINTS)].slice();
    const chg = pick(['as', 'farthest', 'grouped', 'holes', 'rib', 'short', 'none']);
    if (chg === 'farthest') collar = collar.map((g) => (!g ? g : g.strands ? withPropsOf(g.map(farthestFirst), g) : farthestFirst(g)));
    else if (chg === 'grouped') collar = collar.map((g) => (!g || g.strands ? g : Object.assign([g, farthestFirst(g)], { strands: true })));
    else if (chg === 'holes') collar = collar.map((g, i) => (i === f ? null : !g ? g : g.strands ? withPropsOf([null, [], ...g], g) : withPropsOf([null, ...g.slice(1)], g)));
    else if (chg === 'rib') collar = collar.map((g) => (!g || g.strands ? g : Object.assign(withPropsOf(g.slice(), g), { rib: 0.2 + rnd() })));
    else if (chg === 'short') collar = collar.slice(0, Math.max(1, collar.length - 1));
    else if (chg === 'none') collar = [];
    // the commas, of every size
    const scale = pick([0, 0.5, 1, 2, 4, -1]);
    const sizes = s.commas.size.map((x, i) => (i === f && rnd() < 0.5 ? x * 6 : x * scale));
    // (no commas at all; commas with no list of sizes, which the page never hands; the commas' own)
    const which = rnd();
    const commas = which < 0.12 ? undefined : which < 0.2 ? { polys: s.commas.polys } : { polys: s.commas.polys, frames: [], size: sizes, usesRims: [] };
    const byF = byFOf(sc, s.n);
    const RIB = pick([0.075, 0.05, 0.2]);
    cells.push([
      frameOf(s, sc, { collar, commas, byF, RIB, usedGL: true }),
      frameOf(s, sc, { collar, commas, byF, RIB, usedGL: rnd() < 0.5 }),
      frameOf(s, sc, { collar, commas, byF, RIB, usedGL: false, weave: rnd() < 0.5 ? WEAVE : null }),
      frameOf(s, sc0, { collar, commas, byF: byFOf(sc0, s.n), RIB, usedGL: false }),
    ]);
  }
  return cells;
}

// ---------------------------------------------------------------------------------------------------- the twin

// (the objects both sides are handed, by one name each: a collar, the commas, the tiles)
const names = new WeakMap();
let named = 0;
const nameOf = (v) => { if (!v || typeof v !== 'object') return String(v); if (!names.has(v)) names.set(v, `obj${named++}`); return names.get(v); };

/**
 * The one thing in which the module has left the old lines: since Fri 25 Dec 2026 a stone at a cusp counts as far as its rim where a GL painter draws, and since Thu 31 Dec, as the 2D canvas lays the disc past it too, whoever does
 * (src/page-scene-reach.js, reachesOf; test/cusp-stones.test.js). So the old lines are handed the collar with those stones ended there. It goes by the name of the page's own, and is kept under that.
 */
const rimmed = new WeakMap(), whole = new WeakMap(), wholeOf = (collar) => whole.get(collar) || collar;
function toTheRim(frame) {
  const { collar } = frame.o, atCusp = (s) => !!(s && s.cuspE > 0);
  if (!collar || !collar.some((g) => g && g.strands && g.some(atCusp))) return frame;
  if (!rimmed.has(collar)) {
    const ended = collar.map((g) => (g && g.strands ? withPropsOf(g.map((s) => (atCusp(s) ? withPropsOf(s.slice(0, s.half), s) : s)), g) : g));
    rimmed.set(collar, ended); whole.set(ended, collar);
  }
  return { ...frame, o: { ...frame.o, collar: rimmed.get(collar) } };
}

/** One side of the twin: a seam, the cache it keeps, and the names it gives the objects it keeps or hands. */
function sideOf(seam) {
  const cache = new WeakMap(), ids = new Map();
  const idOf = (v) => { if (!v || typeof v !== 'object') return String(v); if (!ids.has(v)) ids.set(v, `#${ids.size}`); return ids.get(v); };
  return { seam, cache, idOf };
}

/** A frame played on a side: what it read, asked, kept and handed, in order. */
function play(s, frame) {
  const log = [];
  // (the collar's own name is not told of: since the Quotient of 19 Dec 2026 the module asks first whether the print is laid by tiles, and until Fri 25 Dec this test failed at that and saw nothing past it)
  const watch = (obj, name) => (obj && typeof obj === 'object' ? new Proxy(obj, { get(t, k, r) { if (k !== 'collar') log.push(`read ${name}.${String(k)}`); return Reflect.get(t, k, r); } }) : obj);
  const cache = {
    get(k) { const v = s.cache.get(wholeOf(k)); log.push(['get', nameOf(wholeOf(k)), v === undefined ? 'nothing' : s.idOf(v)]); return v; },
    set(k, v) { log.push(['set', nameOf(wholeOf(k)), s.idOf(v), v]); s.cache.set(wholeOf(k), v); return cache; },
  };
  const hand = (tiles, info) => { log.push(['hand', nameOf(tiles), s.idOf(info), info]); };
  let error = null;
  try { s.seam({ ...frame, o: watch(frame.o, 'o'), sc: watch(frame.sc, 'sc'), uhpCollarInfoCache: cache, setUhpCollarForTiles: hand }); } catch (e) { error = e; }
  return { log, error };
}

/** The first way two logs of a frame differ, or null. */
function differs(a, b) {
  if (a.error || b.error) {
    if (!(a.error && b.error && a.error.constructor === b.error.constructor && a.error.message === b.error.message)) return `one threw and not the other, or not alike: ${a.error && a.error.message} | ${b.error && b.error.message}`;
  }
  const n = Math.max(a.log.length, b.log.length);
  for (let i = 0; i < n; i++) {
    const x = a.log[i], y = b.log[i];
    if (typeof x === 'string' || typeof y === 'string') { if (x !== y) return `event ${i}: ${show(x)} | ${show(y)}`; continue; }
    if (!x || !y || x.length !== y.length) return `event ${i}: ${show(x)} | ${show(y)}`;
    for (let j = 0; j < x.length; j++) if (!sameValue(x[j], y[j])) return `event ${i} (${x[0]}), its item ${j}: ${show(x[j])} | ${show(y[j])}`;
  }
  return null;
}

/** The cells, made once: [{ sig, frames }], the page's cell of each surface and then the hand's. */
let CELLS = null;
function cellsOf() {
  if (CELLS) return CELLS;
  const rnd = seeded(20261214);
  CELLS = [];
  for (const sig of SURFACES) {
    const s = surfaceOf(sig);
    CELLS.push({ sig, frames: pageCell(s) });
    for (const frames of handCells(s, rnd, 40)) CELLS.push({ sig, frames });
  }
  return CELLS;
}

/** All cells played on the old lines and on a new seam: { frames, cells, events, handed, first } (first: the first difference). */
function twin(newSeam, { stopAtFirst = false } = {}) {
  let frames = 0, cells = 0, events = 0, handed = 0, first = null;
  for (const { sig, frames: cell } of cellsOf()) {
    cells++;
    const old = sideOf(seamF), now = sideOf(newSeam);
    for (const [i, frame] of cell.entries()) {
      frames++;
      const a = play(old, toTheRim(frame)), b = play(now, frame);
      events += a.log.length;
      handed += a.log.filter((e) => Array.isArray(e) && e[0] === 'hand').length;
      const d = differs(a, b);
      if (d && !first) first = `${sig}, cell ${cells}, frame ${i}: ${d}`;
      if (first && stopAtFirst) return { frames, cells, events, handed, first };
    }
  }
  return { frames, cells, events, handed, first };
}

test('the twin: uhpCollarInfo, with disc.js\'s lines around it, reads, asks, keeps and hands what seam f did, frame by frame', () => {
  const r = twin(around(uhpCollarInfo));
  assert.equal(r.first, null, r.first);
  // (what was played: enough of it that the cases above were met)
  assert.ok(r.frames > 6000 && r.handed > 3000, `${r.frames} frames, ${r.handed} hand-offs`);
});

// ---------------------------------------------------------------------------------------------------- the twin seen to fail

/**
 * The spoilings of seam f the pane's tape cannot tell (its scenes, pattern.js's own, have no copy with a port and no
 * rim), as test/pane-tape.test.js names them for the base's D.draw: each made of the module's text, which must hold
 * its `from` once, and each told by the twin.
 */
export const UNTOLD = Object.freeze([
  ['D.draw: 0 -> 1 #54', '!byF[f][0].port) ? rP', '!byF[f][1].port) ? rP'],
  ['D.draw: && -> || #173', 'const rUsed = (byF[f] && byF[f].length', 'const rUsed = (byF[f] || byF[f].length'],
  ['D.draw: Math.max -> Math.min #4', 'rP = sample.port ? Math.max(dP, rO) : dP;', 'rP = sample.port ? Math.min(dP, rO) : dP;'],
  ['D.draw: 0 -> 1 #52', 'for (let pi = 0, end = ', 'for (let pi = 1, end = '],
  // (and the new rule told of a GL painter alone, as it was while the 2D canvas laid no disc)
  ['a stone at a cusp', 'end = poly.cuspE > 0 ?', 'end = usedGL && poly.cuspE > 0 ?'],
  ['D.draw: === -> !== #44', 'if (sc.rims[ri] && sc.rims[ri].f === f) {', 'if (sc.rims[ri] && sc.rims[ri].f !== f) {'],
  ['D.draw: && -> || #165', 'if (sc.rims[ri] && sc.rims[ri].f === f) {', 'if (sc.rims[ri] || sc.rims[ri].f === f) {'],
  ['D.draw: if turned round #61', 'if (sc.rims[ri] && sc.rims[ri].f === f) {', 'if (!(sc.rims[ri] && sc.rims[ri].f === f)) {'],
  ['D.draw: < -> > #2', 'for (let ri = 0; ri < sc.rims.length; ri++) {', 'for (let ri = 0; ri > sc.rims.length; ri++) {'],
  ['D.draw: < -> <= #2', 'for (let ri = 0; ri < sc.rims.length; ri++) {', 'for (let ri = 0; ri <= sc.rims.length; ri++) {'],
  ['D.draw: 0 -> 1 #50', 'for (let ri = 0; ri < sc.rims.length; ri++) {', 'for (let ri = 1; ri < sc.rims.length; ri++) {'],
  ['D.draw: ! dropped #148', 'if (!sample && sc.rims) {', 'if (sample && sc.rims) {'],
]);

test('the twin tells from the old lines each spoiling of seam f the pane\'s tape cannot tell', async () => {
  const text = fs.readFileSync(MODULE, 'utf8');
  const hyp = pathToFileURL(path.join(ROOT, 'src', 'hyp.js')).href;
  for (const [id, from, to] of UNTOLD) {
    assert.equal(text.split(from).length - 1, 1, `${id}: the text to spoil is not in src/disc-uhp-collar.js once: ${from}`);
    const spoiled = text.replace(from, to).replace("from './hyp.js'", `from '${hyp}'`);
    const mod = await import(`data:text/javascript;base64,${Buffer.from(spoiled).toString('base64')}`);
    const r = twin(around(mod.uhpCollarInfo), { stopAtFirst: true });
    assert.ok(r.first, `${id}: the twin did not tell the spoiled copy from the old lines (${r.frames} frames)`);
  }
});
