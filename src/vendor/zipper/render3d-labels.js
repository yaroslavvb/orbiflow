// render3d-labels.js — the markers' labels over the 3D pane (render3d.js): where each one sits. Screen space: css px from
// the canvas's top left, y down.
//
// A label sits in one of eight spots round its marker — east, north-east, north, … counter-clockwise on the screen
// (spot k at the angle k·45°) — with its box LABEL_GAP px clear of the marker's rim. Every spot is scored:
//   · lines: 2 · Σ alpha · width · ∫ K along the line (dashed lines × 0.6), where K = 1 at points within the line's
//     half width + the label's halo (LABEL_PAD) of the text box, then drops to 0.3 within 1.5 px and to 0 at
//     LABEL_CLEAR px further: a bold edge straight across a label costs about its area, one across a corner about
//     0.4 of it, one passing close by a little (a label likes some room); the score changes continuously as a line
//     slides toward the label;
//   · the area of the (haloed) box over other markers × 3, over the labels placed before it × 3, outside the
//     canvas (less LABEL_MARGIN) × 8;
//   · a preference for the side facing away from the centre of the frame on the screen: up to a quarter of the
//     box's area for the side facing the centre (it fades out for a marker near that centre);
//   · a faint preference for the usual places of a label (upper right first), which only breaks ties.
// The lowest score wins, with hysteresis: a label leaves its spot only for one better by 13 % of its area plus
// 10 % of the old spot's score — a bold line reaching its box moves it, a line passing by or a turn of the view
// that leaves it sideways does not (only facing the centre does) — and only once it has wanted to move for 50 ms
// (LABEL_WAIT: a line sweeping across it in a few frames is let by, not chased round the marker), so it does not
// flicker or hop to and fro while the view turns or the shape moves. The renderer forgets the old spot (chooses
// afresh, at once) when the label is new or comes back into view, when its marker jumped by more than 12 % of the
// canvas, when the view turned by more than 20° at once, or after a pause of 250 ms.
const LABEL_GAP = 3;               // css px between a marker's rim and its label's box
const LABEL_PAD = 2;               // the label's halo: a line this close to the text box counts as covering it
const LABEL_CLEAR = 6;             // ... and its weight falls to 0 over this many px more
const LABEL_NEAR = 0.3;            // (first steeply, to this, within 1.5 px)
export const LABEL_MARGIN = 2;     // css px a label keeps from the edges of the canvas
export const LABEL_GLIDE = 0.16;   // s: a label that changes its spot glides there round its marker
const LABEL_WAIT = 50;             // ms a label must have wanted another spot before it moves (fresh choices: at once)
const LABEL_SPOTS = 8;
const LABEL_TIE = [1, 0, 3, 4, 5, 7, 6, 2];   // rank of the spots E NE N NW W SW S SE when everything else is equal
const LABEL_W = { lines: 2, markers: 3, labels: 3, outside: 8, away: 0.25, tie: 0.004, keepArea: 0.13, keepScore: 0.1, wait: LABEL_WAIT };

/**
 * The top left corner (out[0], out[1]) of a w x h label round a marker of radius r at (mx, my), at the angle `ang`
 * (radians, counter-clockwise from east on the screen). At the eight spots (multiples of 45°) the box's nearest
 * point lies exactly r + LABEL_GAP from the marker's centre — its corner on the diagonals, the middle of its side
 * on the axes; in between it moves continuously (a label gliding to another spot goes round the marker).
 */
export function labelBox(mx, my, r, w, h, ang, out) {
  const ux = Math.cos(ang), uy = -Math.sin(ang), d = r + LABEL_GAP;
  const sx = Math.max(-1, Math.min(1, ux * Math.SQRT2)), sy = Math.max(-1, Math.min(1, uy * Math.SQRT2));
  out[0] = mx + d * ux - 0.5 * w * (1 - sx);
  out[1] = my + d * uy - 0.5 * h * (1 - sy);
  return out;
}

/**
 * K at the point (px, py): 1 within e of the box [x0, x1] x [y0, y1] (the stroke is on the label or its halo), then
 * falling steeply to LABEL_NEAR within 1.5 px and on to 0 at e + c: a line close by counts, but far less than one on
 * the label. Continuous.
 */
function coverKernel(px, py, x0, y0, x1, y1, e, c) {
  const qx = x0 - px > 0 ? x0 - px : (px - x1 > 0 ? px - x1 : 0), qy = y0 - py > 0 ? y0 - py : (py - y1 > 0 ? py - y1 : 0);
  const d2 = qx * qx + qy * qy, eo = e + c;
  if (d2 <= e * e) return 1;
  if (d2 >= eo * eo) return 0;
  const d = Math.sqrt(d2) - e;
  return d < 1.5 ? 1 - (1 - LABEL_NEAR) * d / 1.5 : LABEL_NEAR * (c - d) / (c - 1.5);
}
/**
 * How much of a line covers a label: ∫ K along the segment (ax, ay)–(bx, by), K = coverKernel. Simpson's rule
 * over the part of the segment within e + c of the box: continuous in the segment's position, and exact where K is
 * constant or linear along it (a line parallel to a side). A segment of length 0 (a dot) counts as 2e long.
 */
function lineCover(ax, ay, bx, by, x0, y0, x1, y1, e, c) {
  const eo = e + c, dx = bx - ax, dy = by - ay;
  if (dx === 0 && dy === 0) return 2 * e * coverKernel(ax, ay, x0, y0, x1, y1, e, c);
  let t0 = 0, t1 = 1;                                  // the part within e + c (Liang–Barsky)
  if (dx === 0) { if (ax < x0 - eo || ax > x1 + eo) return 0; } else {
    let ta = (x0 - eo - ax) / dx, tb = (x1 + eo - ax) / dx;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (!(t1 > t0)) return 0;
  }
  if (dy === 0) { if (ay < y0 - eo || ay > y1 + eo) return 0; } else {
    let ta = (y0 - eo - ay) / dy, tb = (y1 + eo - ay) / dy;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (!(t1 > t0)) return 0;
  }
  const tm = 0.5 * (t0 + t1);
  const sum = coverKernel(ax + t0 * dx, ay + t0 * dy, x0, y0, x1, y1, e, c) + 4 * coverKernel(ax + tm * dx, ay + tm * dy, x0, y0, x1, y1, e, c) +
    coverKernel(ax + t1 * dx, ay + t1 * dy, x0, y0, x1, y1, e, c);
  return sum / 6 * (t1 - t0) * Math.sqrt(dx * dx + dy * dy);
}

function overlapArea(ax0, ay0, ax1, ay1, bx0, by0, bx1, by1) {
  const w = Math.min(ax1, bx1) - Math.max(ax0, bx0), h = Math.min(ay1, by1) - Math.max(ay0, by0);
  return w > 0 && h > 0 ? w * h : 0;
}

export function makeLabelScratch() {
  return { segs: new Float32Array(0), near: new Int32Array(64), box: [0, 0] };
}

/**
 * Choose the spot of every label (see the comment above LABEL_GAP), in order: each one avoids those before it.
 *   items[i] = { x, y, r, w, h, mark, prev, fresh }   its marker's centre and radius and the label's size (css px),
 *              mark = the index of its own marker in `marks`, prev = the spot it had (-1: none), fresh = choose
 *              without hysteresis.  Sets .cand (the spot, 0..7) and .box = [x0, y0, x1, y1] (unclamped).
 *              .wish (ms) is when the label began to want another spot (-1: it does not); keep it for the next call.
 *   segs, nSegs    projectSegments' output        marks, nMarks: [x, y, r] per marker on the screen (r <= 0: not shown)
 *   W, H           the canvas (css px)            cx, cy: the centre of the frame on the screen
 *   now            the time in ms (for LABEL_WAIT)
 */
export function chooseLabelSpots(items, nItems, segs, nSegs, marks, nMarks, W, H, cx, cy, scratch, now = 0) {
  const box = scratch.box, P = LABEL_PAD, C = LABEL_CLEAR, Wt = LABEL_W;
  const fade = 0.1 * Math.min(W, H);
  if (scratch.near.length < nSegs) scratch.near = new Int32Array(Math.max(nSegs, 2 * scratch.near.length));
  const near = scratch.near;
  for (let i = 0; i < nItems; i++) {
    const it = items[i], w = it.w, h = it.h, A = w * h, d = it.r + LABEL_GAP;
    // the segments that can reach one of the eight boxes
    const rx = d + w + P + C, ry = d + h + P + C;
    let nn = 0;
    for (let s = 0, o = 0; s < nSegs; s++, o += 6) {
      const ax = segs[o], ay = segs[o + 1], bx = segs[o + 2], by = segs[o + 3], e = segs[o + 4];
      if ((ax < bx ? ax : bx) - e > it.x + rx || (ax > bx ? ax : bx) + e < it.x - rx ||
        (ay < by ? ay : by) - e > it.y + ry || (ay > by ? ay : by) + e < it.y - ry || !(segs[o + 5] > 0)) continue;
      near[nn++] = o;
    }
    // away from the centre of the frame
    let ox = it.x - cx, oy = it.y - cy;
    const ol = Math.sqrt(ox * ox + oy * oy);
    const u = fade > 0 ? Math.min(1, ol / fade) : 1, f = u * u * (3 - 2 * u);
    if (ol > 0) { ox /= ol; oy /= ol; }
    // The spot it has is scored first: every term of a score is >= 0, so when that score is below the hysteresis
    // margin no other spot can beat it by the margin, and the label stays without scoring the other seven.
    const p = it.prev, keep = !it.fresh && p >= 0 && p < LABEL_SPOTS;
    let best = 0, bestScore = Infinity, pScore = Infinity;
    for (let q = keep ? -1 : 0; q < LABEL_SPOTS; q++) {
      const k = q < 0 ? p : q;
      if (q >= 0 && keep && k === p) continue;
      const ang = k * Math.PI / 4;
      labelBox(it.x, it.y, it.r, w, h, ang, box);
      const x0 = box[0], y0 = box[1], x1 = x0 + w, y1 = y0 + h;
      let s = Wt.outside * (A - overlapArea(x0, y0, x1, y1, LABEL_MARGIN, LABEL_MARGIN, W - LABEL_MARGIN, H - LABEL_MARGIN));
      for (let j = 0; j < nn; j++) {
        const o = near[j], hw = segs[o + 4], e = hw + P, eo = e + C;
        const ax = segs[o], ay = segs[o + 1], bx = segs[o + 2], by = segs[o + 3];
        if ((ax < bx ? ax : bx) > x1 + eo || (ax > bx ? ax : bx) < x0 - eo || (ay < by ? ay : by) > y1 + eo || (ay > by ? ay : by) < y0 - eo) continue;
        s += Wt.lines * segs[o + 5] * 2 * hw * lineCover(ax, ay, bx, by, x0, y0, x1, y1, e, C);
      }
      const px0 = x0 - P, py0 = y0 - P, px1 = x1 + P, py1 = y1 + P;
      for (let m = 0; m < nMarks; m++) {
        const mr = marks[3 * m + 2] + 1;
        if (m === it.mark || !(mr > 1)) continue;
        s += Wt.markers * overlapArea(px0, py0, px1, py1, marks[3 * m] - mr, marks[3 * m + 1] - mr, marks[3 * m] + mr, marks[3 * m + 1] + mr);
      }
      for (let l = 0; l < i; l++) { const b = items[l].box; s += Wt.labels * overlapArea(px0, py0, px1, py1, b[0], b[1], b[2], b[3]); }
      s += A * (Wt.away * f * 0.5 * (1 - (Math.cos(ang) * ox - Math.sin(ang) * oy)) + Wt.tie * LABEL_TIE[k]);
      if (s < bestScore) { bestScore = s; best = k; }
      if (q < 0) { pScore = s; if (s * (1 - Wt.keepScore) < Wt.keepArea * A) break; }
    }
    // Hysteresis, and patience: a label that wants to move does so only once it has wanted to for LABEL_WAIT ms,
    // so a line that sweeps across it quickly (an edge passing during a fold) is let by instead of being chased.
    if (keep && best !== p) {
      if (pScore - bestScore < Wt.keepArea * A + Wt.keepScore * pScore) { best = p; it.wish = -1; } else {
        if (!(it.wish >= 0) || !(now >= it.wish)) it.wish = now;
        if (now - it.wish < Wt.wait) best = p; else it.wish = -1;
      }
    } else it.wish = -1;
    it.cand = best;
    labelBox(it.x, it.y, it.r, w, h, best * Math.PI / 4, box);
    it.box[0] = box[0]; it.box[1] = box[1]; it.box[2] = box[0] + w; it.box[3] = box[1] + h;
  }
}

export const LABEL_STYLE_ID = 'r3d-label-style';
// The white halo (text-shadow) is what keeps a label legible where it lies over the comma's dark teal fill or across
// its thin outline: 8.6:1 against 3.2:1 without it, for the worst label of the app (2222 at az 120, el 20; measured in
// Chrome, dev/fill-fix/label-contrast.mjs, 10 Nov 2026). test/render3d.test.js keeps it.
export const LABEL_STYLE = ':where(.r3d-label){font:600 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
  'color:#1a1a1f;text-shadow:0 0 2px #fff,0 0 2px #fff,0 0 3px #fff,0 0 5px #fff;letter-spacing:0}';
