// view.js — how a state of the zipping (engine.js) is drawn: every component is a flat polygon (while it is still
// a disc nobody has zipped to itself) or a ball with holes, handles and crosscaps at its sites.
//
// A LOOK goes with each component and remembers where its pieces sit, so that a zip changes as little as it can:
//   { kind: 'poly' }
//   { kind: 'ball', rims: Map(wordKey -> site), tubes: [{ a, b }], caps: [site] }
// nextLooks() carries the looks across a zip; buildScene() turns a state and its looks into a Scene.
//
// engine.js knows two zips more than are drawn here, for no patch comes to them (zipword.js, patchOf). A patch is one
// polygon, so no zip ever joins two components; and its handles are zipped last, when all that is left lies on one rim
// with a and a- in opposite senses, which puts b and b- on two rims in opposite senses too: a handle, no cross-handle.

import { Scene, addCell, roundHole, ringPoints } from '../geo/scene.js';
import { ball } from '../geo/layouts.js';
import { addEmpty, addCrosscapFeature, addTube, LINE_W } from '../geo/features.js';
import { flatSite } from '../geo/sites.js';
import { wordLines } from './draw.js';
import { addCornerPoly, regularCorners } from './parts.js';
import { THEME } from '../theme.js';

const wordKey = (rim) => rim.map((e) => e.id + (e.s > 0 ? '+' : e.s < 0 ? '-' : '!')).join(' ');
/** One key per rim of a component, in order. Two rims can carry the same word (two holes each bounded by the zip b): the second gets a suffix. */
export function rimKeys(comp) {
  const seen = new Map();
  return comp.rims.map((rim) => { const k = wordKey(rim), c = seen.get(k) || 0; seen.set(k, c + 1); return c ? k + '#' + c : k; });
}
export const isDisc = (comp) => comp.o === 0 && comp.x === 0 && comp.X === 0 && comp.rims.length === 1;

/** Where the k components stand: in a row, each in a slot { center, R }. */
export function slots(k) {
  const R = k <= 1 ? 1 : k === 2 ? 0.86 : k === 3 ? 0.66 : k === 4 ? 0.52 : 0.44, gap = 2.55 * R;
  const out = [];
  for (let i = 0; i < k; i++) out.push({ center: [(i - (k - 1) / 2) * gap, 0, 0], R });
  return { list: out, frame: { center: [0, 0, 0], radius: k <= 1 ? 1.42 : (k * gap) / 2 * 0.92 } };
}

// ---- looks
export const polyLook = () => ({ kind: 'poly' });
const bareBall = () => ({ kind: 'ball', rims: new Map(), tubes: [], caps: [] });
export const cloneLook = (l) => ({ kind: 'ball', rims: new Map(l.rims), tubes: l.tubes.map((t) => ({ ...t })), caps: l.caps.slice() });
const LAYOUT0 = ball({ n: 20 });          // only for which sites neighbour which, and how far apart
const NEIGHBOUR = LAYOUT0.sites.map((s) => new Set(s.toward.keys()));
const MATCH = [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11]];

function usedSites(look) {
  const u = new Set(look.caps);
  for (const t of look.tubes) { u.add(t.a); u.add(t.b); }
  for (const s of look.rims.values()) u.add(s);
  return u;
}
function freeSite(look, prefer = []) {
  const u = usedSites(look);
  for (const s of prefer) if (s !== undefined && !u.has(s)) return s;
  // otherwise the lowest free number: site 0 and the five round it are the tightest cluster, so the pieces of a
  // ball stay together and can all be turned to the viewer at once (ballOf)
  for (let s = 0; s < 12; s++) if (!u.has(s)) return s;
  return -1;
}
function freePair(look, prefer = null) {
  const u = usedSites(look);
  if (prefer && !u.has(prefer[0]) && !u.has(prefer[1]) && NEIGHBOUR[prefer[0]].has(prefer[1])) return prefer;
  if (prefer) for (const a of prefer) if (!u.has(a)) for (const b of NEIGHBOUR[a]) if (!u.has(b) && !prefer.includes(b)) return [a, b];
  for (const [a, b] of MATCH) if (!u.has(a) && !u.has(b)) return [a, b];
  for (let a = 0; a < 12; a++) if (!u.has(a)) for (const b of NEIGHBOUR[a]) if (!u.has(b)) return [a, b];
  return null;
}

/**
 * Give what `comp` has and the ball's `look` has not a site: handles, crosscaps, then rims. pair, sites: where to look first.
 * False when there is no room for all of it as the rest sits.
 */
function fitLook(look, comp, { pair = null, sites = [] } = {}) {
  const keys = rimKeys(comp);
  for (const k of [...look.rims.keys()]) if (!keys.includes(k)) look.rims.delete(k);
  while (look.tubes.length < comp.o) { const p = freePair(look, pair); if (!p) return false; look.tubes.push({ a: p[0], b: p[1] }); }
  while (look.caps.length < comp.x) { const s = freeSite(look, sites); if (s < 0) return false; look.caps.push(s); }
  for (const k of keys) if (!look.rims.has(k)) { const s = freeSite(look, sites); if (s < 0) return false; look.rims.set(k, s); }
  return true;
}
/** Can this component be drawn on twelve sites? */
export const fits = (comp) => 2 * (comp.o + comp.X) + comp.x + comp.rims.length <= 12;

/** Before a tube can join two holes they must be neighbours: move one (or both) if they are not. */
export function makeNeighbours(look, keyA, keyB) {
  const a = look.rims.get(keyA), b = look.rims.get(keyB);
  if (NEIGHBOUR[a].has(b)) return;
  const u = usedSites(look);
  for (const s of NEIGHBOUR[a]) if (!u.has(s)) { look.rims.set(keyB, s); return; }
  for (const s of NEIGHBOUR[b]) if (!u.has(s)) { look.rims.set(keyA, s); return; }
  look.rims.delete(keyA); look.rims.delete(keyB);
  const p = freePair(look) || [a, b];
  look.rims.set(keyA, p[0]); look.rims.set(keyB, p[1]);
}

/**
 * The looks after a zip. prev: the looks before; info: what engine.zip reported; before / after: the two states.
 * What the zip makes appears where the zipped hole(s) sat; when that leaves something without a site, everything is
 * placed again.
 */
export function nextLooks(prev, before, info, after) {
  const looks = prev.slice(), from = prev[info.to], comp = after.comps[info.to];
  let look, hint;
  if (from.kind === 'ball') {
    look = cloneLook(from);
    const keys = rimKeys(before.comps[info.to]), [ka, kb] = info.rimsFrom.map((r) => keys[r]);
    hint = info.kind === 'handle' ? { pair: [look.rims.get(ka), look.rims.get(kb)] } : { sites: [look.rims.get(ka)] };
    // the zipped rims are gone, and so may be the suffixes of rims that shared a word with them: place those afresh
    look.rims.delete(ka); look.rims.delete(kb);
  } else { look = bareBall(); hint = { sites: [0] }; }
  if (!fitLook(look, comp, hint)) fitLook(look = bareBall(), comp);
  looks[info.to] = look;
  return looks;
}

export const holeRadius = (len) => Math.min(0.42, 0.21 + 0.03 * Math.min(len, 7));

// ---- the scene of a whole state
/** Samples round every rim of a ball (geo/layouts.js). */
export const SAMPLES = 40;
/** The ball of a component, turned so that the sites its look uses face the viewer: every tidy picture shows its pieces. */
export function ballOf(slot, n, look) {
  const aim = new Set(look.caps);
  for (const t of look.tubes) { aim.add(t.a); aim.add(t.b); }
  for (const s of look.rims.values()) aim.add(s);
  if (!aim.size && look.aim) for (const s of look.aim) aim.add(s);
  return ball({ R: slot.R, center: slot.center, n, aim: [...aim].sort((a, b) => a - b) });
}

/** The word of a rim laid evenly round `ring`: its lines; the ids of its zips go to `picks`. */
function drawWord(scene, rim, ring, n, { colorOf, hot, picks, size }) {
  const m = rim.length, edges = rim.map((e, k) => ({ id: e.id, s: e.s, f0: k / m, f1: (k + 1) / m, color: e.s ? colorOf(e.id) : null }));
  scene.addLines((sc) => wordLines(sc, ring, n, edges.map((e) => (e.color ? e : { ...e, color: THEME.ink })), { hot, size }));
  for (const e of edges) if (e.s) picks.push(e.id);
}

/**
 * The finished pieces of a ball: its tubes, its crosscaps and every rim except those whose key is in skipKeys.
 * Returns { L, taken }; the caller adds what it draws itself and then calls fillEmpty.
 */
export function drawBallStatic(scene, comp, look, slot, n, { colorOf, hot = null, picks = [], skipKeys = null }) {
  const L = ballOf(slot, n, look), taken = new Set();
  for (const t of look.tubes) {
    const [ring] = addTube(scene, L, t.a, t.b, { progress: () => 1 });
    scene.addLines((sc) => ({ points: ringPoints(sc, ring, n, 0, n), color: THEME.soft, width: LINE_W, alpha: 0.5, xray: 0.4 }));
    taken.add(t.a); taken.add(t.b);
  }
  for (const s of look.caps) { addCrosscapFeature(scene, L, s, { progress: () => 1, color: () => THEME.soft, axis: 0.6 }); taken.add(s); }
  const keys = rimKeys(comp);
  comp.rims.forEach((rim, ri) => {
    const key = keys[ri], s = look.rims.get(key);
    if (s === undefined || taken.has(s) || (skipKeys && skipKeys.has(key))) return;
    taken.add(s);
    const cell = addCell(scene, { site: L.sites[s].site, boundary: L.sites[s].boundary, Rs: L.Rs, hole: roundHole(holeRadius(rim.length) * slot.R) });
    drawWord(scene, rim, cell.rim, n, { colorOf, hot, picks, size: 0.11 * slot.R });
  });
  return { L, taken };
}
export function fillEmpty(scene, L, taken) { for (let s = 0; s < 12; s++) if (!taken.has(s)) addEmpty(scene, L, s); }

/** A flat polygon for a disc, its word round it. */
function drawPoly(scene, comp, slot, { colorOf, hot, picks }) {
  const rim = comp.rims[0], m = rim.length, { pts } = regularCorners(m, slot.R);
  // (about 120 samples round it, whatever its corners: a round disc has that many corners already)
  const poly = addCornerPoly(scene, { site: flatSite(slot.center), corners: () => pts, K: m < 3 ? 1 : Math.max(4, Math.round(120 / m)) });
  drawWord(scene, rim, poly.ring, poly.n, { colorOf, hot, picks, size: 0.11 * slot.R });
}

/**
 * buildScene(state, looks, { colorOf, hot }) -> { scene, picks, frame, slotList }
 *   picks    the ids of the zips to be seen, one for each of a pair's two edges
 */
export function buildScene(state, looks, { colorOf, hot = null }) {
  const scene = new Scene(), picks = [], S = slots(state.comps.length);
  state.comps.forEach((comp, ci) => {
    const slot = S.list[ci], look = looks[ci];
    if (look.kind === 'poly') { drawPoly(scene, comp, slot, { colorOf, hot, picks }); return; }
    const { L, taken } = drawBallStatic(scene, comp, look, slot, SAMPLES, { colorOf, hot, picks });
    fillEmpty(scene, L, taken);
  });
  return { scene, picks, frame: S.frame, slotList: S.list };
}
