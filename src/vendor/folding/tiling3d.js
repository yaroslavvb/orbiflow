// tiling3d.js — the PATTERN in the 3D pane: the copies of the tile round it, made and gathered as the plane makes them
// (15 Nov 2026). Pure: no DOM, no WebGL; src/app.js hands what it computes to the renderer.
//
// The owner, 15 Nov 2026: "Normally, the folded part is just the surface, but here [*632] there is a bit of confusion
// about which part lies in the folding and which part lies in the tiling. Unify those two. Also, maybe the Unfold and
// Tile buttons should be in the same place so I can first unfold and then tile."
//
// So the 3D pane shows the whole journey of src/journey.js in one view: the surface unfolds into the flat tile (the
// fold modules), and then the tile makes its copies round it IN THE SAME VIEW — the same copies, at the same moments,
// as the plane's tiling (the plan of src/replicate.js, read from the plane: P.getPlan()). Each copy comes out of its
// parent by the rigid motion of SPACE whose view from above the plane draws:
//   translation   slides over the paper                        (a hair above it: OVER)
//   rotation      turns about its centre, over the paper       (the same)
//   reflection    turns over its mirror line, UNDER the paper: a half-turn of space about the line — it hangs below
//                 the plane half way and comes up on the far side with its BACK up (the sand side)
//   glide         a half screw about its axis, UNDER the paper too: the half-turn while it slides along the axis — and,
//                 because its tile lies on both sides of the axis (half of it would rise through the paper), it sinks
//                 by its own half-width while it turns and comes back up as it lands (a turn and a shift: rigid)
// A kaleidoscope's pattern therefore unfolds from its tile like a paper snowflake, and folds back onto it, with the
// very motion of every other group's tiling: what is folded is always the tile alone, the copies are always the
// pattern.
//
// The paper's colours need nothing here: the renderer paints a sheet by the side the eye sees (front teal, back sand),
// and a copy that was turned over lies with its back up. Every copy is the paper itself, in its full tones, as the
// tile is (a paler copy sliding off the tile would wash the tile out while it leaves: the owner's page comments of 13
// Nov 2026 on the plane's cards); the tile is known among them by its bold edges and its marked points.
//
//   buildTiling3D(group, domain, plan, { edges })  -> T: the mesh of all those copies (positions for mapTiling3D to fill)
//   mapTiling3D(T, u)                              fills T.pos, the outlines' points and T.frame for the progress u
//   copyPlace(T, c, tau)                           where one copy is at time tau: null (not made yet) or
//                                                  { A, kind, s, axis, lift }; placePoint(pl, x, y, out) -> [X, Y, Z]

import { boxOfXY } from './geom.js';
import { buildMesh } from './mesh.js';
import { copyState } from './replicate.js';

/**
 * What the 3D pane shows of the plan: the copies whose centre lies within `reach` tile radii of the tile's centre — a
 * round patch, so the tile stays readable when the camera has backed off to hold it — and at most `copies` of them
 * (a smaller patch if there are more). `near`: copies this many tile radii away or nearer are always shown (the tile's
 * own neighbours).
 */
const LIMITS = Object.freeze({ copies: 64, reach: 4.4, near: 2.1 });
/** How high a copy that turns or slides over the paper is lifted while it moves, in tile sizes (sqrt of the area). */
export const OVER = 0.014;
/** Copies that move at once are lifted to slightly different heights (this share more per step, 5 steps): no two coplanar. */
const OVER_STEP = 0.22;
/** How high the copy number `index` is over the paper at s of its way, a turn or a slide: up from it and down again, `over` at the most and its own share more. */
export const rideOver = (over, index, s) => { const bump = Math.sin(Math.PI * s); return over * (1 + OVER_STEP * (index % 5)) * Math.sqrt(bump > 0 ? bump : 0); };
/**
 * A copy is in the picture once its motion has come this far (eased s; about 2 % of its time): before that it lies on
 * its parent to within a hair, and a second sheet on the same spot only makes the nearly opaque paper denser there.
 */
export const START_S = 1e-4;
/** A copy's outline is drawn with every LINE_STEP-th boundary sample of the tile (and each edge's last). */
const LINE_STEP = 3;
/** The mesh of a copy: mesh.js densities for a tile that stays flat (a kaleidoscope cell's N; the roll groups' grid). */
export const COPY_DENSITY = Object.freeze({ kaleido: 4, grid: 8 });

/**
 * The copies of the plan in the 3D pane's patch (the tile first, then in the plan's order): every copy the window's
 * layers hold (c.phase >= 0) whose centre is within the patch's radius AND whose parent is in the patch too (a copy
 * comes out of its parent: without it there is nothing for it to come out of). The radius is LIMITS.reach tile radii,
 * less when that holds more than LIMITS.copies copies (never less than LIMITS.near).
 */
function tilingPatch({ copies }, centre, radius) {
  const dist = copies.map(({ g }) => Math.hypot(g.a * centre[0] + g.b * centre[1] + g.tx - centre[0], g.c * centre[0] + g.d * centre[1] + g.ty - centre[1]));
  const within = (rho) => {
    const inPatch = new Uint8Array(copies.length);              // (parents come before their children in the plan)
    return copies.filter((c, k) => (inPatch[k] = k === 0 || (c.phase >= 0 && inPatch[c.parent] && !(dist[k] > rho * radius + 1e-9)) ? 1 : 0));
  };
  let rho = LIMITS.reach, list = within(rho);
  while (list.length > LIMITS.copies + 1 && rho > LIMITS.near) { rho = Math.max(LIMITS.near, rho * 0.94); list = within(rho); }
  return list;
}

/**
 * Where the copy c of the pattern T is at time tau (seconds): null before it is made (its phase has not begun, or it has
 * not left its parent yet: START_S), else
 *   { A, kind, s, lift, axis }
 *   A      the affine map (tile -> plane) that is its view from above: its own element once it has landed, parent ∘ m(s)
 *          on its way (replicate.js copyState)
 *   kind   'rest' (landed), 'over' (a turn or a slide: it moves in the plane, lifted by `lift`), 'under' (a
 *          reflection or a glide: it turns about `axis`, below the plane)
 *   s      how far its motion has come (eased), 0 .. 1
 *   axis   for 'under': { px, py, nx, ny, dip } in TILE coordinates — a point of the mirror line / glide axis and
 *          the unit normal n. The height of the tile point q, d = (q - p) . n from the axis, is
 *            a mirror   -sin(π s) |d|          (its tile lies on one side of the line: all of it goes down; dip -1)
 *            a glide    -sin(π s) (d + dip)    dip (T.dips) >= the tile's largest |d|: the half-turn about the
 *                                              axis, sunk by dip sin(π s), so no part of it rises through the paper
 */
export function copyPlace({ plan, size, dips }, c, tau) {
  const st = copyState(plan, c, tau);
  if (!st || !(st.s > START_S)) return null;
  if (!st.moving) return { A: c.g, kind: 'rest', s: 1, lift: 0, axis: null };
  const m = c.motion;
  if (m.kind === 'reflection' || m.kind === 'glide') {
    const ax = m.axis, h = plan.copies[c.parent].g;
    // the axis as the plane has it: its direction made to point right (or straight up), so that the sense of the
    // half-turn does not depend on how the side pairing happens to be written
    let ux = h.a * ax.u[0] + h.b * ax.u[1], uy = h.c * ax.u[0] + h.d * ax.u[1];
    if (ux < -1e-9 || (Math.abs(ux) <= 1e-9 && uy < 0)) { ux = -ux; uy = -uy; }
    const wx = -uy, wy = ux;                                   // the plane's normal to it
    // ... pulled back to tile coordinates: d_plane(q) = (h(q) - h(p)) . w = (q - p) . (h_lin^T w)
    const nx = h.a * wx + h.c * wy, ny = h.b * wx + h.d * wy;
    return { A: st.A, kind: 'under', s: st.s, lift: 0, axis: { px: ax.p[0], py: ax.p[1], nx, ny, dip: m.kind === 'glide' ? dips.get(m) : -1 } };
  }
  // a turn or a slide: over the paper, each copy at its own small height (two that cross are never coplanar)
  return { A: st.A, kind: 'over', s: st.s, lift: rideOver(OVER * size, c.index, st.s), axis: null };
}

/** The point of space where the placement pl puts the tile point (x, y). */
export function placePoint(pl, x, y, out = [0, 0, 0]) {
  const A = pl.A;
  out[0] = A.a * x + A.b * y + A.tx;
  out[1] = A.c * x + A.d * y + A.ty;
  if (pl.kind === 'under') {
    const ax = pl.axis, d = (x - ax.px) * ax.nx + (y - ax.py) * ax.ny;
    out[2] = -Math.sin(Math.PI * pl.s) * (ax.dip < 0 ? Math.abs(d) : d + ax.dip);
  } else out[2] = pl.lift;
  return out;
}

/**
 * The mesh of the pattern for the 3D pane: the tile (copy 0) and the copies of `plan` in a round patch about it
 * (tilingPatch), every one a copy of ONE flat mesh of the tile.
 *   edges    the tile's boundary edge by edge: [{ edge, mirror, color, pts: Float32Array(2k) }] (unfold.js, scene.edges);
 *            the copies' outlines are made of every LINE_STEP-th point of them
 * -> T = {
 *   plan, layers, copies: [the plan's copies shown, the tile first], nv (vertices of one copy), n, m,
 *   pos: Float32Array(3 n), tri: Uint32Array(3 m), uv: Float32Array(2 n) (every vertex's point of the paper),
 *   xy: the tile's own, outlines: [{ copy (index into copies), edge, mirror, color, pts, out: Float32Array(3k), shown, moving, under, depth }],
 *   centre, radius (the tile's), size, dips, frame, shown (how many copies are in the picture), u
 * }
 */
export function buildTiling3D(group, domain, plan, { edges }) {
  const { n: nv, xy, tri: own } = buildMesh(group, domain, { density: group.kaleido ? COPY_DENSITY.kaleido : COPY_DENSITY.grid });
  const [x0, y0, x1, y1] = boxOfXY(xy), centre = [(x0 + x1) / 2, (y0 + y1) / 2];
  let radius = 0;
  for (let v = 0; v < nv; v++) radius = Math.max(radius, Math.hypot(xy[2 * v] - centre[0], xy[2 * v + 1] - centre[1]));
  const copies = tilingPatch(plan, centre, radius), layers = copies.reduce((k, c) => Math.max(k, c.depth), 0);
  const K = copies.length, n = K * nv;
  const pos = new Float32Array(3 * n), tri = new Uint32Array(K * own.length), uv = new Float32Array(2 * n);
  for (let k = 0; k < K; k++) {
    uv.set(xy, 2 * k * nv);
    for (let i = 0, o = k * own.length; i < own.length; i++) tri[o + i] = own[i] + k * nv;
  }
  // the copies' outlines: the tile's edges, thinned
  const thin = edges.map(({ edge, mirror, color, pts: p }) => {
    const last = p.length / 2 - 1, idx = [];
    for (let i = 0; i < last; i += LINE_STEP) idx.push(i);
    return { edge, mirror, color, pts: Float32Array.from([...idx, last].flatMap((i) => [p[2 * i], p[2 * i + 1]])) };
  });
  const outlines = [];
  for (let k = 1; k < K; k++) for (const e of thin) outlines.push({ copy: k, ...e, out: new Float32Array(1.5 * e.pts.length), shown: false, moving: false, under: false, depth: copies[k].depth });
  // a glide's copy sinks by the tile's half-width across its axis while it turns (copyPlace): measured per side pairing
  const dips = new Map();
  for (const { motion } of copies) {
    if (!motion || motion.kind !== 'glide' || dips.has(motion)) continue;
    const { p, u } = motion.axis, nx = -u[1], ny = u[0];
    let h = 0;
    for (let v = 0; v < nv; v++) h = Math.max(h, Math.abs((xy[2 * v] - p[0]) * nx + (xy[2 * v + 1] - p[1]) * ny));
    dips.set(motion, h);
  }
  return { plan, layers, copies, nv, n, m: tri.length / 3, pos, tri, uv, xy, outlines, centre, radius, size: domain.size, dips, frame: null, shown: 0, u: -1 };
}

/**
 * The pattern at progress u (replicate.js's u: 0 the tile alone, 1 every copy made): fills T.pos, every outline's
 * `out` (and whether it is in the picture, on its way, under the paper) and T.frame = the bounding sphere of what is
 * shown. A copy that is not made yet is drawn as nothing: all its vertices on one point of the tile.
 */
export function mapTiling3D(T, u) {
  const { copies, nv, pos, xy } = T;
  const tau = u * T.plan.T, out = [0, 0, 0];
  const places = new Array(copies.length);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, shown = 0;
  const hx = T.centre[0], hy = T.centre[1];
  for (let k = 0; k < copies.length; k++) {
    const pl = copyPlace(T, copies[k], tau);
    places[k] = pl;
    let o = 3 * k * nv;
    if (!pl) { for (let v = 0; v < nv; v++, o += 3) { pos[o] = hx; pos[o + 1] = hy; pos[o + 2] = 0; } continue; }
    shown++;
    for (let v = 0; v < nv; v++, o += 3) {
      placePoint(pl, xy[2 * v], xy[2 * v + 1], out);
      const X = out[0], Y = out[1], Z = out[2];
      pos[o] = X; pos[o + 1] = Y; pos[o + 2] = Z;
      if (X < x0) x0 = X; if (X > x1) x1 = X;
      if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
      if (Z < z0) z0 = Z; if (Z > z1) z1 = Z;
    }
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let r2 = 0;
  for (let k = 0; k < copies.length; k++) {
    if (!places[k]) continue;
    for (let v = 0, o = 3 * k * nv; v < nv; v++, o += 3) {
      const dx = pos[o] - cx, dy = pos[o + 1] - cy, dz = pos[o + 2] - cz, d = dx * dx + dy * dy + dz * dz;
      if (d > r2) r2 = d;
    }
  }
  T.frame = { center: [cx, cy, cz], radius: Math.sqrt(r2) || T.radius };
  for (const L of T.outlines) {
    const pl = places[L.copy];
    L.shown = !!pl;
    if (!pl) continue;
    L.moving = pl.kind !== 'rest'; L.under = pl.kind === 'under';
    const p = L.pts, q = L.out;
    for (let i = 0, k = p.length >> 1; i < k; i++) { placePoint(pl, p[2 * i], p[2 * i + 1], out); q[3 * i] = out[0]; q[3 * i + 1] = out[1]; q[3 * i + 2] = out[2]; }
  }
  T.shown = shown; T.u = u;
  return T;
}
