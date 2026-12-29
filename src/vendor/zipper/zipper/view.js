// view.js — how a state of the zipping (engine.js) is drawn: every component is a flat polygon (while it is still
// a disc nobody has zipped to itself) or a ball with holes, handles and crosscaps at its sites.
//
// A LOOK goes with each component and remembers where its pieces sit, so that a zip changes as little as it can:
//   { kind: 'poly' }
//   { kind: 'ball', rims: Map(wordKey -> site), turns: Map(wordKey -> where its word begins, in turns round the site),
//     tubes: [{ a, b }], caps: [site], axes: Map(site -> the direction in which that crosscap's seam is highest),
//     aim: the sites that the ball is turned to beside those it uses (ballOf); tips: how it is turned then, one turn after another (geo/layouts.js, ball) }
// nextLooks() carries the looks across a zip (and lie.js, arrived, how what is left over lies in them); buildScene()
// turns a state and its looks into a Scene.
//
// engine.js knows two zips more than are drawn here, for no patch comes to them (zipword.js, patchOf). A patch is one
// polygon, so no zip ever joins two components; and its handles are zipped last, when all that is left lies on one rim
// with a and a- in opposite senses, which puts b and b- on two rims in opposite senses too: a handle, no cross-handle.

import { Scene, addCell, roundHole, ringPoints } from '../geo/scene.js';
import { ball } from '../geo/layouts.js';
import { addEmpty, addCrosscapFeature, addTube, LINE_W } from '../geo/features.js';
import { flatSite } from '../geo/sites.js';
import { wordLines, laid } from './draw.js';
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
const bareBall = () => ({ kind: 'ball', rims: new Map(), turns: new Map(), tubes: [], caps: [], axes: new Map(), aim: [], tips: [] });
export const cloneLook = (l) => ({ kind: 'ball', rims: new Map(l.rims), turns: new Map(l.turns), tubes: l.tubes.map((t) => ({ ...t })), caps: l.caps.slice(), axes: new Map(l.axes), aim: l.aim, tips: l.tips });
/** The look of the ball that a zip of `comp` begins on: a flat patch has been blown up by then, its rim about site 0. */
export const ballLook = (look, comp) => (look.kind === 'ball' ? look : { ...bareBall(), rims: new Map([[rimKeys(comp)[0], 0]]) });
/** The twelve sites as they lie to one another, for what does not ask how the ball is turned: which are neighbours, and in what directions. */
export const LAYOUT0 = ball({ n: 20 });
const NEIGHBOUR = LAYOUT0.sites.map((s) => new Set([...s.toward.keys()].sort((a, b) => a - b)));
const MATCH = [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11]];

/** The sites on which something of a look stands. */
export function usedSites(look) {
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
/** Two free sites that are neighbours: the two of `prefer`, or one of them and another, before any. */
function freePair(look, prefer) {
  const u = usedSites(look);
  if (prefer.length > 1 && !u.has(prefer[0]) && !u.has(prefer[1]) && NEIGHBOUR[prefer[0]].has(prefer[1])) return prefer;
  for (const a of prefer) if (!u.has(a)) for (const b of NEIGHBOUR[a]) if (!u.has(b) && !prefer.includes(b)) return [a, b];
  for (const [a, b] of MATCH) if (!u.has(a) && !u.has(b)) return [a, b];
  for (let a = 0; a < 12; a++) if (!u.has(a)) for (const b of NEIGHBOUR[a]) if (!u.has(b)) return [a, b];
  return null;
}

/**
 * Give what `comp` has and the ball's `look` has not a site: handles, the rims `fresh` if they are two, crosscaps, and the other rims.
 * pair, foot: where to look first, for what needs two sites and for what needs one. False when there is no room for all of it as the rest sits.
 */
function fitLook(look, comp, { fresh, pair = [], foot = null }) {
  const keys = rimKeys(comp), sites = foot === null ? [] : [foot, ...NEIGHBOUR[foot]];
  for (const k of [...look.rims.keys()]) if (!keys.includes(k)) look.rims.delete(k);
  while (look.tubes.length < comp.o) { const p = freePair(look, pair); if (!p) return false; look.tubes.push({ a: p[0], b: p[1] }); }
  if (fresh.length > 1) { const p = freePair(look, pair); if (!p) return false; fresh.forEach((r, i) => look.rims.set(keys[r], p[i])); }
  while (look.caps.length < comp.x) { const s = freeSite(look, sites); if (s < 0) return false; look.caps.push(s); look.axes.set(s, 0.6); }      // (its zip says how it stands: lie.js, arrived)
  for (const k of keys) if (!look.rims.has(k)) { const s = freeSite(look, sites); if (s < 0) return false; look.rims.set(k, s); }
  return true;
}
/** Can this component be drawn on twelve sites? */
export const fits = (comp) => 2 * (comp.o + comp.X) + comp.x + comp.rims.length <= 12;

/**
 * The looks after a zip. prev: the looks before; info: what engine.zip reported; before / after: the two states.
 * What the zip makes appears where the zipped hole(s) sat, and what it leaves open in a site beside, which it can reach (lie.js); two
 * holes that a zip leaves are neighbours, for a tube is to join them next where they are the two ends of a handle. When that leaves
 * something without a site, everything is placed again.
 */
export function nextLooks(prev, before, info, after) {
  const looks = prev.slice(), was = before.comps[info.to], comp = after.comps[info.to], keys = rimKeys(was);
  let look = cloneLook(ballLook(prev[info.to], was));
  const pair = info.rimsFrom.map((r) => look.rims.get(keys[r])), foot = pair[was.rims[info.rimsFrom[0]].length > 1 ? 0 : 1], fresh = info.newRims;
  // the zipped rims are gone, and so may be the suffixes of rims that shared a word with them: place those afresh
  for (const r of info.rimsFrom) look.rims.delete(keys[r]);
  if (!fitLook(look, comp, { fresh, pair, foot })) fitLook(look = bareBall(), comp, { fresh });
  look.aim = usedSites(look).size ? [] : [0];            // (a ball with nothing on it but its cone points, which stand round site 0: it stays as it is turned)
  looks[info.to] = look;
  return looks;
}

export const holeRadius = (len) => Math.min(0.42, 0.21 + 0.03 * Math.min(len, 7));

// ---- the scene of a whole state
/** Samples round every rim of a ball (geo/layouts.js). */
export const SAMPLES = 40;
/** The ball of a component, turned so that the sites its look uses face the viewer, and those of its aim before all: every tidy picture shows its pieces. */
export const ballOf = (slot, n, look) => ball({ R: slot.R, center: slot.center, n, aim: [...look.aim, ...[...usedSites(look)].sort((a, b) => a - b)], tips: look.tips });

/** The colour an edge is drawn in: its pair's, or ink where it is never zipped. */
export const inkOf = (colorOf) => (e) => (e.s ? colorOf(e.id) : THEME.ink);
/** The word of a rim laid evenly round `ring`, from `turn` on: its lines; the ids of its zips go to `picks`. */
function drawWord(scene, rim, ring, n, { colorOf, hot, picks, size, turn }) {
  scene.addLines((sc) => wordLines(sc, ring, n, laid(rim, turn, turn + 1, inkOf(colorOf)), { hot, size }));
  for (const e of rim) if (e.s) picks.push(e.id);
}

/** The line where a 'handle', or a 'crosscap', has been zipped. */
export const zippedLine = (kind) => ({ color: THEME.soft, width: LINE_W, alpha: kind === 'handle' ? 0.5 : 0.45 });
/**
 * The finished pieces of a ball: its tubes, its crosscaps and every rim except those whose key is in skipKeys.
 * Returns { L, taken }; the caller adds what it draws itself and then calls fillEmpty.
 *   seam   (kind, i) -> what the line of handle i, or of crosscap i, is drawn with now: zippedLine's, unless it has only just been zipped
 *   crown  (scene, rim, hole) -> { ring, n }, the edge that the rim's word runs on where more stands on the hole than its rim (../../../zipcrown.js); null: the
 *          rim itself. hole: { put, r(), turn() }, as addCrown takes it
 */
export function drawBallStatic(scene, comp, look, slot, n, { colorOf, hot = null, picks = [], skipKeys = null, seam = zippedLine, crown = null }) {
  const L = ballOf(slot, n, look), taken = new Set();
  const seamed = ({ ring, n: N }, kind, i) => scene.addLines((sc) => ({ points: ringPoints(sc, ring, N, 0, N), xray: 0.4, ...seam(kind, i) }));
  look.tubes.forEach((t, i) => { seamed({ ring: addTube(scene, L, t.a, t.b, { progress: () => 1 })[0], n }, 'handle', i); taken.add(t.a); taken.add(t.b); });
  look.caps.forEach((s, i) => { seamed(addCrosscapFeature(scene, L, s, { axis: look.axes.get(s) }), 'crosscap', i); taken.add(s); });
  const keys = rimKeys(comp);
  comp.rims.forEach((rim, ri) => {
    const key = keys[ri], s = look.rims.get(key);
    if (s === undefined || taken.has(s) || (skipKeys && skipKeys.has(key))) return;
    taken.add(s);
    const { site, boundary } = L.sites[s], r = holeRadius(rim.length) * slot.R, turn = look.turns.get(key) || 0, cell = addCell(scene, { site, boundary, Rs: L.Rs, hole: roundHole(r) });
    const edge = crown && crown(scene, rim, { put: site.toWorld, r: () => r, turn: () => turn });
    drawWord(scene, rim, edge ? edge.ring : cell.rim, edge ? edge.n : n, { colorOf, hot, picks, size: 0.11 * slot.R, turn: edge ? 0 : turn });
  });
  return { L, taken };
}
export function fillEmpty(scene, L, taken) { for (let s = 0; s < 12; s++) if (!taken.has(s)) addEmpty(scene, L, s); }

/** A flat polygon for a disc, its word round it. */
function drawPoly(scene, comp, slot, { colorOf, hot, picks }) {
  const rim = comp.rims[0], m = rim.length, { pts } = regularCorners(m, slot.R);
  // (about 120 samples round it, whatever its corners: a round disc has that many corners already)
  const poly = addCornerPoly(scene, { site: flatSite(slot.center), corners: () => pts, K: m < 3 ? 1 : Math.max(4, Math.round(120 / m)) });
  drawWord(scene, rim, poly.ring, poly.n, { colorOf, hot, picks, size: 0.11 * slot.R, turn: 0 });
}

/**
 * buildScene(state, looks, { colorOf, hot, crown }) -> { scene, picks, frame, slotList }
 *   picks    the ids of the zips to be seen, one for each of a pair's two edges
 */
export function buildScene(state, looks, { colorOf, hot = null, crown = null }) {
  const scene = new Scene(), picks = [], S = slots(state.comps.length);
  state.comps.forEach((comp, ci) => {
    const slot = S.list[ci], look = looks[ci];
    if (look.kind === 'poly') { drawPoly(scene, comp, slot, { colorOf, hot, picks }); return; }
    const { L, taken } = drawBallStatic(scene, comp, look, slot, SAMPLES, { colorOf, hot, picks, crown });
    fillEmpty(scene, L, taken);
  });
  return { scene, picks, frame: S.frame, slotList: S.list };
}
