// euclid-far.js — what stands round the plane's infinity on Riemann's sphere, and by the rim of the projective disc, where the 2D painter lays a flat surface's print copy by copy (euclid-draw.js).
//
// A list of copies ends somewhere, and past that the ground was bare: a black hole, 200 px wide on the laptop, in the first pictures of every print, until the painter of one piece has its programs a fifth of a second later (domain-gl.js, which
// has the print's own mean there since his note of Tue 22 Dec 2026, 12:10, "the Riemann sphere doesn't go all the way to infinity; there's a big hole in there"); and under the Kagome for good, for that one has no Kagome. Now what lies past the
// list has the light that the print has on the whole, from the first picture on.
//
//   listEnd(p)                 how far from the middle of the plane the list of the picture p has all its copies; 0 where nothing is laid
//   coverFar(ctx, G, R, css)   the picture past that way, in the colour css, over the last copies.  underFar: the same under the lines of a weave.  farFrom: with an edge
//   lightOf(g, side)           the light that a small picture has on the average, as such a colour. (The painter makes it, of the plane round its middle: smallOf)
//   smallOf(p, G, at)          what that one is told: { o, G }. at: round another place than the plane's middle, where the list is told round that

import { PROJ_ID, RIEMANN_ID } from './chart-ids.js';
import { lightIn, lightOut } from './gl-math.js';
import { collarPlaces } from './paint-2d.js';

const TAU = 2 * Math.PI;
/** The small picture: so many px a side, and to the plane's unit at the size that a cell usually has. That is five cells and more across. */
const SIDE = 240, UNIT_PX = 24;
/** A copy is laid while its strands are so many px large (euclid-draw.js, paintCollarsEuclid), and on the projective disc no farther out than so many units. */
const LEAST_PX = 0.35;
export const PROJ_MAX_R = 18;

/** How far a line passes the middle. */
const lineOff = (l) => { const [ax, ay] = l.a || l.p, [ux, uy] = l.a && l.b ? [l.b[0] - ax, l.b[1] - ay] : l.t, d = Math.hypot(ux, uy) || 1; return Math.abs(ax * uy - ay * ux) / d; };
/** How far out these copies stand to every side: the list ends in cells of the lattice, some of them a good way past the others. */
function allRound(copies) {
  const far = new Float64Array(12);
  for (const { p: [x, y] } of copies) { const i = Math.min(11, Math.floor((6 * (Math.atan2(y, x) + Math.PI)) / Math.PI)); far[i] = Math.max(far[i], Math.hypot(x, y)); }
  return Math.min(...far);
}
const farther = (list, way) => (list || []).reduce((far, x) => Math.max(far, way(x)), 0);
/** How far a feature's bands go from its place: as they say, and else by their own points. (The Voronoi's of 2222 say nothing, and until Thu 31 Dec 2026 its first pictures had a black hole in the middle of the inverted plane, 70 px wide, and a dark rim on the projective disc.) */
const reachOf = (got) => (!got ? 0 : got.reach || farther(got.strands ? got.flat() : got, (q) => Math.hypot(q[0], q[1])));

/** How far apart these lines stand on the whole, whichever way each runs: by all of them together they crowd round infinity, where each family alone would still be told apart. */
export const apartOf = (lines) => (lines.length > 1 ? (2 * farther(lines, lineOff)) / lines.length : Infinity);

export function listEnd({ o, G, sc, byF }) {
  if (o.weave && o.weave.length) return farther(o.weave, (g) => farther(g.lines, lineOff));
  // (of what each feature lays the last copies stand as far out as its list goes, or as they are large enough to be laid; and each reaches that much back in)
  const [k, S, most] = G.chartId === PROJ_ID ? [G.Rpx / G.projR, G.projR, PROJ_MAX_R] : [(2 * G.Rpx) / G.stereoR, G.stereoR, Infinity], { commas, collar } = o;
  let end = Infinity;
  const ends = (f, reach, small = reach) => { const at = reach > 0 ? collarPlaces(sc, byF, f) : []; if (at.length) end = Math.min(end, Math.min(allRound(at), most, S * Math.sqrt(Math.max(0, (k * small) / LEAST_PX - 1))) - reach); };
  (collar || []).forEach((got, f) => ends(f, reachOf(got), got && got.strands ? Math.min(...got.map((s) => farther(s, (q) => Math.hypot(q[0], q[1])) || Infinity)) : undefined));
  ((commas && commas.polys) || []).forEach((polys, f) => ends(f, polys ? 0.83 * ((commas.size && commas.size[f]) || 0) : 0));
  return end < Infinity ? end : 0;
}

/** The outline of what lies farther out than R on the ball: a circle about the place of infinity, and where it goes round behind, the ball's own edge. False where none of it is on this side. */
function traceFar(path, { cx, cy, Rpx, stereoR, riemannView: M }, R) {
  const q = R / stereoR, c = (q * q - 1) / (q * q + 1), s = (2 * q) / (q * q + 1), z = -M[8];
  if (!(z * c + s * Math.sqrt(Math.max(0, 1 - z * z)) > 0) && !(z > c)) return false;
  for (let i = 0; i < 96; i++) {
    const a = (TAU * i) / 96, u = s * Math.cos(a), v = s * Math.sin(a), at = (r) => -c * M[3 * r + 2] + u * M[3 * r] + v * M[3 * r + 1], x = at(0), y = at(1), k = at(2) < 0 ? 1.01 / (Math.hypot(x, y) || 1) : 1;
    if (i) path.lineTo(cx + Rpx * k * x, cy - Rpx * k * y); else path.moveTo(cx + Rpx * k * x, cy - Rpx * k * y);
  }
  path.closePath();
  return true;
}

/** The colour from each of these ways out on, as strong as it says there: [[way, strength], …]. */
function layFar(ctx, G, css, steps) {
  let was = 0;
  ctx.fillStyle = css;
  for (const [far, k] of steps) {
    const path = new Path2D(), a = far / G.projR, r = (G.Rpx * a) / Math.sqrt(1 + a * a);
    if (G.chartId === RIEMANN_ID) { if (!traceFar(path, G, far)) break; }
    else { path.arc(G.cx, G.cy, G.Rpx + 2, 0, TAU); path.moveTo(G.cx + r, G.cy); path.arc(G.cx, G.cy, r, 0, TAU); }
    ctx.globalAlpha = (k - was) / (1 - was); was = k;
    ctx.fill(path, 'evenodd');
  }
  ctx.globalAlpha = 1;
}
/** All of it from that way on. */
export const farFrom = (ctx, G, R, css) => layFar(ctx, G, css, [[R, 1]]);
/** (it comes in over the last of the copies, by steps, so that no edge is seen) */
export const coverFar = (ctx, G, R, css) => layFar(ctx, G, css, [[0.85, 0.25], [0.9, 0.5], [0.95, 0.75], [1, 1]].map(([far, k]) => [R * far, k]));
/** (each line runs on to infinity, and of those that come by a place so many times as far out the list has the ones that pass the middle no farther than R: the angle whose sine that is, of a quarter turn. The light is for the rest) */
export const underFar = (ctx, G, R, css) => layFar(ctx, G, css, [1.02, 1.08, 1.17, 1.3, 1.5, 1.8, 2.3, 3.2, 5, 9].map((far) => [R * far, 1 - (2 / Math.PI) * Math.asin(1 / (1.05 * far))]));

/** The plane round its middle on a projective disc so large that it is flat there: with the print alone, and only the copies that come into it. Its bands are as wide by the plane as those of the picture that it is made for, however large that is drawn. */
export function smallOf({ o, sc }, { cellScale = 1, zoom = 1 }, at = null) {
  const k = UNIT_PX * cellScale, projR = 60 / cellScale, near = (0.75 * SIDE) / k, mid = SIDE / 2;
  const G = { chart: 'proj', chartId: PROJ_ID, subtype: 'wallpaper', W: SIDE, H: SIDE, cx: mid, cy: mid, Rpx: k * projR, RpxBase: k * projR, zoom: 1, cellScale, projR, originScale: k, scaleE: k };
  const reach = farther(o.collar, reachOf), comes = (c) => Math.hypot(c.p[0], c.p[1]) < near + reach;
  const here = (list) => (at ? list.map((c) => (c.p ? { ...c, p: [c.p[0] - at[0], c.p[1] - at[1], 1], ...(c.T && { T: c.T.map((v, i) => (i === 2 ? v - at[0] : i === 5 ? v - at[1] : v)) }) } : c)) : list);
  return {
    G, side: SIDE,
    o: {
      ...o, isBrief: false, W: SIDE, H: SIDE, cx: mid, cy: mid, Rpx: G.Rpx, scaleE: o.scaleE / (o.zoom || zoom), zoom: 1, dpr: 1, euclidGeom: G, marksOff: true, names: null, byF: null, markStats: null, commaStats: null, conesShown: null, linesShown: null, segsShown: [], glidesShown: [],
      scene: { ...sc, cones: here(sc.cones || []).filter(comes), ...(sc.rims && { rims: here(sc.rims).filter((r) => !r.p || comes(r)) }) }, weave: o.weave && o.weave.map((g) => ({ ...g, on: false, lines: g.lines.filter((l) => lineOff(l) < near) })),
    },
  };
}

export function lightOf(g, side) {
  const { data } = g.getImageData(0, 0, side, side), sum = [0, 0, 0, 0], way = Float64Array.from({ length: side }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / side) ** 2);
  // (it is no whole number of cells across, so its middle counts for more than its edges)
  for (let y = 0, i = 0; y < side; y++) for (let x = 0; x < side; x++, i += 4) { const w = way[x] * way[y]; for (let c = 0; c < 3; c++) sum[c] += w * lightIn(data[i + c] / 255); sum[3] += w; }
  return `rgb(${[0, 1, 2].map((c) => Math.round(255 * lightOut(sum[c] / sum[3]))).join(',')})`;
}
