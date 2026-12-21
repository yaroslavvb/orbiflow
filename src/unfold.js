// unfold.js — Flat (and hyperbolic via unfold-hyp.js) surface unfolding into tile and pattern. Pure: no DOM, no WebGL.

import { BY_ID, GROUPS, latticeCoords } from './vendor/folding/groups.js';
import { apply } from './vendor/folding/geom.js';
import { buildDomain, makeWarp } from './vendor/folding/domain.js';
import { buildMesh } from './vendor/folding/mesh.js';
import { createFold, foldMeshOptions } from './vendor/folding/folds/index.js';
import { printFor, printUniforms, DEFAULT_PATTERN } from './vendor/folding/pattern.js';
import { replicationPlan, planCaption } from './vendor/folding/replicate.js';
import { buildTiling3D, mapTiling3D, copyPlace, placePoint } from './vendor/folding/tiling3d.js';
import { journeyLayout, journeyStops } from './vendor/folding/journey.js';
import { classColor, hexToRgb, CREASE_COLOR, RECUT_COLOR, PRINT_FRONT, PRINT_BACK, PRINT_OPACITY, SURFACE_FRONT, SURFACE_BACK, SURFACE_OPACITY } from './vendor/folding/palette.js';
import {
  clamp01, smooth, frameOf, UNFOLD_WIDTHS, CREASE_GONE,
  EYE_PACE, EYE_STEPS, pushBaseEdges, finalizeEyeWay, growEyeWay, smoothEyeWay, evalEyeFrame, handleLeadSets,
  toKleinPt, fromKleinPt,
} from './unfold-handle.js';
import { leadPlan, leastTurn } from './unfold-lead.js';
import { turnAbout } from './unfold-cell.js';
import { mirrorsStart, plateFace } from './unfold-lead-hyp.js';
import { apply as applyH, inv as invH, boost as boostH } from './vendor/folding/hyperbolic/h2.js';
import { HOME_EYE, homeAxes } from './round-plate.js';
import { axesOf, qconj, qmul, qpow, rollQ, viewOf } from './turn.js';
import { fadeCol } from './gl3-mesh.js';
import { canUnfoldHyp, buildUnfoldHyp, mapUnfoldHyp, tilingOfHyp, mapTilingHyp, tilingLinesHyp, wordsAtHyp, frameOverPatternHyp } from './unfold-hyp.js';

export { journeyOf, stateOf, stopOf, nextTarget, segmentSeconds, normalizeState, AT_STOP } from './vendor/folding/journey.js';
export { EYE_PACE };
/** a then b as one rotation: the quaternion b·a is qmul(b, a) (Hamilton's product, [x, y, z, w]): turn.js's. */
export { qmul };

/** The seventeen, in The Folding's order. */
export const UNFOLD_IDS = Object.freeze(GROUPS.map((g) => g.id));
export const canUnfold = (id) => typeof id === 'string' && (Object.prototype.hasOwnProperty.call(BY_ID, id) || canUnfoldHyp(id));

// ---- drawing constants & page look ----------------------------------------------------------------------------------
export const WIDTHS = Object.freeze({
  edge: UNFOLD_WIDTHS.edge, crease: UNFOLD_WIDTHS.crease, axis: UNFOLD_WIDTHS.axis, cut: UNFOLD_WIDTHS.cut,
  copy: UNFOLD_WIDTHS.copy, copyMoving: UNFOLD_WIDTHS.copyMoving, copyMirror: UNFOLD_WIDTHS.copyMirror,
});
const CREASE_SAMPLES = 13;
const CREASE_FADE = { hinge: [0.45, 1], crosscap: [0.2, 0.47] };
export const LABEL_FADE = Object.freeze([0.12, 0.4]);
export const PATTERN_LABELS = Object.freeze([1.5, 2.6]);
const ZWSP = '​';
const PATTERN_TAG = 24;
export const tagOf = (s) => { let n = 0; while (n < s.length && s.charCodeAt(s.length - 1 - n) === 0x200b) n++; return n; };

const CREASE_RGB = hexToRgb(CREASE_COLOR), CUT_RGB = hexToRgb(RECUT_COLOR), COPY_RGB = hexToRgb('#575766'), RIM_RGB = hexToRgb('#8a8a93');
const PRINT_FRONT_RGB = PRINT_FRONT.map(hexToRgb), PRINT_BACK_RGB = PRINT_BACK.map(hexToRgb);
export const DAY_LOOK = Object.freeze({ ink: Object.freeze(hexToRgb('#1a1a1f')) });

export const PAGE_MIRROR = Object.freeze([0.85, 0.23, 0.2]);
/**
 * The line a sheet passes through itself along. His note of Mon 14 Dec 2026, 10:14: "mark it with a red line so I can
 * see a red line indicating where the self-intersection is happening." The red is the one the page's figure draws a
 * cross-cap's seam in (PAGE_MIRROR, as gl3-mesh.js's emitCrosscap has it), the line plain and seen through the sheet
 * in front of it. It is wider than the tile's edge, because the edge lies along it wherever the edge is sewn there
 * (22×'s seam, ×'s on the figure): at 3 px on the edge's 4.5 it read as ink with a red core, purple from afar.
 * unfold-cross.js draws the same line where a fold does not know its own.
 */
export const CROSS_LINE = Object.freeze({ width: UNFOLD_WIDTHS.edge + 0.7, xray: 0.8 });
/** What a view shows of it, for the checks: of the lines handed to the renderer, the ones that are this line (they carry `cross`). */
export function crossShown(lines) {
  let n = 0, length = 0, alpha = 1;
  const at = [];
  for (const l of lines || []) {
    if (!l.cross) continue;
    const p = l.points, m = p.length / 3;
    n++;
    if ((l.alpha ?? 1) < alpha) alpha = l.alpha ?? 1;
    for (let i = 1; i < m; i++) length += Math.hypot(p[3 * i] - p[3 * i - 3], p[3 * i + 1] - p[3 * i - 2], p[3 * i + 2] - p[3 * i - 1]);
    // (its two ends and its middle)
    for (const i of [0, (m - 1) >> 1, m - 1]) at.push([p[3 * i], p[3 * i + 1], p[3 * i + 2]]);
  }
  return { lines: n, length, alpha: n ? alpha : 0, at };
}
export const PAGE_SEAMS = Object.freeze(['#CC79A7', '#332288', '#994F00', '#56B4E9', '#BB5566', '#5D3A9B', '#117733', '#6699CC'].map((h) => Object.freeze(hexToRgb(h))));
export const PRINT_TONE = 0.87;
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export function pageLook(theme, dark = false) {
  const two = (c) => [[c[0], c[1], c[2]], [c[0] * PRINT_TONE, c[1] * PRINT_TONE, c[2] * PRINT_TONE]];
  const seams = dark ? PAGE_SEAMS.map((c) => mix3(c, [1, 1, 1], 0.22)) : PAGE_SEAMS;
  return {
    ink: theme.ink, cut: dark ? [0.66, 0.66, 0.7] : CUT_RGB, copy: dark ? [0.32, 0.32, 0.38] : COPY_RGB, rim: dark ? [0.5, 0.5, 0.56] : RIM_RGB,
    mirror: PAGE_MIRROR, seams, outside: two(theme.front), inside: two(theme.back),
    // (what a rim that runs on pales into: the page's own figures' gray, gl3-mesh.js)
    fade: fadeCol(theme),
  };
}
const seamColour = (look, e) => (look && look.seams && e.seam >= 0 ? look.seams[e.seam % look.seams.length] : e.color);

function nearestSample(pts, x, y) {
  let best = 0, bd = Infinity;
  for (let k = 0, m = pts.length >> 1; k < m; k++) {
    const dx = pts[2 * k] - x, dy = pts[2 * k + 1] - y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

/** Which cone points of a tile are one point of the orbifold: an element of the group carries one onto the other. */
function coneClasses(group, cones) {
  const cls = new Array(cones.length).fill(-1), q = [0, 0], L = [0, 0];
  let k = 0;
  const same = (a, b) => {
    for (const r of group.reps) {
      apply(r, a.x, a.y, q);
      latticeCoords(group, q[0] - b.x, q[1] - b.y, L);
      if (Math.abs(L[0] - Math.round(L[0])) < 1e-6 && Math.abs(L[1] - Math.round(L[1])) < 1e-6) return true;
    }
    return false;
  };
  for (let i = 0; i < cones.length; i++) {
    if (cls[i] >= 0) continue;
    cls[i] = k;
    for (let j = i + 1; j < cones.length; j++) {
      if (cls[j] < 0 && cones[j].order === cones[i].order && !!cones[j].onMirror === !!cones[i].onMirror && same(cones[i], cones[j])) cls[j] = k;
    }
    k++;
  }
  return cls;
}

/**
 * Everything of a flat surface's unfolding that does not depend on the time: the tile of the cut the group opens on
 * in The Folding (its first preset), the mesh, the fold, the print, and the points of every line and mark with the
 * piece each belongs to. null for a surface that is not one of the seventeen.
 */
export function buildUnfold(id, { pattern = DEFAULT_PATTERN, chart = 'disc' } = {}) {
  if (!canUnfold(id)) return null;
  if (canUnfoldHyp(id)) {
    // (a hyperbolic surface: unfold-hyp.js makes the scene; it is left closed, as the view opens on it)
    const sc = buildUnfoldHyp(id, { chart });
    if (!sc) return null;
    mapUnfold(sc, 1);
    sc.seenTop = seenTop(sc);
    return sc;
  }
  const group = BY_ID[id];
  const p = (group.presets && group.presets[0]) || { seed: group.center };
  const ok = (a) => a && a.length >= 2 && Number.isFinite(+a[0]) && Number.isFinite(+a[1]);
  const seed = [+p.seed[0], +p.seed[1]], anchor = ok(p.anchor) ? [+p.anchor[0], +p.anchor[1]] : seed.slice();
  const domain = buildDomain(group, { seed, metric: p.metric ? p.metric.slice() : undefined, warp: makeWarp(group, 0) });
  // (the Möbius band: the page's own band is twisted the other way from The Folding's, and a band cannot be moved
  // onto its mirror image. The Folding offers either twist; the page's is asked for: unfold-lead.js.)
  const tune = group.fold === 'mobius' ? { twist: -1 } : null;
  const fold = createFold(group, domain, buildMesh(group, domain, foldMeshOptions(group)), tune ? { anchor, recut: true, tune } : { anchor, recut: true });
  const M = fold.mesh, n = M.n;                     // (draw from the fold's mesh: a fold may hand back a finer one)
  const size = domain.size || Math.sqrt(group.domainArea);
  let print = null;
  try { print = printFor(group, pattern) || null; } catch { print = null; }

  // the seams' colours, as the plane of The Folding gives them to a tile it sees for the first time: the classes of
  // glued edges in their order take the palette's colours in theirs
  const seamCls = [...new Set(domain.edges.filter((e) => e.kind === 'cut').map((e) => e.cls))].sort((a, b) => a - b);
  const colourOf = (e) => hexToRgb(classColor(Math.max(0, seamCls.indexOf(e.cls))));

  // the boundary: one line per edge of the tile (a re-cut tile: per run of an edge on one piece)
  const edges = [];
  for (const b of M.boundaryRuns || M.boundary) {
    if (!b || !b.pts || b.pts.length < 4) continue;
    const e = domain.edges[b.edge], mirror = !e || e.kind === 'mirror';
    edges.push({ edge: b.edge, mirror, color: mirror ? null : colourOf(e), seam: mirror ? -1 : Math.max(0, seamCls.indexOf(e.cls)), pts: b.pts, cells: b.cells, out: new Float32Array(3 * (b.pts.length >> 1)) });
  }
  const seamOf = new Map(edges.map((e) => [e.edge, e.seam]));
  // the creases: where the tile bends on its way, each carried by the piece on its far side
  const creases = [];
  for (const c of M.creases || []) {
    if (!c || !c.pts || c.pts.length < 4) continue;
    const xy = new Float64Array(2 * CREASE_SAMPLES);
    for (let k = 0; k < CREASE_SAMPLES; k++) {
      const u = k / (CREASE_SAMPLES - 1);
      xy[2 * k] = (1 - u) * c.pts[0] + u * c.pts[2]; xy[2 * k + 1] = (1 - u) * c.pts[1] + u * c.pts[3];
    }
    creases.push({ xy, cell: c.b != null ? c.b : (c.a != null ? c.a : 0), out: new Float32Array(3 * CREASE_SAMPLES) });
  }
  // where a re-cut tile is cut (xx, 22x: recut.js), on the pieces, and once each on the flat tile
  const cuts = [], cutsFlat = [];
  for (const c of M.cuts || []) {
    if (!c || !c.pts || c.pts.length < 4) continue;
    cuts.push({ pts: c.pts, cells: c.cells, out: new Float32Array(3 * (c.pts.length >> 1)) });
  }
  for (const c of M.cutsFlat || []) {
    if (!c || !c.pts || c.pts.length < 4) continue;
    const k = c.pts.length >> 1, out = new Float32Array(3 * k);
    for (let i = 0; i < k; i++) { out[3 * i] = c.pts[2 * i]; out[3 * i + 1] = c.pts[2 * i + 1]; }
    cutsFlat.push({ pts: c.pts, out });
  }
  // the cone points and corners: each takes the piece of the nearest boundary sample
  const cones = (domain.conePoints || []).map((c) => {
    let cell = 0, bd = Infinity;
    for (const e of edges) {
      if (!e.cells) continue;
      const k = nearestSample(e.pts, c.x, c.y), d = Math.hypot(e.pts[2 * k] - c.x, e.pts[2 * k + 1] - c.y);
      if (d < bd) { bd = d; cell = e.cells[k]; }
    }
    if (bd === Infinity && typeof M.locate === 'function') cell = M.locate(c.x, c.y);
    return { x: c.x, y: c.y, cell, order: c.order, onMirror: !!c.onMirror, label: (c.onMirror ? '∗' : '') + c.order, p: [c.x, c.y, 0] };
  });
  coneClasses(group, cones).forEach((k, i) => { cones[i].cls = k; });

  const scene = {
    id, group, domain, fold, M, n, size, print, anchor, seamOf, printU: null,
    pos: new Float32Array(3 * n), edges, creases, cuts, cutsFlat, cones,
    stops: fold.stops || [], duration: fold.still ? 0 : fold.duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
  };
  // (it is left closed, as the view opens on it)
  mapUnfold(scene, 1);
  scene.seenTop = seenTop(scene);
  return scene;
}

/**
 * Of what the eye sees of the closed surface (the scene as it is mapped, seen from far along +z, the side its seams
 * open on), the share that is the TOP of the sheet: the side that faces +z when the tile lies flat. Near 0 for a
 * surface that closes over its top (a pillow: its flaps fold over, and what is seen is their underside); 1 for a
 * tile that does not fold; and for a one-sided surface whichever side happens to lie in front.
 * By a small depth map: each cell of a G x G grid over the surface takes the triangle that is frontmost at its middle.
 */
export function seenTop(scene, G = 56) {
  const { pos, M, n } = scene, tri = M.tri, xy = M.xy;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < 3 * n; k += 3) { x0 = Math.min(x0, pos[k]); x1 = Math.max(x1, pos[k]); y0 = Math.min(y0, pos[k + 1]); y1 = Math.max(y1, pos[k + 1]); }
  if (!(x1 > x0) || !(y1 > y0)) return 1;
  const kx = G / (x1 - x0), ky = G / (y1 - y0), depth = new Float32Array(G * G).fill(-Infinity), side = new Int8Array(G * G);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    const ax = (pos[3 * a] - x0) * kx, ay = (pos[3 * a + 1] - y0) * ky, bx = (pos[3 * b] - x0) * kx, by = (pos[3 * b + 1] - y0) * ky, cx = (pos[3 * c] - x0) * kx, cy = (pos[3 * c + 1] - y0) * ky;
    const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(det) < 1e-9) continue;                                    // (seen edge on)
    // (the same triangle on the flat tile: which way round it goes there)
    const flat = (xy[2 * b] - xy[2 * a]) * (xy[2 * c + 1] - xy[2 * a + 1]) - (xy[2 * b + 1] - xy[2 * a + 1]) * (xy[2 * c] - xy[2 * a]);
    const top = det > 0 === flat > 0 ? 1 : -1;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(G - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), j1 = Math.min(G - 1, Math.floor(Math.max(ay, by, cy)));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5, py = j + 0.5;
        const l1 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / det, l2 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / det, l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        const z = l1 * pos[3 * a + 2] + l2 * pos[3 * b + 2] + l3 * pos[3 * c + 2], q = j * G + i;
        if (z > depth[q]) { depth[q] = z; side[q] = top; }
      }
    }
  }
  let seen = 0, tops = 0;
  for (let q = 0; q < G * G; q++) if (side[q]) { seen++; if (side[q] > 0) tops++; }
  return seen ? tops / seen : 1;
}

function toPolylines(v) {
  if (!v) return [];
  if (ArrayBuffer.isView(v)) return v.length >= 6 ? [v] : [];
  if (Array.isArray(v)) {
    if (!v.length) return [];
    if (typeof v[0] === 'number') return v.length >= 6 ? [Float32Array.from(v)] : [];
    return v.flatMap(toPolylines);
  }
  return v.points ? toPolylines(v.points) : [];
}

/**
 * The scene at t (1 the surface, 0 the flat tile): fills scene.pos, every line's `out`, every cone's `p`, scene.axis
 * (the double line of the two shapes that pass through themselves) and scene.frame, the bounding sphere. A point the
 * fold gives as not a number stays at its flat place and is counted in scene.nonFinite.
 */
export function mapUnfold(scene, t) {
  scene.axisSeen = scene.twoTone = 1;                                        // (past the first leg the sheet is itself: mapLead)
  scene.axisIs = axisIsCrossing(scene, clamp01(t));
  if (scene.hyp) return mapUnfoldHyp(scene, t);
  t = clamp01(t);
  const F = scene.fold.at(t), out = [0, 0, 0];
  const { M, n, pos } = scene, xy = M.xy, cellOf = M.cell;
  let bad = 0;
  for (let v = 0, j = 0, k = 0; v < n; v++, j += 2, k += 3) {
    const x = xy[j], y = xy[j + 1];
    out[0] = out[1] = out[2] = NaN;
    F(x, y, cellOf[v], out);
    let px = out[0], py = out[1], pz = out[2];
    if (!Number.isFinite(px + py + pz)) { bad++; px = x; py = y; pz = 0; }
    pos[k] = px; pos[k + 1] = py; pos[k + 2] = pz;
  }
  scene.frame = frameOf(pos, n, scene.size);
  const put = (x, y, cell, arr, o) => {
    out[0] = out[1] = out[2] = NaN;
    F(x, y, cell, out);
    if (!Number.isFinite(out[0] + out[1] + out[2])) { bad++; out[0] = x; out[1] = y; out[2] = 0; }
    arr[o] = out[0]; arr[o + 1] = out[1]; arr[o + 2] = out[2];
  };
  for (const e of scene.edges) { const p = e.pts, c = e.cells; for (let k = 0, m = p.length >> 1; k < m; k++) put(p[2 * k], p[2 * k + 1], c ? c[k] : 0, e.out, 3 * k); }
  for (const c of scene.creases) for (let k = 0; k < CREASE_SAMPLES; k++) put(c.xy[2 * k], c.xy[2 * k + 1], c.cell, c.out, 3 * k);
  for (const c of scene.cones) put(c.x, c.y, c.cell, c.p, 0);
  for (const c of scene.cuts) { const p = c.pts, cl = c.cells; for (let k = 0, q = p.length >> 1; k < q; k++) put(p[2 * k], p[2 * k + 1], cl[k], c.out, 3 * k); }
  scene.axis = [];
  if (typeof scene.fold.doubleLine === 'function') {
    for (const pl of toPolylines(scene.fold.doubleLine(t))) {
      let ok = true;
      for (let i = 0; i < pl.length; i++) if (!Number.isFinite(pl[i])) { ok = false; break; }
      if (ok) scene.axis.push(pl); else bad++;
    }
  }
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

/**
 * How far the fold's own line is, at t, a line the sheet passes through itself along: 1 it is, 0 it is not yet. The
 * cross-cap's is one whenever the fold gives it (folds/crosscap.js: it grows out of the tip as the sheets come to
 * meet). The bottle's are the tile's own lines, "the lines of the tile that become the curve" (folds/bottle.js): the
 * neck comes in through the wall only as its two ends are sewn, at the very end. Measured on ××, Mon 14 Dec 2026
 * (self-cross.js on the sheet): at t = 1 the neck's end crosses 359 triangles of the wall, at 0.99 it crosses 21, at
 * 0.97 none. Until then unfoldLines keeps those lines as they were, ink and dashed, and takes them to red over the
 * last hundredth, so that nothing jumps.
 */
const BOTTLE_SEWN = 0.01;
export const axisIsCrossing = (scene, t) => (scene && scene.group && scene.group.fold === 'klein' ? smooth((t - (1 - BOTTLE_SEWN)) / BOTTLE_SEWN) : 1);

function creaseFade(foldType, fold) {
  const T = foldType === 'crosscap' && fold && fold.times;
  if (T && Number.isFinite(T.hingeEnd) && Number.isFinite(T.halfEnd) && T.hingeEnd > 0 && T.halfEnd > 0.5 * T.hingeEnd && T.halfEnd <= 1) return [0.5 * T.hingeEnd, T.halfEnd];
  return CREASE_FADE[foldType] || null;
}
/** How strong the creases are at t: 1 while the tile bends there, 0 when the fold is complete. */
export function creaseAlpha(scene, t) {
  if (typeof scene.fold.creaseAlpha === 'function') return scene.fold.creaseAlpha(t);
  const f = creaseFade(scene.group.fold, scene.fold);
  return f ? 1 - smooth((t - f[0]) / (f[1] - f[0])) : 1;
}

/**
 * The lines of the mapped scene, bottom to top: the creases, where a re-cut tile is cut, the seams in their zippers'
 * colours, the mirror edges in ink, and last the double line of a shape that passes through itself. k scales the
 * widths (lineScale).
 */
export function unfoldLines(scene, k = 1, look = DAY_LOOK) {
  const lines = [], thin = Math.max(k, 0.85), ink = look.ink;
  const ca = creaseAlpha(scene, scene.t);
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  if (scene.cuts.length && typeof scene.fold.cutStyle === 'function') {
    const cs = scene.fold.cutStyle(scene.t);
    const list = !(scene.t > 0) && scene.cutsFlat.length ? scene.cutsFlat : scene.cuts;
    if (cs && cs.alpha > 0.004) for (const c of list) lines.push({ points: c.out, color: look.cut || CUT_RGB, width: WIDTHS.cut * cs.width * thin, alpha: cs.alpha, dashed: !!cs.dashed, xray: 0.45 });
  }
  pushBaseEdges(lines, scene, k, look, (e) => seamColour(look, e));
  // The double line: red where the sheet passes through itself along it (CROSS_LINE), and the tile's own line, ink and
  // dashed as it always was, while it is not that yet (axisIsCrossing).
  const da = scene.axisSeen ?? 1, is = scene.axisIs ?? 1;
  if (da > 0.004) for (const p of scene.axis) {
    if (is < 0.996) lines.push({ points: p, color: ink, width: WIDTHS.axis * thin, dashed: true, xray: 0.7, ...(da * (1 - is) < 1 ? { alpha: da * (1 - is) } : {}) });
    if (is > 0.004) lines.push({ points: p, color: look.mirror || PAGE_MIRROR, width: CROSS_LINE.width * thin, xray: CROSS_LINE.xray, cross: true, ...(da * is < 1 ? { alpha: da * is } : {}) });
  }
  return linesThrough(scene, lines);
}

export const labelFade = (d) => smooth((d - LABEL_FADE[0]) / (LABEL_FADE[1] - LABEL_FADE[0]));

function visibleCones(scene) {
  const eps = 2e-3 * scene.size, cones = scene.cones, out = [];
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    let d = Infinity;
    for (let j = 0; j < i; j++) {
      const o = cones[j];
      if (o.cls === c.cls) d = Math.min(d, Math.hypot(o.p[0] - c.p[0], o.p[1] - c.p[1], o.p[2] - c.p[2]));
    }
    if (d >= eps) out.push({ c, d, i });
  }
  return out;
}

export function unfoldMarkers(scene, k = 1, look = DAY_LOOK) {
  const first = [], later = [], sz = Math.max(k, 0.8);
  for (const { c, d, i } of visibleCones(scene)) {
    const m = { p: [c.p[0], c.p[1], c.p[2]], color: look.ink, size: (c.onMirror ? 12 : 11) * sz, shape: c.onMirror ? 'ring' : 'dot', label: c.label };
    if (d === Infinity) { first.push(m); continue; }
    const a = labelFade(d / scene.size);
    m.labelAlpha = a;
    m.label = a < 0.02 ? '' : c.label + ZWSP.repeat(i + 1);
    later.push(m);
  }
  return first.concat(later);
}

export function unfoldPoints(scene) {
  // (a point at infinity has no mark, as on the page: marks.js, `marked`)
  return visibleCones(scene).filter(({ c }) => Number.isFinite(c.order)).map(({ c, d }) => ({
    p: [c.p[0], c.p[1], c.p[2]], order: c.order, onMirror: c.onMirror, cls: c.cls, alpha: d === Infinity ? 1 : labelFade(d / scene.size),
  }));
}

/** How far the paper's two sides are swapped at t (a tile that ends up turned over; ** turns its page on the way). */
export function paperMix(fold, t = 1) {
  if (!fold) return 0;
  if (typeof fold.mirroredAt === 'function') return clamp01(fold.mirroredAt(clamp01(t)));
  return fold.mirrored === true ? 1 : 0;
}
/**
 * A sheet is solid: nothing shows through it, and what lies behind it is not seen. His note of Fri 11 Dec 2026,
 * 22:06, on ∗532: "the ball has opacity I think that's unnecessary. Generally speaking, the unfolding shapes, I
 * don't need opacity unless it has internal surfaces like Klein bottle, but generally make it, solid, no
 * transparency." Not so a shape that passes through itself, The Folding's Klein bottle and its cross-cap: such a
 * sheet stays a little clear as it was, and its lines show through it, the double line among them.
 */
export const sheetIsSolid = (scene) => !!scene && !(scene.group && (scene.group.fold === 'klein' || scene.group.fold === 'crosscap' || scene.group.fold === 'projective' || scene.group.crosscap));
/** The lines as the sheet shows them: through a solid one, none. */
export function linesThrough(scene, lines) {
  if (sheetIsSolid(scene)) for (const l of lines) l.xray = 0;
  return lines;
}
/**
 * The renderer's style for the sheet at t. With a print: The Folding's paper, front teal and back sand in two tones
 * each; solid, or nearly opaque where the shape passes through itself (sheetIsSolid). Without a print (one that
 * could not be made): its plain sheet, solid or translucent likewise.
 */
export function paperOf(scene, t = 1, look = null, tone = 1) {
  const m = paperMix(scene.fold, t), mix = (a, b) => a.map((c, i) => c * (1 - m) + b[i] * m);
  const solid = sheetIsSolid(scene), PRINT_OP = solid ? 1 : PRINT_OPACITY, PLAIN_OP = solid ? 1 : SURFACE_OPACITY;
  if (look && look.outside && look.inside) {
    // The page's look. The Folding's rule is kept (a sheet with two sides, and a tile that ends turned over swaps
    // them), its colours are not: the side of the sheet that the closed surface shows the eye is the figure's
    // outside, teal, as every figure of the page is, and the other side its inside, sand. So a surface that closes
    // over the top of its tile (the pillows, the torus, the tube, the bottle) opens to show sand, and its flat tile
    // and its pattern are sand; a tile that does not fold (a kaleidoscope's), and the one-sided surfaces whose sheet
    // lies top side out (the Moebius band, the cross-cap), stay teal. tone: how much of the print's second tone
    // shows (0 none: one colour).
    const topOut = (scene.seenTop > 0.5) !== (paperMix(scene.fold, 1) >= 0.5);
    // (a one-sided surface that the page draws all in one colour starts its first leg so, and its sheet takes on its
    // second side on the way: mapLead)
    const own = scene.twoTone ?? 1, inside = own < 1 ? look.inside.map((c, i) => mix3(look.outside[i], c, own)) : look.inside;
    const q = (pair) => [pair[0], mix3(pair[0], pair[1], clamp01(tone))];
    const top = q(topOut ? look.outside : inside), under = q(topOut ? inside : look.outside);
    const cols = { printFront: [mix(top[0], under[0]), mix(top[1], under[1])], printBack: [mix(under[0], top[0]), mix(under[1], top[1])] };
    // (fade: the rim of a surface that runs on without end, toward which its sheet pales as the page's figure does:
    // unfold-open.js. It goes with the colours, so a surface that has none puts the last one's down.)
    const fade = scene.fade ? { ...scene.fade, c: look.fade || [1, 1, 1] } : null;
    const key = 'page|' + scene.id + '|' + m.toFixed(4) + '|' + clamp01(tone).toFixed(3) + '|' + [...top[0], ...under[0], ...(fade ? fade.c : [])].map((x) => x.toFixed(3)).join(',');
    if (scene.print) {
      if (!scene.printU) scene.printU = printUniforms(scene.print);
      return { key, printKey: 'print|' + scene.id, colours: { opacity: PRINT_OP, fade, ...cols }, style: { print: scene.printU, opacity: PRINT_OP, fade, ...cols } };
    }
    const plain = { opacity: PRINT_OP, fade, front: cols.printFront[0], back: cols.printBack[0] };
    return { key, printKey: 'plain|' + scene.id, colours: plain, style: { print: null, ...plain } };
  }
  if (scene.print) {
    return {
      key: 'print|' + scene.id + '|' + m.toFixed(4),
      style: {
        print: scene.printU || printUniforms(scene.print), opacity: PRINT_OP,
        printFront: [mix(PRINT_FRONT_RGB[0], PRINT_BACK_RGB[0]), mix(PRINT_FRONT_RGB[1], PRINT_BACK_RGB[1])],
        printBack: [mix(PRINT_BACK_RGB[0], PRINT_FRONT_RGB[0]), mix(PRINT_BACK_RGB[1], PRINT_FRONT_RGB[1])],
      },
    };
  }
  return { key: 'plain|' + scene.id + '|' + m.toFixed(4), style: { print: null, opacity: PLAIN_OP, front: mix(SURFACE_FRONT, SURFACE_BACK), back: mix(SURFACE_BACK, SURFACE_FRONT) } };
}

// ---- the pattern: the tile's copies round it (replicate.js, tiling3d.js) -------------------------------------------

/**
 * The pattern of a scene in the 3D pane, made at the first call: the plan of the tile's copies for the window The
 * Folding's plane shows of this group (a square of the group's viewHalf either side of its centre), and their mesh.
 */
export function tilingOf(scene) {
  if (scene.tiling) return scene.tiling;
  if (scene.hyp) return tilingOfHyp(scene);
  const { group, domain } = scene;
  const seedA = domain.seedActual || (domain.warp && typeof domain.warp.fwd === 'function' ? domain.warp.fwd(domain.seed[0], domain.seed[1]) : domain.seed);
  let reach = 0;
  for (const o of domain.outline(1e9)) for (let i = 0; i < o.pts.length; i += 2) reach = Math.max(reach, Math.hypot(o.pts[i] - seedA[0], o.pts[i + 1] - seedA[1]));
  const h = group.viewHalf || 1.2, c = group.center || [0, 0], E = 0.6 * h;
  const win = { cx: c[0], cy: c[1], hw: h, hh: h }, region = { cx: c[0], cy: c[1], hw: h + E, hh: h + E };
  const plan = replicationPlan(group, domain, { seedA, reach: reach || Math.sqrt(group.domainArea), region, window: win });
  // (tiling3d.js copies an outline's colour as it is: a mirror edge's is not used, the lines below draw it in ink)
  const T = buildTiling3D(group, domain, plan, { edges: scene.edges.map((e) => ({ edge: e.edge, mirror: e.mirror, color: e.color || DAY_LOOK.ink, pts: e.pts })) });
  scene.tiling = T;
  return T;
}

/** The pattern at u (0 the tile alone, 1 every copy made); the tile's own lines and marks are the flat scene's. */
export function mapTiling(scene, u) {
  scene.axisSeen = scene.twoTone = 1;
  if (scene.hyp) return mapTilingHyp(scene, u);
  const T = tilingOf(scene);
  if (scene.t !== 0) mapUnfold(scene, 0);
  mapTiling3D(T, clamp01(u));
  return T;
}

/**
 * The pattern's lines, bottom to top: the creases of the fold to come (gone as the first copies are made), the
 * outlines of the copies in the picture (a seam thin and gray, in its zipper's colour while a copy of the first
 * layer is on its way; a mirror edge in ink; a copy turning under the paper does not show through it), and last the
 * tile's own bold edges.
 */
export function tilingLines(scene, u, k = 1, look = DAY_LOOK) {
  if (scene.hyp) return linesThrough(scene, tilingLinesHyp(scene, u, k, look));
  const T = tilingOf(scene), lines = [], thin = Math.max(k, 0.85), ink = look.ink;
  const ca = creaseAlpha(scene, 0) * (1 - smooth(u / CREASE_GONE));
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  for (const L of T.outlines) {
    if (!L.shown || L.mirror) continue;
    const first = L.moving && L.depth <= 1;
    const own = look.seams && scene.seamOf.has(L.edge) && scene.seamOf.get(L.edge) >= 0 ? look.seams[scene.seamOf.get(L.edge) % look.seams.length] : L.color;
    lines.push({ points: L.out, color: first ? own : look.copy || COPY_RGB, width: (first ? WIDTHS.copyMoving : WIDTHS.copy) * thin, xray: L.under ? 0 : 0.25 });
  }
  for (const L of T.outlines) if (L.shown && L.mirror) lines.push({ points: L.out, color: look.mirror || ink, width: WIDTHS.copyMirror * thin, xray: L.under ? 0 : 0.3 });
  pushBaseEdges(lines, scene, k, look, (e) => seamColour(look, e));
  return linesThrough(scene, lines);
}

/**
 * The tile's marks among its copies: the dots stay, the labels fade as the eye backs off to hold the pattern (they
 * name the points of the surface; among sixty copies they are small print in the way).
 */
export function tilingMarkers(scene, k = 1, look = DAY_LOOK) {
  const T = tilingOf(scene), marks = unfoldMarkers(scene, k, look);
  const zoomOut = T.frame ? T.frame.radius / T.radius : 1;
  const fade = 1 - smooth((zoomOut - PATTERN_LABELS[0]) / (PATTERN_LABELS[1] - PATTERN_LABELS[0]));
  marks.forEach((m, i) => {
    if (!m.label) return;
    const a = (m.labelAlpha === undefined ? 1 : m.labelAlpha) * fade;
    if (a < 0.02) { m.label = ''; return; }
    m.label = m.label.slice(0, m.label.length - tagOf(m.label)) + ZWSP.repeat(PATTERN_TAG + i);
    m.labelAlpha = a;
  });
  return marks;
}

/**
 * The scrubber of this scene (journey.js): the surface at its left end, the flat tile in its middle, the pattern at
 * its right end; a kaleidoscope's tile is its surface, at the left end. { lay, stops } for timeline.js.
 */
export function layoutOf(scene, lead = 0) {
  const T = tilingOf(scene), plan = T.plan;
  const fold = Math.max(0, scene.duration), lay = journeyLayout(fold + (lead > 0 ? lead : 0), plan.T);
  if (plan.fill) lay.exactPattern = true;
  if (!(lead > 0)) {
    return { lay, stops: journeyStops(lay, scene.stops, plan.stops), lam: 0 };
  }
  // With a first leg (the page's figure becomes the surface that is cut) the surface's half of the scrubber holds
  // the leg and then the fold, each as long as it takes; a kaleidoscope, which has no fold, has the leg alone, and
  // so three places like every other surface: its plate, its tile, its pattern.
  const lam = lead / (fold + lead), a = lay.a;
  const stops = [{ t: 0, label: 'surface', main: true }, { t: a, label: 'tile', main: true }, { t: 1, label: 'pattern', main: true }];
  const far = (j) => stops.every((s) => Math.abs(s.t - j) >= STOP_GAP);
  // (where the figure has become the surface that is cut: a place the thumb finds, named by the shape)
  if (lam < 1 && far(a * lam)) stops.push({ t: a * lam, label: scene.group.shape || '' });
  for (const s of scene.stops || []) {
    const t = Number(s && s.t);
    if (!(t > 0 && t < 1) || !(lam < 1)) continue;
    const j = a * (lam + (1 - lam) * (1 - t));
    if (far(j)) stops.push({ t: j, label: (s && s.label) || '' });
  }
  for (const s of plan.stops || []) {
    const u = Number(s && s.t);
    if (!(u > 0 && u < 1)) continue;
    const j = a + (1 - a) * u;
    if (far(j)) stops.push({ t: j, label: (s && s.label) || '' });
  }
  return { lay, stops: stops.sort((p, q) => p.t - q.t), lam };
}
const STOP_GAP = 0.06;      // (journey.js: a stop nearer than this to another is left out)

/**
 * Where the scrubber stands, for a layout with a first leg: { t, tile, w }. w: 0 the page's own figure, 1 the surface
 * that is cut, and 1 from there on. With no leg it is journey.js's stateOf, and w is 1.
 */
export function stateWithLead(L, j) {
  const lay = L.lay, lam = L.lam || 0, x = clamp01(j), a = lay.a;
  if (!(lam > 0) || !(a > 0)) { const s = a > 0 && x < a ? { t: clamp01(1 - x / a), tile: 0 } : { t: 0, tile: a < 1 ? clamp01((x - a) / (1 - a)) : 1 }; return { t: s.t, tile: s.tile, w: 1 }; }
  if (x >= a) return { t: 0, tile: a < 1 ? clamp01((x - a) / (1 - a)) : 1, w: 1 };
  const f = x / a;
  if (lam >= 1) return { t: 0, tile: 0, w: clamp01(f) };                      // (a kaleidoscope: its tile lies flat all the way)
  if (f < lam) return { t: 1, tile: 0, w: clamp01(f / lam) };
  return { t: clamp01(1 - (f - lam) / (1 - lam)), tile: 0, w: 1 };
}

// ---- the words over the pane (The Folding's app.js foldCaption, and replicate.js planCaption) ----------------------
const MOVE_WORDS = {
  flap: ['one end folds over: it will be the neck inside', 'one end folds over'],
  roll: ['the doubled sheet rolls up: a tube inside a tube', 'rolls up: a tube in a tube'],
  hook: ['the neck hooks round to its other end, behind the wall', 'the neck hooks round to the wall'],
  closed: ['the two ends are sewn through the wall (dashed)', 'sewn through the wall'],
};
function speakingFold(fold) {
  if (!fold || (fold.recut && fold.recut.movers > 0)) return null;
  const f = fold.homeFold || fold;
  return f.type === 'klein' && typeof f.stage === 'function' && f.times ? f : null;
}
function foldWords(fold, t, short) {
  const R = fold && fold.recut;
  if (!R || !(R.movers > 0) || typeof fold.stage !== 'function') {
    const f = speakingFold(fold);
    if (!f) return '';
    const st = f.stage(clamp01(t)), w = st && MOVE_WORDS[st.stage];
    return w ? w[short ? 1 : 0] : '';
  }
  const st = fold.stage(clamp01(t)), name = R.home.name;
  if (st.stage === 'flat') return short ? `re-cut into the ${name} first` : `Fold re-cuts the tile into the ${name} (dotted) first`;
  if (st.stage === 'recut') return short ? `re-cut ${st.piece}/${st.of}: ${st.text.replace(/^a /, '').replace(/(:| about ).*$/, '')}` : `re-cut, piece ${st.piece} of ${st.of}: ${st.text}`;
  if (st.stage === 'fold') return short ? `${name} folds: nothing passes through` : `the ${name} folds: its cut runs along the double line, so no paper passes through paper`;
  return '';
}
/**
 * What is being done at the state { t, tile }, in The Folding's words: on the fold's half, the moves of a fold that
 * names them (the Klein bottle, a tile that is re-cut first); on the pattern's half, the motion that makes the
 * copies now ("half-turn about a 2-fold centre"). '' where nothing needs saying.
 */
export function wordsAt(scene, st, short = false) {
  if (!scene || !st) return '';
  if (scene.hyp) return wordsAtHyp(scene, st);
  if (st.t > 0) return foldWords(scene.fold, st.t, short);
  if (st.tile > 1e-4 && st.tile < 1 - 1e-4) { const plan = tilingOf(scene).plan; return planCaption(plan, clamp01(st.tile) * plan.T, short); }
  return foldWords(scene.fold, 0, short);
}

// ---- the first leg: The Folding's coordinates laid on the page's figure ---------------------------------------------
// His note, Sun 6 Dec 2026, 17:23: "I think it would be nicer if the fold unfold would actually stay in the same view,
// so maybe it would nicely transform from, uh, the sphere to the pillow and then do the cut and then do the tiling."
//
// figure.js lays a sphere's cone points on a ring in the plane y = 0 through the middle of its ball, and a plate of
// mirrors in that plane too, with y toward the eye at home. The Folding's tile lies in its plane z = 0 and folds up
// toward +z. So its x, y, z go to the figure's U, V, N below, turned in the plane as the corners ask: the flaps open
// toward the eye (his words on The twist of o, 28-29 Nov 2026: "I want the cut facing the camera, so that when it's
// cut I can see it being cut"). Nothing of The Folding's world is moved: the view looks at it through the page's
// camera (eyeFor), and only the first leg's points are made here.
const PLANE_U = [-1, 0, 0], PLANE_V = [0, 0, 1], PLANE_N = [0, 1, 0];
/** How long the first leg takes, seconds: a motion; and a fade from one figure to the other, which has less to show. */
export const LEAD_SECONDS = 2.4, FADE_SECONDS = 1.5;
/** The first leg's length for a place (0 with none: the journey is The Folding's, as it was). */
export const leadSecondsOf = (place) => (!place ? 0 : place.kind === 'fade' && !place.sets ? FADE_SECONDS : LEAD_SECONDS);
/** Whether a still kaleidoscope plate starts straight on its painted tile, skipping the plain leftover figure leg (his note of Sat 19 Dec 2026, 13:00, on ∗238). */
export const skipsLead = (scene, place) => !!(scene && scene.fold && scene.fold.still && scene.group && scene.group.fold === 'disc' && place && place.kind === 'plate' && !place.exact);
/** The first leg's length for a scene and place: 0 when skipsLead holds, else leadSecondsOf(place). */
export const leadSecondsFor = (scene, place) => (skipsLead(scene, place) ? 0 : leadSecondsOf(place));
/** Of the page's frame, the share that a surface standing in for the figure fills (a figure the fold cannot be matched to). */
export const STAND_IN = 0.8;
/**
 * How a stand-in with no marked point is turned in the plane, by The Folding's fold: its tube lies along x, and the
 * page's stands upright; its band lies flat at the top, and the page's at the left; its ring opens at the left, and
 * the page's handle has its waist on top. (The band's and the ring's are worked out from the figure where there is a
 * motion, unfold-lead.js: these are for a figure the motion does not know.)
 */
const STAND_TURN = Object.freeze({ cylinder: Math.PI / 2, mobius: Math.PI / 2, torus: -Math.PI / 2 });
/** The most ways of matching a stand-in's marked points to the figure's that are tried for its turn. */
const WAYS_MOST = 60000;
/** How bad a fit of corners to corners may be (the share of the targets' spread it leaves) before the two are not matched. */
const FIT_WORST = 0.4;
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];
/** A cusp's horn on the page's figure narrows to a twentieth of its foot (gl3.js, hornRings: T0 = 0.05). */
export const HORN_LOG = Math.log(20), HORN_TOP = 0.05;
/** A pillow's needle is on the horn where it is no wider than its mouth, and comes off it by HORN_BLEND times that width. */
export const HORN_BLEND = 2.2;
/** How far toward its sides a leaf of the ball goes over by the map of its middle, which has no corners (the ball's start, below). */
const MIDDLE = 0.8;
/** The ends of a ball may stand this far out of the picture's plane (the sine of it), and its sheet still start on it: of more than ten the page stands every other one 20 degrees before the plane and behind it (figure.js, placeHomes). */
const OFF_PLANE = 0.64;

/** The turn, scale and shift of the plane that best take the points a onto the points b (least squares, no mirror). */
export function fit2(a, b) {
  const n = a.length;
  let ax = 0, ay = 0, bx = 0, by = 0;
  for (let i = 0; i < n; i++) { ax += a[i][0]; ay += a[i][1]; bx += b[i][0]; by += b[i][1]; }
  ax /= n; ay /= n; bx /= n; by /= n;
  let re = 0, im = 0, aa = 0, bb = 0;
  for (let i = 0; i < n; i++) {
    const px = a[i][0] - ax, py = a[i][1] - ay, qx = b[i][0] - bx, qy = b[i][1] - by;
    re += px * qx + py * qy; im += px * qy - py * qx; aa += px * px + py * py; bb += qx * qx + qy * qy;
  }
  if (!(aa > 0) || !(bb > 0)) return null;
  return { s: Math.hypot(re, im) / aa, turn: Math.atan2(im, re), ca: [ax, ay], cb: [bx, by], err: Math.max(0, 1 - (re * re + im * im) / (aa * bb)) };
}
/**
 * Like onto like (the same order), each once: the matching whose fit is best, and of equal fits the least turned. Of more
 * than six points, only the ways that keep their order round the middle, which is all that a sheet can do: one for each
 * step round. (A seventh cone point or corner used to have no matching, and the surface a fade of two shapes.)
 */
function bestMatch(src, dst) {
  const n = src.length;
  if (n !== dst.length || n < 3) return null;
  let best = null;
  const perm = new Array(n), used = new Array(n).fill(false);
  const judge = () => {
    const f = fit2(src.map((s) => s.xy), perm.map((j) => dst[j].xy));
    if (f && (!best || f.err < best.fit.err - 1e-9 || (Math.abs(f.err - best.fit.err) <= 1e-9 && Math.abs(f.turn) < Math.abs(best.fit.turn) - 1e-9))) best = { perm: perm.slice(), fit: f };
  };
  const walk = (k) => {
    if (k === n) { judge(); return; }
    for (let j = 0; j < n; j++) if (!used[j] && dst[j].order === src[k].order) { used[j] = true; perm[k] = j; walk(k + 1); used[j] = false; }
  };
  if (n <= 6) walk(0);
  else {
    const round = (list) => { const c = [0, 1].map((d) => list.reduce((s, x) => s + x.xy[d], 0) / n); return list.map((x, i) => ({ i, a: Math.atan2(x.xy[1] - c[1], x.xy[0] - c[0]) })).sort((p, q) => p.a - q.a).map((o) => o.i); };
    const si = round(src), di = round(dst);
    for (let step = 0; step < n; step++) if (si.every((i, k) => src[i].order === dst[di[(k + step) % n]].order)) { si.forEach((i, k) => { perm[i] = di[(k + step) % n]; }); judge(); }
  }
  return best && best.fit.err <= FIT_WORST ? best : null;
}
/** The unit quaternion [x, y, z, w] of the rotation whose columns are a, b, c (a right-handed orthonormal frame). */
export function quatOfFrame(a, b, c) {
  const m00 = a[0], m10 = a[1], m20 = a[2], m01 = b[0], m11 = b[1], m21 = b[2], m02 = c[0], m12 = c[1], m22 = c[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
/** The points of the orbifold the fold marks, folded: one for each class, where its first copy lies at t = 1. */
function foldedCorners(scene) {
  const seen = new Map();
  for (const c of scene.cones) if (!seen.has(c.cls)) seen.set(c.cls, { cls: c.cls, order: c.order, onMirror: c.onMirror, xy: [c.p[0], c.p[1]], z: c.p[2] });
  return [...seen.values()];
}
/** Which side of the folded sheet each piece of the tile is on: +1 toward +z (a flap), -1 (the base). By the piece's mean height. */
function sidesOf(scene) {
  if (scene.sides) return scene.sides;                // (a surface that says itself which leaf a piece is: unfold-sph.js, whose sheet is not flat)
  const sum = new Map(), cnt = new Map(), { M, n, pos } = scene;
  for (let v = 0; v < n; v++) { const c = M.cell[v]; sum.set(c, (sum.get(c) || 0) + pos[3 * v + 2]); cnt.set(c, (cnt.get(c) || 0) + 1); }
  const side = new Map();
  for (const [c, s] of sum) side.set(c, s / cnt.get(c) >= 0 ? 1 : -1);
  return side;
}
/**
 * A sheet that is a grid in its plane (the Klein bottle's) stands sheared on the page's figure, and a square of it cut by
 * the diagonal that is the long one there bends over the figure in a ridge. So each square takes the diagonal that is
 * the shorter where the sheet starts (from: its points there); in the plane and rolled up the squares stand upright, and
 * either will do.
 */
function cutSquares(scene, from) {
  const { xy, cell } = scene.M, tri = Uint32Array.from(scene.M.tri), seen = new Map(), n = scene.n;
  const flat = (a, b) => (xy[2 * a] - xy[2 * b]) ** 2 + (xy[2 * a + 1] - xy[2 * b + 1]) ** 2;
  const there = (a, b) => (from[3 * a] - from[3 * b]) ** 2 + (from[3 * a + 1] - from[3 * b + 1]) ** 2 + (from[3 * a + 2] - from[3 * b + 2]) ** 2;
  for (let j = 0; j < tri.length; j += 3) {
    const l = [0, 1, 2].map((e) => flat(tri[j + e], tri[j + ((e + 1) % 3)])), most = Math.max(...l), e = l.indexOf(most);
    if (Math.abs(2 * most - l[0] - l[1] - l[2]) > 1e-3 * most) continue;      // (no right angle: not half a square)
    const a = tri[j + e], b = tri[j + ((e + 1) % 3)], c = tri[j + ((e + 2) % 3)], k = a < b ? a * n + b : b * n + a, o = seen.get(k);
    if (o === undefined) { seen.set(k, [j, c]); continue; }
    const [i, d] = o;
    if (cell[a] !== cell[b] || cell[c] !== cell[d] || cell[a] !== cell[c] || !(there(c, d) < there(a, b))) continue;
    tri[j] = a; tri[j + 1] = d; tri[j + 2] = c; tri[i] = d; tri[i + 1] = b; tri[i + 2] = c;
  }
  scene.M.tri = tri;
}
/**
 * A polygon by its corners (in the order given, about their mean, which must lie inside): for a point, the sector
 * it is in (between corner k and the next) and its weights there: point = mean + al (P_k - mean) + be (P_k+1 - mean).
 * al + be is 1 on the rim.
 */
function sectorsOf(pts) {
  const n = pts.length, c = [0, 0];
  for (const p of pts) { c[0] += p[0] / n; c[1] += p[1] / n; }
  const rel = pts.map((p) => [p[0] - c[0], p[1] - c[1]]);
  // (corners in counter-clockwise order about the mean)
  const order = rel.map((p, i) => ({ i, a: Math.atan2(p[1], p[0]) })).sort((p, q) => p.a - q.a).map((o) => o.i);
  const det = order.map((i, k) => cross2(rel[i], rel[order[(k + 1) % n]]));
  return {
    c, order, n, convex: det.every((d) => d > 1e-12),
    at(x, y, out) {
      const d = [x - c[0], y - c[1]];
      let bk = 0, bal = 0, bbe = 0, bm = -Infinity;
      for (let k = 0; k < n; k++) {
        const P = rel[order[k]], Q = rel[order[(k + 1) % n]];
        const al = cross2(d, Q) / det[k], be = cross2(P, d) / det[k], m = Math.min(al, be);
        if (m > bm) { bm = m; bk = k; bal = al; bbe = be; }
      }
      out.k = bk; out.al = Math.max(0, bal); out.be = Math.max(0, bbe);
      return out;
    },
  };
}

/**
 * Where The Folding's coordinates lie on the page's figure, and how the first leg goes.
 *   fig   { pose, feats }: figure.js's pose of the surface as the stage shows it ({ pieces, centre, radius }), and
 *         model.js's featuresOf ([{ i, kind, order, color }])
 * -> null with no figure; else {
 *      kind    'morph': a ball whose ends are the cone points becomes the pillow, corner on spike;
 *              'plate': a plate of mirrors becomes the tile, corner on corner;
 *              'cone-plate': a plate with a cone point on it closes like a book;
 *              'tube', 'band', 'handle', 'pouch', 'crosscap', 'bottle', 'necks', 'spindle': unfold-lead.js's plans;
 *              'fade': the folded surface stands in the figure's place and the view fades between them (with `exact`
 *              it is the figure itself; with `sets` its points start on the figure after all, as the handles' do)
 *      sc, turn, cf, cw    a point p of The Folding is the world's cw + sc Q (p - cf), Q: x, y, z to U, V, N turned
 *                          by `turn` in the plane
 *      q       Q as a quaternion; toWorld(p, out), toFold(X, out)
 *      home    { c, r }: the page's frame of its figure (world), which the first leg starts in
 *      match   for each class of marked points, the page's feature it is (its index), or -1
 *    }
 * It maps the scene at t = 1 (mapUnfold) and keeps, for a motion, where every point starts (from) and ends (to).
 */
/**
 * How far a plate's rim is from its middle along the direction theta: contour, the rim's points { u, v } in order,
 * closed, about the middle (figure.js). The nearest crossing; 1 where there is none.
 */
export function rimAlong(contour, theta) {
  const ux = Math.cos(theta), uy = Math.sin(theta);
  let best = Infinity;
  for (let i = 0; i < contour.length; i++) {
    const p0 = contour[i], p1 = contour[(i + 1) % contour.length];
    const sx = p1.u - p0.u, sy = p1.v - p0.v, det = sx * uy - sy * ux;
    if (Math.abs(det) < 1e-12) continue;
    // (the middle + t (ux, uy) = p0 + k (sx, sy))
    const t = (sx * p0.v - sy * p0.u) / det, k = (ux * p0.v - uy * p0.u) / det;
    if (k < -1e-9 || k > 1 + 1e-9 || !(t > 1e-9)) continue;
    if (t < best) best = t;
  }
  return Number.isFinite(best) ? best : 1;
}

/**
 * The turn about `c` that brings one set of points nearest to another, the sum of the squares of what is left the least
 * (Horn's: the largest eigenvector of a 4 by 4 matrix, here by its powers). As a quaternion [x, y, z, w].
 */
export function fittedTurn(from, to, c) {
  const S = new Float64Array(9);
  for (let k = 0; k < from.length; k += 3) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[3 * i + j] += (from[k + i] - c[i]) * (to[k + j] - c[j]);
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  const shift = N.reduce((s, r) => s + r.reduce((t, x) => t + Math.abs(x), 0), 0) / 4;
  let v = [1, 0.1, 0.2, 0.3];
  for (let i = 0; i < 600; i++) { const u = N.map((r, a) => r.reduce((t, x, b) => t + x * v[b], shift * v[a])), l = Math.hypot(...u) || 1; v = u.map((x) => x / l); }
  return v[0] < 0 ? [-v[1], -v[2], -v[3], -v[0]] : [v[1], v[2], v[3], v[0]];
}

export function placeOnFigure(scene, fig) {
  const place = fitOnFigure(scene, fig);
  if (place && typeof place.toFold === 'function') place.pinch = figurePinch(fig.pose, place);
  if (place && !scene.hyp?.round) place.patternTurn = patternTurn(scene, place);
  // Every plate with a cone point closes by a turn (mapLead), and not on straight chords alone, which pinch its triangles
  // flat on the way: those of 3∗ to 0.4 % of their size, 270 at a time, where by a turn the least keeps 52 %. Where the
  // corner does not say which turn it is (a plate with none, two of them, one at infinity), it is the one that brings the
  // plate nearest to its pouch. (2∗: 0.9 % and 19 %, 2∗22: 3 and 85, 5∗2: 0.7 and 75, 2∗∞∞: 1.0 and 68.)
  if (place && place.kind === 'cone-plate' && place.sets && !place.carry && place.cf) {
    const sheet = place.sets.find((set) => set.arr === scene.pos);
    if (sheet) place.carry = fittedTurn(sheet.from, sheet.to, place.cf);
  }
  return place;
}

/**
 * The lines the page's figure is pinched along, in the fold's frame: of every cross-cap it draws, the seam where the cap
 * passes through itself, which the page draws as a red capsule (gl3-mesh.js, emitCrosscap: from R + H - k to R + H + k
 * out along the end's direction). A sheet that lies on the figure passes through itself there and only touches itself
 * doing so, which nothing can find on the sheet (self-cross.js says why): unfold-cross.js draws these lines instead.
 * Each is a Float32Array of its two ends.
 */
export function figurePinch(pose, place) {
  const out = [], q = [0, 0, 0];
  for (const p of (pose && pose.pieces) || []) {
    if (p.shape === 'plate' || p.shape === 'tube') continue;
    for (const e of p.ends || []) {
      if (e.kind !== 'cross' || !e.dir || !Number.isFinite(p.R + e.H + e.k)) continue;
      const line = new Float32Array(6);
      for (let i = 0; i < 2; i++) {
        const d = p.R + e.H + (i ? e.k : -e.k);
        place.toFold([p.c[0] + e.dir[0] * d, p.c[1] + e.dir[1] * d, p.c[2] + e.dir[2] * d], q);
        line.set(q, 3 * i);
      }
      out.push(line);
    }
  }
  return out;
}

function fitOnFigure(scene, fig) {
  const pose = fig && fig.pose, feats = (fig && fig.feats) || [];
  if (!scene || !pose || !pose.pieces || !pose.pieces.length || !(pose.radius > 0)) return null;
  mapUnfold(scene, 1);
  const corners = foldedCorners(scene), home = { c: [pose.centre[0], pose.centre[1], pose.centre[2]], r: pose.radius };
  const one = pose.pieces.length === 1 ? pose.pieces[0] : null;
  const planar = (X, c) => [(X[0] - c[0]) * PLANE_U[0] + (X[1] - c[1]) * PLANE_U[1] + (X[2] - c[2]) * PLANE_U[2], (X[0] - c[0]) * PLANE_V[0] + (X[1] - c[1]) * PLANE_V[1] + (X[2] - c[2]) * PLANE_V[2]];
  // (a cusp's order is Infinity, and so is that of the tile's point at infinity: unfold-hyp.js)
  const orderOf = (f) => (feats[f] && (Number.isFinite(feats[f].order) || feats[f].order === Infinity) ? feats[f].order : 0);
  // A plate's corner points and the page's features they are: the corner feature a point names (its `idx`) if that
  // one has the point's order, and else the first of its order that no other point has (a kaleidoscope of the sphere
  // lists the corners of ∗22N as 2, 2, N on its plate and as N, 2, 2 among its features). With none of its order:
  // the feature it names, as before.
  // (withIdeal: the corners at infinity count too, among the plate's points and among the features: a kaleidoscope
  // whose tile reaches the rim, unfold-hyp.js)
  const cornerFeatsOf = (cps, withIdeal = false) => {
    const list = feats.filter((x) => x.kind === 'corner' || (withIdeal && x.kind === 'ideal-corner')), taken = new Set(), out = new Array(cps.length).fill(null);
    cps.forEach((cp, i) => { const ft = list[cp.idx]; if (ft && ft.order === cp.order && !taken.has(ft)) { out[i] = ft; taken.add(ft); } });
    cps.forEach((cp, i) => { if (out[i]) return; const ft = list.find((x) => x.order === cp.order && !taken.has(x)); if (ft) { out[i] = ft; taken.add(ft); } });
    cps.forEach((cp, i) => { if (!out[i]) out[i] = list[cp.idx] || list[i] || null; });
    return out;
  };
  const makeXform = (sc, ax, ay, cf, cw, az = PLANE_N) => {
    const toWorld = (p, out = [0, 0, 0]) => {
      const x = (p[0] - cf[0]) * sc, y = (p[1] - cf[1]) * sc, z = (p[2] - cf[2]) * sc;
      out[0] = cw[0] + x * ax[0] + y * ay[0] + z * az[0]; out[1] = cw[1] + x * ax[1] + y * ay[1] + z * az[1]; out[2] = cw[2] + x * ax[2] + y * ay[2] + z * az[2];
      return out;
    };
    const toFold = (X, out = [0, 0, 0]) => {
      const d = [X[0] - cw[0], X[1] - cw[1], X[2] - cw[2]];
      out[0] = cf[0] + dot3(d, ax) / sc; out[1] = cf[1] + dot3(d, ay) / sc; out[2] = cf[2] + dot3(d, az) / sc;
      return out;
    };
    return { q: quatOfFrame(ax, ay, az), toWorld, toFold };
  };
  // (a surface that says itself where it lies on the page's figure: unfold-open.js, whose sheet is that figure)
  if (scene.hyp && typeof scene.hyp.placeOn === 'function') {
    const own = scene.hyp.placeOn(scene, pose, feats, { home, makeXform, U: PLANE_U, V: PLANE_V, N: PLANE_N });
    if (own) return own;
  }
  // (flat: the start asks for a point's place on the flat tile too. The double line is a line of the closed shape and
  //  has none: it stays where it is, and shows at the end of the leg. past: whether a point of a line is at
  //  its end at a corner at infinity, unfold-cell.js, pastEnd. round: the axles that points start turned round, and how
  //  far, unfold-cell.js, TURN_MOST, in The Folding's coordinates: such a point's start is kept as it stands unturned,
  //  with its turn beside it)
  const makeStartSets = (startFn, flat = false, past = null, round = null) => {
    const side = sidesOf(scene), sideOf = (cell, z) => (side.has(cell) ? side.get(cell) : z >= 0 ? 1 : -1), tmp = [0, 0, 0];
    const pair = (arr, cellAt, xy = null, line = false) => {
      const to = Float32Array.from(arr), from = new Float32Array(arr.length), spin = round ? new Float32Array(arr.length / 3) : null, axle = round ? new Uint8Array(arr.length / 3) : null;
      for (let k = 0, i = 0; k < arr.length; k += 3, i++) {
        if (flat) startFn(arr[k], arr[k + 1], sideOf(cellAt(i), arr[k + 2]), tmp, arr[k + 2], xy[2 * i], xy[2 * i + 1]);
        else startFn(arr[k], arr[k + 1], sideOf(cellAt(i), arr[k + 2]), tmp, arr[k + 2]);
        if (round) { axle[i] = round.at.i; spin[i] = round.at.by; turnAbout(round.axles[axle[i]], -spin[i], tmp); }
        from[k] = tmp[0]; from[k + 1] = tmp[1]; from[k + 2] = tmp[2];
      }
      // (a line that runs to a corner at infinity goes over to the corner itself at its end. At the start that end is open,
      //  its two mirrors apart: the line stops on its own side of it)
      if (line && past) for (const way of [1, -1]) {
        const n = arr.length / 3, at = (i) => 3 * (way > 0 ? i : n - 1 - i);
        let m = 0;
        while (m < n && past(arr[at(m)], arr[at(m) + 1], arr[at(m) + 2])) m++;
        if (m < n) for (let i = 0; i < m; i++) { for (let j = 0; j < 3; j++) from[at(i) + j] = from[at(m) + j]; if (round) { spin[at(i) / 3] = spin[at(m) / 3]; axle[at(i) / 3] = axle[at(m) / 3]; } }
      }
      return round ? { arr, from, to, spin, axle } : { arr, from, to };
    };
    const sets = [pair(scene.pos, (v) => scene.M.cell[v], scene.M.xy)];
    for (const e of scene.edges) sets.push(pair(e.out, (i) => (e.cells ? e.cells[i] : -1), e.pts, true));
    for (const c of scene.creases) sets.push(pair(c.out, () => c.cell, c.xy));
    for (const c of scene.cuts) sets.push(pair(c.out, (i) => (c.cells ? c.cells[i] : -1), c.pts));
    for (const c of scene.cones) sets.push(pair(c.p, () => c.cell, [c.x, c.y]));
    if (!flat) for (const a of scene.axis || []) sets.push(pair(a, () => -1));
    return sets;
  };
  const worldFromPlate = (baseC, u, v, h, out = [0, 0, 0]) => {
    out[0] = baseC[0] + u * PLANE_U[0] + v * PLANE_V[0] + h * PLANE_N[0];
    out[1] = baseC[1] + u * PLANE_U[1] + v * PLANE_V[1] + h * PLANE_N[1];
    out[2] = baseC[2] + u * PLANE_U[2] + v * PLANE_V[2] + h * PLANE_N[2];
    return out;
  };
  // A kaleidoscope of the sphere. The page's plate is the piece of the sphere itself (round-plate.js lays it on the
  // plate, turned to the eye), and so is the tile (unfold-sph.js). So the tile is put where the plate is, point on
  // point: its globe on the plate's sphere, corner on corner, by a turn of space and not of the plane alone. Nothing
  // has to move in the first leg: the sheet comes up on the figure (a stand-in that stands exactly: `exact`).
  const onRoundPlate = () => {
    const rd = one.plate.round, G = scene.hyp.globe, cps = (one.plate.cornerPts || []).filter((cp) => !cp.ideal);
    if (!(rd.R > 0) || !rd.c || !rd.mid || cps.length !== G.verts.length) return null;
    const un = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : null; };
    const xs = cps.map((cp) => un([cp.u - rd.c[0], cp.v - rd.c[1], cp.h - rd.c[2]]));
    if (xs.some((x) => !x)) return null;
    // (two directions of the tile and the two of the plate they go to: its first two corners; a lune's corner and its
    // middle, its corners being opposite; half the sphere's middle, and its side −y, where its comma lies
    // (unfold-sph.js), to the side of the dome the eye at home sees)
    const n = G.verts.length, two = n >= 3 ? [[G.verts[0], xs[0]], [G.verts[1], xs[1]]] : n === 2 ? [[G.verts[0], xs[0]], [G.mid, rd.mid]] : [[G.mid, rd.mid], [[0, -1, 0], homeAxes().e]];
    const frame = (p, q) => {
      const a = un(p);
      if (!a) return null;
      const k = dot3(q, a), b = un([q[0] - k * a[0], q[1] - k * a[1], q[2] - k * a[2]]);
      return b ? [a, b, [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]] : null;
    };
    const Fm = frame(two[0][0], two[1][0]), Ft = frame(two[0][1], two[1][1]);
    if (!Fm || !Ft) return null;
    // (a direction w of the tile is the plate's sum of (w · Fm[i]) Ft[i], in the plate's u, v, h)
    const onPlate = (w) => { const k = [dot3(w, Fm[0]), dot3(w, Fm[1]), dot3(w, Fm[2])]; return [k[0] * Ft[0][0] + k[1] * Ft[1][0] + k[2] * Ft[2][0], k[0] * Ft[0][1] + k[1] * Ft[1][1] + k[2] * Ft[2][1], k[0] * Ft[0][2] + k[1] * Ft[1][2] + k[2] * Ft[2][2]]; };
    for (let i = 0; i < n; i++) { const x = onPlate(G.verts[i]); if (Math.hypot(x[0] - xs[i][0], x[1] - xs[i][1], x[2] - xs[i][2]) > 2e-3) return null; }
    const inWorld = (p) => [p[0] * PLANE_U[0] + p[1] * PLANE_V[0] + p[2] * PLANE_N[0], p[0] * PLANE_U[1] + p[1] * PLANE_V[1] + p[2] * PLANE_N[1], p[0] * PLANE_U[2] + p[1] * PLANE_V[2] + p[2] * PLANE_N[2]];
    const ax = inWorld(onPlate([1, 0, 0])), ay = inWorld(onPlate([0, 1, 0])), az = inWorld(onPlate([0, 0, 1]));
    const sc = rd.R / G.radius, cf = G.centre.slice(), cw = worldFromPlate(one.c, rd.c[0], rd.c[1], rd.c[2]);
    // (the tile's corner that lies at the vertex i of its globe stands on the plate's corner point i: it is the
    // feature that point is)
    const fts = cornerFeatsOf(cps), match = new Map();
    for (const c of corners) {
      let at = -1, d = 1e-3 * G.radius;
      G.verts.forEach((v, i) => { const e = Math.hypot(c.xy[0] - G.centre[0] - G.radius * v[0], c.xy[1] - G.centre[1] - G.radius * v[1], c.z - G.centre[2] - G.radius * v[2]); if (e < d) { d = e; at = i; } });
      const ft = at >= 0 ? fts[at] : null;
      if (!ft || ft.order !== c.order) return null;
      match.set(c.cls, ft.i);
    }
    return { kind: 'fade', exact: true, sc, turn: 0, cf, cw, ...makeXform(sc, ax, ay, cf, cw, az), home, match, id: scene.id, err: 0, sets: null };
  };
  // (a pillow of the sphere lies on a globe, so its corners are not in the plane z = 0: unfold-sph.js)
  const round = !!(scene.hyp && scene.hyp.round);
  if (round && scene.hyp.globe && one && one.shape === 'plate' && one.plate && one.plate.round && scene.group.fold === 'disc') {
    const same = onRoundPlate();
    if (same) return same;
  }
  let kind = 'fade', M = null, dst = null, ball = null, plate = null;
  if (one && !one.shape && scene.group.fold === 'hinge' && corners.every((c) => !c.onMirror && (round || Math.abs(c.z) < 1e-6 * scene.size + 1e-9))
    && one.ends.length === corners.length && one.ends.every((e) => e.kind === 'spike' && Math.abs(e.dir[1]) < OFF_PLANE)) {
    dst = one.ends.map((e) => ({ order: orderOf(e.f), f: e.f, xy: planar([one.c[0] + (one.R + e.h) * e.dir[0], one.c[1] + (one.R + e.h) * e.dir[1], one.c[2] + (one.R + e.h) * e.dir[2]], one.c), end: e }));
    M = bestMatch(corners, dst);
    if (M) { kind = 'morph'; ball = one; }
  } else if (one && one.shape === 'plate' && one.plate && scene.group.fold === 'disc' && corners.every((c) => c.onMirror)) {
    // (a tile with a corner at infinity has that corner among its marked points, and the plate has its tip)
    const far = corners.some((c) => c.order === Infinity);
    const cps = (one.plate.cornerPts || []).filter((cp) => far || !cp.ideal);
    if (cps.length === corners.length && !(one.plate.interiorCones || []).length) {
      const fts = cornerFeatsOf(cps, far);
      dst = cps.map((cp, i) => ({ order: cp.order, f: fts[i] ? fts[i].i : -1, xy: planar([one.c[0] + cp.p[0], one.c[1] + cp.p[1], one.c[2] + cp.p[2]], one.c) }));
      M = bestMatch(corners, dst);
      if (M) { kind = 'plate'; plate = one; }
    }
  } else if (one && one.shape === 'plate' && one.plate && scene.group.fold === 'hinge') {
    const cps = (one.plate.cornerPts || []).filter((cp) => !cp.ideal);
    const ics = one.plate.interiorCones || [];
    const mirCorners = corners.filter((c) => c.onMirror), coneCorners = corners.filter((c) => !c.onMirror);
    if (cps.length === 2 && ics.length === 1 && mirCorners.length === 2 && coneCorners.length === 1
      && cps.every((cp) => cp.order === mirCorners[0].order) && ics[0].order === coneCorners[0].order
      && one.plate.contour && one.plate.contour.length >= 3) {
      const cf = scene.frame.center, cw = home.c.slice(), sc = (STAND_IN * home.r) / scene.frame.radius;
      const { q, toWorld, toFold } = makeXform(sc, PLANE_U.slice(), PLANE_V.slice(), cf, cw);
      const fts = cornerFeatsOf(cps);
      const cpSorted = cps.slice().sort((a, b) => b.u - a.u), mirSorted = mirCorners.slice().sort((a, b) => b.z - a.z);
      const matchCP = new Map();
      mirSorted.forEach((c, k) => { const ft = fts[cps.indexOf(cpSorted[k])]; matchCP.set(c.cls, ft ? ft.i : -1); });
      matchCP.set(coneCorners[0].cls, ics[0].f);

      const cx0 = coneCorners[0].xy[0], cy0 = coneCorners[0].xy[1], dx = mirCorners[0].xy[0] - cx0, dy = mirCorners[0].xy[1] - cy0;
      if (Math.abs(dx) > 1e-9 && Math.abs(dy) > 1e-9) {
        const contour = one.plate.contour, ic = ics[0], dome = Number.isFinite(one.plate.dome) ? one.plate.dome : 0, hemi = !!one.plate.hemisphere, W = [0, 0, 0];
        const sets = makeStartSets((x, y, sd, out) => {
          const s = Math.max(0, Math.min(1, (x - cx0) / dx)), t = Math.max(0, Math.min(1, (y - cy0) / dy)), r = Math.max(s, t);
          const alpha = r > 1e-12 ? (Math.PI / 2) * ((s - t) / r) : 0, theta = sd >= 0 ? alpha : Math.PI - alpha, rb = rimAlong(contour, theta);
          const u = (1 - r) * ic.u + r * rb * Math.cos(theta), v = (1 - r) * ic.v + r * rb * Math.sin(theta);
          const domeH = hemi ? dome * Math.sqrt(Math.max(0, 1 - r * r)) : dome * (1 - r * r);
          const dc = Math.hypot(u - ic.u, v - ic.v), h = domeH + (dc < ic.r0 ? ic.h * Math.pow(1 - dc / ic.r0, 1.5) : 0);
          return toFold(worldFromPlate(one.c, u, v, h, W), out);
        });
        return { kind: 'cone-plate', sc, turn: 0, cf: [cf[0], cf[1], 0], cw, q, toWorld, toFold, home, match: matchCP, id: scene.id, err: 0, sets };
      }
    }
  }
  const match = new Map();
  // The folded surface stands where the figure does, somewhat smaller than its frame: what the view fades to where
  // there is no matching. Its marked points take the features of their kind and order; and it is turned in the
  // plane, about its middle, so that they stand as near as a turn brings them to where the figure has those
  // features (the tips of its spikes, a plate's corners and the cone points on it). Of two points of one kind and
  // order, each takes the feature that asks the lesser turn of the whole. With nothing to go by: STAND_TURN.
  const standIn = () => {
    const F = scene.frame, sc = (STAND_IN * home.r) / F.radius, cf = F.center.slice(), cw = home.c.slice();
    const marks = [];
    for (const p of pose.pieces) {
      for (const e of p.ends || []) {
        if (e.kind === 'spike' && Number.isInteger(e.f) && e.tip) marks.push({ f: e.f, kind: 'cone', order: orderOf(e.f), xy: planar(e.tip, cw) });
        else if (e.kind === 'cross' && e.dir) marks.push({ f: -1, kind: 'cross', order: 0, xy: planar([p.c[0] + p.R * e.dir[0], p.c[1] + p.R * e.dir[1], p.c[2] + p.R * e.dir[2]], cw) });
      }
      if (!p.plate) continue;
      const fts = cornerFeatsOf(p.plate.cornerPts || []);
      (p.plate.cornerPts || []).forEach((cp, i) => {
        const ft = fts[i];
        if (!cp.ideal && ft) marks.push({ f: ft.i, kind: 'corner', order: cp.order, xy: planar([p.c[0] + cp.p[0], p.c[1] + cp.p[1], p.c[2] + cp.p[2]], cw) });
      });
      for (const ic of p.plate.interiorCones || []) if (Number.isInteger(ic.f) && ic.tip) marks.push({ f: ic.f, kind: 'cone', order: ic.order, xy: planar([p.c[0] + ic.tip[0], p.c[1] + ic.tip[1], p.c[2] + ic.tip[2]], cw) });
    }
    // (the figure's handles: each where the middle of its tube's line is, the far end of its loop; and the
    // surface's own, where it says they stand when it is closed: scene.anchors, unfold-handle.js. They take part in
    // the turn, and in nothing else.)
    for (const tb of pose.tubes || []) if (tb && tb.path && tb.path.length > 2) marks.push({ f: -1, kind: 'handle', order: 0, xy: planar(tb.path[tb.path.length >> 1], cw) });
    const src = corners.map((c) => ({ c, a: [(c.xy[0] - cf[0]) * sc, (c.xy[1] - cf[1]) * sc], want: c.onMirror ? 'corner' : 'cone' }));
    for (const h of scene.anchors || []) if (h && (h.kind === 'handle' || h.kind === 'cross')) src.push({ c: { cls: -1, order: 0 }, a: [(h.xy[0] - cf[0]) * sc, (h.xy[1] - cf[1]) * sc], want: h.kind });
    let best = null;
    const pick = new Array(src.length).fill(-1), used = new Array(marks.length).fill(false);
    /** One way of giving the points to the marks (pick), weighed: the turn it asks, and what the turn leaves. */
    const judge = () => {
      let S = 0, C = 0, aa = 0, bb = 0, got = 0;
      for (let i = 0; i < src.length; i++) {
        if (pick[i] < 0) continue;
        const a = src[i].a, b = marks[pick[i]].xy;
        S += cross2(a, b); C += a[0] * b[0] + a[1] * b[1]; aa += a[0] * a[0] + a[1] * a[1]; bb += b[0] * b[0] + b[1] * b[1]; got++;
      }
      // (what a turn can do nothing about counts for no turn: two points one over the other, a point in the middle)
      const lever = Math.hypot(S, C), turn = lever > 1e-6 * (aa + bb) + 1e-12 ? Math.atan2(S, C) : 0, err = aa + bb - 2 * lever;
      if (!best || got > best.got || (got === best.got && (err < best.err - 1e-9 || (Math.abs(err - best.err) <= 1e-9 && Math.abs(turn) < Math.abs(best.turn) - 1e-9)))) best = { got, err, turn, pick: pick.slice() };
    };
    const walk = (k) => {
      if (k === src.length) { judge(); return; }
      let any = false;
      for (let j = 0; j < marks.length; j++) {
        if (used[j] || marks[j].kind !== src[k].want || marks[j].order !== src[k].c.order) continue;
        any = true; used[j] = true; pick[k] = j; walk(k + 1); used[j] = false; pick[k] = -1;
      }
      if (!any) walk(k + 1);
    };
    // (every way of giving the points to the marks is tried: for a dozen points of one kind that is hundreds of
    // millions of ways. Past WAYS_MOST only the ways that keep the order round the middle are tried, one for each
    // step round: the points and the marks, each in the order they stand in, like onto like.)
    let ways = 1;
    const free = new Map();
    for (const sr of src) {
      const key = sr.want + ':' + sr.c.order, m = free.has(key) ? free.get(key) : marks.filter((x) => x.kind === sr.want && x.order === sr.c.order).length;
      ways *= Math.max(1, m); free.set(key, m - 1);
    }
    if (ways <= WAYS_MOST) walk(0);
    else if (src.length === marks.length) {
      const n = src.length, round = (list, at) => list.map((x, i) => ({ i, a: Math.atan2(at(x)[1], at(x)[0]) })).sort((p, q) => p.a - q.a).map((o) => o.i);
      const si = round(src, (x) => x.a), mi = round(marks, (x) => x.xy);
      for (let step = 0; step < n; step++) {
        let like = true;
        for (let i = 0; i < n && like; i++) { const sr = src[si[i]], mk = marks[mi[(i + step) % n]]; like = mk.kind === sr.want && mk.order === sr.c.order; pick[si[i]] = mi[(i + step) % n]; }
        if (like) judge();
      }
      pick.fill(-1);
    }
    match.clear();
    // (a point whose place on the figure is not known still takes a feature of its kind and order, for its colour)
    const left = feats.map((x) => x);
    if (best) src.forEach((sr, i) => { if (sr.want !== 'handle' && sr.want !== 'cross' && best.pick[i] >= 0) { const f = marks[best.pick[i]].f; match.set(sr.c.cls, f); const k = left.findIndex((x) => x && x.i === f); if (k >= 0) left[k] = null; } });
    for (const sr of src) {
      if (sr.want === 'handle' || sr.want === 'cross' || match.has(sr.c.cls)) continue;
      const k = left.findIndex((x) => x && x.kind === sr.want && x.order === sr.c.order);
      match.set(sr.c.cls, k >= 0 ? left[k].i : -1);
      if (k >= 0) left[k] = null;
    }
    // (scene.standTurn: a surface that says how it stands itself: unfold-handle.js, its first handle on top)
    const turn = best && best.got ? best.turn : Number.isFinite(scene.standTurn) ? scene.standTurn : STAND_TURN[scene.group.fold] || 0;
    return similarity('fade', sc, turn, cf, cw);
  };
  const similarity = (kind2, sc, turn, cf, cw) => {
    const ct = Math.cos(turn), st = Math.sin(turn);
    const ax = [ct * PLANE_U[0] + st * PLANE_V[0], ct * PLANE_U[1] + st * PLANE_V[1], ct * PLANE_U[2] + st * PLANE_V[2]];
    const ay = [-st * PLANE_U[0] + ct * PLANE_V[0], -st * PLANE_U[1] + ct * PLANE_V[1], -st * PLANE_U[2] + ct * PLANE_V[2]];
    return { kind: kind2, sc, turn, cf, cw, ...makeXform(sc, ax, ay, cf, cw), home, match, id: scene.id, err: M ? M.fit.err : 0, sets: null };
  };
  const isKleinHyp = !!(scene.hyp && scene.hyp.chart === 'klein' && !round && !scene.hyp.open);
  const toKleinToWorld = (fn) => (p, out) => fn(toKleinPt(p[0], p[1], p[2] || 0), out);
  if (!M && (!scene.hyp || round) && one && one.shape === 'plate' && one.plate && scene.group.fold === 'hinge') {
    const pl = one.plate, cps = (pl.cornerPts || []).filter((cp) => !cp.ideal), ics = pl.interiorCones || [], contour = pl.contour;
    const mir = corners.filter((c) => c.onMirror), con = corners.filter((c) => !c.onMirror);
    if (cps.length === 1 && ics.length === 1 && mir.length === 1 && con.length === 1 && cps[0].order === mir[0].order && ics[0].order === con[0].order
      && contour && contour.length >= 3 && !pl.round) {
      const O = con[0].xy, V = mir[0].xy, ex = V[0] - O[0], ey = V[1] - O[1], el = Math.hypot(ex, ey);
      let kx = 0, ky = 0, far = 0;
      for (let v = 0; v < scene.n; v++) {
        const x = scene.pos[3 * v] - O[0], y = scene.pos[3 * v + 1] - O[1], d = Math.abs(ex * y - ey * x);
        if (d > far) { far = d; kx = x; ky = y; }
      }
      const det = ex * ky - ey * kx;
      if (el > 1e-9 && Math.abs(det) > 1e-6 * el * el) {
        const base = standIn(), ic = ics[0], tip = Math.atan2(cps[0].v, cps[0].u), way = det > 0 ? 1 : -1;
        const dome = Number.isFinite(pl.dome) ? pl.dome : 0, hemi = !!pl.hemisphere;
        let maxR2 = 0.25;
        for (const q of contour) maxR2 = Math.max(maxR2, q.u * q.u + q.v * q.v);
        const thMax = 1.28, sinMax = Math.sin(thMax), Rcap = 1 / sinMax, zOff = Rcap * Math.cos(thMax), W = [0, 0, 0];
        const sets = makeStartSets((x, y, sd, out) => {
          const px = x - O[0], py = y - O[1];
          const a = Math.max(0, (px * ky - py * kx) / det), b = Math.max(0, (ex * py - ey * px) / det);
          const r = Math.min(1, a + b), w = a + b > 1e-12 ? b / (a + b) : 0;
          const theta = tip + (sd < 0 ? -way : way) * Math.PI * w, rb = rimAlong(contour, theta);
          const u = (1 - r) * ic.u + r * rb * Math.cos(theta), v = (1 - r) * ic.v + r * rb * Math.sin(theta);
          const dc = Math.hypot(u - ic.u, v - ic.v), spike = dc < ic.r0 ? ic.h * Math.pow(1 - dc / ic.r0, 1.5) : 0;
          const h = (hemi ? (Rcap * Math.cos(Math.asin(Math.min(1, r * sinMax))) - zOff) * (dome / Math.max(0.1, Rcap - zOff)) : dome * Math.max(0, 1 - 0.55 * ((u * u + v * v) / maxR2)) * (1 - Math.pow(r, 3.2))) + spike;
          return base.toFold(worldFromPlate(one.c, u, v, h, W), out);
        });
        // The two halves of the plate have to turn up onto the two faces of a pouch. Carry
        // them round together. The spike's axis becomes the outward bisector at O, and
        // the line from the spike to the corner becomes the transverse towards V. Moving
        // points on straight chords instead would turn one leaf through itself (4∗2, 3∗3).
        const kl = Math.hypot(kx, ky);
        const angle = Math.atan2(ey / el - ky / kl, ex / el - kx / kl);
        const cx = Math.cos(angle), cy = Math.sin(angle);
        const pouch = quatOfFrame([cx, cy, 0], [0, 0, way], [way * cy, -way * cx, 0]);
        const edge = Math.atan2(cps[0].v - ic.v, cps[0].u - ic.u) - base.turn;
        const carry = qmul(pouch, rollQ(-edge));
        return { ...base, kind: 'cone-plate', err: 0, sets, carry };
      }
    }
  }
  // (where each point of a hyperbolic plate's sheet starts on the plate; the block below says what the sheet is.
  //  Null when the cell is not a cone point with mirrors round it, or the plate's corners are not the cell's)
  const conePlateHyp = () => {
    const pl = one.plate, cps = pl.cornerPts || [], ics = pl.interiorCones || [], contour = pl.contour;
    const Oh = scene.hyp.O, Kh = Oh.K, k = Kh ? Kh.k : 0, TAU = 2 * Math.PI;
    // (with a corner at infinity, 3∗∞, a needle of the sheet goes up a horn of the plate: unfold-lead-hyp.js, conedPlan)
    if (k < 3 || ics.length !== 1 || !cps.length || cps.some((cp) => cp.ideal) || !contour || contour.length < 3 || pl.round) return null;
    // the cone point: the corner of T whose two sides are glued, every other side a mirror
    let iC = -1;
    for (let i = 0; i < k && iC < 0; i++) { const f = Oh.features[i]; if (f && f.kind === 'cone' && !f.ideal && f.order === ics[0].order && Oh.glued[i] && Oh.glued[(i + k - 1) % k]) iC = i; }
    if (iC < 0) return null;
    for (let j = 1; j <= k - 2; j++) { const s = (iC + j) % k; if (Oh.glued[s] || (Oh.opens && Oh.opens[s])) return null; }
    // T's other corners in turn, 1 to k − 1: the first and the last are where the leaves join; one between them is a
    // corner of the plate twice, once on each leaf, and so must be a corner
    const feat = (j) => Oh.features[(iC + j) % k] || null, same = (f, cp) => f.order === cp.order;
    for (let j = 1; j <= k - 1; j++) { const f = feat(j); if (f ? f.kind !== 'corner' || f.ideal : j > 1 && j < k - 1) return null; }
    // the walk round the plate's rim: [corner of T, leaf] in turn (leaf 0 where the leaves join)
    const walk = [];
    if (feat(1)) walk.push({ j: 1, leaf: 0 });
    for (let j = 2; j <= k - 2; j++) walk.push({ j, leaf: 1 });
    if (feat(k - 1)) walk.push({ j: k - 1, leaf: 0 });
    for (let j = k - 2; j >= 2; j--) walk.push({ j, leaf: -1 });
    const n = walk.length;
    if (n !== cps.length) return null;
    // T as seen from the cone point
    const Rm = scene.hyp.mesh.pieces[scene.hyp.mesh.root].M, Bi = invH(boostH(applyH(Rm, Kh.verts[iC])));
    const dirOf = (j) => { const p = applyH(Bi, applyH(Rm, Kh.verts[(iC + j) % k])); return Math.atan2(p[1], p[0]); };
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), a1 = dirOf(1), way = wrap(dirOf(k - 1) - a1) > 0 ? 1 : -1;
    // (A[j]: how far round corner j stands from corner 1, the way the front leaf is walked; mir[j]: the mirror from corner j to the next)
    const A = [0, 0], mir = [null];
    for (let j = 2; j <= k - 1; j++) { A.push(A[j - 1] + way * wrap(dirOf(j) - dirOf(j - 1))); if (!(A[j] > A[j - 1] + 1e-9)) return null; }
    for (let j = 1; j <= k - 2; j++) { const nM = applyH(Bi, applyH(Rm, Kh.normals[(iC + j) % k])); if (!(Math.abs(nM[2]) > 1e-12)) return null; mir.push([nM[0] / nM[2], nM[1] / nM[2]]); }
    // the plate's corners the same way round, from each in turn: the walk must name their orders
    const ring = cps.map((cp) => ({ cp, a: Math.atan2(cp.v, cp.u) })).sort((p, q) => way * (p.a - q.a));
    const far = walk.findIndex((wk) => wk.leaf === 0 && wk.j === k - 1), past = (a, from) => { const d = (way * (a - from)) % TAU; return d < -1e-9 ? d + TAU : Math.max(0, d); };
    let th = null;
    for (let step = 0; step < n && !th; step++) {
      if (!walk.every((wk, i) => same(feat(wk.j), ring[(i + step) % n].cp))) continue;
      // (the plate's angle of each. J, where the leaves join first: at corner 1 if the plate has it; else half a
      //  turn before the other join; else midway from the last corner of the leaf behind to the first of the front)
      const ang = walk.map((wk, i) => ring[(i + step) % n].a);
      const J = walk[0].leaf === 0 && walk[0].j === 1 ? ang[0] : far >= 0 ? ang[far] - way * Math.PI : ang[0] - way * past(ang[0], ang[n - 1]) / 2;
      // (S[j]: how far past J corner j stands on the front leaf, in half turns; the leaf behind must mirror it)
      const S = new Array(k).fill(-1); S[1] = 0; S[k - 1] = 1;
      let fits = true;
      walk.forEach((wk, i) => {
        const p = past(ang[i], J) / Math.PI;
        if (wk.leaf === 0) fits = fits && (wk.j === 1 ? Math.min(p, 2 - p) : Math.abs(p - 1)) < 1e-3;
        else if (wk.leaf > 0) S[wk.j] = p;
        else fits = fits && Math.abs(2 - p - S[wk.j]) < 1e-3;
      });
      for (let j = 2; j <= k - 1 && fits; j++) fits = S[j] > S[j - 1] + 1e-6;
      if (fits) th = { J, S };
    }
    if (!th) return null;
    const ic = ics[0], { J, S } = th;
    const dome = Number.isFinite(pl.dome) ? pl.dome : 0, hemi = !!pl.hemisphere;
    let maxR2 = 0.25;
    for (const q of contour) maxR2 = Math.max(maxR2, q.u * q.u + q.v * q.v);
    const thMax = 1.28, sinMax = Math.sin(thMax), Rcap = 1 / sinMax, zOff = Rcap * Math.cos(thMax), W = [0, 0, 0], Q = [0, 0, 0], P = [0, 0, 0];
    /** Where on the plate a point of the closed sheet starts, in the world. */
    const startW = (x, y, sd, z, out) => {
      // (the paper's point under this point of the ball's picture: hyperbolic/fold.js lifts a point off the paper at right angles)
      const r2 = x * x + y * y + z * z, f = r2 < 1 ? (isKleinHyp ? 1 / Math.sqrt(1 - r2) : 1 / (1 - r2)) : 0;
      const q0 = (isKleinHyp ? x : 2 * x) * f, q1 = (isKleinHyp ? y : 2 * y) * f, q2 = (isKleinHyp ? 1 : 1 + r2) * f, l = Math.sqrt(Math.max(1e-300, q2 * q2 - q0 * q0 - q1 * q1));
      Q[0] = q0 / l; Q[1] = q1 / l; Q[2] = q2 / l;
      applyH(Bi, Q, P);
      const re = Math.hypot(P[0], P[1]) / (1 + P[2]);
      const a = re > 1e-12 ? Math.max(0, Math.min(A[k - 1], way * wrap(Math.atan2(P[1], P[0]) - a1))) : 0;
      let j = 1;
      while (j < k - 2 && a > A[j + 1]) j++;
      const s = S[j] + (S[j + 1] - S[j]) * ((a - A[j]) / (A[j + 1] - A[j]));
      const dir = a1 + way * a, em = Math.cos(dir) * mir[j][0] + Math.sin(dir) * mir[j][1], Re = em > 1 ? em - Math.sqrt(em * em - 1) : 1;
      const r = Math.min(1, re / Re);
      const theta = J + (sd < 0 ? -way : way) * Math.PI * s, rb = rimAlong(contour, theta);
      const u = (1 - r) * ic.u + r * rb * Math.cos(theta), v = (1 - r) * ic.v + r * rb * Math.sin(theta);
      const dc = Math.hypot(u - ic.u, v - ic.v), spike = dc < ic.r0 ? ic.h * Math.pow(1 - dc / ic.r0, 1.5) : 0;
      const h = (hemi ? (Rcap * Math.cos(Math.asin(Math.min(1, r * sinMax))) - zOff) * (dome / Math.max(0.1, Rcap - zOff)) : dome * Math.max(0, 1 - 0.55 * ((u * u + v * v) / maxR2)) * (1 - Math.pow(r, 3.2))) + spike;
      return worldFromPlate(one.c, u, v, h, out);
    };
    // The closed sheet stands in the figure's place, turned so that its points have the least way to go, all of
    // them together. (The stand-in's own turn sets the sheet's corners on the plate's. Here a corner of the plate
    // may be a corner of both leaves, which lie one over the other when the sheet is closed, and then the corners
    // ask for no turn at all: 2∗33 stood a quarter turn off, and a third of its triangles turned over on the way.)
    const base0 = standIn(), side = sidesOf(scene);
    let sn = 0, cs = 0, aa = 0, bb = 0;
    for (let v = 0; v < scene.n; v++) {
      const x = scene.pos[3 * v], y = scene.pos[3 * v + 1], z = scene.pos[3 * v + 2], cell = scene.M.cell[v];
      const b = planar(startW(x, y, side.has(cell) ? side.get(cell) : z >= 0 ? 1 : -1, z, W), base0.cw), a = [(x - base0.cf[0]) * base0.sc, (y - base0.cf[1]) * base0.sc];
      sn += cross2(a, b); cs += a[0] * b[0] + a[1] * b[1]; aa += a[0] * a[0] + a[1] * a[1]; bb += b[0] * b[0] + b[1] * b[1];
    }
    const base = Math.hypot(sn, cs) > 1e-6 * (aa + bb) + 1e-12 ? similarity('fade', base0.sc, Math.atan2(sn, cs), base0.cf, base0.cw) : base0;
    const sets = makeStartSets((x, y, sd, out, z = 0) => base.toFold(startW(x, y, sd, z, W), out));
    return { base, sets };
  };
  // The same plate, of the hyperbolic plane: a cone point on it and corners on its mirror, however many (3∗4, 4∗3,
  // 2∗32; typed, 2∗33 or 2∗222). These began with a fade of two shapes (his note of Fri 11 Dec 2026, 20:54, on ∗642
  // unfolding: "The transition is clunky. I need smooth transitions for all examples"; QUEUE.md, item 14). The sheet
  // is the cell T twice over, a leaf toward the eye and a leaf behind, joined along the two sides that meet at the
  // cone point and open along the mirror, which is every other side. So the plate's rim is walked once by the two
  // leaves: from the far end of one joined side, along the front leaf's mirror to the far end of the other, and
  // back along the leaf behind. A point of T goes by where it is as seen from the cone point: its share of the way
  // round, between the corners of T on either side of it, is its share of the way round the plate between the
  // plate's corners that those are, on its leaf's side; its share r of the way out to the mirror is its share of
  // the way from the plate's cone point to the plate's rim there. Both are read in T's own geometry: with the cone
  // point brought to the paper's middle, a ray from it is straight and each mirror a circle.
  if (!M && scene.hyp && !round && scene.hyp.O && scene.hyp.mesh && one && one.shape === 'plate' && one.plate && scene.group.fold === 'hinge') {
    const got = conePlateHyp();
    if (got) return { ...got.base, kind: 'cone-plate', err: 0, sets: got.sets };
  }
  if (!M) {
    // A surface that rolls shut or keeps a mouth (the tube, the band, the ball with a handle, the pouch): its sheet
    // starts on the page's figure too, by the plan unfold-lead.js makes for that figure. The place is the
    // stand-in's, turned as the plan asks: by its own angle; or so that its marks stand as near as a turn brings
    // them to the figure's (the pouch: its two cone points and its mouth); or so that the seam round the ring's
    // tube opens where the handle has its waist.
    // (a ball with necks, of the hyperbolic plane: a mirror's rim or a funnel beside cone points and cusps. It is
    //  given the picture's plane and the horn's numbers, which are this file's)
    const base = standIn();
    const wrapKlein = isKleinHyp && !scene.hyp.handle;
    if (wrapKlein) { scene.hyp.chart = 'disc'; mapUnfold(scene, 1); }
    const plan = leadPlan(scene, pose, feats, { U: PLANE_U, V: PLANE_V, N: PLANE_N, horn: { LOG: HORN_LOG, TOP: HORN_TOP, BLEND: HORN_BLEND } });
    if (!plan) {
      if (wrapKlein) { scene.hyp.chart = 'klein'; mapUnfold(scene, 1); }
      if (scene.hyp && scene.hyp.handle) {
        const sets = handleLeadSets(scene, base, pose);
        if (sets) base.sets = sets;
        if (scene.axis && scene.axis.length) base.axis = scene.axis;
      }
      return base;
    }
    let turn = base.turn;
    if (Number.isFinite(plan.turn)) turn = plan.turn;
    else if (plan.marks) {
      let S = 0, C = 0;
      for (const mk of plan.marks) {
        const mkA = wrapKlein ? toKleinPt(mk.a[0], mk.a[1], 0) : mk.a;
        const a = [(mkA[0] - base.cf[0]) * base.sc, (mkA[1] - base.cf[1]) * base.sc], b = planar(mk.b, base.cw);
        S += cross2(a, b); C += a[0] * b[0] + a[1] * b[1];
      }
      if (Math.hypot(S, C) > 1e-9) turn = Math.atan2(S, C);
    } else if (plan.waist) {
      const P = scene.fold.params;
      let bx = 0, by = 0, bl = -1;
      for (const e of scene.edges) {
        if (e.mirror) continue;
        let sx = 0, sy = 0;
        const k = e.out.length / 3;
        for (let i = 0; i < k; i++) { const x = e.out[3 * i] - P.center[0], y = e.out[3 * i + 1] - P.center[1], l = Math.hypot(x, y) || 1; sx += x / l; sy += y / l; }
        // (the seam round the tube: all of it in one direction from the ring's middle)
        if (Math.hypot(sx, sy) / k > bl) { bl = Math.hypot(sx, sy) / k; bx = sx; by = sy; }
      }
      const w = planar(plan.waist, base.cw);
      if (bl > 0.9 && Math.hypot(w[0], w[1]) > 1e-9) { const a = Math.atan2(w[1], w[0]) - Math.atan2(by, bx); turn = Math.atan2(Math.sin(a), Math.cos(a)); }
    }
    if (plan.match) for (const [cls, ft] of plan.match) match.set(cls, ft);
    if (plan.least) {
      // (a start that stays where it is, and asks the closed sheet to turn to where its points have the least way to go;
      //  a point that goes round an axle, from where it stands unturned)
      const still = similarity(plan.kind, base.sc, 0, base.cf, base.cw);
      const stillIn = wrapKlein ? { ...still, toWorld: toKleinToWorld(still.toWorld) } : still;
      const at = plan.make(stillIn), r = at && at.round;
      if (at) turn = -leastTurn(scene, stillIn, base.cw, { U: PLANE_U, V: PLANE_V }, r ? (x, y, z, sd, out) => turnAbout(r.axles[r.at.i], -r.at.by, at(x, y, z, sd, out)) : at);
    }
    const sim = similarity(plan.kind, base.sc, turn, base.cf, base.cw);
    const simIn = wrapKlein ? { ...sim, toWorld: toKleinToWorld(sim.toWorld) } : sim;
    const startW = plan.make(simIn);
    if (wrapKlein) { scene.hyp.chart = 'klein'; mapUnfold(scene, 1); }
    if (!startW) return base;
    const W0 = [0, 0, 0];
    const round = startW.round ? { at: startW.round.at, axles: startW.round.axles.map(({ o, d }) => { const a = sim.toFold(o), b = sim.toFold([o[0] + d[0], o[1] + d[1], o[2] + d[2]]); return { o: a, d: [0, 1, 2].map((i) => (b[i] - a[i]) * sim.sc) }; }) } : null;
    const rawPast = startW.past;
    const pastWrap = wrapKlein && rawPast ? (x, y, z) => { const p = fromKleinPt(x, y, z || 0); return rawPast(p[0], p[1], p[2]); } : rawPast;
    const startWrap = wrapKlein
      ? (x, y, sd, out, z, fx, fy) => { const p = fromKleinPt(x, y, z || 0); return sim.toFold(startW(p[0], p[1], p[2], sd, W0, fx, fy), out); }
      : (x, y, sd, out, z, fx, fy) => sim.toFold(startW(x, y, z, sd, W0, fx, fy), out);
    sim.sets = makeStartSets(startWrap, !!plan.flat, pastWrap, round);
    if (round) sim.axles = round.axles;
    sim.oneSided = !!plan.oneSided;
    if (plan.flat) cutSquares(scene, sim.sets[0].from);
    // mapUnfold builds new double lines at every t. Keep the ones paired with the first leg for a scrub back.
    if (scene.axis?.length) sim.axis = scene.axis;
    return sim;
  }
  const f = M.fit, o = ball ? ball.c : plate.c;
  corners.forEach((c, k) => match.set(c.cls, dst[M.perm[k]].f));
  const place = similarity(kind, f.s, f.turn, [f.ca[0], f.ca[1], 0], [o[0] + f.cb[0] * PLANE_U[0] + f.cb[1] * PLANE_V[0], o[1] + f.cb[0] * PLANE_U[1] + f.cb[1] * PLANE_V[1], o[2] + f.cb[0] * PLANE_U[2] + f.cb[1] * PLANE_V[2]]);
  const toFold = place.toFold;

  // The sectors are read where the sides of the folded sheet are straight, as they are in the plane: a hyperbolic
  // cell's in its Klein disc, a round one's on the globe seen from its middle. (Read in the paper's own picture, whose
  // sides bow in or out, the two leaves stopped short of the ball's rim or stood past it, and the ball that he turned
  // was cut off flat between its spikes: his note of Fri 11 Dec 2026, 20:35, on 532: "When I spin the sphere, I see
  // the unevenness".)
  const eyeIn = round && scene.hyp.globe ? scene.hyp.globe.centre : null;
  const straight = !ball || !scene.hyp ? (x, y) => [x, y]
    : eyeIn ? (x, y, z) => { const k = 1 / Math.max(1e-6, z - eyeIn[2]); return [(x - eyeIn[0]) * k, (y - eyeIn[1]) * k]; }
    : isKleinHyp ? (x, y) => [x, y]
    : (x, y, z) => { const k = 2 / (1 + x * x + y * y + z * z); return [k * x, k * y]; };
  const pts = corners.map((c) => straight(c.xy[0], c.xy[1], c.z)), src = sectorsOf(pts), at = { k: 0, al: 0, be: 0 };
  if (!src.convex) return standIn();
  const W = [0, 0, 0], tgt = src.order.map((i) => dst[M.perm[i]]);
  let start, past = null;
  if (ball) {
    const psi = tgt.map((d) => Math.atan2(d.end.dir[0] * PLANE_V[0] + d.end.dir[1] * PLANE_V[1] + d.end.dir[2] * PLANE_V[2], d.end.dir[0] * PLANE_U[0] + d.end.dir[1] * PLANE_U[1] + d.end.dir[2] * PLANE_U[2]));
    const dpsi = psi.map((p, k) => { let d = psi[(k + 1) % psi.length] - p; while (d <= 0) d += 2 * Math.PI; return d; });
    if (Math.abs(dpsi.reduce((s, d) => s + d, 0) - 2 * Math.PI) > 1e-6) return standIn();
    // The middle of a leaf. The sectors' rings are polygons, and beside the middle, where a ring is small, a line of the
    // sheet broke where it went from one sector to the next: a notch in 532's seam, in the middle of the ball. So the
    // middle goes over by one linear map, the one that brings the corners nearest to their places, and gives way to the
    // sectors on the way to the sides. (Its scale stands between the polygon's corners and the middles of its sides.)
    const E = [0, 0, 0, 0], D = [0, 0, 0];
    src.order.forEach((i, k) => {
      const x = pts[i][0] - src.c[0], y = pts[i][1] - src.c[1], ca = Math.cos(psi[k]), sa = Math.sin(psi[k]);
      E[0] += ca * x; E[1] += ca * y; E[2] += sa * x; E[3] += sa * y; D[0] += x * x; D[1] += x * y; D[2] += y * y;
    });
    // (where the line that the leaves join along leaves the picture's plane for an end that stands before it or behind it:
    //  each end's own angle from the plane, gone over to from one to the next, and less and less toward the two poles)
    const lean = tgt.map((d) => Math.asin(Math.max(-1, Math.min(1, dot3(d.end.dir, PLANE_N))))), leans = lean.some((x) => Math.abs(x) > 1e-3);
    const leanAt = (az) => {
      let a = az - psi[0], k = 0;
      a -= 2 * Math.PI * Math.floor(a / (2 * Math.PI));
      while (k < psi.length - 1 && a > dpsi[k]) a -= dpsi[k++];
      return lean[k] + ((lean[(k + 1) % psi.length] - lean[k]) * (1 - Math.cos((Math.PI * Math.min(a, dpsi[k])) / dpsi[k]))) / 2;
    };
    const wide = 1 / Math.sqrt(Math.cos(Math.PI / psi.length)) / (D[0] * D[2] - D[1] * D[1]);
    const L = [(E[0] * D[2] - E[1] * D[1]) * wide, (E[1] * D[0] - E[0] * D[1]) * wide, (E[2] * D[2] - E[3] * D[1]) * wide, (E[3] * D[0] - E[2] * D[1]) * wide];
    // (a cusp's end is a horn, gl3.js hornRings: at the angle g from its axis it stands h s^1.5 high, s = ln(th0 / g) / ln 20, 1 at most)
    const spikes = ball.ends.map((e) => ({ dir: e.dir, th0: e.th0, h: e.h, cusp: !!e.cusp }));
    // A cusp. The pillow has a needle there, two leaves of it, that runs to the rim of its world and is thinner
    // than a line for most of the way; the figure has a horn. The sectors above would lay the needle along one line
    // of the horn. So near a cusp a point goes by where it is in the needle: how wide the needle is there, against
    // its width at the mouth, is how far up the horn it starts (the horn's own width falls the same way), and its
    // share of the way across, from one side of the needle to the other, is its share of half the way round the
    // horn, on its leaf's side. (unfold-hyp.js names the cusps: the rim's point, the two sides, the mouth's width.)
    const horns = [];
    for (const cu of (scene.hyp && scene.hyp.cusps) || []) {
      const k = corners.findIndex((c) => c.cls === cu.cls), e = k >= 0 ? dst[M.perm[k]].end : null;
      if (!e || !e.cusp || !(cu.mouth > 0)) continue;
      // (across the horn, in the figure's plane, toward the needle's second side: the pillow's own direction, carried by the place)
      const o0 = place.toWorld([0, 0, 0]), o1 = place.toWorld([cu.across[0], cu.across[1], 0]), wb = [o1[0] - o0[0], o1[1] - o0[1], o1[2] - o0[2]];
      const kA = dot3(wb, e.dir), B = [wb[0] - kA * e.dir[0], wb[1] - kA * e.dir[1], wb[2] - kA * e.dir[2]], lb = Math.hypot(B[0], B[1], B[2]);
      if (!(lb > 1e-9)) continue;
      const b = [B[0] / lb, B[1] / lb, B[2] / lb], c = [e.dir[1] * b[2] - e.dir[2] * b[1], e.dir[2] * b[0] - e.dir[0] * b[2], e.dir[0] * b[1] - e.dir[1] * b[0]], to = dot3(c, PLANE_N) < 0 ? -1 : 1;
      horns.push({ n1: cu.n1, n2: cu.n2, mouth: cu.mouth, A: e.dir, B: b, C: [to * c[0], to * c[1], to * c[2]], th0: e.th0 });      // (C: across the horn, toward the eye)
    }
    start = (x, y, sd, out, z = 0) => {
      const st = straight(x, y, z);
      src.at(st[0], st[1], at);
      const u0 = Math.min(1, at.al + at.be), tau = at.al + at.be > 1e-12 ? at.be / (at.al + at.be) : 0, az2 = psi[at.k] + tau * dpsi[at.k];
      const dx = st[0] - src.c[0], dy = st[1] - src.c[1], lx = L[0] * dx + L[1] * dy, ly = L[2] * dx + L[3] * dy, part = smooth(u0 / MIDDLE);
      const px = lx + part * (u0 * Math.cos(az2) - lx), py = ly + part * (u0 * Math.sin(az2) - ly), u = Math.min(1, Math.hypot(px, py));
      const ca = u > 1e-12 ? px / u : 1, sa = u > 1e-12 ? py / u : 0, up = (1 - u) * (sd < 0 ? -1 : 1), lat = (up * Math.PI) / 2 + (leans ? leanAt(Math.atan2(sa, ca)) * (1 - up * up) : 0), sn = Math.cos(lat), cs = Math.sin(lat);
      const d = [cs * PLANE_N[0] + sn * (ca * PLANE_U[0] + sa * PLANE_V[0]), cs * PLANE_N[1] + sn * (ca * PLANE_U[1] + sa * PLANE_V[1]), cs * PLANE_N[2] + sn * (ca * PLANE_U[2] + sa * PLANE_V[2])];
      if (horns.length) {
        // (the point of the paper under this point of the ball's picture, up to a factor: the two forms' ratio and their sum are all that is read)
        const r2 = x * x + y * y + z * z, f = r2 < 1 ? (isKleinHyp ? 1 / Math.sqrt(1 - r2) : 1 / (1 - r2)) : 0;
        const P0 = (isKleinHyp ? x : 2 * x) * f, P1 = (isKleinHyp ? y : 2 * y) * f, P2 = (isKleinHyp ? 1 : 1 + r2) * f;
        for (const H of horns) {
          const a = Math.max(0, P0 * H.n1[0] + P1 * H.n1[1] - P2 * H.n1[2]), b = Math.max(0, P0 * H.n2[0] + P1 * H.n2[1] - P2 * H.n2[2]);
          const t = f > 0 ? (a + b) / H.mouth : 0;
          if (!(t < HORN_BLEND)) continue;
          const om = smooth((HORN_BLEND - t) / (HORN_BLEND - 1)), w = a + b > 1e-300 ? a / (a + b) : 0.5;
          const g = H.th0 * Math.max(HORN_TOP, Math.min(1, t)), cg = Math.cos(g), sg = Math.sin(g), cw = -Math.cos(Math.PI * w), sw = Math.sin(Math.PI * w) * (sd < 0 ? -1 : 1);
          for (let i = 0; i < 3; i++) d[i] = (1 - om) * d[i] + om * (cg * H.A[i] + sg * (cw * H.B[i] + sw * H.C[i]));
          const l = Math.hypot(d[0], d[1], d[2]) || 1;
          d[0] /= l; d[1] /= l; d[2] /= l;
        }
      }
      let r = ball.R;
      for (const e of spikes) {
        const g = Math.acos(Math.max(-1, Math.min(1, dot3(d, e.dir))));
        if (!(g < e.th0)) continue;
        r += e.cusp ? e.h * Math.pow(Math.min(1, Math.log(e.th0 / Math.max(g, 1e-12)) / HORN_LOG), 1.5) : e.h * Math.pow(1 - g / e.th0, 1.5);
      }
      W[0] = ball.c[0] + r * d[0]; W[1] = ball.c[1] + r * d[1]; W[2] = ball.c[2] + r * d[2];
      return toFold(W, out);
    };
  } else {
    const T = tgt.map((d) => d.xy), tc = [0, 0];
    for (const p of T) { tc[0] += p[0] / T.length; tc[1] += p[1] / T.length; }
    // (as high as the page's plate stands there. In the hyperbolic plane a plate's mirrors are bowed, and one may run
    //  on up a horn, ∗∞∞∞: the sheet's go along them)
    const frame = { U: PLANE_U, V: PLANE_V, N: PLANE_N }, face = plateFace(pose, plate, frame);
    if (isKleinHyp) { scene.hyp.chart = 'disc'; mapUnfold(scene, 1); }
    const up = scene.hyp ? mirrorsStart(scene, pose, face, frame, (cls) => M.perm[corners.findIndex((c) => c.cls === cls)], isKleinHyp ? toKleinToWorld(place.toWorld) : place.toWorld) : null;
    if (isKleinHyp) { scene.hyp.chart = 'klein'; mapUnfold(scene, 1); }
    const rawPast = up ? up.past : null;
    past = isKleinHyp && rawPast ? (x, y, z) => { const p = fromKleinPt(x, y, z || 0); return rawPast(p[0], p[1], p[2]); } : rawPast;
    start = up
      ? isKleinHyp
        ? (x, y, sd, out, z = 0) => { const p = fromKleinPt(x, y, z); return toFold(up(p[0], p[1], p[2], sd, W), out); }
        : (x, y, sd, out, z = 0) => toFold(up(x, y, z, sd, W), out)
      : (x, y, sd, out) => {
      src.at(x, y, at);
      const P = T[at.k], Q = T[(at.k + 1) % T.length];
      const px = tc[0] + at.al * (P[0] - tc[0]) + at.be * (Q[0] - tc[0]), py = tc[1] + at.al * (P[1] - tc[1]) + at.be * (Q[1] - tc[1]);
      return toFold(worldFromPlate(plate.c, px, py, face.lift(px, py), W), out);
    };
  }
  place.sets = makeStartSets(start, false, past);
  return place;
}

/**
 * How much of each picture shows at w of the first leg, and how the sheet looks:
 *   shape   0 the page's figure, 1 the folded surface (a motion; a stand-in is always 1)
 *   guest   how strong The Folding's picture is;   page   how strong the page's own figure is
 *   tone    how much of the print's second tone shows
 * A motion: the sheet comes up on the figure, which it lies on point for point, and only then moves; the print comes
 * last, when the motifs are no longer stretched. A stand-in: one picture fades into the other, both nearly whole in
 * the middle so that the ground never shows through the two.
 */
export function leadLook(place, w) {
  const x = clamp01(w);
  if (!place) return { shape: 1, guest: 1, page: 0, tone: 1 };
  if (place.kind === 'fade' && !place.sets) return { shape: 1, guest: smooth(x / 0.7), page: 1 - smooth((x - 0.3) / 0.7), tone: 1 };
  // The old plate has a thick mirror rim. Finish handing it over before the pouch
  // starts its turn, so the two rims are never seen going in different directions.
  if (place.carry) return { shape: smooth((x - 0.36) / 0.64), guest: smooth(x / 0.26), page: 1 - smooth((x - 0.1) / 0.26), tone: smooth((x - 0.55) / 0.45) };
  return { shape: smooth((x - 0.22) / 0.78), guest: smooth(x / 0.28), page: 1 - smooth((x - 0.1) / 0.3), tone: smooth((x - 0.55) / 0.45) };
}

/**
 * The first leg at w: the scene's points (its sheet, lines and marks) between the page's figure and the folded
 * surface. For a stand-in it is the folded surface throughout. Fills what mapUnfold fills.
 */
export function mapLead(scene, place, w) {
  if (scene.t !== 1) mapUnfold(scene, 1);                                    // (the lines' looks, the count of bad points: the folded scene's)
  // (the Klein bottle and the Möbius bands: one colour on the page, which has no inside of them to show. The sheet has two
  //  sides, and takes on the second as it goes over; or, where it does not move, ∞×, as the page's figure goes)
  if (place && place.oneSided) scene.twoTone = place.sets ? smooth((leadLook(place, w).shape - 0.1) / 0.6) : smooth((clamp01(w) - 0.35) / 0.65);
  if (!place || !place.sets) return scene;
  if (place.axis) scene.axis = place.axis;
  const s = leadLook(place, w).shape;
  // (the Klein bottle has no line on the page where it will pass through itself)
  if (place.oneSided) scene.axisSeen = smooth((s - 0.92) / 0.08);
  // Interpolate in the moving frame of the pouch. Rotate both shapes into that frame
  // about their common centre, including the rim, seams and markers, before blending.
  const carry = place.carry && s > 0 && s < 1;
  const before = carry && axesOf(qpow(place.carry, s)), after = carry && axesOf(qpow(place.carry, s - 1));
  for (const set of place.sets) {
    const { arr, from, to, spin, axle } = set;
    if (!carry) {
      for (let k = 0; k < arr.length; k++) arr[k] = from[k] + (to[k] - from[k]) * s;
      // (an end that starts turned far round its axle goes round it as it goes over)
      if (spin && s < 1) for (let i = 0; i < spin.length; i++) if (spin[i]) turnAbout(place.axles[axle[i]], spin[i] * (1 - s), arr, 3 * i);
      continue;
    }
    const c = place.cf;
    for (let k = 0; k < arr.length; k += 3) {
      const x = from[k] - c[0], y = from[k + 1] - c[1], z = from[k + 2] - c[2];
      const u = to[k] - c[0], v = to[k + 1] - c[1], h = to[k + 2] - c[2];
      for (let j = 0; j < 3; j++) {
        const p = j === 0 ? before.r : j === 1 ? before.u : before.e;
        const q = j === 0 ? after.r : j === 1 ? after.u : after.e;
        arr[k + j] = c[j] + (1 - s) * (x * p[0] + y * p[1] + z * p[2]) + s * (u * q[0] + v * q[1] + h * q[2]);
      }
    }
  }
  scene.frame = frameOf(scene.pos, scene.n, scene.size);
  return scene;
}

/**
 * What the Surface's camera is to hold, in the world's measure, while The Folding's picture stands in it: the page's
 * own frame of its figure, grown to hold every point of the picture with `pad` of room round it.
 *   pos, n   the picture's points, in The Folding's coordinates (a scene's pos, a tiling's)
 *   pad      how much wider than the picture the frame is to be where the picture is what widens it (1: none)
 * -> { c, r }
 * While the picture is inside the page's frame the answer is that frame, to the last digit: the eye does not move
 * when the view opens, nor through the first leg of a figure that fills its frame less than `pad` asks. Past that it
 * is the sphere about the middle of the box of the two together (the page's frame and the picture, in The Folding's
 * own axes) that holds both: as The Folding frames its own pictures, about the middle of their box, once the picture
 * has outgrown the figure. It is a continuous function of where the points are, whatever their order (the sheet and
 * the pattern are two meshes of one tile), and so of the scrubber alone: never of time.
 */
export function frameFor(place, pos, n, pad = 1) {
  const k = Math.max(1, pad), f = frameIn(place, pos, n, k);
  return f.home ? { c: place.home.c.slice(), r: place.home.r } : { c: place.toWorld(f.c), r: f.r * k * place.sc };
}
/** frameFor's sphere before its room is added, in The Folding's coordinates: { c, r, home: it is the page's own frame }. */
function frameIn(place, pos, n, k) {
  const c0 = place.toFold(place.home.c), r0 = place.home.r / (place.sc * k), e = 3 * n;
  let x0 = c0[0] - r0, x1 = c0[0] + r0, y0 = c0[1] - r0, y1 = c0[1] + r0, z0 = c0[2] - r0, z1 = c0[2] + r0, out = 0;
  for (let i = 0; i < e; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2], dx = x - c0[0], dy = y - c0[1], dz = z - c0[2];
    if (dx * dx + dy * dy + dz * dz > r0 * r0) out++;
    if (x < x0) x0 = x; else if (x > x1) x1 = x;
    if (y < y0) y0 = y; else if (y > y1) y1 = y;
    if (z < z0) z0 = z; else if (z > z1) z1 = z;
  }
  if (!out) return { c: c0, r: r0, home: true };
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  let d2 = 0;
  for (let i = 0; i < e; i += 3) {
    const dx = pos[i] - c[0], dy = pos[i + 1] - c[1], dz = pos[i + 2] - c[2], q = dx * dx + dy * dy + dz * dz;
    if (q > d2) d2 = q;
  }
  return { c, r: Math.max(Math.sqrt(d2), r0 + Math.hypot(c[0] - c0[0], c[1] - c0[1], c[2] - c0[2])), home: false };
}

// ---- the eye over the pattern ---------------------------------------------------------------------------------------
// The copies come out of one another through the air (a mirror's copy turns over under the paper, a turn's swings
// round its point), a layer at a time, so the sphere about what is shown swells and sinks and shifts with every copy:
// held as it is, the picture would shake (a tenth of its size from one frame to the next at its worst, and three
// times the way it has to go in all). The Folding eases its camera after that sphere in time. Here the eye is a
// function of the scrubber alone (nothing may move while the thumb is still, and the same place of the rail is the
// same picture whichever way one came to it), so the way is made smooth in the scrubber instead:
//   - one line: from the frame of the flat tile to the frame of the whole pattern, the spheres between nested, each
//     in the next (the centre goes as the radius grows);
//   - never forward: the eye is where the least sphere of that family is that has held every copy so far;
//   - a pace with a limit: it sets out before a layer does, so that it need never go faster than EYE_PACE of the
//     whole way in the pattern's half of the scrubber. The way is measured as the eye sees it, by the logarithm of
//     the radius: equal steps are equal changes of the picture's size.
const REST_PLACE = Object.freeze({ A: Object.freeze({ a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }), kind: 'rest', s: 1, lift: 0, axis: null });
function hullOf(xy, n) {
  const idx = Array.from({ length: n }, (_, i) => i).sort((p, q) => xy[2 * p] - xy[2 * q] || xy[2 * p + 1] - xy[2 * q + 1]);
  const cr = (o, a, b) => (xy[2 * a] - xy[2 * o]) * (xy[2 * b + 1] - xy[2 * o + 1]) - (xy[2 * a + 1] - xy[2 * o + 1]) * (xy[2 * b] - xy[2 * o]);
  const lower = [], upper = [];
  for (const i of idx) { while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop(); lower.push(i); }
  for (let j = idx.length - 1; j >= 0; j--) { const i = idx[j]; while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop(); upper.push(i); }
  lower.pop(); upper.pop();
  return lower.concat(upper).map((i) => [xy[2 * i], xy[2 * i + 1]]);
}
const eyes = new WeakMap();
export function eyeOverPattern(scene, place, pad = 1) {
  const k = Math.max(1, pad), was = eyes.get(place);
  if (was && was.k === k && was.scene === scene) return was;
  const T = tilingOf(scene), plan = T.plan;
  if (scene.t !== 0) mapUnfold(scene, 0);
  const F0 = frameIn(place, scene.pos, scene.n, k);
  if (!T.hull) T.hull = hullOf(T.xy, T.nv);
  const H = T.hull, buf = new Float32Array(3 * T.copies.length * H.length), out = [0, 0, 0];
  const at = (u) => {
    const tau = clamp01(u) * plan.T;
    let m = 0;
    for (const c of T.copies) {
      const pl = c.index === 0 ? REST_PLACE : copyPlace(plan, c, tau, T.size, T.dipOf);
      if (!pl) continue;
      for (const h of H) { placePoint(pl, h[0], h[1], out); buf[m++] = out[0]; buf[m++] = out[1]; buf[m++] = out[2]; }
    }
    return m;
  };
  const F1 = frameIn(place, buf, at(1) / 3, k);
  const eye = { scene, k, F0: null, dc: null, dr: 0, rho: 1, g: new Float32Array(EYE_STEPS + 1) };
  const { dr, A, lg } = finalizeEyeWay(eye, F0, F1);
  eyes.set(place, eye);
  if (!(dr > 1e-9 * F0.r)) return eye;
  return smoothEyeWay(growEyeWay(eye, at, buf, A, lg));
}

export const frameOverPattern = (scene, place, pad, u) => (
  scene.hyp ? frameOverPatternHyp(scene, place, pad, u, frameIn) : evalEyeFrame(eyeOverPattern(scene, place, pad), place, u)
);

// From the Surface's home view of the tile to Pattern's view of the plane. Compute this once, independently
// of the hand: cam.q still carries every turn the person makes, even while the copies are coming out.
function patternTurn(scene, place) {
  const start = qmul(viewOf(HOME_EYE.az, HOME_EYE.el), place.q);
  let roll = 0;
  if (scene.hyp?.open) {
    const W = scene.hyp.W;
    // Pattern repeats along x. A wedge has a mirror on the vertical there, its bisector here.
    if (W.period) roll = -W.along * Math.PI / 2;
    else if (W.shape === 'wedge') roll = Math.PI / (2 * W.tube.n);
  } else if (scene.hyp) {
    // The hyperbolic disc has no common choice of cut. Remove just the tilt, keeping its in-plane turn.
    roll = 2 * Math.atan2(start[2], start[3]);
  } else {
    // The Folding draws the cylinder's mirrors and the Klein bottle's glides upright, Pattern horizontally.
    // For a wallpaper the same axes recur after a half turn. Take the nearer of the two.
    if (scene.id === '**' || scene.id === 'xx') roll = Math.PI / 2;
    roll += Math.PI * Math.round((2 * Math.atan2(start[2], start[3]) - roll) / Math.PI);
  }
  return qmul(qconj(start), rollQ(roll));
}

/**
 * The renderer's view of The Folding's world for the page's camera, so that a point of it is seen where the page's
 * camera sees the point of the figure it lies on.
 *   cam     the Surface's camera now (gl3.js, S.camera): { q, target, radius, zoom, fov, margin }
 *   aspect  the picture's width over its height
 *   R       the renderer's own numbers: { fovY, margin, zoomMin, zoomMax } (render3d.js)
 * -> { q, zoom, center, radius }: for R.setView({ q, zoom }) and R.setFrame({ center, radius }, true)
 * The two cameras hold a frame differently (the page's sphere fills 1/1.02 of the smaller side at half an angle of
 * 0.25, the renderer's 1/1.1 at 14 degrees); the radius asked of the renderer is the one that shows the plane
 * through the target at the page's scale. Their angles differ by a fortieth, so a point a radius nearer the eye than
 * the target is drawn within a hundredth of where the page draws it.
 */
export function eyeFor(place, cam, aspect, R, tile = 0) {
  const a = aspect > 0 ? aspect : 1;
  const fit = Math.max(1, 1 / Math.min(1, a)), halfP = cam.fov / 2, halfR = R.fovY / 2, fitHalf = Math.min(halfR, Math.atan(Math.tan(halfR) * a));
  const zoom = Math.max(R.zoomMin, Math.min(R.zoomMax, cam.zoom));
  // the page: dist = radius fit margin / sin(halfP) / zoom, half a height at the target dist tan(halfP)
  // the renderer: dist = radius margin / sin(fitHalf) / zoom, half a height dist tan(halfR), in The Folding's measure
  const half = ((cam.radius * fit * cam.margin) / Math.sin(halfP) / cam.zoom) * Math.tan(halfP);
  const radius = ((half / place.sc) * Math.sin(fitHalf) * zoom) / (R.margin * Math.tan(halfR));
  // Leave the figure and the single tile exactly where they were. Both directions follow the same eased arc.
  const turn = tile > 0 && place.patternTurn ? qmul(place.q, qpow(place.patternTurn, smooth(tile))) : place.q;
  return { q: qmul(cam.q, turn), zoom, center: place.toFold(cam.target), radius };
}

/** Widths follow the pane as The Folding's do: 1 at 520 px, down to 0.72 on a phone, up to 1.1. */
export function lineScale(cssW, cssH) {
  const m = Math.min(cssW || 520, cssH || 520);
  return Math.max(0.72, Math.min(1.1, m / 520));
}
