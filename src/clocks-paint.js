// clocks-paint.js — the scrolls of a picture onto a canvas, from what was laid (clocks-layout.js): what each kind of copy
// shows at a time, the empty bands, the full parts with what the fronts swept in the exposure, and the outlines.

import { flowOf } from './tc-group.js';
import { SCROLLS, clockPhase, clockBack, clockColour, clockColours, clockMeanInk, fillRungs, fillShare, fillSweep, fillSweepBack, sweepRungs, emptyRgbOf, CLOCK_FAINT, clockStrength, clockMixRgb, clockRimColor, clockBody, CLOCK_WHOLE } from './clocks.js';
import { clockInk } from './ink-palette.js';
import { SIZES, FADES, FLAT_PX, sizeOf, sizePx } from './clocks-layout.js';
import { band, stamp, canonPoints } from './clocks-outline.js';
import { roundPiece } from './clocks-pieces.js';
import { layByFar } from './clocks-far.js';
import { sized, whenEmptied } from './print-canvas.js';

const TAU = 2 * Math.PI;
const css = (c, a = 1) => `rgba(${Math.round(255 * c[0])},${Math.round(255 * c[1])},${Math.round(255 * c[2])},${a})`;
const tint = (dark, a) => (dark ? `rgba(255,255,255,${a})` : `rgba(20,30,45,${a})`);
/** How strong the scrolls of the step b are drawn; -1: those that are all there. */
const strengthAt = (b) => (b < 0 ? 1 : clockBody(sizePx(b)));

/**
 * What each kind of copy shows at the time t: its part of the period, its colour, and (`spans`) between which two
 * places on each ladder it is full. Halfway through its period a band is full, and every scroll of the still print
 * stands there, whatever offset in time its copy has. `empty`: the ink of its empty band, `ink` itself but where time by
 * itself moves the colours and the band behind its front is the next round's already (`emptyColour`, the number: clocks.js, clockColours).
 */
export function kindsAt(set, still, t, spans = false, expo = null) {
  const cls = [], phases = [], inks = [];
  const useSweep = !!(expo && expo.dPhi > 1e-6 && expo.nSlices > 0);
  for (let v = 0; v < set.N; v++) {
    // Several group elements can have the same offset or show the same colour.
    // Only the offset moves the fill front, and which way time runs. Keep the class order for painting.
    const back = !still && clockBack(set, v), offset = (still || !set.m ? 0 : 2 * flowOf(set)[v].t) + (back ? 1 : 0), [colour, emptyColour] = still ? Array(2).fill(clockColour(set, v)) : clockColours(set, v, t);
    if (!phases[offset]) {
      const ph = still ? 0.5 : clockPhase(set, v, t);
      if (useSweep) {
        const sw = (back ? fillSweepBack : fillSweep)(ph, expo.dPhi, expo.soft, expo.nSlices);
        phases[offset] = {
          ph,
          part: sw.part,
          span: spans ? SCROLLS.map((M) => fillRungs(ph, M)) : null,
          sweep: spans ? SCROLLS.map((M) => sweepRungs(sw, M)) : null,
        };
      } else {
        phases[offset] = { ph, part: fillShare(ph), span: spans ? SCROLLS.map((M) => fillRungs(ph, M)) : null, sweep: null };
      }
    }
    const { ph, part, span, sweep } = phases[offset];
    const inkOf = (c) => (inks[c] ??= clockInk(set.n, c));
    cls.push({ ph, ink: inkOf(colour), empty: inkOf(emptyColour), part, colour, emptyColour, span, sweep, back });
  }
  return cls;
}

// ---- the empty bands and the outlines
/**
 * The paths a picture was laid into, colour by colour: those of the large scrolls, then those of each step of size below them. Where time moves the colours they are laid by the kind of copy (clocks-layout.js, `byKind`), and
 * have the ink that its empty band has now (`cls`: kindsAt): two kinds of one colour at home may be in different rounds.
 */
function eachPaths(laid, each, cls = null) {
  laid.paths.forEach((at, i) => { const ink = laid.byKind ? cls?.[i].empty : clockInk(laid.paths.length, i); for (const s of [at, ...at.sizes]) if (s) each(s, ink); });
}
/**
 * Every scroll that is laid, empty: its own colour, thin (clocks.js, CLOCK_FAINT), a small one's as strong as the scroll is
 * there. (pole: a scroll that lies over a globe's far point, drawn inside out; see clocks-pieces.js, layLimb)
 */
function fillEmpties(h, laid, cls) {
  eachPaths(laid, (s, ink) => {
    h.fillStyle = css(ink, CLOCK_FAINT * s.body);
    if (s.both) h.fill(s.both);
    if (s.fill) h.fill(s.fill);
    if (s.poled) h.fill(s.pole, 'evenodd');
  }, cls);
}
/** And its outline. (finer: a part of a picture that the Surface wears has so many px to one of that picture's, disc.js, setPart) */
function strokeEdges(h, laid, dark, finer = 1) {
  h.lineJoin = 'round'; h.lineCap = 'round';
  eachPaths(laid, (s) => {
    if (!(s.line > 0)) return;
    h.strokeStyle = tint(dark, (dark ? 0.42 : 0.5) * s.line); h.lineWidth = (0.75 + 0.25 * s.line) * finer;
    if (s.both) h.stroke(s.both);
    if (s.edge) h.stroke(s.edge);
  });
}

// ---- the full parts
// The full part of a clock is the rest of its ink, added to what the empty scroll under it has (`lighter`), so that the two
// come to the whole ink and no more. Laid over it instead, the full part's soft edge had the empty scroll's under it: a scroll
// filled to the end was a little heavier at its rim than the same one of the Scrolls, and than itself in motion, where every
// sample is the one part or the other (clocks-mesh-gl.js). `share`: how much of the ink is laid: all of it in the still print.
// (And all of it where the empty scroll under it is of another colour, laid over that: two colours added up are neither.)
// The small scrolls' full parts are filled by the scrolls' size: one path for those that are all there, the last, and
// one for each step of size below them.
const pathFor = (paths, px) => { const b = px < CLOCK_WHOLE ? sizeOf(px) : SIZES; return paths[b] || (paths[b] = new Path2D()); };
const fillSizes = (g, paths, ink, share = 1) => { for (let b = 0; b <= SIZES; b++) if (paths[b]) { g.fillStyle = css(ink, share * (b === SIZES ? 1 : clockBody(sizePx(b)))); g.fill(paths[b]); } };

/**
 * The cells of a scroll by the rung that they begin on, for the time that they are laid as they are: { of: rung → where each stands in the list, long: the longest of them along the ladder }. A front is on one rung or two. (Until Wed 30 Dec 2026 each of its slices looked at every cell of the scroll: by
 * the ends of Mercator's strip, in the Clocks of ∗532 on a phone, that was 400,000 lines of script a picture)
 */
const RUNGS = new WeakMap();
function rungsOf(cs) {
  let by = RUNGS.get(cs);
  if (by) return by;
  RUNGS.set(cs, by = { of: new Map(), long: 0 });
  for (let q = 0; q < cs.length; q += 12) {
    const s0 = cs[q + 8], s1 = cs[q + 9], k = Math.floor(s0);
    if (!(s1 > s0)) continue;
    by.long = Math.max(by.long, s1 - s0);
    if (by.of.has(k)) by.of.get(k).push(q); else by.of.set(k, [q]);
  }
  return by;
}
/** Each cell of cs that has a part between the places lo and hi: each(q, from, to). `whole`: the rungs [from, to) that are laid already. */
export function cellsBetween(cs, lo, hi, each, whole = null) {
  const { of, long } = rungsOf(cs);
  for (let k = Math.floor(lo - long); k < hi; k++) {
    if (whole && k >= whole[0] && k < whole[1] && long <= 1) continue;
    for (const q of of.get(k) ?? []) { const from = Math.max(lo, cs[q + 8]), to = Math.min(hi, cs[q + 9]); if (to > from + 1e-9) each(q, from, to); }
  }
}

/** Of the cell at q of cs (a cell round a branch point runs from the place cs[q + 8] to the place cs[q + 9] along the band, its first two corners on the one side of it) the part between the places lo and hi, into the path g. */
function cellPart(g, cs, q, lo, hi) {
  const s0 = cs[q + 8], s1 = cs[q + 9], fa = (lo - s0) / (s1 - s0), fb = (hi - s0) / (s1 - s0);
  const ax = cs[q], ay = cs[q + 1], bx = cs[q + 2], by = cs[q + 3], cx = cs[q + 4], cy = cs[q + 5], dx = cs[q + 6], dy = cs[q + 7];
  g.moveTo(ax + fa * (bx - ax), ay + fa * (by - ay)); g.lineTo(ax + fb * (bx - ax), ay + fb * (by - ay));
  g.lineTo(dx + fb * (cx - dx), dy + fb * (cy - dy)); g.lineTo(dx + fa * (cx - dx), dy + fa * (cy - dy));
}

/**
 * The full parts of the small scrolls of one kind, by the scrolls' size (pathFor). `parts`: for each fineness, the
 * stretches [from, to] of its ladder. The scrolls of `flats` have points of their own; to those of `slid` the part of
 * the scroll's own outline, laid once for each fineness, is stretched and slid.
 */
function smallParts(flats, slid, parts) {
  const paths = [];
  for (const it of flats) {
    const M = SCROLLS[it.lod];
    for (const [lo, hi] of parts[it.lod]) if (hi > lo + 1e-9) band(pathFor(paths, it.px), it, M, lo, hi, 0, M.rl.length - 1);
  }
  if (slid.length) slidParts(paths, slid, parts);
  return paths;
}
function slidParts(paths, slid, parts) {
  const own = SCROLLS.map((M, lod) => {
    let q = null;
    for (const [lo, hi] of parts[lod]) if (hi > lo + 1e-9) band(q || (q = new Path2D()), { pts: canonPoints()[lod], flat: true }, M, lo, hi, 0, M.rl.length - 1);
    return q;
  });
  for (const it of slid) if (own[it.lod]) pathFor(paths, it.px).addPath(own[it.lod], it.mat);
}

/**
 * The one path that a picture's scrolls, or their parts, go into: g's own, or another where some of them come by one call (addPath).
 *   of(at)       where a scroll is traced whose places are `at` (clocks-layout.js: the matrices that bring it there, or null): those that come by the same matrices are traced into one path, and that is brought
 *   fill(rule)   all of it, in the colour that stands
 */
function onePath(g, items) {
  const all = typeof Path2D === 'function' && items.some((it) => it.at !== undefined || it.cells) ? new Path2D() : null, by = new Map();
  if (!all) g.beginPath();
  return {
    of: (at) => { if (!at) return all || g; let path = by.get(at); if (!path) by.set(at, (path = new Path2D())); return path; },
    fill: (...rule) => { for (const [at, path] of by) stamp(all, path, at); if (all) g.fill(all, ...rule); else g.fill(...rule); },
  };
}
/** Scrolls whose part between two fronts lies over a globe's far point (`over`: the scroll, its model and the two places, one scroll after another), each filled by itself, inside out: see clocks-pieces.js, layLimb. */
function fillInsideOut(g, over) {
  for (let q = 0; q < over.length; q += 4) {
    const it = over[q], M = over[q + 1], lim = it.limb, to = onePath(g, [it]), path = to.of(it.at);
    band(path, it, M, over[q + 2], over[q + 3], 0, M.rl.length - 1);
    path.moveTo(lim.cx + lim.R, lim.cy); path.arc(lim.cx, lim.cy, lim.R, 0, TAU);
    to.fill('evenodd');
  }
}

/** Whether the fronts of the small scrolls go far enough in the exposure to be told. `frontFactor`: how far a front goes in it, for each pixel of a scroll's reach. */
const smallSwept = (k, frontFactor) => !!k.sweep && frontFactor * FLAT_PX >= 0.35;
/** The full parts of the small scrolls of the kind v, by their size. `k`: what the kind shows now (kindsAt). */
function smallFull(g, laid, v, k, share, frontFactor) {
  const flats = laid.flats[v] || [], slid = laid.slid[v] || [];
  if (!(flats.length || slid.length) || typeof Path2D !== 'function') return;
  if (smallSwept(k, frontFactor)) { fillSizes(g, smallParts(flats, slid, k.sweep.map((s) => s.solids)), k.ink, share); return; }
  // The small scrolls of this kind, drawn with straight sides. Their fronts move a fraction of a pixel a
  // frame (the largest of them is FLAT_PX in reach, some fifty pixels of band, which the colour runs along in
  // three seconds), so their full parts are worked out once for each hundred-and-twentieth of the period
  // and filled from one kept path until the next: while the picture stands, one frame in three.
  const stepKey = Math.floor(120 * k.ph);
  let kp = laid.flatKept[v];
  if (!kp || kp.step !== stepKey) kp = laid.flatKept[v] = { step: stepKey, paths: smallParts(flats, slid, k.span.map((s) => (s ? [s] : []))) };
  fillSizes(g, kp.paths, k.ink, share);
}
/** And what their fronts swept in the exposure. `emptyRgb`: the colour of the kind's empty band. */
function smallSlices(g, laid, v, k, emptyRgb, frontFactor) {
  const flats = laid.flats[v] || [], slid = laid.slid[v] || [];
  if (!(flats.length || slid.length) || typeof Path2D !== 'function' || !smallSwept(k, frontFactor)) return;
  const sw0 = k.sweep[0];
  for (let si = 0; si < sw0.slices.length; si++) {
    const paths = [];
    for (const it of flats) {
      const M = SCROLLS[it.lod], sl = k.sweep[it.lod].slices[si];
      if (!sl) continue;
      const pad = it.px >= CLOCK_WHOLE ? 0.35 * (sl.r1 - sl.r0) : 0;
      const lo = sl.dir < 0 ? Math.max(0, sl.r0 - pad) : sl.r0;
      const hi = sl.dir > 0 ? Math.min(M.rl.length - 1, sl.r1 + pad) : sl.r1;
      if (hi > lo + 1e-9) band(pathFor(paths, it.px), it, M, lo, hi, 0, M.rl.length - 1);
    }
    if (slid.length) slidParts(paths, slid, k.sweep.map((s) => { const sl = s.slices[si]; return sl ? [[sl.r0, sl.r1]] : []; }));
    fillSizes(g, paths, clockMixRgb(emptyRgb, k.ink, sw0.slices[si].a));
  }
}
/**
 * What the fronts of these scrolls swept in the exposure, a slice after another, each in its colour between an empty
 * band's and the kind's. `b`: the step of the scrolls' size, -1 for those that are all there.
 */
function paintSlices(g, items, b, k, emptyRgb, frontFactor) {
  const sw0 = k.sweep[0], bodyA = strengthAt(b);
  for (let si = 0; si < sw0.slices.length; si++) {
    const sliceCol = css(clockMixRgb(emptyRgb, k.ink, sw0.slices[si].a), bodyA), to = onePath(g, items);
    let any = false, overSlice = null;
    for (const it of items) {
      const M = SCROLLS[it.lod], sl = k.sweep[it.lod].slices[si];
      if (!sl) continue;
      if (it.cells) {
        const cs = it.cells, path = to.of(it.at);
        cellsBetween(cs, sl.r0, sl.r1, (q, lo, hi) => { cellPart(path, cs, q, lo, hi); any = true; });
        continue;
      }
      if (frontFactor * (it.px || 0) < 0.4) continue;
      const pad = b < 0 ? 0.35 * (sl.r1 - sl.r0) : 0;
      const sLo = sl.dir < 0 ? Math.max(0, sl.r0 - pad) : sl.r0;
      const sHi = sl.dir > 0 ? Math.min(M.rl.length - 1, sl.r1 + pad) : sl.r1;
      if (layParts(to.of(it.at), it, M, sLo, sHi, (lo, hi) => (overSlice ||= []).push(it, M, lo, hi))) any = true;
    }
    if (any || overSlice) g.fillStyle = sliceCol;
    if (any) to.fill();
    if (overSlice) fillInsideOut(g, overSlice);
  }
}
/** Of each stretch of its ladder that the chart shows of a scroll, the part between the places from and to, into the path. One that lies over a globe's far point is told to `over`: it is drawn by itself, inside out. → was any laid? */
function layParts(path, it, M, from, to, over) {
  const { runs, far } = it;
  let any = false;
  for (let r = 0; r < runs.length; r += 2) {
    const lo = Math.max(from, runs[r]), hi = Math.min(to, runs[r + 1]);
    if (!(hi > lo + 1e-9)) continue;
    if (it.pole !== undefined && it.pole > lo && it.pole < hi) { over(lo, hi); continue; }
    band(path, it, M, lo, hi, far ? 0 : runs[r], far ? M.rl.length - 1 : runs[r + 1]);
    any = true;
  }
  // (and what of it is by the far point of a map that goes round that)
  for (let r = 0; far && r < far.near.length; r += 2) { const lo = Math.max(from, far.near[r]), hi = Math.min(to, far.near[r + 1]); if (hi > lo + 1e-9) { layByFar(path, it, M, lo, hi); any = true; } }
  return any;
}
/** The full parts of these scrolls (`b`: as paintSlices has it; `share`: as fillSizes has it). `keeps`: another picture of them comes, with the fronts a little farther on (layKept). */
function paintFull(g, items, b, k, share, frontFactor, keeps) {
  // (the cells round a branch point overlap the band's other pieces by a hair, layCells: all of a picture's go into one path,
  // that no place of a scroll is filled twice)
  const to = onePath(g, items);
  let over0 = null;
  for (const it of items) {
    const span = k.span[it.lod], M = SCROLLS[it.lod], sw = k.sweep ? k.sweep[it.lod] : null, path = to.of(it.at);
    const useStaticSpan = !sw || (!it.cells && frontFactor * (it.px || 0) < 0.4);
    const solids = useStaticSpan ? (span ? [span] : []) : sw.solids;
    if (!solids.length) continue;
    // (full from end to end, as every scroll of the still print is: that has been traced for its empty band)
    if (it.own && !it.own.poled && !(solids[0][0] > 0) && solids[0][1] >= M.rl.length - 1) { path.addPath(it.own.fill); continue; }
    if (it.cells) { fullCells(path, it, solids); continue; }
    for (const [lo, hi] of solids) if (!keeps || !layKept(path, it, M, lo, hi)) layParts(path, it, M, lo, hi, (from, to) => (over0 ||= []).push(it, M, from, to));
  }
  g.fillStyle = css(k.ink, share * strengthAt(b));
  to.fill();
  if (over0) fillInsideOut(g, over0);
}
/** Of a scroll's cells round a branch point, the part between the two fronts: the pieces that are full from end to end as they were laid (`rungs`: clocks-layout.js, layCells), and the cells of the two pieces the fronts are in, cut. */
function fullCells(path, it, solids) {
  const { cells: cs } = it, rungs = it.rungs || [], fullLo = Math.ceil(solids[0][0] - 1e-9), fullHi = Math.floor(solids[0][1] + 1e-9);
  for (const [k, one] of rungs) if (k >= fullLo && k < fullHi) path.addPath(one);
  const whole = it.rungs && fullHi > fullLo ? [fullLo, fullHi] : null;
  for (const [rLo, rHi] of solids) cellsBetween(cs, rLo, rHi, (q, lo, hi) => { if (!whole || cs[q + 8] < fullLo - 1e-6 || cs[q + 9] > fullHi + 1e-6) cellPart(path, cs, q, lo, hi); }, whole);
}

/** Every so many rungs the full part of a scroll that stays as it was traced is traced anew as far as there: from the foot, or from there to the eye. */
const PART_RUNGS = 4;
/** Do all the pieces of the band, from rung to rung, lie the same way round, so that it is what its parts are together? (By the rim of the equal-area disc a scroll may fold over itself, and where it does its outline goes round nothing.) */
function liesPlain({ pts }, M) {
  let way = 0;
  for (let k = 0; k < M.rl.length - 1; k++) { const area = roundPiece(M, pts, k); if (area * way < 0) return false; way ||= area; }
  return true;
}
/**
 * The full part of such a scroll between the places lo and hi, into the path. One of the two is an end of the scroll, for the colour runs in from the foot to the eye and drains after itself: so but for the last rungs before the front
 * it is the same from picture to picture, and goes by one call. The two meet edge to edge on a rung. (With a rung in both, their sides lay on one another there, and Chrome's soft edge adds up what each of two sides covers. And that is
 * a rung before the front at least: of a sliver between the two that edge is a quarter of a pixel off.)
 * False: it is another part than that; or the scroll is not the sum of its parts, for a limb cuts it or it folds; or it is seen for the first time, as every one is on a ball that turns.
 */
function layKept(path, it, M, lo, hi) {
  const last = M.rl.length - 1, { runs, far } = it, fromFoot = !(lo > 0);
  if (it.kept === undefined || it.back || (!far && (runs.length !== 2 || runs[1] - runs[0] !== last)) || !(fromFoot || hi >= last)) return false;
  // (`kept`: null, it is seen for the first time; 1, for the second; and then its part, or false where it has none)
  if (it.kept === null) { it.kept = 1; return false; }
  if (it.kept === 1) it.kept = (!!far || liesPlain(it, M)) && { to: 0, part: null };
  const at = PART_RUNGS * (fromFoot ? Math.floor((hi - 1) / PART_RUNGS) : Math.ceil((lo + 1) / PART_RUNGS)), to = fromFoot ? at : -at;
  if (!it.kept || !(at > 0 && at < last)) return false;
  if (it.kept.to !== to) { it.kept = { to, part: new Path2D() }; layParts(it.kept.part, it, M, fromFoot ? 0 : at, fromFoot ? at : last); }
  path.addPath(it.kept.part);
  layParts(path, it, M, fromFoot ? at : lo, fromFoot ? hi : at);
  return true;
}

/** Smooth circular rim merge band for closed hyperbolic disc/Klein views (matching clocks-mesh-gl.js). */
function paintRimRing2D(g, ring, rgb) {
  const { cx, cy, Rpx, rStart, stops } = ring;
  if (!(Rpx > 0) || !stops || !stops.length) return;
  g.save();
  g.beginPath();
  g.arc(cx, cy, Rpx, 0, TAU);
  if (rStart > 0.5) {
    g.moveTo(cx + rStart, cy);
    g.arc(cx, cy, rStart, 0, TAU, true);
  }
  const span = Rpx - rStart;
  if (span > 1e-3 && typeof g.createRadialGradient === 'function') {
    const grad = g.createRadialGradient(cx, cy, rStart, cx, cy, Rpx);
    for (const s of stops) {
      const t = Math.max(0, Math.min(1, (s.r - rStart) / span));
      grad.addColorStop(t, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${s.w})`);
    }
    g.fillStyle = grad;
  } else {
    g.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  }
  g.fill();
  g.restore();
}

/**
 * The painter of a view's scrolls. `canvas`: the view's own, whose size the kept pictures have.
 *
 * paint(g, pr, cls, expo, ground, onScreen) lays the picture onto the canvas g (css pixels), on which nothing is yet: the parts
 * of a scroll's ink are added up there (`share`, above), and a ground is laid under them afterwards. `pr`: the picture as the view
 * prepared it, with what was laid for it (pr.laid); `cls`: what each kind of copy shows (kindsAt); `expo`: how far the fronts
 * go in the exposure; `ground`: the three bytes of the colour behind the canvas, or null; `onScreen`: it is drawn on the
 * canvas here, and not into another picture. True where the two kept pictures were laid down. `again()`: asks for another picture, where
 * the browser has emptied the two.
 */
export function createClocksPaint(canvas, again = () => {}) {
  // (what does not change while the picture stands, kept as two pictures: the empty scrolls under the colour, their outlines over it)
  const layer = () => (typeof document !== 'undefined' ? whenEmptied(document.createElement('canvas'), () => { keptFor = null; again(); }) : null);
  let under = null, over = null, keptFor = null;
  /**
   * While the picture stands, the empty scrolls and the outlines are the same at every frame: each is drawn once into a
   * picture of its own and laid down from there (a path of thousands of sides is filled and stroked once, not sixty times
   * a second: his note of Fri 11 Dec 2026, 11:48, the Clocks jerking on his phone). While it moves they are drawn
   * straight, since the next frame has other places. false: there is nowhere to keep them. (Where time moves the colours the
   * empty ones are laid anew as one of them takes the next colour: once in a round of each.)
   */
  function keepLayers(laid, W, dark, cls) {
    if (!(under || (under = layer())) || !(over || (over = layer()))) return false;
    const dpr = canvas.width / Math.max(1, W), keepKey = laid.stamp + '|' + (dark ? 1 : 0) + '|' + canvas.width + 'x' + canvas.height + (laid.byKind ? '|' + cls.map((k) => k.emptyColour) : '');
    if (keptFor !== keepKey) {
      for (const [cv, lay] of [[under, (h) => fillEmpties(h, laid, cls)], [over, (h) => strokeEdges(h, laid, dark)]]) {
        const h = sized(cv, canvas.width, canvas.height).getContext('2d');
        h.setTransform(1, 0, 0, 1, 0, 0); h.clearRect(0, 0, cv.width, cv.height); h.setTransform(dpr, 0, 0, dpr, 0, 0);
        lay(h);
      }
      keptFor = keepKey;
    }
    return true;
  }
  return (g, pr, cls, expo, ground, onScreen) => {
    const { W, H, dark, laid, still } = pr;
    // the empty scrolls, the full parts in each kind's colour, then every scroll's outline over both
    g.lineJoin = 'round'; g.lineCap = 'round';
    const kept = !still && onScreen && laid.frames > 0 && !!laid.paths[0].both && keepLayers(laid, W, dark, cls);
    const clipDisc = !!(pr.discClip && typeof g.save === 'function' && typeof g.clip === 'function' && typeof g.restore === 'function');
    if (clipDisc) {
      g.save();
      g.beginPath();
      g.arc(pr.discClip.cx, pr.discClip.cy, pr.discClip.R, 0, TAU);
      g.clip();
    }
    if (laid.rimRing && typeof g.arc === 'function') {
      const rgb = clockRimColor(cls, dark, ground, laid.rimCover, laid.rimRing.least);
      if (rgb) paintRimRing2D(g, laid.rimRing, rgb);
    }
    // (SC7: a scroll of the still print is full from end to end, and has no empty part to lay under it)
    if (kept) g.drawImage(under, 0, 0, W, H); else if (!still) fillEmpties(g, laid, cls);
    const frontFactor = 2 * expo.dPhi * (1 + expo.soft) * SCROLLS[1].total, share = still ? 1 : 1 - CLOCK_FAINT;
    for (let v = 0; v < cls.length; v++) {
      const k = cls[v], { empty = k.ink } = k, dotsV = laid.dots[v], emptyRgb = k.sweep ? emptyRgbOf(empty, ground, dark) : null, isOver = empty !== k.ink, much = isOver ? 1 : share;
      const steps = [laid.items[v], ...laid.faint[v]].map((items, i) => [items, i - 1]).filter(([items]) => items && items.length);
      if (!still && !isOver) g.globalCompositeOperation = 'lighter';
      smallFull(g, laid, v, k, much, frontFactor);
      for (const [items, b] of steps) paintFull(g, items, b, k, much, frontFactor, !pr.once);
      if (!still) g.globalCompositeOperation = 'source-over';
      if (k.sweep) { smallSlices(g, laid, v, k, emptyRgb, frontFactor); for (const [items, b] of steps) paintSlices(g, items, b, k, emptyRgb, frontFactor); }
      // (a dot is as strong as its scroll is full, and fainter the smaller it is)
      if (laid.dotted) for (let b = 0; dotsV && b < FADES; b++) {
        if (!dotsV[b]) continue;
        g.fillStyle = css(clockMeanInk(k), clockStrength(k.part) * ((b + 1) / FADES));
        g.fill(dotsV[b]);
      }
    }
    if (kept) g.drawImage(over, 0, 0, W, H); else strokeEdges(g, laid, dark, pr.finer);
    if (clipDisc) g.restore();
    if (onScreen) laid.frames++;
    return kept;
  };
}
