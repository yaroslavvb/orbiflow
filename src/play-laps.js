// play-laps.js — a slide along a closed line comes back to where it set out. There the picture is stood where it stood, so
// that hours of Play lose no digit and no copy of the pattern is ever far off.

import { lapOf } from './play.js';
import { lockModelToLine } from './play-line.js';
import { det, mul, inv, slideRound, tx, tidy } from './hyp.js';
import { tilesWithin } from './tree.js';
import { restand } from './model.js';

/**
 * Collect the closest standing tile for each (pants, orientation) class near ORIGIN at lap start,
 * so glide-reflection laps (e.g. 22*∞) and mid-lap Play restarts always find a matching `restand` tile.
 */
export function lapAlts(model) {
  if (!model || model.kind !== 'H' || !model.geo) return [];
  const primary = { view: model.st.view.slice(), root: model.st.root };
  if (model.st.elementary) return [primary];
  const map = new Map();
  const k0 = `${model.st.root}:${det(model.st.view) < 0 ? -1 : 1}`;
  map.set(k0, { z: model.st.view[8], view: primary.view, root: primary.root });
  for (const t of tilesWithin(model.geo, 4.5)) {
    if (t.par !== 0) continue;
    const k = `${t.y}:${det(t.M) < 0 ? -1 : 1}`;
    const prev = map.get(k);
    if (!prev || t.M[8] < prev.z) map.set(k, { z: t.M[8], view: t.M.slice(), root: t.y });
  }
  return [...map.values()].map(({ view, root }) => ({ view, root }));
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

  function lapFrom(q) {
    const m = deps.page.view.m;
    q.anchor = null;
    q.lap = m && m.kind === 'H' && q.len > 0 && !q.orbit && (!q.horo || !!q.X)
      ? { alts: lapAlts(m), at: 0, next: q.len, miss: 0, len: q.len }
      : null;
  }

  function relap(q, by) {
    const m = deps.page.view.m;
    const lap = q.lap;
    lap.at += by;
    if (lap.at < lap.next) return;
    const period = lap.len || q.len;
    const { laps, into } = lapOf(lap.at, period);
    const Sinto = q.horo && q.X
      ? slideRound(q.X, (q.sense || 1) * into)
      : mul(q.F, mul(tx(into), q.Fi));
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

  return { syncPaneRebase, lapFrom, relap };
}
