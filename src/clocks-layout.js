// clocks-layout.js — where each scroll of a picture of the Clocks stands on the screen (clocks-view.js): the copies that the
// walk found (clocks-walk.js), each a dot, a whole scroll, or the pieces of one that the chart shows, laid into paths for a
// canvas or into lists for the mesh (clocks-mesh-gl.js).

import { mulInto } from './hyp.js';
import { SCROLLS, CLOCK_NODES, CLOCK_DOT, CLOCK_WHOLE, CLOCK_EDGED, clockBody, clockColour, clockEdge, clockRimRing } from './clocks.js';
import { samePose, savePose } from './clocks-walk.js';
import { capAt } from './chart-carrier.js';
import { sheetCopies } from './sphere-chart.js';
import { sheetHand } from './peirce-table.js';
import { smoothAll, smoothRun, flatAll, canonPoints, canonPaths } from './clocks-outline.js';
import { layPieces, layLimb } from './clocks-pieces.js';
import { liftInSquare } from './clocks-square.js';

// What is drawn of a copy goes by its size on the screen alone (its reach, in css pixels), the same whether the
// picture stands or moves: his note of Fri 11 Dec 2026, 11:54, "when I'm scrolling things are appearing and
// disappearing", was also the copies that the first version left out while the picture moved.
// (a scroll smaller than CLOCK_DOT, 4.2 px, is a round dot, one of CLOCK_WHOLE, 6 px, or more the scroll alone; its
// outline grows from nothing at 5 px to its whole strength at CLOCK_EDGED, 8.5 px: clocks.js, clockBody and clockEdge)
const DOT_FULL = 1.7;       // a dot is at its full strength from this size on, and fades away below it
export const SIZES = 24;    // a canvas fills a path in one strength: the scrolls from CLOCK_DOT to CLOCK_EDGED are laid by size, in this many steps
export const FLAT_PX = 14;  // a scroll smaller than this is drawn with straight sides: its points are under a pixel and a half apart
const FIT_PX = 48;          // a scroll smaller than this may be carried to the screen by six of its places (see `fitMap`)
const FIT_TOL = 0.3;        // ... where that puts a seventh place within this many pixels of where the chart does
const SLID_PX = 9;          // a scroll smaller than this, which that map bends by less than SLID_BEND of its reach, is laid as the
const SLID_BEND = 0.1;      // scroll's own outline, stretched and slid (under a pixel off at its tips, on a figure 18 pixels across at most)
export const FADES = 16;    // how many strengths a dot can have
const TAU = 2 * Math.PI;
const FULL_RUNS = SCROLLS.map((M) => Object.freeze([0, M.rl.length - 1]));

/** Which of the scroll's outlines a scroll of this reach (css pixels) is drawn with: SCROLLS[1] (72 points along its line) down to SCROLLS[4] (12). */
const lodOf = (px) => (px > 48 ? 1 : px >= 9 ? 2 : px >= CLOCK_WHOLE ? 3 : 4);
/** The dot that stands for a scroll of this reach: its radius, half the reach and never too small to see, and which of the FADES a dot this strong is drawn in. */
const dotRadius = (px) => (px > 1.2 ? 0.5 * px : 0.6);
const dotFade = (strength) => Math.max(0, Math.min(FADES - 1, Math.ceil(FADES * strength) - 1));
/** Which of the SIZES steps a scroll of this reach is laid in, and the reach that stands for the step. */
export const sizeOf = (px) => Math.max(0, Math.min(SIZES - 1, Math.floor((SIZES * (px - CLOCK_DOT)) / (CLOCK_EDGED - CLOCK_DOT))));
export const sizePx = (b) => CLOCK_DOT + ((b + 0.5) * (CLOCK_EDGED - CLOCK_DOT)) / SIZES;

/**
 * The layout of a Clocks view. A picture `pic` is the view's record of the one it prepares (createClocksView, `pic`).
 *   stale(pic)       whether the picture has to be laid: nothing is laid for it as it stands
 *   lay(pic, copies, leastPx, audit)   these copies are laid. leastPx: the least size drawn; audit: who is told of every scroll
 *                    laid whole (figure-pop.js), or null
 *   laid             what was laid last, or null
 *   apart(play)      play(), with a layout of its own: the one that stands is what it was afterwards
 *   forget()         the next picture is laid anew, wherever it stands
 */
export function createClocksLayout() {
  let laid = null, laidSet = null, pose = null, stamps = 0;       // (`laid`, for the scrolls laidSet in the picture of this pose)
  let lifts = null;                                               // (Peirce's square: each copy's outline in the square's own plane, kept while the sphere is not turned)
  const f = new Float64Array(14), co = new Float64Array(12), pm = new Float64Array(9), o4 = [0, 0, 0, 0], q3 = [0, 0, 0], zb = [0, 0], two = [0, 0];
  // (the picture being laid, as lay sets it: from `pic`, and what is worked out once for all its copies)
  let set = null, C = null, T = null, W = 0, H = 0, kind = '', chart = '', mesh = false, audit = null;
  let rim = 0, drawsPaths = false, canon = null, tiles = null, uhpDownL = 0, uhpUpL = 0, uhpXL = 0;

  const spare = new Map(), take = (len) => { const b = spare.get(len); return b && b.length ? b.pop() : new Float32Array(len); };
  const putBack = (a) => { const b = spare.get(a.length); if (b) b.push(a); else spare.set(a.length, [a]); };
  const spareBytes = new Map(), takeBytes = (len) => { const b = spareBytes.get(len); return b && b.length ? b.pop() : new Uint8Array(len); };
  const slidPool = [], itemPool = [];
  /** The arrays of points of a layout that is done with, for the next one to use. */
  function giveBack(L) {
    if (!L) return;
    if (L.slid) for (let i = 0; i < L.slid.length; i++) {
      const list = L.slid[i];
      if (!list) continue;
      for (let j = 0; j < list.length && slidPool.length < 4000; j++) slidPool.push(list[j]);
    }
    for (const lists of [L.items, L.flats, ...L.faint]) for (const list of lists) for (const it of list || []) {
      for (const a of [it.pts, it.pts3]) {
        if (!a) continue;
        let b = spare.get(a.length);
        if (!b) spare.set(a.length, (b = []));
        if (b.length < 4000) b.push(a);
      }
      // Recycle only records made by the plain path. Some clipped globe records
      // also have no pts3, but carry a limb or a back mask into the next chart.
      if (it.back) {
        const b = spareBytes.get(it.back.length);
        if (b) { if (b.length < 4000) b.push(it.back); } else spareBytes.set(it.back.length, [it.back]);
        it.back = null;
      }
      if (typeof it.flat === 'boolean' && itemPool.length < 4000) { it.pts = null; it.runs = null; itemPool.push(it); }
    }
  }

  const stale = (pic) => !laid || !samePose(pose, pic) || laidSet !== pic.set || laid.mesh !== pic.mesh;
  function lay(pic, copies, leastPx, figures) {
    pose = savePose(pose, pic); laidSet = pic.set;
    // (the last layout's arrays of points are used again: while the picture is dragged a layout is made at every
    // frame, and hundreds of new arrays a frame are work for the browser's own housekeeping)
    giveBack(laid);
    ({ set, C, T, W, H, kind, chart, mesh } = pic); audit = figures;
    const { peirce, limb, put, pieces } = C, N0 = set.N, dotFull = Math.max(DOT_FULL, 2.2 * leastPx);
    rim = Math.max(W, H); drawsPaths = !mesh && typeof Path2D === 'function';
    laid = {
      // (paths: by colour, since the empty band is drawn in it; `byKind`: where time moves the colours by the kind of copy, for that colour goes by the round that it is in. both: scrolls drawn whole, filled and stroked; fill and
      // edge: the pieces of scrolls drawn in pieces; sizes: the same three for the scrolls smaller than CLOCK_EDGED, one
      // set for each step of their size. faint: for each kind of copy, the scrolls drawn in pieces that are not all there
      // yet, by that step)
      byKind: !!set.step, paths: Array.from({ length: set.step ? N0 : Math.max(1, set.n) }, () => ({ both: mk(), sizes: [], fill: mk(), edge: mk(), pole: mk(), poled: false, body: 1, line: 1 })), items: Array.from({ length: N0 }, () => []), faint: Array.from({ length: N0 }, () => []),
      // (the scrolls drawn with straight sides, by kind of copy: their full parts change by a fraction of a pixel
      // from frame to frame, and are kept as one path for each kind while that fraction is small: clocks-paint.js, paintSmall)
      flats: Array.from({ length: N0 }, () => []), flatKept: Array.from({ length: N0 }, () => null),
      // (and those laid as the scroll's own outline stretched and slid: { lod, mat })
      slid: Array.from({ length: N0 }, () => []),
      instances: mesh && C.rigid ? Array.from({ length: N0 }, () => []) : null,
      mesh, dotList: mesh ? Array.from({ length: N0 }, () => []) : null,
      dots: Array.from({ length: N0 }, () => []), drawn: 0, dotted: 0, fitted: 0, parts: 0,
      rimRing: pic.closed && C.rim && set.cover > 0 ? clockRimRing(C.rim, set.r, leastPx, dotFull, W, H) : null,
      rimCover: set.cover || 0,
      frames: 0, stamp: ++stamps, leastPx, maxPx: 0,
    };
    canon = canonPaths();
    if (C.uhp) { uhpDownL = 1 - Math.exp(-set.r); uhpUpL = Math.exp(set.r) - 1; uhpXL = Math.sinh(set.r); }
    tiles = peirce ? sheetCopies(peirce, sheetHand(peirce.chartId).span) : null;
    // (Peirce's square: the outlines in the square's own plane stay while the sphere is not turned; a drag there slides the tiles)
    const liftKey = peirce ? peirce.chartId + '|' + T.map((x) => x.toFixed(6)).join(',') : '';
    if (peirce && (!lifts || lifts.key !== liftKey || lifts.set !== set)) lifts = { key: liftKey, set, of: new Map() };
    // Cull only wholly hidden caps.
    const behind = capAt(kind, limb, set.r);
    for (let ci = 0; ci < copies.length; ci++) {
      // Most copies size down to a dot or miss the pane. Project the
      // centre the walk already has before composing a whole matrix.
      const c = copies[ci], st0 = put(T, c.p, o4);
      if (!st0 || o4[3] < behind) continue;
      const sx = o4[0], sy = o4[1], px = set.r * o4[2];
      if (!(px >= leastPx)) continue;
      if (!pieces && (sx < 0 || sx > W || sy < 0 || sy > H) && outOfReach(c.p, sx, sy, o4[2])) continue;
      // (a dot alone under CLOCK_DOT, and gone at leastPx; from there to CLOCK_WHOLE it goes as its scroll comes)
      const body = clockBody(px), dot = body < 1 && st0 === 1 ? (1 - body) * Math.min(1, (px - leastPx) / (dotFull - leastPx)) : 0;
      if (C.both) C.both(T, c.p, two);
      if (dot > 0 && !(laid.instances && body > 0)) { if (peirce) dotOnSquare(c, px, dot); else if (C.both) dotPressed(c.vi, sx, sy, dot); else dotAt(c.vi, sx, sy, px, dot); }
      if (!(body > 0)) continue;
      // (the copy's matrix in the picture: the picture's matrix times the copy's, with nothing made on the way)
      const P = mulInto(pm, T, c.M);
      if (laid.instances) layRigid(c, ci, P, sx, sy, px, dot);
      else if (!pieces) layWhole(c, ci, P, sx, sy, px);
      else {
        // (one that fills the picture is drawn with the finest outline: a chart that hides and tears also bends)
        const lod = (px > 240 || (mesh && kind === 'S' && set.r >= 0.45 && px > 80)) ? 0 : lodOf(px);
        if (peirce) layOnSquare(c, ci, P, px, lod); else layPartly(c, P, px, lod);
      }
    }
  }
  /** Whether a scroll whose middle is out of the picture, at (sx, sy), k pixels to a unit there, is out of it with all it reaches. `p`: its place in the piece's frame. */
  function outOfReach(p, sx, sy, k) {
    if (C.uhp) {
      const dDown = k * uhpDownL, dUp = k * uhpUpL, dX = k * uhpXL;
      return sx < -dX || sx > W + dX || sy < -dDown || sy > H + dUp;
    }
    const far = C.reach(T, p, set.r, k);
    return sx < -far || sx > W + far || sy < -far || sy > H + far;
  }

  // ---- where a scroll of a size goes
  const mk = () => (drawsPaths ? new Path2D() : null);
  // (where a scroll of this kind and size is laid: with all the others of its colour, or with those of its own step)
  function laidIn(vi, px) {
    const at = laid.paths[laid.byKind ? vi : clockColour(set, vi)];
    if (px >= CLOCK_EDGED || mesh) return at;
    const b = sizeOf(px);
    return at.sizes[b] || (at.sizes[b] = { both: mk(), fill: mk(), edge: mk(), body: clockBody(sizePx(b)), line: C.limb ? clockBody(sizePx(b)) : clockEdge(sizePx(b)) });
  }
  // (a scroll drawn in pieces that is not all there yet has its full part filled in its own strength, and so has a long and narrow one of a radial view)
  const itemsOf = (vi, px) => { if (mesh || px >= CLOCK_WHOLE) return laid.items[vi]; const b = sizeOf(px), kind = laid.faint[vi]; return kind[b] || (kind[b] = []); };
  /** One scroll more is laid, of this size. */
  const noteDrawn = (px) => { if (px > laid.maxPx) laid.maxPx = px; laid.drawn++; };

  // ---- the ways a scroll is laid
  /** The dot of a small scroll in Peirce's square, this strong. */
  function dotOnSquare(c, px, strength) {
    const { peirce } = C;
    // (a dot in every tile that shows it: the tiles of one kind are slid copies, those of the other turned half round)
    sheetHand(peirce.chartId).of((C.space(T, c.p, q3), q3), zb);
    for (const tl of tiles) {
      const x = peirce.cx + peirce.S * (tl.u + tl.s * zb[0] + peirce.ox), y = peirce.cy - peirce.S * (tl.v + tl.s * zb[1] + peirce.oy);
      if (x > -px && x < W + px && y > -px && y < H + px) dotAt(c.vi, x, y, px, strength);
    }
  }
  /** The round dot of a scroll of this reach, in one of FADES strengths. */
  function dotAt(vi, sx, sy, px, strength) {
    const fade = dotFade(strength), r = dotRadius(px);
    if (mesh) laid.dotList[vi].push(sx, sy, r, (fade + 1) / FADES);
    else {
      const row = laid.dots[vi], path = row[fade] || (row[fade] = mk());
      if (path) { path.moveTo(sx + r, sy); path.arc(sx, sy, r, 0, TAU); }
    }
    laid.dotted++;
  }
  /** The same in a radial view, which has two scales there (`two`): as long along the radius and as wide across it as the view makes a round dot of the surface. */
  function dotPressed(vi, sx, sy, strength) {
    const fade = dotFade(strength), row = laid.dots[vi], path = row[fade] || (row[fade] = mk()), a = C.rim.way ? Math.atan2(C.rim.way[1], C.rim.way[0]) : Math.atan2(sy - C.rim.cy, sx - C.rim.cx), r = dotRadius(set.r * two[0]);
    if (path) { path.moveTo(sx + r * Math.cos(a), sy + r * Math.sin(a)); path.ellipse(sx, sy, r, dotRadius(set.r * two[1]), a, 0, TAU); }
    laid.dotted++;
  }
  /** On the plane as it lies, for the mesh: the copy as an instance of the one scroll of its phase. */
  function layRigid(c, ci, P, sx, sy, px, dot) {
    // On the ordinary plane, each copy of a given phase is an
    // isometry of one scroll. Measure its axes in screen pixels.
    if (!C.put(P, set.nodes[1], o4)) return;
    const a = (o4[0] - sx) / px, b = (o4[1] - sy) / px;
    if (!C.put(P, set.nodes[3], o4)) return;
    const copies = laid.instances[c.vi];
    if (!copies.length) {
      const mat = { a: px, b: 0, c: 0, d: px, e: 0, f: 0 };
      laid.slid[c.vi].push({ lod: px > 240 ? 0 : lodOf(px), px, mat });
      if (dot > 0) laid.dotList[c.vi].push(0, 0, dotRadius(px), (dotFade(dot) + 1) / FADES);
    }
    copies.push(a, (o4[0] - sx) / px, sx, b, (o4[1] - sy) / px, sy);
    if (audit) audit.add(ci, sx, sy, px);
    noteDrawn(px); laid.fitted++;
  }
  /** A scroll drawn whole: its outline carried to the screen, then one smooth curve through it. */
  function layWhole(c, ci, P, sx, sy, px) {
    // Use the finest outline (SCROLLS[0]) above 240 px on both 2D and WebGL so strong zoom matches across rest and motion.
    // (a radial view draws it longer than wide: how strong it is goes by the width, px, and how finely it is laid by the length)
    const long = C.both ? set.r * Math.max(...two) : px, lod = long > 240 ? 0 : lodOf(long), src = set.bodies[lod], n = src.length;
    let pts;
    if (long <= FIT_PX && fitMap(P, (0.25 * rim) * (0.25 * rim)) <= FIT_TOL) {
      // A small scroll that the map hardly bends (its second-order part moves no point by SLID_BEND of the
      // scroll's reach): the scroll's own outline, stretched and slid to its place by the browser in one
      // step, with no point of it carried here. Most of the scrolls of a fine tiling are such, hundreds in
      // a frame.
      if (long < SLID_PX && canon && Math.abs(co[3]) + Math.abs(co[4]) + Math.abs(co[5]) < SLID_BEND * px && Math.abs(co[9]) + Math.abs(co[10]) + Math.abs(co[11]) < SLID_BEND * px) { laySlid(c.vi, lod, px); return; }
      pts = mapped(lod, n);
    } else pts = carried(P, src, n);
    if (!pts) return;
    if (audit) audit.add(ci, sx, sy, px);
    const flat = long < FLAT_PX, path0 = drawsPaths ? laidIn(c.vi, px).both : null;
    if (path0) { if (flat) flatAll(path0, pts, n); else smoothAll(path0, pts, n); }
    const it = itemPool.length ? itemPool.pop() : { lod: 0, px: 0, pts: null, runs: null, flat: false };
    it.lod = lod; it.px = px; it.pts = pts; it.runs = FULL_RUNS[lod]; it.flat = flat;
    (flat ? laid.flats[c.vi] : itemsOf(c.vi, px)).push(it);
    noteDrawn(px);
  }
  /**
   * A scroll that is not large: seven places of its frame are carried to the screen (CLOCK_NODES). The map of the second
   * order through the first six, into `co`, puts the seventh somewhere: how far from where the chart puts it, css
   * pixels. Within FIT_TOL the outline goes by that map (a fifth to a twentieth of the points to carry), and beyond it
   * point by point. On the flat plane the map is the chart itself. Infinity: the chart does not show all of the seven, or
   * puts one farther than the root of maxR2 from the first.
   */
  function fitMap(P, maxR2) {
    const { put } = C, { nodes } = set;
    for (let k = 0; k < 7; k++) {
      if (put(P, nodes[k], o4) !== 1) return Infinity;
      if (k) { const dx = o4[0] - f[0], dy = o4[1] - f[1]; if (dx * dx + dy * dy > maxR2) return Infinity; }
      f[2 * k] = o4[0]; f[2 * k + 1] = o4[1];
    }
    const a = CLOCK_NODES[5][0], cx = CLOCK_NODES[6][0], cy = CLOCK_NODES[6][1];
    let miss = 0;
    for (let d = 0; d < 2; d++) {
      const c0 = f[d], c1 = (f[2 + d] - f[4 + d]) / 2, c3 = (f[2 + d] + f[4 + d]) / 2 - c0, c2 = (f[6 + d] - f[8 + d]) / 2, c4 = (f[6 + d] + f[8 + d]) / 2 - c0;
      const c5 = (f[10 + d] - c0 - (c1 + c2) * a) / (a * a) - c3 - c4;
      co[6 * d] = c0; co[6 * d + 1] = c1; co[6 * d + 2] = c2; co[6 * d + 3] = c3; co[6 * d + 4] = c4; co[6 * d + 5] = c5;
      miss = Math.max(miss, Math.abs(c0 + c1 * cx + c2 * cy + c3 * cx * cx + c4 * cy * cy + c5 * cx * cy - f[12 + d]));
    }
    return miss;
  }
  /** By that map (`co`), as the scroll's own outline, stretched and slid to its place. */
  function laySlid(vi, lod, px) {
    const sl = slidPool.length ? slidPool.pop() : { lod: 0, mat: { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 }, px: 0 };
    sl.lod = lod; sl.px = px;
    sl.mat.a = co[1]; sl.mat.b = co[7]; sl.mat.c = co[2]; sl.mat.d = co[8]; sl.mat.e = co[0]; sl.mat.f = co[6];
    const path = laidIn(vi, px).both;
    if (path) path.addPath(canon[lod], sl.mat);
    laid.slid[vi].push(sl);
    noteDrawn(px); laid.fitted++;
  }
  /** By that map, point by point: the outline's n places on the screen. */
  function mapped(lod, n) {
    const pts = take(2 * n);
    const own = canonPoints()[lod], a0 = co[0], a1 = co[1], a2 = co[2], a3 = co[3], a4 = co[4], a5 = co[5], b0 = co[6], b1 = co[7], b2 = co[8], b3 = co[9], b4 = co[10], b5 = co[11];
    for (let i = 0, e = 2 * n; i < e; i += 2) {
      const x = own[i], y = own[i + 1], xx = x * x, yy = y * y, xy = x * y;
      pts[i] = a0 + a1 * x + a2 * y + a3 * xx + a4 * yy + a5 * xy;
      pts[i + 1] = b0 + b1 * x + b2 * y + b3 * xx + b4 * yy + b5 * xy;
    }
    laid.fitted++;
    return pts;
  }
  /** By the chart itself, point by point; null where it does not show one of them. */
  function carried(P, src, n) {
    const pts = take(2 * n), { put } = C;
    // On a continuous chart even a long projected edge is valid at high zoom.
    for (let i = 0; i < n; i++) {
      if (put(P, src[i], o4) !== 1) { putBack(pts); return null; }
      pts[2 * i] = o4[0]; pts[2 * i + 1] = o4[1];
    }
    return pts;
  }
  /** A scroll in Peirce's square: its outline as it lies in the square's own plane (clocks-square.js), in every tile that shows some of it. */
  function layOnSquare(c, ci, P, px, lod) {
    const { peirce } = C, M = SCROLLS[lod], src = set.bodies[lod], n = src.length;
    const keyL = ci + '|' + lod;
    let LL = lifts.of.get(keyL);
    if (!LL) lifts.of.set(keyL, (LL = liftInSquare(C, P, M, src)));
    const L = LL.L, far = peirce.S * sheetHand(peirce.chartId).far;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < n; i++) { u0 = Math.min(u0, L[2 * i]); u1 = Math.max(u1, L[2 * i]); v0 = Math.min(v0, L[2 * i + 1]); v1 = Math.max(v1, L[2 * i + 1]); }
    const cellsOn = [];
    for (const tl of tiles) {
      const mu = tl.u, nv = tl.v, sg = tl.s;
      const bx = peirce.cx + peirce.S * (mu + peirce.ox), by = peirce.cy - peirce.S * (nv + peirce.oy), kx = peirce.S * sg, ky = -peirce.S * sg;
      // (the cells round the branch points, each where this tile shows it)
      const Cc = LL.cells;
      for (let q = 0; q < Cc.length; q += 12) {
        const x0 = bx + kx * Cc[q], y0 = by + ky * Cc[q + 1];
        if (x0 < -80 || x0 > W + 80 || y0 < -80 || y0 > H + 80) continue;
        cellsOn.push(x0, y0, bx + kx * Cc[q + 2], by + ky * Cc[q + 3], bx + kx * Cc[q + 4], by + ky * Cc[q + 5], bx + kx * Cc[q + 6], by + ky * Cc[q + 7], Cc[q + 8], Cc[q + 9], Cc[q + 10], Cc[q + 11]);
      }
      const xa = bx + kx * u0, xb = bx + kx * u1, ya = by + ky * v0, yb = by + ky * v1;
      if (Math.max(xa, xb) < 0 || Math.min(xa, xb) > W || Math.max(ya, yb) < 0 || Math.min(ya, yb) > H) continue;
      const pts = take(2 * n);
      for (let i = 0; i < n; i++) { pts[2 * i] = bx + kx * L[2 * i]; pts[2 * i + 1] = by + ky * L[2 * i + 1]; }
      const runs = layPieces(laidIn(c.vi, px), M, pts, null, far, LL.near);
      if (!runs.length) continue;
      itemsOf(c.vi, px).push({ lod, px, pts, runs });
      noteDrawn(px);
    }
    if (cellsOn.length) itemsOf(c.vi, px).push({ lod, px, cells: layCells(laidIn(c.vi, px), Float32Array.from(cellsOn), far), kept: null });
  }
  /** The cells `cs` round the square's branch points (liftInSquare has their twelve numbers), where a tile shows them, into the paths of L. */
  function layCells({ fill: g, edge: e }, cs, far) {
    for (let q = 0; q < cs.length; q += 12) {
      if (Math.abs(cs[q] - cs[q + 4]) + Math.abs(cs[q + 1] - cs[q + 5]) > far) { cs[q + 8] = cs[q + 9] = -1; continue; }   // (a cell the chart tears: left out)
      if (e && cs[q + 10]) { e.moveTo(cs[q], cs[q + 1]); e.lineTo(cs[q + 2], cs[q + 3]); }
      if (e && cs[q + 11]) { e.moveTo(cs[q + 6], cs[q + 7]); e.lineTo(cs[q + 4], cs[q + 5]); }
      // (each corner most of a pixel out from the cell's middle: neighbouring cells, which the chart bends a
      // little differently, then overlap by a hair instead of leaving a hairline between them)
      const mx = 0.25 * (cs[q] + cs[q + 2] + cs[q + 4] + cs[q + 6]), my = 0.25 * (cs[q + 1] + cs[q + 3] + cs[q + 5] + cs[q + 7]);
      for (let v = 0; v < 8; v += 2) { const dx = cs[q + v] - mx, dy = cs[q + v + 1] - my, l = Math.sqrt(dx * dx + dy * dy) || 1; cs[q + v] += (0.8 * dx) / l; cs[q + v + 1] += (0.8 * dy) / l; }
      if (g) { g.moveTo(cs[q], cs[q + 1]); g.lineTo(cs[q + 2], cs[q + 3]); g.lineTo(cs[q + 4], cs[q + 5]); g.lineTo(cs[q + 6], cs[q + 7]); }
    }
    return cs;
  }
  /** A scroll of which the chart may hide a part: every point where the chart puts it, with what is hidden told apart. */
  function layPartly(c, P, px, lod) {
    const M = SCROLLS[lod], src = set.bodies[lod], n = src.length, { limb, put } = C;
    const pts = take(2 * n), pts3 = mesh && kind === 'S' && chart === 'globe' ? take(3 * n) : null, back = takeBytes(n);
    let shown = 0;
    for (let i = 0; i < n; i++) {
      const st = put(P, src[i], o4);
      pts[2 * i] = o4[0]; pts[2 * i + 1] = o4[1];
      if (pts3) { C.space(P, src[i], q3); pts3[3 * i] = q3[0]; pts3[3 * i + 1] = q3[1]; pts3[3 * i + 2] = q3[2]; }
      back[i] = st === 1 ? 0 : st === 2 ? 1 : 2;
      if (st === 1) shown++;
    }
    if (!shown) {
      putBack(pts);
      if (pts3) putBack(pts3);
      return;
    }
    if (limb && chart !== 'lambert') {
      // (behind a limb: the whole ladder is one stretch, and what is hidden of it lies along the limb)
      const whole = kind === 'S' && shown === n;
      const use3d = !!(pts3 && (!whole || set.r >= 0.45));
      if (pts3 && !use3d) putBack(pts3);
      const it = { lod, px, pts, pts3: use3d ? pts3 : null, runs: [0, M.rl.length - 1], back: whole ? null : back, limb };
      const L = laidIn(c.vi, px);
      if (!mesh && !whole) layLimb(L, M, it);
      if (whole && L.fill) {
        // A fully visible globe scroll has the same cubic outline for its empty band and its edge.
        // Start at the same tip and keep each in drawing order so translucent neighbours blend once.
        const path = new Path2D();
        smoothRun(path, pts, n, M.tip, M.tip + n, true);
        L.fill.addPath(path);
        L.edge.addPath(path);
      }
      itemsOf(c.vi, px).push(it);
      noteDrawn(px);
      return;
    }
    const runs = layPieces(laidIn(c.vi, px), M, pts, back, chart === 'lambert' ? 0.65 * limb.R : Math.max(4 * rim, 2 * px));
    if (!runs.length) return;
    itemsOf(c.vi, px).push({ lod, px, pts, runs });
    noteDrawn(px);
  }

  function apart(play) {
    const keep = [laid, pose, laidSet];
    laid = null; pose = null;
    try { return play(); } finally { giveBack(laid); [laid, pose, laidSet] = keep; }
  }
  return { get laid() { return laid; }, stale, lay, apart, forget: () => { pose = null; } };
}
