// chart.js — Poincaré disc, upper half-plane, Beltrami-Klein disc and band projections, and their exact motions; and the
// radial views (radial-chart.js): the equidistant, the log-radial, the equal-area and the soft disc; and the geodesic strip
// (strip-chart.js), which goes with those: wherever a view has two scales at a place, it is one of them (RADIAL_ID). So does
// the ring (ring-chart.js), the band wound round: it has one scale at a place, and a rule of its own for where that lies.
// Pure ES module with no DOM dependencies.
//
// THE BAND (his note of Sat 12 Dec 2026, 22:03, at `of`: "maybe add some extra interesting views for weird surfaces like
// OF ... Maybe there is a surface uniquely suited for OF, symmetry"). The half-plane through a logarithm: the plane laid
// conformally on an endless strip whose middle line is a geodesic. A point stands at x, how far along that line the foot
// of its perpendicular is, and at y = atan(sinh d), d how far it is above the line; the strip is pi across. So a slide
// along the line slides the whole sheet, and a surface with a funnel, its waist on the middle line, is a frieze: the going
// round the funnel is the picture's period, the funnel's empty side above and the pattern below (band-line.js has which
// line it is on every surface). In the coordinates of the picture the line is the x axis: it has no angle of its own, as
// the half-plane has (uhpAngle); a picture that is to be seen on the band is turned so that its line lies level.

import { mul, rot, ty, fromDisc, toDisc, uhpTranslate, bandPoint } from './hyp.js';
import { makeModel, sigOf, sigText } from './model.js';
import { areaOfState } from './tree.js';
import { scene } from './pattern.js';
import {
  deepIdeal, deepProjectInto, deepUnproject, deepPixelScale, deepViewRadius, deepCornerRadius, deepMarkAngle,
} from './hyp-deep-zoom.js';
import {
  RADIAL_CHARTS, goesByLine, isRadialChart, radialIndex, radialParam, radialNorm, radialR, radialRho, radialDr, radialAcross, radialEnds, radialRoom,
} from './radial-chart.js';
import { STRIP_ZOOM_MIN, isStripChart, isStripGeom, stripAt, stripGeom, stripOfPx, stripPoint, stripSeen, stripToPx } from './strip-chart.js';
import { alongRing, isRingChart, isRingGeom, ringGeom, ringOfPx, ringRun, ringScaleAt, ringToPx, ringTurn, waysOf } from './ring-chart.js';
import { chartNamed, clampZoom, farCorner, insidePoly, ZOOM_MIN, ZOOM_MAX } from './chart-common.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';
import { isOfTubes, straightRim } from './chart-kinds.js';

const HALF_PI = Math.PI / 2;
export const CHARTS = ['disc', 'uhp', 'klein', 'band'];
/**
 * The charts the page offers for a hyperbolic surface, in the order its key steps through them. The half-plane is not
 * one of them since Thu 17 Dec 2026: his note of 16:34, "I think maybe I don't need the half-plane, just keep the band
 * view; it's nicer". It is still a chart: a link that names it opens it, and while it is the one in front the list
 * has it, so that the view on the page stands in its own list; chosen away from, it is not offered again.
 */
export const CHARTS_OFFERED = ['disc', 'log', 'band'];
/**
 * The charts that the long list, which the views' key shows as it is held, has after those (view-list.js): Klein's disc
 * and the other radial views, his notes of Sat 19 Dec 2026 and Sun 20 Dec 2026, 11:24 ("the log radial disc should replace
 * the Klein disc, and the Klein disc should go into the advanced menu"). The short list has one while it is in front. They
 * are not among CHARTS: the sweeps, the canaries and the night's lab go through that list, print by print.
 */
export const CHARTS_MORE = ['klein', ...RADIAL_CHARTS.filter((c) => c !== 'log')];
/** Is this the name of a chart of the hyperbolic plane: one of CHARTS, a radial view, the geodesic strip or the ring? (A flat strip's ring has that name too.) */
export const isHypChart = (chart) => CHARTS.includes(chart) || isRadialChart(chart) || isOfTubes(chart);
/** Is all of the surface what flares out from one closed line, with no body beside it: ff, f×, f∗, 22f? */
export const isAllFunnel = (model) => model?.kind === 'H' && !!model.st && areaOfState(model.st) < 1e-9;
/** The views that are made for those alone (chart-kinds.js, isOfTubes), in the order the short list has them. */
const TUBE_CHARTS = ['geodesic', 'ring'];
/**
 * Has the surface this view? All of them have all but two: the geodesic strip is made for those that are all funnel (his comment of Mon 28 Dec 2026, 12:38: "a specialized view for this kind of surface"), and so is the ring (his note of Mon 14 Dec
 * 2026, 15:52: "it could make sense for FX, FF, and F*, the siblings"). On one with a body the line that either lies along would be one of many, the body beside it is pressed to threads, and only a tube's copies stand in a row that can go round.
 */
export const hasHypChart = (chart, model) => !isOfTubes(chart) || isAllFunnel(model);
/**
 * The chart a hyperbolic surface opens in, where nothing else is asked: Poincaré's disc; the band where all of the surface
 * goes round one closed line. His note of Mon 14 Dec 2026, 15:51, at ×f: "a best view would be a conformal [band] … wire
 * it up where it's default for appropriate OrbiFolds, like the XF". A tube (ff), a Möbius strip (f×), a tube that a mirror
 * cuts along its waist (f∗), and a funnel closed by two half turns (22f) have no body, only what flares out from that line:
 * their patterns are the friezes of this plane, and the band lays each out as the strip that it is. What has a body shows
 * it beside the line alone, small at the band's edge, and opens in the disc.
 */
export const defaultHypChart = (model) => (isAllFunnel(model) ? 'band' : 'disc');
/** The charts that the page offers for this surface: the three, and after them the two that are made for a tube where it is one. */
export const chartsOffered = (model) => (isAllFunnel(model) ? [...CHARTS_OFFERED, ...TUBE_CHARTS] : CHARTS_OFFERED);
/** The list for a surface whose chart in front is `now`: the charts offered, and the one in front where it is another. */
export const chartsListed = (now, model = null) => { const list = chartsOffered(model); return isHypChart(now) && !list.includes(now) ? [...list, now] : list; };
export const CHART_NAMES = {
  disc: 'Poincaré disc',
  uhp: 'Upper half-plane',
  klein: 'Klein disc',
  band: 'Band',
  equi: 'Equidistant disc',
  log: 'Log-radial disc',
  area: 'Equal-area disc',
  soft: 'Soft disc',
  geodesic: 'Geodesic strip',
  ring: 'Conformal ring',
};
export { isRadialChart, uhpTranslate, bandPoint, ZOOM_MIN, ZOOM_MAX, clampZoom };

/** UHP minimum zoom = 1 keeps the real-axis boundary at the viewport floor (avoids blank region below the rim). */
export const UHP_ZOOM_MIN = 1;
/** (the band's too: at 1 its two edges are the picture's head and foot, and under 1 the ground would show beyond them) */
export const chartZoomMin = (chart) => (isStripChart(chart) ? STRIP_ZOOM_MIN : straightRim(normChart(chart)) ? UHP_ZOOM_MIN : ZOOM_MIN);
/**
 * The most a chart is zoomed. Poincaré's disc, Klein's, the half-plane and the band go on without end (past 16 the deep
 * camera takes over, hyp-deep-zoom.js, which knows those four); a radial view ends at 8, as a flat and a round one do, and so do the
 * geodesic strip and the ring, where a tube has nothing smaller to show.
 */
export const chartZoomMax = (chart) => (isRadialChart(chart) || isOfTubes(chart) ? ZOOM_MAX : Infinity);

/**
 * Next UHP chart zoom so an optical zoom anchored at screen height `y` dilates screen pixels uniformly by `factor`
 * around `(x, y)` while keeping `y0 = y0Base + SBase * (zoom - 1)`:
 *   y0(z2) - y = factor * (y0(z1) - y)  =>  z2 = 1 + (z1 - 1) * factor + (factor - 1) * (y0Base - y) / SBase.
 */
export function uhpAnchorZoom(G, zoom, factor, y) {
  if (!G || !(G.SBase > 0) || !Number.isFinite(zoom) || !Number.isFinite(factor) || !(factor > 0) || !Number.isFinite(y)) {
    return zoom * factor;
  }
  if (!(G.y0 - y > 1e-3)) return zoom * factor;
  return 1 + (zoom - 1) * factor + (factor - 1) * ((G.y0Base - y) / G.SBase);
}

/** One of CHARTS for a chart's name or number; the disc for anything else. */
export const normChart = (chart) => (chart === 'uhp' || chart === UHP_ID ? 'uhp' : chart === 'klein' || chart === KLEIN_ID ? 'klein' : chart === 'band' || chart === BAND_ID ? 'band' : isRadialChart(chart) || isOfTubes(chart) ? chart : 'disc');

/** The hyperbolic chart that `chart=` names in URL search/hash text, or `none` where it names none. */
export const chartOf = (text, none = 'disc') => chartNamed(text, (v) => isHypChart(v) && v) || none;

/**
 * Exact Borel subgroup motion S = R_{-theta} T_beta ty(ln lambda) R_theta carrying fromUV to toUV
 * in the upper half-plane chart tilted by uhpAngle, plus its 1-parameter subgroup interpolation part(frac).
 */
export function uhpBorelMotion(uhpAngle, fromUV, toUV) {
  if (!fromUV || !toUV) return null;
  const u1 = fromUV[0], v1 = fromUV[1], u2 = toUV[0], v2 = toUV[1];
  if (!Number.isFinite(uhpAngle) || !Number.isFinite(u1) || !Number.isFinite(v1) || !Number.isFinite(u2) || !Number.isFinite(v2)) return null;
  if (!(v1 > 0) || !(v2 > 0)) return null;
  const lam = v2 / v1;
  const logLam = Math.log(lam);
  const beta = u2 - lam * u1;
  if (!Number.isFinite(logLam) || !Number.isFinite(beta)) return null;
  const R = rot(uhpAngle);
  const Ri = rot(-uhpAngle);
  const at = (ll, b) => mul(Ri, mul(mul(uhpTranslate(b), ty(ll)), R));
  const S = at(logLam, beta);
  const fullExp = Math.abs(logLam) < 1e-8 ? 0 : Math.exp(logLam) - 1;
  const part = (frac) => {
    const f = Number.isFinite(frac) ? frac : 0;
    const llf = logLam * f;
    const b = Math.abs(logLam) < 1e-8 ? beta * f : (beta * (Math.exp(llf) - 1)) / fullExp;
    return at(llf, b);
  };
  return { S, beta, logLam, part };
}

/**
 * A step of a drag on the band: the motion S that takes the point drawn at from = [x, y] to to = [x, y] (the strip's own
 * measure: pi across, y up from the middle line), and that leaves the picture upright.
 *
 * Upright: the picture stands by a line, the one the band was opened on, and the perpendicular to that line through the
 * middle of the picture is the picture's upright middle. `depth` is how far the middle now stands above the line (0: the
 * line is the strip's own middle line; a minus: below it). There is one upright picture for every point of the plane in
 * the middle, so how the picture stands depends on where it is and not on the way it came there ("the picture is never
 * left turned", his asks of Tue 1 Dec 2026), and a slide along the line takes upright pictures to upright ones. With the
 * line in the middle a drag along the strip slides the whole sheet.
 *
 * { S, depth: how far above the line the middle then is, along: how far the picture went along the line, part(f): the part
 * f of it, depthAt(f) }, or null.
 */
export function bandMotion(depth, from, to) {
  if (!from || !to) return null;
  const x1 = from[0], y1 = from[1], x2 = to[0], y2 = to[1];
  if (![depth, x1, y1, x2, y2].every(Number.isFinite) || !(Math.cos(y1) > 1e-3) || !(Math.cos(y2) > 1e-3) || Math.abs(y1) > 1.5708 || Math.abs(y2) > 1.5708) return null;
  const p = bandPoint(x1, y1), q = bandPoint(x2, y2);
  const c0 = Math.cosh(depth), s0 = Math.sinh(depth);
  // (how far the point is above the line, and where along it; the line lies `depth` under the middle)
  const high = p[1] * c0 + p[2] * s0, wide = Math.sqrt(1 + q[0] * q[0]);
  const next = Math.asinh(high / wide) - Math.asinh(q[1] / wide);
  const c1 = Math.cosh(next), s1 = Math.sinh(next);
  const along = Math.atanh(q[0] / (q[2] * c1 + q[1] * s1)) - Math.atanh(p[0] / (p[2] * c0 + p[1] * s0));
  if (!Number.isFinite(next) || !Number.isFinite(along)) return null;
  const at = (d, t) => mul(ty(depth - d), alongLine(depth, t));
  return { S: at(next, along), depth: next, along, part: (f) => at(depth + f * (next - depth), f * along), depthAt: (f) => depth + f * (next - depth) };
}
/** The slide by t along the line that lies `depth` under the middle, level there: closed form, so that a line far below, where t is small, keeps its digits. */
function alongLine(depth, t) {
  const c = Math.cosh(depth), s = Math.sinh(depth), sh = Math.sinh(t), h = Math.sinh(t / 2), ch1 = 2 * h * h;
  // (e = (1, 0, 0) along the line, F = (0, -s, c) its point under the middle: the two span the plane the slide acts in)
  return [1 + ch1, sh * s, sh * c, -s * sh, 1 - s * s * ch1, -s * c * ch1, c * sh, c * s * ch1, 1 + c * c * ch1];
}
/**
 * A line of the plane as the band draws it, or a curve beside it: the places [x, y] in CSS px, from one end to the other,
 * of the points at the distance `far` from the line with the unit normal n, on the side the normal shows (0: the line). As
 * many as it takes to lie within a tenth of a pixel of the curve where it is in the picture. (On the disc and in the
 * half-plane a line is a circle; here it is one through a logarithm, and has no name a canvas knows.)
 */
export function bandCurve(G, n, far = 0, pad = 60) {
  const h = Math.hypot(n[0], n[1]), ch = Math.cosh(far), sh = Math.sinh(far);
  const a0 = (ch * n[2] * n[0]) / h, a1 = (ch * n[2] * n[1]) / h, v0 = (ch * n[1]) / h, v1 = (-ch * n[0]) / h;
  const at = (u) => {                                                // (u from -pi/2 to pi/2 runs the whole curve, its two ends on the rim)
    const s = Math.sin(u), w = Math.max(1e-15, Math.cos(u)), p0 = a0 + v0 * s + sh * w * n[0], p1 = a1 + v1 * s + sh * w * n[1];
    const bx = Math.asinh(p0 / Math.max(1e-9, Math.hypot(w, p1))), by = Math.atan2(p1, w);
    return G.upright ? [G.cx - G.S * by, G.cy - G.S * bx] : [G.cx + G.S * bx, G.cy - G.S * by];
  };
  const out = [], N = 16, gone = (a, b) => (a[0] < -pad && b[0] < -pad) || (a[0] > G.W + pad && b[0] > G.W + pad) || (a[1] < -pad && b[1] < -pad) || (a[1] > G.H + pad && b[1] > G.H + pad);
  const part = (ua, a, ub, b, deep) => {
    const um = (ua + ub) / 2, m = at(um), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    const off = l > 1e-9 ? Math.abs((m[0] - a[0]) * dy - (m[1] - a[1]) * dx) / l : Math.hypot(m[0] - a[0], m[1] - a[1]);
    if (deep > 0 && (off > 0.1 || Math.hypot(m[0] - (a[0] + b[0]) / 2, m[1] - (a[1] + b[1]) / 2) > 0.3 * l + 0.1) && !(deep < 6 && gone(a, m) && gone(m, b))) {
      part(ua, a, um, m, deep - 1);
      part(um, m, ub, b, deep - 1);
    } else out.push(b);
  };
  let ua = -HALF_PI, a = at(ua);
  out.push(a);
  for (let i = 1; i <= N; i++) { const ub = -HALF_PI + (Math.PI * i) / N, b = at(ub); part(ua, a, ub, b, 7); ua = ub; a = b; }
  return out;
}
/** All of the band's picture on the far side of the line with the normal n (where its normal does not point), as the places of its outline, CSS px. */
export function bandBeyond(G, n) {
  const curve = bandCurve(G, n), e2 = curve[curve.length - 1], e1 = curve[0], near = (a, b) => Math.abs(a - b) < 0.01;
  let round, corners;
  if (G.upright) {
    const left = G.xLeft, right = G.xRight, T = Math.min(-80, e1[1], e2[1]) - 1, B = Math.max(G.H + 80, e1[1], e2[1]) + 1;
    round = (p) => (near(p[0], left) ? 3 + (B - p[1]) / (B - T) : near(p[0], right) ? 1 + (p[1] - T) / (B - T) : p[1] < G.cy ? (p[0] - left) / (right - left) : 2 + (right - p[0]) / (right - left));
    corners = [[left, T], [right, T], [right, B], [left, B]];
  } else {
    const top = G.yTop, foot = G.y0, L = Math.min(-80, e1[0], e2[0]) - 1, R = Math.max(G.W + 80, e1[0], e2[0]) + 1;
    // (once round the edge of the strip, from its upper left corner with the clock: where is a place of it?)
    round = (p) => (near(p[1], top) ? (p[0] - L) / (R - L) : near(p[1], foot) ? 2 + (R - p[0]) / (R - L) : p[0] > G.cx ? 1 + (p[1] - top) / (foot - top) : 3 + (foot - p[1]) / (foot - top));
    corners = [[L, top], [R, top], [R, foot], [L, foot]];
  }
  const from = round(e2), to = round(e1), walk = [];
  for (let k = Math.ceil(from + 1e-9), end = to > from ? to : to + 4; k < end; k++) walk.push(corners[k % 4]);
  const back = [];
  for (let k = Math.floor(from - 1e-9), end = to < from ? to : to - 4; k > end; k--) back.push(corners[((k % 4) + 4) % 4]);
  const h = Math.hypot(n[0], n[1]), c = Math.cosh(0.02), s = Math.sinh(0.02);
  const p = project(G, [(c * n[2] * n[0]) / h - s * n[0], (c * n[2] * n[1]) / h - s * n[1], c * h - s * n[2]]);
  const one = curve.concat(walk);
  return insidePoly(one, p[0], p[1]) ? one : curve.concat(back);
}
/** How many CSS px the plane's unit has on the line with the normal n where it has the most of them in the band's picture; 0 where the line does not come into it. */
export function bandLineScale(G, n, padPx = 20) {
  const X = ((G.upright ? G.H : G.W) / 2 + padPx) / G.S, high = (x) => (n[2] * Math.cosh(x) - n[0] * Math.sinh(x)) / n[1];   // (the sine of y over x)
  if (Math.abs(n[1]) < 1e-9) return Math.abs(Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, n[2] / n[0])))) <= X ? G.S : 0;
  const t = Math.abs(n[1]) < 1 ? n[2] / n[0] : n[0] / n[2], xc = Math.abs(t) < 1 ? Math.atanh(t) : Infinity;
  const least = xc >= -X && xc <= X ? Math.abs(high(xc)) : Math.min(Math.abs(high(-X)), Math.abs(high(X)));
  return least < 1 ? G.S * Math.sqrt(1 - least * least) : 0;
}
/** The band's place [x, y] of a point of the plane. */
export const toBand = (p) => [Math.asinh(p[0] / Math.sqrt(1 + p[1] * p[1])), Math.atan(p[1])];

const uhpAngleCache = new Map();

/**
 * Default upper half-plane rotation angle for a model: places the nearest cusp (or ideal corner) at infinity
 * in its default state when one lies within X[2] < 12, or returns 0 otherwise.
 */
export function defaultUhpAngle(m) {
  if (!m || m.kind !== 'H') return 0;
  const hasInf = (m.st && m.st.orders && m.st.orders.includes(Infinity)) ||
    (m.st && m.st.corners && m.st.corners.includes(Infinity));
  if (!hasInf) return 0;
  const key = sigText(m);
  if (uhpAngleCache.has(key)) return uhpAngleCache.get(key);
  const sc0 = scene(makeModel(sigOf(m)), 3.5);
  const ideal = (sc0.ideal || []).concat(sc0.tips || []);
  let X0 = null;
  if (ideal.length) {
    let minZ = Infinity;
    for (let i = 0; i < ideal.length; i++) {
      if (ideal[i].X[2] < minZ) minZ = ideal[i].X[2];
    }
    const tol = 1e-6 * (1 + minZ);
    let bestDiff = Infinity;
    let bestAng = Infinity;
    for (let i = 0; i < ideal.length; i++) {
      const cand = ideal[i];
      if (cand.X[2] > minZ + tol) continue;
      const ang = Math.atan2(cand.X[1], cand.X[0]);
      const diff = Math.abs(ang - Math.PI / 2);
      if (diff < bestDiff - 1e-12 || (Math.abs(diff - bestDiff) <= 1e-12 && ang < bestAng)) {
        X0 = cand;
        bestDiff = diff;
        bestAng = ang;
      }
    }
  }
  const angle = X0 && X0.X[2] < 12 ? Math.PI / 2 - Math.atan2(X0.X[1], X0.X[0]) : 0;
  uhpAngleCache.set(key, angle);
  return angle;
}

/**
 * Screen geometry and projection parameters for a chart on a W x H CSS-pixel canvas.
 */
export function chartGeom(chart, W, H, uhpAngle = 0, zoom = 1, fitW = W, panX = 0, panY = 0, deep = null) {
  const c = normChart(chart);
  // (of the two ways that a picture stands aside the strip has one, off its line: disc.js, shiftedTo)
  if (isStripChart(c)) return stripGeom(W, H, clampZoom(zoom), H > W ? panX || 0 : panY || 0);
  if (isRingChart(c)) return ringGeom(W, H, clampZoom(zoom), Number.isFinite(fitW) && fitW > 0 ? fitW : W, panX || 0, panY || 0);
  const rk = radialIndex(c);
  const chartId = c === 'uhp' ? UHP_ID : c === 'klein' ? KLEIN_ID : c === 'band' ? BAND_ID : rk >= 0 ? RADIAL_ID : DISC_ID;
  const fw = !straightRim(c) && Number.isFinite(fitW) && fitW > 0 ? fitW : W;
  const cx = fw / 2 + (!straightRim(c) && Number.isFinite(panX) ? panX : 0);
  const cy = H / 2 + (!straightRim(c) && Number.isFinite(panY) ? panY : 0);
  const zm = clampZoom(zoom);
  const RpxBase = Math.max(10, (0.94 * Math.min(fw, H)) / 2);
  const Rpx = deep ? Math.min(1e300, RpxBase * Math.exp(Math.min(690, deep.logZ))) : RpxBase * zm;
  // (the half-plane's rim is at the foot of the picture itself. His note of Fri 11 Dec 2026, 16:40, on 3333:
  // "right now there is a black strip at the bottom. I think the position can be changed so that I don't have
  // this strip". Until then the rim's line stood 10 to 14 px above the foot, and under it the plane has nothing.
  // The scale is as it was: what a unit takes is reckoned from where the rim stood, so nothing changes size.)
  const y0Base = H;
  const SBase = Math.max(10, 0.38 * Math.min(W, H - Math.max(10, Math.min(14, Math.round(H * 0.03))) - 8));
  if (c === 'band') {
    // (the strip fills the shorter side at zoom 1: nothing of the ground shows beyond its two edges, the same note.
    // On landscape/square (W >= H) it lies level across H; on portrait (H > W) it turns 90 deg CCW upright along H
    // with finite width [-pi/2, pi/2] across W. cosA=0, sinA=1 keep toUhp mapping the strip's +bx end to UHP infinity.)
    const upright = H > W;
    const base = Math.max(10, upright ? W : H) / Math.PI, Sb = base * zm, halfW = (Sb * Math.PI) / 2;
    return {
      chart: c, chartId, W, H, cx, cy, Rpx, RpxBase, upright,
      y0: upright ? H : cy + halfW, yTop: upright ? 0 : cy - halfW,
      xLeft: upright ? cx - halfW : 0, xRight: upright ? cx + halfW : W,
      y0Base, S: Sb, SBase: base, uhpAngle: HALF_PI, cosA: 0, sinA: 1, originScale: deep ? deep.scalePx : Sb, zoom: zm,
      ...(deep ? { deep } : null),
    };
  }
  const cyUhp = y0Base - SBase;
  const S = SBase * zm;
  const y0 = Math.max(y0Base, cyUhp + S);
  const cosA = Math.cos(uhpAngle);
  const sinA = Math.sin(uhpAngle);
  if (rk >= 0) {
    // (a radial view: which of the four, its number as it stands, and 1 over its measure at the rim; the middle's
    //  scale is the rim's radius times f'(0). The deep camera does not know these charts: their zoom ends at 8.)
    const ra = radialParam(c);
    return {
      chart: c, chartId, W, H, cx, cy, Rpx, RpxBase, y0, y0Base, S, SBase, uhpAngle, cosA, sinA,
      originScale: Rpx * radialDr(rk, ra, 0), zoom: zm, rk, ra, rn: radialNorm(rk, ra),
    };
  }
  const originScale = deep ? deep.scalePx : (c === 'uhp' ? S : c === 'klein' ? Rpx : Rpx / 2);
  return {
    chart: c, chartId, W, H, cx, cy, Rpx, RpxBase, y0, y0Base, S, SBase, uhpAngle, cosA, sinA, originScale, zoom: zm,
    ...(deep ? { deep } : null),
  };
}

/** The most rho a radial view's hand reaches: the soft disc's rim is the plane's infinity, where nothing can be held. */
const RADIAL_RHO_HELD = 7.6;
/** The largest radius a point of a radial view is drawn at, in the rim's radii (beyond the rim it is clipped anyway). */
const RADIAL_R_MOST = 64;
/** How far from the middle a radial view shows the plane: its reach, or where the soft disc's hand ends. (The strip goes on: as far as its pane does; and the ring as far as half a round.) */
export const radialSeen = (G) => (goesByLine(G) ? cornerRadius(G) : radialEnds(G.rk) ? G.ra : RADIAL_RHO_HELD);

/**
 * chartGeom laid where a painter lays its picture: a centre (cx, cy) or a radius handed in stands in for the chart's own
 * (undefined keeps it; the strip has no radius to be handed). The turn is taken as given (undefined is 0); a chart or a zoom that is not one is the disc and 1,
 * as chartGeom reads them. The folding pass (domain-gl.js) and chain-gl.js lay their pictures by it: until Mon 14 Dec
 * 2026 each had a resolveChartGeom of its own, giving the same numbers to what each of them is handed.
 */
export function chartGeomAt(chart, W, H, uhpAngle, cx, cy, Rpx, zoom = 1, deep = null) {
  const G = chartGeom(chart || 'disc', W, H, uhpAngle, zoom || 1, W, 0, 0, deep);
  if (cx !== undefined) G.cx = cx;
  if (cy !== undefined) G.cy = cy;
  if (Rpx !== undefined && !isStripGeom(G)) G.Rpx = Rpx;
  return G;
}

const _strip = [0, 0];
/**
 * Project a hyperboloid point p into an existing [sx, sy, k] array `out` (zero-allocation hot path).
 */
export function projectInto(G, p, out) {
  if (G.deep) return deepProjectInto(G.deep, G.W, G.H, p, out);
  if (G.chartId === UHP_ID) {
    const rx = G.cosA * p[0] - G.sinA * p[1];
    const ry = G.sinA * p[0] + G.cosA * p[1];
    const k = G.S / Math.max(1e-9, p[2] - ry);
    out[0] = G.cx + k * rx;
    out[1] = G.y0 - k;
    out[2] = k;
    return out;
  }
  if (G.chartId === KLEIN_ID) {
    const z = Math.max(1, p[2]);
    const invZ = 1 / z;
    out[0] = G.cx + G.Rpx * p[0] * invZ;
    out[1] = G.cy - G.Rpx * p[1] * invZ;
    out[2] = (G.Rpx * invZ) / Math.sqrt(z);
    return out;
  }
  if (G.chartId === BAND_ID) {
    const c = 1 / Math.sqrt(1 + p[1] * p[1]);
    const bx = Math.asinh(p[0] * c), by = Math.atan(p[1]);
    if (G.upright) {
      out[0] = G.cx - G.S * by;
      out[1] = G.cy - G.S * bx;
    } else {
      out[0] = G.cx + G.S * bx;
      out[1] = G.cy - G.S * by;
    }
    out[2] = G.S * c;
    return out;
  }
  if (G.chartId === RADIAL_ID && isStripGeom(G)) {
    const [s, d] = stripAt(p, _strip);
    stripToPx(G, s, d, out);
    out[2] = G.S / Math.sqrt(Math.cosh(d));                          // (what an area takes, as below)
    return out;
  }
  if (G.chartId === RADIAL_ID && isRingGeom(G)) {
    const y = Math.atan(p[1]);
    ringToPx(G, alongRing(p), y, out);
    out[2] = ringScaleAt(G, y);
    return out;
  }
  if (G.chartId === RADIAL_ID) {
    // (the point's own direction, at the radius f(rho); the scale told is the mean of the two, along the radius and
    //  across it, as Klein's is: what an area takes)
    const sh = Math.hypot(p[0], p[1]);
    if (sh < 1e-9) {
      const k0 = G.Rpx * radialDr(G.rk, G.ra, 0);
      out[0] = G.cx + k0 * p[0];
      out[1] = G.cy - k0 * p[1];
      out[2] = k0;
      return out;
    }
    const rho = Math.asinh(sh);
    const r = Math.min(RADIAL_R_MOST, radialR(G.rk, G.ra, rho));
    const kt = (G.Rpx * r) / sh;
    out[0] = G.cx + kt * p[0];
    out[1] = G.cy - kt * p[1];
    out[2] = Math.sqrt(kt * G.Rpx * radialDr(G.rk, G.ra, rho));
    return out;
  }
  const k = G.Rpx / (1 + p[2]);
  out[0] = G.cx + k * p[0];
  out[1] = G.cy - k * p[1];
  out[2] = k;
  return out;
}

/**
 * Project a hyperboloid point p to [sx, sy, k] (CSS pixels, plus conformal/area screen scale k).
 */
export function project(G, p) {
  return projectInto(G, p, [0, 0, 0]);
}

/**
 * Maximum directional screen scale (px per hyperbolic unit) at hyperboloid point p.
 */
export function scaleMax(G, p) {
  if (G.deep) {
    const tmp = [0, 0, 0];
    deepProjectInto(G.deep, G.W, G.H, p, tmp);
    return Math.max(0.12, deepPixelScale(G.deep, G.W, G.H, tmp[0], tmp[1]));
  }
  if (G.chartId === UHP_ID) {
    return G.S / Math.max(1e-6, p[2] - (G.sinA * p[0] + G.cosA * p[1]));
  }
  if (G.chartId === KLEIN_ID) {
    return G.Rpx / Math.max(1, p[2]);
  }
  if (G.chartId === BAND_ID) return G.S / Math.sqrt(1 + p[1] * p[1]);
  if (G.chartId === RADIAL_ID && isStripGeom(G)) return G.S;         // (straight off the line, everywhere)
  if (G.chartId === RADIAL_ID && isRingGeom(G)) return ringScaleAt(G, Math.atan(p[1]));
  if (G.chartId === RADIAL_ID) {
    const rho = Math.asinh(Math.hypot(p[0], p[1]));
    return G.Rpx * Math.max(radialDr(G.rk, G.ra, rho), radialAcross(G.rk, G.ra, rho));
  }
  return G.Rpx / (1 + p[2]);
}

/**
 * The two scales of a chart at p, px to the plane's unit: [along the radius from the picture's middle, across it], or in the geodesic
 * strip [straight off its line, along it]. A chart that keeps angles has one scale, twice; Klein's disc, the radial views and the strip have two.
 */
export function scalesAt(G, p, out = [0, 0]) {
  if (G.chartId === KLEIN_ID && !G.deep) {
    const z = Math.max(1, p[2]);
    out[0] = G.Rpx / (z * z); out[1] = G.Rpx / z;
    return out;
  }
  if (G.chartId === RADIAL_ID && isStripGeom(G)) { out[0] = G.S; out[1] = G.S / Math.sqrt(1 + p[1] * p[1]); return out; }
  if (G.chartId === RADIAL_ID && !isRingGeom(G)) {
    const rho = Math.asinh(Math.hypot(p[0], p[1]));
    out[0] = G.Rpx * radialDr(G.rk, G.ra, rho); out[1] = G.Rpx * radialAcross(G.rk, G.ra, rho);
    return out;
  }
  out[0] = out[1] = scaleMax(G, p);
  return out;
}

/**
 * Screen scale factor at hyperboloid point p (matches project(G, p)[2]).
 */
export function scaleAt(G, p) {
  return project(G, p)[2];
}

/**
 * Map hyperboloid point p to upper half-plane coordinates [u, v].
 */
export function toUhp(G, p) {
  const rx = G.cosA * p[0] - G.sinA * p[1];
  const ry = G.sinA * p[0] + G.cosA * p[1];
  const den = Math.max(1e-12, p[2] - ry);
  return [rx / den, 1 / den];
}

/** What stands at the half-plane's place (u, v): toUhp undone, as unproject gives it. */
function atUhp(G, u, v) {
  const r2 = u * u + v * v;
  const rx = u / v;
  const ry = (r2 - 1) / (2 * v);
  const pz = (r2 + 1) / (2 * v);
  const p = [G.cosA * rx + G.sinA * ry, -G.sinA * rx + G.cosA * ry, pz];
  return { z: toDisc(p), p };
}

/**
 * Unproject CSS pixel coordinates (x, y) back to { z, p } (Poincaré disc z and hyperboloid p), or null outside chart.
 */
export function unproject(G, x, y) {
  if (G.deep) return deepUnproject(G.deep, G.W, G.H, x, y, false);
  if (G.chartId === UHP_ID) {
    const v = (G.y0 - y) / G.S;
    return v > 0.004 ? atUhp(G, (x - G.cx) / G.S, v) : null;
  }
  if (G.chartId === KLEIN_ID) {
    const kx = (x - G.cx) / G.Rpx;
    const ky = -(y - G.cy) / G.Rpx;
    const r2 = kx * kx + ky * ky;
    if (!(r2 < 0.9998)) return null;
    const pz = 1 / Math.sqrt(1 - r2);
    const p = [kx * pz, ky * pz, pz];
    return { z: toDisc(p), p };
  }
  if (G.chartId === BAND_ID) {
    const bx = G.upright ? (G.cy - y) / G.S : (x - G.cx) / G.S;
    const by = G.upright ? (G.cx - x) / G.S : (G.cy - y) / G.S;
    if (!(Math.abs(by) < HALF_PI - 0.004) || !Number.isFinite(bx)) return null;
    const p = bandPoint(bx, by);
    return { z: toDisc(p), p };
  }
  if (G.chartId === RADIAL_ID && isStripGeom(G)) {
    const p = stripPoint(...stripOfPx(G, x, y));
    return Number.isFinite(p[0] + p[2]) ? { z: toDisc(p), p } : null;
  }
  if (G.chartId === RADIAL_ID && isRingGeom(G)) {
    // (between the hole and the rim, but for the last hair before either)
    const [along, high] = ringOfPx(G, x, y);
    if (!(Math.abs(high) < HALF_PI - 0.004)) return null;
    const p = bandPoint(along, high);
    return { z: toDisc(p), p };
  }
  if (G.chartId === RADIAL_ID) {
    const u = (x - G.cx) / G.Rpx;
    const v = -(y - G.cy) / G.Rpx;
    const r = Math.hypot(u, v);
    if (!(r < 0.9995)) return null;
    if (r < 1e-12) return { z: [0, 0], p: [0, 0, 1] };
    const rho = radialRho(G.rk, G.ra, r);
    if (!(rho < radialSeen(G) + 1e-9)) return null;
    const sh = Math.sinh(rho) / r;
    const p = [u * sh, v * sh, Math.cosh(rho)];
    return { z: toDisc(p), p };
  }
  const u = (x - G.cx) / G.Rpx;
  const v = -(y - G.cy) / G.Rpx;
  if (!(u * u + v * v < 0.9985)) return null;
  return { z: [u, v], p: fromDisc(u, v) };
}

/**
 * Unproject a pointer just on or within `padPx` outside a hyperbolic chart's horizon boundary
 * (for hovering/clicking cusp dots drawn on the rim) onto a slightly interior point, or null otherwise.
 */
export function unprojectNearRim(G, x, y, padPx = 8) {
  if (!G) return null;
  if (G.deep) return deepUnproject(G.deep, G.W, G.H, x, y, true);
  if (G.chartId === UHP_ID) {
    if (!(G.S > 0) || x < -padPx || x > G.W + padPx) return null;
    const v = (G.y0 - y) / G.S;
    return v > 0.004 || v < -padPx / G.S ? null : atUhp(G, (x - G.cx) / G.S, 0.005);
  }
  if (G.chartId === BAND_ID) {
    if (!(G.S > 0)) return null;
    if (G.upright ? (y < -padPx || y > G.H + padPx) : (x < -padPx || x > G.W + padPx)) return null;
    const bx = G.upright ? (G.cy - y) / G.S : (x - G.cx) / G.S;
    const by = G.upright ? (G.cx - x) / G.S : (G.cy - y) / G.S;
    const lim = HALF_PI + padPx / G.S;
    if (Math.abs(by) < HALF_PI - 0.004 || Math.abs(by) > lim || !Number.isFinite(bx)) return null;
    const p = bandPoint(bx, Math.sign(by || 1) * (HALF_PI - 0.005));
    return { z: toDisc(p), p };
  }
  if (!(G.Rpx > 0) || goesByLine(G)) return null;                     // (the strip has no rim, and no surface that the ring is for has a cusp)
  const u = (x - G.cx) / G.Rpx;
  const v = -(y - G.cy) / G.Rpx;
  const r2 = u * u + v * v;
  const lim = 1 + padPx / G.Rpx;
  if (G.chartId === RADIAL_ID) {
    // (on the rim or just outside it: the point just inside, in the same direction)
    const r = Math.sqrt(r2), rIn = Math.min(0.999, radialR(G.rk, G.ra, radialSeen(G)) * 0.999);
    if (r < rIn || r > lim) return null;
    const rho = radialRho(G.rk, G.ra, rIn), sh = Math.sinh(rho) / r;
    const p = [u * sh, v * sh, Math.cosh(rho)];
    return { z: toDisc(p), p };
  }
  if (G.chartId === KLEIN_ID) {
    if (r2 < 0.9998 || r2 > lim * lim) return null;
    const s = Math.sqrt(0.9997 / r2);
    const kx = u * s, ky = v * s;
    const pz = 1 / Math.sqrt(1 - 0.9997);
    const p = [kx * pz, ky * pz, pz];
    return { z: toDisc(p), p };
  }
  if (r2 < 0.9985 || r2 > lim * lim) return null;
  const s = Math.sqrt(0.998 / r2);
  const uc = u * s, vc = v * s;
  return { z: [uc, vc], p: fromDisc(uc, vc) };
}

/**
 * Project an ideal boundary null vector X (X[2] > 0) into chart screen info { x, y, atInf, rad, ... }.
 */
export function projectIdeal(G, X) {
  if (G.deep) return deepIdeal(G.deep, G.W, G.H, X);
  if (G.chartId === UHP_ID) {
    const rx = G.cosA * X[0] - G.sinA * X[1];
    const ry = G.sinA * X[0] + G.cosA * X[1];
    const den = X[2] - ry;
    if (den <= 1e-6 * X[2]) {
      return { x: G.cx, y: G.y0 - G.S * X[2], atInf: true, rad: Infinity, u: 0 };
    }
    const u = rx / den;
    return { x: G.cx + G.S * u, y: G.y0, atInf: false, rad: G.S / den, u };
  }
  if (G.chartId === BAND_ID) {
    // (a point of the rim is on one of the two edges. The two ends of the strip are points of the rim as well: they are
    // never in the picture, and are told as a place far off to that side)
    const up = X[1] >= 0 ? 1 : -1, den = Math.max(Math.abs(X[1]), 1e-9 * X[2]);
    const bx = Math.asinh(X[0] / den);
    if (G.upright) return { x: up > 0 ? G.xLeft : G.xRight, y: G.cy - G.S * bx, atInf: false, rad: G.S / den, up };
    return { x: G.cx + G.S * bx, y: up > 0 ? G.yTop : G.y0, atInf: false, rad: G.S / den, up };
  }
  if (isStripGeom(G)) {
    // (a point at infinity is up or down the strip without end, over the place of the line that is nearest to it. No surface that has this view has a cusp)
    const up = X[1] >= 0 ? 1 : -1, [x, y] = stripToPx(G, Math.asinh(X[0] / Math.max(Math.abs(X[1]), 1e-9 * X[2])), up * 1e6 / G.S, [0, 0]);
    return { x, y, atInf: false, rad: 0, up };
  }
  if (isRingGeom(G)) {
    // (on the rim or on the hole's, in the direction of the place of the waist that is nearest to it)
    const up = X[1] >= 0 ? 1 : -1, den = Math.max(Math.abs(X[1]), 1e-9 * X[2]), [x, y] = ringToPx(G, Math.asinh(X[0] / den), up * HALF_PI, [0, 0]);
    return { x, y, atInf: false, rad: (G.Rpx * (up > 0 ? 1 : G.hole) * G.rn) / den, up };
  }
  let rad;
  if (G.chartId === RADIAL_ID) {
    // (the point of the rim in the cusp's direction. Its horodisc, <q, X> = -1, comes as near the middle as ln X[2]:
    //  half of what it takes of the radius is told as its size, nothing where it lies beyond a rim that ends the picture)
    const near = Math.log(Math.max(1, X[2]));
    const rNear = near < radialSeen(G) || !radialEnds(G.rk) ? Math.min(1, radialR(G.rk, G.ra, near)) : 1;
    rad = (G.Rpx * (1 - rNear)) / 2;
  } else rad = G.chartId === KLEIN_ID ? G.Rpx / (X[2] * X[2] + 1) : G.Rpx / (X[2] + 1);
  const dl = Math.hypot(X[0], X[1]) || 1;
  return { x: G.cx + (G.Rpx * X[0]) / dl, y: G.cy - (G.Rpx * X[1]) / dl, atInf: false, rad };
}

/**
 * Screen angle (radians, y down) of the crystallographic mark's heading (first column of T * C) at p.
 */
export function markAngleChart(chart, uhpAngle, T, C, p, upright = false, deep = null) {
  const c0 = C ? C[0] : 1, c3 = C ? C[3] : 0, c6 = C ? C[6] : 0;
  const v0 = T[0] * c0 + T[1] * c3 + T[2] * c6;
  const v1 = T[3] * c0 + T[4] * c3 + T[5] * c6;
  const v2 = T[6] * c0 + T[7] * c3 + T[8] * c6;
  if (deep) return deepMarkAngle(deep, v0, v1, v2, p);
  const c = normChart(chart);
  if (c === 'uhp') {
    const cosA = Math.cos(uhpAngle), sinA = Math.sin(uhpAngle);
    const rx = cosA * p[0] - sinA * p[1];
    const ry = sinA * p[0] + cosA * p[1];
    const vx = cosA * v0 - sinA * v1;
    const vy = sinA * v0 + cosA * v1;
    const den = p[2] - ry;
    const dden = v2 - vy;
    return Math.atan2(dden, vx * den - rx * dden);
  }
  if (c === 'klein') {
    const z = p[2];
    return Math.atan2(-(v1 * z - p[1] * v2), v0 * z - p[0] * v2);
  }
  if (c === 'band') return upright ? Math.atan2(-(v0 * p[2] - p[0] * v2), -v1) : Math.atan2(-v1, v0 * p[2] - p[0] * v2);
  if (isStripChart(c)) {
    // (so far along the line, and so far off it)
    const ds = (v0 * p[2] - p[0] * v2) / Math.sqrt(1 + p[1] * p[1]);
    return upright ? Math.atan2(-ds, -v1) : Math.atan2(-v1, ds);
  }
  // (as on the band, and turned as the place lies)
  if (isRingChart(c)) { const [along, off] = waysOf(p, [v0, v1, v2]); return Math.atan2(-off, along) + ringTurn() * alongRing(p); }
  if (isRadialChart(c)) {
    // (the heading's part along the radius is scaled by f', its part across by f / sinh)
    const rk = radialIndex(c), ra = radialParam(c), sh = Math.hypot(p[0], p[1]);
    if (sh < 1e-9) return Math.atan2(-v1, v0);
    const rho = Math.asinh(sh), ex = p[0] / sh, ey = p[1] / sh;
    const along = (radialDr(rk, ra, rho) * (ex * v0 + ey * v1)) / Math.max(1, p[2]);
    const across = radialAcross(rk, ra, rho) * (-ey * v0 + ex * v1);
    return Math.atan2(-(along * ey + across * ex), along * ex - across * ey);
  }
  const w = 1 + p[2];
  return Math.atan2(-(v1 * w - p[1] * v2), v0 * w - p[0] * v2);
}

/**
 * Whether what reaches `r` (the plane's unit) from a place may stand in the half-plane's picture, or within `pad` px of it:
 * the place at `x` px across, where the plane's unit has `k` px, which is also how high it stands over the rim. All that is
 * r from it is a circle there, from k e^-r to k e^r over the rim and k sinh r to either side.
 */
export function uhpReachSeen(G, x, k, r, pad = 0) {
  const side = k * Math.sinh(r) + pad;
  return x + side >= 0 && x - side <= G.W && G.y0 - k * Math.exp(-r) + pad >= 0;
}

/** The same on the band, of the place at (x, y) px: all that is r from it goes as far along the strip to either side, and from one height over the line to another. */
export function bandReachSeen(G, x, y, k, r, pad = 0) {
  const side = G.S * Math.asinh((k * Math.sinh(r)) / G.S) + pad;
  if (G.upright) {
    if (y + side < 0 || y - side > G.H) return false;
    if (G.xLeft >= 0 && G.xRight <= G.W) return true;
    const d = Math.asinh(Math.tan(Math.max(-1.5707, Math.min(1.5707, (G.cx - x) / G.S)))), at = (h) => G.cx - G.S * Math.atan(Math.sinh(h));
    return at(d - r) + pad >= 0 && at(d + r) - pad <= G.W;
  }
  if (x + side < 0 || x - side > G.W) return false;
  if (G.yTop >= 0 && G.y0 <= G.H) return true;
  const d = Math.asinh(Math.tan(Math.max(-1.5707, Math.min(1.5707, (G.cy - y) / G.S)))), at = (h) => G.cy - G.S * Math.atan(Math.sinh(h));
  return at(d - r) + pad >= 0 && at(d + r) - pad <= G.H;
}

/** How far the picture's farthest corner lies from the middle: Infinity where it lies outside the plane. */
export function cornerRadius(G) {
  if (G.deep) return deepCornerRadius(G.deep, G.W, G.H);
  if (G.chartId === UHP_ID) {
    const u = G.W / (2 * G.S), far = (v) => (v > 0 ? Math.acosh((1 + u * u + v * v) / (2 * v)) : Infinity);
    return Math.max(far(G.y0 / G.S), far((G.y0 - G.H) / G.S));
  }
  if (G.chartId === BAND_ID) {
    const y = (G.upright ? Math.max(G.cx, G.W - G.cx) : Math.max(G.cy, G.H - G.cy)) / G.S;
    const x = (G.upright ? Math.max(G.cy, G.H - G.cy) : Math.max(G.cx, G.W - G.cx)) / G.S;
    return y < HALF_PI - 0.01 ? Math.acosh(Math.cosh(x) / Math.cos(y)) : Infinity;
  }
  if (isStripGeom(G)) { const [s, d] = stripSeen(G); return Math.acosh(Math.cosh(s) * Math.cosh(d)); }
  if (isRingGeom(G)) return G.half;                                  // (of the waist, on which every copy stands, the ring shows half a round to either side)
  const r = farCorner(G) / G.Rpx;
  if (G.chartId === RADIAL_ID) return r < 0.99 ? radialRho(G.rk, G.ra, r) : (radialEnds(G.rk) ? G.ra : Infinity);
  return r < 0.99 ? (G.chartId === KLEIN_ID ? 1 : 2) * Math.atanh(r) : Infinity;
}

/**
 * How far from the middle a line is drawn in a radial view: to the rim of a view that ends there, and a little past it, so
 * that the stroke's end lies under the rim's clip; to where nothing more is told apart in the soft one; and no farther than
 * the picture's own corner, where a zoom has taken the rim out of it.
 */
export const radialLineEnd = (G) => Math.min(isStripGeom(G) ? Infinity : radialEnds(G.rk) ? G.ra + 0.06 : radialRho(G.rk, G.ra, 0.9997), cornerRadius(G) + 0.2);
/**
 * And how far along the line with the unit normal n, counted either way from its point nearest the middle, a band `wide` to both
 * sides of it goes on being drawn: until both of its edges are out there. 0: none of it is seen.
 */
export function radialRunEnd(G, n, wide = 0) {
  if (isRingGeom(G)) { const run = ringRun(G, n, wide); return run ? Math.max(-run[0], run[1]) : 0; }
  const C = (Math.cosh(radialLineEnd(G)) + Math.abs(n[2]) * Math.sinh(wide)) / Math.max(1e-9, Math.hypot(n[0], n[1]) * Math.cosh(wide));
  return C > 1 ? Math.acosh(C) : 0;
}

/** From where to where along that line, [s0, s1], the view shows it and the curve that lies `far` to its side; null: nowhere. (The ring's waist goes once round, and any other line there from edge to edge: ring-chart.js, ringRun) */
export function radialSpan(G, n, far = 0) {
  if (isRingGeom(G)) return ringRun(G, n, Math.abs(far));
  const seen = isStripGeom(G) ? radialLineEnd(G) : radialEnds(G.rk) ? G.ra + 0.06 : radialRho(G.rk, G.ra, 0.9997);
  const C = (Math.cosh(seen) - Math.sinh(far) * n[2]) / (Math.cosh(far) * Math.hypot(n[0], n[1])), T = C > 1 ? Math.acosh(C) : 0;
  return T > 0 ? [-T, T] : null;
}

/**
 * A line of the plane as a radial view draws it, or a curve beside it: the places [x, y] in CSS px, from one end to the
 * other, of the points at the distance `far` from the line with the unit normal n, on the side the normal shows (0: the
 * line), from where the curve comes into the picture to where it leaves it. [] where it stays out. As many places as it
 * takes to lie within `tol` px of the curve. (In these views a line is neither a circle, as in Poincaré's disc, nor
 * straight, as in Klein's: it is drawn through its points, as the band's is, bandCurve.)
 */
export function radialCurve(G, n, far = 0, tol = 0.25) {
  const h = Math.hypot(n[0], n[1]);
  if (!(h > 1e-12) || G.chartId !== RADIAL_ID) return [];
  const ch = Math.cosh(far), sh = Math.sinh(far);
  // (the line's point nearest the middle, c, and its direction there, d: q(t) = (c cosh t + d sinh t) ch + n sh)
  const c0 = (n[2] * n[0]) / h, c1 = (n[2] * n[1]) / h, c2 = h, d0 = -n[1] / h, d1 = n[0] / h;
  const span = radialSpan(G, n, far), out = [0, 0, 0], q = [0, 0, 0];
  if (!span) return [];
  const [T0, T1] = span;
  const at = (t) => {
    const ct = Math.cosh(t) * ch, st = Math.sinh(t) * ch;
    q[0] = c0 * ct + d0 * st + sh * n[0]; q[1] = c1 * ct + d1 * st + sh * n[1]; q[2] = c2 * ct + sh * n[2];
    projectInto(G, q, out);
    return [out[0], out[1]];
  };
  const pts = [];
  const N = 12;
  // (how far a place lies off the straight piece from p0 to p1: across it, not along it)
  const off = (p0, p1, q) => {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy);
    return L > 1e-9 ? Math.abs((q[0] - p0[0]) * dy - (q[1] - p0[1]) * dx) / L : Math.hypot(q[0] - p0[0], q[1] - p0[1]);
  };
  // (each piece is halved until the curve at a third and at two thirds of it lies on its chord: at most 2^7 pieces of
  //  a piece. Two places, not the middle alone: a piece that bends one way and then the other has its middle on the
  //  chord. A line through the picture's middle is straight in these views, and stays twelve pieces.)
  const lay = (t0, p0, t1, p1, depth) => {
    if (depth < 7 && Math.max(off(p0, p1, at(t0 + (t1 - t0) / 3)), off(p0, p1, at(t0 + (2 * (t1 - t0)) / 3))) > tol) {
      const tm = (t0 + t1) / 2, pm = at(tm);
      lay(t0, p0, tm, pm, depth + 1); lay(tm, pm, t1, p1, depth + 1);
    } else pts.push(p1);
  };
  let tPrev = T0, pPrev = at(T0);
  pts.push(pPrev);
  for (let i = 1; i <= N; i++) {
    const t = T0 + ((T1 - T0) * i) / N, pt = at(t);
    lay(tPrev, pPrev, t, pt, 0);
    tPrev = t; pPrev = pt;
  }
  return pts;
}
/**
 * The stretch between the points a and b of the plane as far as such a view shows it: { n: the unit normal of its line, s0, s1: from where to where along it, counted from its point nearest the middle, turned: a is the end at s1 }; null where
 * nothing of it is seen. (Its two ends do not tell: both may lie beyond the rim and to the same side of the window, and what is between them pass through the middle of the picture.)
 */
export function radialStretch(G, a, b) {
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[1] * b[0] - a[0] * b[1], l = Math.sqrt(x * x + y * y - z * z);
  if (!(l > 0)) return null;
  const n = [x / l, y / l, z / l], h = Math.hypot(n[0], n[1]), end = radialRunEnd(G, n), at = (p) => Math.asinh((n[0] * p[1] - n[1] * p[0]) / h), sa = at(a), sb = at(b);
  const s0 = Math.max(-end, Math.min(sa, sb)), s1 = Math.min(end, Math.max(sa, sb));
  return s1 > s0 ? { n, s0, s1, turned: sa > sb } : null;
}
/**
 * Where the lines that run up a cusp close in on one another in Klein's chart, a radial view or the band: the outline [[x, y], …], CSS px, of the places up it where two of them that stand half a turn apart have less than `px` between them and a
 * turn is no longer than `long`. X: the cusp, as its null vector. null where all of that is within a px and a half of the rim. (In Poincaré's disc and in the half-plane it is a circle about the cusp's place on the rim.)
 */
export function closesIn(G, X, px, long) {
  if (isRingGeom(G)) return null;                                    // (a tube has no cusp)
  const isKlein = G.chartId === KLEIN_ID, isBand = G.chartId === BAND_ID, T = X[2], h = Math.hypot(X[0], X[1]) || 1, ex = X[0] / h, ey = X[1] / h, end = G.chartId === RADIAL_ID ? radialLineEnd(G) : 6, C = Math.cosh(end), LINES = T < 2 ? 24 : 10;
  const q = [0, 0, 0], at = [0, 0, 0], pts = [], rim = isBand ? (G.S * Math.PI) / 2 : G.Rpx, [outX, outY] = isBand ? (G.upright ? [1.05, 1] : [1, 1.05]) : [1.05, 1.05];
  // (each line by the way it passes the middle at, c and w the sinh and the cosh of that, and a place on it by the way u from there toward the cusp. There are cusps by the hundred, and few of them are large)
  const place = (c, w, u) => {
    const s = Math.cosh(u) / w, t = Math.sinh(u) / w, nx = c * ex + ey, ny = c * ey - ex;
    q[0] = c * nx * s - ny * t; q[1] = c * ny * s + nx * t; q[2] = w * w * s;
    return projectInto(G, q, at);
  };
  const room = (c, w, u) => (isKlein ? (G.Rpx * T) / (w * w * w * (1 + Math.exp(2 * u))) : isBand ? (place(c, w, u)[2] * T * Math.exp(-u)) / (2 * w) : radialRoom(G.rk, G.rn, G.Rpx, T, c, u));
  const from = (c, w) => {
    const last = Math.acosh(Math.max(1, C / w)), first = Math.max(-last, Math.min(last, Math.log(T / (long * w))));
    // (from the rim back to where they have as much room as that: in the equal-area view they have more where the line comes nearest the middle than on either side of it)
    let hi = last, lo = last, k = 0;
    if (!(room(c, w, hi) < px)) return [last, last];
    while (room(c, w, lo) <= px) { if (k === 8) return [first, last]; hi = lo; lo = last + ((first - last) * ++k) / 8; }
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (room(c, w, mid) > px) lo = mid; else hi = mid; }
    return [hi, last];
  };
  place(0, 1, from(0, 1)[0]);
  if ((isBand ? Math.abs(G.upright ? at[0] - G.cx : at[1] - G.cy) : Math.hypot(at[0] - G.cx, at[1] - G.cy)) > rim - 1.5) return null;
  for (let i = -LINES; i <= LINES; i++) {
    const way = end * (i / LINES) * Math.abs(i / LINES), c = Math.sinh(way), w = Math.cosh(way), [u, last] = from(c, w), isOut = Math.abs(u) > last - 1e-6;
    place(c, w, u);
    // (at the rim itself a little past it, so that no chord between two of them leaves some of it out)
    pts.push([G.cx + (isOut ? outX : 1) * (at[0] - G.cx), G.cy + (isOut ? outY : 1) * (at[1] - G.cy)]);
  }
  return pts;
}
/**
 * A band of the plane in such a view, `half` wide to either side of the line with the unit normal n: its outline, once round, CSS px; null where none of it is seen. One that
 * the rim cuts all along, so that one of its edges is out of the picture, is closed round a place far out beyond it: whoever fills it keeps to the picture's round.
 */
export function radialBand(G, n, half) {
  const edges = [radialCurve(G, n, half), radialCurve(G, n, -half).reverse()], [one, other] = edges;
  if (one.length && other.length) return one.concat(other);
  const edge = one.length ? one : other, side = n[2] > 0 ? 1 : -1, h = Math.hypot(n[0], n[1]);
  return edge.length ? edge.concat([[G.cx + (4 * side * G.Rpx * n[0]) / h, G.cy - (4 * side * G.Rpx * n[1]) / h]]) : null;
}
/** Does the line with the unit normal n come into a radial view's picture? (asinh |n z| is how near the middle it comes.) */
export const radialLineSeen = (G, n) => isRingGeom(G) || Math.asinh(Math.abs(n[2])) < (isStripGeom(G) ? radialLineEnd(G) : radialEnds(G.rk) ? G.ra : radialRho(G.rk, G.ra, 0.9997));
/** The scale of a radial view at the place (x, y) px of its picture: what an area takes there, px to the plane's unit. 0 beyond the rim. */
export function radialScaleAtPx(G, x, y) {
  if (isStripGeom(G)) return G.S / Math.sqrt(Math.cosh(stripOfPx(G, x, y)[1]));
  if (isRingGeom(G)) { const high = ringOfPx(G, x, y)[1]; return Math.abs(high) < HALF_PI ? ringScaleAt(G, high) : 0; }
  const r = Math.hypot(x - G.cx, y - G.cy) / Math.max(1, G.Rpx);
  if (!(r < 1)) return 0;
  const rho = radialRho(G.rk, G.ra, r);
  return G.Rpx * Math.sqrt(radialDr(G.rk, G.ra, rho) * radialAcross(G.rk, G.ra, rho));
}

/** The most of the plane a radial view asks its scene for (what is drawn is held by the scene's own count of copies). */
const RADIAL_VIEW_MOST = 9;
/**
 * Hyperbolic scene radius needed to cover the chart viewport.
 */
export function viewRadius(G) {
  if (G.deep) return deepViewRadius(G.deep, G.W, G.H);
  if (G.chartId === UHP_ID) {
    const uMax = G.W / (2 * G.S);
    const vMinRes = 3.2 / G.S;
    const vMinScr = G.y0 > G.H ? ((G.y0 - G.H) / G.S) * 0.65 : 0;
    const vMin = Math.max(vMinRes, vMinScr);
    const vMax = Math.max(1, G.y0 / G.S);
    const zBot = (1 + uMax * uMax) / vMin;
    const zTop = (1 + uMax * uMax + vMax * vMax) / (2 * vMax);
    return Math.min(6.6, Math.max(1.8, Math.acosh(Math.max(1, zBot, zTop))));
  }
  if (G.chartId === BAND_ID) {
    // (out to where a unit has 3.2 px, or to the picture's own corner where the edges are out of it)
    const cross = G.upright ? G.W : G.H, along = G.upright ? G.H : G.W;
    const cMin = Math.max(3.2 / G.S, Math.cos(Math.min(HALF_PI, cross / (2 * G.S))));
    return Math.min(6.6, Math.max(1.8, Math.acosh(Math.max(1, Math.cosh(along / (2 * G.S)) / Math.min(1, cMin)))));
  }
  // (as far as the pane goes along the line: every copy stands on that)
  if (isStripGeom(G)) return Math.max(1.8, stripSeen(G)[0] + 0.4);
  if (isRingGeom(G)) return G.half + 0.4;
  if (G.chartId === RADIAL_ID) {
    // (out to the picture's corner or its rim, and no farther than where a unit across the radius has under a third of
    //  a px: there nothing of a tile is told apart)
    const rCorner = farCorner(G) / G.Rpx;
    let far = Math.min(radialSeen(G), rCorner < 0.99 ? radialRho(G.rk, G.ra, Math.min(0.995, rCorner + 0.04)) : Infinity);
    let lo = 0, hi = far;
    if (G.Rpx * radialAcross(G.rk, G.ra, far) < 0.32) {
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (G.Rpx * radialAcross(G.rk, G.ra, mid) < 0.32) hi = mid; else lo = mid; }
      far = hi;
    }
    return Math.min(RADIAL_VIEW_MOST, Math.max(1.8, far));
  }
  if (G.chartId === KLEIN_ID) {
    const zRes = Math.max(1.5, G.Rpx / 3.2);
    const kCorner = farCorner(G) / G.Rpx;
    if (kCorner < 0.96) {
      const kVis = Math.min(0.995, kCorner + 0.08);
      const zCorner = Math.max(Math.cosh(1.8), 1 / Math.sqrt(Math.max(1e-4, 1 - kVis * kVis)));
      return Math.min(5.2, Math.acosh(Math.max(1.5, Math.min(zRes, zCorner))));
    }
    return Math.min(5.2, Math.acosh(zRes));
  }
  const rRes = Math.max(0.5, 1 - 3.2 / G.Rpx);
  const rCorner = farCorner(G) / G.Rpx;
  if (rCorner < 0.99) {
    const rVis = Math.min(rRes, Math.min(0.995, rCorner + 0.08));
    return Math.min(6.6, Math.max(1.8, 2 * Math.atanh(Math.max(0.5, rVis))));
  }
  return Math.min(6.6, 2 * Math.atanh(rRes));
}

/**
 * Hyperbolic reach within which a weave band of half-width `half` stays at least `bandMin` px wide.
 */
export function sightOf(G, half, bandMin = 0.6) {
  if (G.deep) {
    const s = G.deep.mode === 2 ? Math.max(1, G.deep.scalePx) : Math.max(1, G.deep.vRefPx), corner = deepCornerRadius(G.deep, G.W, G.H);
    // (and to the window's own end where the rim is out of it. While the camera by the rim had its frame there, a window about the middle of the disc lay nearly 5 from it: on a phone some narrow bands were beyond their sight)
    return Math.min(6.6, Math.max(Math.acosh(Math.max(1.01, (2 * half * Math.max(G.W, G.H, s)) / bandMin)), corner < Infinity ? corner + 0.2 : 0));
  }
  if (G.chartId === UHP_ID) {
    const uMax = G.W / (2 * G.S);
    return Math.acosh(Math.max(1.01, ((1 + uMax * uMax) * half * G.S) / bandMin));
  }
  if (G.chartId === BAND_ID) return Math.acosh(Math.max(1.01, (2 * Math.cosh((G.upright ? G.H : G.W) / (2 * G.S)) * half * G.S) / bandMin));
  if (isStripGeom(G)) return cornerRadius(G);
  if (isRingGeom(G)) return Infinity;                                // (all that stands round it is in sight)
  if (G.chartId === RADIAL_ID) {
    // (the band is narrowest across the radius: out to where that is still bandMin px, within the picture)
    const seen = radialSeen(G), wide = (rho) => 2 * half * G.Rpx * radialAcross(G.rk, G.ra, rho);
    if (wide(seen) >= bandMin) return Math.max(1.01, seen);
    let lo = 0, hi = seen;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (wide(mid) < bandMin) hi = mid; else lo = mid; }
    return Math.max(0.1, lo);
  }
  if (G.chartId === KLEIN_ID) {
    return Math.acosh(Math.max(1.01, (2 * half * G.Rpx) / bandMin));
  }
  return Math.acosh(Math.max(1.01, (2 * half * G.Rpx) / bandMin - 1));
}

/**
 * How an open funnel shows in the chart G (the 2D painter's funnels, disc-paint-2d.js, and chain-gl's funnel tint,
 * chain-gl-layers.js): the funnel whose cuff is the line of normal n, n towards the pattern. rho is the radius in px
 * its cuff is drawn with: G.S over a = n'z - n'y in the half-plane (n' is n turned by the chart's angle), Rpx over
 * |n z| in the disc, and over the length of (n x, n y) in Klein's. The funnel is not shown (skip) when it lies away
 * from the pattern and its cuff is under 1.5 px; its level lines show from 30 px on, or when it opens towards the
 * pattern. Into out: [skip, showLevels, rho] (1 or 0, 1 or 0, px). Rpx: the disc's radius as the caller has it.
 * Allocates nothing.
 */
export function funnelView(G, n, Rpx, out) {
  const onBand = !G.deep && G.chartId === BAND_ID;
  let a = n[2], rho;
  if (G.deep) {
    // In local deep UHP coordinates, act as a UHP view with scale = vRefPx
    a = n[2] - n[1];
    rho = Math.max(1, G.deep.vRefPx) / Math.max(1e-9, Math.abs(a));
  } else if (G.chartId === UHP_ID) {
    a = n[2] - (G.sinA * n[0] + G.cosA * n[1]);
    rho = G.S / Math.max(1e-9, Math.abs(a));
  } else if (onBand) rho = G.S / Math.max(1, Math.abs(n[1]));
  else if (goesByLine(G)) rho = G.S;                                  // (the cuff is the strip's own line, or the ring's waist)
  else if (G.chartId === RADIAL_ID) {
    // (the cuff's line comes as near the middle as asinh |n z|: what lies beyond it of the radius is its size here, and
    //  nothing where it lies beyond a rim that ends the picture)
    const near = Math.asinh(Math.abs(n[2]));
    rho = near < radialSeen(G) || !radialEnds(G.rk) ? Rpx * Math.max(0, 1 - Math.min(1, radialR(G.rk, G.ra, near))) : 0;
  } else rho = Rpx / Math.max(1e-9, G.chartId === KLEIN_ID ? Math.hypot(n[0], n[1]) : Math.abs(n[2]));
  out[0] = a < 0 && (rho < 1.5 || (onBand && !bandLineScale(G, n))) ? 1 : 0;
  out[1] = rho >= 30 || a >= 0 ? 1 : 0;
  out[2] = rho;
  return out;
}
