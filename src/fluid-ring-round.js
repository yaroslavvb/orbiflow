// fluid-ring-round.js — the fluid's piece round the conformal ring of a tube (ring-chart.js): how far on it comes again, and in which inks.
//
// Eight repeats of the surface go round, and a card has seven digits: told from the top of the picture, the place of a pixel twenty units on has none of them left. But it is the place of the piece that a pixel shows which stands so many whole
// repeats nearer to the piece that stands at the top. So it is told from there (fluid-shaders-parts-h.js, screenToFoldQ), and is home at once or over one wall, where on the band it goes over five. Under an assignment of "Time + Color" the copy that stands there may have
// other inks, and show another of the piece's times. What a repeat does to them is told as a wall's change is (color-sym.js, wallCode), and a pixel makes that change as often as it was told from a repeat nearer.

import { apply, inv, mul, tx } from './hyp.js';
import { I3, maxAbsDiff3 } from './gl-math.js';
import { crossInk, inkCode, inkHome, wallCode } from './color-sym.js';
import { foldPoint } from './fluid-domain-fold.js';
import { alongRing, besideWaist, isRingChart, isRingGeom, ringRound, shorterRound } from './ring-chart.js';
import { isStripChart, isStripGeom } from './strip-chart.js';
import { goesByLine } from './radial-chart.js';

/**
 * What a program is told of a repeat of the piece round the ring (bindRingStep; after RADIAL_GLSL): the turn that it makes, or 0 where the view is no ring; the turn at which the piece's own middle stands; and what one repeat does to its inks, on and
 * back. So how many of them on from there the place k stands, in the rim's radii from the middle, y up; and the place that shows the same so many repeats nearer.
 *
 * uRingOwn: how long a repeat is in the piece, for one on the ring. That is 1, but while a slider pulls the Length the piece is of a moment ago, for up to ten pictures (slider-pace.js): then each repeat of the ring shows the whole of it, stretched by that. The
 * place at the top is in both the same share of the way round (tree.js, tubeAt), so it is what the stretch goes by. And so on the geodesic strip, by the place in the middle of its line (STRIP_TOLD_GLSL).
 */
export const RING_STEP_GLSL = `
uniform vec4 uRingStep;
uniform float uRingOwn;
int ringSteps(vec2 k) { return uRingStep.x > 0.0 ? int(round((atan(k.x, k.y + 1e-12) - uRingStep.y) / uRingStep.x)) : 0; }
vec3 ringNearer(vec2 k, int n) { return ringToQ(uRingOwn * (atan(k.x, k.y + 1e-12) - float(n) * uRingStep.x), length(k)); }`;
/** … and of the geodesic strip, after RADIAL_GLSL: the place that the piece has at k. */
export const STRIP_TOLD_GLSL = `
vec3 stripTold(vec2 k, float own) { return radialToQ(uRadial.w > 0.5 ? vec2(k.x, own * k.y) : vec2(own * k.x, k.y)); }`;

/** For the shaders, after that and COLOR_TURN_GLSL (fluid-shaders-common.js): the inks `perm` as they are n repeats of the piece on round the ring, or back. */
export const INKS_ROUND_GLSL = `
ivec3 inksRound(ivec3 perm, int n) {
  int one = int((n > 0 ? uRingStep.z : uRingStep.w) + 0.5);
  for (int i = 0; i < 64; i++) { if (i >= abs(n)) break; perm = crossInk(perm, one); }
  return perm;
}`;

/** The farthest that a repeat of the piece is looked for along the waist, in the plane's unit: past that the page's own numbers do not say that it is one. */
const FARTHEST = 17;
const NONE = Object.freeze({ turn: 0, from: 0, len: 0, there: 0, back: 0, own: 1 });

/** What a slide of the picture by `len` along the waist does to the inks of the piece, as a wall's number, or -1 where it is no symmetry of it. M: the picture to the piece. */
function inksOver(domain, M, len) {
  const h = mul(M, mul(tx(len), inv(M))), home = foldPoint(domain, [h[2], h[5], h[8]]), sym = domain.colorSym;
  // (a wall of a long piece has five digits: of f∗ at a Length of 7 the way there and home is off by a three hundredth)
  if (maxAbsDiff3(mul(home.M, h), I3) > Math.min(0.05, 2e-5 * h[8])) return -1;
  return sym ? wallCode(sym, inkCode(sym, home.colorPerm), sym.sheets ? home.colorPerm[2] : 0) : 0;
}

/** The repeat of the surface along its waist as the piece has it. (Under an assignment the surface's own piece says it, of which that one was made: fluid-domain-hyp.js.) */
const waistOf = (domain) => { const own = domain.tc ? domain.tc.base : domain; return own.waist ?? own.len; };
/** … for one that is `len` long now: 1, but while a slider is at the Length. The piece is of a moment ago then, for up to ten pictures (slider-pace.js), and has another repeat than the surface by now. (1 too for a piece that is no tube's: the last surface's.) */
const ownOf = (domain, len) => { const own = waistOf(domain) / len; return own > 0 && Math.abs(own - 1) * len >= 1e-6 ? own : 1; };
/**
 * How many times as far from the top of the ring of G, or from the middle of its geodesic strip, does a place stand in the piece as the picture shows it now? (That place is the same share of the way round in both: tree.js, tubeAt.) And the repeat itself, in
 * the plane's unit; 0 in any other view.
 *
 * On the strip each repeat but the middle one leapt with every new piece, by as many times the pull as it stands repeats from there, and in a long one its balls lay side by side, one for every new piece (its first day, Tue 29 Dec 2026).
 */
export const ownScale = (domain, G) => (domain && goesByLine(G) ? ownOf(domain, ringRound().len) : 1);
export const ownRepeat = (domain, G) => (domain && goesByLine(G) && waistOf(domain) > 0 ? waistOf(domain) : 0);
/**
 * So the ink of the piece `old` goes over to the one that a slider makes next with the shape, on the ring and on the strip, that a pixel keeps what it showed: { to, by }, the way from the picture to the new piece (fluid-loop-domain.js, computeRemapH: `over`), and
 * how many times as far along the waist as it stands from the place that is held a place of the new one goes to come to its ink. null: the ink stays where it lies, as in every other chart.
 */
export function goesWithShape(old, next, over, chart) {
  const by = over && (isStripChart(chart) || isRingChart(chart)) ? waistOf(old) / waistOf(next) - 1 : 0;
  return Math.abs(by) > 1e-7 && Number.isFinite(by) ? { to: over.to, by } : null;
}

/**
 * How the piece goes round the ring of the geometry G: { turn, the angle after which it comes again, radians, and len, the same along the waist (both 0: it does not, or not near enough); from, the angle at which the piece's own middle stands; there,
 * back: what that step does to the inks, on and back; own: how long a repeat is in the piece, for one of the ring or the strip (ownScale) }.
 *
 * It was asked for the ring's own repeat of now, which a piece of a moment ago has not: so under a slider at the Length nothing said that it goes round, and it was read from the top all the way down to the seam. There the picture was cut from rim to hole, with two
 * halves of a ball beside one another, and all of the ring but its top leapt with every new piece, by as many times the pull as a repeat stands from there (found in ff's Jets, Tue 29 Dec 2026, before anybody had the ring).
 */
export function pieceRound(domain, M, G) {
  const own = ownScale(domain, G), { len, there } = domain && M && isRingGeom(G) ? comesAgain(domain, M, { len: own * G.len, repeats: G.repeats }) : NONE;
  return len ? { turn: (G.rn * len) / own, from: (G.rn * alongRing(apply(inv(M), [0, 0, 1]))) / own, len: len / own, there, back: there ? inksOver(domain, M, -len) : 0, own } : own === 1 ? NONE : { ...NONE, own };
}
/** The least slide of the picture along the waist, a whole number of the surface's own repeats of the length `len`, that is a symmetry of the piece; and what it does to the inks. */
function comesAgain(domain, M, { len, repeats }) {
  for (let k = 1; k <= repeats && k * len <= FARTHEST; k++) { const there = inksOver(domain, M, k * len); if (there >= 0) return { len: k * len, there }; }
  return NONE;
}

/** … told to a program whose words hold RING_STEP_GLSL. */
export function bindRingStep(gl, u, round) {
  const { turn, from, there, back, own } = round || NONE;
  if (u.uRingStep != null) gl.uniform4f(u.uRingStep, turn, from, there, back);
  if (u.uRingOwn != null) gl.uniform1f(u.uRingOwn, own);
}

/**
 * After how much of the waist the fine window's picture comes again (fluid-child-plan.js, ringWindow and stripWindow), in the plane's unit, or 0: the piece in the same inks and at the same time. So of three colors it is three repeats. (What a repeat does is
 * done as often as it takes for nothing to be done: a turn, a flip or a step from sheet to sheet, fifty times at the most.) The geodesic strip has the same waist, and shows it straight (strip-chart.js). While a slider pulls, it is the piece's own repeat that counts, on both.
 */
export function windowRound(domain, M, G) {
  if (!domain || !M || !(isRingGeom(G) || isStripGeom(G))) return 0;
  const { len, there } = comesAgain(domain, M, { ...ringRound(), len: waistOf(domain) }), sym = domain.colorSym;
  if (!there) return len;
  const home = inkHome(sym).join();
  for (let j = 1, on = inkHome(sym); j <= 50; j++) { on = crossInk(sym, on, there); if (on.join() === home) return j * len; }
  return 0;
}

/**
 * A finger's stroke from the place p0 of the picture to p1, for the ink that it lays (fluid-domain-splats.js): both told from as many repeats of the piece nearer as the first stands on from its middle, the second on the side of the seam that is the nearer one;
 * and the inks that the copy there has, where `perm` are those of the piece as the picture has it. (Told from the top a step of a hand had no digit left twenty units on, and one over the seam went the whole way back round.)
 */
export function strokeNearer(domain, M, G, p0, p1, perm) {
  const { turn, from, len, there, back, own } = pieceRound(domain, M, G);
  if (!turn) return own === 1 ? { p0, p1, perm } : { p0: besideWaist(own * alongRing(p0), p0[1]), p1: besideWaist(own * alongRing(p1), p1[1]), perm };
  const x = alongRing(p0), n = Math.round((x - from / G.rn) / len), to = shorterRound(G, alongRing(p1) - x);
  let on = perm;
  if (there) for (let i = 0; i < Math.abs(n); i++) on = crossInk(domain.colorSym, on, n > 0 ? there : back);
  return { p0: besideWaist(own * (x - n * len), p0[1]), p1: besideWaist(own * (x - n * len + to), p1[1]), perm: on };
}
