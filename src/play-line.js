// play-line.js — the closed lines Play slides along: held to the pattern's own numbers, how long one is until the
// picture is itself again, and which of them needs the least to come upright.
//
//   findLocalPatternLine, lockModelToLine    the mirror or the cut the slide is on, read off the tiles near by, and the
//                                            picture put back on it, so that no rounding adds up along a slide
//   findGeodesicPeriod, returnsAfterPeriod   its length, found by walking along it; whether the picture comes back
//   uprightLine, leastLead, candidates       the half-plane's line: the least to turn and to shift until it stands
//                                            upright, none that climbs a cusp too deep, none too long

import {
  refresh,
  shift,
  settle,
  refreshView,
  restand,
  cuspDepth,
  funnelDepth,
  placed,
  CUSP_DEPTH_MAX_UHP,
  FUNNEL_DEPTH_MAX,
} from './model.js';
import { I3, ORIGIN, apply, inv, mul, tx, mcross, mdot, footOn, frameAt, unitLn, pointOn } from './hyp.js';
import { tidyHigh, locate, tilesWithin } from './tree.js';
import { extractTileFeats } from './pattern.js';
import { linesOf, cuspReach } from './weave.js';
import { leadUpright } from './play.js';

/**
 * Find the pattern's own exact geodesic normal near F in m.geo (mirrors or cuts) without global scene scans.
 * Returns { n, err } with n oriented to match F's normal, or null when no matching pattern line lies within tol.
 */
export function findLocalPatternLine(m, F, Fi = inv(F), kind = 'mirror', tol = 1e-3) {
  if (!m || m.kind !== 'H' || !m.geo || m.st.elementary || !F) return null;
  const nF = [F[1], F[4], F[7]];
  let best = null;
  let bestErr = tol;
  const checkN = (sn) => {
    if (!sn || !sn.every(Number.isFinite)) return;
    const d1 = Math.hypot(sn[0] - nF[0], sn[1] - nF[1], sn[2] - nF[2]);
    const d2 = Math.hypot(sn[0] + nF[0], sn[1] + nF[1], sn[2] + nF[2]);
    const e = Math.min(d1, d2);
    if (e < bestErr) {
      bestErr = e;
      best = d1 <= d2 ? [sn[0], sn[1], sn[2]] : [-sn[0], -sn[1], -sn[2]];
    }
  };
  const scanTileAndNeighbors = (t0) => {
    if (!t0) return;
    const list = [t0];
    const nbs = m.geo.nb?.[t0.y]?.[t0.par] || [];
    for (const r of nbs) list.push({ y: r.y, par: r.par, M: tidyHigh(mul(t0.M, r.M)) });
    for (const t of list) {
      const tf = extractTileFeats(m.geo, m.st, t);
      if (kind === 'mirror' || kind === 'any') {
        if (tf.segs) {
          for (const sg of tf.segs) {
            const cr = mcross(sg.a, sg.b);
            if (mdot(cr, cr) > 1e-24) checkN(unitLn(cr));
          }
        }
        if (tf.lines) {
          for (const l of tf.lines) if (l.mirror && l.n) checkN(l.n);
        }
      }
      if (kind === 'cut' || kind === 'any') {
        if (tf.rows) for (const r of tf.rows) if (r.F) checkN([r.F[1], r.F[4], r.F[7]]);
        if (tf.edges) for (const e of tf.edges) if (e.F) checkN([e.F[1], e.F[4], e.F[7]]);
        if (tf.lines) for (const l of tf.lines) if (!l.mirror && l.n) checkN(l.n);
      }
    }
  };
  const foot = [F[2], F[5], F[8]];
  scanTileAndNeighbors(locate(m.geo, foot, null, 400));
  // If foot sits on a high-order corner, probe slightly along the geodesic in both directions.
  if (!best) scanTileAndNeighbors(locate(m.geo, pointOn(F, 0.13), null, 400));
  if (!best) scanTileAndNeighbors(locate(m.geo, pointOn(F, -0.13), null, 400));
  return best ? { n: best, err: bestErr } : null;
}

/**
 * Compute the tiny corrective hyperbolic motion C that maps a drifted line nPic back onto F's line
 * (minimizing transverse shift + tilt while preserving along-line position), or null if already exact.
 */
function alignLineToFrame(F, Fi, nPic, tol = 1e-3) {
  if (!F || !Fi || !nPic) return null;
  const u0 = apply(Fi, nPic);
  const u = u0[1] < 0 ? [-u0[0], -u0[1], -u0[2]] : u0;
  const err = Math.hypot(u[0], u[1] - 1, u[2]);
  if (!(err > 0 && err < tol)) return null;
  const foot = footOn(ORIGIN, u);
  let t = mcross(foot, u);
  if (t[0] < 0) t = [-t[0], -t[1], -t[2]];
  const G = frameAt(foot, t);
  const C = mul(F, mul(inv(G), Fi));
  return C.every(Number.isFinite) ? C : null;
}

/** The picture is put where the view says, and its geometry expects it there, so that the tiles laid so far are kept (tree.js, TileSet). */
export function standAt(m, view) {
  m.st.view = view;
  refreshView(m);
  if (m.geo) { m.geo._expectedView = m.st.view.slice(); m.geo._expectedRoot = m.st.root; }
}

/**
 * Lock m.st.view to the exact pattern line matching F after a reroot/settle, suppressing exponential
 * Lyapunov drift along unstable horocycle modes while keeping TileSet incremental caching intact.
 */
export function lockModelToLine(m, F, Fi = inv(F), kind = 'mirror', onRebase = null, tol = 1e-3) {
  const hit = findLocalPatternLine(m, F, Fi, kind, tol);
  if (!hit) return false;
  const C = alignLineToFrame(F, Fi, hit.n, tol);
  if (!C) return true;
  const before = m.st.view;
  standAt(m, tidyHigh(mul(C, before)));
  if (onRebase) onRebase(before, m.st.view);
  return true;
}

/**
 * Find the shortest exact closed period L along the hyperbolic geodesic F (or 0 if open / cusp-blocked).
 * Uses a 1D stabilized probe walk along F without mutating the live model.
 */
export function findGeodesicPeriod(m, F, { maxLen = 24, lockKind = null } = {}) {
  if (!m || m.kind !== 'H' || !m.geo || !F) return 0;
  if (m.st.elementary) {
    const L = m.st.cuts?.[1]?.len || 0;
    return m.st.elementary === 'fx' ? 2 * L : L;
  }
  const probe = refresh({
    kind: 'H',
    st: {
      ...m.st,
      view: m.st.view.slice(),
      ...(m.st.colorPerm ? { colorPerm: m.st.colorPerm.slice() } : {}),
    },
  });
  shift(probe, inv(F));
  settle(probe);
  if (!placed(probe)) return 0;
  if (lockKind) lockModelToLine(probe, I3, I3, lockKind);
  const V0 = probe.st.view.slice();
  const root0 = probe.st.root;
  const V0i = inv(V0);
  const step = 0.3;
  const S = tx(step);
  let s = 0;
  const nSteps = Math.ceil(maxLen / step);
  for (let k = 1; k <= nSteps; k++) {
    shift(probe, S);
    s += step;
    const c = apply(probe.geo.M[probe.st.root], probe.geo.hex[probe.st.root].centre);
    if (!(c[2] < Math.cosh(1.8))) {
      settle(probe);
      if (lockKind) lockModelToLine(probe, I3, I3, lockKind);
    }
    if (!placed(probe) || cuspDepth(probe) > CUSP_DEPTH_MAX_UHP - 0.1 || funnelDepth(probe) > FUNNEL_DEPTH_MAX - 0.1) {
      return 0;
    }
    for (const t of tilesWithin(probe.geo, 2.2)) {
      if (t.y !== root0 || t.par !== 0) continue;
      const G = mul(t.M, V0i);
      if (Math.abs(G[1]) < 1e-4 && Math.abs(G[3]) < 1e-4 && Math.abs(G[5]) < 1e-4 && Math.abs(G[7]) < 1e-4 && G[0] > 0.99 && Math.abs(G[4] - 1) < 1e-4) {
        const L = s - Math.asinh(G[2]);
        if (L > 0.05) return L;
      }
    }
  }
  return 0;
}

// Verify the frame, including orientation, with the same local tile
// changes as manual travel. Never disturb the live model or its camera.
export function returnsAfterPeriod(m, line, alignment = null) {
  const probe = refresh({ kind: 'H', st: { ...m.st } });
  if (alignment) { shift(probe, alignment); settle(probe); }
  const { view, root } = probe.st;
  const n = Math.ceil(line.len / .5);
  const step = mul(line.F, mul(tx(line.len / n), inv(line.F)));
  for (let i = 0; i < n; i++) { shift(probe, step); settle(probe); }
  return restand(probe, view, root);
}

export const UPRIGHT = {
  TURN: 3,           // a radian of turn costs as much as this many units of slide
  FINE: 0.3,         // a lead that costs no more is taken from the weave's own lines
  COARSE: 0.75,      // one that costs more, after the wider look, is looked for wider yet
  WIDE: 3.2,         // the wider look: classes up to this many times the shortest,
  LONG: 5,           //   and at least this long
  WIDER: 4.5,        // the look wider yet,
  LONGER: 7,         //   likewise
  NEAR: 3.2,         // the weave's own lines are tried within this of the middle (as the disc's slide does),
  NEAR_WIDE: 1.5,    //   the wider looks' within this: a line further off costs more than one of those
  DEEP: 1.5,         // no line that climbs a cusp deeper than this (model.js, cuspDepth; the page's limit is 2)
  LEN_MAX: 12,       // nor one longer than this (a glide's line counts twice its class's length)
  STILL: 1e-6,       // a lead that costs less is none: the line stands upright through the middle already
};

/**
 * A frame on the line of unit normal n: at the foot of the middle on it, heading the way the pattern will go (to
 * the left of the picture; a line that runs straight up and down: up).
 */
export function frameOn(n) {
  const foot = footOn(ORIGIN, n);
  let T = mcross(foot, n);
  if (T[0] > 1e-9 || (Math.abs(T[0]) <= 1e-9 && T[1] < 0)) T = [-T[0], -T[1], -T[2]];
  return frameAt(foot, T);
}

/** The same, with its inverse, as a slide carries its line. */
export function frameOfLine(n) {
  const F = frameOn(n);
  return { F, Fi: inv(F) };
}

/** What a lead costs the eye: its turn on the screen, weighed, and how far the line's foot is from the middle. */
export function leadCost(L) { return UPRIGHT.TURN * Math.abs(L.turn) + Math.abs(L.h); }

/**
 * Of the lines given, the one whose lead costs least; of two that cost the same, the shorter.
 * cands: [{ F, len }], F a frame on the line (its place a point of the line, its heading along it), len its length.
 * up: the direction, at the middle, that the chart shows as straight up.
 * -> { F, len, lead, cost, reach }, or null where there is none (a line with no length is none). reach: the line's
 * own, where it says one (candidates).
 */
export function leastLead(cands, up) {
  let best = null;
  for (const c of cands || []) {
    if (!c || !c.F || !(c.len > 0)) continue;
    const lead = leadUpright(c.F, up), cost = leadCost(lead);
    if (!Number.isFinite(cost)) continue;
    if (!best || cost < best.cost - 1e-9 || (cost <= best.cost + 1e-9 && c.len < best.len - 1e-9)) best = { F: c.F, len: c.len, lead, cost, reach: c.reach };
  }
  return best;
}

/** How long a slide along a line of the class c is until the pattern stands as it stood. A glide's line, along which it is slid and turned over: twice. */
export const repeatOf = (c) => (c.glide ? 2 * c.len : c.len);

/**
 * The lines of a weave that pass within R of the middle, as leastLead takes them: [{ F, len, reach }]. len: until the
 * picture is itself again (repeatOf). reach: how deep the line climbs a cusp (weave.js, cuspReach).
 * deep, lenMax: lines that climb a cusp deeper, or are longer, are left out (Infinity: none is).
 */
export function candidates(model, W, tiles, R, deep = UPRIGHT.DEEP, lenMax = UPRIGHT.LEN_MAX) {
  if (!W || !W.classes || !W.classes.length) return [];
  const out = [], reach = cuspReach(model, W);
  for (const l of linesOf(model, W, tiles, R)) {
    const c = W.classes[l.k];
    if (!c || !l.n) continue;
    const len = repeatOf(c);
    if (reach[l.k] > deep || len > lenMax) continue;
    out.push({ F: frameOn(l.n), len, reach: reach[l.k] });
  }
  return out;
}

/**
 * The closed line the half-plane's Play takes: the one that needs the least to come upright through the middle.
 * W: the weave the page shows, or the looser one where the surface has no simple closed line (play-weave.js, weaveNow).
 * tiles: the tiles of the picture (pattern.js, scene). up: the chart's up at the middle.
 * wider(cut, kept): a weave of every class, simple or not, up to `cut` times the shortest. It is asked to make one
 * only where the lines so far need much. Where they do not it is asked with `kept` for one it has made before for
 * this surface (null if it has none), and of that one only a line that stands upright through the middle already
 * is taken (a lead that costs less than STILL): the line Play slid along last, found again while it stands there,
 * so that Play, stopped and set going again, makes no second lead. Any other picture gets the line it would get
 * had nothing been asked before. Without `wider` the weave's own lines are all there is.
 * -> { F, len, lead, cost, reach, look }, or null. look: 0 the weave's own lines, 1 the wider look, 2 the look
 * wider yet, -1 a line that climbs a cusp too deep or is too long, taken because there was no other.
 */
export function uprightLine(model, W, tiles, up, wider = null) {
  let best = leastLead(candidates(model, W, tiles, UPRIGHT.NEAR), up);
  if (best) best.look = 0;
  const looks = [[UPRIGHT.FINE, UPRIGHT.WIDE, UPRIGHT.LONG], [UPRIGHT.COARSE, UPRIGHT.WIDER, UPRIGHT.LONGER]];
  for (let i = 0; i < looks.length && wider && W && W.lmin > 0; i++) {
    const [enough, times, long] = looks[i], kept = !!best && best.cost <= enough;
    const Ww = wider(Math.max(times, long / W.lmin), kept);
    const b2 = Ww && Ww.lmin > 0 ? leastLead(candidates(model, Ww, tiles, UPRIGHT.NEAR_WIDE), up) : null;
    if (b2 && (!best || b2.cost < best.cost - 1e-9) && (!kept || b2.cost < UPRIGHT.STILL)) { best = b2; best.look = i + 1; }
  }
  if (!best) { best = leastLead(candidates(model, W, tiles, UPRIGHT.NEAR, Infinity, Infinity), up); if (best) best.look = -1; }
  return best;
}
