// disc-paint-sphere.js — Bad ('B') orbifold holonomy obstruction diagram and Spherical ('S')
// globe / stereographic / Peirce 2D canvas painting extracted from disc.js.

import { sheetOf, sheetCopies, onKnot } from './sphere-chart.js';
import { createSphereDrawer, paintSphereNamePills, paintStereoWeave, paintStereoCollars, inOrder, recordSphereMark, laySphereMarks, drawSphereDiscRim, projectSphereCompat, strokeSphereDashes, cutAtLimb, chosenOn, chosenLine, movesNow } from './sphere-draw.js';
import { GLOBE_ID } from './chart-ids.js';
import { MARK_REACH, markMost, markRefScale, mirrorInk, glideInk, dashPen, glowInk } from './marks.js';
import { sphereMarkAxes, globeMarkRadius, chartMarkSize, roomOnBall } from './sphere-marks.js';
import { sphereDashSpec, traceSphereGlobeDashes } from './sphere-dashes.js';
import { roundOutline, noteSpan, shutAt, edgeInk, outlinesFirst, conesByFeature, collarPlaces, strokeRim } from './paint-2d.js';
import { createCopyLabelChooser } from './copy-labels.js';
import { apply3, mul3 } from './gl-math.js';
import { sphereSceneWithout } from './gen-omit.js';

const TAU = 2 * Math.PI;
const rpxBaseOf = (W, H, Rpx, zoom) => {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return Rpx > 0 ? Rpx / z : Math.max(10, (0.94 * Math.min(W, H)) / 2);
};

/** Which way round its own middle a piece of the globe goes, seen from outside: 1 against the clock, −1 with it. */
function turnOf(w) {
  let x = 0, y = 0, z = 0, cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < w.length; i++) {
    const a = w[i], b = w[(i + 1) % w.length];
    x += a[1] * b[2] - a[2] * b[1]; y += a[2] * b[0] - a[0] * b[2]; z += a[0] * b[1] - a[1] * b[0];
    cx += a[0]; cy += a[1]; cz += a[2];
  }
  return Math.sign(x * cx + y * cy + z * cz);
}

/**
 * The rim of the globe from where a piece goes behind it (prev) to where it comes back (cur). sense: which way round the piece itself goes (turnOf): the rim is then gone along that way,
 * with the piece on its inner side. Told by the middle of what lies behind instead, a piece that has one corner there took the whole rim, and one tone filled the globe. (0: a piece the
 * rim cuts more than once, which goes by that middle)
 */
function addLimbArc(path, prev, cur, w, m, cx, cy, Rpx, sense = 0) {
  const angA = Math.atan2(-prev.p[1], prev.p[0]), angB = Math.atan2(-cur.p[1], cur.p[0]);
  if (sense) {
    // (round nothing, by a hair the wrong way, it would go all round)
    const sweep = (((sense > 0 ? angA - angB : angB - angA) % TAU) + TAU) % TAU;
    if (sweep > TAU - 1e-6 || sweep < 1e-9) path.lineTo(cx + Rpx * cur.p[0], cy - Rpx * cur.p[1]); else path.arc(cx, cy, Rpx, angA, angB, sense > 0);
    return;
  }
  let d = angB - angA;
  while (d > Math.PI) d -= TAU;
  while (d <= -Math.PI) d += TAU;
  let ccw = d < 0, mx = 0, my = 0;
  for (let k = (prev.idx + 1) % m; k !== (cur.idx + 1) % m; k = (k + 1) % m) {
    mx += w[k][0]; my += w[k][1];
  }
  if (mx * mx + my * my > 1e-10) {
    const angM = Math.atan2(-my, mx);
    const ccwSpan = ((angA - angB) % TAU + TAU) % TAU;
    const midFromA = ((angA - angM) % TAU + TAU) % TAU;
    ccw = midFromA <= ccwSpan + 1e-4;
  }
  path.arc(cx, cy, Rpx, angA, angB, ccw);
}

/**
 * Draw a Thurston bad orbifold ('B') lifted-cover holonomy obstruction diagram onto `ctx`.
 */
function paintBadOrbifold(ctx, { o, W, H, cx, cy, Rpx, dark, ground, ink }) {
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, W, H);
  const bd = o.bad;
  if (!bd) return;
  const rG = Math.max(24, Rpx * 0.72);
  const gx = (u) => cx + rG * u, gy = (v) => cy - rG * v;
  const trace = (pts) => {
    ctx.beginPath();
    for (let j = 0; j < pts.length; j++) {
      const px = gx(pts[j][0]), py = gy(pts[j][1]);
      if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
  };
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // Soft backdrop sphere
  const bgGrad = ctx.createRadialGradient(cx - 0.25 * rG, cy - 0.25 * rG, 0.08 * rG, cx, cy, rG * 1.06);
  bgGrad.addColorStop(0, dark ? '#22322f' : '#ffffff');
  bgGrad.addColorStop(1, dark ? '#131d1b' : '#dfeae7');
  ctx.beginPath(); ctx.arc(cx, cy, rG * 1.02, 0, TAU); ctx.fillStyle = bgGrad; ctx.fill();
  ctx.lineWidth = 1.2; ctx.strokeStyle = dark ? '#4d5d5a' : '#8aa09c'; ctx.stroke();
  // Wedges of the lifted cover
  const wedgeCols = dark
    ? ['rgba(86,180,233,0.22)', 'rgba(213,94,0,0.20)', 'rgba(0,158,115,0.22)', 'rgba(204,121,167,0.22)']
    : ['rgba(0,114,178,0.16)', 'rgba(213,94,0,0.14)', 'rgba(0,158,115,0.16)', 'rgba(136,46,114,0.14)'];
  const strokeW = dark ? 'rgba(210,224,220,0.42)' : 'rgba(40,56,64,0.34)';
  for (let i = 0; i < (bd.wedges || []).length; i++) {
    const w = bd.wedges[i], pts = w.pts || w;
    if (!pts || pts.length < 3) continue;
    trace(pts);
    ctx.closePath();
    ctx.fillStyle = w.color || wedgeCols[i % wedgeCols.length];
    ctx.fill();
    ctx.lineWidth = 1.0; ctx.strokeStyle = strokeW; ctx.stroke();
  }
  // Mirror walls (for *p, *pq)
  if (bd.mirrorWalls && bd.mirrorWalls.length) {
    ctx.strokeStyle = dark ? '#f26d6d' : '#c62828';
    ctx.lineWidth = 2.4;
    for (const seg of bd.mirrorWalls) {
      const pts = seg.pts || seg;
      if (!pts || pts.length < 2) continue;
      trace(pts);
      ctx.stroke();
    }
  }
  // Holonomy collision arc
  if (bd.collisionArc && bd.collisionArc.length >= 2) {
    ctx.save();
    ctx.strokeStyle = dark ? '#ffab40' : '#d84315';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 4]);
    trace(bd.collisionArc);
    ctx.stroke();
    ctx.restore();
  }
  // Poles
  const drawPole = (pole, col) => {
    if (!pole) return;
    const px = gx(pole.x ?? pole[0] ?? 0), py = gy(pole.y ?? pole[1] ?? 0);
    ctx.beginPath(); ctx.arc(px, py, 6.2, 0, TAU);
    ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = 1.6; ctx.strokeStyle = ground; ctx.stroke();
    if (pole.label) {
      ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const ly = py < cy ? py - 15 : py + 15;
      ctx.fillStyle = ink; ctx.fillText(pole.label, px, ly);
    }
  };
  drawPole(bd.topPole, o.colors[0] || '#0072B2');
  drawPole(bd.botPole, o.colors[1] || '#D55E00');
  // Title & caption
  ctx.textAlign = 'center';
  ctx.fillStyle = ink;
  ctx.font = '600 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  if (bd.title) ctx.fillText(bd.title, cx, Math.max(20, cy - rG - 22));
  ctx.fillStyle = dark ? 'rgba(232,232,238,0.78)' : 'rgba(34,34,42,0.75)';
  ctx.font = '500 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const cap = bd.caption || bd.subtitle || '';
  if (cap) {
    const maxW = Math.max(180, W - 28);
    const words = cap.split(/\s+/), linesT = [];
    let cur = '';
    for (const wd of words) {
      const nxt = cur ? cur + ' ' + wd : wd;
      if (ctx.measureText(nxt).width > maxW && cur) { linesT.push(cur); cur = wd; } else cur = nxt;
    }
    if (cur) linesT.push(cur);
    const baseY = Math.min(H - 12 - (linesT.length - 1) * 15, cy + rG + 24);
    linesT.slice(0, 3).forEach((ln, idx) => ctx.fillText(ln, cx, baseY + idx * 15));
  }
  ctx.restore();
}

/** The globe's mirrors and glides in their dashes; `view` turns a scene that is not turned already. Was any seen? */
function strokeGlobeLines(ctx, sc, view, o, { W, H, cx, cy, Rpx, dark, isFluid }) {
  const rpxBase = rpxBaseOf(W, H, Rpx, o.zoom), most = markMost(W, H);
  let any = false;
  for (let glide = 0; glide < 2; glide++) {
    const circles = glide ? sc.glides : sc.mirrors && sc.mirrors.length ? sc.mirrors : sc.segs;
    if (!circles || !circles.length) continue;
    const path = new Path2D();
    if (!traceSphereGlobeDashes(path, circles, view, cx, cy, Rpx, sphereDashSpec(rpxBase, glide ? 'glide' : 'mirror', most), movesNow(o))) continue;
    strokeSphereDashes(ctx, path, dashPen(isFluid, most), glide ? glideInk(dark, isFluid) : o.mirrorInk || mirrorInk(dark, isFluid), chosenLine(o) ? glowInk(dark) : null);
    any = true;
  }
  return any;
}

/**
 * The light on the globe, over what is painted there, as the card's picture has it (sphere-gl-shaders.js, GLOBE_LIGHT_GLSL). It falls on one place, LIT, and by the distance from that, in the ball's radii, an ink is brighter than its own (SHINE: laid
 * by 'color-dodge', which divides by what is left of one) or has black over it (SHADE). These are of the night; by day there is less of both.
 */
const LIT = [-0.184, 0.211], SHINE = [[0, 0.09], [0.2, 0.075], [0.4, 0.047], [0.7, 0]], SHADE = [[0.6, 0], [0.7, 0.015], [0.85, 0.106], [1, 0.246], [1.15, 0.298]];
function lightGlobe(ctx, cx, cy, Rpx, dark) {
  const x = cx + LIT[0] * Rpx, y = cy - LIT[1] * Rpx, far = SHADE.at(-1)[0];
  const lay = (stops, byDay, ink) => {
    const light = ctx.createRadialGradient(x, y, 0, x, y, far * Rpx);
    for (const [r, much] of stops) light.addColorStop(r / far, ink(dark ? much : byDay * much));
    ctx.fillStyle = light; ctx.fillRect(cx - Rpx, cy - Rpx, 2 * Rpx, 2 * Rpx);
  };
  ctx.save(); ctx.globalCompositeOperation = 'color-dodge';
  lay(SHINE, 0.7, (much) => { const g = Math.round(255 * much); return `rgb(${g},${g},${g})`; });
  ctx.restore();
  lay(SHADE, 0.47, (much) => `rgba(0,0,0,${much.toFixed(3)})`);
}

/**
 * Create a stateful spherical/bad 2D canvas painter holding per-disc scratch buffers
 * and the stereographic/Peirce drawer instance.
 */
export function createSpherePainter(labelTracker) {
  const labelChooser = createCopyLabelChooser();
  const drawSphereProjected = createSphereDrawer(labelTracker, labelChooser);
  let s2x = new Float64Array(64), s2y = new Float64Array(64);
  const _outP = [0, 0, 0], _pq = [0, 0];

  /** The marks on the half of the globe that is turned to the eye, counted in `stats` and noted in `list` for laySphereMarks, each where it is given. */
  function globeMarks(sc, view, orders, { cx, cy, Rpx, most }, stats, list = null) {
    const cones = sc?.cones || [], room = roomOnBall(cones), full = globeMarkRadius(Rpx, most);
    for (const c of cones) {
      if (!c.p) continue;
      const p = view ? apply3(view, c.p) : c.p;
      if (p[2] <= 0) continue;
      const T = view && c.T ? mul3(view, c.T) : c.T;
      const ord = orders ? orders[c.f] : (c.order || 0);
      recordSphereMark(stats, list, most, c, ord, cx + Rpx * p[0], cy - Rpx * p[1], Math.min(full, room[c.f] * Rpx), sphereMarkAxes(null, T, p), p[2]);
    }
    return list;
  }

  /**
   * Populate `markStats` after WebGL2 renders a spherical chart (globe / stereo / peirce).
   */
  function computeSphereGLMarkStats({ o, refSc, useViewOnRef, viewS, sphereChart, G, W, H, cx, cy, Rpx, marksOff, markStats }) {
    if (marksOff || o.motion || !refSc.cones) return;
    const ordsS = o.orders || null, most = markMost(W, H), out = MARK_REACH * most, room = roomOnBall(refSc.cones);
    if (sphereChart === 'globe') {
      globeMarks(refSc, useViewOnRef ? viewS : null, ordsS, { cx, cy, Rpx, most }, markStats);
    } else if (sphereChart === 'stereo' || sphereChart === 'projdisc' || sphereChart === 'lambert') {
      const zLim = sphereChart === 'projdisc' ? -0.02 : (sphereChart === 'lambert' ? -0.995 : G.zCut);
      const kRefS = markRefScale('S', G);
      for (const c of refSc.cones) {
        if (!c.p) continue;
        const p = useViewOnRef ? apply3(viewS, c.p) : c.p;
        if (p[2] < zLim) continue;
        projectSphereCompat(G, p, _outP);
        const px = _outP[0], py = _outP[1], k = _outP[2];
        if (px < -out || px > W + out || py < -out || py > H + out) continue;
        const ord = ordsS ? ordsS[c.f] : (c.order || 0);
        const rRes = chartMarkSize(k, kRefS, most);
        if (!(rRes.alpha > 0)) continue;
        const T = c.T && useViewOnRef ? mul3(viewS, c.T) : c.T;
        recordSphereMark(markStats, null, most, c, ord, px, py, Math.min(rRes.r, room[c.f] * k), sphereMarkAxes(G, T, p), 1, rRes.alpha);
      }
    } else {
      // (a sheet: Peirce's square, Lee's triangle, Mercator's strip. A mark stands at every copy of the ball in sight)
      const sheet = sheetOf(G.chartId), markTiles = sheetCopies(G, sheet.reach);
      const kRefP = markRefScale('S', G);
      for (const c of refSc.cones) {
        if (!c.p) continue;
        const p = useViewOnRef ? apply3(viewS, c.p) : c.p;
        const onBranch = onKnot(G.chartId, p, 1e-5);
        if (onBranch && !sheet.half) continue;             // (an end of Mercator's strip)
        sheet.fromBall(p, _pq);
        const u0 = _pq[0], v0 = _pq[1];
        const k = G.S * sheet.scaleAt(p), rRes = chartMarkSize(k, kRefP, most);
        if (!(rRes.alpha > 0)) continue;
        const r = Math.min(rRes.r, room[c.f] * k);
        const ord = ordsS ? ordsS[c.f] : (c.order || 0);
        for (let ti = 0; ti < markTiles.length; ti++) {
          const tile = markTiles[ti];
          if (onBranch && !tile.even) continue;
          const s = tile.s;
          const px = G.cx + G.S * (tile.u + s * u0 + G.ox), py = G.cy - G.S * (tile.v + s * v0 + G.oy);
          if (px < -out || px > W + out || py < -out || py > H + out) continue;
          recordSphereMark(markStats, null, most, c, ord, px, py, r, null, 1, rRes.alpha);
        }
      }
    }
  }

  /**
   * Paint native-DPR 2D overlays (dashed mirrors, glides, cone marks, and feature name pills)
   * on top of the WebGL2 spherical canvas.
   */
  function paintSphereGLOverlay(ctx, { o, refSc, marksRefSc, useViewOnRef, viewS, nS, sphereChart, G, W, H, cx, cy, Rpx, dark, ground, edge, ink, skipMarksDraw, hasNamesS, rim, commaStats, markStats }) {
    const mRef = marksRefSc || refSc;
    if (!skipMarksDraw) {
      if (sphereChart === 'globe') {
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU); ctx.clip();
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        strokeGlobeLines(ctx, mRef, useViewOnRef ? viewS : null, o, { W, H, cx, cy, Rpx, dark, isFluid: false });
        const most = markMost(W, H);
        laySphereMarks(ctx, globeMarks(mRef, useViewOnRef ? viewS : null, o.orders, { cx, cy, Rpx, most }, null, []), { ink, ground, dark, most, sel: chosenOn(o), moves: movesNow(o) });
        ctx.restore();
      } else {
        let projSc = refSc;
        let projMarksSc = mRef;
        if (useViewOnRef) {
          const rotCircle = (c) => {
            if (!c) return c;
            if (Array.isArray(c)) return c.map((pt) => apply3(viewS, pt));
            return {
              ...c,
              n: c.n ? apply3(viewS, c.n) : c.n,
              e1: c.e1 ? apply3(viewS, c.e1) : c.e1,
              e2: c.e2 ? apply3(viewS, c.e2) : c.e2,
              pts: c.pts ? c.pts.map((pt) => apply3(viewS, pt)) : c.pts,
            };
          };
          const rotScene = (scObj) => ({
            ...scObj,
            view: viewS,
            cones: (scObj.cones || []).map((c) => ({ ...c, p: apply3(viewS, c.p), T: c.T ? mul3(viewS, c.T) : null })),
            segs: (scObj.segs || []).map((seg) => (Array.isArray(seg) ? seg.map((pt) => apply3(viewS, pt)) : seg)),
            mirrors: scObj.mirrors ? scObj.mirrors.map(rotCircle) : undefined,
            glides: (scObj.glides || []).map(rotCircle),
          });
          projSc = rotScene(refSc);
          projMarksSc = mRef === refSc ? projSc : rotScene(mRef);
        }
        // (o.omitGen, which is in markScene already, goes along: a sheet keeps what it has lifted, and tells by it when its marks are others. Until Mon 28 Dec 2026 it did not, and a still sheet had the plain marks of a kind as well while that was lit)
        drawSphereProjected(ctx, G, { ...o, scene: projSc, markScene: projMarksSc, sphereView: viewS, fluid: true, fluidOverlaySkip: false }, { ground, edge, ink, dark, isFluid: true, marksOff: false, roundOutline, commaStats, markStats });
        return;
      }
    }
    if (skipMarksDraw && rim) drawSphereDiscRim(ctx, cx, cy, Rpx, dark, sphereChart === 'projdisc');
    if (!hasNamesS) { labelChooser.clear(); return; }
    const selCS = (o.sel && o.sel.cones) || new Set();
    paintSphereNamePills(ctx, labelChooser, labelTracker, {
      chart: sphereChart, G, W, H, cx, cy, Rpx, viewS, o, nS, selCS, dark, ink,
      cones: refSc.cones || [], useViewOnRef,
      peirceCones: sheetOf(sphereChart) ? (refSc.cones || []) : null,
      markTiles: sheetOf(sphereChart) ? sheetCopies(G, sheetOf(sphereChart).reach) : null,
    });
  }

  /**
   * Paint projected 2D spherical charts (Stereographic or Peirce Quincuncial) via sphere-draw.js.
   */
  function paintSphereProjected(ctx, G, o, opts) {
    drawSphereProjected(ctx, G, o, { ...opts, roundOutline });
  }

  /**
   * Paint the 2D canvas 3D orthographic globe (weave, commas, collars, mirrors, glides, marks, name pills, shading, rim).
   */
  function paintSphereGlobe(ctx, { o, scS, viewS, nS, W = 0, H = 0, cx, cy, Rpx, dark, ground, edge, ink, isFluid, marksOff, rim = true, commaStats, markStats }) {
    const minDim = Math.max(1, Math.min(W > 0 ? W : 2 * cx, H > 0 ? H : 2 * cy));
    const byFS = conesByFeature(scS, nS);
    const selCS = (o.sel && o.sel.cones) || new Set();
    // An outline of the ball as it is filled: cut where it goes behind the globe (Sutherland-Hodgman against z >= 0), and round by the rim's own arc there.
    // (counted: how much of the window it takes is told)
    const traceS2 = (path, pts, M, counted = false) => {
      if (!pts || pts.length < 2) return false;
      const m = pts.length;
      const w = new Array(m);
      let anyFront = false;
      for (let i = 0; i < m; i++) {
        const p = M ? apply3(M, pts[i]) : pts[i];
        w[i] = p;
        if (p[2] >= 0) anyFront = true;
      }
      if (!anyFront) return false;
      const clipped = [];
      for (let i = 0; i < m; i++) {
        const a = w[i], b = w[(i + 1) % m];
        const inA = a[2] >= 0, inB = b[2] >= 0;
        if (inA) clipped.push({ p: a, idx: i, limbEnter: false });
        if (inA !== inB) clipped.push({ p: cutAtLimb(a, b), idx: i, limbEnter: !inA && inB });
      }
      if (clipped.length < 3) return false;
      const sense = clipped.filter((c) => c.limbEnter).length === 1 ? turnOf(w) : 0;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, x0 = 0, y0 = 0;
      for (let i = 0; i < clipped.length; i++) {
        const cur = clipped[i], prev = clipped[(i + clipped.length - 1) % clipped.length];
        const px = cx + Rpx * cur.p[0], py = cy - Rpx * cur.p[1];
        if (counted && Number.isFinite(px) && Number.isFinite(py)) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        if (i === 0) path.moveTo(x0 = px, y0 = py);
        else if (cur.limbEnter && Math.abs(prev.p[2]) < 1e-6 && Math.abs(cur.p[2]) < 1e-6) addLimbArc(path, prev, cur, w, m, cx, cy, Rpx, sense);
        else path.lineTo(px, py);
      }
      const first = clipped[0], last = clipped[clipped.length - 1];
      if (first.limbEnter && Math.abs(last.p[2]) < 1e-6 && Math.abs(first.p[2]) < 1e-6) addLimbArc(path, last, first, w, m, cx, cy, Rpx, sense);
      if (counted && commaStats && maxX >= minX && maxY >= minY) noteSpan(commaStats, minX, maxX, minY, maxY, minDim);
      shutAt(path, x0, y0);
      return true;
    };

    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU);
    if (!isFluid) { ctx.fillStyle = ground; ctx.fill(); }
    ctx.clip();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    const paintSphereCommas2D = () => {
    if (o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
      const byCol = new Map();
      const roundS2 = (path, pts, M) => {
        const m = pts.length;
        if (m < 3) return false;
        if (s2x.length < m) { s2x = new Float64Array(m + 32); s2y = new Float64Array(m + 32); }
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < m; i++) {
          const q = apply3(M, pts[i]);
          if (!(q[2] >= 0)) return false;
          const px = cx + Rpx * q[0], py = cy - Rpx * q[1];
          s2x[i] = px; s2y[i] = py;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        if (commaStats && maxX >= minX && maxY >= minY) noteSpan(commaStats, minX, maxX, minY, maxY, minDim);
        roundOutline(path, s2x, s2y, m);
        return true;
      };
      for (const p of o.sphereCommas.polys) {
        const c3 = apply3(viewS, p.center);
        if (c3[2] < -0.25) continue;
        const own = o.colors[p.colorIdx % Math.max(1, o.colors.length)] || '#0072B2', col = p.edge ? edgeInk(own, edge) : own;
        let path = byCol.get(col);
        if (!path) byCol.set(col, (path = new Path2D()));
        // (one that faces the eye whole: the curve through its points; one the limb cuts: its straight sides, cut)
        if (roundS2(path, p.pts, viewS)) commaStats.round++; else { traceS2(path, p.pts, viewS, true); commaStats.plain++; }
      }
      for (const [col, path] of byCol) { ctx.fillStyle = col; ctx.fill(path); }
    }
    };

    // (the bands of the weave and of the features' strands as the flat charts lay them: this one has all of the ball in front, up to its rim. The light lies on them, and not on the marks, which the card's picture has over it)
    if (!isFluid) {
      const p = { G: { chartId: GLOBE_ID, W, H, cx, cy, Rpx, RpxBase: rpxBaseOf(W, H, Rpx, o.zoom) }, o, ground, edge, dark, viewS, isDisc: true, zCut: -0.02, scS, nS, selCS, fillOf: (path, poly, c) => traceS2(path, poly, c.T) };
      paintStereoWeave(ctx, p);
      inOrder(o, paintSphereCommas2D, () => paintStereoCollars(ctx, p, byFS));
      lightGlobe(ctx, cx, cy, Rpx, dark);
    }

    // 4. Spherical mirror arcs & antipodal glides
    const markScS = (!marksOff && scS && o.omitGen && o.omitGen.omit)
      ? sphereSceneWithout(scS, o.omitGen.omit, o.omitGen.fromMat)
      : scS;
    const stroked = !marksOff && !!markScS && strokeGlobeLines(ctx, markScS, null, o, { W, H, cx, cy, Rpx, dark, isFluid });

    // 5. Spherical cone & corner marks (front hemisphere)
    const most = markMost(W, H), list = marksOff ? [] : globeMarks(markScS, null, o.orders, { cx, cy, Rpx, most }, markStats, []);
    laySphereMarks(ctx, list, { ink, ground, dark, most, colors: isFluid ? o.colors : null, sel: chosenOn(o), moves: movesNow(o) });
    o.onGeneratorDraw?.(stroked || list.length > 0, !!o.marksExposed);

    // Selected cones & feature name pills on front hemisphere when decomposing
    paintSphereNamePills(ctx, labelChooser, labelTracker, {
      chart: 'globe', G: null, W, H, cx, cy, Rpx, viewS, o, nS, selCS, dark, ink, byFS,
    });

    ctx.restore();
    if (rim) strokeRim(ctx, cx, cy, Rpx, 1.3, dark);
  }

  return {
    paintBad: paintBadOrbifold,
    drawSphereDiscRim,
    computeSphereGLMarkStats,
    paintSphereGLOverlay,
    paintSphereProjected,
    paintSphereGlobe,
  };
}
