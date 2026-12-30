// clocks-walk.js — which copies of the piece a picture of the Clocks shows (clocks-view.js): walked to from the copy under
// its middle, kept while the picture moves a little, and set against the walk before, so that a copy that came or went at
// once in the middle of the picture is counted.

import { apply3, mul3, invIso } from './tc-group.js';
import { onH, fix0 } from './print-canvas.js';
import { tcLocate } from './tc-kernel.js';
import { EUCLID_RING_COPIES } from './euclid-chart.js';
import { FRIEZE_PERIOD } from './euclid-rosette.js';
import { clockCopies, walkPlaces } from './clocks.js';
import { copiesRound } from './ring-copies.js';
import { nowMs } from './browser.js';
import { straightRim } from './chart-kinds.js';

const DEFAULT_RING_HALF = 0.5 * EUCLID_RING_COPIES * FRIEZE_PERIOD;
const MOST = 2400;          // copies drawn at most
export const LEAST_PX = 0.5;  // nothing smaller than this is drawn, nor walked beyond: a dot is gone by here
const WALK_PAD = 140;       // the copies are walked this far beyond the picture's edge, and down to WALK_LEAST of the least
const WALK_LEAST = 0.7;     // size drawn, so that the walk need not be made again until the picture has moved by REWALK_PX
const REWALK_PX = WALK_PAD / 2;
const UHP_PAD = 240;        // wider UHP walk margin cuts fast Play x16 rewalk frequency nearly in half while keeping 50% safety room (n-1213-085638)
const UHP_REWALK = UHP_PAD / 2;
const walkPad = (r, span, scale, side, basePad = WALK_PAD) => r * scale + basePad + Math.min(1.5 * side, 2 * (span || 0) * scale);
const CUT_ROOM = 1.4;       // where the walk stopped at MOST, dots are gone by this many times the largest size it left out
const AUDIT_PX = 2.5;       // a copy this large that one walk has and the next has not, in the picture, is counted (state().pops)
// At distance d on the Poincaré disc the local scale can grow by exp(d).
// Spend half the margin between the walk's smallest dot and a visible
// jump, leaving room for the next swipe frame. M[8] is cosh(d).
const DISC_REWALK_Z = Math.cosh(0.5 * Math.log(AUDIT_PX / (WALK_LEAST * LEAST_PX)));
// A walk stopped by MOST has only CUT_ROOM between its smallest retained
// centre and the drawing threshold. Refresh before an omitted dot can
// grow through it. For the Klein projection put() scales as z^(-3/2).
const CAPPED_DISC_Z = Math.cosh(Math.log(CUT_ROOM));
const CAPPED_KLEIN_Z = Math.cosh(Math.log(CUT_ROOM) * 2 / 3);

/** Whether the picture `pic` stands as the one of the pose `p` did: its size, its zoom and its chart, and nothing in it moved that shows. */
export function samePose(p, pic) {
  if (!p || p.W !== pic.W || p.H !== pic.H || p.zoom !== pic.zoom || p.chartKey !== pic.chartKey) return false;
  if (Math.abs(p.ox - pic.ox) >= 5e-5 || Math.abs(p.oy - pic.oy) >= 5e-5) return false;
  const m = p.T, T = pic.T;
  for (let i = 0; i < 9; i++) if (Math.abs(m[i] - T[i]) >= 5e-6) return false;
  return true;
}
/** The pose of the picture, into `p` where there is one. */
export function savePose(p, pic) {
  const out = p || { W: 0, H: 0, zoom: 0, chartKey: '', T: new Float64Array(9), ox: 0, oy: 0 };
  out.W = pic.W; out.H = pic.H; out.zoom = pic.zoom; out.chartKey = pic.chartKey; out.ox = pic.ox; out.oy = pic.oy;
  for (let i = 0; i < 9; i++) out.T[i] = pic.T[i];
  return out;
}

/** The corners of the picture as points of the model, in a chart that shows it to a horizon (the half-plane, the band). */
function horizonCorners(disc, W, H) {
  // The horizon itself has no finite inverse. Step just inside
  // the chart, past the v = .004 numerical limit of unproject. (The band has one at its head as well.)
  const G = disc.hypGeom(), isBand = disc.chart === 'band', upright = isBand && G.upright;
  const left = upright ? Math.max(0, G.xLeft + 0.005 * G.S) : 0, right = upright ? Math.min(W, G.xRight - 0.005 * G.S) : W;
  const top = isBand && !upright ? Math.max(0, G.yTop + 0.005 * G.S) : 0, bottom = upright ? H : Math.min(H, G.y0 - 0.005 * G.S);
  return [
    disc.toPoint(left, top).p, disc.toPoint(right, top).p,
    disc.toPoint(left, bottom).p, disc.toPoint(right, bottom).p,
  ];
}

/**
 * The walk of a Clocks view. `deps`: the view's (createClocksView): cameraTravel, cameraMark, copyCheck, pop. A picture `pic` is
 * the view's record of the one it prepares (createClocksView, `pic`).
 *   follow(pic)      the copies this picture shows, in `copies`: the last walk's, or a new one's where that has been outgrown
 *   copies, copyView they, and the picture's matrix they were last asked for with
 *   walked           the last walk: its picture's size and chart, and where its middle was, as a point of the piece's frame
 *   leastPx(pic)     the least size drawn, px
 *   forget()         the next picture is looked at anew, wherever it stands
 *   unseen()         the picture has been drawn since without a walk (clocks-fold-gl.js): the last one is no word of what was shown
 *   pops, popLast, lost   how many copies came or went at once, the last such change, and how many audits could not lay
 *                    two walks over one another
 */
export function createClocksWalk(deps) {
  const w3 = [0, 0, 0, 0], q3 = [0, 0, 0], walkTaken = new Set(), neighbourhood = {};
  let pose = null, set = null;             // (the pose of the picture last looked at; and its scrolls: clocks.js, clocksOn)
  // (of that picture: where its middle is and how large its disc, whether the pane said so itself (paintView), and the word
  // for its size and chart that a walk which is to serve it must have been made under)
  const mid = { x: 0, y: 0, rpx: 0, ofPane: false, stand: '' };
  const walk = { walked: null, copies: [], copyView: null, pops: 0, popLast: null, lost: 0, follow, leastPx, forget: () => { pose = null; }, unseen: () => { if (walk.walked) walk.walked.unseen = true; } };

  // The walk is kept while the picture moves a little (the copies it found are a margin wider than the picture, and
  // smaller than what is drawn), and made again when the picture has moved by REWALK_PX, or has another size, zoom or
  // chart.
  function follow(pic) {
    if (samePose(pose, pic)) return;
    const { disc, W, H, zoom, chartKey } = pic, pv = typeof disc.paintView === 'function' ? disc.paintView() : null;
    set = pic.set;
    mid.x = pv ? pv.cx : W / 2; mid.y = pv ? pv.cy : H / 2; mid.rpx = pv ? pv.Rpx : 0; mid.ofPane = !!pv;
    // (a tube's ring has a hole there: its walk goes by the place of its waist that is nearest to the pane's middle)
    if (pic.C.tube) [mid.x, mid.y] = pic.C.tube.start;
    pose = savePose(pose, pic);
    // In the Poincaré disc, reuse the walked copy neighborhood across moderate zoom/pan steps
    // within the WALK_PAD / WALK_LEAST margin instead of rewalking 2400 copies on every wheel tick.
    mid.stand = pic.onDisc
      ? W + '|' + H + '|' + chartKey
      : W + '|' + H + '|' + zoom + '|' + chartKey + '|' + mid.x.toFixed(1) + '|' + mid.y.toFixed(1) + '|' + mid.rpx.toFixed(1);
    if (outgrown(pic)) walkAnew(pic);
    // Keep the walk in its own frame. Use the single scratch matrix for each copy below instead of
    // allocating a matrix and wrapper for every copy in every frame. Only state() needs the view later.
    walk.copies = walk.walked.list;
    walk.copyView = Array.from(pic.T);
  }
  /** The least size drawn, px: a dot is gone by there. Where the walk stopped at MOST, by what it left out and some room. */
  function leastPx(pic) {
    const { walked } = walk, cutScale = (pic.onDisc && walked.zoom > 0) ? Math.max(1, pic.zoom / walked.zoom) : 1;
    return Math.max(LEAST_PX, (walked.cut || 0) * cutScale);
  }

  // ---- whether the last walk serves the picture still
  /** How far beyond the picture's edge a walk goes. */
  const basePad = (C) => (C.uhp ? UHP_PAD : WALK_PAD);
  /** The last walk was for another surface, size or chart, or the picture has moved too far since. */
  function outgrown(pic) {
    const { walked } = walk, { C, T, disc } = pic;
    if (!walked || walked.stand !== mid.stand || walked.set !== set) return true;
    if (pic.onDisc && zoomedAway(walked, pic.zoom)) return true;
    if (C.ring) return !!(set.on && Math.abs(T[2] - (walked.ringTx || 0)) > 0.25);
    if (!walked.ref) return false;
    const lim = C.uhp ? UHP_REWALK : REWALK_PX, s0 = disc.toScreen(fix0(pic.kind, apply3(T, walked.ref)));
    if (!s0 || ((s0[0] - mid.x) * (s0[0] - mid.x) + (s0[1] - mid.y) * (s0[1] - mid.y)) > lim * lim) return true;
    return pic.kind === 'H' && !!deps.cameraTravel && travelledAway(walked, pic);
  }
  /** On the Poincaré disc: the zoom, or the disc's own middle, has gone out of what the walk was made for. */
  function zoomedAway(walked, zoom) {
    const zPrev = walked.zoom || 1;
    if ((zPrev < 4 && zoom >= 4) || (zPrev >= 4 && zoom < 4)) return true;
    if (zoom > zPrev && zoom / zPrev >= 1.35) return true;
    if (zoom < zPrev) {
      const outLimit = 1 + Math.min(0.25, (0.5 * REWALK_PX) / Math.max(100, walked.rpx || mid.rpx || 300));
      if (zPrev / Math.max(1e-6, zoom) >= outLimit) return true;
    }
    return Math.hypot(mid.x - (walked.midX ?? mid.x), mid.y - (walked.midY ?? mid.y)) > REWALK_PX;
  }
  /**
   * On the hyperbolic plane, by the picture's own motion since the walk (`travel`: the page's count of it, cameraTravel).
   *
   * A small mirrored tile can fold back to the centre repeatedly. Its
   * position then says little about the motion of the visible copies.
   * Refresh the walk before their travel exhausts the off-screen margin.
   */
  function travelledAway(walked, pic) {
    const { disc, C, W, H, travel } = pic, room = basePad(C);
    if (C.rim && walked.cut ? travel[8] >= (C.rim.klein ? CAPPED_KLEIN_Z : CAPPED_DISC_Z) : disc.chart === 'disc' && travel[8] >= DISC_REWALK_Z) return true;
    // In the half-plane a drag translates and scales the picture.
    // A short trip of the centre can bring in an entire strip at one
    // edge. Map the new viewport back to the previous walk. Its
    // corners bound every side under the affine half-plane drag.
    if (walked.corners) {
      const back = invIso('H', travel);
      for (const p of walked.corners) {
        if (!C.put(back, p, w3)) return true;
        // The margin narrows towards the horizon. Leave half for the next step.
        const pad = 0.5 * walkPad(set.r, set.span, w3[2], Math.max(W, H), room);
        if (w3[0] < -pad || w3[0] > W + pad || w3[1] < -pad || w3[1] > H + pad) return true;
      }
    }
    const screen = disc.toScreen(onH(apply3(travel, apply3(walked.toPic, walked.ref))));
    return !screen || ((screen[0] - mid.x) * (screen[0] - mid.x) + (screen[1] - mid.y) * (screen[1] - mid.y)) >= room * room;
  }

  // ---- a walk
  /** The places of the picture (css px) a walk begins from. */
  function startPlaces(pic) {
    const { disc, C, W, H } = pic, { limb } = C;
    // (from the copy in the middle of the picture; on a frieze's ring at 12 o'clock on the ring midline, avoiding
    // the centre hole; on Riemann's sphere from more places, for the plane's infinity may stand in the middle,
    // where every copy is too small to draw: walkPlaces, clocks.js)
    if (C.ring) return [[C.ring.cx, C.ring.cy - C.ring.ringMid]];
    const places = walkPlaces(W, H, limb);
    // The controls can leave the disc well to one side. Start at
    // the same centre used to measure travel, even with a pane open.
    if (C.rim || C.tube || mid.ofPane) places[0] = [mid.x, mid.y];
    // At strong zoom a single tile can exceed the viewport; also seed the viewport corners
    // so any neighbouring scroll intruding at an edge is reached directly without vanishing.
    if (!limb && (disc.zoom || 1) >= 4) {
      const uhpBottom = C.uhp
        ? Math.min(H - 2, disc.hypGeom().y0 - 0.005 * disc.hypGeom().S) : H - 2;
      const bot = Math.max(2, uhpBottom);
      places.push([2, 2], [W - 2, 2], [W - 2, bot], [2, bot]);
    }
    return places;
  }
  function walkAnew(pic) {
    const { kind, disc, C, T, W, H } = pic, seeds = [];
    let ref = null;
    if (kind !== 'S') {
      startPlaces(pic).forEach(([x, y], i) => {
        const at = disc.toPoint(x, y);
        if (!at || !at.p) return;
        const p = fix0(kind, apply3(pic.F.toPieceM, at.p)), loc = tcLocate(set.tc, p);
        if (!i) ref = p;
        seeds.push({ M: loc.g, vi: loc.vi });
      });
    }
    const seedQ = C.ring ? (seeds[0] ? apply3(seeds[0].M, set.q) : set.q) : null;
    const ringX0 = C.ring
      ? ((set.on && ref ? 0 : (T[0] * seedQ[0] + T[1] * seedQ[1] + T[2] * seedQ[2])) + 1.37e-3)
      : 0;
    const was = walk.walked, wanted = copyWanted(pic, ringX0), list = C.tube ? copiesRound(set, T, C.tube, wanted, neighbourhood) : clockCopies(set, wanted, seeds, MOST, neighbourhood, true);
    const cam = kind === 'H' && deps.cameraMark ? deps.cameraMark() : null;
    // (on the plane as it lies every copy is one size, and a size to go by would leave out all of them at once: in a
    // picture under 370 px the finest wallpapers had no scroll at all at the least zoom. The walk stops at the farthest there)
    walk.walked = { stand: mid.stand, W, H, set, ref, ringTx: T[2], list, chartKey: pic.chartKey, zoom: pic.zoom, midX: mid.x, midY: mid.y, rpx: mid.rpx, cut: list.cut && !C.rigid ? CUT_ROOM * list.least : 0, toPic: Array.from(T), serial: cam ? cam.serial : 0, unseen: pic.rehearsing };
    if (kind === 'H' && straightRim(disc.chart)) walk.walked.corners = was?.stand === mid.stand && was.corners ? was.corners : horizonCorners(disc, W, H);
    auditWalk(was, pic, cam);
  }

  /**
   * What a walk asks of each copy it comes to (clocks.js, clockCopies): how large the copy is drawn (its reach, css
   * pixels), or 0 where the picture has no use for it. `ringX0`: on a frieze's ring, the place of the copy it begins at.
   */
  function copyWanted(pic, ringX0) {
    const { kind, C, T, W, H } = pic, { limb } = C, walkBasePad = basePad(C);
    walkTaken.clear();
    const taken = walkTaken, side = Math.max(W, H);
    const eNegR = Math.exp(-set.r), uhpDownK = 1 - eNegR, uhpUpK = Math.exp(set.r) - 1, uhpXK = Math.sinh(set.r);
    const uhpStepDownK = eNegR * (1 - Math.exp(-(set.span || 0))), span2 = 2 * (set.span || 0);
    const ringHalf = C.ring ? (C.ring.ringHalf || DEFAULT_RING_HALF) : DEFAULT_RING_HALF;
    return (M, centre) => {
      if (kind === 'S') return 1;
      if (C.ring) {
        const dxRing = (T[0] * centre[0] + T[1] * centre[1] + T[2] * centre[2]) - ringX0;
        if (dxRing < -ringHalf || dxRing >= ringHalf) return 0;
      }
      const st = C.put(T, centre, w3);
      if (!st) return 0;
      const sx = w3[0], sy = w3[1], px = set.r * w3[2];
      if (!(px >= WALK_LEAST * LEAST_PX)) return 0;
      // (behind a limb: wanted while the scroll may still reach round to the front)
      if (st === 2 && limb && !(w3[3] > -(1.2 * px) / limb.R - 0.02)) return 0;
      // (the margin: the scroll's own reach — including hyperbolic/Klein conformal growth — the room a walk is
      // kept for, and how far the next copy's scroll may stand, so that even at extreme zoom an off-screen copy
      // whose scroll reaches into the viewport is kept and walked through)
      if (C.uhp) {
        // In UHP a hyperbolic ball of radius r at height k above the horizon reaches k*(1-e^-r) down,
        // k*(e^r-1) up, and k*sinh(r) sideways. Using the exact downward bound prevents runaway walks upward.
        const k = w3[2], dDown = k * uhpDownK, dUp = k * uhpUpK, dX = k * uhpXK;
        const padDown = dDown + walkBasePad + Math.min(1.5 * side, k * uhpStepDownK);
        const padUp = dUp + walkBasePad + Math.min(Math.max(1.5 * side, 2 * dUp), span2 * k);
        const padX = dX + walkBasePad + Math.min(Math.max(1.5 * side, 2 * dX), span2 * k);
        if (!(sx > -padX && sx < W + padX && sy > -padDown && sy < H + padUp)) return 0;
      } else {
        // (a radial view tells the lesser of its two scales, and the next copy may stand the longer way off)
        const far = Math.max(px, C.reach(T, centre, set.r, w3[2])), k = C.both ? far / set.r : w3[2];
        const pad = far + walkBasePad + Math.min(Math.max(1.5 * side, 2 * far), span2 * k);
        if (!(sx > -pad && sx < W + pad && sy > -pad && sy < H + pad)) return 0;
      }
      // (a chart that winds the plane round, as a frieze's ring does, shows many copies at one place: one of them is drawn)
      if (!C.ring) {
        const spot = Math.round(sx * 2) * 65536 + Math.round(sy * 2);
        if (taken.has(spot)) return 0;
        if (kind === 'H' && px >= 1.5) {
          const spot2 = Math.floor(sx * 2) * 65536 + Math.floor(sy * 2);
          if (taken.has(spot2)) return 0;
          taken.add(spot2);
        }
        taken.add(spot);
      }
      return px;
    };
  }

  /**
   * The audit of a walk just made (`walked`) against the one before it (`was`): a copy large enough to see, inside the
   * picture, that one walk has and the other has not, came or went at once. Counted, and told to the page's meter of pops.
   *
   * Which copy of the last walk is which of this one: on the plane and the sphere a copy keeps its place in
   * the piece's frame. On the hyperbolic plane the picture is stood on another tile now and then, and the
   * frame with it; there the last walk's copies are carried here by the picture's own motion since (the
   * page's count of it, cameraMark): where a copy stood in the picture then, moved as the picture has moved,
   * is where it stands now, and that place read in this walk's frame is the copy's place here (`cam`: that count).
   * (On a ring one walk may have a copy a whole round on from where another has it, and it is the same one on the screen.)
   */
  function auditWalk(was, pic, cam) {
    const { walked } = walk, { kind, C, T } = pic, { stand, W, H, chartKey, list } = walked;
    if (!was || was.unseen || pic.rehearsing || was.set !== set || was.chartKey !== chartKey || was.W !== W || was.H !== H || kind === 'S' || C.ring || C.tube || (kind === 'H' && !(cam && cam.serial === was.serial))) return;
    const here = kind === 'H' ? mul3(mul3(invIso('H', T), cam.M), was.toPic) : null, there = here ? invIso('H', here) : null;
    const sameFrame = !here || (
      Math.abs(here[0] - 1) < 1e-6 && Math.abs(here[4] - 1) < 1e-6 && Math.abs(here[8] - 1) < 1e-6
      && Math.abs(here[1]) < 1e-6 && Math.abs(here[2]) < 1e-6 && Math.abs(here[5]) < 1e-6
    );
    const carriedInto = (X, p, o) => {
      if (!X) return p;
      const x = X[0] * p[0] + X[1] * p[1] + X[2] * p[2], y = X[3] * p[0] + X[4] * p[1] + X[5] * p[2];
      o[0] = x; o[1] = y; o[2] = Math.sqrt(1 + x * x + y * y);
      return o;
    };
    let gone = 0, most = 0, looked = 0;
    const seenAt = (p) => {
      const st = C.put(T, p, w3);
      if (st !== 1) return 0;
      const px = set.r * w3[2];
      return px >= AUDIT_PX && w3[0] > 0 && w3[0] < W && w3[1] > 0 && w3[1] < H ? px : 0;
    };
    const least = Math.max(walked.cut, was.cut || 0);
    // clockCopies.has() tests coordinates. At large z a small hyperbolic
    // distance can span many coordinate cells, so test distance too.
    // (at the straight rims of the band and the half-plane as at a round one, since his note of Sat 19 Dec 2026, 13:05, of ∗238 on the band. Those two go
    // on past the picture's sides too, and a copy that stood wholly outside it in that pose was not shown either)
    const sides = kind === 'H' && straightRim(pic.disc.chart), oldCut = kind === 'H' && (C.rim || sides) && was.stand === stand && walk.copyView ? Math.max(LEAST_PX, was.cut) : 0;
    const unseenThen = (q) => {
      if (C.put(walk.copyView, q, w3) !== 1) return false;
      const px = set.r * w3[2], off = 1.5 * px;
      return px <= oldCut || (sides && (w3[0] < -off || w3[0] > W + off || w3[1] < -off || w3[1] > H + off));
    };
    const accountedFor = (lst, q, node) => {
      if (sameFrame && node && lst.hasNode && lst.hasNode(node)) return true;
      if (lst.has(q)) return true;
      if (kind !== 'H') return false;
      // A fast pan can bring hundreds of dots up from below the rim's
      // drawing cutoff. Test a candidate gain in the last displayed
      // pose (a walk can span several frames) before the linear search.
      // Even a perfect match there would not have drawn this copy.
      if (lst === was.list && oldCut && unseenThen(q)) return true;
      const lim = 0.02 * Math.max(1, q[2]);
      for (let i = 0; i < lst.length; i++) {
        const p = lst[i].p, dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
        if (Math.abs(dx) < lim && Math.abs(dy) < lim && (dx * dx + dy * dy - dz * dz) < 0.0004) return true;
      }
      return false;
    };
    for (const c of list) {
      const px = seenAt(c.p);
      if (!(px > least)) continue;
      looked++;
      if (!accountedFor(was.list, sameFrame ? c.p : carriedInto(there, c.p, q3), c.e)) { gone++; most = Math.max(most, px); }
    }
    const gained = gone;
    // An empty walk can align without checking a single visible copy.
    // If the last copy disappears, only the previous walk supplies one.
    let eligible = looked > 0;
    // (and those of the last walk that would be seen now: where each stands in this walk's frame)
    for (const c of was.list) {
      const p = sameFrame ? c.p : carriedInto(here, c.p, q3);
      const px = seenAt(p);
      if (!(px > least)) continue;
      eligible = true;
      if (!accountedFor(list, p, c.e)) { gone++; most = Math.max(most, px); }
    }
    // Many unmatched copies suggest a failed alignment. Count that gap in
    // coverage separately, without claiming every copy on screen jumped.
    const aligned = gone <= Math.max(6, 0.3 * looked);
    if (!pic.rehearsing) deps.copyCheck?.(aligned, eligible);
    if (!aligned) walk.lost++;
    else if (gone) {
      const change = { copies: gone, gained, lost: gone - gained, px: +most.toFixed(1) };
      walk.pops += gone; walk.popLast = { ...change, at: nowMs() };
      if (!pic.rehearsing) deps.pop?.({ kind: 'clocks-copies', ...change, px: most });
    }
  }
  return walk;
}
