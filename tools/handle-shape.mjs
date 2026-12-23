#!/usr/bin/env node
// handle-shape.mjs — the closed surface with g holes (oo, ooo) as the printed drawing has it, and how the pattern lies on it.
//
// His note of Tue 22 Dec 2026, 12:04: "the OOO, the torus with 3 holes: first of all, maybe I need a more aesthetically
// pleasing shape". Until then the printed ooo was the closed end of Unfold's fold: straight facets, a crease where two pairs of
// pants meet, handles like bent wire on a flat triangle. The shape made here:
//
//   the body    a flat region with g round holes in g-fold symmetry, its outline the smooth union of a round lobe about each
//               hole, blown up by the height z with z² = 2u, where u solves Poisson's equation −Δu = 1 and is nought on the
//               outline and on the holes. Across a strip as wide as a tube that section is a circle, and wherever the region
//               is wider the body is thicker. u is written as −r²/4, a few powers of the middle's own, and a few poles in the
//               holes and beyond the notches between the lobes: smooth, and round in the outline to a thousandth of the size.
//   the sheet   laid on the body by a harmonic map (the one that stretches it least) from the pattern's own metric, at the
//               Lengths the surface opens with. The surface has 4g mirror images of one part: a pentagon with the middle of the
//               front O, the hole's near point A and far point B, the tip C and the notch D for its corners. Each side is free
//               to slide in its own mirror plane. In the band whose axis is the cuff BC the pattern's metric is a plane one's
//               multiple, so the map is found on a plane grid. A sheet that is stiffer round O (`stiff`) leaves the middle
//               pair of pants smaller, so that the cuts run clear of the holes.
//   the table   that map as a short series: cosines across the tube, polynomials along the ring. It says where on the body a
//               point goes to a few thousandths; the page then sets it exactly on the body (src/handle-shape.js).
//
//   node tools/handle-shape.mjs [--out src/handle-shape-data.js] [--check]
//        --check: the table in the tree is the one this tool makes (to the last digit written)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), src = (f) => path.join(root, 'src', f);
const { bodyOf } = await import(src('handle-shape.js'));
const { offAxis, mdot, mcross, unitPt, headOf, frameToward, dist } = await import(src('hyp.js'));
const { hexagon } = await import(src('pants.js'));
const { defaultState, endSpec } = await import(src('tree.js'));

/**
 * The bodies, in units of a tube's radius. D: how far a hole's middle is from the middle; hole: a hole's radius; lobe: the
 * radius of the outline about it; soft: over what length two lobes run together; centre: the radius of a disc in the middle
 * that joins the union (it fills oo's waist). stiff, over: how much stiffer the sheet is in the middle, and how far out.
 * ooo: tubes about as thick as its holes are wide. oo keeps the look it had: two holes side by side in a long body.
 */
const BODIES = {
  2: { D: 3.2, hole: 1.2, lobe: 3, soft: 1.25, centre: 2.7, stiff: 0, over: 1 },
  3: { D: 3.05, hole: 1.17, lobe: 3, soft: 1.15, centre: 0, stiff: 5, over: 1 },
};
/** How many powers, poles in each hole and poles beyond each notch u has; and how many cosines and polynomials the map. */
const TERMS = { powers: 4, holes: 3, notches: 3, beyond: 1.8 }, SERIES = { n: 12, m: 9 };

function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / M[i][i]; if (f) for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
/** The least squares of rows·x = b, each row weighed by w. */
function leastSquares(rows, b, w = null, ridge = 1e-12) {
  const K = rows[0].length, M = Array.from({ length: K }, () => new Array(K).fill(0)), y = new Array(K).fill(0);
  rows.forEach((r, v) => { const q = w ? w[v] : 1; for (let i = 0; i < K; i++) { y[i] += q * r[i] * b[v]; for (let j = 0; j < K; j++) M[i][j] += q * r[i] * r[j]; } });
  for (let i = 0; i < K; i++) M[i][i] += ridge;
  return solve(M, y);
}

// ---- the body --------------------------------------------------------------------------------------------------------
/** The outline of the lobes run together: its radius in the direction t. */
function outlineOf(g, { D, lobe, soft, centre }) {
  const at = Array.from({ length: g }, (_, i) => [D * Math.cos((2 * Math.PI * i) / g), D * Math.sin((2 * Math.PI * i) / g)]);
  const over = (x, y) => { let s = centre ? Math.exp((centre - Math.hypot(x, y)) / soft) : 0; for (const c of at) s += Math.exp((lobe - Math.hypot(x - c[0], y - c[1])) / soft); return Math.log(s); };
  return (t) => { let lo = 0.1 * D, hi = D + 2 * lobe; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (over(m * Math.cos(t), m * Math.sin(t)) > 0) lo = m; else hi = m; } return (lo + hi) / 2; };
}
/** u on that region, as the table has it: lengths in units of the way out to a tip. */
function fitBody(g, B) {
  const rim = outlineOf(g, B), far = rim(0), D = B.D / far, hole = B.hole / far, notch = (rim(Math.PI / g) + TERMS.beyond) / far;
  const shape = { g, D, hole, notch, powers: TERMS.powers, holes: TERMS.holes, notches: TERMS.notches, u: [] }, pts = [], n = 200;
  for (let i = 0; i <= n; i++) { const t = (Math.PI * i) / n / g, r = rim(t) / far; pts.push([r * Math.cos(t), r * Math.sin(t)]); }
  for (let i = 0; i <= n / 2; i++) { const t = (2 * Math.PI * i) / n; pts.push([D + hole * Math.cos(t), hole * Math.sin(t)]); }
  // (z² = 2u: the table is of 2u)
  shape.u = leastSquares(pts.map(([x, y]) => bodyOf(shape).terms(x, y)), pts.map(([x, y]) => (x * x + y * y) / 2));
  return { shape, rim: (t) => rim(t) / far };
}

// ---- the sheet on it ---------------------------------------------------------------------------------------------------
/** The pentagon of the pattern: cuff = BC, half a cuff's hexagon side; s: the whole side round a hole; the angle at O is π/g. */
function pentagon(g, cuff, s) {
  const across = (l, q) => headOf(frameToward(offAxis(l, q), offAxis(l, q + 1e-4)));          // the normal of the line that crosses ℓ = l at q
  const nA = across(0, s / 2);
  let lo = 0.01, hi = 9;
  for (let i = 0; i < 90; i++) { const m = (lo + hi) / 2, c = -mdot(nA, across(cuff, m)); if (c >= 1 || Math.acos(Math.max(-1, c)) < Math.PI / g) hi = m; else lo = m; }
  const nD = across(cuff, (lo + hi) / 2), X = mcross(nA, nD), O = unitPt(X[2] < 0 ? X.map((v) => -v) : X), lO = Math.atanh(O[0] / O[2]);
  const roof = (l) => { const n = l <= lO ? nA : nD; let a = 0, b = 12; for (let i = 0; i < 70; i++) { const m = (a + b) / 2; if (mdot(offAxis(l, m), n) < 0) a = m; else b = m; } return Math.atan(Math.sinh((a + b) / 2)); };
  return { g, cuff, O, lO, hO: Math.atan(O[1]), roof };
}
function relax(g, { shape, rim }, H, { stiff, over }, na, nb, from) {
  const body = bodyOf(shape), { D, hole } = shape, iO = Math.max(1, Math.min(na - 1, Math.round((na * H.lO) / H.cuff)));
  const W = na + 1, N = W * (nb + 1), id = (i, j) => j * W + i, L = new Float64Array(N), Y = new Float64Array(N), P = new Float64Array(3 * N);
  const cn = Math.cos(Math.PI / g), sn = Math.sin(Math.PI / g), tri = [];
  for (let i = 0; i <= na; i++) {
    const l = i <= iO ? (H.lO * i) / iO : H.lO + ((H.cuff - H.lO) * (i - iO)) / (na - iO), top = i === iO ? H.hO : H.roof(l);
    for (let j = 0; j <= nb; j++) { L[id(i, j)] = l; Y[id(i, j)] = (top * j) / nb; }
  }
  // where a point may go: in the planes of the sides it is on, and on the body
  const fix = (i, j, p, o) => {
    if (i === 0 || i === na || p[o + 2] < 0) p[o + 2] = 0;
    if (j === 0 || (j === nb && i <= iO)) p[o + 1] = 0;
    if (j === nb && i === iO) p[o] = 0;
    if (j === nb && i > iO) { const t = p[o] * cn + p[o + 1] * sn; p[o] = t * cn; p[o + 1] = t * sn; }
  };
  const out = [0, 0, 0];
  const onto = (i, j, o) => {
    fix(i, j, P, o);
    for (let it = 0; it < 6; it++) {
      body.at(P[o], P[o + 1], out);
      const f = out[0] - P[o + 2] ** 2, gx = out[1], gy = out[2], gz = i === 0 || i === na ? 0 : -2 * P[o + 2], q = gx * gx + gy * gy + gz * gz;
      if (q < 1e-14) break;
      const s = (f / q) * Math.min(1, 0.06 / (Math.abs(f) / Math.sqrt(q) + 1e-300));
      P[o] -= s * gx; P[o + 1] -= s * gy; P[o + 2] -= s * gz;
      fix(i, j, P, o);
      if (Math.abs(f) < 1e-12) break;
    }
  };
  for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
    const o = 3 * id(i, j), a = i / na, b = j / nb;
    if (from) { from(a, b, P, o); onto(i, j, o); continue; }
    // the first guess: between the hole's edge and the outline, each run through from the far end
    const t = Math.PI * b, u = (Math.PI / g) * b, r = rim(u), x0 = D + hole * Math.cos(t), y0 = hole * Math.sin(t), x1 = r * Math.cos(u), y1 = r * Math.sin(u), k = 1 - 0.75 * b * b * Math.sin(Math.PI * a);
    P[o] = (x0 + a * (x1 - x0)) * k; P[o + 1] = (y0 + a * (y1 - y0)) * k; P[o + 2] = 0.5 * hole * Math.sin(Math.PI * a) + 1e-3;
    onto(i, j, o);
  }
  // each point goes to the mean of its neighbours, weighed as the band's own triangles say
  const near = Array.from({ length: N }, () => new Map()), hard = Float64Array.from({ length: N }, (_, v) => 1 + stiff * Math.exp(-((dist(offAxis(L[v], Math.asinh(Math.tan(Y[v]))), H.O) / over) ** 2)));
  const link = (a, b, w) => { near[a].set(b, (near[a].get(b) || 0) + w); near[b].set(a, (near[b].get(a) || 0) + w); };
  const cot = (o, p, q) => { const ax = L[p] - L[o], ay = Y[p] - Y[o], bx = L[q] - L[o], by = Y[q] - Y[o]; return (ax * bx + ay * by) / Math.abs(ax * by - ay * bx); };
  const put = (a, b, c) => { const w = (hard[a] + hard[b] + hard[c]) / 3; tri.push(a, b, c); link(a, b, w * cot(c, a, b)); link(b, c, w * cot(a, b, c)); link(c, a, w * cot(b, c, a)); };
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
    const p = id(i, j), q = p + 1, r = p + W, s = r + 1;
    if (i < iO) { put(p, q, r); put(q, s, r); } else { put(p, q, s); put(p, s, r); }
  }
  const start = new Int32Array(N + 1), to = [], wt = [];
  near.forEach((m, v) => { let s = 0; for (const c of m.values()) s += c; for (const [q, c] of m) { to.push(3 * q); wt.push(c / s); } start[v + 1] = to.length; });
  let sweep = 0, move = 1;
  for (; sweep < 6000 && move > 1e-8; sweep++) {
    move = 0;
    const w = sweep < 40 ? 1 : 1.7;
    for (let e = 0; e < N; e++) {
      const v = sweep & 1 ? N - 1 - e : e, o = 3 * v, x = P[o], y = P[o + 1], z = P[o + 2];
      let sx = 0, sy = 0, sz = 0;
      for (let k = start[v]; k < start[v + 1]; k++) { const c = wt[k], q = to[k]; sx += c * P[q]; sy += c * P[q + 1]; sz += c * P[q + 2]; }
      P[o] += w * (sx - x); P[o + 1] += w * (sy - y); P[o + 2] += w * (sz - z);
      onto(v % W, Math.floor(v / W), o);
      move = Math.max(move, Math.abs(P[o] - x), Math.abs(P[o + 1] - y), Math.abs(P[o + 2] - z));
    }
  }
  const next = (a, b, p, o) => {
    const x = Math.min(na - 1e-9, a * na), y = Math.min(nb - 1e-9, b * nb), i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
    for (let k = 0; k < 3; k++) p[o + k] = (1 - t) * ((1 - s) * P[3 * id(i, j) + k] + s * P[3 * id(i + 1, j) + k]) + t * ((1 - s) * P[3 * id(i, j + 1) + k] + s * P[3 * id(i + 1, j + 1) + k]);
  };
  return { na, nb, N, id, L, Y, P, tri, next, sweep, move };
}

// ---- the table -----------------------------------------------------------------------------------------------------------
/** The map as a series (src/handle-shape.js, `lay`, has the terms). -> { map, worst } */
function fitMap(R, H) {
  const { n, m } = SERIES, w = new Float64Array(R.N);
  for (let t = 0; t < R.tri.length; t += 3) { const [a, b, d] = [R.tri[t], R.tri[t + 1], R.tri[t + 2]], A = Math.abs((R.L[b] - R.L[a]) * (R.Y[d] - R.Y[a]) - (R.L[d] - R.L[a]) * (R.Y[b] - R.Y[a])); w[a] += A; w[b] += A; w[d] += A; }
  for (let i = 0; i <= R.na; i++) w[R.id(i, R.nb)] *= 6;                          // (where the parts meet)
  const row = (v, kind) => {
    const s = R.Y[v] / H.hO, x = 2 * s * s - 1, T = [1, x], out = [];
    for (let i = 2; i < m; i++) T.push(2 * x * T[i - 1] - T[i - 2]);
    for (let i = kind === 2 ? 1 : 0; i < n; i++) { const a = (i * Math.PI * R.L[v]) / H.cuff, f = kind === 2 ? Math.sin(a) : Math.cos(a) * (kind ? s : 1); for (let j = 0; j < m; j++) out.push(f * T[j]); }
    return out;
  };
  let worst = 0;
  const map = [0, 1, 2].map((kind) => {
    const rows = Array.from({ length: R.N }, (_, v) => row(v, kind)), want = rows.map((_, v) => R.P[3 * v + kind]), co = leastSquares(rows, want, w, 1e-10).map((c) => Math.round(c * 1e5) / 1e5);
    rows.forEach((r, v) => { worst = Math.max(worst, Math.abs(r.reduce((s, c, i) => s + c * co[i], 0) - want[v])); });
    return co;
  });
  return { map, worst };
}

function shapeOf(g, say) {
  const st = defaultState([], g), ends = st.pants[0].map((e) => endSpec(st, e)), hex = hexagon(ends), H = pentagon(g, ends[0].cuff / 2, hex.d);
  const B = BODIES[g], body = fitBody(g, B);
  let R = null;
  for (const [na, nb] of [[10, 16], [20, 32], [40, 64]]) R = relax(g, body, H, B, na, nb, R && R.next);
  const { map, worst } = fitMap(R, H), round = (x) => Number(x.toPrecision(9));
  say(`${g} holes: ${R.sweep} sweeps at the last grid, the last one moved ${R.move.toExponential(1)}; the series is off by ${worst.toExponential(1)} at the most (1: from the middle to a tip)`);
  const { D, notch, powers, holes, notches } = body.shape;
  return { g, D: round(D), notch: round(notch), powers, holes, notches, u: body.shape.u.map(round), cuff: H.cuff, high: round(H.hO), n: SERIES.n, m: SERIES.m, map };
}

const args = process.argv.slice(2), out = path.resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : src('handle-shape-data.js'));
const lines = Object.keys(BODIES).map((g) => `  ${g}: ${JSON.stringify(shapeOf(Number(g), console.log)).replace(/"(\w+)":/g, '$1: ')},`);
const text = `// handle-shape-data.js — GENERATED by tools/handle-shape.mjs, never by hand: the printed oo and ooo, and how the pattern lies on
// them (src/handle-shape.js reads it).
export const HANDLE_SHAPES = {
${lines.join('\n')}
};
`;
if (args.includes('--check')) {
  if (fs.readFileSync(out, 'utf8') !== text) { console.error('handle-shape-data.js is not what the tool makes'); process.exit(1); }
  console.log('handle-shape-data.js is what the tool makes');
} else { fs.writeFileSync(out, text); console.log(`${path.relative(process.cwd(), out)}: ${(text.length / 1024).toFixed(1)} KB`); }
