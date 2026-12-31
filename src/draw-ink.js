// draw-ink.js — the ink of a frame of Draw: a run of points of the piece carried to the screen through a copy, and laid from
// there as a line, a dot or a wedge, into paths for a canvas or into stretches for the graphics chip (draw-prims-gl.js).

import { sheetHand } from './peirce-table.js';
import { sheetCopies } from './sphere-chart.js';
import { midPoint } from './draw-geom.js';
import { createOutline } from './draw-outline.js';
import { byColour } from './draw-prims-gl.js';

const TAU = 2 * Math.PI;
export const THIN_PX = 0.5;             // a stroke thinner than this is drawn this wide, and fainter
const SUB_PX = 14, SUB_RADIAL_PX = 5;   // a stretch longer than this on the screen is laid as two, where the chart bends; and in a radial view, which bends a line far out within a few px
const FLAT_PX = 0.2;                    // …unless its middle stands no farther than this from its chord's (see refine)
const LONG_SWING = 0.2;                 // a stretch longer than this, a length of the surface, may swing in from its chord in a radial view by more than that is long, one shorter by a px at the most; and on a tube's ring it may go all the way round
const FAR_WIDE = 0.05;                  // a line narrower than this, a length of the surface, is far beside the picture by the far point of a ball, however wide it is told there
const WEDGE_PARTS = 8;                  // a wedge that goes by that point is laid in so many parts, from the wheel's middle to its rim
const END_V = 7.5;                      // how far up and down Mercator's strip ink is laid, in its own units: a thousandth of a radian from its end
/** A ball or a bead that is smaller than this in radius, px, is drawn this large, and as much fainter. */
export const DOT_LEAST_PX = 0.6;
/** One that went farther than this in a frame, px, is drawn as the stretch it covered. */
const SMEAR_PX = 0.75;

/**
 * The ink of a Draw view.
 *   begin(pr, wide, reach, sink)   a frame begins: what it is drawn from (draw-view.js, prepare), the widest line or ball in it and
 *                    how far the drawing reaches from a copy's place (lengths of the surface), and the chip's frame it goes
 *                    into (draw-prims-gl.js), or null: a canvas's
 *   line, dot, spot, wedge   the things a frame is made of, each through a copy's matrix
 *   dots(copies, x, xPrev, way, r, col, alpha, weights)   the point x as a dot through each of these copies, alpha times its weight strong there; `way`: how far it is from xPrev, a length of the surface
 *   again(it, key, lay)   what lay() draws of the thing `it` is the same for as long as the key is: for the chip it is laid once
 *   flush(g)         what was laid, onto the canvas g (or, for the chip, closed as a group of its own)
 *   dashes(on, off)  for the chip, which has no dashes of its own: the lines from here on are cut into dashes, px (0, 0: whole)
 *   sizeAt(PM, x)    how many pixels a length of the surface is at a point; 0 where the chart does not show it
 *   scaleAt(PM, x)   the same, whether the chart shows the point or hides it. Where it has no place for it at all, as at the last point that was laid
 *   prims(), balls() how many lines and how many dots the frame has
 */
export function createDrawInk() {
  // ---- laying a run of points of the piece on the screen, through a copy -----------------------------------------
  // (one frame's scratch: the places of a run, how large things are there, and whether the chart shows them)
  // (and in a radial view the two scales there, along the radius and across it: A, B)
  let X = new Float32Array(4096), Y = new Float32Array(4096), S = new Float32Array(4096), A = new Float32Array(4096), B = new Float32Array(4096), OK = new Uint8Array(4096), nRun = 0;
  const more = (was) => { const a = new was.constructor(2 * was.length); a.set(was); return a; };
  const grow = () => { X = more(X); Y = more(Y); S = more(S); A = more(A); B = more(B); OK = more(OK); };
  const o4 = [0, 0, 0, 0, 0, 0], q3 = [0, 0, 0], zb = [0, 0];
  // (the frame, as begin sets it: what it is drawn from, its carrier, whether that bends a stretch, Peirce's square, how far the drawing reaches)
  let P = null, C = null, bend = true, subPx = SUB_PX, peirceG = null, sheet = null, reach = 0;
  // (the picture's width and height where a run's places are the picture's own and a stretch is an arc of half a
  // circle at most, or straight: see refine. 0: not known to be so.)
  let offW = 0, offH = 0;
  let wideNow = 0;                         // (the widest line or ball of the frame being drawn, as a length of the surface)
  let wholeNow = false;                    // (the line in hand is whole however long it is, for the chart tears nothing. Not the dashed marks over a drawing: the way of a cannon's ball may be a million px long, and would be cut into dashes from end to end)
  const push = (x, y, s, ok, a = 0, b = 0) => { if (nRun >= X.length) grow(); X[nRun] = x; Y[nRun] = y; S[nRun] = s; OK[nRun] = ok; A[nRun] = a; B[nRun] = b; nRun++; };
  /**
   * The point x of the piece as the copy PM shows it, into the run. On a sheet that covers the plane with the sphere
   * (Peirce's square, Lee's triangle, Mercator's strip): its place in the sheet's own plane, the nearest of them to the
   * point before it in the run. So a line that passes from one copy of the ball to the next, or round a knot of the
   * sheet, goes on where it was. (Each point had its place in the first copy until Tue 22 Dec 2026, and what crossed the
   * edge of that copy was torn there: of a wheel that stood on it, some spokes and a part of the rim were missing.)
   */
  function place(PM, x) {
    if (peirceG) {
      // (its place from the Clocks' table of the square, and how large things are there from the chart's own
      // formula: the map itself, an elliptic integral for every point, took a third of a frame's time)
      C.space(PM, x, q3);
      if (nRun && OK[nRun - 1]) sheet.near(q3, X[nRun - 1], Y[nRun - 1], zb); else sheet.of(q3, zb);
      // (an end of Mercator's strip is nowhere on it: a spoke that comes from there begins where the strip has it)
      const k = peirceG.S * sheet.scaleAt(q3), ok = zb[0] === zb[0] && zb[1] === zb[1] && k === k && !(sheet.end && Math.abs(zb[1]) > END_V) ? 1 : 0;
      push(zb[0], zb[1], ok ? k : 0, ok);
      return ok === 1;
    }
    const st = C.put(PM, x, o4);
    push(o4[0], o4[1], o4[2], st === 1 ? 1 : 0, o4[4], o4[5]);
    return st === 1;
  }
  /**
   * On the inverted plane a round dot of the plane, half as wide as `h`, is a round dot too, and by the plane's origin a far larger one that stands farther out than its middle does: so are the places i of a run, in
   * which a line is that wide. (Where the origin is in it, it is all that lies outside of a circle, far beside the picture: a large dot out there stands for it. By the scale at its middle alone it lay over the whole picture)
   * So it is by the far point of a ball on the map that goes on for ever round that (chart-carrier.js, `round`).
   */
  function swell(h, i, end) {
    const { round } = C, { x, y, k } = C.inverted || {};
    for (; i < end; i++) {
      if (OK[i] !== 1 || (round && !(h * S[i] > round.near))) continue;
      if (round) { o4[0] = X[i]; o4[1] = Y[i]; o4[2] = S[i]; OK[i] = round.dot(o4, h) ? 1 : 0; X[i] = o4[0]; Y[i] = o4[1]; S[i] = o4[2]; continue; }
      const far = Math.hypot(A[i], B[i]), q = Math.min(0.8, h / far), out = 1 / (1 - q * q);
      X[i] = x + (X[i] - x) * out; Y[i] = y + (Y[i] - y) * out; S[i] = (k * q * out) / far / h;
    }
  }
  /**
   * The middle of a round dot, `r` in radius, at the point x as the copy PM shows it, into o4. → is it seen? (By the far point of a ball it has a place, too, where the chart tells none, and a size of its own there. Until Wed 30 Dec 2026 a ball
   * with that point in it lay over the whole window on the stereographic map, in two views of three hundred of the first drawing on 222, and on the equal-area disc one went out at a stroke by the rim.)
   */
  function dotAt(PM, x, r) {
    const st = C.put(PM, x, o4), { round } = C;
    return round && (st === 0 || r * o4[2] > round.near) ? round.at(PM, x, o4) === 1 && round.dot(o4, r) : st === 1;
  }
  /** … and into the run. */
  function placeDot(PM, x, r) {
    if (C.round) { const seen = dotAt(PM, x, r); push(o4[0], o4[1], o4[2], seen ? 1 : 0); return; }
    place(PM, x);
    if (C.inverted) swell(r, nRun - 1, nRun);
  }
  /** Is a line between these two places of a run farther out on the inverted plane than all of the picture? */
  const pastPicture = (i0, i1) => C.inverted.k / (Math.max(Math.hypot(A[i0], B[i0]), Math.hypot(A[i1], B[i1])) + 0.5 * wideNow) > C.inverted.past;
  /** The stretch from the point a (already in the run, its last) to b: b, and where the chart bends the stretch, points between. */
  function stretch(PM, kind, a, b, depth) {
    place(PM, b);
    if (bend) refine(PM, kind, a, b, depth);
  }
  /**
   * The stretch from a to b, the run's last two places: where the chart bends it, places between them.
   *
   * A stretch longer than SUB_PX on the screen is laid as two, to four times over. In a chart of the hyperbolic
   * plane whose places are the picture's own (`arcs`, draw-view.js, prepare) two kinds of stretch are left as they are:
   *
   * - one that lies off the picture. An arc of half a circle at most stands no farther from its chord than half the
   *   chord, and d is the chord at least: with both ends farther beyond one side of the picture than d and the
   *   widest ink there, nothing of it is in the picture.
   * - one that is flat: its middle, as the chart shows it, within FLAT_PX of the middle of its chord (no place of an
   *   arc is nearer the chord's middle than the arc's own middle, so the arc stands no farther from the chord than
   *   that), and the line no wider or narrower there than half way between its ends by more than FLAT_PX. (In a radial
   *   view a line bends to one side and then to the other, and its middle may lie on the chord: there a short stretch.)
   *
   * And in a radial view the ends say little of a stretch that is long on the surface: far out it swings in toward the
   * middle and back, 49 px deep where they stand 5 apart. On a tube's ring it may go round, and end where it began. It is laid as two whatever they say, until it is short.
   *
   * In the half-plane the copies at the top are many times as large as the picture, and their stretches, a seventh
   * of a pixel from their chords at most, were cut in sixteen each, off the picture as on it: 62,000 stretches a
   * frame for twenty copies, of which a quarter is left (Sun 13 Dec 2026).
   */
  function refine(PM, kind, a, b, depth) {
    // (zoomed in on, a stretch may be a thousand windows long, and in a chart that tears nothing it goes on being laid as two where it comes into this one. Until Sat 26 Dec 2026 one longer than 4,000 px was taken for torn, and a straight
    // one longer than half the picture: a wheel lost its spokes on the way in, a large one at 8 to 14 times and any from about 100 times on)
    if (depth >= (wholeNow ? 24 : 4)) return;
    const i1 = nRun - 1, i0 = i1 - 1;
    // (and the line is broken there: its chord might go across the picture)
    if (C.inverted && pastPicture(i0, i1)) { const x = X[i1], y = Y[i1], k = S[i1], ok = OK[i1], a1 = A[i1], b1 = B[i1]; nRun--; push(0, 0, 0, 0); push(x, y, k, ok, a1, b1); return; }
    if (!OK[i0] || !OK[i1]) { if (!wholeNow && !(peirceG && sheet.end && (OK[i0] || OK[i1]))) return; }
    const ax = X[i0], ay = Y[i0], as = S[i0], bx = X[i1], by = Y[i1], bs = S[i1], bAlong = A[i1], bAcross = B[i1], bOk = OK[i1];
    // (how long the stretch is on the screen; on a sheet the run holds places of the sheet's own plane, where nothing is
    // torn. A stretch another chart tears is long too, and is left as it is: emitLine leaves it out)
    const k = peirceG ? peirceG.S : 1, d = k * (Math.abs(bx - ax) + Math.abs(by - ay));
    const swings = C.swings && lengthSq(a, b) > LONG_SWING * LONG_SWING;
    if (!((d > subPx || swings) && (peirceG || wholeNow || d < 4000))) return;
    // (and on the inverted plane a stretch that goes round by the plane's origin bulges by more than half a circle)
    if (offW > 0 && !swings && !(C.inverted && A[i0] * A[i1] + B[i0] * B[i1] < 0)) {
      const room = d + wideNow * Math.max(as, bs) + 2;
      if ((ax < -room && bx < -room) || (ax > offW + room && bx > offW + room) || (ay < -room && by < -room) || (ay > offH + room && by > offH + room)) return;
    }
    const mid = midPoint(kind, a, b);
    // (the middle goes where b stood, and b after what lies between a and the middle)
    nRun--;
    place(PM, mid);
    if (offW > 0 && (!C.both || d < 4 * subPx) && OK[i1] === 1 && Math.abs(X[i1] - 0.5 * (ax + bx)) + Math.abs(Y[i1] - 0.5 * (ay + by)) < FLAT_PX && 0.25 * wideNow * Math.abs(S[i1] - 0.5 * (as + bs)) < FLAT_PX) {
      X[i1] = bx; Y[i1] = by; S[i1] = bs; OK[i1] = 1; A[i1] = bAlong; B[i1] = bAcross;
      return;
    }
    refine(PM, kind, a, mid, depth + 1);
    // (on a sheet b is told anew from the point it now follows: round a knot the two halves may bring it to another place)
    if (peirceG) place(PM, b); else push(bx, by, bs, C.inverted ? bOk : 1, bAlong, bAcross);
    refine(PM, kind, mid, b, depth + 1);
  }
  /** How far the point a of the hyperbolic plane is from b, near enough for what is short: twice the sinh of half of it, squared. */
  const lengthSq = (a, b) => (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) - (a[2] - b[2]) * (a[2] - b[2]);
  /** A run of points [x, y, z, …] of the piece through the copy PM, every `stride`-th (and the last). */
  function layRun(PM, kind, pts, stride, closed) {
    nRun = 0;
    const n = pts.length / 3;
    let a = [pts[0], pts[1], pts[2]];
    place(PM, a);
    for (let i = stride; i < n + stride - 1; i += stride) {
      const j = i < n ? i : n - 1, b = [pts[3 * j], pts[3 * j + 1], pts[3 * j + 2]];
      stretch(PM, kind, a, b, 0);
      a = b;
      if (j === n - 1) break;
    }
    if (closed && n > 2) stretch(PM, kind, a, [pts[0], pts[1], pts[2]], 0);
  }

  // ---- the paths of a frame, kept apart by ink and by width ------------------------------------------------------
  const buckets = new Map(), outline = createOutline();
  // (a line's width goes in steps: a twentieth at a time where every copy is laid by itself, and many widths would
  // be many paths; a fiftieth for a tile's picture and for the copies set beside the tiles, which are few)
  const W_STEP = Math.log(1.05), W_STEP_FINE = Math.log(1.02);
  let wLn = W_STEP;
  // (for the chip, which could lay every width as it is: from this width on, px, a stroked line is as wide as the
  // canvas strokes it, a step at a time. Narrower, the step is under a sixth of a pixel at each edge and the width
  // goes as it is, with no logarithm for each of a hundred thousand stretches. Without it the edge of a line a
  // hundred pixels wide, in the one very large copy of a stereographic chart, stood two pixels from where the
  // still picture has it, and moved there as the motion began.)
  const WIDE_PX = 12;
  let lastB = null, lastCol = '', lastW = 0, lastA = 0, lastFill = false;
  // (`sink`: the chip's frame that is being laid, or null while a canvas is painted; a dash of its lines, px on and off; and the
  // places and widths of a line on its way there)
  let sink = null, dashOn = 0, dashOff = 0, RX = new Float32Array(1024), RY = new Float32Array(1024), RW = new Float32Array(1024);
  let prims = 0, balls = 0;
  const bucket = (col, wStep, alpha, fill, exactW = 0) => {
    // (the one asked for last is asked for again nine times in ten: no key is made for it)
    if (lastB && col === lastCol && wStep === lastW && alpha === lastA && fill === lastFill) return lastB;
    const key = col + '|' + wStep + '|' + alpha + (fill ? 'f' : '');
    let b = buckets.get(key);
    // (`exactW`: the width itself, where the chart shows every copy at one size and a step's lines are all as wide)
    if (!b) { b = { path: new Path2D(), col, w: wStep < -900 ? 0 : exactW > 0 ? exactW : Math.exp(wLn * wStep), alpha: alpha / 16, fill, dash: false }; buckets.set(key, b); }
    lastB = b; lastCol = col; lastW = wStep; lastA = alpha; lastFill = fill;
    return b;
  };
  function flush(g) {
    if (sink) { sink.flush(); return; }
    for (const b of byColour(buckets)) {
      g.globalAlpha = b.alpha;
      if (b.fill) { g.fillStyle = b.col; g.fill(b.path); } else { g.strokeStyle = b.col; g.lineWidth = b.w; g.stroke(b.path); }
    }
    buckets.clear(); lastB = null;
    g.globalAlpha = 1;
  }
  /**
   * The run as it stands in X, Y, S, OK into the paths: a line of the width `w` (a length of the surface) in the
   * colour `col`, `alpha` strong (0 to 1). `ax`, `bx`, `ay`, `by`: where a place of the run goes on the screen (x to
   * ax x + bx for each copy of the ball on a sheet, unchanged for other charts). `far`: a
   * stretch longer than this is torn by the chart (on a sheet: it runs off by an end of Mercator's strip). `fade`: how much less of the line a small copy shows.
   *
   * The line is as wide at each point as the chart shows a length there. Ink that hides what is under it is
   * stroked, in widths a step apart: each step is a path of its own, which begins where the one before ended, and
   * where their round ends lie over each other nothing shows. A small copy's line is as much fainter as `fade`
   * says, and a line under half a pixel is laid half a pixel wide and fainter again.
   *
   * Ink that lets the ground through is laid as its outline instead (draw-outline.js has what it showed when it
   * was stroked): all that is of one colour and strength is one path, which the canvas fills once. A small copy's
   * line is as much thinner as `fade` says and keeps its strength, so that it stays in that path, and where faded
   * copies lie over each other the ink is still nowhere stronger than it was mixed.
   */
  function emitLine(col, w, alpha, fade, ax, bx, ay, by, far, fixedPx = 0) {
    if (sink) { emitLineGl(col, w, alpha, fade, ax, bx, ay, by, far, fixedPx); return; }
    if (Math.round(16 * alpha) < 16 && !(fixedPx > 0)) {
      let have = false, px = 0, py = 0;
      outline.begin(bucket(col, -999, Math.max(1, Math.round(16 * alpha)), true).path);
      for (let i = 0; i < nRun; i++) {
        if (OK[i] !== 1) { outline.end(); have = false; continue; }
        const x = ax * X[i] + bx, y = ay * Y[i] + by;
        if (have && Math.abs(x - px) + Math.abs(y - py) > far) outline.end();
        outline.to(x, y, w * S[i] * fade);
        px = x; py = y; have = true;
      }
      outline.end();
      return;
    }
    // (the point before, if the line goes on from it: its place, its width in pixels, its strength's step; how many
    // stretches were laid since the line last broke; the stroked path that is being gone on with)
    let have = false, px = 0, py = 0, pw = 0, pa = 0, segs = 0;
    let sb = null, sStep = 0, sA = 0;
    const exact = bend ? 0 : 1, a0 = alpha * fade;
    for (let i = 0; i <= nRun; i++) {
      const ok = i < nRun && OK[i] === 1;
      let x = 0, y = 0, wp = 0, aStep = 0, joined = false;
      if (ok) {
        x = ax * X[i] + bx; y = ay * Y[i] + by;
        joined = have && Math.abs(x - px) + Math.abs(y - py) <= far;
        wp = fixedPx > 0 ? fixedPx : w * S[i];
        let a = a0;
        if (wp < THIN_PX) { a *= Math.max(0.12, wp / THIN_PX); wp = THIN_PX; }
        aStep = Math.max(1, Math.round(16 * a));
      }
      if (!joined) {
        // (a point that stood alone: a dot)
        if (have && !segs) { const b = bucket(col, Math.round(Math.log(pw) / wLn), pa, false, exact * pw); b.path.moveTo(px, py); b.path.lineTo(px + 0.01, py); }
        sb = null; segs = 0;
      } else {
        const stepW = Math.round(Math.log(wp) / wLn);
        if (!sb || stepW !== sStep || aStep !== sA) { sb = bucket(col, stepW, aStep, false, exact * wp); sb.path.moveTo(px, py); sStep = stepW; sA = aStep; }
        sb.path.lineTo(x, y);
        segs++;
      }
      if (!ok) { have = false; continue; }
      px = x; py = y; pw = wp; pa = aStep; have = true;
    }
  }
  /**
   * emitLine for the chip (draw-prims-gl.js): the same places, widths and strengths, as stretches. Ink that hides
   * what is under it: a stretch for each step of the line, as wide and as strong as the canvas strokes it (WIDE_PX). Ink that
   * lets the ground through: the line's stretches, as thin as `fade` says and as strong as mixed, each as wide at
   * its two ends as the line is there. Each strength of an ink is a list of its own, as it is a path of its own on
   * the canvas, and what the canvas fills (this outline, a wedge, a dot and the stretch a moving one covered) a list
   * apart from what it strokes (a line of ink that hides).
   */
  function emitLineGl(col, w, alpha, fade, ax, bx, ay, by, far, fixedPx) {
    const per = dashOn + dashOff, steps = bend;
    if (Math.round(16 * alpha) < 16 && !(fixedPx > 0)) {
      const aStep = Math.max(1, Math.round(16 * alpha)), a = aStep / 16, G = sink.group(col, aStep, true);
      let n = 0;
      for (let i = 0; i < nRun; i++) {
        if (OK[i] !== 1) { G.line(RX, RY, RW, n, a); n = 0; continue; }
        const x = ax * X[i] + bx, y = ay * Y[i] + by;
        if (n && Math.abs(x - RX[n - 1]) + Math.abs(y - RY[n - 1]) > far) { G.line(RX, RY, RW, n, a); n = 0; }
        // (two places on each other are one)
        if (n && Math.abs(x - RX[n - 1]) + Math.abs(y - RY[n - 1]) < 1e-3) continue;
        if (n >= RX.length) { const k = 2 * RX.length, rx = new Float32Array(k), ry = new Float32Array(k), rw = new Float32Array(k); rx.set(RX); ry.set(RY); rw.set(RW); RX = rx; RY = ry; RW = rw; }
        RX[n] = x; RY[n] = y; RW[n] = w * S[i] * fade; n++;
      }
      G.line(RX, RY, RW, n, a);
      return;
    }
    // (`gone`: how far along the line this place is, for a dashed one: the canvas begins its dashes where a path begins)
    let have = false, px = 0, py = 0, pw = 0, pa = 0, segs = 0, gone = 0;
    const a0 = alpha * fade;
    for (let i = 0; i <= nRun; i++) {
      const ok = i < nRun && OK[i] === 1;
      let x = 0, y = 0, wp = 0, aStep = 0, joined = false;
      if (ok) {
        x = ax * X[i] + bx; y = ay * Y[i] + by;
        joined = have && Math.abs(x - px) + Math.abs(y - py) <= far;
        wp = fixedPx > 0 ? fixedPx : w * S[i];
        let a = a0;
        if (wp < THIN_PX) { a *= Math.max(0.12, wp / THIN_PX); wp = THIN_PX; }
        else if (steps && wp > WIDE_PX) wp = Math.exp(wLn * Math.round(Math.log(wp) / wLn));
        aStep = Math.max(1, Math.round(16 * a));
      }
      if (!joined) {
        // (a point that stood alone: a dot)
        if (have && !segs) sink.group(col, pa).cap(px, py, px, py, 0.5 * pw, pa / 16);
        segs = 0; gone = 0;
      } else if (per > 0) {
        const G = sink.group(col, aStep);
        // (a dashed line: of each stretch the parts that fall in a dash, each with its round ends as the canvas lays it)
        const len = Math.hypot(x - px, y - py);
        if (len > 0) {
          const ux = (x - px) / len, uy = (y - py) / len;
          let s = 0;
          for (let guard = 0; s < len && guard < 4096; guard++) {
            const at = gone + s, ph = at - per * Math.floor(at / per), on = ph < dashOn;
            const e = Math.min(len, s + Math.max(1e-3, (on ? dashOn : per) - ph));
            if (on) G.cap(px + ux * s, py + uy * s, px + ux * e, py + uy * e, 0.5 * wp, aStep / 16);
            s = e;
          }
          gone += len;
        }
        segs++;
      } else { sink.group(col, aStep).cap(px, py, x, y, 0.5 * wp, aStep / 16); segs++; }
      if (!ok) { have = false; continue; }
      px = x; py = y; pw = wp; pa = aStep; have = true;
    }
  }
  /** The same run as a filled shape (a wedge a spoke swept). */
  function emitFill(col, alpha, ax, bx, ay, by) {
    let any = 0;
    for (let i = 0; i < nRun; i++) if (OK[i]) any++;
    if (any < 3 || any < nRun) return;
    if (sink) {
      const aStep = Math.max(1, Math.round(16 * alpha)), G = sink.group(col, aStep, true), a = aStep / 16, x0 = ax * X[0] + bx, y0 = ay * Y[0] + by;
      for (let i = 1; i + 1 < nRun; i++) G.tri(x0, y0, ax * X[i] + bx, ay * Y[i] + by, ax * X[i + 1] + bx, ay * Y[i + 1] + by, a);
      return;
    }
    const b = bucket(col, -999, Math.max(1, Math.round(16 * alpha)), true);
    // (round the way the canvas's own rounds go, as every piece of a line's outline does, draw-outline.js: under
    // the canvas's rule a figure that went round the other way would cut a hole in what it lies over in this path,
    // a dot or the smear of one, of the same ink and strength. A wedge goes round the way its wheel turns, and in
    // a copy across a mirror that is the other way.)
    const x0 = ax * X[0] + bx, y0 = ay * Y[0] + by;
    const back = (ax * X[1] + bx - x0) * (ay * Y[2] + by - y0) - (ax * X[2] + bx - x0) * (ay * Y[1] + by - y0) < 0;
    b.path.moveTo(x0, y0);
    if (back) for (let i = nRun - 1; i >= 1; i--) b.path.lineTo(ax * X[i] + bx, ay * Y[i] + by);
    else for (let i = 1; i < nRun; i++) b.path.lineTo(ax * X[i] + bx, ay * Y[i] + by);
    // (no closePath: a fill closes each figure by itself, and in Chrome closePath on a path that already holds
    // thousands of figures costs by the whole path's length: LESSONS.md, section 5)
  }
  /** In sixteenths, how strong a ball is that is `rp` px in radius and flew `d` px in the frame. */
  const smearStep = (alpha, rp, d) => Math.max(1, Math.round(16 * Math.max(alpha * ((Math.PI * rp) / (Math.PI * rp + 2 * d)), 0.08)));
  /** How large, px in radius, a ball is drawn that is `rp` at the place `put` told last: no larger than it stands in front of a globe's edge, so that it gets small as it goes over it and does not go out in one frame. */
  const beforeEdge = (rp) => (C.limb ? Math.min(rp, C.limb.R * Math.max(0, o4[3])) : rp);
  /** A round dot at the run's first place, `rp` px in radius; with a second place in the run, the stretch between as the frame saw it. */
  function emitDot(col, rp, alpha, ax, bx, ay, by, far) {
    if (!OK[0]) return;
    const x = ax * X[0] + bx, y = ay * Y[0] + by;
    if (nRun > 1 && OK[1]) {
      const px = ax * X[1] + bx, py = ay * Y[1] + by, d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py));
      if (d > SMEAR_PX && d < far) {
        // (a ball that flew d pixels in the frame: the stretch it covered, as much fainter as it is longer than the
        // ball. Filled, as a dot that stands is, and not stroked: all the dots of one ink and strength are then one
        // path, laid once where they lie on each other, whether they move or stand. Stroked, each width's step was
        // a path of its own: where the bobs of two large copies lay over each other the ink was stronger while the
        // picture moved than when it stood, and the chip, which gathers an ink's strength in one list, showed it
        // once. Seen Sun 13 Dec 2026 on ∗237 at the edge of the half-plane, the two pictures side by side.)
        const aStep = smearStep(alpha, rp, d);
        if (sink) { sink.group(col, aStep, true).cap(px, py, x, y, rp, aStep / 16); return 1; }
        outline.begin(bucket(col, -999, aStep, true).path);
        outline.to(px, py, 2 * rp); outline.to(x, y, 2 * rp); outline.end();
        return 1;
      }
      // (a stretch that goes round by the far point of a map is not laid, and the ball is no stronger for that than in the pictures before and after)
      if (C.round && d >= far) alpha = smearStep(alpha, rp, d) / 16;
    }
    if (sink) { const aStep = Math.max(1, Math.round(16 * alpha)); sink.group(col, aStep, true).cap(x, y, x, y, rp, aStep / 16); return 1; }
    const b = bucket(col, -999, Math.max(1, Math.round(16 * alpha)), true);
    b.path.moveTo(x + rp, y); b.path.arc(x, y, rp, 0, TAU);
    return 1;
  }
  /** Draw the run once, or once for each copy of the ball in sight where the chart is a sheet. */
  function everywhere(pr, f) {
    if (pr.peirce) {
      // (the tiles of the square that show this run, and no others: the list of tiles is made with room to spare, three
      // dozen at a laptop's size, and a run stands in one or two of them. Laid in all of them, 120 copies of three
      // things took 36 ms a frame.)
      const G = pr.peirce, far = G.S * sheet.far;
      let lox = Infinity, hix = -Infinity, loy = Infinity, hiy = -Infinity, big = 0;
      for (let i = 0; i < nRun; i++) if (OK[i]) {
        if (X[i] < lox) lox = X[i]; if (X[i] > hix) hix = X[i];
        if (Y[i] < loy) loy = Y[i]; if (Y[i] > hiy) hiy = Y[i];
        if (S[i] > big) big = S[i];
      }
      if (!(hix >= lox)) return;
      // (how far beyond its places a line's width or a ball reaches, in pixels)
      const room = 3 + 0.5 * wideNow * big, x0 = G.S * lox - room, x1 = G.S * hix + room, y0 = G.S * loy - room, y1 = G.S * hiy + room;
      // (a line that goes round the ball more than once runs on farther than that room)
      const most = Math.max(-lox, hix, -loy, hiy);
      for (const tl of most > sheet.span ? sheetCopies(G, most) : pr.tiles) {
        const sg = tl.s, bx = G.cx + G.S * (tl.u + G.ox), by = G.cy - G.S * (tl.v + G.oy);
        // (x goes to sg x + bx, y to −sg y + by)
        if (sg > 0 ? (bx + x1 < 0 || bx + x0 > pr.W || by - y0 < 0 || by - y1 > pr.H) : (bx - x0 < 0 || bx - x1 > pr.W || by + y1 < 0 || by + y0 > pr.H)) continue;
        f(sg * G.S, bx, -sg * G.S, by, far);
      }
      return;
    }
    f(1, 0, 1, 0, tornAt(pr));
  }
  /** From how long on, px, a stretch is one that the chart has torn. (A ball that goes by the far point is on one side of the equal-area disc in this picture, and was on another in the last one) */
  const tornAt = (pr) => (pr.C.rigid || wholeNow ? 1e9 : Math.min(0.45 * Math.max(pr.W, pr.H) + 60, pr.C.round && pr.C.limb ? Math.max(2 * SUB_PX, 0.5 * pr.C.limb.R) : Infinity));

  function begin(pr, wide, far, into) {
    P = pr; C = pr.C; bend = !C.rigid; subPx = C.both ? SUB_RADIAL_PX : SUB_PX; peirceG = pr.peirce || null; sheet = peirceG ? sheetHand(peirceG.chartId) : null; wLn = pr.fine ? W_STEP_FINE : W_STEP;
    offW = (pr.arcs || C.inverted) && !peirceG ? pr.W : 0; offH = pr.H;
    wideNow = wide; reach = far; sink = into; prims = 0; balls = 0;
  }
  const strideFor = (pts, px, reachHere) => {
    // (a small copy is drawn with fewer of a run's points: about one every two pixels)
    const n = pts.length / 3;
    if (n <= 3 || px > 200) return 1;
    const per = (px / Math.max(1e-9, reachHere)) * 0.02;        // (pixels to a fiftieth of a length: a guess of a stretch's size)
    return Math.max(1, Math.min(Math.floor(n / 3), Math.floor(2 / Math.max(per, 1e-6))));
  };
  /**
   * In a radial view a unit has two lengths at a place, along the radius and across it (A, B), and a line is as wide there as the way straight across that line has them. `put` tells the lesser.
   * (Which way it goes at a place: as the stretch before and the one after say, the shorter of them the more)
   */
  function lean() {
    const { cx, cy, way } = C.rim;
    for (let i = 0; i < nRun; i++) {
      if (OK[i] !== 1) continue;
      let dx = 0, dy = 0, one = 0;
      if (i > 0 && OK[i - 1] === 1) { dx = X[i] - X[i - 1]; dy = Y[i] - Y[i - 1]; one = dx * dx + dy * dy; }
      if (i + 1 < nRun && OK[i + 1] === 1) {
        const bx = X[i + 1] - X[i], by = Y[i + 1] - Y[i], two = bx * bx + by * by;
        if (!(one > 1e-12)) { dx = bx; dy = by; } else if (two > 1e-12) { const k = Math.sqrt(two / one); dx = k * dx + bx / k; dy = k * dy + by / k; }
      }
      const ex = way ? way[0] : X[i] - cx, ey = way ? way[1] : Y[i] - cy, turned = ex * dy - ey * dx, all = (ex * ex + ey * ey) * (dx * dx + dy * dy), u = all > 1e-18 ? (turned * turned) / all : 0;
      if (dx !== 0 || dy !== 0) S[i] = Math.sqrt(A[i] * A[i] * u + B[i] * B[i] * (1 - u));
    }
  }
  /** A run of points of the piece through the copy PM, `px` large there, as a line `w` wide (a length of the surface; `fixedPx`: so many pixels, in every copy). */
  const line = (PM, px, pts, w, col, alpha, fade = 1, closed = false, stride = 0, fixedPx = 0) => {
    wholeNow = offW > 0 && !!C.whole && !(fixedPx > 0);
    layRun(PM, P.kind, pts, stride || strideFor(pts, px, reach), closed);
    if (C.both) lean();
    if (w > (C.round ? FAR_WIDE : C.inverted ? 0 : Infinity)) swell(0.5 * w, 0, nRun);
    everywhere(P, (ax, bx, ay, by, far) => emitLine(col, w, alpha, fade, ax, bx, ay, by, far, fixedPx));
    wholeNow = false;
    prims++;
  };
  /** The point x of the piece through the copy PM as a dot, or as the stretch it covered from xPrev; `spot`: not counted among the balls. */
  const dot = (PM, x, xPrev, r, col, alpha) => { spot(PM, x, xPrev, r, col, alpha); balls++; };
  const spot = (PM, x, xPrev, r, col, alpha) => {
    nRun = 0; placeDot(PM, x, r);
    const rp = beforeEdge(Math.max(DOT_LEAST_PX, r * S[0]));
    if (xPrev) placeDot(PM, xPrev, r);
    everywhere(P, (ax, bx, ay, by, far) => { emitDot(col, rp, alpha, ax, bx, ay, by, far); });
  };
  /**
   * … as `dot` lays it in each of them. For the chip in one go, with nothing kept on the way: half of what a drawing of many cannons lays is balls.
   * (`even`: one scale holds at a place whichever way, on the plane as it lies, in Poincaré's disc and in the half-plane. A copy where the ball flew too little to be smeared is told by that, and is not asked where it was)
   */
  function dots(copies, x, xPrev, way, r, col, alpha, weights) {
    if (!sink || peirceG || C.inverted) { for (let i = 0; i < copies.length; i++) if (weights[i] > 0) dot(copies[i].PM, x, xPrev, r, col, alpha * weights[i]); return; }
    const far = tornAt(P), even = C.rigid || C.uhp || (C.rim && !C.rim.klein && !C.both);
    let G = null, step = 0;
    for (let i = 0; i < copies.length; i++) {
      if (!(weights[i] > 0)) continue;
      const { PM } = copies[i], a = alpha * weights[i];
      balls++;
      if (!dotAt(PM, x, r)) continue;
      const x1 = o4[0], y1 = o4[1], rp = beforeEdge(Math.max(DOT_LEAST_PX, r * o4[2]));
      let x0 = x1, y0 = y1, aStep = 0;
      if (xPrev && !(even && 1.1 * way * o4[2] < SMEAR_PX) && dotAt(PM, xPrev, r)) {
        const dx = x1 - o4[0], dy = y1 - o4[1], d = Math.sqrt(dx * dx + dy * dy);
        if (d > SMEAR_PX && d < far) { x0 = o4[0]; y0 = o4[1]; aStep = smearStep(a, rp, d); } else if (C.round && d >= far) aStep = smearStep(a, rp, d);
      }
      aStep ||= Math.max(1, Math.round(16 * a));
      if (aStep !== step) { step = aStep; G = sink.group(col, aStep, true); }
      G.cap(x0, y0, x1, y1, rp, aStep / 16);
    }
  }
  const laid = new WeakMap();
  function again(it, key, lay) {
    if (!sink || !key) { lay(); return; }
    let was = laid.get(it);
    if (was?.key === key) { sink.put(was.lists); prims += was.prims; balls += was.balls; return; }
    was = { key, lists: null, prims: -prims, balls: -balls };
    was.lists = sink.since(lay); was.prims += prims; was.balls += balls;
    laid.set(it, was);
  }
  /** Does the way from the point a of the piece to b go round by the far point of a ball on such a map? Its middle, nearer to that than to the eye, stands a twentieth of its chord or more beside that then; and the chord may lie across the window. */
  function goesRound(PM, a, b) {
    const m = midPoint(P.kind, a, b); C.space(PM, m, q3); if (q3[2] > 0) return false;
    nRun = 0; place(PM, a); place(PM, m); place(PM, b);
    return !(OK[0] && OK[1] && OK[2]) || Math.hypot(2 * X[1] - X[0] - X[2], 2 * Y[1] - Y[0] - Y[2]) > 0.1 * Math.hypot(X[2] - X[0], Y[2] - Y[0]);
  }
  /**
   * A wedge by that point: in parts along the spoke, but for those that the map tears there, as it tears a line. The one that holds the point is among these: on the map it is all that lies outside of it, far beside the picture.
   * (By its four points alone a fast wheel's ink lay over up to all of the window for a picture, wherever a long spoke went over the point, until Thu 31 Dec 2026: 11 times in five seconds with one of 0.7 in radius on 222)
   */
  function wedgeInParts(PM, a, b, c, d, col, alpha) {
    const far = tornAt(P), on = (p, f) => { const q = p.map((v, i) => a[i] + f * (v - a[i])), l = Math.hypot(...q); return q.map((v) => v / l); }, torn = (i, j = (i + 1) % nRun) => Math.abs(X[i] - X[j]) + Math.abs(Y[i] - Y[j]) > far;
    for (let k = 0; k < WEDGE_PARTS; k++) {
      const f0 = k / WEDGE_PARTS, f1 = (k + 1) / WEDGE_PARTS; nRun = 0;
      for (const p of [on(b, f0), on(b, f1), ...(f1 < 1 ? [] : [c]), on(d, f1), on(d, f0)]) place(PM, p);
      let isWhole = true; for (let i = 0; i < nRun; i++) isWhole &&= !torn(i);
      if (isWhole) emitFill(col, alpha, 1, 0, 1, 0);
    }
  }
  /** The shape between four points of the piece through the copy PM: what a spoke swept, from the wheel's middle a. */
  const wedge = (PM, a, b, c, d, col, alpha) => {
    if (C.round && (goesRound(PM, a, b) || goesRound(PM, a, d))) { wedgeInParts(PM, a, b, c, d, col, alpha); return; }
    nRun = 0; place(PM, a); place(PM, b); place(PM, c); place(PM, d);
    everywhere(P, (ax, bx, ay, by) => emitFill(col, alpha, ax, bx, ay, by));
  };
  const sizeAt = (PM, x) => { nRun = 0; return place(PM, x) && S[0] > 0 ? S[0] : 0; };
  // (a chart that has no place for a point writes none: o4 then holds what `place` was told last)
  const scaleAt = (PM, x) => { (C.round?.at ?? C.put)(PM, x, o4); return o4[2]; };
  return { begin, flush, line, dot, dots, again, spot, wedge, sizeAt, scaleAt, dashes: (on, off) => { dashOn = on; dashOff = off; }, prims: () => prims, balls: () => balls };
}
