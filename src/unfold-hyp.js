// unfold-hyp.js — Unfold for hyperbolic surfaces (doubled kaleidoscope cells and handle surfaces via unfold-handle.js). Pure: no DOM, no WebGL.
// The surfaces of the sphere come through the same doors (unfold-sph.js: a scene whose scene.hyp.own holds its own pattern).

import { axesOf, defFor, defForMirrors, defForRims, buildOrbifold } from './vendor/folding/hyperbolic/orbifolds.js';
import { tangentialPolygon, polygonVertices } from './vendor/folding/hyperbolic/kaleido.js';
import { buildDomain, tilePoints } from './vendor/folding/hyperbolic/domain.js';
import { buildMesh } from './vendor/folding/hyperbolic/mesh.js';
import { createFold } from './vendor/folding/hyperbolic/fold.js';
import { buildPlan, buildTiling, mapTiling, planCaption, rimFrame, START_S, NEEDLE } from './vendor/folding/hyperbolic/tiling.js';
import { bakePrint } from './vendor/folding/hyperbolic/print.js';
import { classColor, hexToRgb, CREASE_COLOR } from './vendor/folding/palette.js';
import { form, apply } from './vendor/folding/hyperbolic/h2.js';
import {
  handleUnfoldKey, canUnfoldHandle, buildUnfoldHandle, SHOW,
  clamp01, smooth, frameOf, PRINT_SIZE, FUNNEL_FADE, UNFOLD_WIDTHS, CREASE_GONE,
  EYE_STEPS, bakeDiscSize, initHypScene, pushBaseEdges, finalizeEyeWay, smoothEyeWay, evalEyeFrame, toKleinInPlace,
} from './unfold-handle.js';
import { mouthCorners, ontoRims } from './unfold-cell.js';
import { tubeRims } from './rim.js';
import { canUnfoldSph, buildUnfoldSph } from './unfold-sph.js';
import { canUnfoldOpen, buildUnfoldOpen } from './unfold-open.js';
import { crosscapHypUnfoldKey, canUnfoldCrosscapHyp, buildUnfoldCrosscapHyp, crosscapMixUnfoldKey, canUnfoldCrosscapMix, buildUnfoldCrosscapMix } from './unfold-crosscap-hyp.js';
import { isRadialChart, radialIndex, radialParam, radialR, radialEnds } from './radial-chart.js';
import { normChart } from './chart.js';

export { PRINT_SIZE, FUNNEL_FADE };

// ---- alternate hyperbolic chart projections (log, equi, area, soft, band, uhp) --------------------------------------
// Unfold builds its folding mesh and tiling internally in Poincaré disc coordinates (`disc`), then maps the flat
// sheet and tiling smoothly into the chosen hyperbolic chart (`n-1219-125537`). `disc` and `klein` use their native paths.
const BAND_CLIP_U = 3.2, BAND_SCALE = 2 / Math.PI, BAND_EDGE_X = BAND_CLIP_U * BAND_SCALE;
const isAltHypChart = (chart) => isRadialChart(chart) || chart === 'band' || chart === 'uhp';
const bandRimLine = (y) => {
  const n = 48, p = new Float32Array(3 * (n + 1));
  for (let i = 0; i <= n; i++) { p[3 * i] = -BAND_EDGE_X + (2 * BAND_EDGE_X * i) / n; p[3 * i + 1] = y; }
  return p;
};
const BAND_RIM_TOP = bandRimLine(1), BAND_RIM_BOT = bandRimLine(-1);

function projectDiscXY(x, y, chart, ra) {
  if (isRadialChart(chart)) {
    const rk = radialIndex(chart);
    const r = Math.hypot(x, y);
    if (!(r > 1e-12)) return [0, 0];
    const rc = Math.min(r, 0.999995);
    const rho = 2 * Math.atanh(rc);
    let rOut = radialR(rk, ra, rho);
    if (radialEnds(rk) && rOut > 1) rOut = 1;
    const s = rOut / r;
    return [x * s, y * s];
  }
  if (chart === 'band') {
    const r = Math.hypot(x, y);
    let dx = x, dy = y;
    if (r > 0.9995) { const s = 0.9995 / r; dx *= s; dy *= s; }
    const num = (1 + dx) * (1 + dx) + dy * dy;
    const den = Math.max(1e-12, (1 - dx) * (1 - dx) + dy * dy);
    const bx = Math.max(-BAND_CLIP_U, Math.min(BAND_CLIP_U, 0.5 * Math.log(num / den)));
    const by = Math.atan2(2 * dy, 1 - dx * dx - dy * dy);
    return [bx * BAND_SCALE, by * BAND_SCALE];
  }
  if (chart === 'uhp') {
    const r = Math.hypot(x, y);
    let dx = x, dy = y;
    if (r > 0.999) { const s = 0.999 / r; dx *= s; dy *= s; }
    const den = Math.max(1e-6, (1 - dx) * (1 - dx) + dy * dy);
    const u = (-2 * dy) / den;
    const v = (1 - dx * dx - dy * dy) / den;
    return [Math.max(-2.2, Math.min(2.2, u * 0.55)), Math.max(-1.0, Math.min(1.8, (v - 1) * 0.55))];
  }
  return [x, y];
}

function projectDiscArrInPlace(arr, chart, ra, blend = 1) {
  if (!arr || !(blend > 0) || !isAltHypChart(chart)) return;
  for (let i = 0; i + 1 < arr.length; i += 3) {
    const x = arr[i], y = arr[i + 1];
    const [px, py] = projectDiscXY(x, y, chart, ra);
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    arr[i] = blend >= 1 ? px : x + blend * (px - x);
    arr[i + 1] = blend >= 1 ? py : y + blend * (py - y);
  }
}

function projectDiscInto(out, chart, ra, blend = 1) {
  if (!out || !(blend > 0) || !isAltHypChart(chart)) return;
  projectDiscArrInPlace(out.pos, chart, ra, blend);
  for (const e of out.edges || []) projectDiscArrInPlace(e.out, chart, ra, blend);
  for (const c of out.creases || []) projectDiscArrInPlace(c.out, chart, ra, blend);
  for (const c of out.cones || []) projectDiscArrInPlace(c.p, chart, ra, blend);
  for (const a of out.axis || []) projectDiscArrInPlace(a, chart, ra, blend);
}

const chartParamFor = (chart) => (isRadialChart(chart) ? radialParam(chart) : 0);

/** The mesh of the tile that folds: in rings about the cell's middle, as fine as the ball it is at the start asks (vendor/folding/fan.js). */
export const DENSITY = 'fan';
/** A line of that tile takes at least this many steps to the tile's size (its area's root). */
const LINE_STEPS = 80;
/** A cusp's needle counts as begun where it is this share as wide as at the middle of the cell (the first leg: unfold.js). */
export const HORN_MOUTH = 0.35;
const CREASE_RGB = hexToRgb(CREASE_COLOR), COPY_RGB = hexToRgb('#8a8a93');
const RIM = (() => { const n = 240, p = new Float32Array(3 * (n + 1)); for (let i = 0; i <= n; i++) { const a = (2 * Math.PI * i) / n; p[3 * i] = Math.cos(a); p[3 * i + 1] = Math.sin(a); } return p; })();

// ---- the key ---------------------------------------------------------------------------------------------------------
// h:2.3.7, h:3*4, h:*2.3.7; a point at infinity (a cusp, or a mirror's corner at infinity) is the letter i, as the
// page types it: h:2.3.i, h:*2.3.i, h:2.2*i. Several mirrors: a star for each, with its corners: h:***, h:*2.2*.
// Funnels: an f for each, after the mirrors: h:fff, h:2.3f, h:2*f. Half funnels on the one mirror: a bar for each: h:*|||.
const KEY = /^h:((?:(?:\d+|i)(?:\.(?:\d+|i))*)?)((?:\*(?:(?:\d+|i)(?:\.(?:\d+|i))*)?)*)(f*)(\|*)$/;
const listOf = (s) => (s ? s.split('.').map((x) => (x === 'i' ? Infinity : Number(x))) : []);
const lettersOf = (list) => list.map((x) => (x === Infinity ? 'i' : String(x))).join('.');
function partsOf(key) {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  if (!m) return null;
  const mirrors = m[2] ? m[2].slice(1).split('*').map(listOf) : [];
  return { cones: listOf(m[1]), corners: mirrors.length === 1 ? mirrors[0] : null, mirrors, funnels: m[3].length, halves: m[4].length };
}
/**
 * Two rims and no cone point, ∗2∗2 or f∗2: on the page a tube, with the corners of each mirror where rim.js, tubeRims, has
 * them round it. Each rim of the cell lies about a line of the surface's symmetry, and which end of that line is on which
 * side of the cell is free. The ends are put where the closed sheet has the least to turn to start on that tube
 * (unfold-lead-hyp.js, sleevePlan): a quarter turn at the most. Walked the same way round, the two rims of ∗2∗2 had their
 * corners on opposite sides, and the sheet could not start on the page's tube without being wrung through itself.
 * -> for each rim, whether its line is walked from its other end; null for any other surface.
 */
function walkOnTube({ cones, mirrors, funnels, halves }) {
  const rims = [...Array.from({ length: funnels }, () => []), ...mirrors], lines = rims.map((c) => axesOf(c)[0]);
  if (cones.length || halves || rims.length !== 2 || !mirrors.some((c) => c.length) || lines.some((x) => !x)) return null;
  const tube = tubeRims({ variant: 'annulus', style: funnels ? 'funnel' : 'crown', corners: mirrors[0], corners2: mirrors[1] || [], waistR: 1, halfH: 1, body: 0 });
  const cornersOn = ({ q, p, side }, other) => {
    const at = (m) => (m > 2 ? { order: m / 2 } : null), on = [at(q), ...side.map((order) => ({ order })), at(p)];
    return mouthCorners({ sides: on.length - 1 }, other ? on.reverse() : on).corners;
  };
  let best = null;
  for (const walk of [[false, true], [false, false], [true, true], [true, false]]) {
    const t = ontoRims(...lines.map((x, i) => cornersOn(x, walk[i])), tube.find((r) => r.way > 0), tube.find((r) => r.way < 0));
    if (!t) continue;
    const wrung = Math.abs(t.up - t.low);
    if (!best || t.most < best.most - 1e-9 || (t.most < best.most + 1e-9 && wrung < best.wrung - 1e-9)) best = { walk, most: t.most, wrung };
  }
  return best && best.walk;
}
const defs = new Map();
const hypAngles = (orders) => orders.length >= 3 && orders.reduce((s, m) => s + 1 / m, 0) < orders.length - 2 - 1e-9;
const maxCornerDist = (orders) => {
  const N = tangentialPolygon(orders).normals;
  if (!orders.includes(Infinity)) return Math.max(...polygonVertices(N).map((v) => Math.acosh(Math.max(1, v[2]))));
  let far = 0;
  for (let i = 0; i < N.length; i++) if (orders[i] !== Infinity) far = Math.max(far, Math.acosh(Math.max(1, polygonVertices(N)[i][2])));
  return far;
};
function defOf(key) {
  if (defs.has(key)) return defs.get(key);
  const parts = partsOf(key);
  let def = null;
  try {
    const all = parts && { ...parts, walk: walkOnTube(parts) };
    def = !parts ? null : parts.funnels || parts.halves ? defForRims(all) : parts.mirrors.length > 1 ? defForMirrors(all) : defFor(parts);
    if (!def && parts && parts.halves > 0 && parts.mirrors.length === 1 && !parts.cones.length && !parts.funnels) {
      const cs = parts.mirrors[0];
      if (cs.every((m) => m === Infinity || (Number.isInteger(m) && m >= 2 && m <= 99))) {
        const orders = cs.slice(), open = cs.map(() => false);
        for (let i = 0; i < parts.halves; i++) { orders.push(2, 2); open.push(false, true); }
        if (hypAngles(orders) && maxCornerDist(orders) <= 2.6) {
          def = {
            id: key.slice(2),
            label: key.slice(2).replace(/\*/g, '∗').replace(/i/g, '∞'),
            surface: 'disk', shape: 'polygon',
            topology: `a punched sphere; its rim is a mirror with corners and ${parts.halves} half funnels`,
            polygon: () => ({ ...tangentialPolygon(orders), open }),
            glued: orders.map(() => 0), open, turn: 0,
            presets: [{ name: 'Seams', at: 'centre' }],
          };
        }
      }
    }
    if (!def && parts && !parts.mirrors.length && !parts.funnels && !parts.halves && parts.cones.length >= 4) {
      const orders = parts.cones;
      if (orders.every((m) => m === Infinity || (Number.isInteger(m) && m >= 2 && m <= 99)) && hypAngles(orders) && maxCornerDist(orders) <= 2.65) {
        def = {
          id: key.slice(2),
          label: key.slice(2).replace(/i/g, '∞'),
          surface: 'sphere', shape: 'pillow',
          topology: `a sphere with ${orders.length} cone points`,
          polygon: () => tangentialPolygon(orders),
          glued: orders.map(() => 1), turn: 0,
          presets: [{ name: 'Envelope', at: 'centre' }],
        };
      }
    }
  } catch { def = null; }
  defs.set(key, def);
  return def;
}
export function hypUnfoldKey(sig) {
  if (sig && sig.handles) return handleUnfoldKey(sig);
  if (sig && sig.cross) return crosscapHypUnfoldKey(sig) || crosscapMixUnfoldKey(sig);
  if (!sig || sig.bad || sig.trivial || sig.frieze || sig.rosette) return null;
  const whole = (list) => Array.isArray(list) && list.every((x) => x === Infinity || (Number.isInteger(x) && x >= 2));
  const orders = sig.orders || [], mirrors = sig.mirrors || [], funnels = sig.funnels | 0, halves = sig.halfFunnels | 0;
  if (!whole(orders) || !mirrors.every(whole) || funnels < 0 || halves < 0) return null;
  // (a funnel: an f; a half funnel, which is no corner of its mirror: a bar. A surface that is all funnel has no cell: defOf says so.)
  const key = 'h:' + lettersOf(orders) + mirrors.map((c) => '*' + lettersOf(c)).join('') + 'f'.repeat(funnels) + '|'.repeat(halves);
  return defOf(key) ? key : null;
}
// (the surfaces of the sphere, and the flat ones that run on without end, come through the same doors)
export const canUnfoldHyp = (key) => typeof key === 'string' && ((key.charCodeAt(0) === 104 && key.charCodeAt(1) === 58 && (!!defOf(key) || canUnfoldHandle(key) || canUnfoldCrosscapHyp(key) || canUnfoldCrosscapMix(key))) || canUnfoldSph(key) || canUnfoldOpen(key));

// ---- the scene -------------------------------------------------------------------------------------------------------
export function buildUnfoldHyp(key, { chart = 'disc' } = {}) {
  if (canUnfoldSph(key)) return buildUnfoldSph(key);
  if (canUnfoldOpen(key)) return buildUnfoldOpen(key);
  const viewChart = normChart(chart);
  const hypChart = viewChart === 'klein' ? 'klein' : 'disc';
  const finish = (sc) => {
    if (!sc) return null;
    sc.hyp.chart = viewChart;
    if (isAltHypChart(viewChart)) {
      sc.hyp.chartParam = chartParamFor(viewChart);
      mapUnfoldHyp(sc, 0);
      sc.hyp.flat = { center: sc.frame.center.slice(), radius: sc.frame.radius };
      sc.size = sc.frame.radius / 0.7;
    }
    return sc;
  };
  if (canUnfoldHandle(key)) return finish(buildUnfoldHandle(key, { chart: hypChart }));
  if (canUnfoldCrosscapMix(key)) return finish(buildUnfoldCrosscapMix(key, { chart: hypChart }));
  if (canUnfoldCrosscapHyp(key)) {
    const sc = buildUnfoldCrosscapHyp(key);
    if (!sc) return null;
    sc.hyp.chart = viewChart;
    return viewChart === 'klein' ? initHypScene(sc, mapUnfoldHyp) : finish(sc);
  }
  const def = canUnfoldHyp(key) ? defOf(key) : null;
  if (!def) return null;
  let O, D, mesh, fold;
  try {
    O = buildOrbifold(def);
    D = buildDomain(O, O.seedOf(def.presets[0]));
    // (its lines as fine for its size as the flat tiles' are: at the start they lie on the page's ball, however small the tile)
    mesh = buildMesh(O, D, { density: DENSITY, edgeStep: Math.min(0.02, Math.sqrt(O.area) / LINE_STEPS) });
    fold = createFold(O, D, mesh);
  } catch { return null; }
  const K = O.K, n = mesh.n;
  const seamCls = [...new Set(D.edges.filter((e) => e.kind === 'cut').map((e) => e.cls))].sort((a, b) => a - b);
  const seamOf = new Map(), x = [0, 0, 0];
  const edges = mesh.boundary.map((b) => {
    // (open: a funnel's waist. It is no seam and no mirror: the sheet runs on beyond it, and it is drawn as a thin line.)
    const k = b.X.length / 3, h = new Float64Array(k), mirror = b.kind === 'mirror', open = b.kind === 'open', seam = mirror || open ? -1 : Math.max(0, seamCls.indexOf(b.cls));
    for (let i = 0; i < k; i++) { x[0] = b.X[3 * i]; x[1] = b.X[3 * i + 1]; x[2] = b.X[3 * i + 2]; h[i] = fold.heightOf(x, b.piece[i]); }
    seamOf.set(b.edge, seam);
    return { edge: b.edge, mirror, open, waist: open, color: seam >= 0 ? hexToRgb(classColor(seam)) : null, seam, X: b.X, cells: b.piece, h, out: new Float32Array(3 * k) };
  });
  const creases = mesh.creases.map((c) => ({ X: c.X, cell: c.b, out: new Float32Array(c.X.length) }));
  const twoSided = (i) => !O.glued[(i + K.k - 1) % K.k] && !O.glued[i] && O.glued.some(Boolean);
  const cones = tilePoints(D).map((c) => {
    const piece = mesh.pieceOf(c.p);
    let cls = c.vertex;
    if (twoSided(c.vertex)) { let par = 0; for (const s of K.fold(c.p).word) if (O.glued[s]) par ^= 1; if (par) cls += K.k; }
    // (a point at infinity: the tile's point that stands for it, in the paper; its order is Infinity)
    return { q: c.p, cell: piece, h: c.ideal ? 0 : fold.heightOf(c.p, piece), order: c.order, onMirror: c.kind === 'corner', label: c.label, cls, p: [0, 0, 0], ideal: !!c.ideal };
  });
  // The cusps of a pillow, for its first leg (unfold.js, placeOnFigure): each as the closed pillow has it, which lies
  // on the root's cell. xi: the rim's point; n1, n2: the two sides of the needle (their normals, into the cell);
  // mouth: the needle's width (the sum of the two forms) where it counts as begun, HORN_MOUTH of its width at the
  // cell's middle; across: the direction of the paper from the first side to the second there.
  // tips: the same of a corner at infinity on a mirror, a needle with one side glued, or none (a plate of mirrors too,
  // which is the cell itself: unfold-lead-hyp.js, mirrorsStart).
  const cusps = [], tips = [];
  if (K.cusped) {
    const R = mesh.pieces[mesh.root].M;
    for (let i = 0; i < K.k; i++) {
      const f = O.features[i];
      if (!f || !f.ideal) continue;
      const xr = apply(R, K.xi[i]), xi = [xr[0] / xr[2], xr[1] / xr[2], 1], n1 = apply(R, K.normals[(i + K.k - 1) % K.k]), n2 = apply(R, K.normals[i]), mid = apply(R, [0, 0, 1]);
      // (across: at right angles to the way to the rim's point, on the side where the second side's form falls)
      const ax = -xi[1], ay = xi[0], side = ax * n2[0] + ay * n2[1] < 0 ? 1 : -1;
      (f.kind === 'cone' ? cusps : tips).push({ cls: i, xi, n1, n2, mouth: HORN_MOUTH * (form(mid, n1) + form(mid, n2)), across: [side * ax, side * ay] });
    }
  }
  let print = null;
  try {
    // (a tile with collars: its print's square holds them too)
    print = bakePrint(O, D, { size: bakeDiscSize(D), hold: mesh.fade ? mesh.uv : null });
  } catch { print = null; }
  const scene = {
    id: key,
    group: { id: key, fold: O.kaleidoscope ? 'disc' : 'hinge', shape: def.shape || '' },
    domain: D, fold: { still: fold.still, stops: fold.stops, duration: fold.still ? 0 : fold.duration },
    M: { tri: mesh.tri, xy: mesh.uv, cell: mesh.piece, fade: mesh.fade || null }, n, size: 1, print, printU: print, anchor: null, seamOf,
    pos: new Float32Array(3 * n), edges, creases, cuts: [], cutsFlat: [], cones,
    stops: fold.stops || [], duration: fold.still ? 0 : fold.duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
    // (a funnel: beyond its waist the sheet runs on in a collar and pales, vertex by vertex: mesh.js COLLAR; the
    // renderer's fade of mode 3, as far as the page's own figures pale: gl3.js)
    fade: mesh.fade ? { mode: 3, p: [0, 0, 0], q: [0, 0, 0], k: [0, 1, FUNNEL_FADE] } : null,
    hyp: { chart: viewChart, chartParam: chartParamFor(viewChart), O, D, mesh, fold, def, flat: null, cusps, tips, funnels: O.opened },
  };
  return initHypScene(scene, mapUnfoldHyp);
}

export function mapUnfoldHyp(scene, t) {
  const viewChart = scene.hyp.chart || 'disc';
  const alt = isAltHypChart(viewChart);
  const ra = Number.isFinite(scene.hyp.chartParam) ? scene.hyp.chartParam : chartParamFor(viewChart);
  if (scene.hyp.map) {
    const out = scene.hyp.map(scene, t);
    if (scene.hyp.crosscap && viewChart === 'klein') {
      toKleinInPlace(out.pos);
      for (const e of out.edges) toKleinInPlace(e.out);
      for (const c of out.creases) toKleinInPlace(c.out);
      for (const c of out.cones) toKleinInPlace(c.p);
      for (const a of out.axis) toKleinInPlace(a);
      out.frame = frameOf(out.pos, out.n, out.size);
    } else if (alt) {
      projectDiscInto(out, viewChart, ra, 1 - clamp01(t));
      out.frame = frameOf(out.pos, out.n, out.size);
    }
    return out;
  }
  t = clamp01(t);
  const { fold } = scene.hyp, { pos, n } = scene, x = [0, 0, 0];
  fold.fill(t, pos);
  const pose = fold.poser(t);
  let bad = 0;
  const put = (X, i, piece, h, out, o) => {
    x[0] = X[3 * i]; x[1] = X[3 * i + 1]; x[2] = X[3 * i + 2];
    pose(x, piece, h, out, o);
    if (!Number.isFinite(out[o] + out[o + 1] + out[o + 2])) { bad++; out[o] = out[o + 1] = out[o + 2] = 0; }
  };
  for (const e of scene.edges) for (let i = 0, k = e.h.length; i < k; i++) put(e.X, i, e.cells[i], e.h[i], e.out, 3 * i);
  for (const c of scene.creases) for (let i = 0, k = c.X.length / 3; i < k; i++) put(c.X, i, c.cell, 0, c.out, 3 * i);
  for (const c of scene.cones) { pose(c.q, c.cell, c.h, c.p, 0); if (!Number.isFinite(c.p[0] + c.p[1] + c.p[2])) { bad++; c.p[0] = c.p[1] = c.p[2] = 0; } }
  if (viewChart === 'klein') {
    toKleinInPlace(pos);
    for (const e of scene.edges) toKleinInPlace(e.out);
    for (const c of scene.creases) toKleinInPlace(c.out);
    for (const c of scene.cones) toKleinInPlace(c.p);
  } else if (alt) {
    projectDiscInto(scene, viewChart, ra, 1 - t);
  }
  for (let k = 0; k < 3 * n; k++) if (!Number.isFinite(pos[k])) { bad++; pos[k] = 0; }
  scene.frame = frameOf(pos, n, scene.size);
  scene.axis = [];
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

// ---- the pattern -----------------------------------------------------------------------------------------------------
export function tilingOfHyp(scene) {
  if (scene.tiling) return scene.tiling;
  if (scene.hyp.own) return scene.hyp.own.tilingOf(scene);
  const { O, D, mesh, flat } = scene.hyp, viewChart = scene.hyp.chart || 'disc';
  const chart = viewChart === 'klein' ? 'klein' : 'disc';
  const limits = scene.hyp.limits || {};
  const plan = buildPlan(O, D, { ...limits, chart });
  // Closed and closed-core cusped book/handle tilings use limits.grow (out to SHOW in the Poincaré disc) so
  // buildPlan leaves plan.fill null; supply the matching endpoint rim band so every closed hyperbolic unfolding
  // finishes as a smooth full disc at unf = 1 without deforming before the endpoint.
  if (!plan.fill && typeof limits.grow === 'function' && !(D.O && D.O.opened) && limits.fill !== false && plan.layers >= 2) {
    const rimPic = chart === 'klein' ? (2 * SHOW) / (1 + SHOW * SHOW) : SHOW;
    const inner = D.cusped ? rimPic - 1.1 * NEEDLE : rimPic - 0.015;
    if (inner > 0.6) plan.fill = { inner };
  }
  const T = buildTiling(O, D, plan, { tileMesh: mesh, tileDisc: [flat.center[0], flat.center[1], flat.radius], meshOf: scene.hyp.meshOf, chart });
  T.radius = flat.radius;
  T.copies = plan.copies; T.layers = plan.layers;
  T.viewChart = viewChart;
  scene.tiling = T;
  return T;
}

export function mapTilingHyp(scene, u) {
  if (scene.hyp.own) return scene.hyp.own.mapTiling(scene, u);
  const T = tilingOfHyp(scene);
  if (scene.t !== 0) mapUnfoldHyp(scene, 0);
  mapTiling(T, clamp01(u));
  const viewChart = scene.hyp.chart || 'disc';
  if (isAltHypChart(viewChart)) {
    const ra = Number.isFinite(scene.hyp.chartParam) ? scene.hyp.chartParam : chartParamFor(viewChart);
    projectDiscArrInPlace(T.pos, viewChart, ra, 1);
    for (const L of T.outlines || []) if (L.shown && L.out) projectDiscArrInPlace(L.out, viewChart, ra, 1);
    T.frame = frameOf(T.pos, T.pos.length / 3, T.radius || 1);
  }
  return T;
}

/** A cusped tile's outer copy outlines fade smoothly to invisible toward the rim (disc radii). */
const CUSP_EDGE_FADE = Object.freeze([0.85, 0.96]);

export function tilingLinesHyp(scene, u, k = 1, look = {}) {
  if (scene.hyp.own) return scene.hyp.own.tilingLines(scene, u, k, look);
  const T = tilingOfHyp(scene), lines = [], thin = Math.max(k, 0.85), ink = look.ink || [0.1, 0.1, 0.12];
  const seamColour = (e) => (look.seams && e.seam >= 0 ? look.seams[e.seam % look.seams.length] : e.color);
  const fr = T.frame, viewChart = scene.hyp.chart || 'disc';
  const rim = fr ? smooth((1.1 * fr.radius - (1 + Math.hypot(fr.center[0], fr.center[1]))) / 0.08 + 1) : 0;
  if (viewChart === 'band') {
    lines.push({ points: BAND_RIM_TOP, color: look.rim || look.copy || COPY_RGB, width: UNFOLD_WIDTHS.rim * thin, alpha: 0.85, xray: 0 });
    lines.push({ points: BAND_RIM_BOT, color: look.rim || look.copy || COPY_RGB, width: UNFOLD_WIDTHS.rim * thin, alpha: 0.85, xray: 0 });
  } else if (viewChart !== 'uhp' && rim > 0.004) {
    lines.push({ points: RIM, color: look.rim || look.copy || COPY_RGB, width: UNFOLD_WIDTHS.rim * thin, alpha: 0.8 * rim, xray: 0 });
  }
  const ca = scene.fold.still ? 0 : 1 - smooth(u / CREASE_GONE);
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: UNFOLD_WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  const byEdge = new Map(scene.edges.map((e) => [e.edge, e])), edgeFade = T.D && T.D.cusped ? CUSP_EDGE_FADE : null;
  for (const L of T.outlines) {
    if (!L.shown || L.kind === 'mirror') continue;
    // (a copy's waist: a thin line, as the tile's own)
    const first = L.moving && L.first && L.kind !== 'open';
    if (!first && L.alpha <= 0.004) continue;
    const e = byEdge.get(L.edge);
    lines.push({ points: L.out, color: first && e ? seamColour(e) : look.copy || COPY_RGB, width: (first ? UNFOLD_WIDTHS.copyMoving : UNFOLD_WIDTHS.copy) * thin, alpha: first ? 1 : L.alpha, xray: L.under ? 0 : 0.25, ...(edgeFade && !first ? { fade: edgeFade } : {}) });
  }
  // (a tile that does not reach the rim has its mirrors out to the rim, tiling.js OUTLINE_FAINT: the small ones are thinner
  // there, so that the rim is a net of them and no band of their colour)
  const thinOf = T.whole ? (a) => 0.3 + 0.7 * a : (a) => 0.5 + 0.5 * a;
  for (const L of T.outlines) if (L.shown && L.kind === 'mirror' && L.alpha > 0.004) lines.push({ points: L.out, color: look.mirror || ink, width: UNFOLD_WIDTHS.copyMirror * thin * thinOf(L.alpha), alpha: L.alpha, xray: L.under ? 0 : 0.3, ...(edgeFade && !L.moving ? { fade: edgeFade } : {}) });
  pushBaseEdges(lines, scene, k, look, seamColour);
  return lines;
}

export function wordsAtHyp(scene, st) {
  if (scene && scene.hyp.own) return scene.hyp.own.wordsAt(scene, st);
  if (!scene || !st || st.t > 0) return '';
  if (st.tile > 1e-4 && st.tile < 1) {
    const plan = tilingOfHyp(scene).plan;
    if (plan.fill || st.tile < 1 - 1e-4) return planCaption(plan, st.tile * plan.T);
  }
  return '';
}

// ---- the eye over the pattern ----------------------------------------------------------------------------------------
export function patternDisc(T, u) {
  const plan = T.plan, copies = plan.copies, discs = T.discs, tau = clamp01(u) * plan.T, K = copies.length;
  const S = new Float32Array(K);
  for (let k = 0; k < K; k++) {
    const c = copies[k];
    let s = 1;
    if (k > 0) {
      if (tau <= c.t0) s = 0;
      else if (tau < c.t1) { s = smooth((tau - c.t0) / (c.t1 - c.t0)); if (!(s > START_S)) s = 0; }
    }
    S[k] = s;
  }
  // (a tile that reaches the rim: tiling.js, rimFrame)
  if (T.D && T.D.cusped) { const f = rimFrame(discs[0], S); return [f[0], f[1], f[2]]; }
  const isKlein = !!(plan && plan.chart === 'klein');
  const reach = (k, cx, cy) => { const d = discs[k], r = Math.hypot(d[0] - cx, d[1] - cy) + d[2]; return isKlein ? Math.min(r, Math.hypot(cx, cy) + 1) : r; };
  const most = (cx, cy) => {
    let m = 0;
    for (let k = 0; k < K; k++) {
      const s = S[k];
      if (!(s > 0)) continue;
      const c = copies[k], own = reach(k, cx, cy);
      m = Math.max(m, c.parent < 0 || s >= 1 ? own : (1 - s) * reach(c.parent, cx, cy) + s * own);
    }
    return m;
  };
  const ext = most(0, 0), e0 = reach(0, 0, 0), q = e0 < 1 ? clamp01((ext - e0) / (1 - e0)) : 1;
  const cx = discs[0][0] * (1 - q), cy = discs[0][1] * (1 - q);
  return [cx, cy, most(cx, cy)];
}

const eyes = new WeakMap();
export function eyeOverPatternHyp(scene, place, pad, frameIn) {
  const k = Math.max(1, pad), was = eyes.get(place);
  if (was && was.k === k && was.scene === scene) return was;
  const T = tilingOfHyp(scene), viewChart = scene.hyp.chart || 'disc';
  const ra = Number.isFinite(scene.hyp.chartParam) ? scene.hyp.chartParam : chartParamFor(viewChart);
  if (scene.t !== 0) mapUnfoldHyp(scene, 0);
  const F0 = frameIn(place, scene.pos, scene.n, k);
  const ring = (d, m = 48) => { const p = new Float32Array(3 * m); for (let i = 0; i < m; i++) { const a = (2 * Math.PI * i) / m; p[3 * i] = d[0] + d[2] * Math.cos(a); p[3 * i + 1] = d[1] + d[2] * Math.sin(a); } if (isAltHypChart(viewChart)) projectDiscArrInPlace(p, viewChart, ra, 1); return p; };
  const last = viewChart === 'band' ? new Float32Array([-BAND_EDGE_X, -1, 0, BAND_EDGE_X, -1, 0, BAND_EDGE_X, 1, 0, -BAND_EDGE_X, 1, 0]) : ring(patternDisc(T, 1)), F1 = frameIn(place, last, last.length / 3, k);
  const eye = { scene, k, F0: null, dc: null, dr: 0, rho: 1, g: new Float32Array(EYE_STEPS + 1) };
  const { dr, rho, lg } = finalizeEyeWay(eye, F0, F1);
  eyes.set(place, eye);
  if (!(dr > 1e-9 * F0.r)) return eye;
  const { dc, g } = eye;
  const holds = (x, d) => {
    const cx = F0.c[0] + x * dc[0], cy = F0.c[1] + x * dc[1], cz = F0.c[2] + x * dc[2], r = F0.r + x * dr;
    return Math.hypot(Math.hypot(d[0] - cx, d[1] - cy) + d[2], cz) <= r * (1 + 1e-9);
  };
  const need = new Float64Array(EYE_STEPS + 1);
  for (let i = 0; i <= EYE_STEPS; i++) {
    const d = patternDisc(T, i / EYE_STEPS);
    let x = 0;
    if (!holds(0, d)) {
      if (!holds(1, d)) x = 1;
      else { let lo = 0, hi = 1; for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (holds(mid, d)) hi = mid; else lo = mid; } x = hi; }
    }
    need[i] = x;
  }
  const x0 = need[0], x1 = need[EYE_STEPS];
  for (let i = 1; i <= EYE_STEPS; i++) {
    const x = x1 - x0 > 1e-9 ? Math.max(0, need[i] - (x0 * (x1 - need[i])) / (x1 - x0)) : 0;
    g[i] = Math.max(g[i - 1], Math.log(1 + Math.min(1, x) * (rho - 1)) / lg);
  }
  return smoothEyeWay(eye);
}

export const frameOverPatternHyp = (scene, place, pad, u, frameIn) => (
  scene.hyp.own ? scene.hyp.own.frameOverPattern(scene, place, pad, u, frameIn) : evalEyeFrame(eyeOverPatternHyp(scene, place, pad, frameIn), place, u)
);
