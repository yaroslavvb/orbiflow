// unfold.js — a surface opened into its tile and its pattern: the scene of a flat one, made here (and of any other by
// unfold-hyp.js, -sph.js, -open.js, -handle.js, through the same doors), where its points are at t, its copies at u, the scrubber's
// places and the words over the pane. How it is drawn is unfold-look.js's, the way onto the page's figure unfold-figure.js's and
// unfold-first-leg.js's, the camera unfold-eye.js's. Pure: no DOM, no WebGL.

import { BY_ID, GROUPS, latticeCoords } from './vendor/folding/groups.js';
import { apply, reachFrom, twiceArea } from './vendor/folding/geom.js';
import { buildDomain } from './vendor/folding/domain.js';
import { buildMesh } from './vendor/folding/mesh.js';
import { createFold, foldMeshOptions } from './vendor/folding/folds/index.js';
import { printFor, DEFAULT_PATTERN } from './vendor/folding/pattern.js';
import { replicationPlan, planCaption } from './vendor/folding/replicate.js';
import { buildTiling3D, mapTiling3D } from './vendor/folding/tiling3d.js';
import { journeyLayout, journeyStops, stateOf } from './vendor/folding/journey.js';
import { classColor, hexToRgb } from './vendor/folding/palette.js';
import { clamp01, frameOf, UNFOLD_WIDTHS, CREASE_GONE, pushBaseEdges } from './unfold-scene.js';
import { smooth } from './vendor/zipper/geo/vec.js';
import { canUnfoldHyp, buildUnfoldHyp, mapUnfoldHyp, planOfHyp, tilingOfHyp, mapTilingHyp, tilingLinesHyp, wordsAtHyp } from './unfold-hyp.js';
import { PATTERN_LABELS, ZWSP, PATTERN_TAG, tagOf, CREASE_RGB, COPY_RGB, DAY_LOOK, axisIsCrossing, creaseAlpha, unfoldMarkers, linesThrough } from './unfold-look.js';

/** The seventeen, in The Folding's order. */
export const UNFOLD_IDS = Object.freeze(GROUPS.map((g) => g.id));
export const canUnfold = (id) => typeof id === 'string' && (Object.prototype.hasOwnProperty.call(BY_ID, id) || canUnfoldHyp(id));

const CREASE_SAMPLES = 13;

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
      if (cls[j] < 0 && cones[j].order === cones[i].order && cones[j].onMirror === cones[i].onMirror && same(cones[i], cones[j])) cls[j] = k;
    }
    k++;
  }
  return cls;
}

/**
 * Everything of a flat surface's unfolding that does not depend on the time: the tile of the cut the group opens on
 * in The Folding (its first preset), the mesh, the fold, the print, and the points of every line and mark with the
 * piece each belongs to. null for a surface that is not one of the seventeen. bare: without the print, and not yet mapped
 * at any t, for one that is laid on the page's figure next (unfold-figure.js, placeOnFigure, maps it).
 */
export function buildUnfold(id, { pattern = DEFAULT_PATTERN, chart = 'disc', bare = false } = {}) {
  if (!canUnfold(id)) return null;
  if (canUnfoldHyp(id)) {
    // (a hyperbolic surface: unfold-hyp.js makes the scene; it is left closed, as the view opens on it)
    const sc = buildUnfoldHyp(id, { chart, bare });
    if (!sc || bare) return sc;
    mapUnfold(sc, 1);
    sc.seenTop = seenTop(sc);
    return sc;
  }
  const group = BY_ID[id], domain = buildDomain(group);
  const fold = createFold(group, domain, buildMesh(group, domain, foldMeshOptions(group)));
  const M = fold.mesh, n = M.n;                     // (draw from the fold's mesh: a fold may hand back a finer one)
  const size = domain.size, print = bare ? null : printFor(group, pattern);

  // the seams' colours, as the plane of The Folding gives them to a tile it sees for the first time: the classes of
  // glued edges in their order take the palette's colours in theirs
  const seamCls = [...new Set(domain.edges.filter((e) => e.kind === 'cut').map((e) => e.cls))].sort((a, b) => a - b);

  // the boundary: one line per edge of the tile
  const edges = M.boundary.map(({ edge, pts, cells }) => {
    const mirror = domain.edges[edge].kind === 'mirror', seam = mirror ? -1 : seamCls.indexOf(domain.edges[edge].cls);
    return { edge, mirror, color: mirror ? null : hexToRgb(classColor(seam)), seam, pts, cells, out: new Float32Array(3 * cells.length) };
  });
  const seamOf = new Map(edges.map((e) => [e.edge, e.seam]));
  // the creases: where the tile bends on its way, each carried by the piece on its far side
  const creases = M.creases.map(({ b, pts }) => {
    const xy = new Float64Array(2 * CREASE_SAMPLES);
    for (let k = 0; k < CREASE_SAMPLES; k++) {
      const u = k / (CREASE_SAMPLES - 1);
      xy[2 * k] = (1 - u) * pts[0] + u * pts[2]; xy[2 * k + 1] = (1 - u) * pts[1] + u * pts[3];
    }
    return { xy, cell: b, out: new Float32Array(3 * CREASE_SAMPLES) };
  });
  // the cone points and corners: each takes the piece of the nearest boundary sample
  const cones = domain.conePoints.map((c) => {
    let cell = 0, bd = Infinity;
    for (const e of edges) {
      const k = nearestSample(e.pts, c.x, c.y), d = Math.hypot(e.pts[2 * k] - c.x, e.pts[2 * k + 1] - c.y);
      if (d < bd) { bd = d; cell = e.cells[k]; }
    }
    return { x: c.x, y: c.y, cell, order: c.order, onMirror: c.onMirror, label: (c.onMirror ? '∗' : '') + c.order, p: [c.x, c.y, 0] };
  });
  coneClasses(group, cones).forEach((k, i) => { cones[i].cls = k; });

  const scene = {
    id, group, domain, fold, M, n, size, print, seamOf, printU: null,
    pos: new Float32Array(3 * n), edges, creases, cuts: [], cutsFlat: [], cones,
    stops: fold.stops, duration: fold.duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
  };
  if (bare) return scene;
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
    const flat = twiceArea(xy, a, b, c);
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
  for (const e of scene.edges) { const p = e.pts, c = e.cells; for (let k = 0, m = p.length >> 1; k < m; k++) put(p[2 * k], p[2 * k + 1], c[k], e.out, 3 * k); }
  for (const c of scene.creases) for (let k = 0; k < CREASE_SAMPLES; k++) put(c.xy[2 * k], c.xy[2 * k + 1], c.cell, c.out, 3 * k);
  for (const c of scene.cones) put(c.x, c.y, c.cell, c.p, 0);
  scene.axis = [];
  if (typeof scene.fold.doubleLine === 'function') {
    for (const pl of scene.fold.doubleLine(t)) {
      if (!pl.length) continue;
      if (pl.every(Number.isFinite)) scene.axis.push(pl); else bad++;
    }
  }
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

// ---- the pattern: the tile's copies round it (replicate.js, tiling3d.js) -------------------------------------------

/**
 * The pattern of a scene in the 3D pane, made at the first call: the plan of the tile's copies for the window The
 * Folding's plane shows of this group (a square of the group's viewHalf either side of its centre), and their mesh.
 */
export function tilingOf(scene) {
  if (scene.tiling) return scene.tiling;
  if (scene.hyp) return tilingOfHyp(scene);
  const { group, domain } = scene, [cx, cy] = group.center, h = group.viewHalf, H = h + 0.6 * h;
  const plan = replicationPlan(group, domain, { reach: reachFrom(domain.poly, domain.seed), region: { cx, cy, hw: H, hh: H }, window: { cx, cy, hw: h, hh: h } });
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
 * tile's own bold edges. (The first layer explains, the rest only grows: the 10-20 coloured copies in flight were "too
 * much stuff", 10 Nov 2026.)
 */
export function tilingLines(scene, u, k = 1, look = DAY_LOOK) {
  if (scene.hyp) return linesThrough(scene, tilingLinesHyp(scene, u, k, look));
  const T = tilingOf(scene), lines = [], thin = Math.max(k, 0.85), ink = look.ink;
  const ca = creaseAlpha(scene, 0) * (1 - smooth(u / CREASE_GONE));
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: UNFOLD_WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  for (const L of T.outlines) {
    if (!L.shown || L.mirror) continue;
    const first = L.moving && L.depth <= 1;
    const own = look.seams && scene.seamOf.has(L.edge) && scene.seamOf.get(L.edge) >= 0 ? look.seams[scene.seamOf.get(L.edge) % look.seams.length] : L.color;
    lines.push({ points: L.out, color: first ? own : look.copy || COPY_RGB, width: (first ? UNFOLD_WIDTHS.copyMoving : UNFOLD_WIDTHS.copy) * thin, xray: L.under ? 0 : 0.25 });
  }
  for (const L of T.outlines) if (L.shown && L.mirror) lines.push({ points: L.out, color: look.mirror || ink, width: UNFOLD_WIDTHS.copyMirror * thin, xray: L.under ? 0 : 0.3 });
  pushBaseEdges(lines, scene, k, look);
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
  const plan = scene.hyp ? planOfHyp(scene) : tilingOf(scene).plan, leg = lead > 0 ? lead : 0, seconds = Math.max(0, scene.duration) + leg, lay = journeyLayout(seconds, plan.T);
  if (plan.fill) lay.exactPattern = true;
  // With a first leg (the page's figure becomes the surface that is cut) the surface's half of the scrubber holds
  // the leg and then the fold, each as long as it takes; a kaleidoscope, which has no fold, has the leg alone, and
  // so three places like every other surface: its plate, its tile, its pattern.
  const lam = leg > 0 ? leg / seconds : 0;
  return { lay, stops: journeyStops(lay, scene.stops, plan.stops, lam, scene.group.shape), lam };
}

/**
 * Where the scrubber stands, for a layout with a first leg: { t, tile, w }. w: 0 the page's own figure, 1 the surface
 * that is cut, and 1 from there on. With no leg it is journey.js's stateOf, and w is 1.
 */
export function stateWithLead(L, j) {
  const lay = L.lay, lam = L.lam || 0, x = clamp01(j), a = lay.a;
  if (!(lam > 0) || x >= a) return { ...stateOf(lay, x), w: 1 };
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
/**
 * What is being done at the state { t, tile }, in The Folding's words: on the fold's half, the moves of a fold that
 * names them (the Klein bottle: folds/bottle.js, stage); on the pattern's half, the motion that makes the copies now
 * ("half-turn about a 2-fold centre"). '' where nothing needs saying.
 */
export function wordsAt(scene, st, short = false) {
  if (!scene || !st) return '';
  if (scene.hyp) return wordsAtHyp(scene, st);
  if (st.t > 0) return scene.fold.stage ? MOVE_WORDS[scene.fold.stage(st.t)][short ? 1 : 0] : '';
  if (st.tile > 1e-4 && st.tile < 1 - 1e-4) { const plan = tilingOf(scene).plan; return planCaption(plan, clamp01(st.tile) * plan.T, short); }
  return '';
}
