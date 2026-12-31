// clocks-pieces.js — a scroll of which the chart shows only a part (the globe's far side, Peirce's square; by the far point of a map that goes round it: clocks-far.js): the band as the rungs of a ladder, which of them are shown, and what is drawn of it where it passes
// behind a limb. `L`, everywhere here: the paths a scroll is laid into, { fill, edge, pole } (clocks-layout.js, `laid`).

import { smoothRun, limbRun, turnTo, band } from './clocks-outline.js';
import { layByFar, edgeByFar } from './clocks-far.js';

const TAU = 2 * Math.PI;

/** Twice the area that the piece of a scroll's band from the rung k to the next goes round on the screen: below nought where that is the other way round. */
export function roundPiece(M, pts, k) {
  const at = (i) => 2 * (((i % M.n) + M.n) % M.n), a = at(M.tip + k), b = at(M.tip + k + 1), c = at(M.tip - k - 1), d = at(M.tip - k);
  return (pts[c] - pts[a]) * (pts[d + 1] - pts[b + 1]) - (pts[d] - pts[b]) * (pts[c + 1] - pts[a + 1]);
}
/**
 * A scroll drawn in pieces: which stretches of its ladder the chart shows, as pairs of rungs [from, to, from, to…].
 * `far`: a piece of the band with a side longer than this is torn by the chart, and left out.
 * `skip`: the pieces that are drawn some other way (Peirce's square: in cells, round a branch point).
 */
export function runsOf(M, pts, far, skip) {
  const n = M.n, tip = M.tip, last = M.rl.length - 1, runs = [], at = (i) => 2 * (((i % n) + n) % n), long = (a, b) => Math.abs(pts[a] - pts[b]) + Math.abs(pts[a + 1] - pts[b + 1]);
  let from = -1;
  for (let k = 0; k <= last; k++) {
    let ok = k < last && skip[k] !== 1;
    if (ok) { const a = at(tip + k), b = at(tip + k + 1), c = at(tip - k - 1), d = at(tip - k); ok = Math.max(long(a, b), long(a, d), long(c, b), long(c, d)) <= far; }
    if (ok) { if (from < 0) from = k; } else if (from >= 0) { runs.push(from, k); from = -1; }
  }
  return runs;
}
/** The empty band of each of those stretches into L.fill, and its two sides into L.edge. `near`: the scroll, where some of it is by the far point of its map (clocks-far.js). (Its other stretches go on into those, and lean on all of its places) */
export function layPieces(L, M, pts, back, runs, near = null) {
  const n = M.n, tip = M.tip, last = M.rl.length - 1, g = L.fill, e = L.edge;
  if (near) for (let r = 0, { near: far } = near.far; r < far.length; r += 2) { layByFar(g, near, M, far[r], far[r + 1]); edgeByFar(e, near, M, far[r], far[r + 1]); }
  const at = (i) => ((i % n) + n) % n;
  for (let r = 0; r < runs.length; r += 2) {
    const ka = runs[r], kb = runs[r + 1], isFrom = near ? 0 : ka, isTo = near ? last : kb;
    band(g, { pts }, M, ka, kb, isFrom, isTo);
    // the two sides: on each, the stretches whose steps have an end shown
    for (let side = 0; side < 2; side++) {
      const lo = side ? (isTo === last ? -Infinity : tip - kb) : (isFrom === 0 ? -Infinity : tip + ka), hi = side ? (isFrom === 0 ? Infinity : tip - ka) : (isTo === last ? Infinity : tip + kb);
      let open = -1;
      for (let k = ka; k <= kb; k++) {
        // (the step from the rung k to the next, on this side: from the place p to the place q round the outline)
        const p = side ? tip - k - 1 : tip + k, q = p + 1;
        const seen = k < kb && !(back && back[at(p)] && back[at(q)]);
        if (seen) { if (open < 0) open = k; } else if (open >= 0) {
          if (side) smoothRun(e, pts, n, tip - k, tip - open, true, lo, hi); else smoothRun(e, pts, n, tip + open, tip + k, true, lo, hi);
          open = -1;
        }
      }
    }
  }
}

/**
 * A scroll that passes behind a limb: its empty band into L.fill (what the globe shows of it), and into L.edge
 * its two sides where they are shown: each stretch of a side whose steps have an end in front of the limb.
 */
export function layLimb(L, M, it) {
  const n = M.n, tip = M.tip, last = M.rl.length - 1, back = it.back, pts = it.pts, e = L.edge, limb = it.limb;
  const at = (i) => ((i % n) + n) % n;
  // The point of the globe that is farthest from the eye, right behind the middle of the limb: does the scroll lie
  // over it? Where it does, the hidden part of the outline goes all the way round the limb, and what the outline
  // then encloses on the screen is everything but the scroll. It lies over it where a rung with both ends hidden
  // passes through the middle of the limb: where its two ends, on the limb, stand opposite one another. `it.pole`:
  // that place on the ladder. (A front that has passed it has the far point in the full part: `band`'s callers
  // then turn the shape inside out, by drawing the whole limb with it.)
  const ang = (i) => Math.atan2(pts[2 * i + 1] - limb.cy, pts[2 * i] - limb.cx);
  for (let k = 0; k < last && it.pole === undefined; k++) {
    const a = at(tip + k), b = at(tip + k + 1), c = at(tip - k - 1), d = at(tip - k);
    if (!(back[a] && back[b] && back[c] && back[d])) continue;
    // (how far apart the two ends of the rung stand on the limb, from this rung to the next: it passes a half turn?)
    const la = ang(a), ra = ang(d), d0 = turnTo(ra, la), d1 = d0 + turnTo(la, ang(b)) - turnTo(ra, ang(c));
    for (const half of [Math.PI, -Math.PI]) {
      if ((d0 - half) * (d1 - half) <= 0 && d1 !== d0) { it.pole = k + (half - d0) / (d1 - d0); break; }
    }
  }
  if (it.pole !== undefined && L.pole) { band(L.pole, it, M, 0, last, 0, last); L.pole.moveTo(limb.cx + limb.R, limb.cy); L.pole.arc(limb.cx, limb.cy, limb.R, 0, TAU); L.poled = true; } else if (L.fill) band(L.fill, it, M, 0, last, 0, last);
  if (!e) return;
  // (round the outline once, from the foot's tip: the steps with an end shown, in stretches)
  let open = -1;
  for (let q = 0; q <= n; q++) {
    const seen = q < n && !(back[at(tip + q)] && back[at(tip + q + 1)]);
    if (seen) { if (open < 0) open = q; } else if (open >= 0) { limbRun(e, pts, n, tip + open, tip + q, true, back, it.limb); open = -1; }
  }
}
