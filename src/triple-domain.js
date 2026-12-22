// Triple torus (ooo) domain, closed 3-handle mesh, and unfolding copies.
// Exact generalization of double-domain.js to the regular hyperbolic dodecagon
// of handleWorld('h:ooo'), split by the three common perpendiculars between its
// outer seam sides (3, 7, 11) into 3 outer right-angled hexagons (hex[0..2]) and
// 1 central right-angled hexagon (hex[3]).
import { apply, inv, lineThrough, mcross, mdot, mul, mulAll, unitPt, I3 } from './hyp.js';
import { glue } from './pants.js';
import { handleWorld } from './unfold-handle-cell.js';
import { collarsOf, edgeOf, interpolate, meshUv, twist } from './double-domain.js';
import { createHandleFoldMesh } from './double-mesh.js';
import { buildHandleCopies } from './double-copies.js';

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
// onto target Pattern hexagon `h`, vertex by vertex.
function makeHex(src, h) {
  // Choose an interior point (centroid of the 6 vertices on the hyperboloid).
  const mid = unitPt([
    src.reduce((s, p) => s + p[0], 0),
    src.reduce((s, p) => s + p[1], 0),
    src.reduce((s, p) => s + p[2], 0),
  ]);
  return src.map((a, k) => { const b = src[(k + 1) % 6]; return edgeOf(a, b, orientedNormal(a, b, mid), h, k); });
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
  const V = handleWorld('h:ooo').cell.verts;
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
  cachedSplit = { waists, outerVerts, centerVerts };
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
  const { waists, outerVerts, centerVerts } = oooSplit();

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

  // outerVerts[i] and centerVerts align with hex[i].verts[0..5] (verified 0.000000 gap).
  const hexMaps = [...outerVerts, centerVerts].map((src, i) => makeHex(src, hex[i]));
  const collars = collarsOf(st, hex);

  const view = frames[st.root][0];
  const camera = mul(view, inv(st.view));

  const l = [], w = [], corrected = [];
  function point(U, piece = 0) {
    // Classify U into central hexagon (all 3 waist mdot >= 0) or outer hexagon i (mdot < 0).
    let idx = 3;
    for (let i = 0; i < 3; i++) {
      if (mdot(U, waists[i]) < 0) { idx = i; break; }
    }
    const p = twist(interpolate(hexMaps[idx], U, l, w, corrected), collars[idx], piece);
    return apply(frames[idx][piece], p);
  }

  return { view, camera, frames, point, uv: (mesh) => meshUv(point, mesh) };
}

/** One reusable 3-handle mesh: at(1) is closed, at(0) lies flat on its disc texture. */
export const createTripleMesh = (domain) => createHandleFoldMesh('h:ooo', domain);

// Neighbour copies for the unfolded triple torus (shared builder in double-copies.js).
const MAX_COPIES = 121;

export function createTripleCopies(model, domain) {
  const { frames } = domain, { st, geo } = model;
  return buildHandleCopies(model, domain, (add) => {
    // Handle cuffs on pants[0..2]
    for (let i = 0; i < 3; i++) {
      const H = geo.hex[i], F = frames[i][0], tw = st.cuts[st.pants[i][0].c].tw;
      add(`cuff${i}`, mulAll(F, glue(H, 0, H, 1, tw), inv(F)));
    }
    // Seams joining front & back across each of the 4 hexagons
    for (let i = 0; i < 4; i++) {
      add(`seam${i}`, mulAll(frames[i][0], geo.hex[i].refl[0], inv(frames[i][1])));
    }
  }, MAX_COPIES);
}
