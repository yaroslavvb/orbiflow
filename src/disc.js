// disc.js — the pattern pane: the chainmail in the Poincare disc (or, for 2222, in the plane), on a 2D canvas.
//
//   const D = createDisc(canvas, { onTap(point), onPan(from, to, batch, anew), onPanEnd(), onReset(), onMotion() });
//   D.wheel(ev)  D.pointer(ev)  D.step(now)   a drag, a swipe, a fling: taken in, then made a frame at a time
//                                             (onMotion says that there is something to make: ask for a frame)
//   D.draw({ kind, scene, collar, weave, levelGap, colors, sel: { cones: Set(f), cuts: Set(c) }, preview, names, ink, dark })
//   D.radius()   the distance from the centre out to which a scene is wanted
//   D.toPoint(x, y)  the picture's point under a css pixel (null outside the disc)
//
// The disc: a point p of the hyperboloid is drawn at its Poincare point; the plane (2222): model units scaled.
// Collars are drawn tier by tier (the last cone point lowest), each a dark-edged ribbon as wide as the pattern is
// large there. `collar` holds, for every feature, its rim (the chainmail) or the strands of another print (prints.js:
// ribbons, lines, filled shapes); `weave`, bands along lines, lies under them. (Until Wed 2 Dec 2026 the cuts could
// be drawn as dark belts on top, a tick box: he asked for it to go.)

import { apply, mdot } from './hyp.js';
import { chartGeom, scaleAt as chartScaleAt, project, unproject, viewRadius, cornerRadius, sightOf } from './chart.js';
import { SPHERE_CHARTS, normSphereChart, sphereChartGeom, projectSphere, unprojectSphere, sphereScaleAt } from './sphere-chart.js';
import { projectSphereCompat, scaleSphereCompat } from './sphere-draw.js';
import { EUCLID_CHARTS, normEuclidChart, defaultRiemannView, clampLpPanY, euclidChartGeom, projectEuclid, unprojectEuclid, euclidScaleAt, euclidViewRadius } from './euclid-chart.js';
import { flatFit, ringOuterPx } from './euclidean.js';
import { createEuclidDrawer } from './euclid-draw.js';
import { createChainGL } from './chain-gl.js';
import { createDomainGLPass } from './domain-gl.js';
import { isRingOrder, mirrorInk } from './marks.js';
import { subdivideE2 } from './smooth.js';
import { psuMaxTravel, eMaxTravelPx } from './vendor/motion/motion-60hz.js';
import { attachPatternGestures } from './pattern-gestures.js';
import { setUhpViewport, setUhpCollarForTiles } from './pattern.js';
import { flag } from './flags.js';
import { createSpherePainter } from './disc-paint-sphere.js';
import { createDiscPaint2D, computeMarkStatsFromArgs, COMMA_ROUND_PX, roundKeep, roundOutline, BAND_MIN } from './disc-paint-2d.js';
import { isOutlineOnlyCollar } from './prints.js';

export { COMMA_ROUND_PX, roundKeep, roundOutline };

const TAU = 2 * Math.PI;

export const PAT_TIER_FACTORS = [1.0, 0.85, 0.74];
export const PAT_MAX_SIDE = 1200;
export const PAT_PX_PER_CSS_MIN = 1.1;
/**
 * The pixels to the CSS pixel that a moving picture painted on a canvas is painted at, by its tier i. Its longer side
 * is PAT_MAX_SIDE at most, and it never falls under PAT_PX_PER_CSS_MIN. (The floor goes before the cap since the
 * picture has the whole of a wide window, his notes of Fri 11 Dec 2026, 16:38 and 18:24: at 1376 CSS px on the iPad
 * and 1705 on the laptop the cap alone would be 0.87 and 0.70. It was 1.30 and 1.50 at the picture's old sizes there.)
 */
export function patDprOf(i, dpr, W, H) {
  const d = Math.max(0.25, dpr || 1);
  const side = Math.max(1, W || 1, H || 1);
  const baseDpr = Math.min(d, Math.max(PAT_MAX_SIDE / side, PAT_PX_PER_CSS_MIN));
  const floorDpr = Math.min(baseDpr, PAT_PX_PER_CSS_MIN);
  const f = PAT_TIER_FACTORS[Math.max(0, Math.min(PAT_TIER_FACTORS.length - 1, i | 0))];
  return Math.max(floorDpr, baseDpr * f);
}

const NONE = Object.freeze([]);

export function createDisc(canvas, { onTap = () => {}, onPan = () => {}, onPanEnd = () => {}, onReset = () => {}, onMotion = () => {}, onTurn = () => {}, onZoom = () => {}, isWheelZoomKey = () => false, isPainting = () => false, onPaintStart = () => {}, onPaintMove = () => {}, onPaintEnd = () => {} } = {}) {
  const clampPatZoom = (z) => (Number.isFinite(z) && z > 0 ? Math.max(0.35, Math.min(D.kind === 'H' ? 32.0 : 8.0, z)) : 1);
  const collarWmax = (poly) => (poly.wmax || 11) * Math.max(1, D.zoom);
  const baseCtx = canvas.getContext('2d');
  let ctx = baseCtx;
  const patPools = PAT_TIER_FACTORS.map(() => {
    const c = document.createElement('canvas');
    return { canvas: c, ctx: c.getContext('2d') };
  });
  let pat2d = patPools[0].canvas;
  let pat2dCtx = patPools[0].ctx;
  let lastPatScale = 1.0;
  let c2RimKey = '';
  canvas.addEventListener('contextrestored', () => { c2RimKey = ''; });
  let lastUsedRimOnly = false;
  let lastRenderPath = '2d';
  let lastUnblurredMarks = false;
  let lastLod = 0;
  let lastDrsTier = 0;
  let lastCoarseCollar = false;
  let prevDrawZoom = 0;
  let prevDrawKind = '';
  let prevDrawChart = '';
  let prevDrawModel = null;
  let prevDrawAt = 0;
  const chainGL = createChainGL(canvas);
  let domainGLPass = null;
  let customDomainGL = false;
  let lastDomainOpts = null;
  let lastDomainInfo = null;
  const ensureDomainGLPass = () => {
    if (!domainGLPass && !customDomainGL && chainGL && chainGL.isReady()) {
      domainGLPass = createDomainGLPass(chainGL.getGL(), chainGL.getEmptyVao(), chainGL);
    }
    return domainGLPass;
  };
  const canUseChainGL = (collar) => {
    if (!collar || !collar.length) return false;
    for (let i = 0; i < collar.length; i++) {
      const got = collar[i];
      if (!got || !got.strands) continue;
      for (let j = 0; j < got.length; j++) {
        const s = got[j];
        if (!s) continue;
        const look = s.look || 'mail';
        if (s.level !== undefined) {
          if (look !== 'plain' && look !== 'mail') return false;
        } else if (look !== 'plain' && look !== 'fill' && look !== 'edge' && look !== 'mail') {
          return false;
        }
      }
    }
    return true;
  };
  const buildDomOpts = (o, base) => ({
    ...base,
    collar: o.collar || NONE,
    weave: o.weave || null,
    woven: !!o.woven,
    commas: o.commas || null,
    scene: o.scene || null,
    domain: o.domain || o.fluidDomain || null,
    print: o.print || o.look || null,
    printKind: o.print || o.look || null,
    model: o.model || null,
    theta: o.theta || null,
    marks: o.marks !== false,
    over: !!o.over,
    fluid: !!o.fluid,
    sel: o.sel || null,
    preview: o.preview || null,
    names: o.names || null,
    cutInk: o.cutInk || null,
    st: o.st || (o.model && o.model.st) || null,
    canonicalRenderOpts: o.canonicalRenderOpts || null,
  });
  const resetBaseCtx = () => {
    baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    baseCtx.clearRect(0, 0, W, H);
  };
  const syncChainGLSize = () => {
    const wPx = Math.max(2, Math.round(W * dpr)), hPx = Math.max(2, Math.round(H * dpr));
    if (chainGL && chainGL.canvas && (chainGL.canvas.width !== wPx || chainGL.canvas.height !== hPx)) {
      chainGL.canvas.width = wPx;
      chainGL.canvas.height = hPx;
    }
    return [wPx, hPx];
  };
  const themePalette = (o) => {
    const dark = !!o.dark;
    return {
      dark,
      ground: dark ? '#172220' : '#f3faf8',
      ink: o.ink || (dark ? '#e8e8ee' : '#22222a'),
      edge: dark ? '#0c1211' : '#1d1d24',
    };
  };
  const prep2DPool = (lod, drsTier) => {
    const patTier = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : (lod >= 0.65 ? 2 : lod >= 0.25 ? 1 : 0);
    const pool = patPools[patTier];
    const patScale = patDprOf(patTier, dpr, W, H) / Math.max(0.25, dpr || 1);
    pat2d = pool.canvas;
    pat2dCtx = pool.ctx;
    pat2dCtx.setTransform(pat2d.width / W, 0, 0, pat2d.height / H, 0, 0);
    pat2dCtx.clearRect(0, 0, W, H);
    return patScale;
  };
  const uhpCollarInfoCache = new WeakMap();
  const D = { canvas, kind: 'H', chart: 'disc', sphereChart: 'globe', peircePan: [0, 0], euclidChart: 'plane', euclidSubtype: 'wallpaper', riemannView: defaultRiemannView('wallpaper'), lpPanY: 0, uhpAngle: 0, scaleE: 1, zoom: 1, cover: 0, whole: 0, cellScale: 1 };
  const spherePainter = createSpherePainter();
  const painter2D = createDiscPaint2D();
  const drawEuclidProjected = createEuclidDrawer();
  let W = 2, H = 2, dpr = 1, cx = 1, cy = 1, RpxBase = 1, Rpx = 1;
  let rectLeft = 0, rectTop = 0, sizeDirty = true, rectDirty = true;
  /**
   * A flat pattern's pixels to the plane's unit: 2.35 units in the disc's radius (so 2.5 to the nearer edge of the
   * picture), as on the pane of Two features, two handles, scaled by D.cellScale (<= 1) for high-order wallpapers
   * whose translation torus is wider than 2222's (area 4) so starting feature size & fluid sharpness match 2222.
   * A rosette is fitted the other way, by what the page sets (euclidean.js, flatFit). The plain plane by its corners
   * (D.cover > 0): they stand D.cover units from the picture's middle, whatever its shape, so that all of the
   * picture lies in the plane the page holds for it. A rosette kept by its point by its nearer side (D.whole > 0),
   * which stands D.whole units from the middle: all of the rosette is in the picture (his note of Mon 7 Dec 2026,
   * 21:30).
   */
    const scaleEOf = () => flatFit(W, H, { whole: D.whole, cover: D.cover, cellScale: D.cellScale, disc: RpxBase }) * D.zoom;
  const bumpLayout = () => {
    if (W > 2 && H > 2) D.scaleE = scaleEOf();
    drawG = null;
    c2RimKey = '';
  };
  const setFit = (key) => (r) => {
    const v = Number.isFinite(r) && r > 0 ? r : 0;
    if (v === D[key]) return;
    D[key] = v;
    bumpLayout();
  };
  /** Fit the plane by the picture's corners (r units from the middle to a corner at zoom 1), or as every flat pattern is (0). */
  D.setCover = setFit('cover');
  /** Fit the plane by the picture's nearer side (r units from the middle to it at zoom 1): it goes before the corners' fit. 0: not so. */
  D.setWhole = setFit('whole');
  /** Normalize Euclidean wallpaper display scale relative to 2222 (1 = unscaled, < 1 = zoomed out for wider tori like *632). */
  D.setCellScale = (s) => {
    const v = Number.isFinite(s) && s > 0 ? Math.min(1, Math.max(0.25, s)) : 1;
    if (Math.abs(v - D.cellScale) < 1e-9) return;
    D.cellScale = v;
    bumpLayout();
  };
  /** The picture's half-width and half-height in a flat pattern's own measure, as it now stands. */
  D.halfE = () => { ensureSize(); return [W / (2 * D.scaleE), H / (2 * D.scaleE)]; };
  // The chart of the hyperbolic plane (the disc, the half-plane, Klein's disc) and the half-plane's turn belong to a
  // hyperbolic picture alone. D.chart keeps the choice while a flat or a round surface is up, for the next hyperbolic
  // one; the drawing of the flat one was handed it all the same, and after a surface that stood in the half-plane a
  // flat pattern in motion was not drawn at all (his notes of Mon 7 Dec 2026, 09:39 and 09:40, on the torus after
  // `ff`: "I just opened the O animation, and the screen is rendered as black", "when I pressed play, everything
  // disappeared"). So whatever is not hyperbolic is drawn as if the choice were the disc, which it was when this
  // was written and tested.
  const hypChart = () => (D.kind === 'H' ? D.chart : 'disc');
  const hypAngle = () => (D.kind === 'H' ? D.uhpAngle : 0);
  const geom = () => chartGeom(hypChart(), W, H, hypAngle(), D.zoom);
  const isSphereChartName = (c) => c === 'projdisc' || c === 'lambert' || SPHERE_CHARTS.includes(c);
  const sphereGeom = () => {
    const G = sphereChartGeom(D.sphereChart, W, H, D.peircePan, D.zoom);
    if (G.chartId === 0 && (D.sphereChart === 'projdisc' || D.sphereChart === 'lambert')) {
      return {
        ...G,
        chart: D.sphereChart,
        chartId: D.sphereChart === 'projdisc' ? 3 : 4,
        originScale: G.Rpx * 0.5,
        rVis: 1,
        zCut: D.sphereChart === 'projdisc' ? 0 : -0.995,
      };
    }
    return G;
  };
  D.sphereGeom = () => { ensureSize(); return sphereGeom(); };
  /** The hyperbolic chart as it stands, for chart.js's projectInto (the Clocks print carries thousands of points a frame by it). */
  D.hypGeom = () => { ensureSize(); return geom(); };
  D.setPeircePan = (pan) => { D.peircePan = Array.isArray(pan) && pan.length >= 2 ? [pan[0] || 0, pan[1] || 0] : [0, 0]; };
  // The pane supplies both values on every draw, including while panning.
  function setEuclidChart(chart, subtype = D.euclidSubtype) {
    const next = normEuclidChart(chart, subtype);
    if (next !== D.euclidChart || subtype !== D.euclidSubtype) c2RimKey = '';
    D.euclidSubtype = subtype;
    D.euclidChart = next;
    drawG = null;
  }
  D.setEuclidSubtype = (sub) => setEuclidChart(D.euclidChart, sub === 'rosette' || sub === 'frieze' ? sub : 'wallpaper');
  D.setRiemannView = (R) => { if (Array.isArray(R) && R.length === 9) D.riemannView = R.slice(); };
  D.setLpPanY = (y) => { D.lpPanY = clampLpPanY(y); };
  D.euclidGeom = () => {
    ensureSize();
    return euclidChartGeom(D.euclidChart, W, H, {
      subtype: D.euclidSubtype,
      zoom: D.zoom,
      scaleE: D.scaleE,
      cellScale: D.cellScale,
      riemannView: D.riemannView,
      lpPanY: D.lpPanY,
    });
  };
  function syncUhpViewport(G0 = null) {
    if (hypChart() === 'uhp' && W > 2 && H > 2) {
      const G = G0 || geom();
      setUhpViewport({
        W: G.W, H: G.H, cx: G.cx, y0: G.y0, S: G.S, cosA: G.cosA, sinA: G.sinA,
        xMin: -G.cx / G.S, xMax: (G.W - G.cx) / G.S, yMin: Math.max(0, (G.y0 - G.H) / G.S), yMax: G.y0 / G.S,
      });
    } else {
      setUhpViewport(null);
    }
  }
  D.setZoom = (z) => {
    const nz = clampPatZoom(z);
    if (Math.abs(nz - D.zoom) < 1e-9) return D.zoom;
    D.zoom = nz;
    if (W > 2 && H > 2) Rpx = RpxBase * D.zoom;
    bumpLayout();
    syncUhpViewport();
    return D.zoom;
  };
  D.setChart = (chart, uhpAngle = 0) => {
    if (isSphereChartName(chart)) {
      D.sphereChart = chart;
      return;
    }
    if (EUCLID_CHARTS.includes(chart)) {
      setEuclidChart(chart);
      return;
    }
    D.chart = chart === 'uhp' || chart === 'klein' ? chart : 'disc';
    D.uhpAngle = Number.isFinite(uhpAngle) ? uhpAngle : 0;
    drawG = null;
    syncUhpViewport();
  };
  function syncRect() {
    const r = canvas.getBoundingClientRect();
    rectLeft = r.left; rectTop = r.top;
    rectDirty = false;
    if (sizeDirty || Math.abs(r.width - W) > 0.25 || Math.abs(r.height - H) > 0.25) {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      W = r.width; H = r.height; cx = W / 2; cy = H / 2;
      RpxBase = Math.max(10, (0.94 * Math.min(W, H)) / 2);
      Rpx = RpxBase * D.zoom;
      for (let i = 0; i < patPools.length; i++) {
        const pd = patDprOf(i, dpr, W, H);
        const bw = Math.max(2, Math.round(W * pd));
        const bh = Math.max(2, Math.round(H * pd));
        if (patPools[i].canvas.width !== bw || patPools[i].canvas.height !== bh) {
          patPools[i].canvas.width = bw;
          patPools[i].canvas.height = bh;
        }
      }
      if (chainGL && chainGL.prepare2DTargets) chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, w, h, dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));
      if (chainGL && chainGL.prewarmAll) chainGL.prewarmAll(w, h, dpr);
      ensureDomainGLPass();
      // (the disc is as large as on the pane of Two features, two handles, which lies under this canvas: 0.94 of the half)
      D.scaleE = scaleEOf();
      c2RimKey = '';
      drawG = null;
      sizeDirty = false;
      syncUhpViewport();
    }
  }
  function ensureSize() {
    if (sizeDirty || W <= 2 || H <= 2) syncRect();
  }
  function getRect() {
    if (rectDirty || sizeDirty || W <= 2 || H <= 2) syncRect();
    return { left: rectLeft, top: rectTop, width: W, height: H };
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { sizeDirty = true; rectDirty = true; }).observe(canvas);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => { sizeDirty = true; rectDirty = true; }, { passive: true });
    window.addEventListener('scroll', () => { rectDirty = true; }, { passive: true });
  }
  D.resize = () => { sizeDirty = true; rectDirty = true; syncRect(); };
  D.invalidateSize = () => { sizeDirty = true; rectDirty = true; };
  D.rect = getRect;
  /** The canvas may have moved on the page (the page says so when what stands above it changed its size): its place is read anew at its next use. */
  D.invalidateRect = () => { rectDirty = true; };
  /** How far out a scene is needed: to where a collar is about a pixel and a half across (the chart), or to the canvas's corners (the plane). */
  D.radius = () => {
    ensureSize();
    if (D.kind === 'H') return viewRadius(geom());
    if (D.kind === 'S' || D.kind === 'B') return 2;
    if (D.kind === 'E' && D.euclidChart !== 'plane') return euclidViewRadius(D.euclidGeom());
    return Math.hypot(W, H) / (2 * D.scaleE) + 0.5;
  };
  /** How far the canvas's farthest corner lies from the middle of the hyperbolic plane's picture, Infinity where that does not go so far. */
  D.cornerAt = () => { ensureSize(); return D.kind === 'H' ? cornerRadius(geom()) : Infinity; };
  D.toPoint = (x, y) => {
    ensureSize();
    if (D.kind === 'B') return null;
    if (D.kind === 'H') return unproject(geom(), x, y);
    if (D.kind === 'S') {
      const Gs = sphereGeom();
      if (Gs.chartId === 3 || Gs.chartId === 4) {
        const u = (x - Gs.cx) / Gs.Rpx, v = -(y - Gs.cy) / Gs.Rpx, r2 = u * u + v * v;
        if (r2 > 1) return null;
        if (Gs.chartId === 3) {
          const inv = 1 / (1 + r2);
          return { z: [u, v], p: [2 * u * inv, 2 * v * inv, (1 - r2) * inv] };
        }
        const s = 2 * Math.sqrt(Math.max(0, 1 - r2));
        return { z: [u, v], p: [s * u, s * v, 1 - 2 * r2] };
      }
      return unprojectSphere(Gs, x, y);
    }
    if (D.kind === 'E' && D.euclidChart !== 'plane') return unprojectEuclid(D.euclidGeom(), x, y);
    const u = (x - cx) / D.scaleE, v = -(y - cy) / D.scaleE;
    return { z: [u, v], p: [u, v, 1] };
  };
  /**
   * Where a point of the picture is drawn, in css pixels of the canvas: [x, y]. Null where the chart does not show
   * it (the far side of a globe). The other way round from toPoint. (tc-over.js draws a generator over the picture.)
   */
  D.toScreen = (p) => {
    ensureSize();
    if (D.kind === 'B' || !p) return null;
    let out;
    if (D.kind === 'H') out = project(geom(), p);
    else if (D.kind === 'S') {
      if ((D.sphereChart === 'globe' || D.sphereChart === 'projdisc') && p[2] < 0) return null;
      const Gs = sphereGeom();
      out = (Gs.chartId === 3 || Gs.chartId === 4) ? projectSphereCompat(Gs, p, [0, 0, 0]) : projectSphere(Gs, p);
    }
    else if (D.kind === 'E' && D.euclidChart !== 'plane') out = projectEuclid(D.euclidGeom(), p);
    else out = [cx + p[0] * D.scaleE, cy - p[1] * D.scaleE];
    return Number.isFinite(out[0]) && Number.isFinite(out[1]) ? [out[0], out[1]] : null;
  };
  let drawG = null;
  /** css pixels per unit of length at a point. */
  const scaleAt = (p) => {
    if (D.kind === 'H') return chartScaleAt(drawG || geom(), p);
    if (D.kind === 'S') {
      const Gs = sphereGeom();
      return (Gs.chartId === 3 || Gs.chartId === 4) ? scaleSphereCompat(Gs, p) : sphereScaleAt(Gs, p);
    }
    if (D.kind === 'E' && D.euclidChart !== 'plane') return euclidScaleAt(D.euclidGeom(), p);
    return D.scaleE;
  };
  D.unitAt = (p) => 1 / scaleAt(p);
  /** How far from the middle a line may pass for a band of that half-width along it still to be that wide somewhere. */
  D.sightOf = (half) => { ensureSize(); return sightOf(geom(), half, BAND_MIN); };

  // The names in the picture (his note, Wed 2 Dec 2026: "when I scroll, my corner point indicators are rapidly moving,
  // which is distracting. Instead, they should fade in when I stop moving. So the original ones should just scroll
  // off, and the new ones fade in after the movement stops"). Until then a name was drawn, each frame, on the copy of
  // its feature then nearest the middle, and jumped from copy to copy as they passed. Now a name is a tag on one copy:
  //   kind 'p' a point (a cone point, an end of a handle), 'x' a cusp (a point of the rim), 'n' an open funnel (a line)
  //   v    where that copy is, in the picture (the page carries it along with every move it makes: D.carry)
  //   a    how far in it has come (0 to 1), goal: where that is going
  // While the pattern moves, the tags ride; when it rests (the page says so: o.rest), they are picked anew.
  const MAX_NAME_CARRY = 60;
  const tags = { list: [], fresh: true, picked: false, force: false, at: 0, carried: 0 };
  // Only carry settled point labels inside the region the full walk always
  // keeps (pattern.js, UHP_CORE_R). Re-match at least once a second at 60 Hz
  // so a long pan never relies on an unbounded product of camera matrices.
  D.canCarryNames = () => {
    if (D.kind !== 'H' || tags.fresh || tags.force || tags.carried >= MAX_NAME_CARRY) return false;
    const near = Math.cosh(Math.min(2.6, D.radius() - 0.05));
    return tags.list.every((t) => t.kind === 'p' && t.c && !t.c.port && t.a === t.goal &&
      t.v[2] >= 1 - 1e-9 && t.v[2] <= near && Math.abs(mdot(t.v, t.v) + 1) < 1e-8);
  };
  /** The page has moved the picture by the motion S (the hyperbolic plane): the names go with their copies. */
  D.carry = (S) => { for (const t of tags.list) t.v = apply(S, t.v); tags.picked = false; };
  /** ... or by a slide of the flat plane. */
  D.carryFlat = (dx, dy) => { for (const t of tags.list) if (t.kind === 'p') t.v = [t.v[0] + dx, t.v[1] + dy, 1]; tags.picked = false; };
  /** ... or by any motion of the flat plane (a turn under two fingers): at(point) is where the point comes to. */
  D.carryFlatBy = (at) => { for (const t of tags.list) if (t.kind === 'p') t.v = at(t.v); tags.picked = false; };
  /** The pattern has changed under the names (a slider): they are picked anew when it rests. */
  D.namesMoved = () => { tags.picked = false; tags.carried = MAX_NAME_CARRY; };
  /** Another surface, or a jump of the picture: the names are put up afresh, at once. */
  D.resetNames = () => { tags.list = []; tags.fresh = true; tags.picked = false; };
  /** The next picture shows the names as they will stand at rest, at once (for a picture that is to be read). */
  D.settleNames = () => { tags.force = true; };
  /** Is a name still coming up or going? Is a pick still owed (the pattern has moved and not yet rested)? */
  D.fading = () => tags.list.some((t) => t.a !== t.goal);
  D.namesPending = () => !tags.picked || tags.force || tags.list.some((t) => t.a !== t.goal);

  /** What the last picture marked (for the checks): { n: { order: how many shapes }, big: { order: the largest, { x, y, r, ang } in CSS px }, dots }. */
  let markStats = { n: {}, big: {}, dots: 0 };
  let pendingMarkStats = null;
  D.marks = () => {
    if (pendingMarkStats) {
      markStats = computeMarkStatsFromArgs(pendingMarkStats);
      pendingMarkStats = null;
    }
    return markStats;
  };
  /**
   * What of the group's marks the last picture was handed to draw (for the checks; WebGL2 and the 2D path draw from
   * the same lists): { off: the marks' key is off, cones: points with a mark, mirrors, crosses: lines of crosscaps,
   * segs: a crown's stretches of mirror, glides, ideal: dots of points at infinity }.
   */
  let shownRef = null;
  D.marksShown = () => {
    const r = shownRef, len = (a) => (a ? a.length : 0), count = (a, key) => { let k = 0; if (a) for (const l of a) if (l[key]) k++; return k; };
    return r ? { off: r.off, cones: len(r.cones), lines: len(r.lines), mirrors: count(r.lines, 'mirror'), crosses: count(r.lines, 'cross'), arcs: count(r.lines, 'arc'), open: count(r.lines, 'open'), segs: len(r.segs), glides: len(r.glides), ideal: len(r.ideal) } : null;
  };
  /** How the last picture drew its commas (for the checks): { round: copies drawn as curves, plain: with straight sides, sizes: how large each feature's print is }. */
  let commaStats = { round: 0, plain: 0, sizes: [], maxSpanFrac: 0 };
  D.commaStats = () => commaStats;
  /** For the checks: the names as last drawn. */
  D.names = () => tags.list.map((t) => ({ kind: t.kind, f: t.f, x: t.x, y: t.y, a: t.a, goal: t.goal, seen: t.seen }));

  /**
   * A frame's motion with the zoom made since the frame drawn before it (`zoomLog`, and its way on the screen), where
   * a zoom has a shutter (`shuts`); and the frame noted as drawn at the zoom it has. Every frame the pane shows goes
   * through here, the ones that are the last picture moved (reprojectGL) too: until Sat 12 Dec 2026 those neither had
   * the zoom's shutter nor were noted, so that the frame after one took two frames' zoom for its own, and the Weave
   * stood sharp and soft by turns as a zoom began.
   */
  function withZoomStep(motion, shuts, kind, chartKey, model) {
    const at = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    let out = motion;
    if (shuts && prevDrawZoom > 0 && prevDrawKind === kind && prevDrawChart === chartKey && prevDrawModel === model && (at - prevDrawAt) <= 90) {
      const zoomLog = Math.log(D.zoom / prevDrawZoom);
      if (Math.abs(zoomLog) > 1e-4) {
        const zoomVisR = kind === 'E'
          ? 0.46 * Math.hypot(W, H)
          : Math.min(chartKey === 'uhp' ? Math.hypot(0.5 * W, H) : Rpx, 0.46 * Math.hypot(W, H));
        const zoomTravelPx = Math.abs(1 - Math.exp(-zoomLog)) * zoomVisR;
        if (zoomTravelPx >= 1.5) {
          out = motion && motion.open > 0
            ? { ...motion, zoomLog, zoomTravelPx }
            : {
                kind,
                X: { k: 0, br: 0, bi: 0 },
                open: 2 / 60,
                frameT: 1 / 60,
                tent: true,
                passes: 2,
                taps: 12,
                zoomLog,
                zoomTravelPx,
              };
        }
      }
    }
    prevDrawZoom = D.zoom;
    prevDrawKind = kind;
    prevDrawChart = chartKey;
    prevDrawModel = model;
    prevDrawAt = at;
    return out;
  }

  D.draw = (o) => {
    lastUsedRimOnly = false;
    lastUnblurredMarks = false;
    D.kind = o.kind;
    commaStats = { round: 0, plain: 0, sizes: o.commas && o.commas.size ? Array.from(o.commas.size) : [], maxSpanFrac: 0 };
    if (o.euclidSubtype !== undefined) D.setEuclidSubtype(o.euclidSubtype);
    if (o.riemannView !== undefined) D.setRiemannView(o.riemannView);
    if (o.lpPanY !== undefined) D.setLpPanY(o.lpPanY);
    if (o.chart !== undefined) {
      if (isSphereChartName(o.chart)) D.sphereChart = o.chart;
      else if (o.kind === 'E' && EUCLID_CHARTS.includes(o.chart)) setEuclidChart(o.chart);
      else D.chart = o.chart === 'uhp' || o.chart === 'klein' ? o.chart : 'disc';
    }
    if (o.euclidChart !== undefined) setEuclidChart(o.euclidChart);
    if (o.sphereChart !== undefined) D.sphereChart = (o.sphereChart === 'projdisc' || o.sphereChart === 'lambert') ? o.sphereChart : normSphereChart(o.sphereChart);
    if (o.peircePan !== undefined) D.setPeircePan(o.peircePan);
    if (o.uhpAngle !== undefined) D.uhpAngle = Number.isFinite(o.uhpAngle) ? o.uhpAngle : 0;
    if (o.zoom !== undefined) D.setZoom(o.zoom);
    ensureSize();
    const G = geom();
    drawG = G;
    syncUhpViewport(G);
    const lod = Math.max(0, Math.min(1, o.lod || 0));
    const drsTier = o.drsTier || 0;
    const fastLod = lod >= 0.25;
    const collarFast = !!(o.collar && (o.collar.fast || (Array.isArray(o.collar) && o.collar.some((c) => c && c.fast))));
    lastLod = lod;
    lastDrsTier = drsTier;
    lastCoarseCollar = collarFast || !!o.coarseCollar;
    const chart = hypChart(), uhpAngle = hypAngle(), isUhp = chart === 'uhp', isKlein = chart === 'klein', isDisc = !isUhp && !isKlein;
    const { dark, ground, ink, edge } = themePalette(o);
    const isFluid = !!o.fluid;
    const marksOff = o.marks === false;
    const activeChartKey = o.kind === 'S' ? D.sphereChart : o.kind === 'E' ? D.euclidChart : chart;
    const zoomShuts = !isFluid && !o.over && !o.captureSharp && (o.kind === 'H' || (o.kind === 'E' && D.euclidChart === 'plane'));
    const effMotion = withZoomStep(o.motion || null, zoomShuts, o.kind, activeChartKey, o.model || null);

    // ---- Thurston bad orbifolds ('B'): lifted-cover holonomy obstruction diagram
    if (o.kind === 'B') {
      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;
      lastDomainOpts = null; lastDomainInfo = null;
      if (chainGL) chainGL.setVisible(false);
      lastRenderPath = '2d';
      c2RimKey = '';
      lastPatScale = 1.0;
      resetBaseCtx();
      ctx = baseCtx;
      spherePainter.paintBad(ctx, { o, W, H, cx, cy, Rpx, dark, ground, ink });
      return;
    }

    // ---- Spherical orbifolds ('S'): 3D globe (orthographic), Stereographic, or Peirce Quincuncial
    if (o.kind === 'S') {
      lastDomainOpts = null; lastDomainInfo = null;
      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;
      const scS = o.scene, viewS = o.sphereView || (scS && scS.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const nS = o.colors.length && o.names ? o.names.length : o.collar.length;
      const setSphereShown = (ref) => {
        shownRef = { off: marksOff, cones: marksOff ? null : ref && ref.cones, lines: null, segs: marksOff ? null : ref && ref.segs, glides: marksOff ? null : ref && ref.glides, ideal: null };
        pendingMarkStats = null;
        markStats = { n: {}, big: {}, dots: 0 };
      };

      if (!isFluid && o.sphereCanonScene && chainGL && chainGL.isReady() && typeof chainGL.renderSphere === 'function') {
        const isPhoneS = typeof window !== 'undefined' && (
          (typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) <= 500) ||
          (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500)
        );
        const drewSphereGL = chainGL.renderSphere({
          o: { ...o, ground, edge, ink, mirrorInk: o.mirrorInk || mirrorInk(dark, false) },
          canonScene: o.sphereCanonScene, viewS, W, H, dpr, cx, cy, Rpx, RpxBase,
          sphereChart: D.sphereChart, peircePan: o.peircePan || D.peircePan, zoom: o.zoom || D.zoom,
          motion: o.motion || null, isPhone: isPhoneS,
        });
        if (drewSphereGL) {
          lastRenderPath = 'sphere-gl';
          lastPatScale = 1.0;
          const refSc = scS && scS.cones && scS.cones.length ? scS : o.sphereCanonScene;
          const useViewOnRef = refSc === o.sphereCanonScene;
          setSphereShown(refSc);
          const Gs = D.sphereChart === 'globe' ? null : sphereGeom();
          spherePainter.computeSphereGLMarkStats({ o, refSc, useViewOnRef, viewS, sphereChart: D.sphereChart, G: Gs, W, H, cx, cy, Rpx, marksOff, markStats });
          if (o.sphereCommas && o.sphereCommas.polys) { commaStats.round = o.sphereCommas.polys.length; commaStats.plain = 0; }
          const hasNamesS = !!(o.names && o.names.some(Boolean));
          const sphereInfo = chainGL.blurInfo ? chainGL.blurInfo() : null;
          const sphereBlurActive = !!(sphereInfo && sphereInfo.blurActive && sphereInfo.marksInTex !== false);
          const skipMarksDraw = marksOff || sphereBlurActive;
          lastUnblurredMarks = !!(!skipMarksDraw && sphereInfo && sphereInfo.blurActive);
          if (skipMarksDraw && !hasNamesS) {
            const needRim = D.sphereChart === 'projdisc' || D.sphereChart === 'lambert';
            const sRimKey = needRim ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}|${dark}` : `SGL|${W}|${H}|${dpr}`;
            if (c2RimKey !== sRimKey) {
              resetBaseCtx();
              if (needRim) spherePainter.drawSphereDiscRim(baseCtx, cx, cy, Rpx, dark, D.sphereChart === 'projdisc');
              c2RimKey = sRimKey;
            }
            return;
          }
          c2RimKey = '';
          resetBaseCtx();
          ctx = baseCtx;
          spherePainter.paintSphereGLOverlay(ctx, { o, refSc, useViewOnRef, viewS, nS, sphereChart: D.sphereChart, G: Gs, W, H, cx, cy, Rpx, dark, ground, edge, ink, skipMarksDraw, hasNamesS, commaStats, markStats });
          return;
        }
      }

      if (chainGL) chainGL.setVisible(false);
      lastRenderPath = '2d';
      lastPatScale = 1.0;
      // The globe (or projective/Lambert disc) turns under a fixed rim. When the print has its own canvas
      // and no marks or names are visible, the rim (or empty overlay) is cached across frames.
      const isDiscRimChart = D.sphereChart === 'globe' || D.sphereChart === 'projdisc' || D.sphereChart === 'lambert';
      const rimKey = isDiscRimChart && isFluid && !o.fluidOverlaySkip && marksOff && !o.names?.some(Boolean)
        ? `${D.sphereChart}|${W}|${H}|${dpr}|${Rpx}|${dark}` : '';
      if (rimKey && c2RimKey === rimKey) { setSphereShown(scS); return; }
      // (marks that go through the Clocks' shutter with the scrolls are told to its pen, ink-pen.js, and this canvas stays empty)
      const pen = isFluid && o.marksPen ? o.marksPen : null, blank = `pen|${W}|${H}|${dpr}`;
      if (!pen || c2RimKey !== blank) resetBaseCtx();
      c2RimKey = '';
      ctx = baseCtx;
      const on = pen || baseCtx, after = pen ? blank : rimKey;
      if (D.sphereChart !== 'globe') {
        setSphereShown(scS);
        spherePainter.paintSphereProjected(on, sphereGeom(), o, { ground, edge, ink, dark, isFluid, marksOff, commaStats, markStats });
        c2RimKey = after;
        return;
      }
      if (isFluid && o.fluidOverlaySkip) return;
      setSphereShown(scS);
      spherePainter.paintSphereGlobe(on, { o, scS, viewS, nS, W, H, cx, cy, Rpx, collarWmax, dark, ground, edge, ink, isFluid, marksOff, commaStats, markStats });
      c2RimKey = after;
      return;
    }

    // o.underPaint(ctx): a print that has a canvas of its own under this one, and no fluid (the Clocks,
    // clocks-view.js). While the picture moves it is asked to draw itself onto the pattern's canvas here, so that it
    // goes through the picture's shutter with the marks, as every other print does (his note of Fri 11 Dec 2026,
    // 12:04, of the Clocks on 24∞: "I'm seeing a lot of ghosting").
    const underPaint = isFluid && !o.over && typeof o.underPaint === 'function' ? o.underPaint : null;
    if (isFluid) {
      if (chainGL && !underPaint) chainGL.setVisible(false);
      lastRenderPath = '2d';
      if (o.fluidOverlaySkip) return;
    }
    // o.over: the print is drawn by the pane under this canvas; here only what is said about it (what is chosen, the
    // names, the cuts as lines, what Cut would do)
    const over = !!o.over;
    const sc = o.scene, n = o.colors.length && o.names ? o.names.length : o.collar.length, selC = (o.sel && o.sel.cones) || new Set(), selK = (o.sel && o.sel.cuts) || new Set();
    const byF = Array.from({ length: n }, () => []);
    for (const c of sc.cones) byF[c.f].push(c);
    // (what of the scene is drawn as marks: all of it; or, with the marks off, what the scissors have chosen)
    const lit = o.mark || null, chosen = marksOff && (selC.size > 0 || selK.size > 0 || !!(lit && lit.size));
    const conesShown = !marksOff ? sc.cones : chosen ? sc.cones.filter((c) => selC.has(c.f) || !!(lit && lit.has(c.f))) : NONE;
    // (with the marks off no line of the group is drawn, a dashed one no more than a mirror's: his notes of Sat 5 Dec
    // 2026, of 2*32 and of the friezes in the Jets, "marks like this are only drawn when I turn on the generator
    // visualization setting". Until then the arcs of a surface and the open edges of a frieze stayed, dashed.)
    // (the open edges of a frieze are no longer drawn as lines at all: his note of Mon 7 Dec 2026, 17:02, "I don't
    // understand what this dashed line means. Does it need to be there? It's not a generator". They stay in this
    // list for the tint beyond the band, which goes with the marks.)
    const linesShown = !marksOff || !sc.lines ? sc.lines || null : sc.lines.filter((l) => selK.has(l.c));
    const segsShown = marksOff ? null : sc.segs || null, glidesShown = marksOff ? null : sc.glides || null;
    const idealShown = !marksOff ? sc.ideal || null : chosen && sc.ideal ? sc.ideal.filter((c) => selC.has(c.f)) : null;
    shownRef = { off: marksOff, cones: conesShown, lines: linesShown, segs: segsShown, glides: glidesShown, ideal: idealShown };
    const RIB = o.ribbon || 0.075;

    if (o.kind === 'E' && D.euclidChart !== 'plane') {
      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;
      const Ge = D.euclidGeom();
      const hasAnyWeaveE = !!(o.weave && o.weave.length);
      const hasAnyCollarE = !!(o.collar && o.collar.length);
      const viewE = o.view || (o.model && o.model.st && o.model.st.view) || (sc && sc.view) || null;
      const euclidBaseOpts = {
        W, H, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, dark, ground, edge, ink,
        mirrorInk: o.mirrorInk || null, ribbon: RIB,
        euclidGeom: Ge, euclidChart: D.euclidChart, euclidSubtype: D.euclidSubtype,
        view: viewE, scene: sc, byF, n, colors: o.colors, orders: o.orders || null,
        markUnit: o.markUnit || null, selC, selK, mark: o.mark || null, marksOff,
        conesShown, linesShown, segsShown, glidesShown,
        collar: o.collar || NONE, commas: o.commas || null, weave: o.weave || null, woven: !!o.woven,
        names: o.names || null, over,
        preview: o.preview || null, cutInk: o.cutInk || null,
        levelGap: o.levelGap || 0, lod,
        subdivideE2, roundKeep, roundOutline, COMMA_ROUND_PX,
        markStats, commaStats,
      };
      let drewProjGL = false;
      if (!isFluid && !over && !hasAnyWeaveE && (!hasAnyCollarE || canUseChainGL(o.collar)) && o.useDomainGL !== false) {
        ensureDomainGLPass();
        if (domainGLPass && domainGLPass.canRender && domainGLPass.render) {
          const domProbe = buildDomOpts(o, {
            W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: 'E', ground, edge, dark, ribbon: RIB,
            byF, rims: sc.rims, colors: o.colors, selC, selK, n,
            motion: o.motion || null, cones: conesShown, mark: null, ink, mirrorInk: o.mirrorInk || null,
            funnels: null, lines: linesShown, segs: segsShown, glides: glidesShown, ideal: null,
            orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,
            gap: o.gap || 0.5, levelGap: o.levelGap || 0,
            chart: D.euclidChart, euclidChart: D.euclidChart, euclidSubtype: D.euclidSubtype,
            riemannView: D.riemannView, lpPanY: D.lpPanY, cellScale: D.cellScale,
            uhpAngle: 0, lod, drsTier, sceneR: o.sceneR || 0, captureSharp: !!o.captureSharp,
          });
          if (domainGLPass.canRender(domProbe)) {
            syncChainGLSize();
            const domRes = domainGLPass.render(domProbe);
            if (domRes && domRes.rendered) {
              drewProjGL = true;
              lastRenderPath = 'domain-gl';
              lastDomainOpts = domProbe;
              lastDomainInfo = domRes;
              if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();
              if (chainGL && chainGL.setVisible) chainGL.setVisible(true);
              const glCones = !!domRes.drewCones;
              const glLines = !!(domRes.drewLines || domRes.drewOverlay);
              const glSegs = !!(domRes.drewSegs || domRes.drewOverlay);
              const hasNames = !!(o.names && o.names.some(Boolean));
              const hasPreview = !!(o.preview && o.preview.a);
              const hasRing = !!(o.orders && o.orders.some(isRingOrder)) && conesShown.length > 0;
              const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);
              const needRim = D.euclidChart === 'proj' || D.euclidChart === 'riemann';
              if (glCones && glLines && glSegs && !hasNames && !hasPreview && !hasRing && !hasSelOverlay && !(marksOff && chosen)) {
                const rimKey = `E|${D.euclidChart}|${W}|${H}|${dpr}|${dark}|${D.zoom.toFixed(4)}`;
                if (c2RimKey !== rimKey) {
                  resetBaseCtx();
                  if (needRim) {
                    baseCtx.beginPath(); baseCtx.arc(cx, cy, Rpx, 0, TAU);
                    baseCtx.lineWidth = 1.3; baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; baseCtx.stroke();
                  }
                  c2RimKey = rimKey;
                }
                if (o.commas && o.commas.polys) { commaStats.round = o.commas.polys.reduce((s, p) => s + (p ? p.length : 0), 0); commaStats.plain = 0; }
                lastPatScale = 1.0; lastUsedRimOnly = false;
                return;
              }
              c2RimKey = ''; lastPatScale = 1.0;
              resetBaseCtx();
              ctx = baseCtx;
              drawEuclidProjected(ctx, { ...euclidBaseOpts, isFluid: false, overlayOnly: true, glDrewCones: glCones && !hasSelOverlay, glDrewLines: glLines, glDrewSegs: glSegs });
              return;
            }
          }
        }
      }
      if (!drewProjGL) {
        lastDomainOpts = null; lastDomainInfo = null;
        lastRenderPath = '2d';
        c2RimKey = '';
        let patScale = 1.0;
        // (underPaint: a print on a canvas of its own under this one, the Clocks, goes through the ring's blur with the marks)
        const ringCanBlur = !!(D.euclidChart === 'ring' && (!isFluid || underPaint) && !over && o.motion && o.motion.open > 0 && chainGL && chainGL.isReady());
        // The arc through which the strip actually turns, including a whole turn whose chord would vanish.
        const ringTravel = ringCanBlur ? Math.abs(2 * o.motion.X.k) * o.motion.open * ringOuterPx(Ge, viewE?.[5]) : 0;
        if (ringTravel >= 1.5) {
          patScale = underPaint ? prep2DPool(0, 0) : prep2DPool(lod, drsTier);
          if (underPaint) underPaint(pat2dCtx);
          drawEuclidProjected(pat2dCtx, { ...euclidBaseOpts, isFluid: !!underPaint, overlayOnly: false });
          if (chainGL.blurCanvas2D({ sourceCanvas: pat2d, W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: 'E', chart: 'plane', uhpAngle: 0, motion: o.motion, travelPx: ringTravel, patScale })) {
            resetBaseCtx();
            if (chainGL.setVisible) chainGL.setVisible(true);
            lastRenderPath = '2d-blur'; lastPatScale = patScale;
            return;
          }
          if (underPaint) {
            // (no blur after all: the picture that was made for it, the print in it, as it is)
            if (chainGL) chainGL.setVisible(false);
            lastPatScale = 1.0;
            resetBaseCtx();
            baseCtx.drawImage(pat2d, 0, 0, W, H);
            return;
          }
        }
        if (chainGL) chainGL.setVisible(false);
        lastPatScale = 1.0;
        resetBaseCtx();
        ctx = baseCtx;
        drawEuclidProjected(ctx, { ...euclidBaseOpts, isFluid, overlayOnly: false });
        return;
      }
    }

    let usedGL = false;
    let glWeave = false;
    let glCommas = false;
    // (chain-gl.js draws hyperbolic and Euclidean ribbon-only prints: chainmail rims, Rings, open funnels,
    // mirror/crosscap/arc/glide lines, crown segments, and ideal dots; plus plain Weave, Kagome, Commas,
    // Ripples, and Pebbles during motion when enabled so Safari/WebKit avoids synchronous 2D->GL uploads.)
    const funnels = o.kind === 'H' && !over && sc.funnels && sc.funnels.length ? sc.funnels : null;
    const showRungs = !marksOff && !(o.weave && o.weave.length) && !(o.commas && o.commas.polys && o.commas.polys.some(Boolean)) && (!o.print || o.print === 'chain') && !!(o.kind === 'H' && !over && sc.rungs && sc.rungs.length);
    if (!isFluid && chainGL && chainGL.isReady() && (o.kind === 'H' || o.kind === 'E') && !over) {
      const commonGLOpts = {
        W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, ground, edge, dark, ribbon: RIB,
        byF, rims: sc.rims, colors: o.colors, selC, selK, n,
        motion: effMotion, cones: conesShown, mark: o.mark || null, ink, mirrorInk: o.mirrorInk || null,
        funnels, lines: linesShown, segs: segsShown, glides: glidesShown, ideal: idealShown,
        orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,
        gap: o.gap || 0.5, levelGap: o.levelGap || 0,
        chart, uhpAngle, lod, drsTier, sceneR: o.sceneR || 0, magnify: o.kind === 'E' && D.euclidSubtype === 'wallpaper',
        captureSharp: !!o.captureSharp,
      };
      const hasAnyWeave = !!(o.weave && o.weave.length);
      const hasAnyCommas = !!(o.commas && o.commas.polys && o.commas.polys.some(Boolean));
      const hasAnyCollar = !!(o.collar && o.collar.length);
      ensureDomainGLPass();
      if (o.useDomainGL !== false && !hasAnyWeave && (!hasAnyCommas || !!flag('commas.gl')) && (!hasAnyCollar || canUseChainGL(o.collar)) && domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady())) {
        syncChainGLSize();
        const domOpts = buildDomOpts(o, { ...commonGLOpts, mark: null });
        const domRes = domainGLPass.render(domOpts);
        if (domRes && domRes.rendered) {
          usedGL = true;
          glCommas = hasAnyCommas;
          lastRenderPath = 'domain-gl';
          lastDomainOpts = domOpts;
          lastDomainInfo = domRes;
          if (chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();
          if (chainGL.setVisible) chainGL.setVisible(true);
        } else {
          lastDomainOpts = null;
          lastDomainInfo = null;
        }
      } else {
        lastDomainOpts = null;
        lastDomainInfo = null;
      }
      if (!usedGL) {
        const glChain = !hasAnyWeave && canUseChainGL(o.collar);
        const outlineOnly = isOutlineOnlyCollar(o.collar);
        const glPlainWeave = !glChain && hasAnyWeave && !o.woven && !hasAnyCollar && !hasAnyCommas && !!flag('weave.gl');
        const glKagome = !glChain && hasAnyWeave && !!o.woven && !hasAnyCollar && !hasAnyCommas;
        glWeave = glPlainWeave || glKagome;
        const commasAtRest = !!flag('commas.glRest');
        const willMotionBlurCommas = !commasAtRest && !!(effMotion && effMotion.open > 0) && (
          (effMotion.zoomTravelPx || 0) >= 1.5 || (o.kind === 'E'
            ? eMaxTravelPx(effMotion.X, effMotion.open, W, H, cx, cy, D.scaleE) >= 1.5
            : psuMaxTravel(effMotion.X, effMotion.open) * (isUhp ? G.S : Rpx) >= 1.5)
        );
        glCommas = !hasAnyWeave && (!glChain || outlineOnly) && hasAnyCommas && (!hasAnyCollar || outlineOnly) && !!flag('commas.gl') && (commasAtRest || willMotionBlurCommas);
        if (glChain || glWeave || glCommas) {
          usedGL = chainGL.render({
            ...commonGLOpts,
            collar: glChain ? o.collar : NONE,
            weave: glWeave ? o.weave : null,
            woven: glKagome,
            commas: glCommas ? o.commas : null,
          });
          if (usedGL) lastRenderPath = 'chain-gl';
        }
      }
    } else {
      lastDomainOpts = null;
      lastDomainInfo = null;
    }
    // In H, names are painted by paintOverlay *after* the shutter on
    // either path. They need no full-size canvas upload of the bands.
    // Keep the composite path for ink in the shutter or a missing target.
    const hasRingOrder = !!(o.orders && o.orders.some(isRingOrder)) && conesShown.length > 0;
    const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);
    // In H/E, marks (cones, lines, segs, glides, ideal) render directly into the shutter's
    // target after paintMesh so WebKit avoids 2D canvas rasterization and synchronous gl.texSubImage2D.
    // Names, rings, rungs, funnels, and selection highlights remain on #c2 / 2D fallback.
    const canMeshMarks = marksOff
      ? (!chosen && (o.kind === 'H' || (!o.names?.some(Boolean) && !tags.list.length)))
      : (!hasRingOrder && !showRungs && !hasSelOverlay && (o.kind === 'H' || o.kind === 'E'));
    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {
      const marksOpts = marksOff ? null : {
        ground, edge, dark, ribbon: RIB, byF, colors: o.colors, selC, selK, n,
        cones: conesShown, mark: o.mark || null, ink, mirrorInk: o.mirrorInk || null,
        orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,
        lines: linesShown, segs: segsShown, glides: glidesShown, ideal: idealShown, lod, sceneR: o.sceneR || 0,
      };
      usedGL = chainGL.blurCanvas2D({ paintMesh: o.underMesh, marks: marksOpts, W, H, dpr, cx, cy, Rpx,
        scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, chart, uhpAngle, motion: o.motion });
      if (usedGL) lastRenderPath = '2d-blur';
    }
    const glInfo = usedGL ? (lastDomainInfo || (chainGL && chainGL.blurInfo ? chainGL.blurInfo() : null)) : null;
    const glDrewCones = !!(glInfo && glInfo.drewCones);
    const glDrewLines = !!(glInfo && (glInfo.drewLines || glInfo.drewOverlay));
    const glDrewSegs = !!(glInfo && (glInfo.drewSegs || glInfo.drewOverlay));
    const glDrewIdeal = !!(glInfo && (glInfo.drewIdeal || glInfo.drewOverlay));

    if (o.kind === 'H' && isUhp && !over && sc && sc.tiles) {
      const hasWeave = !!(o.weave && o.weave.length);
      const cacheKey = (o.collar && o.collar.length ? o.collar : null) || (o.commas && o.commas.polys ? o.commas : null);
      if (cacheKey) {
        let info = uhpCollarInfoCache.get(cacheKey);
        if (!info || !info.complete || info.is2D !== !usedGL || info.hasWeave !== hasWeave) {
          const coneR = new Float64Array(n);
          const originR = new Float64Array(n);
          let maxR = 0.4;
          let complete = true;
          for (let f = 0; f < n; f++) {
            let rO = 0, rP = 0, ribF = RIB;
            const got = o.collar && o.collar[f];
            const strands = got ? (got.strands ? got : [got]) : null;
            let sample = byF[f] && byF[f].length ? byF[f][0] : null;
            if (!sample && sc.rims) {
              for (let ri = 0; ri < sc.rims.length; ri++) {
                if (sc.rims[ri] && sc.rims[ri].f === f) { sample = sc.rims[ri]; break; }
              }
            }
            if (strands && strands.length) {
              let maxZ = 1, maxChP = 1;
              for (let si = 0; si < strands.length; si++) {
                const poly = strands[si];
                if (!poly || !poly.length) continue;
                if (poly.rib > ribF) ribF = poly.rib;
                for (let pi = 0; pi < poly.length; pi++) {
                  const q = poly[pi];
                  if (!q) continue;
                  if (q[2] > maxZ) maxZ = q[2];
                  if (sample && sample.T && sample.p) {
                    const w = apply(sample.T, q);
                    const ch = -mdot(w, sample.p);
                    if (ch > maxChP) maxChP = ch;
                  }
                }
              }
              rO = Math.acosh(Math.max(1, maxZ));
              if (sample && sample.T && sample.p) {
                const dP = Math.acosh(Math.max(1, maxChP));
                rP = sample.port ? Math.max(dP, rO) : dP;
              } else {
                complete = false;
                rP = rO + 1.0;
              }
            }
            if (o.commas && o.commas.size && o.commas.size[f] > 0) {
              const cs = o.commas.size[f];
              if (cs > rP) rP = cs;
              if (cs > rO) rO = cs;
            }
            coneR[f] = rP;
            originR[f] = rO;
            const rUsed = (byF[f] && byF[f].length && !byF[f][0].port) ? rP : Math.max(rP, rO);
            if (rUsed > maxR) maxR = rUsed;
          }
          info = { maxR, coneR, originR, is2D: !usedGL, hasWeave, complete };
          uhpCollarInfoCache.set(cacheKey, info);
        }
        setUhpCollarForTiles(sc.tiles, info);
      } else if (hasWeave) {
        setUhpCollarForTiles(sc.tiles, { maxR: 0.5, coneR: null, originR: null, is2D: !usedGL, hasWeave: true });
      }
    }

    if (usedGL && glDrewCones) {
      pendingMarkStats = {
        conesShown,
        ords: o.orders || null,
        markFrames: (o.commas && o.commas.frames) || null,
        hypK: o.kind === 'H',
        isDisc,
        isUhp,
        G,
        W,
        cx,
        cy,
        Rpx,
        scaleE: D.scaleE,
        chart,
        uhpAngle,
        mu: o.markUnit || null,
        big: o.mark || null,
        over,
      };
    } else {
      pendingMarkStats = null;
    }

    // #c2 overlay fast path: when WebGL2 already drew ribbons + cones and there are no dynamic 2D overlays,
    // keep the static outer rim cached on #c2 without clearRect or 2D Skia rasterization.
    // (with the marks off there are no cone points for WebGL2 to draw: the same path while it blurs)
    if (usedGL && (glDrewCones || (marksOff && !conesShown.length && !!glInfo && (!!glInfo.blurActive || !!o.captureSharp)))) {
      let hasLineArt = false;
      if (!glDrewLines && o.kind === 'H' && !over && linesShown) {
        for (let i = 0; i < linesShown.length; i++) if (linesShown[i].mirror || linesShown[i].cross || linesShown[i].arc) { hasLineArt = true; break; }
      }
      if (!glDrewLines && o.kind === 'E' && !over) {
        if (glidesShown && glidesShown.length) hasLineArt = true;
        else if (linesShown) {
          for (let i = 0; i < linesShown.length; i++) if (linesShown[i].mirror || linesShown[i].cross || linesShown[i].open) { hasLineArt = true; break; }
        }
      }
      const hasRungs = showRungs;
      const hasSegs = !glDrewSegs && !over && !!(segsShown && segsShown.length);
      const hasPreview = !!(o.preview && o.preview.a);
      const hasIdeal = !glDrewIdeal && !!(o.kind === 'H' && idealShown && idealShown.length);
      const rest = o.rest === undefined ? true : !!o.rest;
      const hasNames = !!(o.names && (tags.list.length > 0 || tags.fresh || tags.force || (rest && o.names.some(Boolean))));
      const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);
      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasIdeal && !hasNames && !hasRingOrder && !hasSelOverlay) {
        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);
        if (c2RimKey !== rimKey) {
          resetBaseCtx();
          if (o.kind === 'H' && !over) {
            baseCtx.beginPath();
            if (isUhp) { baseCtx.moveTo(0, G.y0); baseCtx.lineTo(W, G.y0); } else baseCtx.arc(cx, cy, Rpx, 0, TAU);
            baseCtx.lineWidth = 1.2; baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; baseCtx.stroke();
          }
          c2RimKey = rimKey;
        }
        if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }
        lastPatScale = 1.0;
        lastUsedRimOnly = true;
        return;
      }
    }
    c2RimKey = '';
    resetBaseCtx();
    ctx = baseCtx;

    const chartScale = isUhp ? G.S : Rpx;
    const wants2DBlur = (!isFluid || !!underPaint) && !usedGL && !over && !!(o.motion && o.motion.open > 0 && chainGL && chainGL.isReady()) && (
      o.kind === 'E'
        ? eMaxTravelPx(o.motion.X, o.motion.open, W, H, cx, cy, D.scaleE) >= 1.5
        : psuMaxTravel(o.motion.X, o.motion.open) * chartScale >= 1.5
    );
    if (!usedGL && !wants2DBlur) {
      lastRenderPath = '2d';
      if (chainGL) {
        chainGL.setVisible(false);
        if (!over && !isFluid && chainGL.prepare2DTargets) chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, Math.max(2, Math.round(W * dpr)), Math.max(2, Math.round(H * dpr)), dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));
      }
    }
    let patScale = 1.0;
    if (wants2DBlur) {
      // (a print of thin lines on a canvas of its own, the Clocks: at its full size always. Its drawing is cheap,
      // and a smaller picture stretched back would thin its outlines for as long as the hand moves.)
      patScale = underPaint ? prep2DPool(0, 0) : prep2DPool(lod, drsTier);
      ctx = pat2dCtx;
      if (underPaint) underPaint(ctx);
    }
    lastPatScale = patScale;

    if (!glDrewCones) markStats = { n: {}, big: {}, dots: 0 };
    const p2d = {
      o, G, W, H, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom,
      chart, uhpAngle, isUhp, isKlein, isDisc, chartScale,
      baseS: G.SBase || G.S, baseR: G.RpxBase || Rpx, collarWmax,
      dark, ground, ink, edge, isFluid, over, marksOff, lod, fastLod,
      sc, n, byF, selC, selK, RIB,
      conesShown, linesShown, segsShown, glidesShown, idealShown,
      funnels, showRungs,
      usedGL, isDomainGL: lastRenderPath === 'domain-gl', glWeave, glCommas, glDrewCones, glDrewLines, glDrewSegs, glDrewIdeal, hasRingOrder,
      commaStats, markStats, tags,
    };
    const funnelArt = painter2D.paintPattern(ctx, p2d);
    if (wants2DBlur) {
      ctx.restore();
      const blurred2D = chainGL.blurCanvas2D({ sourceCanvas: pat2d, W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, chart, uhpAngle, motion: o.motion, patScale });
      ctx = baseCtx;
      if (blurred2D) {
        lastRenderPath = '2d-blur';
      } else {
        lastRenderPath = '2d';
        chainGL.setVisible(false);
        ctx.drawImage(pat2d, 0, 0, W, H);
      }
      ctx.save();
      ctx.beginPath();
      if (o.kind === 'H') { if (isUhp) ctx.rect(0, 0, W, G.y0); else ctx.arc(cx, cy, Rpx, 0, TAU); } else ctx.rect(0, 0, W, H);
      ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    }
    painter2D.paintOverlay(ctx, p2d, funnelArt);
  };

  attachPatternGestures(
    canvas,
    D,
    {
      getRect,
      getWheelRect: () => (rectDirty ? getRect() : { left: rectLeft, top: rectTop }),
      invalidateRect: () => { rectDirty = true; },
      getRpx: () => Rpx,
      getCx: () => cx,
      getCy: () => cy,
      geom,
      sphereGeom,
      euclidGeom: () => D.euclidGeom(),
      scaleAt,
    },
    { onTap, onPan, onPanEnd, onReset, onMotion, onTurn, onZoom, isWheelZoomKey, isPainting, onPaintStart, onPaintMove, onPaintEnd },
  );
  D.setDomainGLPass = (pass) => {
    customDomainGL = !!pass;
    domainGLPass = pass || null;
    if (!domainGLPass) { lastDomainOpts = null; lastDomainInfo = null; }
  };
  D.canUseDomainGL = (opts) => {
    ensureDomainGLPass();
    return !!(domainGLPass && domainGLPass.canRender && domainGLPass.canRender(opts));
  };
  const askDomainGL = (what, opts) => {
    ensureDomainGLPass();
    if (!domainGLPass || !domainGLPass[what] || !opts) return false;
    ensureSize();
    return !!domainGLPass[what]({
      W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, uhpAngle: D.uhpAngle,
      ...opts,
    });
  };
  D.isDomainGLCrisp = (opts) => askDomainGL('isCrisp', opts);
  D.isDomainGLCoarse = (opts) => askDomainGL('isCoarse', opts);
  D.warmDomainGL = (o) => {
    ensureDomainGLPass();
    if (!o || !domainGLPass || !domainGLPass.warm) return false;
    const hasAnyWeave = !!(o.weave && o.weave.length);
    const hasAnyCollar = !!(o.collar && o.collar.length);
    if (hasAnyWeave || (hasAnyCollar && !canUseChainGL(o.collar))) return false;
    ensureSize();
    const { dark, ground, ink, edge } = themePalette(o);
    const domOpts = buildDomOpts(o, {
      W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, ground, edge, dark,
      ribbon: o.ribbon || 0.075,
      colors: o.colors,
      n: o.colors ? o.colors.length : (o.collar ? o.collar.length : 0),
      motion: null,
      mark: o.mark || null,
      ink,
      mirrorInk: o.mirrorInk || null,
      orders: o.orders || null,
      frames: (o.commas && o.commas.frames) || null,
      markUnit: o.markUnit || null,
      gap: o.gap || 0.5,
      levelGap: o.levelGap || 0,
      chart: o.chart || (o.kind === 'E' || o.kind === 'S' ? 'disc' : D.chart),
      uhpAngle: o.uhpAngle !== undefined ? o.uhpAngle : (o.kind === 'E' || o.kind === 'S' ? 0 : D.uhpAngle),
      lod: 0,
      drsTier: 0,
      sceneR: o.sceneR || 0,
    });
    return !!domainGLPass.warm(domOpts);
  };
  D.prepareGLTargets = () => {
    if (!chainGL || !chainGL.prepare2DTargets) return false;
    ensureSize();
    const [wPx, hPx] = syncChainGLSize();
    // (the textures a picture painted on a canvas goes up by are of the canvases' own sizes, as ensureSize makes them.
    // Named by the screen's size, they were made anew here at every rest, and again, at the canvases' size, in the
    // first frame of the next turn: every print with a canvas of its own, the Clocks among them)
    chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, wPx, hPx, dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));
    if (chainGL.warmPixelProbe) chainGL.warmPixelProbe();
    return true;
  };
  D.warmSphereMarks = (o) => {
    if (!o || !chainGL || !chainGL.warmSphereMarks || !o.sphereCanonScene) return false;
    ensureSize();
    const { dark, ground, ink, edge } = themePalette(o);
    return !!chainGL.warmSphereMarks({
      o: { ...o, ground, edge, ink, mirrorInk: o.mirrorInk || mirrorInk(dark, false) },
      canonScene: o.sphereCanonScene,
      W, H, dpr, Rpx, RpxBase,
      sphereChart: D.sphereChart,
      peircePan: o.peircePan || D.peircePan,
      zoom: o.zoom || D.zoom,
      isPhone: typeof window !== 'undefined' && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500,
    });
  };
  D.resetGpuMonitor = () => { if (chainGL && typeof chainGL.resetGpuMonitor === 'function') chainGL.resetGpuMonitor(); };
  D.invalidateDomainGL = () => {
    if (domainGLPass && domainGLPass.invalidateCache) domainGLPass.invalidateCache();
  };
  D.domainGLStats = () => (domainGLPass && domainGLPass.cacheStats ? domainGLPass.cacheStats() : null);
  D.getChainGL = () => chainGL;
  D.renderDomainGL = (opts) => (domainGLPass && domainGLPass.render ? domainGLPass.render(opts) : { rendered: false, reason: 'unset' });
  D.redrawGL = () => {
    lastLod = 0; lastDrsTier = 0; lastCoarseCollar = false;
    if (domainGLPass && lastDomainOpts && domainGLPass.render) {
      const res = domainGLPass.render({ ...lastDomainOpts, motion: null, lod: 0, drsTier: 0 });
      if (res && res.rendered) { lastDomainInfo = res; lastRenderPath = 'domain-gl'; return; }
    }
    if (chainGL) chainGL.redraw();
  };
  D.chainGL = () => !!((chainGL && chainGL.isActive()) || (lastDomainInfo && lastDomainInfo.rendered));
  D.hasChainGL = () => !!(chainGL && chainGL.isReady());
  D.canReprojectGL = () => !!(lastUsedRimOnly && chainGL && chainGL.hasSharpAnchor && chainGL.hasSharpAnchor());
  D.invalidateSharpAnchor = () => {
    lastUsedRimOnly = false;
    if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();
  };
  D.reprojectGL = ({ chart = D.chart, uhpAngle = D.uhpAngle, dark = false, motion = null, zoom = D.zoom, reprojPsu = null } = {}) => {
    if (!lastUsedRimOnly || !chainGL || !chainGL.reproject || !reprojPsu) return false;
    ensureSize();
    if (Number.isFinite(zoom) && zoom > 0 && zoom !== D.zoom) {
      D.zoom = zoom;
      Rpx = RpxBase * D.zoom;
      D.scaleE = scaleEOf();
    }
    // (the zoom's own shutter, as a drawn frame has it. A frame that then cannot be moved is drawn, at this same zoom:
    // it is given back what the frame before it had, and takes the step itself)
    const was = [prevDrawZoom, prevDrawKind, prevDrawChart, prevDrawModel, prevDrawAt];
    const stepped = withZoomStep(motion, true, 'H', chart, prevDrawModel);
    const ok = chainGL.reproject({ W, H, dpr, cx, cy, Rpx, chart, uhpAngle, zoom: D.zoom, motion: stepped, reprojPsu });
    if (!ok) { [prevDrawZoom, prevDrawKind, prevDrawChart, prevDrawModel, prevDrawAt] = was; return false; }
    lastRenderPath = 'reproj';
    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|0|' + D.zoom.toFixed(4);
    if (c2RimKey !== rimKey) {
      resetBaseCtx();
      baseCtx.beginPath();
      baseCtx.arc(cx, cy, Rpx, 0, TAU);
      baseCtx.lineWidth = 1.2; baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; baseCtx.stroke();
      c2RimKey = rimKey;
    }
    lastPatScale = 1.0;
    return true;
  };
  D.blurInfo = () => {
    const base = lastDomainInfo || (chainGL && chainGL.isActive && chainGL.isActive() && chainGL.blurInfo ? chainGL.blurInfo() : { blurActive: false, blurTaps: 0, blurPasses: 0, drewCones: false, drsScale: 1.0, pxPerCss: 0 });
    return lastUnblurredMarks ? { ...base, unblurredMarks: true } : base;
  };
  D.lodInfo = () => ({ ...D.blurInfo(), patScale: lastPatScale });
  D.lodState = () => {
    const bi = D.blurInfo() || {};
    const path = lastRenderPath || '2d';
    const reprojected = path === 'reproj';
    let drsScale = Number.isFinite(bi.drsScale) && bi.drsScale > 0 ? bi.drsScale : 1.0;
    if (path === '2d-blur' || path === '2d') {
      drsScale = Math.min(drsScale, Number.isFinite(lastPatScale) && lastPatScale > 0 ? lastPatScale : 1.0);
    }
    let ppt = +(1 / Math.max(0.1, drsScale)).toFixed(3);
    if (path === 'sphere-gl' && Number.isFinite(bi.ppt) && bi.ppt > 0) {
      ppt = +bi.ppt.toFixed(3);
    } else if (path === 'domain-gl') {
      if (Number.isFinite(bi.ppt) && bi.ppt > 0) {
        ppt = +Math.max(bi.ppt, 1 / Math.max(0.1, drsScale)).toFixed(3);
      } else if (Number.isFinite(bi.atlasPpt) && bi.atlasPpt > 0) {
        ppt = +Math.max(1 / bi.atlasPpt, 1 / Math.max(0.1, drsScale)).toFixed(3);
      }
    }
    const scale = +Math.min(1, Math.max(0.05, Math.min(drsScale, ppt > 1 ? 1 / ppt : 1))).toFixed(3);
    const domainStretched = path === 'domain-gl' && ppt > 1.15;
    const sphereStretched = path === 'sphere-gl' && ppt > 1.15;
    // The domain painter bakes the original curves once. A speed hint
    // alone changes neither its sampling nor the resolution of its target.
    const drsActive = drsScale < 0.985 || (path !== 'domain-gl' && (lastDrsTier > 0 || lastLod >= 0.25));
    const poolReduced = (path === '2d-blur' || path === '2d') && lastPatScale < 0.985;
    const causes = [];
    if (drsActive && !poolReduced) causes.push('drs');
    if (poolReduced) causes.push('2d-pool');
    const coarseCollar = lastCoarseCollar || (path !== 'domain-gl' && lastLod >= 0.25);
    if (coarseCollar) causes.push('coarse-collar');
    if (domainStretched) causes.push('domain-stretch');
    if (sphereStretched) causes.push('sphere-tex');
    if (reprojected) causes.push('reproj');
    const reduced = causes.length > 0;
    return {
      reduced,
      scale,
      ppt,
      drsTier: lastDrsTier | 0,
      coarseCollar,
      domainStretched,
      reprojected,
      renderPath: path,
      source: reduced ? causes.join(',') : 'full',
    };
  };
  D.renderPath = () => lastRenderPath;
  D.kickGlProbe = (meta = null) => (chainGL && typeof chainGL.kickPixelProbe === 'function' ? chainGL.kickPixelProbe(meta) : false);
  /** Marks that a pen was told, on this canvas after all: the shutter did not take the frame, or the pen has letters. */
  D.paintMarks = (pen) => { resetBaseCtx(); c2RimKey = ''; pen.replay(baseCtx); return baseCtx.canvas; };
  D.clearGlFrameDrawn = () => { if (chainGL && typeof chainGL.clearDefaultFboDrawn === 'function') chainGL.clearDefaultFboDrawn(); };
  D.pollGlProbe = () => (chainGL && typeof chainGL.pollPixelProbe === 'function' ? chainGL.pollPixelProbe() : null);
  D.hasGlProbePending = () => !!(chainGL && typeof chainGL.hasPixelProbePending === 'function' && chainGL.hasPixelProbePending());
  D.isGlActive = () => !!(chainGL && typeof chainGL.isReady === 'function' && chainGL.isReady() && typeof chainGL.isActive === 'function' && chainGL.isActive());
  D.getGpuMetrics = () => (D.isGlActive() && typeof chainGL.getGpuMetrics === 'function' ? chainGL.getGpuMetrics() : null);
  D.Rpx = () => { ensureSize(); return Rpx; };
  D.paintView = () => {
    ensureSize();
    const G = D.kind === 'H' ? geom() : null;
    const Gs = D.kind === 'S' ? sphereGeom() : null;
    const Ge = D.kind === 'E' && D.euclidChart !== 'plane' ? D.euclidGeom() : null;
    return {
      kind: D.kind,
      chart: D.kind === 'S' ? D.sphereChart : D.kind === 'E' ? D.euclidChart : D.chart,
      W,
      H,
      zoom: D.zoom,
      originScale: G ? G.originScale : Gs ? Gs.originScale : Ge ? Ge.originScale : D.scaleE,
      scaleE: D.scaleE,
      Rpx,
      cx,
      cy,
      geom: G,
      sphereGeom: Gs,
      euclidGeom: Ge,
      scaleAt: (p) => (G ? chartScaleAt(G, p) : Gs ? ((Gs.chartId === 3 || Gs.chartId === 4) ? scaleSphereCompat(Gs, p) : sphereScaleAt(Gs, p)) : Ge ? euclidScaleAt(Ge, p) : D.scaleE),
      targetPx: Math.max(11, Math.min(20, 0.028 * Math.min(W, H))),
    };
  };
  D.apply = apply;
  return D;
}
