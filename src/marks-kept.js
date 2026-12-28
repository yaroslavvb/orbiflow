// marks-kept.js — the group's marks alone, for a picture that another painter has: the Jets, the Fluid and the Ripples, the
// Clocks, the Scrolls and Draw, the folding painter's half-plane and band, and the Quotient and the Pants where stars-kept.js has
// their tiles (page-scene-reach.js, marksAlone, says when).
// For every other picture pattern.js, scene(), lists all that stands in it.
//
// His note of Sat 19 Dec 2026, 19:58, of 433 with its marks over the Jets on the iPad: "it was really slow". scene() goes over
// every copy of the surface in reach at each picture, moves all that was ever found on them, and walks them anew when the view
// has gone 3: in WebKit's engine, at the iPad's size, 2.7 ms a picture on 433, 4.5 on *642 and 12 on *732, and in the slowest of a
// quick hand's pictures 6, 11 and 28. Here it is .6, 1.9 and 5, and .9, 2.2 and 7 in the slowest (Wed 23 Dec 2026).
//
// A picture that moves shows what it showed, moved a little, but for what comes in at its edge and what goes out there. So
// the surface's copies in sight are kept, with the marks that stand on them, as one view has them (the anchor). A picture
// works on the copies that come and go, and moves the marks that it can show. Far from the anchor a place is known to fewer
// digits: before the view is there a second set of copies is begun from where it stands, a part of them at each picture, and
// takes the first one's place when it has all that is in sight. So a picture of a hand's way waits for no whole walk, but where
// a flick outruns the second set (3,000 pixels a second on the iPad): then one picture takes in what is left of it.
//
//   createKeptMarks(cusps)   one for the page: a function that gives the scene of the marks for a surface as it stands now, in the
//                       form of scene-by-feature.js. The marks' places are the module's own, and the next picture moves them. cusps: of those alone, for a picture that has the other marks in it
//   KEEP … MOST, loose, grown, wayOf, oneFrame   what any list needs that is kept so: stars-kept.js has the tiles by them

import { I3, mul, mulInto, inv, invInto, apply, mdot, neg, flipOf } from './hyp.js';
import { cusped, funnelled } from './tree.js';
import { sameMat9 } from './gl-math.js';
import { keptDashOrigin } from './marks.js';
import { TileSet, knownWithin } from './tile-set.js';
import { tileHere } from './tile-locate.js';
import { rootTile, coshGapRow } from './tile-walk.js';
import { featuresBy, cornerNo, cutFeat } from './scene-by-feature.js';
import { protoStats, getSceneMeta, windowOf, windowOfKept, keptInWindow, idealInWindow, reachOf, endLine, tileLine, tileFunnel, movedLine, pushCollarSeg, spreadOf, horoMarkInto, CUSP, CONE, FUNNEL, LINE } from './pattern.js';

/** How far past the picture's reach a copy is kept, so that a hand that sways does not take the same ones in again and again. */
export const KEEP = 0.15;
/** A step of the view longer than this (its cosh) shows another picture: the copies are walked to from its middle. */
export const JUMP = Math.cosh(1.2);
/**
 * How far the view may go from the anchor, for a picture that reaches R: places farther off are known to fewer digits
 * (tile-set.js, slack), and within 11.5 of the anchor a mark is right to a thousandth of a pixel.
 */
export const farthest = (R) => Math.max(3, Math.min(6, 11.5 - R));
/**
 * So much sooner the next set of copies is begun, and at each picture this part of what is in sight is taken into it: a quick
 * hand's ten pictures or so. (Tried on Wed 23 Dec 2026 and left: how soon, and what part, by the hand's pace. Under a flick that
 * brings a tenth of the picture anew at each frame it won nothing, and under a quicker one it cost twice as much: what is taken
 * in early has gone out again before the set serves.)
 */
export const SOONER = 2, PART = 1 / 8;
/** Where the picture's edges come into it again, as a pinch ends, no moving picture takes in more copies than it has, or than so many (bySteps). */
const STEP = 1000;
/** So many copies are the most that are kept: past them the picture has more than can be told apart. */
export const MOST = 60000;

/** A copy is in the picture, or stands beside one that is (0: its number is free). */
const IN = 1, BESIDE = 2;

/**
 * How loosely a place of height z may be matched: no copy, corner or mirror stands so near another of its kind. (What rounding
 * leaves of a place, tile-set.js, and more farther out, where a copy that was moved with the way itself is off by up to 1e-5.)
 */
export const loose = (z) => Math.max(TileSet.slack(z), 2e-7 * (1 + z));

/** How far down in the window a place of the picture lies (a unit has S / depth px there; and a line, by its normal, stands S / depth px over the edge at its highest); and past which side of it: the left (-1), the right (1) or neither. */
const depthIn = ({ inBand, uCos, uSin }, [x, y, z]) => (inBand ? Math.abs(y) : z - (uSin * x + uCos * y));
function sideIn({ inBand, uCos, uSin, uXMin, uXMax }, [x, y, z]) {
  const rx = uCos * x - uSin * y, den = inBand ? z : z - (uSin * x + uCos * y);
  return rx < uXMin * den ? -1 : rx > uXMax * den ? 1 : 0;
}

/** The typed array a with room for n entries of `width` numbers, what is in it kept. */
export const grown = (a, n, width) => { const b = new a.constructor(n * width); b.set(a); return b; };

const _back = new Float64Array(9);
/** The way that the view has gone since it stood at `was`, in the epoch `epoch` (geo.cam, as the surface counts its views), into `step`; or why that cannot be told. */
export function wayOf(g, was, epoch, step) {
  if (!g.cam || !(g._expectedRoot === g.st.root && sameMat9(g._expectedView, g.st.view))) return 'the view was set anew';
  const ep = g.camEpoch || 0;
  if (ep !== epoch && (ep !== epoch + 1 || !g.camPrev)) return 'the view was set anew';
  invInto(_back, was);
  if (ep !== epoch) mulInto(_back, g.camPrev, _back);
  mulInto(step, g.cam, _back);
  return '';
}
/** Are A and the nine numbers of `of` from o one copy's frame, but for rounding? (A copy that a turn takes to itself has several.) */
export function oneFrame(A, of, o) {
  const along = (c) => A[c] * of[o + c] + A[c + 3] * of[o + c + 3] - A[c + 6] * of[o + c + 6];
  return -along(2) < 1.02 && along(0) > 0.9 && along(1) > 0.9;
}

/** What several copies have in common (a cone point, a stretch of mirror), each once, told by a place of the plane and a tag. */
class Shared {
  constructor() {
    this.at = new TileSet(512);
    this.free = [];
    this.top = 0;                                   // (the numbers in use are below it)
    this.room = 256;
    this.n = new Int32Array(this.room);             // how many copies have the one of that number (0: the number is free)
    this.tag = new Int32Array(this.room);
    this.place = new Float64Array(3 * this.room);
    this.isNew = false;
  }

  clear() { this.at.clear(); this.free.length = 0; this.n.fill(0, 0, this.top); this.top = 0; }

  /** The number of the one with that tag at (x, y, z), which one copy more has. isNew: it was not there, and is to be said what it is. */
  hold(tag, x, y, z) {
    const near = loose(z);
    let i = this.at.findIdxXYZ(tag, 0, x, y, z, near);
    if ((this.isNew = i < 0)) {
      i = this.free.length ? this.free.pop() : this.top++;
      if (i >= this.room) { this.room *= 2; this.n = grown(this.n, this.room, 1); this.tag = grown(this.tag, this.room, 1); this.place = grown(this.place, this.room, 3); }
      this.tag[i] = tag;
      this.place[3 * i] = x; this.place[3 * i + 1] = y; this.place[3 * i + 2] = z;
      this.at.addIdxXYZ(tag, 0, x, y, z, near, i);
    }
    this.n[i]++;
    return i;
  }

  /** One copy fewer has it. True where that was the last. */
  drop(i) {
    if (--this.n[i] > 0) return false;
    const k = 3 * i, p = this.place;
    this.at.deleteAt(this.tag[i], 0, p[k], p[k + 1], p[k + 2], i);
    this.free.push(i);
    return true;
  }
}

/**
 * The stretches of mirror in the picture, by numbers: where the ends stand (`ends`, three numbers each, an end once), and which
 * two of them a stretch has (`pairs`). So the card's painter takes them (chain-gl-lines.js, layHypSegs). Whoever goes over the
 * list is given each as pattern.js has it, [a, b, spread, tips]; `single`: those that run to a cusp or into a funnel, listed so.
 */
class Stretches {
  constructor() {
    this.ends = new Float64Array(0);
    this.pairs = new Int32Array(0);
    this.top = 0;                                   // (the ends in use are below it)
    this.paired = 0;                                // how many stretches `pairs` has
    this.single = [];
  }

  get length() { return this.paired + this.single.length; }
  * [Symbol.iterator]() {
    const { ends, pairs } = this, end = (j) => [ends[3 * j], ends[3 * j + 1], ends[3 * j + 2]];
    for (let i = 0; i < this.paired; i++) yield [end(pairs[2 * i]), end(pairs[2 * i + 1])];
    yield* this.single;
  }
  filter(keep) { return [...this].filter(keep); }
}

/**
 * What each kind of copy shows (a pair of pants' front, 2 y, and its back, 2 y + 1), in the frame of its middle, and the copies
 * next to it. alone: no kind shows more than points, which end where a mark is too small to be drawn. deep: the surface has
 * cusps or funnels to go down into.
 */
function kindsOf(geo, st, feats, featAt, skipSegs) {
  const meta = getSceneMeta(geo, st), by = featuresBy({ kind: 'H', st }, feats, featAt), kinds = [];
  let alone = true, nbs = 0, held = 0;
  for (let y = 0; y < meta.length; y++) for (let par = 0; par < 2; par++) {
    const { collarSegs, collarVerts, activeEnds } = meta[y], Ci = geo.Ci[y], here = (p) => p && apply(Ci, p);
    const k = { y, par, H: geo.hc[y], C: geo.C[y], Ci, nb: geo.nb[y][par].map((r) => ({ kind: 2 * r.y + r.par, Mc: r.Mc })), points: [], ideals: [], lines: [], plain: [], special: [] };
    if (collarSegs && !skipSegs) {
      for (const sg of collarSegs) {
        const a = here(collarVerts[sg.ai]), b = here(collarVerts[sg.bi]);
        if (sg.Xa || sg.Xb || sg.aExt || sg.bExt) k.special.push({ a, b, Xa: here(sg.Xa), Xb: here(sg.Xb), aExt: here(sg.aExt), bExt: here(sg.bExt) });
        else k.plain.push({ a, b });
      }
    }
    for (const em of activeEnds) {
      if (em.isCorner) {
        // (a corner at infinity bears no mark in the plane: its dot stands on the rim)
        if (em.isCornerCusp) k.ideals.push({ tag: 2 * em.k + 1, X: here(em.cornerX), is: { f: cornerNo(by, em.k), tip: true } });
        else k.points.push({ tag: 2 * em.k + 1, p: here(par ? em.cornerP1 : em.cornerP0), T: mul(Ci, par ? em.cornerT1 : em.cornerT0), f: cornerNo(by, em.k), corner: true });
      } else if (em.kind === CONE) k.points.push({ tag: 2 * em.f, p: here(par ? em.P1 : em.P0), T: mul(Ci, par ? em.T1 : em.T0 || I3), f: em.f, corner: false });
      else if (em.kind === CUSP) k.ideals.push({ tag: 2 * em.f, X: here(par ? em.X1 : em.X0), is: { f: em.f } });
      else if (em.kind === LINE || em.kind === FUNNEL) k.lines.push({ em, n: here(endLine(em, par)) });
    }
    if (k.ideals.length || k.lines.length || k.plain.length || k.special.length) alone = false;
    nbs = Math.max(nbs, k.nb.length);
    held = Math.max(held, k.points.length + k.ideals.length + k.lines.length + k.plain.length + k.special.length);
    kinds.push(k);
  }
  return { kinds, alone, nbs, held, deep: cusped(st) || funnelled(st) };
}

/** A set of copies: those in sight and those next to them, with what stands on them, as the view that it was begun in has them. */
function createSet() {
  let geo = null, told = null;                                                         // the surface, and its kinds of copies (kindsOf)
  let camWas = null, epoch = 0;                                                        // the last picture's view, as the surface counts them (geo.cam)
  let rootKind = -1, rootOurs = false;                                                 // the copy the page stands on, its kind and its frame here; and whether that is the frame that one of ours has
  const root = new Float64Array(9), rootNow = new Float64Array(9), step = new Float64Array(9);
  let before = null, fromBefore = null, toBefore = null;                               // the set that serves while this one is filled, and how its places come to ours, and ours to its
  const rv = new Float64Array(9), nine = new Float64Array(9), here = new Float64Array(9), mid = [0, 0, 1];      // rv: how the picture stands to the anchor; mid: its middle there
  let way = 0, reachWas = 0, w = null;                                                 // how far the view has gone, in all; the last picture's reach, and its window as the anchor has it

  // The copies: `frames` where each stands, `look` the way at which it may next come into the picture or go out of it, `links`
  // how many copies in the picture it is next to, `next` and `held` the numbers of its neighbours and of what stands on it.
  const at = new TileSet(1024), free = [], queue = [], leaving = [];
  let top = 0, live = 0, room = 512;
  let frames = new Float64Array(9 * room), look = new Float64Array(room), is = new Uint8Array(room), kindOf = new Int32Array(room), links = new Int32Array(room), next = null, held = null;

  // What stands on them. `thing`: what the painters are given, moved from picture to picture where it stands
  const points = new Shared(), ideals = new Shared(), lines = new Shared(), ends = new Shared(), segs = new Shared();
  let turn = new Float64Array(9 * points.room), rimAt = new Float64Array(3 * ideals.room), endOf = new Int32Array(2 * segs.room), code = new Uint8Array(ends.room);
  const special = [], specialFree = [];
  const pointThing = [], idealThing = [], lineThing = [];
  const conesNow = [], segsNow = new Stretches(), idealNow = [];
  let added = 0, gone = 0;

  /** The set is begun anew where the view stands, from the copy under its middle. from: the set that serves until this one has all. */
  function begin(g, kinds, from = null) {
    if (told !== kinds) {
      told = kinds;
      next = new Int32Array(room * Math.max(1, told.nbs));
      held = new Int32Array(room * Math.max(1, told.held));
    }
    at.clear(knownWithin(g)); is.fill(0, 0, top); free.length = queue.length = 0; top = live = 0;
    for (const s of [points, ideals, lines, ends, segs]) s.clear();
    special.length = specialFree.length = 0;
    if (!g.cam) { g.cam = I3.slice(); g._expectedView = g.st.view.slice(); g._expectedRoot = g.st.root; }
    geo = g; camWas = g.cam; epoch = g.camEpoch || 0;
    before = from; fromBefore = from && from.rv.slice(); toBefore = from && inv(fromBefore);
    rv.set(I3); mid[0] = mid[1] = 0; mid[2] = 1;
    way = reachWas = 0;
    rootKind = 2 * g.st.root; rootOurs = false; mulInto(root, g.M[g.st.root], g.C[g.st.root]);
    const start = tileHere(g) || rootTile(g);
    mulInto(nine, start.M, g.C[start.y]);
    copyAt(2 * start.y + start.par);
  }

  /** How the picture stands to the anchor now, into rv; or why it cannot be told from where it stood. */
  function follow(g) {
    const why = wayOf(g, camWas, epoch, step);
    if (why) return why;
    camWas = g.cam; epoch = g.camEpoch || 0;
    mulInto(rv, step, rv);
    standOnRoot(g);
    // (the picture's middle, in the anchor's coordinates)
    const x = -rv[6], y = -rv[7], z = rv[8], dx = x - mid[0], dy = y - mid[1], dz = z - mid[2];
    if (!(mid[2] * z - mid[0] * x - mid[1] * y <= JUMP)) return 'the view jumped';
    way += 2 * Math.asinh(Math.sqrt(Math.max(0, dx * dx + dy * dy - dz * dz)) / 2) + 1e-6;
    mid[0] = x; mid[1] = y; mid[2] = z;
    return '';
  }

  /**
   * rv, which the hand's steps lead to, by the very copy that the page stands on: the pattern is drawn from there, and deep in a
   * cusp the two part by what each rounds (6 deep and out again, by pixels).
   */
  function standOnRoot(g) {
    const kind = 2 * g.st.root, among = invInto(nine, rv);
    mulInto(rootNow, g.M[g.st.root], g.C[g.st.root]);
    mulInto(among, among, rootNow);
    // (the page may have gone over to another copy: model.js, settle. That one is noted as it is: made tidy, a copy 7 off is moved by half a pixel here)
    if (kind !== rootKind || !oneFrame(among, root, 0)) { rootKind = kind; rootOurs = false; root.set(among); }
    for (let i = 0; i < top && !rootOurs; i++) if (is[i] !== 0 && kindOf[i] === kind && oneFrame(root, frames, 9 * i)) { rootOurs = true; root.set(frames.subarray(9 * i, 9 * i + 9)); }
    mulInto(rv, rootNow, invInto(nine, root));
  }

  // ---- the copies

  /** The number of the copy of that kind whose frame is `nine`: the one that is known there, or a new one, beside the picture until it is asked. */
  function copyAt(kind) {
    const x = nine[2], y = nine[5], z = nine[8], near = loose(z);
    let i = at.findIdxXYZ(kind, 0, x, y, z, near);
    if (i >= 0) return i;
    i = free.length ? free.pop() : top++;
    if (i >= room) {
      room *= 2;
      frames = grown(frames, room, 9); look = grown(look, room, 1); is = grown(is, room, 1); kindOf = grown(kindOf, room, 1); links = grown(links, room, 1);
      next = grown(next, room, Math.max(1, told.nbs)); held = grown(held, room, Math.max(1, told.held));
    }
    at.addIdxXYZ(kind, 0, x, y, z, near, i);
    frames.set(nine, 9 * i);
    is[i] = BESIDE; kindOf[i] = kind; links[i] = 0; look[i] = Infinity;                 // (it is in the queue)
    queue.push(i);
    return i;
  }

  function forget(i) {
    const o = 9 * i;
    at.deleteAt(kindOf[i], 0, frames[o + 2], frames[o + 5], frames[o + 8], i);
    is[i] = 0;
    free.push(i);
  }

  function comeIn(i) {
    const k = told.kinds[kindOf[i]], o = 9 * i;
    is[i] = IN; live++; added++;
    for (let c = 0; c < 9; c++) here[c] = frames[o + c];
    for (let r = 0; r < k.nb.length; r++) {
      mulInto(nine, here, k.nb[r].Mc);
      const j = copyAt(k.nb[r].kind);
      next[i * told.nbs + r] = j; links[j]++;
    }
    let h = i * told.held;
    for (let c = 0; c < k.points.length; c++) held[h++] = holdPoint(k.points[c]);
    for (let c = 0; c < k.ideals.length; c++) held[h++] = holdIdeal(k.ideals[c]);
    for (let c = 0; c < k.lines.length; c++) held[h++] = holdLine(k.lines[c], k);
    for (let c = 0; c < k.plain.length; c++) held[h++] = holdSeg(k.plain[c]);
    for (let c = 0; c < k.special.length; c++) held[h++] = holdSpecial(k.special[c]);
  }

  function goOut(i) {
    const k = told.kinds[kindOf[i]];
    is[i] = BESIDE; live--; gone++;
    let h = i * told.held;
    for (let c = 0; c < k.points.length; c++) points.drop(held[h++]);
    for (let c = 0; c < k.ideals.length; c++) ideals.drop(held[h++]);
    for (let c = 0; c < k.lines.length; c++) lines.drop(held[h++]);
    for (let c = 0; c < k.plain.length; c++) { const s = held[h++]; if (segs.drop(s)) { ends.drop(endOf[2 * s]); ends.drop(endOf[2 * s + 1]); } }
    for (let c = 0; c < k.special.length; c++) { const s = held[h++]; special[s] = null; specialFree.push(s); }
    for (let r = 0; r < k.nb.length; r++) { const j = next[i * told.nbs + r]; if (--links[j] === 0 && is[j] === BESIDE && j !== i) forget(j); }
    if (links[i] === 0) forget(i);
  }

  /**
   * Does a mirror of that copy that runs to a cusp cross the window, the cusp large (a unit there has 32 px and more) and the mirror
   * with more than a pixel to itself (chain-gl-lines.js, layHypSegs)? It may be as long as the picture, and the copy's middle far
   * outside: by the middles alone a tenth of the mirrors of *23∞ were missing in the half-plane and the band, a wedge by the
   * picture's side that went and came under a hand (Wed 23 Dec 2026).
   */
  function armShows(i, win) {
    const S = 1.8 * win.idealMaxDen;                                                   // (px to the chart's unit: pattern.js, windowOf)
    for (let c = 0; c < 9; c++) here[c] = frames[9 * i + c];
    mulInto(nine, rv, here);
    for (const { a, b, Xa, Xb } of told.kinds[kindOf[i]].special) {
      const A = Xa && apply(nine, Xa), B = Xb && apply(nine, Xb), byA = A && 32 * depthIn(win, A) < S, byB = B && 32 * depthIn(win, B) < S;
      if (!byA && !byB) continue;
      const p = apply(nine, a), q = apply(nine, b), side = sideIn(win, A || p);
      if ((side === 0 || side !== sideIn(win, B || q)) && 4 * S * Math.max(byA ? spreadOf(p, A) : 0, byB ? spreadOf(q, B) : 0) > 1) return true;
    }
    return false;
  }

  /**
   * The copies that the view has come to, out to the reach R, are taken in, and those it has left let go. box: the picture has a
   * window (the half-plane's, the band's). most: so many are taken in at the most. True when none is left to be looked at.
   */
  function tend(R, win, box, most = Infinity) {
    w = win.hasUhp ? windowOfKept(win, rv, false) : null;
    way += Math.abs(R - reachWas); reachWas = R;
    added = gone = 0;
    const r6 = rv[6], r7 = rv[7], r8 = rv[8], zCore = win.uTileCoreZ;
    const zOf = (i) => { const o = 9 * i; return r6 * frames[o + 2] + r7 * frames[o + 5] + r8 * frames[o + 8]; };
    const inBox = (i) => { const o = 9 * i; return zOf(i) <= zCore || keptInWindow(win, w, frames[o + 2], frames[o + 5], frames[o + 8], win.uTileMaxDen, win.uTileSh); };
    // (the window is asked for the middle of a copy. Deep in a cusp or a funnel a copy is a long strip across the picture, and its
    // middle may lie far outside: where even the nearest does, the window says nothing)
    let boxed = box;
    if (box && told.deep) {
      let near = -1, least = Infinity;
      for (let i = 0; i < top; i++) if (is[i] !== 0) { const z = zOf(i); if (z < least) { least = z; near = i; } }
      boxed = near < 0 || inBox(near);
    }
    const shows = told.deep && win.hasIdealCull ? (i) => inBox(i) || armShows(i, win) : inBox;
    for (let i = 0; i < top; i++) {
      if (is[i] === 0) continue;
      const due = look[i] <= way;
      if (is[i] === IN ? due || (boxed && !shows(i)) : due && (!boxed || shows(i))) queue.push(i);
    }
    let q = 0;
    for (; q < queue.length && added < most; q++) {
      const i = queue[q], o = 9 * i;
      if (is[i] === 0) continue;
      // (how far beyond the picture's reach the copy's outline is. A view that goes a way brings nothing nearer by more than that
      // way: so long the copy need not be asked again)
      const off = Math.acosh(Math.max(1, coshGapRow(told.kinds[kindOf[i]].H, r6 * frames[o] + r7 * frames[o + 3] + r8 * frames[o + 6],
        r6 * frames[o + 1] + r7 * frames[o + 4] + r8 * frames[o + 7], r6 * frames[o + 2] + r7 * frames[o + 5] + r8 * frames[o + 8]))) - R;
      const inside = !boxed || shows(i);
      if (is[i] === BESIDE) {
        if (!(off <= 0)) { look[i] = way + off; continue; }
        look[i] = -1;
        if (!inside || live >= MOST) continue;
        comeIn(i);
      } else if (!inside || off > KEEP) { look[i] = off > 0 ? way + off : -1; leaving.push(i); continue; }
      look[i] = way + KEEP - off;
    }
    queue.copyWithin(0, q); queue.length -= q;
    // (last: a line that one copy hands on to another is not let go between the two, nor which way its arrows go. A number that
    // was free for a while may stand in the queue twice, and so here)
    for (const i of leaving) if (is[i] === IN) goOut(i);
    leaving.length = 0;
    return !queue.length;
  }

  /**
   * This set has all that a way over copies in sight leads to, and is to serve in place of the one before. In a window, by a
   * cusp, more may be in sight, past copies that are not: what the one before has of them is taken as it stands there.
   */
  function takeOver(R, win, box) {
    if (box && told.deep) {
      const was = [];
      before.eachIn((kind, frame) => { mulInto(nine, fromBefore, frame); was.push(copyAt(kind)); });
      tend(R, win, box);
      for (const i of was) if (is[i] === BESIDE && links[i] === 0) forget(i);
    }
    before = null;
  }
  function eachIn(f) { for (let i = 0; i < top; i++) if (is[i] === IN) f(kindOf[i], frames.subarray(9 * i, 9 * i + 9)); }

  // ---- what stands on them (`here`: the frame of the copy that comes in)

  const atHere = (p, c) => here[c] * p[0] + here[c + 1] * p[1] + here[c + 2] * p[2];
  const allHere = (p) => [atHere(p, 0), atHere(p, 3), atHere(p, 6)];

  /** The frame that the mark of that tag has at (x, y, z), or null where none is kept. */
  function turnAt(tag, [x, y, z]) {
    const i = points.at.findIdxXYZ(tag, 0, x, y, z, loose(z));
    return i < 0 ? null : turn.subarray(9 * i, 9 * i + 9);
  }
  function holdPoint(q) {
    const x = atHere(q.p, 0), y = atHere(q.p, 3), z = atHere(q.p, 6), i = points.hold(q.tag, x, y, z);
    if (points.isNew) {
      if (turn.length < 9 * points.room) turn = grown(turn, points.room, 9);
      // (where the set before has it, it goes on turned as it was: the copies round a corner each tell another turn of it, and in
      // Klein's disc and in the radial views its polygon lies otherwise by each)
      const was = before && before.turnAt(q.tag, apply(toBefore, [x, y, z]));
      mulInto(nine, was ? fromBefore : here, was || q.T); turn.set(nine, 9 * i);
      const it = pointThing[i] || (pointThing[i] = { f: 0, port: false, corner: false, p: [0, 0, 0], T: I3.slice() });
      it.f = q.f; it.port = it.corner = q.corner;
    }
    return i;
  }

  const mark3 = [0, 0, 0];
  function holdIdeal(q) {
    const X = allHere(q.X);
    horoMarkInto(mark3, X);
    const i = ideals.hold(q.tag, mark3[0], mark3[1], mark3[2]);
    if (ideals.isNew) {
      if (rimAt.length < 3 * ideals.room) rimAt = grown(rimAt, ideals.room, 3);
      rimAt.set(X, 3 * i);
      idealThing[i] = { ...q.is, X };
    }
    return i;
  }

  /** The place by which a line is known whose normal is (n0, n1, n2), into mark3: the normal itself as a point of the plane, of the two the one with n2 up. */
  function linePlace(n0, n1, n2) {
    const s = n2 < -1e-9 || (n2 <= 1e-9 && (n0 < -1e-9 || (n0 <= 1e-9 && n1 < 0))) ? -1 : 1;
    mark3[0] = s * n0; mark3[1] = s * n1; mark3[2] = Math.sqrt(1 + n0 * n0 + n1 * n1);
  }
  /** (A funnel's cuff has its pattern on one side: the line the other way round is another's.) */
  const lineTag = (em, n) => 4 * em.cInt + (em.kind === LINE ? 0 : mark3[0] === n[0] && mark3[1] === n[1] ? 1 : 2);
  function lineOf(em, k, n) {
    const Ma = mul(here, k.Ci);
    return (em.kind === LINE ? tileLine : tileFunnel)(em, Ma, k.par, flipOf(Ma), n);
  }
  /** The line of `em` that is kept with that normal (or a mirror, a glide or an axis with the other way round), or undefined. */
  function lineAt(em, n) {
    linePlace(n[0], n[1], n[2]);
    return lineThing[lines.at.findIdxXYZ(lineTag(em, n), 0, mark3[0], mark3[1], mark3[2], loose(mark3[2]))];
  }
  function holdLine({ em, n: own }, k) {
    const n = allHere(own);
    linePlace(n[0], n[1], n[2]);
    const i = lines.hold(lineTag(em, n), mark3[0], mark3[1], mark3[2]);
    if (!lines.isNew) return i;
    // (where the set before has it, its arrows and dashes go on as they went, by the normal that it had there)
    const there = before && apply(toBefore, n), was = there && before.lineAt(em, there), l = lineThing[i] = lineOf(em, k, was && mdot(there, was.n) < 0 ? neg(n) : n);
    if (was) {
      l.orient = was.orient;
      if (l.dashOrigin) l.dashOrigin = keptDashOrigin(geo.st, l, apply(fromBefore, was.dashOrigin));
    }
    return i;
  }

  function holdEnd(x, y, z) {
    const i = ends.hold(0, x, y, z);
    if (code.length < ends.room) code = grown(code, ends.room, 1);
    return i;
  }
  /** A stretch between two corners is told by its middle. */
  const middle = (ax, ay, az, bx, by, bz) => {
    const x = ax + bx, y = ay + by, z = az + bz, k = 1 / Math.sqrt(Math.max(1e-18, z * z - x * x - y * y));
    mark3[0] = x * k; mark3[1] = y * k; mark3[2] = z * k;
  };
  function holdSeg({ a, b }) {
    const ax = atHere(a, 0), ay = atHere(a, 3), az = atHere(a, 6), bx = atHere(b, 0), by = atHere(b, 3), bz = atHere(b, 6);
    middle(ax, ay, az, bx, by, bz);
    const i = segs.hold(0, mark3[0], mark3[1], mark3[2]);
    if (segs.isNew) {
      if (endOf.length < 2 * segs.room) endOf = grown(endOf, segs.room, 2);
      const A = holdEnd(ax, ay, az), B = holdEnd(bx, by, bz);
      endOf[2 * i] = A; endOf[2 * i + 1] = B;
    }
    return i;
  }
  /** A stretch that runs to a cusp, or on into an open half-funnel, is each copy's own. */
  function holdSpecial(sg, i = specialFree.length ? specialFree.pop() : special.length) {
    special[i] = Object.fromEntries(Object.entries(sg).map(([name, p]) => [name, p && allHere(p)]));
    return i;
  }

  // ---- the picture's lists

  /** The cone points and the corners as far out as a mark is seen (zMost). */
  function layPoints(win, zMost) {
    const { place, n } = points, [r0, r1, r2, r3, r4, r5, r6, r7, r8] = rv, { hasUhp, uCoreZ, uMaxDen, uFeatSh } = win;
    let c = 0;
    for (let i = 0; i < points.top; i++) {
      if (n[i] === 0) continue;
      const x = place[3 * i], y = place[3 * i + 1], z = place[3 * i + 2], pz = r6 * x + r7 * y + r8 * z;
      if (pz > zMost || (hasUhp && pz > uCoreZ && !keptInWindow(win, w, x, y, z, uMaxDen, uFeatSh))) continue;
      const it = pointThing[i], { p, T } = it, o = 9 * i;
      p[0] = r0 * x + r1 * y + r2 * z; p[1] = r3 * x + r4 * y + r5 * z; p[2] = pz;
      for (let q = 0; q < 3; q++) {
        const a = turn[o + q], b = turn[o + q + 3], d = turn[o + q + 6];
        T[q] = r0 * a + r1 * b + r2 * d; T[q + 3] = r3 * a + r4 * b + r5 * d; T[q + 6] = r6 * a + r7 * b + r8 * d;
      }
      if (c < conesNow.length) conesNow[c] = it; else conesNow.push(it);
      c++;
    }
    conesNow.length = c;
    return conesNow;
  }

  function layIdeal(win) {
    const { n } = ideals, [r0, r1, r2, r3, r4, r5, r6, r7, r8] = rv;
    let c = 0;
    for (let i = 0; i < ideals.top; i++) {
      if (n[i] === 0) continue;
      const x = rimAt[3 * i], y = rimAt[3 * i + 1], z = rimAt[3 * i + 2], iz = r6 * x + r7 * y + r8 * z;
      if (win.hasIdealCull && !idealInWindow(win, w, x, y, z, iz)) continue;
      const it = idealThing[i], X = it.X;
      X[0] = r0 * x + r1 * y + r2 * z; X[1] = r3 * x + r4 * y + r5 * z; X[2] = iz;
      if (c < idealNow.length) idealNow[c] = it; else idealNow.push(it);
      c++;
    }
    idealNow.length = c;
    return idealNow;
  }

  /** Where p stands in the picture, a place of the plane (one: 1) or a corner at infinity (0), brought back onto the sheet or the cone: far along a cusp what rounding leaves of the two is more than how near they come. */
  const there = (p, one) => { const q = apply(rv, p); q[2] = Math.sqrt(one + q[0] * q[0] + q[1] * q[1]); return q; };

  /** The stretches of mirror: their ends moved, each once, and of the stretches those that reach into the picture. */
  function laySegs(win, zMost) {
    const { place, n } = ends, [r0, r1, r2, r3, r4, r5, r6, r7, r8] = rv, { hasUhp, inBand, uCoreZ, uXMin, uXMax, uSegMaxDen, uSegSh } = win;
    if (segsNow.ends.length < place.length) segsNow.ends = new Float64Array(place.length);
    if (segsNow.pairs.length < endOf.length) segsNow.pairs = new Int32Array(endOf.length);
    const to = segsNow.ends, { pairs, single } = segsNow;
    // (code: how an end lies to the picture. Out of reach, 1; past the window's core, 2; and there below it, 4, in the band past
    // its other side, 8, and beyond its two ends, 16 and 32. A stretch is left out where both its ends lie out by the same side)
    for (let i = 0; i < ends.top; i++) {
      if (n[i] === 0) continue;
      const k = 3 * i, x = place[k], y = place[k + 1], z = place[k + 2], pz = r6 * x + r7 * y + r8 * z;
      to[k] = r0 * x + r1 * y + r2 * z; to[k + 1] = r3 * x + r4 * y + r5 * z; to[k + 2] = pz;
      let out = pz > zMost ? 1 : 0;
      if (hasUhp && pz > uCoreZ) {
        const den = w.ud0 * x + w.ud1 * y + w.ud2 * z, rx = w.ur0 * x + w.ur1 * y + w.ur2 * z, up = inBand ? w.bw0 * x + w.bw1 * y + w.bw2 * z : den;
        out |= 2 | (up > uSegMaxDen ? 4 : inBand && up < -uSegMaxDen ? 8 : 0) | (rx < uXMin * den - uSegSh ? 16 : 0) | (rx > uXMax * den + uSegSh ? 32 : 0);
      }
      code[i] = out;
    }
    let c = 0;
    for (let i = 0; i < segs.top; i++) {
      if (segs.n[i] === 0) continue;
      const A = endOf[2 * i], B = endOf[2 * i + 1], both = code[A] & code[B];
      if (both & 1 || both > 2) continue;
      pairs[2 * c] = A; pairs[2 * c + 1] = B;
      c++;
    }
    segsNow.top = ends.top; segsNow.paired = c;
    single.length = 0;
    for (const sg of special) {
      if (!sg || (r6 * sg.a[0] + r7 * sg.a[1] + r8 * sg.a[2] > zMost && r6 * sg.b[0] + r7 * sg.b[1] + r8 * sg.b[2] > zMost)) continue;
      const A = there(sg.a, 1), B = there(sg.b, 1);
      pushCollarSeg(single, A, B, sg.aExt ? there(sg.aExt, 1) : A, sg.bExt ? there(sg.bExt, 1) : B, sg.Xa && there(sg.Xa, 0), sg.Xb && there(sg.Xb, 0), null);
    }
    return segsNow;
  }

  /** The lines, and into `funnels` the cuffs of the open funnels, that come within the reach, and in the window no farther down than `deepest`. */
  function layLines(shmax, funnels, featAt, win, deepest) {
    const out = [];
    for (let i = 0; i < lines.top; i++) {
      const l = lines.n[i] ? movedLine(lineThing[i], shmax, false, rv) : null;
      if (!l || Math.abs(depthIn(win, l.n)) > deepest) continue;
      if (!(lines.tag[i] & 3)) { out.push(l); continue; }
      const x = cutFeat(featAt, l);
      if (x) funnels.push({ c: l.c, orient: l.orient, n: l.n, f: x.i, dashOrigin: l.dashOrigin });
    }
    return out;
  }

  return {
    rv, begin, follow, tend, takeOver, eachIn, turnAt, lineAt, layPoints, layIdeal, laySegs, layLines,
    get live() { return live; }, get added() { return added; }, get gone() { return gone; },
  };
}

/** The same kinds with nothing on them but the cusps. */
const cuspsAlone = (told) => ({ ...told, alone: true, kinds: told.kinds.map((k) => ({ ...k, points: [], lines: [], plain: [], special: [] })) });

export function createKeptMarks(cusps = false) {
  let geo = null, feats = null, skipSegs = false, told = null;                         // whose marks they are, and its kinds of copies (kindsOf)
  let now = createSet(), next = createSet(), begun = false;                            // the set that serves, and the one after it, where that is begun

  /**
   * The scene of the marks alone, for the surface m as it stands and its features `given` (by name in `featAt`), as `walk` says
   * (page-scene-reach.js, walkOf: how far out, in what window, whether the mirrors are left out; seenTo: the cosh of how far a mark is seen;
   * bySteps: what comes into the picture may come over some pictures).
   */
  return function marksScene(m, walk, given, featAt) {
    const g = m.geo, skip = !!walk.skipSegs, win = windowOf(g, walk), reach = reachOf(g, walk.rBase, walk, win.hasUhp);
    let why = '', zMarks = reach.zFeatMax;
    if (geo !== g || feats !== given || skipSegs !== skip) {
      why = geo ? 'the shape changed' : 'the first walk';
      geo = g; feats = given; skipSegs = skip;
      told = kindsOf(g, g.st, given, featAt, skip);
      if (cusps) told = cuspsAlone(told);
    } else {
      why = now.follow(g);
      // (not in the first list of a surface: from that one the page takes how large the mark of each point is, by the point nearest it,
      // marks.js, markUnits, and where Lengths are long that may stand farther out than any mark is seen)
      if (walk.seenTo < zMarks) zMarks = walk.seenTo;
    }
    if (cusps) zMarks = walk.seenTo;
    const R = Math.min(reach.rWalk, told.alone ? Math.acosh(zMarks) : Infinity), box = win.hasUhp && !!win.tileFrustum;
    let taken = 0;                                                                     // (how many copies are taken in for this picture)
    if (!why) {
      now.tend(R, win, box, walk.bySteps ? Math.max(STEP, now.live) : Infinity); taken = now.added;
      if (!now.live) why = 'nothing was left';
    }
    if (why) {
      now.begin(g, told); now.tend(R, win, box); taken = now.added;
      begun = false;
    } else {
      const far = Math.acosh(Math.max(1, now.rv[8]));
      if (begun) next.follow(g);
      else if (far > farthest(R) - SOONER) { next.begin(g, told, now); begun = true; }
      if (begun) {
        const filled = next.tend(R, win, box, far > farthest(R) ? Infinity : Math.max(200, PART * now.live));
        taken += next.added;
        if (filled) { next.takeOver(R, win, box); [now, next] = [next, now]; begun = false; }
      }
    }

    protoStats.frames++;
    if (why) { protoStats.fullRebuilds++; protoStats.lastRebuildWhy = why; }
    protoStats.addedTiles += taken; protoStats.evictedTiles += now.gone; protoStats.reusedTiles += Math.max(0, now.live - taken);

    // (over a print laid by tiles the lines end by their height over the edge, as the mirrors do. By the reach alone, which is a way from the picture's middle, there were arcs of a third of a
    // pixel along the middle of the band's edge and none under two at its ends: on o2 its last three rows were lighter there by 11 of L*)
    const funnels = [], cones = now.layPoints(win, zMarks), lines = now.layLines(reach.shmax, funnels, featAt, win, walk.uhpCull && walk.uhpCull.linesTo ? win.uSegMaxDen : Infinity);
    return { kind: 'H', cones, lines, segs: skip ? [] : now.laySegs(win, reach.zSegMax), glides: [], ideal: now.layIdeal(win), funnels, rims: [], rungs: [], tiles: null };
  };
}
