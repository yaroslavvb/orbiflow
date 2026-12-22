// unfold-copies.js — the copies of a tile grown into the pattern: what the sphere's Unfold (unfold-sph.js) and the open
// surfaces' (unfold-open.js) write alike. Each keeps its own: how a copy is found and where it stands (a turn of the
// globe; a motion of the plane), its outlines and the points a copy is framed by. The eye's way over the pattern is
// unfold-eye-way.js's (growEyeWay). Pure: no DOM, no WebGL.
//
//   progress(c, tau)             how far the copy c is on its way at tau of the plan's time: 0 on its parent, 1 at rest
//   planPhases(copies, pairs)    the plan's phases (tiling.js buildPlan): the first layer seam by seam and mirror by
//                                mirror, the later layers each at once. Sets each copy's t0, t1 and phase.
//                                -> { layers, phases, T, stops }
//   packCopies(own, low, K, uv)  one mesh for the tile (own) and its K - 1 copies (low), the paper's coordinates read
//                                from each mesh's field named uv -> { off, n, pos, tri, uv }
//   mapCopies(T, u)              the pattern T at u (0 the tile alone, 1 every copy made)
//   framedAt(T, u, buf)          the points that frame every copy out at u, for the eye's way
//   pushCopyLines(lines, …)      the pattern's lines (the hyperbolic surfaces' too)
//   pairCaption(plan, tile, …)   the words for what acts
//
// mapCopies and framedAt ask of the pattern, besides what packCopies made and the plan:
//   T.placer(c, s)               where the copy c stands at the share s of its way: a function of one point of the tile
//   T.lay(f, X, out, o)          that function over many: X as the surface keeps its points (T.own.X, T.low.X, an
//                                outline's X, T.hull), into out from o on -> where it stopped
//   T.hull, T.hullAt             the points a copy is framed by, and room for them where a copy stands
//   T.seed                       where the points of a copy that is not out yet wait

import { TIMING, phaseCaption } from './vendor/folding/hyperbolic/tiling.js';
import { START_S } from './vendor/folding/tiling3d.js';
import { CREASE_COLOR, hexToRgb } from './vendor/folding/palette.js';
import { clamp01, UNFOLD_WIDTHS, CREASE_GONE, seamColour, pushBaseEdges } from './unfold-scene.js';
import { smooth } from './vendor/zipper/geo/vec.js';

export const COPY_RGB = hexToRgb('#8a8a93');
const CREASE_RGB = hexToRgb(CREASE_COLOR);

export const progress = (c, tau) => (c.index === 0 ? 1 : tau <= c.t0 ? 0 : tau < c.t1 ? ((s) => (s > START_S ? s : 0))(smooth((tau - c.t0) / (c.t1 - c.t0))) : 1);

export function planPhases(copies, pairs) {
  const layers = copies.reduce((k, c) => Math.max(k, c.depth), 0), phases = [], firstKeys = [];
  for (const c of copies) if (c.depth === 1 && !firstKeys.includes(pairs[c.pair].key)) firstKeys.push(pairs[c.pair].key);
  let t = 0;
  for (const key of firstKeys) {
    const members = copies.filter((c) => c.depth === 1 && pairs[c.pair].key === key);
    phases.push({ layer: 1, key, t0: t, t1: t + TIMING.first, copies: members.map((c) => c.index), pair: members[0].pair });
    t += TIMING.first;
  }
  const later = [];
  for (let k = 2; k <= layers; k++) later.push(Math.max(TIMING.min, TIMING.next * TIMING.decay ** (k - 2)));
  const sum = later.reduce((s, v) => s + v, 0), squeeze = sum > TIMING.later ? TIMING.later / sum : 1;
  for (let k = 2; k <= layers; k++) {
    const d = later[k - 2] * squeeze;
    phases.push({ layer: k, key: 'layer' + k, t0: t, t1: t + d, copies: copies.filter((c) => c.depth === k).map((c) => c.index), pair: -1 });
    t += d;
  }
  phases.forEach((ph, i) => { for (const c of ph.copies) { copies[c].t0 = ph.t0; copies[c].t1 = ph.t1; copies[c].phase = i; } });
  copies[0].t0 = copies[0].t1 = 0; copies[0].phase = -1;
  const total = Math.max(t, 0.5);
  return { layers, phases, T: total, stops: phases.slice(0, -1).map((ph) => ({ t: ph.t1 / total, label: '' })) };
}

export function packCopies(own, low, K, uvKey) {
  const off = new Uint32Array(K + 1);
  for (let k = 0; k < K; k++) off[k + 1] = off[k] + (k ? low.n : own.n);
  const n = off[K], m = own.tri.length + (K - 1) * low.tri.length;
  const pos = new Float32Array(3 * n), tri = new Uint32Array(m), uv = new Float32Array(2 * n);
  for (let k = 0, o = 0; k < K; k++) {
    const L = k ? low : own;
    uv.set(L[uvKey], 2 * off[k]);
    for (let i = 0; i < L.tri.length; i++) tri[o + i] = L.tri[i] + off[k];
    o += L.tri.length;
  }
  return { off, n, pos, tri, uv };
}

/** The pattern at u (0 the tile alone, 1 every copy made): fills T.pos, the outlines and T.frame, the sphere about the middle of the box of what is shown. */
export function mapCopies(T, u) {
  const { plan, copies, off, pos, state, sOf, hull, hullAt: at, seed, round } = T, tau = clamp01(u) * plan.T, fns = new Array(copies.length);
  const kindOf = (k) => plan.pairs[copies[k].pair].motion.kind;
  let shown = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let k = 0; k < copies.length; k++) {
    const c = copies[k], s = progress(c, tau), code = s <= 0 ? 0 : s >= 1 ? 2 : 1;
    sOf[k] = s;
    if (code) {
      shown++;
      fns[k] = T.placer(c, s);
      T.lay(fns[k], hull, at, 0);
      for (let i = 0; i < at.length; i += 3) {
        if (at[i] < x0) x0 = at[i]; if (at[i] > x1) x1 = at[i];
        if (at[i + 1] < y0) y0 = at[i + 1]; if (at[i + 1] > y1) y1 = at[i + 1];
        if (at[i + 2] < z0) z0 = at[i + 2]; if (at[i + 2] > z1) z1 = at[i + 2];
      }
    }
    if (code !== 1 && state[k] === code) continue;
    state[k] = code;
    // (a copy that lies on the globe, or rides over it on its way round a point, is shaded as the globe is: render3d-mesh.js, roundNormals)
    if (round) round.of.fill(code === 2 || (code === 1 && kindOf(k) === 'rotation') ? 1 : 0, off[k], off[k + 1]);
    if (code) T.lay(fns[k], (k ? T.low : T.own).X, pos, 3 * off[k]);
    else for (let o = 3 * off[k]; o < 3 * off[k + 1]; o += 3) { pos[o] = seed[0]; pos[o + 1] = seed[1]; pos[o + 2] = seed[2]; }
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  let r2 = 0;
  for (let k = 0; k < copies.length; k++) {
    if (!state[k]) continue;
    T.lay(fns[k], hull, at, 0);
    for (let i = 0; i < at.length; i += 3) r2 = Math.max(r2, (at[i] - cx) ** 2 + (at[i + 1] - cy) ** 2 + (at[i + 2] - cz) ** 2);
  }
  T.frame = { center: [cx, cy, cz], radius: Math.sqrt(r2) || T.radius };
  for (const L of T.outlines) {
    const k = L.copy, code = state[k], kind = kindOf(k);
    // (an edge two copies share is drawn by the earlier of the two once both lie)
    L.shown = code > 0 && !(code === 2 && L.dup >= 0 && state[L.dup] === 2); L.moving = code === 1;
    if (!code) { L.state = 0; continue; }
    if (code === 2 && L.state === 2) continue;
    L.state = code;
    // (a turn and a slide ride over the paper; any other motion turns the copy over, under it)
    L.under = code === 1 && kind !== 'rotation' && kind !== 'translation';
    T.lay(fns[k], L.X, L.out, 0);
  }
  T.shown = shown; T.u = u; T.tau = tau;
  return T;
}

/** The points that frame every copy out at u, into buf as [x, y, z, …]. -> how many numbers it put (unfold-eye-way.js, growEyeWay) */
export function framedAt(T, u, buf) {
  const tau = clamp01(u) * T.plan.T;
  let m = 0;
  for (const c of T.copies) {
    const s = progress(c, tau);
    if (s > 0) m = T.lay(T.placer(c, s), T.hull, buf, m);
  }
  return m;
}

/** A cusped tile's outer copy outlines fade smoothly to invisible toward the rim (disc radii). */
const CUSP_EDGE_FADE = Object.freeze([0.85, 0.96]);

/** The lines of the pattern T of a scene: the tile's creases as they go, the copies' seams thin and gray, their mirrors in red, the tile's own edges bold. */
export function pushCopyLines(lines, scene, T, u, k, look) {
  const thin = Math.max(k, 0.85), ink = look.ink || [0.1, 0.1, 0.12];
  const ca = scene.fold.still ? 0 : 1 - smooth(u / CREASE_GONE);
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: UNFOLD_WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  const byEdge = new Map(scene.edges.map((e) => [e.edge, e])), edgeFade = T.D && T.D.cusped ? CUSP_EDGE_FADE : null;
  for (const L of T.outlines) {
    if (!L.shown || L.kind === 'mirror') continue;
    // (a copy's waist: a thin line, as the tile's own)
    const first = L.moving && L.first && L.kind !== 'open';
    if (!first && L.alpha <= 0.004) continue;
    const e = first && byEdge.get(L.edge);
    const line = { points: L.out, color: e ? seamColour(look, e) : look.copy || COPY_RGB, width: (first ? UNFOLD_WIDTHS.copyMoving : UNFOLD_WIDTHS.copy) * thin, alpha: first ? 1 : L.alpha, xray: L.under ? 0 : 0.25 };
    if (edgeFade && !first) line.fade = edgeFade;
    lines.push(line);
  }
  // (a tile that does not reach the rim has its mirrors out to the rim, tiling.js OUTLINE_FAINT: the small ones are thinner
  // there, so that the rim is a net of them and no band of their colour)
  const thinOf = T.whole ? (a) => 0.3 + 0.7 * a : (a) => 0.5 + 0.5 * a;
  for (const L of T.outlines) {
    if (!L.shown || L.kind !== 'mirror' || !(L.alpha > 0.004)) continue;
    const line = { points: L.out, color: look.mirror || ink, width: UNFOLD_WIDTHS.copyMirror * thin * thinOf(L.alpha), alpha: L.alpha, xray: L.under ? 0 : 0.3 };
    if (edgeFade && !L.moving) line.fade = edgeFade;
    lines.push(line);
  }
  pushBaseEdges(lines, scene, k, look);
}

/** The words for what acts at the share `tile` of the plan (tiling.js, planCaption, for a plan of pairs). */
export const pairCaption = (plan, tile, words) => phaseCaption(plan, clamp01(tile) * plan.T, (ph) => plan.pairs[ph.pair].motion, words);
