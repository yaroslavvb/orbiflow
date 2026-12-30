// clocks-pieces.js — a scroll of which the chart shows only a part (the globe's far side, the stereographic chart's far pole,
// Peirce's square): the band as the rungs of a ladder, which of them are shown, and what is drawn of it where it passes
// behind a limb. `L`, everywhere here: the paths a scroll is laid into, { fill, edge, pole } (clocks-layout.js, `laid`).

import { smoothRun, limbRun, turnTo, band } from './clocks-outline.js';

const TAU = 2 * Math.PI;

/** Twice the area that the piece of a scroll's band from the rung k to the next goes round on the screen: below nought where that is the other way round. */
export function roundPiece(M, pts, k) {
  const at = (i) => 2 * (((i % M.n) + M.n) % M.n), a = at(M.tip + k), b = at(M.tip + k + 1), c = at(M.tip - k - 1), d = at(M.tip - k);
  return (pts[c] - pts[a]) * (pts[d + 1] - pts[b + 1]) - (pts[d] - pts[b]) * (pts[c + 1] - pts[a + 1]);
}
/**
 * A scroll drawn in pieces: which stretches of its ladder the chart shows, as pairs of rungs [from, to, from, to…]
 * (`runs`). `back`: for each point of the outline, 0 shown, 1 behind a limb (its place is then on the limb), 2 nowhere; null: all shown.
 * `far`: a piece of the band with a side longer than this is torn by the chart, and left out (0: none is; `runs.long`: how long the longest side is that was asked).
 * `skip`: the pieces that are drawn some other way (Peirce's square: in cells, round a branch point).
 * `endless`: the chart goes on for ever, round a far point. A piece that holds it, or lies against it, goes the other way round than the rest of its scroll and would be laid as all that is outside it: it is left out too. Until Wed 30 Dec 2026
 * the whole window took such a scroll's ink, with the other scrolls cut out of it, in two views of a hundred of the ball 432 on the stereographic map and in four or five of 33.
 * A piece of the band, between a rung and the next, is drawn where one of its corners at least is shown and none
 * is nowhere; a side of it, where one of its two ends is shown.
 */
export function runsOf(M, pts, back, far, skip = null, endless = false) {
  const n = M.n, tip = M.tip, last = M.rl.length - 1, runs = [];
  const at = (i) => ((i % n) + n) % n;
  let from = -1, long = 0, way = 0;
  if (endless) for (let k = 0; k < last; k++) way += Math.sign(roundPiece(M, pts, k));
  for (let k = 0; k <= last; k++) {
    let ok = k < last && !(skip && skip[k] === 1);
    if (ok) {
      const a = at(tip + k), b = at(tip + k + 1), c = at(tip - k - 1), d = at(tip - k);
      if (back && ((back[a] && back[b] && back[c] && back[d]) || back[a] === 2 || back[b] === 2 || back[c] === 2 || back[d] === 2)) ok = false;
      else if (far > 0) {
        const ax = pts[2 * a], ay = pts[2 * a + 1], bx = pts[2 * b], by = pts[2 * b + 1], cx = pts[2 * c], cy = pts[2 * c + 1], dx = pts[2 * d], dy = pts[2 * d + 1];
        const most = Math.max(Math.abs(ax - bx) + Math.abs(ay - by), Math.abs(ax - dx) + Math.abs(ay - dy), Math.abs(cx - bx) + Math.abs(cy - by), Math.abs(cx - dx) + Math.abs(cy - dy));
        if (most > long) long = most;
        if (most > far || (endless && roundPiece(M, pts, k) * way < 0)) ok = false;
      }
    }
    if (ok) { if (from < 0) from = k; } else if (from >= 0) { runs.push(from, k); from = -1; }
  }
  runs.long = long;
  return runs;
}
/** The empty band of each of those stretches into L.fill, and its two sides into L.edge. */
export function layPieces(L, M, pts, back, runs) {
  const n = M.n, tip = M.tip, last = M.rl.length - 1, g = L.fill, e = L.edge;
  const at = (i) => ((i % n) + n) % n;
  for (let r = 0; r < runs.length; r += 2) {
    const ka = runs[r], kb = runs[r + 1];
    band(g, { pts }, M, ka, kb, ka, kb);
    // the two sides: on each, the stretches whose steps have an end shown
    for (let side = 0; side < 2; side++) {
      const lo = side ? (kb === last ? -Infinity : tip - kb) : (ka === 0 ? -Infinity : tip + ka), hi = side ? (ka === 0 ? Infinity : tip - ka) : (kb === last ? Infinity : tip + kb);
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
