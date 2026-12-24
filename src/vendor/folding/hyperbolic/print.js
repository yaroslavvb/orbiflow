// print.js — the print on the paper: The Folding's Paisley in the hyperbolic plane. Pure: no DOM.
//
// A pattern of the ORBIFOLD: a few commas (`marks`) and all their copies under the group. A comma is the union of
// the hyperbolic discs of radius sigma · w(t) along a spine, w falling from 1 at the head to a round tip: the comma of
// src/patterns/paisley.js with its spine drawn in the hyperbolic plane (the same length and the same turning, step by
// step), so two commas of one size and curl are congruent wherever they lie. An isometry carries a disc onto a disc, and
// in the Poincaré disc a hyperbolic disc is a round disc: so every copy of a comma, however far out, is a union of round
// discs in the picture, and the signed distance to the print is
//     sd(q) = min over the discs (c, r) near q of |q − c| − r        (negative inside a comma: the dark tone).
//
// The renderer (src/render3d.js, a shape print: mode 3) wants one signed-distance texture and paper coordinates. Every
// copy of the tile carries the TILE's own Poincaré coordinates as its paper coordinates (mesh.js uv), so one texture
// over a square that holds the tile prints the whole pattern, and it is the group's by construction.
//
//   marksOf(O)                      the orbifold's commas: [{ x, y, turn, sigma, e, stout, tip }] in its own frame
//   commaDiscs(mark, n)             its discs: [{ c: [x, y, w], R }]  (hyperbolic centre and radius)
//   printDiscs(O, box, pad, marks)  the round discs [x, y, r, …] of every copy that comes near the square `box`
//                                   (marks: other commas than the orbifold's own, for the tool that grows them)
//   bakePrint(O, D, { size })       -> setStyle's print: { mode: 3, A, I, O, tex: { size, data, range }, box }
//   bakeDiscs(discs, box, size)     the same print of any round discs [x, y, r, …] over the square box

import { fromDisc, toDisc, apply, mul, inv, boost, rotation, onSheet, fromKlein, dist, form } from './h2.js';
import { buildDomain } from './domain.js';

const RAD = Math.PI / 180;
/** The comma's cut, in head radii (src/patterns/paisley.js KNOBS.shape and .stout). */
export const SHAPE = Object.freeze({ L0: 4.2, L1: 5.8, turn0: 180, turn1: 70, late0: 0.4, late1: 0, taper: 1.7, tip: 0.08 });
export const STOUT = Object.freeze({ L0: 3.1, L1: 3.9, turn0: 170, turn1: 85, late0: 0.45, late1: 0.25, taper: 1.3, tip: 0.11 });

/**
 * The spine of the comma of head radius sigma (hyperbolic), curl e, in its own frame: the head's centre at the origin,
 * the tail leaving upward (+y) and curling to the left. -> { n, c: Float64Array(3 (n + 1)) hyperboloid points,
 * R: Float64Array(n + 1) hyperbolic radii, length }
 *   tip   the tip's radius in head radii, when it is to be blunter than the cut's own
 */
export function commaSpine(sigma, e, stout = 0, tip = 0, n = 144) {
  const K = stout ? STOUT : SHAPE;
  const L = K.L0 + (K.L1 - K.L0) * e, Th = (K.turn0 + (K.turn1 - K.turn0) * e) * RAD, m = K.late0 + (K.late1 - K.late0) * e, q = K.taper;
  const cEnd = Math.acos(Math.pow(K.tip, 1 / q));
  const tipB = Math.min(0.6, Math.max(K.tip, tip)), lift = (1 - tipB) / (1 - K.tip);
  const w = (t) => tipB + lift * (Math.pow(Math.cos(cEnd * t), q) - K.tip);
  const th = (t) => Math.PI / 2 + Th * ((1 - m) * t + m * t * t);
  const c = new Float64Array(3 * (n + 1)), R = new Float64Array(n + 1);
  // the frame F: the spine's point is F · origin and its heading F · (the x direction). A step: half the turn, the
  // step's length straight on, the other half of the turn.
  const d = (sigma * L) / n, ch = Math.cosh(d), sh = Math.sinh(d);
  let F = rotation(th(0));
  c[0] = 0; c[1] = 0; c[2] = 1; R[0] = sigma * w(0);
  for (let i = 1; i <= n; i++) {
    const half = (th(i / n) - th((i - 1) / n)) / 2, co = Math.cos(half), si = Math.sin(half);
    // S = Rot(half) · T(d) · Rot(half), written out
    const S = [
      co * ch * co - si * si, -co * ch * si - si * co, co * sh,
      si * ch * co + co * si, -si * ch * si + co * co, si * sh,
      sh * co, -sh * si, ch,
    ];
    F = mul(F, S);
    if (i % 24 === 0) F = tidy(F);
    c[3 * i] = F[2]; c[3 * i + 1] = F[5]; c[3 * i + 2] = F[8]; R[i] = sigma * w(i / n);
  }
  return { n, c, R, length: sigma * L };
}
// an isometry put back in shape after many products: its last column on the sheet is all the spine needs
function tidy(F) {
  const p = onSheet([F[2], F[5], F[8]]);
  F[2] = p[0]; F[5] = p[1]; F[8] = p[2];
  return F;
}

/** The discs of a mark in the orbifold's frame: [{ c, R }]. */
export function commaDiscs(mark, n = 144) {
  const S = commaSpine(mark.sigma, mark.e, mark.stout, mark.tip || 0, n);
  const B = mul(boost(fromDisc(mark.x, mark.y)), rotation(mark.turn)), out = [];
  for (let i = 0; i <= S.n; i++) out.push({ c: onSheet(apply(B, [S.c[3 * i], S.c[3 * i + 1], S.c[3 * i + 2]])), R: S.R[i] });
  return out;
}

/**
 * The commas of each orbifold, grown by dev/grow-print.mjs in its default tile (the first preset's) and pinned here,
 * so that every engine draws the same print: [x, y (the head, Poincaré coordinates in the kaleidoscope's frame before
 * its `turn`), turn, sigma (the head's hyperbolic radius), e (curl), stout, tip (head radii; 0: the cut's own)].
 */
export const GROWN = {
  '237': [
    [-0.09451676969, -0.01983140016, 4.207693874, 0.09171197122, 0.375, 0, 0.08434692543],
    [-0.04023405693, 0.06050568813, 3.701128078, 0.04661133888, 0, 0, 0.1659601072],
  ],
  '2223': [
    [-0.01596331307, -0.1489210765, 5.358173643, 0.226159367, 0.375, 0, 0.09049607112],
    [-0.09325691828, 0.07888019462, 1.636460327, 0.1349367272, 0.25, 0, 0.1516750449],
  ],
  '3*4': [
    [-0.001525899017, 0.1374703882, 2.338754037, 0.1266381995, 0.5, 0, 0.08080711127],
    [0.03641257961, 0.002635041334, 2.657725198, 0.04670097651, 1, 1, 0.2191231928],
    [0.04823263311, 0.2410405176, 2.445452552, 0.03448163295, 0, 1, 0.2967744333],
  ],
  '*237': [
    [-0.05317074208, -0.01015968582, 4.336074453, 0.0610127733, 0.375, 0, 0.08965190469],
    [-0.1053926536, -0.03031635217, 0.7575423109, 0.03234399367, 0, 1, 0.1691167576],
    [-0.01450560023, 0.03362683839, 4.714375688, 0.02310052917, 1, 1, 0.2367872743],
  ],
};

const markCache = new Map();
export function marksOf(O) {
  if (markCache.has(O.id)) return markCache.get(O.id);
  const rows = GROWN[O.id] || fallback(O), t = O.turn || 0, co = Math.cos(t), si = Math.sin(t);
  // the rows are in the kaleidoscope's frame before it is turned (orbifolds.js `turn`): the print turns with it
  const marks = rows.map((r) => ({ x: co * r[0] - si * r[1], y: si * r[0] + co * r[1], turn: r[2] + t, sigma: r[3], e: r[4], stout: r[5] || 0, tip: r[6] || 0 }));
  markCache.set(O.id, marks);
  return marks;
}
const PAISLEY_ANGLES = 24;

function centeredSpine(sigma, e, stout, tipFloor, n) {
  const K = stout ? STOUT : SHAPE;
  const tip = Math.min(0.5, Math.max(K.tip, tipFloor / sigma));
  const S = commaSpine(sigma, e, stout, tip, n);
  const s = [0, 0, 0];
  for (let i = 0; i <= n; i++) { s[0] += S.c[3 * i]; s[1] += S.c[3 * i + 1]; s[2] += S.c[3 * i + 2]; }
  const m = onSheet(s), B = inv(boost(m)), pts = new Array(n + 1);
  for (let i = 0; i <= n; i++) pts[i] = onSheet(apply(B, [S.c[3 * i], S.c[3 * i + 1], S.c[3 * i + 2]]));
  return { n, pts, R: S.R, m, tip };
}

function sampleDomainPoints(D, seed, dInr) {
  const pts = [seed];
  const Bseed = boost(seed);
  for (const frac of [0.4, 0.8, 1.25]) {
    const r = frac * dInr, ch = Math.cosh(r), sh = Math.sinh(r);
    for (let a = 0; a < 8; a++) {
      const ang = (Math.PI * a) / 4;
      const p = onSheet(apply(Bseed, [sh * Math.cos(ang), sh * Math.sin(ang), ch]));
      if (D.contains(p, -1e-6)) pts.push(p);
    }
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const v of D.poly) {
    if (v[0] < x0) x0 = v[0]; if (v[0] > x1) x1 = v[0];
    if (v[1] < y0) y0 = v[1]; if (v[1] > y1) y1 = v[1];
  }
  const N = 11;
  for (let j = 0; j < N; j++) {
    const y = y0 + ((j + 0.5) / N) * (y1 - y0);
    for (let i = 0; i < N; i++) {
      const x = x0 + ((i + 0.5) / N) * (x1 - x0);
      if (x * x + y * y >= 0.995) continue;
      const p = fromKlein(x, y);
      if (dist(seed, p) <= 4.0 && D.contains(p, -1e-6)) pts.push(p);
    }
  }
  const k = D.verts.length;
  for (let i = 0; i < k; i++) {
    if (D.ideal?.[i]) continue;
    const a = D.verts[i], b = D.verts[(i + 1) % k];
    const targets = D.ideal?.[(i + 1) % k] ? [a] : [a, onSheet([a[0] + b[0], a[1] + b[1], a[2] + b[2]])];
    for (const q of targets) {
      for (const f of [0.35, 0.65]) {
        const p = onSheet([(1 - f) * seed[0] + f * q[0], (1 - f) * seed[1] + f * q[1], (1 - f) * seed[2] + f * q[2]]);
        if (D.contains(p, -1e-6)) pts.push(p);
      }
    }
  }
  return pts;
}

function makeLocalChecker(p, normals, placed, margin, channel) {
  const iBP = inv(boost(p));
  const localN = normals.map((n) => apply(iBP, n));
  const localP = placed.map((pd) => ({ c: apply(iBP, pd.c), R: pd.R }));
  return (turn, S) => {
    const co = Math.cos(turn), si = Math.sin(turn);
    for (let i = 0; i <= S.n; i++) {
      const q = S.pts[i], R = S.R[i];
      const rx = co * q[0] - si * q[1], ry = si * q[0] + co * q[1], rw = q[2];
      const shW = Math.sinh(R + margin);
      for (let j = 0; j < localN.length; j++) {
        const n = localN[j];
        if (rx * n[0] + ry * n[1] - rw * n[2] < shW) return false;
      }
      for (let j = 0; j < localP.length; j++) {
        const pd = localP[j];
        const chC = Math.cosh(R + pd.R + channel);
        if (-(rx * pd.c[0] + ry * pd.c[1] - rw * pd.c[2]) < chC) return false;
      }
    }
    return true;
  };
}

function fitCommaInDomain(pts, normals, placed, { margin, channel, tipFloor, curls, minSigma, maxSigma, scale }) {
  const scored = [];
  for (const p of pts) {
    let r = Infinity;
    for (let j = 0; j < normals.length; j++) r = Math.min(r, Math.asinh(form(p, normals[j])) - margin);
    for (let j = 0; j < placed.length; j++) r = Math.min(r, dist(p, placed[j].c) - placed[j].R - channel);
    if (r > minSigma * 0.9) scored.push({ p, r });
  }
  scored.sort((a, b) => b.r - a.r);
  const cands = scored.slice(0, 20);
  if (!cands.length) return null;

  const firstAngle = (checker, S) => {
    for (let a = 0; a < PAISLEY_ANGLES; a++) {
      const ang = (2 * Math.PI * a) / PAISLEY_ANGLES;
      if (checker(ang, S)) return ang;
    }
    return -1;
  };

  let best = null;
  for (const { p, r } of cands) {
    const checker = makeLocalChecker(p, normals, placed, margin, channel);
    const hiCap = Math.min(r * 0.95, maxSigma);
    if (hiCap < minSigma) continue;
    for (const e of curls) {
      const floor = best ? best.sigma * (e === 0.375 ? 0.97 : 1.02) : minSigma;
      if (floor > hiCap) continue;
      if (firstAngle(checker, centeredSpine(floor, e, floor < 0.12 * scale ? 1 : 0, tipFloor, 32)) < 0) continue;

      let lo = floor, hi = hiCap, bestAng = 0;
      for (let it = 0; it < 10; it++) {
        const mid = (lo + hi) / 2;
        const found = firstAngle(checker, centeredSpine(mid, e, mid < 0.12 * scale ? 1 : 0, tipFloor, 32));
        if (found >= 0) { lo = mid; bestAng = found; } else hi = mid;
      }
      const stout = lo < 0.12 * scale ? 1 : 0;
      let sigma = lo * 0.985;
      if (sigma < minSigma) continue;
      let Sfin = centeredSpine(sigma, e, stout, tipFloor, 96);
      if (!checker(bestAng, Sfin)) {
        sigma *= 0.95;
        if (sigma < minSigma) continue;
        Sfin = centeredSpine(sigma, e, stout, tipFloor, 96);
        if (!checker(bestAng, Sfin)) continue;
      }
      const score = sigma * (e === 0.375 ? 1.03 : e === 0.5 || e === 0.25 ? 1.01 : 1.0);
      if (!best || score > best.score) best = { p, turn: bestAng, sigma, e, stout, tip: Sfin.tip, m: Sfin.m, score };
    }
  }
  if (!best) return null;
  const G = mul(boost(best.p), mul(rotation(best.turn), inv(boost(best.m))));
  const H = onSheet([G[2], G[5], G[8]]);
  const R = mul(inv(boost(H)), G);
  const headTurn = Math.atan2(R[3], R[0]);
  const discH = toDisc(H);
  return { x: discH[0], y: discH[1], turn: headTurn, sigma: best.sigma, e: best.e, stout: best.stout, tip: best.tip };
}

/** An orbifold nobody grew a print for: a Paisley motif grown inside its fundamental domain with zero overlap. */
function fallback(O) {
  const t = -(O.turn || 0), co = Math.cos(t), si = Math.sin(t);
  const toRow = (m) => [co * m.x - si * m.y, si * m.x + co * m.y, m.turn + t, m.sigma, m.e, m.stout, m.tip];
  const seed = O.seedOf && O.presets && O.presets[0] ? O.seedOf(O.presets[0]) : O.K.inCentre;
  const D = buildDomain(O, seed);
  const scale = Math.sqrt(D.area);
  const normals = D.edges.map((e) => e.normal);
  const dInr = Math.min(...normals.map((n) => Math.asinh(form(seed, n))));
  const marginBig = Math.min(0.05 * scale, 0.25 * dInr);
  const marginSmall = Math.min(0.03 * scale, 0.16 * dInr);
  const channel = Math.min(0.07 * scale, 0.35 * dInr);
  const tipFloor = 0.02 * scale;
  const pts = sampleDomainPoints(D, seed, dInr);
  const placed = [], marks = [];

  const first = fitCommaInDomain(pts, normals, placed, {
    margin: marginBig, channel, tipFloor, curls: [0.375, 0.5, 0.25, 0.75, 0, 1],
    minSigma: Math.min(0.03 * scale, 0.12 * dInr), maxSigma: 0.35 * scale, scale,
  });
  if (!first) {
    const p = toDisc(O.K.inCentre);
    return [[co * p[0] - si * p[1], si * p[0] + co * p[1], 0.6 + t, 0.15 * Math.min(O.K.inradius, dInr), 0.75, 0, 0]];
  }
  marks.push(first);
  for (const d of commaDiscs(first, 48)) placed.push(d);

  const second = fitCommaInDomain(pts, normals, placed, {
    margin: marginSmall, channel, tipFloor, curls: [0, 0.25, 0.5, 1],
    minSigma: Math.max(0.055 * scale, 0.24 * first.sigma), maxSigma: 0.35 * scale, scale,
  });
  if (second) {
    marks.push(second);
    for (const d of commaDiscs(second, 48)) placed.push(d);
    const third = fitCommaInDomain(pts, normals, placed, {
      margin: marginSmall, channel, tipFloor, curls: [0, 0.5, 1],
      minSigma: Math.max(0.055 * scale, 0.22 * first.sigma), maxSigma: 0.35 * scale, scale,
    });
    if (third) marks.push(third);
  }
  return marks.map(toRow);
}

const discCache = new Map();
function discsOf(O) {
  if (!discCache.has(O.id)) discCache.set(O.id, marksOf(O).map((m) => commaDiscs(m)));
  return discCache.get(O.id);
}

/**
 * The round discs of the print near a square of the paper. box = [x0, y0, side]; pad: how far beyond it a disc still
 * counts. -> Float64Array of (x, y, r) triples.
 *   near   { centre: [x, y, w], radius }: only the copies within this hyperbolic disc are looked at (a large tile's
 *          square reaches the rim of the Poincaré disc, where the copies are without number, and the tile reads none
 *          of them: bakePrint)
 */
export function printDiscs(O, box, pad = 0, own = null, near = null) {
  const K = O.K, marks = own ? own.map((m) => commaDiscs(m)) : discsOf(O), out = [];
  const cx = box[0] + box[2] / 2, cy = box[1] + box[2] / 2, half = box[2] / 2 + pad;
  // how far the square reaches: the hyperbolic distance from its middle to its farthest corner (kept inside the disc)
  const lim = 0.9995;
  let reach = 0;
  const mid = fromDisc(clampDisc(cx, cy, lim)[0], clampDisc(cx, cy, lim)[1]);
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const q = clampDisc(cx + sx * half, cy + sy * half, lim), p = fromDisc(q[0], q[1]);
    reach = Math.max(reach, Math.acosh(Math.max(1, -(p[0] * mid[0] + p[1] * mid[1] - p[2] * mid[2]))));
  }
  // every mark lies within `far` of the kaleidoscope's middle (the origin), and a cell is named by where it takes it
  let far = 0;
  for (const discs of marks) for (const d of discs) far = Math.max(far, Math.acosh(Math.max(1, d.c[2])) + d.R);
  const cells = (near ? K.cellsNear(near.centre, near.radius + far + 1e-6) : K.cellsNear(mid, reach + far + 1e-6)).filter((c) => O.inG(c));
  for (const cell of cells) {
    for (const discs of marks) for (const d of discs) {
      const c = apply(cell.M, d.c), w = c[2] > 1 ? c[2] : 1, dc = Math.acosh(w), a = Math.tanh((dc - d.R) / 2), b = Math.tanh((dc + d.R) / 2);
      const l = Math.hypot(c[0], c[1]), mm = (a + b) / 2, r = (b - a) / 2, x = l > 1e-300 ? (c[0] / l) * mm : 0, y = l > 1e-300 ? (c[1] / l) * mm : 0;
      if (Math.abs(x - cx) > half + r || Math.abs(y - cy) > half + r) continue;
      out.push(x, y, r);
    }
  }
  return Float64Array.from(out);
}
function clampDisc(x, y, lim) { const l = Math.hypot(x, y); return l > lim ? [(x / l) * lim, (y / l) * lim] : [x, y]; }

/** The square of the paper a tile's print is baked over: [x0, y0, side], the tile's own box and a margin all round. */
export function printBox(D, margin = 0.09, hold = null) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  // (hold: points of the paper, [x, y, …], that the square is to hold too: a tile's collars, mesh.js)
  if (hold) for (let k = 0; k + 1 < hold.length; k += 2) { if (hold[k] < x0) x0 = hold[k]; if (hold[k] > x1) x1 = hold[k]; if (hold[k + 1] < y0) y0 = hold[k + 1]; if (hold[k + 1] > y1) y1 = hold[k + 1]; }
  const n = D.poly.length;
  for (let i = 0; i < n; i++) {
    const a = D.poly[i], b = D.poly[(i + 1) % n];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, d = toDisc(fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])));
      if (d[0] < x0) x0 = d[0]; if (d[0] > x1) x1 = d[0]; if (d[1] < y0) y0 = d[1]; if (d[1] > y1) y1 = d[1];
    }
  }
  const side = Math.max(x1 - x0, y1 - y0) * (1 + 2 * margin);
  return [(x0 + x1) / 2 - side / 2, (y0 + y1) / 2 - side / 2, side];
}

/** How many texels the texture's field reaches from an outline before it saturates. */
export const RANGE_TEXELS = 6;
/** A print's square whose corners lie within this of the middle of the Poincaré disc is baked whole. */
export const BOX_WHOLE = 0.9;
/** A tile that reaches the rim (domain.js, D.cusped): how far beyond its corners in the plane its commas are baked. */
export const PRINT_DEEP = 3.4;

/** The texels of that print (bakeDiscs): how far the middle of each lies from the nearest outline, as a byte. */
function texelsOf(discs, box, size, range) {
  const side = box[2], texel = side / size;
  const nd = discs.length / 3, G = 48, cell = side / G, hd = (cell * Math.SQRT2) / 2, start = new Int32Array(G * G + 1), count = new Int32Array(G * G);
  const span = (q) => {
    const x = discs[3 * q], y = discs[3 * q + 1], r = discs[3 * q + 2] + range;
    return [Math.max(0, Math.floor((x - r - box[0]) / cell)), Math.min(G - 1, Math.floor((x + r - box[0]) / cell)), Math.max(0, Math.floor((y - r - box[1]) / cell)), Math.min(G - 1, Math.floor((y + r - box[1]) / cell))];
  };
  const touches = (q, i, j) => Math.hypot(box[0] + (i + 0.5) * cell - discs[3 * q], box[1] + (j + 0.5) * cell - discs[3 * q + 1]) - discs[3 * q + 2] < range + hd;
  for (let q = 0; q < nd; q++) { const [i0, i1, j0, j1] = span(q); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (touches(q, i, j)) count[j * G + i]++; }
  for (let b = 0; b < G * G; b++) start[b + 1] = start[b] + count[b];
  const list = new Int32Array(start[G * G]), fill = start.slice(0, G * G);
  for (let q = 0; q < nd; q++) { const [i0, i1, j0, j1] = span(q); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (touches(q, i, j)) list[fill[j * G + i]++] = q; }
  const data = new Uint8Array(size * size), per = size / G;
  for (let j = 0; j < size; j++) {
    const y = box[1] + (j + 0.5) * texel, bj = Math.min(G - 1, Math.floor(j / per));
    for (let i = 0; i < size; i++) {
      const x = box[0] + (i + 0.5) * texel, b = bj * G + Math.min(G - 1, Math.floor(i / per));
      let sd = range;
      for (let a = start[b], z = start[b + 1]; a < z; a++) {
        const q = 3 * list[a], dx = x - discs[q], dy = y - discs[q + 1], d = Math.sqrt(dx * dx + dy * dy) - discs[q + 2];
        if (d < sd) sd = d;
      }
      const v = Math.round(128 + (127 * sd) / range);
      data[j * size + i] = v < 1 ? 1 : v > 255 ? 255 : v;
    }
  }
  return data;
}

/**
 * The renderer's shape print of the round discs [x, y, r, …] over the square box = [x0, y0, side] of the paper: a
 * signed-distance texture of `size` texels a side. (bakePrint's, and Unfold's own for its handles, its open surfaces
 * and the sphere: unfold-handle.js, unfold-open.js, unfold-sph.js)
 * The texels are worked out when they are first read, and so are the discs, where a function lists them: a sheet that wears
 * the figure's own print never shows this one. They were a third of what the press of Unfold took on ∗642, and more than half
 * of it on 23∞ (Wed 23 Dec 2026).
 */
export function bakeDiscs(discs, box, size) {
  const side = box[2], range = RANGE_TEXELS * (side / size), listed = () => (typeof discs === 'function' ? (discs = discs()) : discs);
  let data = null;
  return {
    mode: 3, A: new Float32Array([side, 0, 0, side]), I: new Float32Array([1 / side, 0, 0, 1 / side]), O: new Float32Array([box[0], box[1], range]),
    tex: { size, get data() { return (data ??= texelsOf(listed(), box, size, range)); }, range }, box, get discs() { return listed().length / 3; }, kind: 'shapes',
  };
}

/**
 * The print of the orbifold for the tile D, as the renderer's shape print: a signed-distance texture over printBox(D).
 * (The texture repeats outside its square; the tile lies inside it, a margin away from its sides.)
 */
export function bakePrint(O, D, opts = {}) {
  const size = opts.size || 512, box = printBox(D, opts.margin ?? 0.09, opts.hold || null), side = box[2], texel = side / size, range = RANGE_TEXELS * texel;
  // A large tile (a pillow with five cone points, say): its square reaches out to the rim, and the copies near the
  // rim are without number. The texture is read on the tile alone, so there only the copies that come within the
  // field's reach of the tile are baked. (A small tile's square is baked whole, as it always was.)
  const corner = Math.hypot(Math.abs(box[0] + side / 2) + side / 2, Math.abs(box[1] + side / 2) + side / 2);
  let near = null;
  if (D.cusped) {
    // A tile that reaches the rim: its needle is thinner than a texel long before the rim, and the copies along it
    // are without number. The commas are baked as far as PRINT_DEEP beyond the tile's corners in the plane.
    near = { centre: D.centre, radius: D.body + PRINT_DEEP };
  } else if (corner > BOX_WHOLE) {
    const rt = Math.tanh((Math.acosh(Math.max(1, D.centre[2])) + D.radius) / 2);
    near = { centre: D.centre, radius: D.radius + 2 * (Math.atanh(Math.min(0.99995, rt + range)) - Math.atanh(rt)) };
  }
  // (the discs that can be within `range` of a point of the square, baked by bakeDiscs over a grid of buckets)
  return bakeDiscs(() => printDiscs(O, box, range, opts.marks || null, near), box, size);
}
