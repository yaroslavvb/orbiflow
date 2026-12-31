// play-laps.js — a slide along a closed line comes back to where it set out. There the picture is stood where it stood, so
// that hours of Play lose no digit and no copy of the pattern is ever far off.
//
//   lapFrom(q, was)   a hyperbolic slide's laps are counted from here: the poses that one may end in (lapAlts); or from another place of its line, was: { alts, at }, its poses and how far on from there this is, less than a length either way (play-onto.js)
//   relap(q, by)      it has gone `by` further. At the end of a lap the picture is stood on one of those
//   lapInFrame(lap, S)  the picture is told in another frame from now on (play-carry.js, reframe), and the lap goes on
//   lapView(q, m)     a flat or a round slide's laps, counted, and its view brought near again

import { lapOf } from './play.js';
import { lockModelToLine } from './play-line.js';
import { motionOf } from './play-ride.js';
import { flipOf, mul, inv, tidy } from './hyp.js';
import { tilesWithin } from './tile-walk.js';
import { pan, restand, settle, whileNamed } from './model.js';
import { modelOfEuclid } from './euclid-model.js';
import { isStripLevel } from './euclidean.js';
import { modelOf as modelOfFlat } from './flat.js';
import { planeSublatticeVectors } from './plane-sublattice.js';

/**
 * Collect the closest standing tile for each (pants, orientation) class near ORIGIN at lap start,
 * so glide-reflection laps (e.g. 22*∞) and mid-lap Play restarts always find a matching `restand` tile.
 */
export function lapAlts(model) {
  if (!model || model.kind !== 'H' || !model.geo) return [];
  const primary = { view: model.st.view.slice(), root: model.st.root };
  if (model.st.elementary) return [primary];
  const map = new Map();
  const k0 = `${model.st.root}:${flipOf(model.st.view)}`;
  map.set(k0, { z: model.st.view[8], view: primary.view, root: primary.root });
  for (const t of tilesWithin(model.geo, 4.5)) {
    if (t.par !== 0) continue;
    const k = `${t.y}:${flipOf(t.M)}`;
    const prev = map.get(k);
    if (!prev || t.M[8] < prev.z) map.set(k, { z: t.M[8], view: t.M.slice(), root: t.y });
  }
  return [...map.values()].map(({ view, root }) => ({ view, root }));
}

/**
 * The first of the lap's poses in the new frame, S from the old one to that: it is the picture that the lap set out from. The frame's middle may be another place by now, and the tiles that stand round it others: they are looked for as the lap
 * ends (relap).
 */
export function lapInFrame(lap, S) {
  lap.alts = [{ ...lap.alts[0], view: mul(S, lap.alts[0].view) }];
  lap.moved = true;
}

/** Re-orthonormalize a 3×3 SO(3) view matrix so multi-hour spherical Play stays drift-free. */
export function orthonormalize3(V) {
  if (!V || V.length !== 9) return;
  const r0l = Math.hypot(V[0], V[1], V[2]) || 1;
  const a0 = V[0] / r0l;
  const a1 = V[1] / r0l;
  const a2 = V[2] / r0l;
  const d01 = a0 * V[3] + a1 * V[4] + a2 * V[5];
  let b0 = V[3] - d01 * a0;
  let b1 = V[4] - d01 * a1;
  let b2 = V[5] - d01 * a2;
  const r1l = Math.hypot(b0, b1, b2) || 1;
  b0 /= r1l;
  b1 /= r1l;
  b2 /= r1l;
  const c0 = a1 * b2 - a2 * b1;
  const c1 = a2 * b0 - a0 * b2;
  const c2 = a0 * b1 - a1 * b0;
  V[0] = a0; V[1] = a1; V[2] = a2;
  V[3] = b0; V[4] = b1; V[5] = b2;
  V[6] = c0; V[7] = c1; V[8] = c2;
}

export function createPlayLaps({ deps }) {
  const syncPaneRebase = (before, after) => {
    const ps = deps.getPaneState();
    if (ps && ps.paneOn && ps.paneB) ps.setPaneB(mul(ps.paneB, mul(inv(before), after)));
  };

  function lapFrom(q, was = null) {
    const m = deps.page.view.m;
    q.anchor = null;
    q.lap = m && m.kind === 'H' && q.len > 0 && !q.orbit && (!q.horo || !!q.X)
      ? { alts: lapAlts(m), at: 0, next: was?.at < 0 ? 0 : q.len, miss: 0, len: q.len, ...was }
      : null;
  }

  function relap(q, by) {
    const m = deps.page.view.m;
    const lap = q.lap;
    lap.at += by;
    if (lap.at < lap.next) return;
    const period = lap.len || q.len;
    const { laps, into } = lapOf(lap.at, period);
    const Sinto = motionOf(q, into);
    if (lap.moved) { lap.alts = whileNamed(m, lap.alts[0], () => { settle(m); return lapAlts(m); }); lap.moved = false; }
    let hitAlt = null;
    const tryAlts = () => {
      const before = m.st.view;
      for (const alt of lap.alts) {
        if (restand(m, tidy(mul(Sinto, alt.view)), alt.root)) {
          hitAlt = alt;
          syncPaneRebase(before, m.st.view);
          return true;
        }
      }
      return false;
    };
    let ok = tryAlts();
    if (!ok) {
      deps.settleAll();
      if (q.lockKind && q.F && !q.horo && !q.orbit) lockModelToLine(m, q.F, q.Fi, q.lockKind, syncPaneRebase);
      ok = tryAlts();
    }
    if (ok) {
      if (laps >= 2 && lap.miss > 0) lap.len = period * laps;
      lap.at = into;
      lap.next = lap.len || q.len;
      lap.miss = 0;
      q.laps += laps;
      q.anchor = hitAlt && !m.st.elementary ? { root: hitAlt.root, view: hitAlt.view.slice(), at: into } : null;
    } else if (++lap.miss >= 8) {
      q.lap = null;
    } else {
      lap.next = (laps + 1) * period;
    }
  }

  function lapView(q, m) {
    const lapped = q.len > 0 && q.done >= (q.laps + 1) * q.len;
    if (m.kind === 'S') {
      if (lapped) { q.laps = Math.floor(q.done / q.len); orthonormalize3(m.st.view); }
    } else if (m.kind === 'E') {
      if (q.axis) { if (lapped) q.laps = Math.floor(q.done / q.len); }
      else if (q.spin && lapped) { q.laps = Math.floor(q.done / q.len); squareView(m); }
      // (a strip that still goes level is no copy of itself a lap further on: strip-level.js)
      else if (deps.isFrieze(m) && !isStripLevel(m.st.view)) return;
      else if (q.len > 0 && q.t) hopLaps(q, m);
      else if (!q.spin && !deps.isFrieze(m) && q.t) hopCells(q, m);
    }
  }

  /** The turn of a flat view made one again to the last digit, about the same point. */
  function squareView(m) {
    const V = m.st.view;
    const a = Math.atan2(V[3] - V[1], V[0] + V[4]);
    const c = Math.cos(a);
    const sn = Math.sin(a);
    m.st.view = [c, -sn, V[2], sn, c, V[5], 0, 0, 1];
  }

  /**
   * The slides of the plane that leave the picture as it is, its colours and its times too: [v1, v2], v2 null on a strip.
   * (Until Fri 25 Dec 2026 a view far out was moved back by slides of the bare pattern: under "Time + Color", and in the
   * Pebbles of the torus, which have colours by the row and the column, the whole picture changed its colours there)
   */
  const slidesOf = (m) => planeSublatticeVectors(m, m.euclid ? modelOfEuclid(m.st) : modelOfFlat(m.st), deps.page.print.kind);
  /** How many laps, each [dx, dy] of the picture, make such a slide; 0 where none of the first forty numbers does. */
  function lapsThatKeep(m, dx, dy) {
    const [v1, v2] = slidesOf(m), V = m.st.view;
    if (!v1) return 1;
    const det = V[0] * V[4] - V[1] * V[3], x = (V[4] * dx - V[1] * dy) / det, y = (V[0] * dy - V[3] * dx) / det;
    const w = v2 || [-v1[1], v1[0]], area = v1[0] * w[1] - v1[1] * w[0], a = (x * w[1] - y * w[0]) / area, b = (v1[0] * y - v1[1] * x) / area;
    const isWhole = (v) => Math.abs(v - Math.round(v)) < 1e-4;
    for (let n = 1; n <= 40; n++) if (isWhole(n * a) && (!v2 || isWhole(n * b))) return n;
    return 0;
  }

  /** Far out along a closed heading the picture is moved back by whole laps of it. */
  function hopLaps(q, m) {
    const vx = m.st.view[2];
    const vy = m.st.view[5];
    // A whole lap can only shorten the offset along this heading.
    // A large perpendicular offset survives every lap. Counting it
    // made 442 hop between equivalent copies on every single frame.
    const proj = vx * q.t[0] + vy * q.t[1];
    if (!(Math.abs(proj) > 32)) return;
    const keep = lapsThatKeep(m, q.t[0] * q.len, q.t[1] * q.len);
    // (seven colours in eight parts of the period come back with the 56th lap alone. Until Fri 25 Dec 2026 it went by one lap
    // then, and changed them all each time)
    if (!keep) { hopCells(q, m); return; }
    const stepLaps = keep * Math.floor(Math.max(Math.ceil(4 / q.len), Math.floor(Math.abs(proj) / q.len)) / keep);
    if (!stepLaps) return;
    const d = (proj >= 0 ? -1 : 1) * stepLaps * q.len;
    pan(m, [0, 0], [q.t[0] * d, q.t[1] * d]);
    if (deps.isFrieze(m)) m.st.view[5] = 0;
    q.laps += stepLaps;
  }

  /** Far out along any other heading, by the nearest of those slides. */
  function hopCells(q, m) {
    const vx = m.st.view[2], vy = m.st.view[5];
    if (!(Math.hypot(vx, vy) > 32)) return;
    const [v1, v2] = slidesOf(m), V = m.st.view;
    if (!v1) return;
    // (a strip has slides one way alone)
    const w = v2 || [-v1[1], v1[0]], e1x = V[0] * v1[0] + V[1] * v1[1], e1y = V[3] * v1[0] + V[4] * v1[1];
    const e2x = V[0] * w[0] + V[1] * w[1], e2y = V[3] * w[0] + V[4] * w[1];
    const area = e1x * e2y - e1y * e2x;
    if (!(Math.abs(area) > 1e-9)) return;
    const a = Math.round((vx * e2y - vy * e2x) / area);
    const b = v2 ? Math.round((e1x * vy - e1y * vx) / area) : 0;
    if (!a && !b) return;
    pan(m, [0, 0], [-(a * e1x + b * e2x), -(a * e1y + b * e2y)]);
    if (deps.isFrieze(m)) m.st.view[5] = 0;
    q.laps += Math.abs(a) + Math.abs(b);
  }

  return { syncPaneRebase, lapFrom, relap, lapView };
}
