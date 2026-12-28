// radial-chart.js — the radial views of the hyperbolic plane: a point rho from the middle of the picture is drawn at
// the radius r = f(rho) of the disc (0 at the middle, 1 at the rim), in its own direction.
//
// His typed ask of Sat 19 Dec 2026: "I want to experiment with views which make it easier to visualize orbifolds, with
// the central tile taking excessive space, such as oooooo, so maybe Azimuthal equidistant / log-radial disc (r ∝ ρ or
// r ∝ ln(1+ρ)) ... Hyperbolic equal-area disc (r ∝ sinh(ρ/2) out to a cutoff radius R_max) ... Soft radial pullback
// (r = tanh(ρ/(2k)) with k ≈ 2–3) ... Give me an option to select some of those."
//
//   equi   r = rho / A                      the azimuthal equidistant disc: A is how far the rim is (its reach)
//   log    r = ln(1 + rho) / ln(1 + A)      the log-radial disc, out to A
//   area   r = sinh(rho/2) / sinh(A/2)      the equal-area disc, out to A: a tile has the same area wherever it is
//   soft   r = tanh(rho / (2A))             the soft pullback: the whole plane, A = k (1 is Poincaré's disc)
//
// Poincaré's disc is r = tanh(rho/2) and Klein's r = tanh(rho): the same kind of picture, each with painters of its own
// from before. None of these four keeps angles: along the radius the picture's scale is R f'(rho), across it
// R f(rho)/sinh(rho), R the rim's radius in px. A line of the plane is neither a circle nor straight in them: it is
// drawn through its points (chart.js, radialCurve). Pure: no DOM.
//
// The geodesic strip (strip-chart.js) is no radial view, but to a painter it is one more of its kind: it has two scales at a
// place as well, and its way out, along which the first of them goes, is straight off the surface's own line.

import { RADIAL_ID } from './chart-ids.js';

/** The radial charts, in the order the view's card shows them. */
export const RADIAL_CHARTS = Object.freeze(['equi', 'log', 'area', 'soft']);
const INDEX = { equi: 0, log: 1, area: 2, soft: 3 };
/** A chart's number among the radial ones (what the shaders are told), or -1. */
export const radialIndex = (chart) => (INDEX[chart] === undefined ? -1 : INDEX[chart]);
export const isRadialChart = (chart) => INDEX[chart] !== undefined;
/** The geodesic strip's number beside those four, for the painters: strip-chart.js has its places and its scales. */
export const STRIP = 4;

/**
 * Each chart's one number: its least, its most, and what it is where the surface's tile is not known. For the three
 * that end at a rim it is the reach, how far from the middle the rim is; for the soft one, k.
 */
export const RADIAL_RANGE = Object.freeze({
  equi: Object.freeze({ min: 2, max: 9, start: 6, name: 'Reach' }),
  log: Object.freeze({ min: 2, max: 12, start: 8, name: 'Reach' }),
  area: Object.freeze({ min: 2, max: 8, start: 5, name: 'Reach' }),
  soft: Object.freeze({ min: 1, max: 4, start: 2.5, name: 'Pull' }),
});
/** Does the picture end at a rim that is a circle of the plane (a reach), and not at the plane's own infinity? */
export const radialEnds = (kind) => kind !== 3;

/**
 * Where a view puts the middle tile's edge, of the rim's radius, when it opens: his figure for the equidistant disc,
 * "a tile of radius ρ=3.3 occupies ~40% of the disc instead of 93%, letting the first and second rings of neighbors
 * read clearly". The soft disc presses the far field together, so it gives the tile a little more.
 */
const TILE_AT = Object.freeze({ equi: 0.4, soft: 0.55 });
/** How many tiles' worth of area the equal-area disc holds when it opens: the middle tile and a ring round it. */
const TILES_SEEN = 12;
/** The soft disc opens pulled back at least this far: at 1 it is Poincaré's disc, and choosing it would change nothing. */
const SOFT_LEAST = 1.5;
/** The slider's step: a view's opening number is one of the slider's own. */
export const RADIAL_STEP = 0.05;

/**
 * What a chart's number is until a hand sets it, by the surface: `area` is the area of its tile (the orbifold's own).
 * The tile is taken for a disc of that area, of radius rho: the equidistant and the soft disc open with that disc's
 * edge at TILE_AT of the radius; the log-radial disc opens with the equidistant's reach, the same piece of the plane
 * with its far part pressed together (a reach that put the tile at 0.4 there would leave a wide ring past the last
 * tile that can be drawn); and the equal-area disc opens with TILES_SEEN tiles' area inside its rim. So a surface of
 * large tiles (oooooo: rho 3.09) opens far out, with its middle tile small and its neighbours round it, and one of
 * small tiles (∗642: rho 0.29) opens near, at the chart's least, filled with tiles that can be told apart: the
 * numbers that suit the one leave the other a speck in an empty disc, or one tile and no neighbour.
 * Held to the chart's range and to the slider's step. With no area (or none that is a number) it is the chart's `start`.
 */
export function radialStart(chart, area) {
  const R = RADIAL_RANGE[chart];
  if (!R) return undefined;
  if (!Number.isFinite(area) || !(area > 0)) return R.start;
  const rho = Math.acosh(1 + area / (2 * Math.PI));
  let a;
  if (chart === 'equi' || chart === 'log') a = rho / TILE_AT.equi;
  else if (chart === 'area') a = 2 * Math.asinh(Math.sqrt((TILES_SEEN * area) / (4 * Math.PI)));
  else a = Math.max(SOFT_LEAST, rho / (2 * Math.atanh(TILE_AT.soft)));
  return Math.max(R.min, Math.min(R.max, Math.round(a / RADIAL_STEP) * RADIAL_STEP));
}

const fixedStarts = () => ({ equi: RADIAL_RANGE.equi.start, log: RADIAL_RANGE.log.start, area: RADIAL_RANGE.area.start, soft: RADIAL_RANGE.soft.start });
const starts = fixedStarts(), state = fixedStarts();
/** A radial chart's number as it stands (the page keeps it in the address); undefined for any other chart. */
export const radialParam = (chart) => state[chart];
/** What it is on this surface until a hand sets it (the address names the number only where it is another). */
export const radialStartNow = (chart) => starts[chart];
/** Set it, held to the chart's range. Returns what it now is. */
export function setRadialParam(chart, v) {
  const R = RADIAL_RANGE[chart];
  if (!R) return undefined;
  const x = Number(v);
  state[chart] = Number.isFinite(x) ? Math.max(R.min, Math.min(R.max, x)) : starts[chart];
  return state[chart];
}
/** How near the surface's own number a hand's is taken for it: the slider comes to rest there (view-pop.js). */
export const RADIAL_SNAP = 0.1;
/**
 * A surface is opened. A view whose number no hand has set gets the one this surface's tile gives it (radialStart). A
 * hand's number stays, through a change of surface too (a choice of his is his to change: principle 5; and two
 * surfaces are compared at one reach), until the hand puts it back on the surface's own. `forget`: a link is opened,
 * and a number the link does not name is the surface's own.
 */
export function startRadialParams(area, forget = false) {
  for (const c of RADIAL_CHARTS) {
    const hand = !forget && Math.abs(state[c] - starts[c]) > 1e-9;
    starts[c] = radialStart(c, area);
    if (!hand) state[c] = starts[c];
  }
}
/** Back to what each is where no surface is known (the tests). */
export function resetRadialParams() { Object.assign(starts, fixedStarts()); Object.assign(state, fixedStarts()); }

/** 1 over the chart's measure at its rim: what f divides by. */
export function radialNorm(kind, a) {
  if (kind === 0) return 1 / a;
  if (kind === 1) return 1 / Math.log1p(a);
  if (kind === 2) return 1 / Math.sinh(a / 2);
  return 1 / (2 * a);
}

/** r = f(rho): the picture's radius, 1 at the rim, of a point rho from the middle. */
export function radialR(kind, a, rho) {
  if (kind === 0) return rho / a;
  if (kind === 1) return Math.log1p(rho) / Math.log1p(a);
  if (kind === 2) return Math.sinh(rho / 2) / Math.sinh(a / 2);
  return Math.tanh(rho / (2 * a));
}
/** rho = f^-1(r), r from 0 to 1 (the soft chart's rim is the plane's infinity: r is held just under 1). */
export function radialRho(kind, a, r) {
  if (kind === 0) return r * a;
  if (kind === 1) return Math.expm1(r * Math.log1p(a));
  if (kind === 2) return 2 * Math.asinh(r * Math.sinh(a / 2));
  return 2 * a * Math.atanh(Math.min(r, 1 - 1e-12));
}
/** f'(rho): how much of the radius a step along it takes. */
export function radialDr(kind, a, rho) {
  if (kind === 0) return 1 / a;
  if (kind === 1) return 1 / ((1 + rho) * Math.log1p(a));
  if (kind === 2) return Math.cosh(rho / 2) / (2 * Math.sinh(a / 2));
  const c = Math.cosh(rho / (2 * a));
  return 1 / (2 * a * c * c);
}
/**
 * How far home may be under a hand in such a view (mid, hyp.js, straightStep; infinite: as far as in every chart). Across the way to home a hand turns the picture by tanh(mid) radians for each unit that it
 * goes, and a unit is few px here: 51 on oooooo, where a stroke of 300 px that bends by 15 would have swung the picture by 44 degrees. So no more for a px than in the middle of Poincaré's disc, as large, far from home.
 */
export function radialLeash(kind, a) {
  const share = 2 * radialDr(kind, a, 0);                                  // (of the disc's own unit there, half the radius)
  return share < 1 ? Math.atanh(share) : Infinity;
}
/** f(rho) / sinh(rho): how much of the radius a step across it takes; f'(0) at the middle. */
export function radialAcross(kind, a, rho) {
  if (rho < 1e-6) return radialDr(kind, a, 0);
  return radialR(kind, a, rho) / Math.sinh(rho);
}
/**
 * Both, along the radius and across it, into `out`, at the place whose way from the middle has the sinh `sh`: what a point of the hyperboloid has for nothing, so that the painter who asks them of every
 * place it lays does without the sinh and the cosh of a way that it would have to work out first. `n`: radialNorm of the chart and its number.
 */
export function radialScales(kind, n, sh, out) {
  const c = Math.sqrt(1 + sh * sh);
  if (kind === 2) { const half = Math.sqrt(0.5 * (c + 1)); out[0] = 0.5 * n * half; out[1] = (0.5 * n) / half; return out; }
  if (sh < 1e-6) { out[0] = out[1] = n; return out; }
  const rho = Math.log(sh + c);
  if (kind === 3) { const e = Math.expm1(2 * n * rho); out[0] = (4 * n * (e + 1)) / ((e + 2) * (e + 2)); out[1] = e / ((e + 2) * sh); return out; }
  out[0] = kind === 0 ? n : n / (1 + rho); out[1] = (n * (kind === 0 ? rho : Math.log1p(rho))) / sh;
  return out;
}
/**
 * The lesser of the two at a place, whichever way it runs: by that a thing which keeps its shape on the surface is told apart, for the
 * view presses it to that. It falls all the way out in each of the four, over a way d to an e^d-th of itself at the most.
 */
export const radialLeast = (kind, a, rho) => Math.min(radialDr(kind, a, rho), radialAcross(kind, a, rho));
/** The most of either within `by` of there. (Both fall on the way out but for one: along its radius the equal-area disc grows.) */
export const radialMost = (kind, a, rho, by = 0) => Math.max(radialDr(kind, a, Math.max(0, rho - by)), radialDr(kind, a, rho + by), radialAcross(kind, a, Math.max(0, rho - by)));
/** What the view does at a place, by the one number s that its scales go by there: radialPlace of the shaders, below, which says what the four are. */
export function radialPlaceAt({ rk, ra, rn }, s) {
  if (rk === STRIP) { const far = Math.asinh(s); return [rn, rn / Math.sqrt(1 + s * s), rn * far, far]; }
  const rho = Math.acosh(Math.max(1, -s));
  return [radialDr(rk, ra, rho), radialAcross(rk, ra, rho), radialR(rk, ra, rho), rho];
}
/** How far out radialLeast is still `least`: 0 where it is less in the middle, and Infinity where it is more at the rim of a view that ends there. */
export function radialLeastTo(kind, a, least) {
  let lo = 0, hi = radialEnds(kind) ? a : 40;
  if (radialLeast(kind, a, hi) >= least) return Infinity;
  if (radialLeast(kind, a, 0) < least) return 0;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (radialLeast(kind, a, mid) < least) hi = mid; else lo = mid; }
  return lo;
}

const scales = [0, 0];
/**
 * How many px a mirror that runs up a corner at infinity has to the next one of its kind, half a turn on, `u` along it from its point nearest the middle toward the corner: by that the painters let it go, for the lines close in on one another there. The
 * line comes as near the middle as its unit normal's third number `c` says, the corner is the null vector whose third is `T`, and the rim is `rpx` from the middle. The way to the next line runs along the corner's horocycle, and what the view leaves of
 * it is less where the line itself lies aslant to the radius. (In a chart that keeps angles they are as far apart all along a circle about the corner's place at the rim: chain-gl-lines.js, makeTip. Until Mon 28 Dec 2026 that circle was asked here too:
 * a black half disc stood about the mark of ∗23∞'s corner in the log view, and in the soft disc two black lobes in a gray one where no two were told apart.)
 */
export function radialRoom(kind, n, rpx, T, c, u) {
  const w = Math.sqrt(1 + c * c), C = w * Math.cosh(u), S = Math.sqrt(Math.max(1e-12, C * C - 1)), aslant = Math.min(1, (c * c) / (S * S)), [along, across] = radialScales(kind, n, S, scales);
  return (rpx * across * T * Math.exp(-u)) / (2 * w * Math.sqrt(1 - aslant + ((across * across) / (along * along)) * aslant));
}

/**
 * The same three functions for the shaders. `uRadial` is (the chart's number among the radial ones, its number a,
 * radialNorm of the two, and for the strip 1 where it stands upright). Each program that includes this declares the uniform through it.
 * The strip has its places here too (strip-chart.js: how far along its line, and how far off it). arsinh: a card whose asinh takes the logarithm of
 * x + sqrt(x x + 1) has no digit left where x is a large number below nothing.
 * (What few programs need stands in texts of its own below. A phone's card takes the time of all of them before the first picture, which every sign makes longer.)
 */
export const RADIAL_GLSL = `
uniform vec4 uRadial;
bool isStrip() { return uRadial.x > ${STRIP - 0.5}; }
float arsinh(float x) { float a = abs(x); return sign(x) * log(a + sqrt(a * a + 1.0)); }
float radialRho(float r) {
  int kind = int(uRadial.x + 0.5);
  if (kind == 0) return r * uRadial.y;
  if (kind == 1) return exp(r / uRadial.z) - 1.0;
  if (kind == 2) return 2.0 * asinh(r / uRadial.z);
  return 2.0 * uRadial.y * atanh(min(r, 0.99995));
}
float radialR(float rho) {
  int kind = int(uRadial.x + 0.5);
  if (kind == 0) return rho / uRadial.y;
  if (kind == 1) return log(1.0 + rho) * uRadial.z;
  if (kind == 2) return sinh(0.5 * rho) * uRadial.z;
  return tanh(rho * uRadial.z);
}
float radialDr(float rho) {
  int kind = int(uRadial.x + 0.5);
  if (kind == 0) return 1.0 / uRadial.y;
  if (kind == 1) return uRadial.z / (1.0 + rho);
  if (kind == 2) return 0.5 * cosh(0.5 * rho) * uRadial.z;
  float c = cosh(rho * uRadial.z);
  return uRadial.z / (c * c);
}
// (the point of the plane, on the hyperboloid, that the picture shows at k: k in the rim's radii from the middle, y up)
vec3 radialToQ(vec2 k) {
  if (isStrip()) {
    vec2 at = uRadial.y * (uRadial.w > 0.5 ? vec2(k.y, -k.x) : k);
    float c = cosh(at.y);
    return vec3(sinh(at.x) * c, sinh(at.y), cosh(at.x) * c);
  }
  float r = length(k);
  if (r < 1e-6) return vec3(k / max(radialDr(0.0), 1e-9), 1.0);
  float rho = radialRho(min(r, 0.99995));
  return vec3((k / r) * sinh(rho), cosh(rho));
}
// (and where the picture shows a point q of the hyperboloid: in the rim's radii from the middle, y up)
vec2 radialFromQ(vec3 q) {
  if (isStrip()) {
    vec2 at = uRadial.z * vec2(arsinh(q.x * inversesqrt(1.0 + q.y * q.y)), arsinh(q.y));
    return uRadial.w > 0.5 ? vec2(-at.y, at.x) : at;
  }
  float sh = length(q.xy);
  if (sh < 1e-6) return q.xy * radialDr(0.0);
  return (q.xy / sh) * radialR(asinh(sh));
}
`;
/**
 * After it, for whoever asks after a unit: the two scales that any of the five has at the place q, in the rim's radii to a unit, the first one's, that of a step out from the middle, or straight off the strip's line, and the other's, across that; and the
 * way on the screen, y up, that the first of them goes.
 */
export const RADIAL_UNITS_GLSL = `
vec4 radialUnits(vec3 q) {
  if (isStrip()) return vec4(uRadial.z, uRadial.z * inversesqrt(1.0 + q.y * q.y), uRadial.w > 0.5 ? vec2(-1.0, 0.0) : vec2(0.0, 1.0));
  float sh = length(q.xy);
  if (sh < 1e-6) return vec4(vec2(radialDr(0.0)), 1.0, 0.0);
  float rho = asinh(sh);
  return vec4(radialDr(rho), radialR(rho) / sh, q.xy / sh);
}
`;
/**
 * And for a shutter: where a move g of the plane, a pair of complex numbers as Poincaré's disc has it, takes the place k of the strip where it slides the plane along the strip's line (slidesStrip). Every place goes as far, and the digits that the disc
 * has not for a place far along are not asked for.
 */
export const STRIP_SLIDE_GLSL = `
bool slidesStrip(vec4 g) { return isStrip() && abs(g.y) + abs(g.w) < 1e-6 * g.x; }
vec2 slidOnStrip(vec4 g, vec2 k) {
  float by = uRadial.z * log((g.x + g.z) / (g.x - g.z));
  return k + (uRadial.w > 0.5 ? vec2(0.0, by) : vec2(by, 0.0));
}
`;

/**
 * And for a painter that works out each pixel by its own point (clocks-fold-gl.js), after RADIAL_GLSL:
 *   radialPixel(k, rpx, q, dqDx, dqDy)   that point, and how far it goes for a css px to the right and for one down, where the rim's
 *                 radius has rpx of them. What lies more than 12 out, in the soft disc's last thousandth, is taken there: a card's numbers end soon after.
 *   radialPlace(s)   what the view does at a place, by the one number that its scales go by there (clocks-fold-gl.js, sizeVector: less the cosh of its way from the middle, or the sinh of its way off the
 *                 strip's line): (a unit along the first of the two and one across it, in the rim's radii; how far out the place is drawn; and that way itself)
 */
export const RADIAL_PIXEL_GLSL = `
void radialPixel(vec2 k, float rpx, out vec3 q, out vec3 dqDx, out vec3 dqDy) {
  if (isStrip()) {
    q = radialToQ(clamp(k, -12.0 * uRadial.z, 12.0 * uRadial.z));
    // (a step along the line is as much longer on the surface as the place is far off it)
    float c = sqrt(1.0 + q.y * q.y), px = uRadial.y / rpx;
    vec3 on = px * vec3(q.z, 0.0, q.x), off = px * vec3(q.x * q.y / c, c, q.z * q.y / c);
    dqDx = uRadial.w > 0.5 ? -off : on; dqDy = uRadial.w > 0.5 ? -on : -off;
    return;
  }
  float r = length(k), rho = min(radialRho(min(r, 0.99995)), 12.0), sh = sinh(rho), ch = cosh(rho);
  vec2 e = r > 1e-12 ? k / r : vec2(1.0, 0.0);
  q = vec3(e * sh, ch);
  vec3 along = vec3(e * ch, sh) / (rpx * radialDr(rho)), across = vec3(-e.y, e.x, 0.0) * ((r > 1e-5 ? sh / r : 1.0 / radialDr(0.0)) / rpx);
  dqDx = e.x * along - e.y * across; dqDy = -e.y * along - e.x * across;
}
vec4 radialPlace(float s) {
  if (isStrip()) { float far = arsinh(s); return vec4(uRadial.z, uRadial.z * inversesqrt(1.0 + s * s), uRadial.z * far, far); }
  float z = max(1.0, -s), sh = sqrt(z * z - 1.0), rho = asinh(sh), r = radialR(rho);
  return vec4(radialDr(rho), sh > 1e-3 ? r / sh : radialDr(0.0), r, rho);
}
`;

/**
 * Tell a program which radial chart is drawn: `uRadial` from a chart's geometry (chart.js, chartGeom: G.rk, G.ra, G.rn
 * where G.chartId is 5). A program that does not use the uniform, and any other chart, are left alone or told nothing.
 */
export function bindRadialUniform(gl, u, G) {
  if (!u || u.uRadial == null) return;
  if (G && G.chartId === RADIAL_ID && G.rk >= 0) gl.uniform4f(u.uRadial, G.rk, G.ra, G.rn, G.rk === STRIP && G.upright ? 1 : 0);
  else gl.uniform4f(u.uRadial, 0, 1, 1, 0);
}
