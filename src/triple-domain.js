// Triple torus (ooo) domain, closed 3-handle mesh, and unfolding copies.
// Exact generalization of double-domain.js to the regular hyperbolic dodecagon
// of handleWorld('h:ooo'), split by the three common perpendiculars between its
// outer seam sides (3, 7, 11) into 3 outer right-angled hexagons (hex[0..2]) and
// 1 central right-angled hexagon (hex[3]).
import { apply, dist, inv, lineThrough, matDiff, mdot, mul, mulAll, toDisc, tx, unitPt, I3 } from './hyp.js';
import { glue } from './pants.js';
import { coshGap, TileSet } from './tree.js';
import { buildUnfoldHandle, clamp01, handleWorld, mapUnfoldHandle, smooth } from './unfold-handle.js';
import { planPhases, progress } from './unfold-copies.js';
import { classify, translationAlong } from './vendor/folding/hyperbolic/h2.js';

const mcross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  -(a[0] * b[1] - a[1] * b[0]),
];
const normSpacelike = (v) => {
  const l = Math.sqrt(Math.max(1e-30, Math.abs(mdot(v, v))));
  return [v[0] / l, v[1] / l, v[2] / l];
};
const footOf = (nA, nB) => unitPt(mcross(nA, nB));

// Orient outward-facing unit normal for a polygon edge (a -> b) relative to an interior point.
function orientedNormal(a, b, interior) {
  const n = lineThrough(a, b);
  return mdot(interior, n) >= 0 ? n : [-n[0], -n[1], -n[2]];
}

// Build exact 6-edge Wachspress table mapping source right-angled hexagon vertices `src`
// onto target Pattern hexagon `h` (with vertex offset `offset` so side roles align).
function makeHex(src, h, offset) {
  // Choose an interior point (centroid of the 6 vertices on the hyperboloid).
  const mid = unitPt([
    src.reduce((s, p) => s + p[0], 0),
    src.reduce((s, p) => s + p[1], 0),
    src.reduce((s, p) => s + p[2], 0),
  ]);
  return src.map((a, k) => {
    const b = src[(k + 1) % 6];
    const edge = (offset + k) % 6;
    const A = h.verts[edge], B = h.verts[(edge + 1) % 6];
    const d = dist(a, b), D = dist(A, B);
    return { n: orientedNormal(a, b, mid), A, ratio: D / d, D, ch: Math.cosh(d), sh: Math.sinh(d) };
  });
}

// Homogeneous Klein-polygon Wachspress coordinates (identical math to double-domain.js).
function interpolate(edges, U, l, w, corrected) {
  for (let j = 0; j < 6; j++) l[j] = Math.max(0, mdot(U, edges[j].n));
  let total = 0;
  for (let j = 0; j < 6; j++) {
    w[j] = l[(j + 1) % 6] * l[(j + 2) % 6] * l[(j + 3) % 6] * l[(j + 4) % 6];
    total += w[j];
  }
  if (!(total > 1e-30)) return unitPt(edges[0].A);
  for (let j = 0; j < 6; j++) corrected[j] = w[j] /= total;
  for (let j = 0; j < 6; j++) {
    const e = edges[j], k = (j + 1) % 6, a = w[j], b = w[k];
    if (!a || !b) continue;
    const s = e.ratio * Math.atanh(Math.min(1 - 1e-12, (b * e.sh) / (a + b * e.ch)));
    const A = Math.sinh(e.D - s), B = Math.sinh(s);
    const delta = (a + b) * (b * A - a * B) / (A + B);
    corrected[j] += delta;
    corrected[k] -= delta;
  }
  const p = [0, 0, 0];
  for (let j = 0; j < 6; j++) {
    const { A } = edges[j], a = corrected[j];
    p[0] += a * A[0]; p[1] += a * A[1]; p[2] += a * A[2];
  }
  return unitPt(p);
}

// Apply Fenchel-Nielsen collar twist along every cuff attached to this hexagon.
function applyTwist(p, collars, piece) {
  for (const { end, shift, width } of collars) {
    const r = Math.abs(Math.asinh(mdot(p, end.n))) / width;
    if (r >= 1) continue;
    const s = shift * (1 - r * r * (3 - 2 * r)) * (piece ? -1 : 1);
    return apply(end.K, apply(tx(s), apply(inv(end.K), p)));
  }
  return p;
}

/**
 * Standard 4-pants genus-3 decomposition of `ooo`:
 *   pants[0..2] each hold one handle (two paired cuffs + waist to central pants[3]).
 *   pants[3] holds the three waists joining pants[0..2].
 */
export function isStandardTriple(m) {
  if (m?.kind !== 'H' || !m.st || m.st.H !== 3 || m.st.pants?.length !== 4) return false;
  if ((m.st.orders?.length || 0) || (m.st.mirrors?.length || 0) || m.st.cross || m.st.funnels || m.st.halfFunnels) return false;
  const p = m.st.pants;
  // Detect the central pants holding 3 distinct cuts, each paired to a different handle pants.
  let center = -1;
  for (let i = 0; i < 4; i++) {
    const cs = new Set(p[i].map((e) => e.c));
    if (cs.size !== 3) continue;
    const others = [0, 1, 2, 3].filter((j) => j !== i);
    const ok = others.every((j) => {
      const a = p[j];
      return (a[0].c === a[1].c && cs.has(a[2].c)) || (a[1].c === a[2].c && cs.has(a[0].c)) || (a[2].c === a[0].c && cs.has(a[1].c));
    });
    if (ok) { center = i; break; }
  }
  return center === 3 && p[0][0].c === p[0][1].c && p[1][0].c === p[1][1].c && p[2][0].c === p[2][1].c &&
    p[0][2].c === p[3][0].c && p[1][2].c === p[3][1].c && p[2][2].c === p[3][2].c;
}

// Lazily compute the canonical 4-hexagon split of handleWorld('h:ooo').cell.
let cachedSplit = null;
function oooSplit() {
  if (cachedSplit) return cachedSplit;
  const W = handleWorld('h:ooo');
  const V = W.cell.verts;
  // Outer seam sides are 3 (v3-v4), 7 (v7-v8), 11 (v11-v0).
  const outerN = [lineThrough(V[3], V[4]), lineThrough(V[7], V[8]), lineThrough(V[11], V[0])];
  // Waist i connects outer side (i+2)%3 to outer side i.
  const waists = [0, 1, 2].map((i) => normSpacelike(mcross(outerN[(i + 2) % 3], outerN[i])));
  // Orient each waist normal toward the central hexagon (containing the origin [0, 0, 1]).
  for (let i = 0; i < 3; i++) {
    if (mdot([0, 0, 1], waists[i]) < 0) waists[i] = [-waists[i][0], -waists[i][1], -waists[i][2]];
  }
  const fL = [0, 1, 2].map((i) => footOf(outerN[(i + 2) % 3], waists[i]));
  const fR = [0, 1, 2].map((i) => footOf(outerN[i], waists[i]));
  // Central right-angled hexagon: sides alternate waist 0 (fL0->fR0), seam (fR0->fL1), waist 1, seam, waist 2, seam.
  const centerVerts = [fL[0], fR[0], fL[1], fR[1], fL[2], fR[2]];
  // Outer right-angled hexagon i: sides [cuff 0, inner, cuff 1, seam, waist i (fR_i->fL_i), seam].
  const outerVerts = [0, 1, 2].map((i) => {
    const j = 4 * i;
    return [V[j], V[j + 1], V[j + 2], V[j + 3], fR[i], fL[i]];
  });
  cachedSplit = { W, waists, outerVerts, centerVerts };
  return cachedSplit;
}

/**
 * Build the exact domain correspondence for `ooo`.
 * Maps `handleWorld('h:ooo')` coordinates onto `model.geo` (Pattern disc coords).
 */
export function tripleDomain(model) {
  if (!isStandardTriple(model)) return null;
  const { st, geo } = model;
  const { hex } = geo;
  const { W, waists, outerVerts, centerVerts } = oooSplit();
  const unplace = inv(W.A);

  // The hinge of h:ooo lies along side V[1]-V[2], which is seam 2 (joining end 0 and end 1) of hex[0].
  // Reflect hex[0] across hex[0].refl[2] for piece 1, then glue hex[3] and hex[1..2] across their waists
  // (using -tw on the back sheet, identical to double-domain.js). Center hex[3]'s centroid at the origin
  // so all three handles sit symmetrically inside the disc.
  const frames = new Array(4);
  frames[0] = [I3, hex[0].refl[2]];
  const tw0 = st.cuts[st.pants[0][2].c].tw;
  const g03Front = geo.glueOf['0:2'];
  const g03Back = tw0 ? glue(hex[0], 2, hex[3], 0, -tw0) : g03Front;
  frames[3] = [mul(frames[0][0], g03Front), mul(frames[0][1], g03Back)];
  for (let i = 1; i < 3; i++) {
    const tw = st.cuts[st.pants[3][i].c].tw;
    const gFront = geo.glueOf[`3:${i}`];
    const gBack = tw ? glue(hex[3], i, hex[i], 2, -tw) : gFront;
    frames[i] = [mul(frames[3][0], gFront), mul(frames[3][1], gBack)];
  }
  const shiftCenter = inv(mul(frames[3][0], geo.C[3]));
  for (let i = 0; i < 4; i++) {
    frames[i] = [mul(shiftCenter, frames[i][0]), mul(shiftCenter, frames[i][1])];
  }

  // Side offsets align outerVerts[i] and centerVerts with hex[i].verts[0..5] (verified 0.000000 gap).
  const hexMaps = [
    makeHex(outerVerts[0], hex[0], 0),
    makeHex(outerVerts[1], hex[1], 0),
    makeHex(outerVerts[2], hex[2], 0),
    makeHex(centerVerts, hex[3], 0),
  ];

  const collars = hex.map((h, i) => h.end.flatMap((end, j) => {
    const shift = st.cuts[st.pants[i][j].c].tw * end.len / 2;
    return shift ? [{ end, shift, width: Math.asinh(1 / Math.sinh(end.len / 2)) }] : [];
  }));

  const view = frames[st.root][0];
  const camera = mul(view, inv(st.view));

  const l = [], w = [], corrected = [];
  function point(U, piece = 0) {
    // Classify U into central hexagon (all 3 waist mdot >= 0) or outer hexagon i (mdot < 0).
    let idx = 3;
    for (let i = 0; i < 3; i++) {
      if (mdot(U, waists[i]) < 0) { idx = i; break; }
    }
    const p = applyTwist(interpolate(hexMaps[idx], U, l, w, corrected), collars[idx], piece);
    return apply(frames[idx][piece], p);
  }

  function fromTile(x, y) {
    return toDisc(point(apply(unplace, fromDisc(-Math.abs(x), y)), x > 0 ? 1 : 0));
  }
  function uv({ U, piece }) {
    const out = new Float32Array(2 * piece.length);
    for (let i = 0; i < piece.length; i++) {
      const p = point(U.subarray(3 * i, 3 * i + 3), piece[i]);
      out[2 * i] = p[0] / (1 + p[2]);
      out[2 * i + 1] = p[1] / (1 + p[2]);
    }
    return out;
  }

  return { view, camera, frames, point, fromTile, uv, hexMaps };
}

// Closed-seam grouping and smooth area-weighted normals (identical to double-mesh.js).
function closedSeams(pos) {
  const groups = new Map(), seams = [];
  const q = (x) => Math.round(x * 1e5);
  for (let j = 0; j < pos.length; j += 3) {
    const key = q(pos[j]) + ',' + q(pos[j + 1]) + ',' + q(pos[j + 2]);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, j);
    else if (typeof group === 'number') {
      const pair = [group, j];
      groups.set(key, pair); seams.push(pair);
    } else group.push(j);
  }
  return seams;
}

function computeNormals({ pos, tri, norm }, seams) {
  norm.fill(0);
  for (let j = 0; j < tri.length; j += 3) {
    const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2];
    const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2];
    const u = pos[c] - pos[a], v = pos[c + 1] - pos[a + 1], w = pos[c + 2] - pos[a + 2];
    const nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u;
    for (let k = j; k < j + 3; k++) {
      const i = 3 * tri[k];
      norm[i] += nx; norm[i + 1] += ny; norm[i + 2] += nz;
    }
  }
  for (const group of seams) {
    const first = group[0];
    let x = 0, y = 0, z = 0, gap = 0;
    for (const i of group) {
      x += norm[i]; y += norm[i + 1]; z += norm[i + 2];
      const dx = pos[i] - pos[first], dy = pos[i + 1] - pos[first + 1], dz = pos[i + 2] - pos[first + 2];
      gap = Math.max(gap, dx * dx + dy * dy + dz * dz);
    }
    if (gap >= 1e-4) continue;
    const share = smooth(1 - gap / 1e-4);
    for (const i of group) {
      norm[i] += share * (x - norm[i]);
      norm[i + 1] += share * (y - norm[i + 1]);
      norm[i + 2] += share * (z - norm[i + 2]);
    }
  }
  for (let j = 0; j < norm.length; j += 3) {
    const x = norm[j], y = norm[j + 1], z = norm[j + 2], len = Math.sqrt(x * x + y * y + z * z);
    if (len > 0) { norm[j] = x / len; norm[j + 1] = y / len; norm[j + 2] = z / len; }
    else norm[j + 2] = 1;
  }
}

/** One reusable 3-handle mesh: at(1) is closed, at(0) lies flat on its disc texture. */
export function createTripleMesh(domain) {
  const scene = buildUnfoldHandle('h:ooo', { bakePrint: false });
  const { pos } = scene, uv = domain.uv(scene.hyp.mesh);
  const mesh = { pos, norm: new Float32Array(pos.length), uv, tri: Uint16Array.from(scene.M.tri) };
  const seams = closedSeams(mapUnfoldHandle(scene, 1).pos);
  let last = -1;
  function at(t) {
    t = clamp01(t);
    if (t === last) return mesh;
    last = t;
    if (t !== scene.t) mapUnfoldHandle(scene, t);
    const { center, radius } = scene.frame, fold = smooth(t / 0.2), scale = fold / radius;
    for (let j = 0, k = 0; j < pos.length; j += 3, k += 2) {
      pos[j] = scale * (pos[j] - center[0]) + (1 - fold) * uv[k];
      pos[j + 1] = scale * (pos[j + 1] - center[1]) + (1 - fold) * uv[k + 1];
      pos[j + 2] = scale * (pos[j + 2] - center[2]);
    }
    if (t === 1) for (const group of seams) for (const i of group) {
      const j = group[0];
      pos[i] = pos[j]; pos[i + 1] = pos[j + 1]; pos[i + 2] = pos[j + 2];
    }
    computeNormals(mesh, seams);
    return mesh;
  }
  return { at };
}

// Neighbour copies for the unfolded triple torus (mirrors double-copies.js).
const MAX_COPIES = 121, MAX_HEIGHT = 16384, REACH = Math.cosh(5);
const reliable = (g) => g[8] >= 1 && g[8] <= MAX_HEIGHT && matDiff(mul(g, inv(g)), I3) < 1e-3;

export function createTripleCopies(model, domain) {
  const { frames } = domain, { st, geo } = model;
  const pairs = [];
  function add(key, g) {
    if (!reliable(g)) return;
    for (const step of [g, inv(g)]) {
      const motion = classify(step);
      if (motion.kind === 'translation' && motion.length > 0) pairs.push({ key, step, motion });
    }
  }
  // Handle cuffs on pants[0..2]
  for (let i = 0; i < 3; i++) {
    const H = geo.hex[i], F = frames[i][0], tw = st.cuts[st.pants[i][0].c].tw;
    add(`cuff${i}`, mulAll(F, glue(H, 0, H, 1, tw), inv(F)));
  }
  // Seams joining front & back across each of the 4 hexagons
  for (let i = 0; i < 4; i++) {
    add(`seam${i}`, mulAll(frames[i][0], geo.hex[i].refl[0], inv(frames[i][1])));
  }
  const pieces = frames.flatMap((row, i) => row.map((F) => ({ H: geo.hc[i], C: mul(F, geo.C[i]) })));
  const seen = new TileSet(), pending = [];
  const copies = [{ g: I3, depth: 0 }];
  seen.addXYZ(0, 0, 0, 0, 1);
  function expand(parent) {
    for (let pair = 0; pair < pairs.length; pair++) {
      const g = mul(parent.g, pairs[pair].step);
      if (!reliable(g) || !seen.addXYZ(0, 0, g[2], g[5], g[8], Math.max(1e-5, TileSet.slack(g[8])))) continue;
      let gap = Infinity;
      for (const { H, C } of pieces) gap = Math.min(gap, coshGap(H, mul(g, C)));
      if (gap <= REACH) pending.push({ g, gap, parent, pair, depth: parent.depth + 1 });
    }
  }
  expand(copies[0]);
  copies.push(...pending.splice(0));
  for (let i = 1; i < copies.length; i++) expand(copies[i]);
  while (pending.length && copies.length < MAX_COPIES) {
    let next = 0;
    for (let i = 1; i < pending.length; i++) if (pending[i].gap < pending[next].gap) next = i;
    const [copy] = pending.splice(next, 1);
    copies.push(copy);
    expand(copy);
  }
  copies.sort((a, b) => a.depth - b.depth);
  copies.forEach((c, i) => { c.index = i; });
  const { T } = planPhases(copies, pairs);
  function at(index, tileProgress) {
    const c = copies[index];
    if (!c) return null;
    if (!index || tileProgress >= 1) return c.g;
    if (!(tileProgress > 0)) return null;
    const s = progress(c, tileProgress * T);
    if (!s) return null;
    if (s === 1) return c.g;
    const { base, dir, normal, length } = pairs[c.pair].motion;
    return mul(c.parent.g, translationAlong(base, dir, normal, s * length));
  }
  return { count: copies.length, at };
}
