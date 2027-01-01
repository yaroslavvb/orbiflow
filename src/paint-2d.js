// paint-2d.js — what the 2D painters share (disc-paint-2d.js, euclid-draw.js, sphere-draw.js, disc-paint-sphere.js), and
// the WebGL overlays with them: how a chart is opened, its rim and its shade, the outline of a comma, a collar's tiers, a
// woven pile, a chosen line, marks that fade out.

import { projectInto, bandLineScale } from './chart.js';
import { markTurn, marked, isRingOrder, MARK_UNIT, MARK_SHAPE_MIN, MARK_BADGE_MIN, MARK_FADE_MULTS, MARK_FILL, markFadeBucket, markMost, markRefScale, markRim, largeMarkSize, plainMarkSize, isPort, isBend, litApart, LIT_MIRROR, glowInk, glowOver, markGlowInk, rimInk } from './marks.js';
import { commaRoundKeep } from './chain-gl-geom.js';
import { UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID, RIEMANN_ID } from './chart-ids.js';
import { goesByLine, radialMost } from './radial-chart.js';
import { isStripGeom } from './strip-chart.js';
import { holeRadius, isRingGeom } from './ring-chart.js';
import { ballOf, edgeAt } from './ball-near.js';
import { deepRimInSight, layDeepRim } from './hyp-deep-zoom.js';
import { strokeWithChart } from './pane-shutter.js';
import { globeShade } from './gl-utils.js';

export const TAU = 2 * Math.PI;

/** The largest circle that a canvas is given, px: its numbers have 24 bits, and this one is 0.03 px off there. */
const CIRCLE_MOST = 5e5;
const isHuge = (G) => G.chartId === RIEMANN_ID && G.Rpx > CIRCLE_MOST;
/** The disc that a chart ends at (G: its geometry, euclid-chart.js), laid on a canvas's path. Of Riemann's sphere that is zoomed in on past that largest circle, what the picture has of it: the points of its edge, and round by the inside; or all of the picture. */
export function layDisc(ctx, G) {
  const N = isHuge(G) ? ballOf(G) : null, edge = N && edgeAt(N, G.W, G.H);
  if (!N) { ctx.arc(G.cx, G.cy, G.Rpx, 0, TAU); return; }
  if (!edge) { ctx.rect(0, 0, G.W, G.H); return; }
  const r = Math.hypot(...N.p), far = (4 * Math.hypot(G.W, G.H)) / r, inward = ([x, y]) => [x - far * N.p[0], y + far * N.p[1]];
  [...edge, inward(edge.at(-1)), inward(edge[0])].forEach(([x, y], i) => { if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath();
}
/** The rim of such a disc: strokeRim's, or of so large a ball the line of its edge through the picture, where there is one. */
export function strokeDisc(ctx, G, width, dark) {
  if (!isHuge(G)) { strokeRim(ctx, G.cx, G.cy, G.Rpx, width, dark); return; }
  const edge = edgeAt(ballOf(G), G.W, G.H);
  if (edge) strokeWithChart(ctx, (pen) => edge.forEach(([x, y], i) => { if (i) pen.lineTo(x, y); else pen.moveTo(x, y); }), width, rimInk(dark));
}

/**
 * Begin the picture of a flat chart (the sphere's, or one of the plane's projected ones): clip to its disc, or to the
 * window, on the ground's colour, or, where `ground` is null, over what is painted there already.
 */
export function openChart(ctx, G, disc, ground) {
  ctx.save();
  ctx.beginPath();
  if (disc) layDisc(ctx, G); else ctx.rect(0, 0, G.W, G.H);
  if (ground !== null) { ctx.fillStyle = ground; ctx.fill(); }
  ctx.clip();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
}

/**
 * The rim of a picture: the disc's circle (cx, cy, Rpx), or with isUhp the half-plane's edge, the line y = y0 across
 * the width W. 1.2 px wide in the hyperbolic charts, 1.3 on the sphere's discs and the projected flat charts. (disc.js's
 * kept rim of the hyperbolic plane is written out still: test/pane-tape.test.js spoils that text to prove its tape;
 * sphere-gl.js lays the globe's rim with the same ink in GL.)
 */
/** The other rim of a tube's ring, its hole's (ring-chart.js); of any other view G nothing. */
export const strokeHole = (ctx, G, width, dark) => { if (isRingGeom(G)) strokeRim(ctx, G.cx, G.cy, holeRadius(G), width, dark); };
export function strokeRim(ctx, cx, cy, Rpx, width, dark, isUhp = false, y0 = 0, W = 0, isBand = false, yTop = 0, bandUpright = false, xLeft = 0, xRight = 0, H = 0) {
  if (!isUhp && !isBand && Rpx > 1e6) return;
  // (it goes nowhere but where a hand zooms: then it goes through the shutter as the picture in it does, pane-shutter.js)
  strokeWithChart(ctx, (pen) => {
    if (isUhp) { pen.moveTo(0, y0); pen.lineTo(W, y0); }
    else if (isBand) {
      if (bandUpright) { pen.moveTo(xLeft, 0); pen.lineTo(xLeft, H); pen.moveTo(xRight, 0); pen.lineTo(xRight, H); }
      else { pen.moveTo(0, y0); pen.lineTo(W, y0); pen.moveTo(0, yTop); pen.lineTo(W, yTop); }
    }
    else pen.arc(cx, cy, Rpx, 0, TAU);
  }, width, rimInk(dark));
}

/** … and past 16 times, where the camera tells it (G: disc.js, hypGeom). Until Mon 28 Dec 2026 the picture had none there, and the line went out in the one picture in which a zoom by the rim passed 16. */
export function strokeDeepRim(ctx, { deep, W, H }, width, dark) {
  if (deepRimInSight(deep, W, H)) strokeWithChart(ctx, (pen) => layDeepRim(pen, deep, W, H), width, rimInk(dark));
}

/** The shade of a ball, in steps from its middle to its limb; how much of it leans toward the light; and the gray that brightens all of it at the end ('color-dodge' divides by what is left of one). */
const LIMB_STEPS = 16, LEAN = 0.0495, BRIGHTER = 18, BRIGHT = 255 / (255 - BRIGHTER);
/**
 * The shade of Riemann's sphere over what is painted on it, by the one law that the card has (gl-utils.js, GLOBE_SHADE_GLSL), to a 255th of it: each colour is a third of a tenth brighter toward the upper left, and a fifth to a tenth darker at
 * the limb, by night and by day. It is black over the ball, by how far out a place lies and then by the way across, and all of it brighter after that. seen: how large the picture is, [W, H], for a ball so large that a canvas
 * has no digits for its circles: there all of the picture is as its middle.
 * (Until Tue 29 Dec 2026 a law of its own had a third of black at the limb by night. This canvas has the first pictures after a press, while the card's programs are made, and the ball grew lighter as the card took over)
 */
export function shadeLimb(ctx, cx, cy, Rpx, seen = null) {
  const black = (left) => `rgba(0,0,0,${Math.max(0, 1 - left).toFixed(4)})`, lay = (ink) => { ctx.fillStyle = ink; if (seen && Rpx > CIRCLE_MOST) ctx.fillRect(0, 0, ...seen); else ctx.fillRect(cx - Rpx, cy - Rpx, 2 * Rpx, 2 * Rpx); };
  if (seen && Rpx > CIRCLE_MOST) {
    const x = (seen[0] / 2 - cx) / Rpx, y = (cy - seen[1] / 2) / Rpx;
    lay(black(globeShade(x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y))) / BRIGHT));
  } else {
    const out = ctx.createRadialGradient(cx, cy, 0, cx, cy, Rpx), d = Rpx * Math.SQRT1_2, across = ctx.createLinearGradient(cx + d, cy + d, cx - d, cy - d);
    for (let k = 0; k <= LIMB_STEPS; k++) { const a = (k / LIMB_STEPS) * (Math.PI / 2); out.addColorStop(Math.sin(a), black((globeShade(0, 0, Math.cos(a)) * (1 + LEAN)) / BRIGHT)); }
    across.addColorStop(0, black((1 - LEAN) / (1 + LEAN))); across.addColorStop(1, black(1));
    lay(out); lay(across);
  }
  ctx.save(); ctx.globalCompositeOperation = 'color-dodge'; lay(`rgb(${BRIGHTER},${BRIGHTER},${BRIGHTER})`); ctx.restore();
}

const beyond = (room, ax, ay, bx, by, W, H) => (ax < -room && bx < -room) || (ax > W + room && bx > W + room) || (ay < -room && by < -room) || (ay > H + room && by > H + room);
/**
 * Do the two ends of a stretch both lie beyond one side of the picture, so far that nothing of it comes in? It is drawn 24 px round the picture, and it bends towards that by half the way
 * between its ends at the most. (Until Fri 25 Dec 2026 the 24 px were all, and a mirror that runs from one corner at infinity to another was left out wherever both of them lay beyond one side
 * of a picture that it crosses: half of ∗∞∞∞'s in the band at 1.1 times, nearly all of ∗∞∞∞∞'s in the half-plane beside a cusp, some in the disc.)
 */
export const bothBeyond = (ax, ay, bx, by, W, H) => beyond(24, ax, ay, bx, by, W, H) && beyond(24 + 0.5 * Math.hypot(bx - ax, by - ay), ax, ay, bx, by, W, H);
/** How much wider than the line itself the glow of a chosen one is, px. */
export const GLOW_WIDE = 4.7;
/** Stroke a chosen line: its glow, then the line. */
export function strokeChosen(ctx, path, width, ink, dark) {
  ctx.lineWidth = width + GLOW_WIDE; ctx.strokeStyle = glowInk(dark); ctx.stroke(path);
  ctx.lineWidth = width; ctx.strokeStyle = ink; ctx.stroke(path);
}
/** The same as a look for strokeBy (pane-shutter.js). */
export const chosenLook = (width, ink, dark, pen = 1) => ({ width: pen * width, edge: pen * GLOW_WIDE, core: ink, halo: glowInk(dark) });

// A comma is an outline of some thirty points (commas.js), and drawn with straight sides the round of its head shows
// six of them (his note, Fri 4 Dec 2026: "The commas look slightly unpleasant, I can see angles, find a way to make
// it smoother"). A copy this many px large or more is drawn as a curve instead: from the middle of each side to the
// middle of the next, bent towards the corner between them (a quadratic with the corner as its control point). The
// curve touches every side at its middle, so the round of the head, six sides to the half turn, becomes a circle to
// one part in a thousand; the tail's tip, where the outline has the same point twice, stays a point. It costs two additions a
// point and no square root (the closed Catmull-Rom spline of the pane was measured first: half as much again on a
// flat pattern's paint). A smaller copy's sides are under 2 px long, where a corner cannot be told from a curve: it
// keeps its straight sides, so the thousands of small ones near the rim cost what they did.
// And a curve needs fewer points than straight sides do: along a comma's two long sides, which turn 5 to 10 degrees
// a point, every second or third point carries it (roundKeep), so a comma is some twenty curves where it was thirty
// lines, and the picture paints as fast as it did.
export const COMMA_ROUND_PX = 3.5;
const ROUND_KEEP = new WeakMap();

/** Which points of a closed outline its curve is led by (chain-gl-geom.js commaRoundKeep), worked out once for an outline. */
export function roundKeep(poly, hyp = false) {
  let keep = ROUND_KEEP.get(poly);
  if (!keep) ROUND_KEEP.set(poly, keep = Int16Array.from(commaRoundKeep(poly, hyp)));
  return keep;
}

/**
 * An outline of thousands in one path is shut by a line to where it began, and never by closePath(): that has Chrome look over all that the
 * path holds by then, so that a list of copies takes as long as the square of its length. The Quotient of 333 on the inverted plane, 8 times in,
 * held the page for 6.6 s, all but a tenth of a second of it here, and a fill cannot tell the two apart (Mon 28 Dec 2026).
 */
export const shutAt = (path, x0, y0) => path.lineTo(x0, y0);

/**
 * The curve of a closed outline, for a test or another drawer: path gets moveTo and quadraticCurveTo.
 * xs, ys: the outline's n points in px (a point given twice running stays a corner).
 */
export function roundOutline(path, xs, ys, n) {
  if (n < 3) { for (let i = 0; i < n; i++) { if (i) path.lineTo(xs[i], ys[i]); else path.moveTo(xs[i], ys[i]); } if (n > 1) shutAt(path, xs[0], ys[0]); return; }
  const mx0 = (xs[0] + xs[1]) / 2, my0 = (ys[0] + ys[1]) / 2;
  path.moveTo(mx0, my0);
  for (let i = 1; i < n; i++) { const j = i + 1 === n ? 0 : i + 1; path.quadraticCurveTo(xs[i], ys[i], (xs[i] + xs[j]) / 2, (ys[i] + ys[j]) / 2); }
  path.quadraticCurveTo(xs[0], ys[0], mx0, my0);              // (it is shut by that: shutAt)
}

/** How much of the window (its shorter side, minDim px) a comma's box takes: the most of all is kept, for the page's comma-screen-fill. */
export function noteSpan(commaStats, minX, maxX, minY, maxY, minDim) {
  const span = Math.max(maxX - minX, maxY - minY) / minDim;
  if (span > (commaStats.maxSpanFrac || 0)) commaStats.maxSpanFrac = span;
}

/** A feature's commas, all in one path: the dark ones that lie `under` the others, or its own, lit when it is chosen. */
export function paintFigures(ctx, path, color, under, chosen, { edge, dark, over }) {
  if (under) { ctx.fillStyle = edgeInk(color, edge); ctx.fill(path); return; }
  if (chosen) { ctx.strokeStyle = markGlowInk(dark); ctx.lineWidth = over ? 3.2 : 5; ctx.stroke(path); }
  if (!over) { ctx.fillStyle = color; ctx.fill(path); }
}

// The ink of the lines to a corner at infinity, by how far they are drawn from the corner's place on the rim: none
// within some r0, all of `ink` from r1 = r0 sqrt(ratio) on, and between the two as the room a line has there, which
// goes as the square of that distance (see where the mirror of a crown is drawn). As the colour stops of a radial
// gradient from r0 to r1; null for an ink that is not written rgb(...) or rgba(...): its lines are drawn in full.
// `least` (0 to FADE_LEVELS): the lines keep that many parts in FADE_LEVELS of their ink wherever they are.
export const FADES = new Map(), FADE_LEVELS = 8;
export function fadeStops(ink, ratio, least = 0) {
  const key = ink + '|' + ratio + '|' + least;
  let stops = FADES.get(key);
  if (stops !== undefined) return stops;
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(ink);
  stops = null;
  if (m) {
    const q = Math.sqrt(ratio), full = m[4] === undefined ? 1 : +m[4], N = 8;
    stops = [];
    for (let i = 0; i <= N; i++) { const t = i / N, u = 1 + t * (q - 1); stops.push([t, `rgba(${m[1]},${m[2]},${m[3]},${(full * Math.max(least / FADE_LEVELS, (u * u - 1) / (ratio - 1))).toFixed(4)})`]); }
  }
  FADES.set(key, stops);
  return stops;
}

/** The line round a filled shape: its least width on the screen (px), and the least it is taken for (it is that much fainter). */
export const EDGE_MIN = 0.8, EDGE_FLOOR = 0.2;
/** A band of the weave narrower than this where it is widest (px) is left out. */
export const BAND_MIN = 0.6;

const mixHex = (a, b, t) => {
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};
/** The ink of a coloured shape's dark edge: its colour, most of the way to the theme's edge colour. */
export const edgeInk = (col, edge) => mixHex(col, edge, 0.62);
/** A band laid as two shapes: its dark edge, then the band in its colour. */
export function fillBand(ctx, rim, body, col, edge) {
  ctx.fillStyle = edgeInk(col, edge); ctx.fill(rim);
  ctx.fillStyle = col; ctx.fill(body);
}

/**
 * The weave's widths, of a band `half` wide to each side: its dark edge's, its glow's when it is chosen, and the gap's
 * that it cuts into the bands below it. In the plane each is a little wider besides, by the screen (pxE: how many css
 * pixels a unit is drawn; Infinity in the hyperbolic plane, where nothing is added).
 */
export const BAND_RIM = 1.34, BAND_GLOW = 2.3;
export const rimHalf = (half, pxE) => half * BAND_RIM + 0.55 / pxE;
export const glowHalf = (half, pxE) => half * BAND_GLOW + 2 / pxE;
export const gapHalf = (half, gap, pxE) => rimHalf(half, pxE) + half * gap + 0.6 / pxE;
/** Is a band of the hyperbolic weave, `half` wide to each side of the line whose normal is n, left out: too narrow to draw, or beside the half-plane's window? */
export function bandLeftOut(G, W, Rpx, n, half) {
  if (G.chartId === BAND_ID) return 2 * half * bandLineScale(G, n, 60) < BAND_MIN;
  if (G.chartId === UHP_ID) return uhpBandLeftOut(G, W, G.cosA * n[0] - G.sinA * n[1], G.sinA * n[0] + G.cosA * n[1], n[2], half);
  // (a radial view: at the line's point nearest the middle, where the way across it runs along the radius, or a little farther out)
  if (goesByLine(G)) return 2 * half * G.S < BAND_MIN;                // (on its line)
  if (G.chartId === RADIAL_ID) return 2 * half * G.Rpx * radialMost(G.rk, G.ra, Math.asinh(Math.abs(n[2])), half) < BAND_MIN;
  return 2 * half * Rpx < BAND_MIN * ((G.chartId === KLEIN_ID ? 0 : 1) + Math.sqrt(1 + n[2] * n[2]));
}
/** The same in the half-plane, of a normal turned as the picture is. */
export function uhpBandLeftOut(G, W, nx, ny, nz, half) {
  const a = nz - ny, absA = Math.abs(a);
  if (absA <= 1e-7) return false;
  const rc = 1 / absA, uc = nx / a, ro = rc * Math.cosh(2.5 * half);
  return 2 * half * G.S * rc < BAND_MIN || G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20;
}
/** A part of a woven pile over what is painted already: the gap round it in the ground's colour, its dark edge, then itself. */
export function paintOver(ctx, q, col, ground, edge) {
  ctx.fillStyle = ground; ctx.fill(q.halo);
  fillBand(ctx, q.rim, q.body, col, edge);
}
/** A woven pile's groups { g, halo, rim, body, any }, the lowest first; the chosen (g.on) are left for paintChosenBands. */
export function paintPile(ctx, pile, ground, edge) {
  let below = false;
  for (const q of pile) {
    if (q.g.on || !q.any) continue;
    if (below) paintOver(ctx, q, q.g.color, ground, edge); else fillBand(ctx, q.rim, q.body, q.g.color, edge);
    below = true;
  }
}
/** The chosen groups of a woven pile: over everything, in the glow of a chosen collar. */
export function paintChosenBands(ctx, pile, edge, dark) {
  for (const q of pile) {
    if (!q.g.on || !q.any) continue;
    ctx.fillStyle = glowInk(dark); ctx.fill(q.glow);
    fillBand(ctx, q.rim, q.body, q.g.color, edge);
  }
}

/** No points, lines or strands. */
export const NONE = Object.freeze([]);
export const NOBODY = new Set();
/** How many features a draw paints: as many as have names, or, before there are any, as the collar has. */
export const featureCount = (o) => (o.colors && o.colors.length && o.names ? o.names.length : o.collar ? o.collar.length : 0);
/** The copies of each of the n features in a scene. */
export function conesByFeature(sc, n) {
  const byF = Array.from({ length: n }, () => []);
  for (const c of (sc && sc.cones) || []) if (c && c.f >= 0 && c.f < n) byF[c.f].push(c);
  return byF;
}
/** Where a feature's collar is laid: at its copies (byF[f]), and at its rims, which the scene gives in `rims` (a mirror's or a neck's rim is laid along its line turn by turn). */
export const collarPlaces = (sc, byF, f) => (sc && sc.rims && sc.rims.length ? (byF[f] || NONE).concat(sc.rims.filter((c) => c.f === f)) : (byF[f] || NONE));

export function recordMarkStat(markStats, ord, x, y, r, ang, corner) {
  markStats.n[ord] = (markStats.n[ord] || 0) + 1;
  if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) {
    markStats.big[ord] = { x, y, r, ang, corner: !!corner };
  }
}

/** Which rings to draw of rings `gap` px apart: every one, or, where two would stand less than seven pixels apart, every second one, and so on. */
export const ringStep = (gap) => (gap >= 7 ? 1 : gap >= 3.5 ? 2 : gap >= 1.75 ? 4 : 8);
/** A step along a strand: `want` points, brought down to 8, 4, 2 or 1. */
export const strideOf = (want) => (want >= 8 ? 8 : want >= 4 ? 4 : want >= 2 ? 2 : 1);

/**
 * The points' marks of a picture, gathered so that all of one look are one path: how strong they are (`mult`, one of the three steps of the fade), how wide the line round them is (`rim`, by quarters of a px: marks.js, markRim), and whether they are `lit`.
 * add(m, alpha): a mark { c, r, … } of that strength; each(f): f(list, look) for each look.
 */
export function marksByLook(most) {
  const looks = new Map();
  return {
    add(m, alpha) {
      const step = markFadeBucket(alpha), rim = Math.max(1, Math.round(4 * markRim(m.r, most))), lit = !!m.c?.lit, key = 64 * (2 * step + lit) + rim, look = looks.get(key);
      if (look) look.list.push(m); else looks.set(key, { list: [m], mult: MARK_FADE_MULTS[step], rim: rim / 4, lit });
    },
    each(f) { for (const look of looks.values()) f(look.list, look); },
    get any() { return looks.size > 0; },
  };
}
/**
 * The lines of a picture painted, `paint(p)`, p.linesShown and p.segsShown among what it is told; and those of a mirror that is lit over the others, in the yellow (gen-omit.js). What the painter notes of the lines that it has drawn is told of all of them (p.generatorStroke, p.genStroked).
 */
export function paintLitApart(p, paint) {
  const apart = litApart({ lines: p.linesShown, segs: p.segsShown });
  if (!apart) { paint(p); return; }
  const { linesShown, segsShown } = p, own = (of) => ({ linesShown: of.lines, segsShown: of.segs });
  paint(Object.assign(p, own(apart.others)));
  const over = { ...p, ...own(apart.lit), glidesShown: NONE, showRungs: false, selK: NOBODY, o: { ...p.o, mirrorInk: LIT_MIRROR } };
  paint(over);
  Object.assign(p, { linesShown, segsShown, generatorStroke: p.generatorStroke || over.generatorStroke, genStroked: p.genStroked || over.genStroked });
}

/** Fill the points' marks of one look (marksByLook), `inks` theirs (marks.js, markInks): the line round them, with sharp corners as the card has it (chain-gl-shaders.js, CONE_FS), then themselves. */
export function fillMarks(ctx, path, { mult, rim }, inks) {
  const join = ctx.lineJoin;
  ctx.lineJoin = 'miter'; ctx.lineWidth = rim; ctx.strokeStyle = inks.rim; ctx.globalAlpha = mult; ctx.stroke(path); ctx.lineJoin = join;
  ctx.fillStyle = inks.ink; ctx.globalAlpha = MARK_FILL * mult; ctx.fill(path);
  ctx.globalAlpha = 1;
}

/** Do these collars lie under the commas (a print whose collar is an outline alone: prints.js), and not over them? */
export const outlinesFirst = (collar) => !!(collar && (collar.outlineOnly || (Array.isArray(collar) && collar.some((c) => c && c.outlineOnly))));

/** The strokes of one width, that nearest to w of so many (each is a call of the canvas): bucketStep of them to its double. */
export function bucketInMap(map, w, invLn2, bucketStep) {
  const b = Math.round(Math.log(w) * invLn2);
  let entry = map.get(b);
  if (!entry) { entry = { b, w: Math.pow(2, b / bucketStep), d: new Path2D() }; map.set(b, entry); }
  return entry;
}
/**
 * The same, for a picture that the card is to take over: from WIDE_FROM px on they go by so many px, for a band of 90 px was laid up to 5 px too wide or too narrow until Thu 31 Dec 2026, and those of Klein's disc are that wide at four times; between half
 * a px and THIN_TO by a fifth of one, for nobody sees less in the second that it stands, and below that by a quarter of itself. (The pictures that this canvas keeps, as those of the ring, go by the steps that they had)
 * finer: so many steps for one, for the band that is chosen (LIT_FINER): its glow goes on beside it by nine tenths of its width, and there a step is twice as large, against the ground.
 */
const WIDE_FROM = 12, WIDE_STEP = 1.4, THIN_TO = 2.4, THIN_STEP = 0.2, FAINT_STEP = 3;
export const LIT_FINER = 3;
export function bucketAsCard(map, w, invLn2, bucketStep, finer = 1) {
  const step = WIDE_STEP / finer, kind = w >= WIDE_FROM ? 3 : w >= THIN_TO ? 2 : w >= 0.5 ? 1 : 0, n = kind === 3 ? Math.round(w / step) : kind === 2 ? Math.round(Math.log(w) * finer * invLn2) : kind ? Math.round(w / THIN_STEP) : Math.round(Math.log2(w) * FAINT_STEP), b = 1000 * kind + n;
  let entry = map.get(b);
  if (!entry) { entry = { b, w: kind === 3 ? n * step : kind === 2 ? Math.pow(2, n / (finer * bucketStep)) : kind ? n * THIN_STEP : Math.pow(2, n / FAINT_STEP), d: new Path2D() }; map.set(b, entry); }
  return entry;
}

/** One colour of a collar: its ribbons, its thin dark lines ('edge') and its plain lines, each by width (bucketInMap), its filled shapes, and the outlines of ribbons that grow along their way (tierWide). */
const newTier = () => ({ buckets: new Map(), lines: new Map(), plains: new Map(), body: null, wide: null });
const turnsRound = new WeakMap();
/**
 * Which way round a filled outline runs, less than 0 with the clock; and is its copy at T laid from the last point to the first? All that a tier fills is one path, and where two outlines in it that run round opposite ways lie over one another they cancel,
 * and the ground shows. So all run the same way round. (A stone that a crosscap closes is two mirrored halves, and one that goes past a crown's neck has a part on either side of that: the two overlap by a hair. Until Thu 31 Dec 2026 each such stone had
 * a black line through its middle in the first pictures, before the card has its painter: 2.7 px on the band of ×××.)
 */
export function wayRound(poly) {
  let way = turnsRound.get(poly);
  if (way === undefined) {
    way = 0;
    for (let i = 0, n = poly.length; i < n; i++) { const p = poly[i], q = poly[i + 1 < n ? i + 1 : 0]; way += (p[0] * q[1] - q[0] * p[1]) / ((p[2] ?? 1) * (q[2] ?? 1)); }
    turnsRound.set(poly, way);
  }
  return way;
}
export const runsBack = (way, T) => way < 0 !== T[0] * T[4] - T[1] * T[3] < 0;
/** Where a strand of this look is laid in a tier: a line of some width into tierMap, a filled shape into tierBody. */
export const tierMap = (t, look) => (look === 'edge' ? t.lines : look === 'plain' ? t.plains : t.buckets);
export const tierBody = (t) => t.body || (t.body = new Path2D());
/** The ribbons themselves and the same with their dark edge, filled. */
export const tierWide = (t) => t.wide || (t.wide = { edge: new Path2D(), body: new Path2D() });

/**
 * The tiers of a feature's collar, one to each colour it is painted in (byCol, in the order the colours came). A collar
 * of one colour has one, `base`, under `col`. In one of many a strand takes, copy by copy, the coset's colour or that of
 * the side the copy shows (viewFlip: the picture itself is turned over), and base is a tier that is not painted.
 * (asSeen: the colour is that of the hand as it is seen, as the card's painters have it, so a picture from behind has the other ones: the Pinwheels, where a blade's sense and its colour are one thing.)
 * of(poly, c): the tier of the strand poly at the copy c.
 */
export function collarTiers(got, strands, col, viewFlip) {
  const flipCol = got.flipColor || null, cosetCols = got.cosetColors || null, base = newTier(), byCol = new Map();
  const many = !!(flipCol || cosetCols || strands.some((s) => s && (s.color || s.flipColor)));
  if (!many) { byCol.set(col, base); return { base, byCol, many, of: () => base }; }
  const colOf = (poly, c) => {
    if (cosetCols && c.coset !== undefined) return cosetCols[c.coset % cosetCols.length];
    const T = c.T, flipped = (T[0] * T[4] - T[1] * T[3] < 0) !== (viewFlip && !got.asSeen);
    return flipped ? (poly.flipColor || flipCol || poly.color || col) : (poly.color || col);
  };
  const of = (poly, c) => {
    const key = colOf(poly, c);
    let t = byCol.get(key);
    if (!t) byCol.set(key, (t = newTier()));
    return t;
  };
  return { base, byCol, many, of };
}

/** What is laid in the tiers `from` (byCol) is laid in those of `into` too. */
export function layTiers(into, from) {
  for (const [col, tier] of from) {
    const to = into.get(col);
    for (const kind of ['buckets', 'lines', 'plains']) for (const [b, one] of tier[kind]) { const own = to[kind].get(b); if (own) own.d.addPath(one.d); else to[kind].set(b, { ...one, d: new Path2D(one.d) }); }
    if (tier.body) tierBody(to).addPath(tier.body);
  }
}

/**
 * How much of a dark stroke the canvas lays by day where the card is to have it a moment later. Where a line covers a part of one of the screen's points the card mixes the two in linear light, and the canvas in the screen's own numbers: there a thin line comes
 * out paler, by half where it is half a point wide, and a broad one as if either side of it stood a sixth of a point farther in. So has it the folding painter, whose picture of one piece is made that much smaller in linear light; the strands' painter
 * mixes a picture that stands as this canvas does. (Until Thu 31 Dec 2026 the small copies by the rim of a disc were a dark ring by day in the first pictures, which went pale at
 * once as the card's came: the Voronoi of 433 differed by a third of white there. By night, light on dark, the two are a fifth of a point apart, and nobody sees it)
 *   ribbonByDay(w, side, px)   a band w css px wide over its dark edge, which is `side` wider, px points to the css px: [how much wider the edge is to be, how strong; how much wider the band, how strong]
 *   lineByDay(w, px)           a line alone: [how much wider, how strong]
 */
export function ribbonByDay(w, side, px) {
  const r = side / Math.max(1e-6, w), wide = w * px;
  return side * px < 0.95 ? [0, Math.min(1, 0.16 + 0.3 * r + (0.1 + 0.17 * r) * wide), 0, Math.min(1, 0.25 + 0.4 * wide)] : [-0.36 / px, 1, -0.05 / px, 1];
}
export const lineByDay = (w, px) => (w * px < 1.2 ? [0, 0.47 + 0.24 * w * px] : [-0.3 / px, 1]);
const AS_THEY_ARE = [0, 1, 0, 1];
/** How much wider than itself a band w px wide is with its dark edge: by a third, and by 1.1 px at the least; a fine one by half of itself where it has less room than that. (chain-gl-shaders.js, RIBBON_WIDTH_GLSL: add) */
const sideOf = (w, fine) => (fine ? Math.max(w * 0.34, Math.min(1.1, 0.55 * w)) : Math.max(1.1, w * 0.34));
/** ... in parts of its width, for a band that is `px` wide in the folding painter's piece: in a small copy the edge is as much thinner as the band is. */
export const sideInPiece = (px, fine) => sideOf(px, fine) / px;

/**
 * Paint a collar's tiers: under them all the glow of a chosen feature (sel), then what is filled, in every colour, and then the lines, colour by colour. fine: a ribbon thinner than half a pixel is drawn that much
 * fainter. A bucket's `side`: how much wider its bands are with their dark edges, in parts of their width, where the folding painter is to have them (sideInPiece). px: of a picture that the card is to take over by day, the screen's points to a css px; else 0. (A line between two tiles is as wide into the one as into the other, and the colours come in the order of the copies' list. Until Sat 26 Dec 2026 each colour's shapes were filled right before its own
 * lines: where the first copy listed was the dark one of a mirrored pair, or the first piece a dark one, the light tiles lay over half of every line of the Quotient, on a page without WebGL.)
 */
export function paintCollarTiers(ctx, byCol, sel, edge, dark, fine, px = 0, ground = '') {
  if (sel) {
    // (in a picture that the card is to take over a band has stretches of many widths, and in clear ink two of them that meet are a bright lens: so there the glow is whole)
    ctx.strokeStyle = ground ? glowOver(dark, ground) : glowInk(dark);
    for (const t of byCol.values()) {
      for (const bp of t.buckets.values()) { ctx.lineWidth = bp.w + Math.max(4, bp.w * 0.9); ctx.stroke(bp.d); }
      for (const bp of t.lines.values()) { ctx.lineWidth = bp.w + 5; ctx.stroke(bp.d); }
      for (const bp of t.plains.values()) { ctx.lineWidth = bp.w + 4; ctx.stroke(bp.d); }
      if (t.wide) { ctx.lineWidth = 8; ctx.stroke(t.wide.edge); }
    }
  }
  let curAlpha = 1;
  const setAlpha = (a) => { if (a !== curAlpha) { curAlpha = a; ctx.globalAlpha = a; } };
  for (const [col, { body }] of byCol) if (body) { ctx.fillStyle = col; ctx.fill(body); }
  for (const [col, { buckets, lines, plains, wide }] of byCol) {
    ctx.strokeStyle = edgeInk(col, edge);
    if (wide) { ctx.fillStyle = ctx.strokeStyle; ctx.fill(wide.edge); }
    for (const bp of buckets.values()) {
      const w = Math.max(0.5, bp.w), faint = fine || bp.side ? Math.min(1, bp.w / 0.5) : 1, side = bp.side ? w * bp.side : fine ? Math.max(w * 0.34, Math.min(1.1, 0.55 * bp.w)) : Math.max(1.1, w * 0.34);
      bp.as = px ? ribbonByDay(faint * w, faint * side, px) : AS_THEY_ARE;
      setAlpha(faint * bp.as[1]);
      ctx.lineWidth = w + side + bp.as[0];
      ctx.stroke(bp.d);
    }
    for (const bp of lines.values()) {
      const [wider, strong] = px ? lineByDay(bp.w, px) : AS_THEY_ARE;
      ctx.lineWidth = Math.max(EDGE_MIN, bp.w) + wider;
      setAlpha(Math.min(1, bp.w / EDGE_MIN) * strong);
      ctx.stroke(bp.d);
    }
    ctx.strokeStyle = col;
    if (wide) { setAlpha(1); ctx.fillStyle = col; ctx.fill(wide.body); }
    for (const bp of buckets.values()) {
      setAlpha((fine || bp.side ? Math.min(1, bp.w / 0.5) : 1) * bp.as[3]);
      ctx.lineWidth = Math.max(0.5, bp.w) + bp.as[2];
      ctx.stroke(bp.d);
    }
    for (const bp of plains.values()) { const [wider, strong] = px ? lineByDay(bp.w, px) : AS_THEY_ARE; setAlpha(strong); ctx.lineWidth = bp.w + wider; ctx.stroke(bp.d); }
    setAlpha(1);
  }
}

export function projectPt2D(G, pt, hypK, isDisc, cx, cy, Rpx, scaleE, out) {
  if (!hypK) { out[0] = cx + scaleE * pt[0]; out[1] = cy - scaleE * pt[1]; out[2] = scaleE; return; }
  if (isDisc) { const k = Rpx / (1 + pt[2]); out[0] = cx + k * pt[0]; out[1] = cy - k * pt[1]; out[2] = k; return; }
  projectInto(G, pt, out);
}

/**
 * Compute mark stats (counts per order, largest per order, plain dot count) matching `paintCones`
 * for frames whose marks were drawn on WebGL2.
 */
export function computeMarkStatsFromArgs(a) {
  const out = { n: {}, big: {}, dots: 0 };
  const { conesShown, ords, markFrames, hypK, isDisc, isUhp, isBand, G, W, H, cx, cy, Rpx, scaleE, chart, uhpAngle, mu, big, over } = a;
  const unitOf = (c) => (mu && mu[c.f]) || MARK_UNIT, most = markMost(W, H);
  const kRef = markRefScale(hypK ? 'H' : 'E', G, scaleE);
  const _p = [0, 0, 0];
  for (let i = 0; i < conesShown.length; i++) {
    const c = conesShown[i];
    if (isPort(c) || isBend(c, ords)) continue;
    if (over && !(big && big.has(c.f))) continue;
    projectPt2D(G, c.p, hypK, isDisc, cx, cy, Rpx, scaleE, _p);
    const px = _p[0], py = _p[1], k = _p[2];
    if ((isUhp || isBand) && (px < -20 || px > W + 20 || py < -20 || py > G.y0 + 20)) continue;
    const isBig = !!(big && big.has(c.f));
    const ord = ords ? ords[c.f] : 0;
    const rRes = isBig ? largeMarkSize(k, kRef, unitOf(c), most) : plainMarkSize(k, kRef, unitOf(c), big, most);
    if (!(rRes.alpha > 0)) continue;
    const rr = rRes.r;
    const ring = isRingOrder(ord) && rr >= MARK_BADGE_MIN * most;
    if (!marked(ord) || rr < MARK_SHAPE_MIN || (!c.T && !ring)) { out.dots++; continue; }
    recordMarkStat(out, ord, px, py, rr, ring ? 0 : markTurn(c, markFrames, hypK, chart, uhpAngle, G), c.corner);
  }
  return out;
}
