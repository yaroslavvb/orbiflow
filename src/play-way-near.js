// play-way-near.js — which line or point of the pattern a way of Play means: of all its copies, the one nearest the middle
// of the picture. Each comes with what the pattern itself says of it, so that no digit is lost on the way.
//
//   coneFeaturesOf(m)                    the points with an order, as the ways name them
//   refineFrameToPatternLine(m, fr, …)   a line's frame, held to the pattern's own numbers
//   cachedGeodesicPeriod(m, F, kind)     how long a closed line is; 0 where it does not close
//   pickMirrorLine, pickOrbitTarget, pickCutTarget   the mirror, the point, the cut

import { findLocalPatternLine, frameOfLine, findGeodesicPeriod } from './play-line.js';
import { inSenseOf, lineAt } from './play-keep.js';
import { inv } from './hyp.js';
import { featuresOf, encode, cutsOf } from './model.js';
import { scene } from './pattern.js';
import { marked } from './marks.js';
import { picToDomMatrix } from './fluid-domain.js';
import { describeIso } from './tc-group.js';
import { toPicIso } from './play-iso.js';

export function coneFeaturesOf(m) {
  if (!m || m.kind === 'B') return [];
  const items = [];
  if (m.kind === 'H') {
    if (m.st.mirrorDouble === 'poly' || m.st.mirrorDouble === 'half-funnel') {
      (m.st.corners || []).forEach((ord, k) => { if (marked(ord)) items.push({ source: 'corner', key: k, order: ord }); });
    } else {
      (m.st.orders || []).forEach((ord, f) => { if (marked(ord)) items.push({ source: 'cone', key: f, order: ord }); });
      (m.st.corners || []).forEach((ord, k) => { if (marked(ord)) items.push({ source: 'corner', key: k, order: ord }); });
    }
  } else {
    featuresOf(m).forEach((ft, f) => {
      if ((ft.kind === 'cone' || ft.kind === 'corner') && marked(ft.order)) items.push({ source: 'cone', key: f, order: ft.order });
    });
  }
  return items;
}

export function refineFrameToPatternLine(m, fr, kind, tol = 1e-3) {
  if (!fr || !fr.F || !m || m.kind !== 'H' || m.st.elementary) return fr;
  const hit = findLocalPatternLine(m, fr.F, fr.Fi || inv(fr.F), kind, tol);
  if (!hit) return fr;
  const exact = frameOfLine(hit.n);
  const aligned = inSenseOf(exact, fr.F);
  return { F: aligned.F, Fi: aligned.Fi };
}

export function createWayPicks({ deps, playPoseSig, getTcBase }) {
  const periodCache = new Map();

  function cachedGeodesicPeriod(m, F, lockKind) {
    if (!m || m.kind !== 'H' || !F) return 0;
    const fKey = `${Math.round(F[0] * 1e5)},${Math.round(F[1] * 1e5)},${Math.round(F[2] * 1e5)},${Math.round(F[3] * 1e5)},${Math.round(F[4] * 1e5)},${Math.round(F[5] * 1e5)}`;
    const key = `${encode(m)}|${lockKind || ''}|${playPoseSig(m)}|${fKey}`;
    if (periodCache.has(key)) return periodCache.get(key);
    const len = findGeodesicPeriod(m, F, { maxLen: 24, lockKind });
    if (periodCache.size >= 128) periodCache.clear();
    periodCache.set(key, len);
    return len;
  }

  function pickMirrorLine(m, meta, idx, customBase = null) {
    const { base } = getTcBase(m, customBase);
    if (base && meta.mirrors.length > 0) {
      const P = picToDomMatrix(m, base);
      if (P) {
        if (idx !== null && meta.mirrors[idx]?.M) {
          const Mpic = toPicIso(m, P, meta.mirrors[idx].M);
          const what = Mpic ? describeIso(m.kind, Mpic) : null;
          if (what && what.type === 'mirror') return { what, Mdom: meta.mirrors[idx].M };
        }
        // Bare 'mirror': pick whichever mirror in tcGroup is nearest ORIGIN in view space
        let best = null, bestD = Infinity;
        for (const item of meta.mirrors) {
          if (!item.M) continue;
          const Mpic = toPicIso(m, P, item.M);
          const what = Mpic ? describeIso(m.kind, Mpic) : null;
          if (!what || what.type !== 'mirror') continue;
          const d = m.kind === 'H'
            ? Math.abs(what.axis[2])
            : m.kind === 'S'
              ? Math.abs(what.axis[2])
              : Math.abs((what.axis.at[0]) * (-what.axis.dir[1]) + (what.axis.at[1]) * (what.axis.dir[0]));
          if (d < bestD) { bestD = d; best = { what, Mdom: item.M }; }
        }
        if (best) return best;
      }
    }
    return null;
  }

  function pickOrbitTarget(m, meta, order, idx) {
    const group = order !== null ? (meta.orbits.get(order) || []) : [];
    const wantedFeats = idx !== null && group[idx] ? [group[idx]] : group.length ? group : coneFeaturesOf(m);
    if (!wantedFeats.length) return null;
    const sc = scene(m, 6, { cache: false });
    const wantSet = new Set(wantedFeats.map((x) => `${x.source}:${x.key}`));
    let cands = [];
    if (m.kind === 'H') {
      for (const c of sc.cones || []) {
        if (c.port && !c.corner) continue;
        if (wantSet.has(`cone:${c.f}`)) cands.push({ p: c.p, order: deps.orderAt(c.f) || order || 2 });
      }
      for (const c of sc.corners || []) {
        if (wantSet.has(`corner:${c.k}`)) cands.push({ p: c.p, order: (m.st.corners && m.st.corners[c.k]) || order || 2 });
      }
      if (!cands.length) {
        const scFar = scene(m, 10, { cache: false });
        for (const c of scFar.cones || []) if (!(c.port && !c.corner) && wantSet.has(`cone:${c.f}`)) cands.push({ p: c.p, order: deps.orderAt(c.f) || order || 2 });
        for (const c of scFar.corners || []) if (wantSet.has(`corner:${c.k}`)) cands.push({ p: c.p, order: (m.st.corners && m.st.corners[c.k]) || order || 2 });
      }
      if (!cands.length) return null;
      cands.sort((a, b) => a.p[2] - b.p[2] || b.order - a.order);
      return cands[0];
    }
    for (const c of sc.cones || []) {
      if (c.port && !c.corner) continue;
      if (wantSet.has(`cone:${c.f}`)) cands.push({ p: c.p, order: deps.orderAt(c.f) || order || 2 });
    }
    if (!cands.length) return null;
    if (m.kind === 'S') cands.sort((a, b) => b.p[2] - a.p[2] || Math.abs(b.p[1]) - Math.abs(a.p[1]));
    else cands.sort((a, b) => Math.hypot(a.p[0], a.p[1]) - Math.hypot(b.p[0], b.p[1]));
    return cands[0];
  }

  function pickCutTarget(m, meta, idx) {
    const cuts = cutsOf(m);
    const targetCut = idx !== null && meta.cuts[idx] ? meta.cuts[idx] : (meta.cuts[0] || cuts[0] || null);
    const wantId = targetCut ? targetCut.id : null;
    const sc = scene(m, 4.5, { cache: false });
    if (m.kind === 'H') {
      let best = null, bestD = Infinity;
      for (const row of sc.rows || []) {
        if (!row.F || (wantId !== null && row.c !== wantId)) continue;
        const d = lineAt(row.F, inv(row.F)).d;
        const len = cuts.find((c) => c.id === row.c)?.len || 0;
        if (d < bestD) { bestD = d; best = { F: row.F.slice(), Fi: inv(row.F), len, isArc: false }; }
      }
      if (!best) {
        for (const l of (sc.lines || []).concat(sc.funnels || [])) {
          if (!l.n || l.mirror) continue;
          if (wantId !== null && l.c !== undefined && l.c !== wantId) continue;
          const d = Math.abs(l.n[2]);
          const len = cuts.find((c) => c.id === l.c)?.len || targetCut?.len || 0;
          if (d < bestD) { bestD = d; best = { ...frameOfLine(l.n), len, isArc: !!l.arc }; }
        }
      }
      if (!best && wantId !== null) {
        for (const l of sc.lines || []) {
          if (!l.n || l.c !== wantId) continue;
          const d = Math.abs(l.n[2]);
          const len = targetCut?.len || 0;
          if (d < bestD) { bestD = d; best = { ...frameOfLine(l.n), len, isArc: !!l.arc }; }
        }
      }
      if (best && best.F) {
        best.lockKind = 'cut';
        if (!(best.len > 0)) best.len = cachedGeodesicPeriod(m, best.F, 'cut');
      }
      return best;
    }
    if (m.kind === 'E') {
      let best = null, bestD = Infinity;
      for (const l of sc.lines || []) {
        if ((l.c === undefined && !l.waist) || !l.t) continue;
        if (wantId !== null && l.c !== undefined && l.c !== wantId) continue;
        const d = l.p ? Math.hypot(l.p[0], l.p[1]) : 0;
        if (d < bestD) { bestD = d; best = l; }
      }
      if (best) {
        const h = Math.hypot(best.t[0], best.t[1]) || 1;
        return { t: [best.t[0] / h, best.t[1] / h], len: targetCut?.len || best.step || 0, p: best.p };
      }
    }
    return null;
  }

  return { cachedGeodesicPeriod, pickMirrorLine, pickOrbitTarget, pickCutTarget };
}
