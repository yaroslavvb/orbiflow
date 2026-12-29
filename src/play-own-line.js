// play-own-line.js — the page's own choice of a line for Play, where the path names none: goLine().
//
// On the disc and in Klein's disc it is the shortest closed line near the middle that keeps clear of the cusps; in the
// half-plane one that runs straight up, or that comes upright soonest (play-line.js); on the band the band's middle; on
// the plane the shortest translation; on the sphere the turn about the highest point. The line is looked for in what was
// made with the build first (play-cache-data.js) and in what was kept since (prewarmPlay makes it while the page rests).

import { isHalfPlane } from './plan-pattern.js';
import { sheetOf } from './sphere-chart.js';
import { liesLevel } from './chart-kinds.js';
import { frameOfLine, repeatOf, uprightLine, UPRIGHT } from './play-line.js';
import { PLAY_CACHE } from './play-cache-data.js';
import { rot, inv, mul, frameAt, slideOn, ORIGIN } from './hyp.js';
import { tilesWithin } from './tile-walk.js';
import { cusped, funnelAt, funnelled, standsMid, lineUnder } from './tree.js';
import { tileHere } from './tile-locate.js';
import { cuspDepth, deepestCusp, depthIn, CUSP_DEPTH_MAX_UHP, funnelDepth, FUNNEL_DEPTH_MAX, CUSP_DEPTH_MAX, encode } from './model.js';
import { scene } from './pattern.js';
import { bandPlayLine } from './band-line.js';
import { linesOf, cuspReach } from './weave.js';
import { marked, isPort } from './marks.js';
import { rosetteOfKey } from './euclid-rosette.js';
import { snapGeoPose, stepAndSettleProbe, restoreGeoPose } from './play-cusp.js';
import { playCacheKey, playViewSig, tiltOf, turnOf } from './play-view.js';
import { reversed } from './play-keep.js';
import { linesAbout } from './play-weave.js';

/** The way that is up on the screen, at the middle of the half-plane whose upright stands at `angle`. */
export const upOf = (angle) => [Math.sin(angle), Math.cos(angle), 0];

/**
 * Find the shortest exact vertical periodic length L along the UHP upright ray through ORIGIN
 * (for kaleidoscopes like *642, *238, *237, *245, *22222 and symmetric surfaces like 3333, 2f*).
 */
export function verticalPeriodAtOrigin(model, angle) {
  if (!model || model.kind !== 'H' || !model.geo || model.st.elementary) return 0;
  const len = uprightRepeat(model, angle);
  if (!(len < 5.5)) return 0;
  return (cusped(model.st) || funnelled(model.st)) && !staysShallow(model, frameAt(ORIGIN, upOf(angle)), len) ? 0 : len;
}

/** The least slide along that ray that lays the pattern on itself, as the tiles near the middle tell it; Infinity: none. */
function uprightRepeat(model, angle) {
  const R = rot(-angle), Ri = rot(angle), M0i = inv(model.st.view);
  let best = Infinity;
  const take = (L) => { if (L > 0.05 && L < best) best = L; };
  const flips = [];
  for (const t of tilesWithin(model.geo, 6.0)) {
    if (t.y !== model.st.root || t.par !== 0) continue;
    const U = mul(R, mul(mul(t.M, M0i), Ri));
    if (Math.abs(U[2]) > 1e-4 || Math.abs(U[3]) > 1e-4) continue;
    if (U[0] > 0.999 && U[4] > 1.001) take(Math.abs(Math.asinh(U[5])));
    else if (U[0] < -0.999 && U[4] > 1.001) take(2 * Math.abs(Math.asinh(U[5])));                  // (a glide along it, twice)
    else if (U[0] < -0.999 && U[4] < -0.999) flips.push(Math.asinh(U[5]));                         // (a half turn about a point of it: two of them make a slide)
  }
  for (let i = 0; i < flips.length; i++) {
    for (let j = i + 1; j < flips.length; j++) take(Math.abs(flips[i] - flips[j]));
  }
  return best;
}

/** Does a slide `len` long along F keep out of the pointed ends and the funnels? It is made on the surface itself, and taken back. */
function staysShallow(model, F, len) {
  const steps = 8, S = slideOn(F, inv(F), len / steps), snap = snapGeoPose(model);
  try {
    for (let k = 0; k < steps; k++) {
      stepAndSettleProbe(model, S);
      if (!model.st.view.every(Number.isFinite) || cuspDepth(model) > CUSP_DEPTH_MAX_UHP - 0.1 || funnelDepth(model) > FUNNEL_DEPTH_MAX - 0.1) return false;
    }
    return true;
  } finally {
    restoreGeoPose(model, snap);
  }
}

/** Cusp-safe UHP fallback line when ORIGIN sits deep inside a cusp with no nearby closed geodesic. */
export function uhpHighCuspLine(m) {
  if (!m || m.kind !== 'H' || !m.geo || m.st.elementary || !cusped(m.st)) return null;
  const t = tileHere(m.geo);
  if (!t) return null;
  const X = deepestCusp(m.geo, t);
  if (!X || !(depthIn(X) > CUSP_DEPTH_MAX - 0.5)) return null;
  const r = Math.hypot(X[0], X[1]);
  if (!(r > 1e-12)) return null;
  const F = frameAt(ORIGIN, [X[0] / r, X[1] / r, 0]);
  return { F, Fi: inv(F), len: 0 };
}

/** Round the funnel that the middle is in: along its waist, however that lies, the middle keeps its distance from it, and may go on for as long as one likes. null: it is in none. */
export function roundFunnel({ st, geo }) {
  const f = funnelAt(geo);
  return f && { ...frameOfLine(f.n), len: st.cuts[f.t ? st.pants[f.t.y][f.i].c : 1].len };
}

/** The angle after which a rosette stands as it stood. */
export function rosetteLap(m) {
  const ro = rosetteOfKey(m.st.rosette);
  return (2 * Math.PI) / (ro ? ro.n : 1);
}

/** A map of the sphere that covers the plane (Peirce's, Lee's, Mercator's) slides on as a sheet, to the left, by its own period; null where the picture is no such map. */
const lineOfMap = (m, chart) => (m.kind === 'S' && sheetOf(chart) ? { t: [-1, 0], len: sheetOf(chart).play, pan: true } : null);

/** In the half-plane: straight up through the middle, where the pattern repeats that way. */
function lineUp(m, angle) {
  // High in the pointed end even the closest closed line can be several units
  // sideways. Come back down the cusp first, then look for the upright circuit.
  const descent = cusped(m.st) && cuspDepth(m) > CUSP_DEPTH_MAX ? uhpHighCuspLine(m) : null;
  if (descent) return descent;
  const len = verticalPeriodAtOrigin(m, angle);
  if (!(len > 0)) return null;
  const F = frameAt(ORIGIN, upOf(angle));
  return { F, Fi: inv(F), len };
}

/** The closed line that the middle stands on, of a surface that opens there (tree.js, standsMid). */
function lineOfMiddle(m) {
  const on = standsMid(m.st, m.st.home) ? lineUnder(m.geo) : null;
  return on && { ...frameOfLine(on.n), len: on.len };
}

/** Disc & Klein: shortest cusp-safe closed geodesic nearest the middle (fallback within UPRIGHT.DEEP). */
function shortestNear(m, W) {
  const reach = cuspReach(m, W);
  const before = (a, b) => !b || a.len < b.len - 1e-6 || (a.len < b.len + 1e-6 && a.off < b.off);
  let best = null, bestAny = null;
  for (const l of linesAbout(m, W)) {
    const line = { len: repeatOf(W.classes[l.k]), off: Math.abs(l.n[2]), n: l.n };
    if (before(line, bestAny)) bestAny = line;
    if (!(reach[l.k] > UPRIGHT.DEEP) && before(line, best)) best = line;
  }
  best = best || bestAny;
  return best && { ...frameOfLine(best.n), len: best.len };
}

function cloneCachedPlayLine(c) {
  if (!c) return null;
  if (c.pan) return { t: c.t.slice(), len: c.len, pan: true };
  if (c.axis) return { axis: c.axis.slice(), len: c.len };
  if (c.spin) return { spin: true, len: c.len };
  if (c.t) return { t: c.t.slice(), len: c.len };
  if (c.F) return { F: c.F.slice(), Fi: inv(c.F), len: c.len };
  return null;
}

export function createOwnLine({ deps, weaves }) {
  const { weaveNow, widerWeave } = weaves;
  const prewarmCache = new Map();

  function lookupCachedLine(m, chartKey, uhpAngle, vSig) {
    if (!m || m.kind === 'B') return null;
    const map = lineOfMap(m, chartKey);
    if (map) return map;
    const axis = m.kind === 'H' && isHalfPlane(chartKey) && deps.getCatalogLine?.();
    if (axis) return cloneCachedPlayLine(axis);
    const ck = playCacheKey(m, chartKey, uhpAngle);
    if (ck && prewarmCache.has(ck)) return cloneCachedPlayLine(prewarmCache.get(ck));
    if (liesLevel(chartKey)) return null;                                   // (the lines made with the build are the disc's and the half-plane's)
    const staticEntry = PLAY_CACHE[encode(m)];
    if (staticEntry && staticEntry.v === vSig) {
      if (m.kind === 'H') {
        const sub = isHalfPlane(chartKey) ? staticEntry.uhp : staticEntry.disc;
        if (sub && (!isHalfPlane(chartKey) || Math.abs((sub.ang || 0) - uhpAngle) < 1e-6)) {
          return cloneCachedPlayLine(sub);
        }
      } else if (m.kind === 'E' && staticEntry.plane) {
        return cloneCachedPlayLine(staticEntry.plane);
      } else if (m.kind === 'S' && staticEntry.globe) {
        return cloneCachedPlayLine(staticEntry.globe);
      }
    }
    return null;
  }

  function storeWarmLine(ck, out) {
    if (!ck || !out) return;
    if (prewarmCache.size >= 32 && !prewarmCache.has(ck)) {
      const oldest = prewarmCache.keys().next().value;
      if (oldest !== undefined) prewarmCache.delete(oldest);
    }
    prewarmCache.set(ck, cloneCachedPlayLine(out));
  }

  const chartKeyFor = (m) => (m.kind === 'S' ? deps.getSphereChart() : m.kind === 'E' ? 'plane' : deps.page.view.chartKind);

  /** The sphere turns about its point of the highest order, of equals the one that is furthest up or down. */
  function lineOfSphere(m) {
    let top = null;
    for (const c of scene(m, 2).cones) {
      if (isPort(c)) continue;
      const n = deps.orderAt(c.f);
      if (!marked(n)) continue;
      if (!top || n > top.n || (n === top.n && Math.abs(c.p[1]) > Math.abs(top.p[1]) + 1e-9)) top = { n, p: c.p };
    }
    const a = top ? top.p : [0, 1, 0], sg = a[1] > 0 ? -1 : 1;
    return { axis: [sg * a[0], sg * a[1], sg * a[2]], len: (2 * Math.PI) / (top ? top.n : 1) };
  }

  /** The plane slides along its shortest translation, to the left; a rosette turns about its point. */
  function lineOfPlane(m) {
    if (deps.isRosette(m)) return { spin: true, len: rosetteLap(m) };
    const W = weaveNow(m);
    if (!W) return null;
    let k0 = 0;
    W.classes.forEach((c, k) => { if (c.len < W.classes[k0].len - 1e-9) k0 = k; });
    const l = linesOf(m, W, null, 4).find((q) => q.k === k0);
    if (!l) return null;
    const s = l.t[0] > 1e-9 || (Math.abs(l.t[0]) <= 1e-9 && l.t[1] < 0) ? -1 : 1;
    const h = Math.hypot(l.t[0], l.t[1]) || 1;
    return { t: [(s * l.t[0]) / h, (s * l.t[1]) / h], len: W.classes[k0].len };
  }

  function goLine(opts = null) {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return null;
    const chart = chartKeyFor(m), uhpAngle = tiltOf(deps), ck = playCacheKey(m, chart, uhpAngle);
    if (!(opts && opts.uncached)) {
      const hit = lookupCachedLine(m, chart, uhpAngle, playViewSig(m));
      if (hit) return hit;
    }
    const keep = (line) => { storeWarmLine(ck, line); return line; };
    if (m.kind === 'S') return keep(lineOfMap(m, chart) || lineOfSphere(m));
    if (m.kind === 'E') return keep(lineOfPlane(m));
    // (on the band the sheet slides along the strip: by the line the picture stands on, whose repeat is the picture's)
    if (liesLevel(chart)) { const line = bandPlayLine(m); return keep(Math.cos(turnOf(deps)) < 0 ? { ...reversed(line.F, line.Fi), len: line.len } : line); }
    const near = (isHalfPlane(chart) && lineUp(m, uhpAngle)) || lineOfMiddle(m);
    if (near) return keep(near);
    const W = weaveNow(m);
    if (!W) return null;
    if (!isHalfPlane(chart)) return keep(shortestNear(m, W));
    const pick = uprightLine(m, W, scene(m, 3.6, { cache: false }).tiles || [], upOf(uhpAngle), widerWeave);
    return pick ? keep({ F: pick.F, Fi: inv(pick.F), len: pick.len }) : uhpHighCuspLine(m);
  }

  function hasWarmLine() {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B') return true;
    return !!lookupCachedLine(m, chartKeyFor(m), tiltOf(deps), playViewSig(m));
  }

  function prewarmPlay() {
    const m = deps.page.view.m;
    if (!m || m.kind === 'B' || hasWarmLine()) return false;
    return !!goLine();
  }

  return { goLine, hasWarmLine, prewarmPlay };
}
