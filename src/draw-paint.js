// draw-paint.js — what a frame of Draw draws: the strokes, the beads along them, the wheels, the cannons with their balls and
// the pulses, each in every copy by the time and in the ink of that copy's value (THE LAW, draw-view.js), and the marks of
// the thing a hand is on. The ink itself is draw-ink.js.

import { mul3, permIsId } from './tc-group.js';
import { clockInk } from './ink-palette.js';
import { dist, step, turned, alongFlight } from './draw-geom.js';
import { DRAW_PERIOD, copyTime, wheelTurn, cannonWay, ballsAt, ringsAt, strokeWay, beadsAt, alongStroke } from './draw-motion.js';
import { reachOf, endOf } from './draw-model.js';
import { THIN_PX, DOT_LEAST_PX } from './draw-ink.js';
import { nowMs } from './browser.js';

export const LEAST_PX = 1.5;            // a copy whose reach is smaller than this is not drawn
const TAU = 2 * Math.PI;
const WAY_PX = 1.25;                    // how wide a cannon's way is drawn, and the ring round the thing that is chosen
const WAY_DASH = 3, WAY_GAP = 5;        // its dashes, px: so long drawn, so long left out
// The two places a hand takes the chosen thing by (draw-model.js, gripOn), px: its middle is a dot, its end a small
// ring, each on a rim of the ground's own shade so that it shows on any ink. One copy of the thing shows them: the
// one the hand last touched (draw-ui.js, pickedCopy).
const GRIP_DOT_PX = 5.5, GRIP_END_PX = 7, GRIP_LINE_PX = 1.8, GRIP_RIM_PX = 1.4;
/**
 * What of a moving thing is drawn, by how large the thing itself is in a copy (px): a wheel under WHEEL_LEAST_PX in
 * radius is not drawn, under WHEEL_SPOT_PX it is a spot, under WHEEL_SPOKES_PX its rim and the bob that goes round;
 * a ball or a bead under BALL_LEAST_PX is not drawn, and one under the least a dot is drawn at (DOT_LEAST_PX) is as
 * much fainter as it is smaller; a cannon's barrel shorter than BARREL_LEAST_PX is left out.
 */
const WHEEL_LEAST_PX = 0.75, WHEEL_SPOT_PX = 2.5, WHEEL_SPOKES_PX = 6, BALL_LEAST_PX = 0.2, BARREL_LEAST_PX = 4;
const css = (c) => `rgb(${Math.round(255 * c[0])},${Math.round(255 * c[1])},${Math.round(255 * c[2])})`;

/** How many inks a colouring has, 0 where no copy has other colours: they are the page's eight then. (A count of colours is on without any where time alone moves them, the step of Coupled, which waits here: print-kinds.js, takesStep) */
export const inkCount = (tc) => (tc && tc.n > 1 && tc.vals.some((v) => !permIsId(v.p)) ? tc.n : 0);
/** The colour an ink is drawn in by a copy that reads the value `src`: css text. `tc`: { n, vals } or null. */
export function inkCss(ink, tc, src, dark = true) {
  if (ink[0] === '#') return ink;
  const c = ink.charCodeAt(1) - 48, n = inkCount(tc);
  const k = n ? tc.vals[src].p[c % n] : c;
  const rgb = clockInk(n || 8, k);
  // (by day the inks are taken a little darker, to stand on a light ground)
  return css(dark ? rgb : rgb.map((x) => 0.82 * x));
}

export const copyFade = (px, pr) => {
  if (pr.pole) {
    const { pxLo, pxHi } = pr.pole;
    return px <= pxLo ? 0 : px >= pxHi ? 1 : (px - pxLo) / (pxHi - pxLo);
  }
  return px < 6 ? px / 6 : 1;
};
/** A dot of `sz` px, which the dot's least size makes larger than it is, is as much fainter. */
const tinyFade = (sz) => (sz < DOT_LEAST_PX ? (sz / DOT_LEAST_PX) * (sz / DOT_LEAST_PX) : 1);
/** How many of the copies are drawn. */
export const drawnOf = (list) => { let n = 0; for (const c of list) if (c.px >= LEAST_PX && !c.off) n++; return n; };
const circle = (kind, q, dir, r, K) => { const out = new Array(3 * K); for (let i = 0; i < K; i++) { const p = step(kind, q, turned(kind, q, dir, (TAU * i) / K), r); out[3 * i] = p[0]; out[3 * i + 1] = p[1]; out[3 * i + 2] = p[2]; } return out; };

/**
 * The painter of a Draw view. `state`: what the view's parts share (createDrawView, `state`); `ink`: createDrawInk's; `deps`:
 * the view's, for getPicked and getPickedCopy.
 *   paint(g, pr, t, dt, what)   one frame, or a part of it
 *   moves(pr), widest(pr), halfOf(items), flightOf(items, c), copiesFor(pr, most)   what a frame has
 */
export function createDrawPaint(state, ink, deps) {
  const { line, dot, dots, again, spot, wedge, sizeAt, scaleAt, dashes, flush } = ink;
  const ways = new WeakMap(), sways = new WeakMap(), rims = new WeakMap();
  const wayOf = (el) => { const { set } = state; let w = ways.get(el); if (!w || w.set !== set) { w = { set, way: cannonWay(set, el, DRAW_PERIOD) }; ways.set(el, w); } return w.way; };
  const strokeWayOf = (st) => { let w = sways.get(st); if (!w) { w = strokeWay(state.set.kind, st); sways.set(st, w); } return w; };
  const rimOf = (el, kind) => { let r = rims.get(el); if (!r) { r = circle(kind, el.q, el.dir, el.r, 40); rims.set(el, r); } return r; };
  /** Whether a frame has anything that is not the same from one frame to the next while the picture stands. */
  const moves = (pr) => !!state.live || !!(deps.getPicked && deps.getPicked()) || pr.items.some((it) => it.type !== 'stroke' || it.beads > 0);
  /** How far the ink of these things reaches at the most from the line or the point that each is told by, a length of the surface. */
  const halfOf = (items) => items.reduce((w, it) => Math.max(w, 0.5 * (it.w || 0), it.type === 'wheel' ? 1.9 * it.w : it.type !== 'stroke' ? it.r || 0 : it.beads > 0 ? it.r || 1.6 * it.w : 0), 0);
  /** How far from the point c of the piece the balls of these cannons fly: over all of it, though the cannon stands in a corner (reachOf). */
  function flightOf(items, c) {
    const { kind } = state.set;
    let far = 0;
    for (const it of items) if (it.type === 'cannon') for (const { x, d, s0, s1 } of wayOf(it).legs) far = Math.max(far, dist(kind, c, x) + it.r, dist(kind, c, step(kind, x, d, s1 - s0)) + it.r);
    return far;
  }
  /** The widest line or ball of a frame, as a length of the surface: of the drawing, and of what is under the hand. */
  function widest(pr) {
    const { live } = state;
    let w = live && live.style ? live.style.w || 0 : 0;
    for (const it of pr.items) w = Math.max(w, 4 * (it.w || 0), it.type === 'wheel' ? 0 : 4 * (it.r || 0));
    if (live && live.items) for (const it of live.items) w = Math.max(w, 4 * (it.w || 0), it.type === 'wheel' ? 0 : 4 * (it.r || 0));
    return w;
  }

  // (the frame being painted, as paint sets it: what it is drawn from, prepare's answer; how many values its copies have,
  // the table of their products and their inverses; its inks; and of each value the time its copies show, the time they
  // showed a frame ago, and which way their time runs)
  let P = null, N = 1, mulT = null, inv = null, inkRows = null, times = null, prev = null, runs = null;
  /** The value whose ink a copy of the value vi shows where the home copy shows that of hv. */
  const srcOf = (vi, hv) => (N > 1 ? mulT[vi * N + inv[hv]] : 0);
  // (an ink's colour as css text for each value that reads it, made once: every copy of every part asks for it)
  const inkOf = (ink, src) => { let row = inkRows.get(ink); if (!row) { row = new Array(Math.max(1, N)).fill(''); inkRows.set(ink, row); } return row[src] || (row[src] = inkCss(ink, P.tc, src, P.dark)); };
  // (how large a length of the surface is at a copy, px: where the copy does not say, as large as can be, and nothing is left out)
  const scaleOf = (c) => (c.k > 0 ? c.k : 1e9);

  /** What make() gives of the thing `it` in this frame's copies: found once for as long as the pattern stands (P.stands: draw-chip.js names its lines by that, and says it where it lays them once). */
  const stood = new WeakMap();
  function inCopies(it, make) {
    if (!P.stands) return make();
    if (stood.get(it)?.key !== P.stands) stood.set(it, { key: P.stands, is: make() });
    return stood.get(it).is;
  }
  /**
   * So many of the frame's copies, from the middle of the picture out, as have about `most` stretches of what moves by itself, or all of them: a ring of a large copy is 48, a ball is one.
   */
  function copiesFor(pr, most) {
    const moving = pr.items.filter((it) => it.type !== 'stroke' || it.beads > 0), round = (r) => (r < WHEEL_LEAST_PX ? 0 : r > 60 ? 48 : r > 20 ? 24 : r > 6 ? 12 : 8);
    let n = 0;
    for (let sum = 0; n < pr.copies.length && sum < most; n++) {
      const c = pr.copies[n], k = scaleOf(c);
      if (c.px < LEAST_PX || c.off) continue;
      for (const { type, r, n: many, speed, life, beads } of moving) {
        if (type === 'wheel') sum += round(r * k) + (r * k < WHEEL_SPOKES_PX ? 1 : 3 * many);
        else if (type === 'pulse') sum += 1 + many * life * round(speed * life * k);
        else sum += 2 + (type === 'cannon' ? many * life : beads);
      }
    }
    return n;
  }
  /** The copies of each value, in a list of its own. */
  const sorted = new WeakMap();
  function ofValues(copies) {
    if (!sorted.has(copies)) { const lists = Array.from({ length: N }, () => []); for (const c of copies) lists[c.vi].push(c); sorted.set(copies, lists); }
    return sorted.get(copies);
  }
  /** The parts of a stroke in every copy, each copy in the inks its value reads. */
  function layStroke(g, st, parts) {
    for (const c of P.copies) {
      if (c.px < LEAST_PX || c.off) continue;
      // (a copy that is drawn for what of its ink reaches into another has the parts that do: `only`)
      const ps = c.only ? c.only.get(st) : parts;
      if (!ps) continue;
      const fade = copyFade(c.px, P);
      if (!(fade > 0)) continue;
      for (const part of ps) line(c.PM, c.px, part.pts, st.w, inkOf(st.ink, srcOf(c.vi, part.hv)), st.a, fade);
    }
    flush(g);
  }
  /** The beads along a stroke: each part's beads are drawn by the copies that read the part's value. */
  function layBeads(g, it, dt) {
    const kind = P.kind, way = strokeWayOf(it), by = [];
    if (!(way.len > 0)) return;
    for (let v = 0; v < N; v++) {
      const out = [];
      for (const b of beadsAt(it, way, times[v], DRAW_PERIOD)) {
        const at = alongStroke(kind, way, b.s), was = alongStroke(kind, way, Math.min(way.len, Math.max(0, b.s - runs[v] * Math.abs(it.speed) * way.len * (dt / DRAW_PERIOD))));
        out.push({ x: at.x, xp: dt > 0 && was.part === at.part ? was.x : null, hv: at.part.hv, k: b.k });
      }
      by.push(out);
    }
    const r = it.r > 0 ? it.r : 1.6 * it.w;
    for (const c of P.copies) {
      if (c.px < 3 || c.off) continue;
      const fade = P.pole ? copyFade(c.px, P) : 1;
      if (!(fade > 0)) continue;
      // (a bead under a fifth of a pixel is not drawn)
      const sz = r * scaleOf(c);
      if (sz < BALL_LEAST_PX) continue;
      const tiny = tinyFade(sz);
      for (let v = 0; v < N; v++) for (const b of by[v]) {
        if (srcOf(c.vi, b.hv) !== v) continue;
        const edge = Math.min(1, 8 * b.k, 8 * (1 - b.k));
        dot(c.PM, b.x, b.xp, r, inkOf(it.ink, v), it.a * edge * tiny * fade);
      }
    }
    flush(g);
  }
  /** A wheel: the wheel of a copy turns by the time that copy shows. */
  function layWheel(g, it) {
    const kind = P.kind, lw = it.w, rim = rimOf(it, kind), spokes = new Array(N).fill(null);
    const spokesAt = (v) => {
      if (spokes[v]) return spokes[v];
      const th = wheelTurn(it, times[v], DRAW_PERIOD), sweep = th - wheelTurn(it, prev[v], DRAW_PERIOD), tips = [];
      for (let j = 0; j < it.n; j++) {
        const a = th + (TAU * j) / it.n, tip = step(kind, it.q, turned(kind, it.q, it.dir, a), it.r);
        tips.push({ tip, run: [it.q[0], it.q[1], it.q[2], tip[0], tip[1], tip[2]], was: step(kind, it.q, turned(kind, it.q, it.dir, a - sweep), it.r), half: step(kind, it.q, turned(kind, it.q, it.dir, a - sweep / 2), it.r) });
      }
      return (spokes[v] = { tips, sweep: Math.abs(sweep) });
    };
    // (a wheel by how large it is here: under a pixel and a half across it is not drawn, and it comes in from
    // there; of a few pixels it is a spot; then its rim, with the bob that goes round on it; from a dozen
    // pixels across, its spokes. On ∗237 most of the 1400 copies show it a few pixels wide, and all of it
    // drawn in each was most of a frame.)
    const seen = inCopies(it, () => {
      const list = [];
      for (const c of P.copies) {
        if (c.px < LEAST_PX || c.off) continue;
        const rp = it.r * scaleOf(c), cf = copyFade(c.px, P), src = srcOf(c.vi, it.hv);
        if (!(rp < WHEEL_LEAST_PX) && cf > 0) list.push({ c, rp, src, col: inkOf(it.ink, src), fade: cf * Math.min(1, (rp - WHEEL_LEAST_PX) / WHEEL_LEAST_PX + 0.15) });
      }
      return list;
    });
    // (what of it is the same however it turns)
    again(it, P.stands, () => {
      for (const { c, rp, col, fade } of seen) {
        if (rp < WHEEL_SPOT_PX) { dot(c.PM, it.q, null, it.r, col, 0.6 * it.a * fade); continue; }
        line(c.PM, c.px, rim, lw, col, it.a, fade, true, rp > 60 ? 1 : rp > 20 ? 2 : rp > 8 ? 4 : 5);
        if (rp >= WHEEL_SPOKES_PX) dot(c.PM, it.q, null, 1.5 * lw, col, it.a * fade);
      }
    });
    for (const { c, rp, src, col, fade } of seen) {
      if (rp < WHEEL_SPOT_PX) continue;
      const sp = spokesAt(src);
      if (rp < WHEEL_SPOKES_PX) { dot(c.PM, sp.tips[0].tip, null, 1.9 * lw, col, it.a * fade); continue; }
      // (how far a spoke's tip went in the frame, on the screen)
      const k = scaleAt(c.PM, it.q), sweepPx = sp.sweep * it.r * k, wPx = Math.max(THIN_PX, lw * k);
      for (let j = 0; j < sp.tips.length; j++) {
        const s = sp.tips[j];
        if (sweepPx > 2 * wPx) {
          // (a fast spoke: the wedge it swept, as much fainter as the wedge is wider than the spoke)
          wedge(c.PM, it.q, s.was, s.half, s.tip, col, it.a * fade * Math.min(1, (2 * wPx) / sweepPx));
        } else line(c.PM, c.px, s.run, lw, col, it.a, fade, false, 1);
        // (one spoke carries a bob at its tip, so that a turn can be told from a spoke's step)
        if (j === 0) dot(c.PM, s.tip, sweepPx > 1.5 ? s.was : null, 1.9 * lw, col, it.a * fade);
      }
    }
    flush(g);
  }
  /** A cannon and its balls on their way: every leg of the way in the copies that show it. */
  function layCannon(g, it, dt) {
    const kind = P.kind, way = wayOf(it), legs = way.legs, closed = !!it.closed;
    // (each value's balls, each given to the value of the copies that draw the leg it is on)
    const by = [];
    for (let v = 0; v < N; v++) by.push([]);
    const tmp = [];
    for (let v = 0; v < N; v++) {
      for (const b of ballsAt(it, way, times[v], tmp)) {
        const at = alongFlight(kind, legs, b.s), leg = legs[at.leg];
        // (where it was a frame ago, on this leg: behind it, or ahead of it where the value's time runs backwards)
        const sWas = runs[v] > 0 ? Math.max(leg.s0, b.s - way.v * dt) : Math.min(leg.s1, b.s + way.v * dt), was = sWas !== b.s ? step(kind, leg.x, leg.d, sWas - leg.s0) : null;
        const vi = N > 1 ? mulT[mulT[v * N + it.hv] * N + leg.hv] : 0;
        // (a ball of a way that does not close comes out of the barrel and fades at its end; of one that closes, neither)
        const edge = closed ? 1 : Math.min(1, 12 * b.k + 0.25, 6 * (1 - b.k));
        by[vi].push({ x: at.x, was, way: Math.abs(b.s - sWas), src: v, edge });
      }
    }
    // (of the copies of each value those that show it, and how strong a ball is in each: a small copy's fade, and a ball under a fifth of a pixel is not drawn)
    const at = inCopies(it, () => ofValues(P.copies).map((copies) => {
      const list = copies.filter((c) => !(c.px < LEAST_PX) && !c.off && !(it.r * scaleOf(c) < BALL_LEAST_PX));
      return { list, weights: list.map((c) => copyFade(c.px, P) * tinyFade(it.r * scaleOf(c))) };
    }));
    by.forEach((balls, vi) => { for (const b of balls) dots(at[vi].list, b.x, b.was, b.way, it.r, inkOf(it.ink, b.src), it.a * b.edge, at[vi].weights); });
    again(it, P.stands, () => {
      const tip = step(kind, it.q, it.dir, 3.2 * it.r);
      const barrel = [it.q[0], it.q[1], it.q[2], tip[0], tip[1], tip[2]], base = circle(kind, it.q, it.dir, 1.7 * it.r, 14);
      for (const { list } of at) for (const c of list) {
        // (a barrel of under four pixels is left out)
        const fade = copyFade(c.px, P);
        if (c.px < 5 || 3.2 * it.r * scaleOf(c) < BARREL_LEAST_PX || !(fade > 0)) continue;
        const col = inkOf(it.ink, srcOf(c.vi, it.hv));
        line(c.PM, c.px, barrel, 1.5 * it.r, col, 0.9 * it.a, fade, false, 1);
        line(c.PM, c.px, base, it.w, col, it.a, fade, true, 1);
      }
    });
    flush(g);
  }
  /** A pulse: its middle, and the rings that go out from it. */
  function layPulse(g, it) {
    const kind = P.kind, lw = it.w, ringsBy = new Array(N).fill(null);
    const of = (v) => ringsBy[v] || (ringsBy[v] = ringsAt(it, times[v], DRAW_PERIOD, []).map((r) => ({ pts: circle(kind, it.q, it.dir, Math.max(1e-4, r.rho), 48), k: r.k, rho: r.rho })));
    for (const c of P.copies) {
      if (c.px < LEAST_PX || c.off) continue;
      const fade = copyFade(c.px, P);
      if (!(fade > 0)) continue;
      const src = srcOf(c.vi, it.hv), col = inkOf(it.ink, src), sc = scaleOf(c);
      for (const r of of(src)) {
        // (a ring by how wide it is here: under a pixel and a half across, or all but faded, it is not drawn)
        const rr = r.rho * sc, a = it.a * (1 - r.k) * (1 - r.k);
        if (rr < WHEEL_LEAST_PX || a * fade < 0.02) continue;
        line(c.PM, c.px, r.pts, lw, col, a, fade, true, rr > 60 ? 1 : rr > 20 ? 2 : rr > 6 ? 4 : 6);
      }
      if (c.px >= 5 && 1.6 * lw * sc >= BALL_LEAST_PX) dot(c.PM, it.q, null, 1.6 * lw, col, it.a * fade);
    }
    flush(g);
  }
  /** What is shown of a thing while a hand is on it: a cannon's way (every leg in every copy), and a ring round the thing the bar's counts belong to. */
  function layMarks(g, shown, picked) {
    const kind = P.kind;
    // (both are dashed: by the canvas's own dashes, and for the chip cut into them: draw-ink.js, emitLineGl)
    if (g) { g.save(); g.setLineDash([WAY_DASH, WAY_GAP]); } else dashes(WAY_DASH, WAY_GAP);
    for (const el of shown || []) {
      const way = wayOf(el);
      for (const c of P.copies) {
        if (c.px < 12 || c.off) continue;
        for (const leg of way.legs) {
          if (!(leg.s1 > leg.s0)) continue;
          const e = step(kind, leg.x, leg.d, leg.s1 - leg.s0);
          // (the copy c draws this leg for the copy of the cannon whose ball is on it there)
          const src = N > 1 ? mulT[srcOf(c.vi, leg.hv) * N + inv[el.hv]] : 0;
          line(c.PM, c.px, [leg.x[0], leg.x[1], leg.x[2], e[0], e[1], e[2]], 0, inkOf(el.ink, src), 0.7, 1, false, 1, WAY_PX);
        }
      }
    }
    if (picked) {
      const ring = circle(kind, picked.q, picked.dir, (picked.type === 'pulse' ? 2.5 * picked.w : reachOf(picked)) + 0.35 * picked.w, 40);
      for (const c of P.copies) if (c.px >= 12 && !c.off) line(c.PM, c.px, ring, 0, P.dark ? '#ffffff' : '#000000', 0.5, 1, true, 1, WAY_PX);
    }
    flush(g);
    if (g) g.restore();
    dashes(0, 0);
  }
  /**
   * The two places a hand takes the chosen thing by: its middle, a dot, and its end, a small ring (where the hand
   * let go when the thing was made). On ONE copy of it, the one the hand last touched: on every copy they lay
   * all over a pattern of many copies and left no place to stand a second thing, and where the copies crowd
   * there was no telling one copy's places from the next one's
   */
  function layGrips(g, picked) {
    const mark = P.dark ? '#ffffff' : '#000000', rim = P.dark ? '#000000' : '#ffffff', end = endOf(P.kind, picked);
    const by = deps.getPickedCopy ? deps.getPickedCopy() : null, PM = mul3(P.T, by ? mul3(by, picked.h) : picked.h);
    // (how large a length of the surface is at a place of that copy, px: the chart's own word, asked where the
    // mark goes. 0 where the chart does not show the place: the far side of a globe, past the rim of a disc)
    const km = sizeAt(PM, picked.q), ke = km > 0 ? sizeAt(PM, end) : 0;
    if (km > 0) {
      const loop = ke > 0 ? circle(P.kind, end, picked.dir, GRIP_END_PX / ke, 14) : null;
      // (the rims first and the marks over them: where the two stand close, neither's rim darkens the other's mark)
      spot(PM, picked.q, null, (GRIP_DOT_PX + GRIP_RIM_PX) / km, rim, 0.55);
      if (loop) line(PM, 1e9, loop, 0, rim, 0.55, 1, true, 1, GRIP_LINE_PX + 2 * GRIP_RIM_PX);
      flush(g);
      spot(PM, picked.q, null, GRIP_DOT_PX / km, mark, 0.95);
      if (loop) line(PM, 1e9, loop, 0, mark, 0.95, 1, true, 1, GRIP_LINE_PX);
      flush(g);
    }
  }

  /**
   * One frame into the canvas g (its transform set for css pixels): the strokes, then the moving things, in every
   * copy. `t`: the time (seconds); `dt`: how long the frame before lasted (what a moving thing's stretch is drawn
   * for). `what`: 'all'; 'still' (the strokes alone, which stand while the picture does); 'moving' (the rest).
   */
  function paint(g, pr, t, dt, what = 'all') {
    const t1 = nowMs(), { live, last } = state, tc = pr.tc, T = DRAW_PERIOD;
    P = pr; N = pr.N; mulT = pr.mul; inv = pr.inv; inkRows = new Map();
    ink.begin(pr, widest(pr), state.reach, state.sink);
    if (g) { g.lineCap = 'round'; g.lineJoin = 'round'; }
    const hide = live && live.hide ? live.hide : null, items = hide ? pr.items.filter((it) => !hide.has(it.id)) : pr.items;
    if (what !== 'moving') for (const it of items) if (it.type === 'stroke') layStroke(g, it, it.parts);
    if (what === 'still') { last.prims += ink.prims(); last.ms += nowMs() - t1; return true; }
    if (live && live.parts && live.style) layStroke(g, live.style, live.parts);

    // -- the moving things
    // (the time each value's copies show, the time they showed a frame ago, and which way their time runs)
    times = new Float64Array(N); prev = new Float64Array(N); runs = new Int8Array(N);
    for (let v = 0; v < N; v++) {
      const tau = tc && tc.m > 1 ? tc.vals[v].t / tc.m : 0, back = !!(tc && tc.m > 1 && tc.vals[v].r);
      runs[v] = back ? -1 : 1;
      times[v] = copyTime(t, tau, T, pr.loop, back); prev[v] = times[v] - runs[v] * dt;
    }
    const moving = items.filter((it) => it.type !== 'stroke' || it.beads > 0);
    if (live && live.items) for (const it of live.items) moving.push(it);
    for (const it of moving) {
      if (it.type === 'stroke') layBeads(g, it, dt);
      else if (it.type === 'wheel') layWheel(g, it);
      else if (it.type === 'cannon') layCannon(g, it, dt);
      else if (it.type === 'pulse') layPulse(g, it);
    }
    const shown = live && live.ways ? live.ways : null, pickedId = deps.getPicked ? deps.getPicked() : null;
    const picked = pickedId ? moving.find((it) => it.id === pickedId && it.type !== 'stroke') : null;
    if (!pr.noSel && (g || state.sink)) {
      if ((shown && shown.length) || picked) layMarks(g, shown, picked);
      if (picked && picked.h) layGrips(g, picked);
    }
    last.drawn = drawnOf(pr.copies); last.prims += ink.prims(); last.balls = ink.balls(); last.ms += nowMs() - t1; last.t = t; last.loop = pr.loop; last.N = N;
    return true;
  }
  return { paint, moves, widest, halfOf, flightOf, copiesFor };
}
