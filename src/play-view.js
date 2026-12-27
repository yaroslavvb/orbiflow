// play-view.js — the picture as Play asks about it: which view it is, so as to know it again, and how fast Play goes in it.
//
//   playViewKey(m)              the surface with its numbers, and the chart it is on
//   playPoseSig(m)              how the picture stands there; playViewSig(m) is the part of it that the surface's own state has
//   playCacheKey(m, chart, …)   both, as a line that was worked out is kept by
//   euclidChart()               which chart a flat surface is on
//   onBall(), onMap()           a flat surface on Riemann's sphere; a round one on a map that covers the plane (a sheet)
//   riemannViewOf()             how Riemann's sphere is turned; null where the pattern is on another chart
//   inRing(), ringKappaNow()    a frieze closed to a ring, and how many of its units go to a radian there
//   playPxPerUnit(m, line)      how many pixels the middle of the picture goes for one unit of a slide along the line
//   goSpeed(line)               Play's pace along it, in units a second

import { isHalfPlane } from './plan-pattern.js';
import { RING_KAPPA, euclidScaleAt, unprojectEuclid } from './euclid-chart.js';
import { ballOf, onTheBall } from './ball-near.js';
import { cross3 } from './gl-math.js';
import { ZOOM_MAX } from './chart-common.js';
import { exactRate } from './play-path.js';
import { TC_PERIOD } from './tc-store.js';
import { flowAt } from './play-keep.js';
import { inv } from './hyp.js';
import { encode } from './model.js';
import { PLAY } from './play-numbers.js';
import { goingSlide } from './play-state.js';
import { UHP_ID, PLANE_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';
import { isSheetChart } from './chart-kinds.js';

const round9 = (v) => {
  const r = Math.round(v * 1e9) / 1e9;
  return r === 0 ? 0 : r;
};

export function playViewSig(m) {
  if (!m || !m.st || !Array.isArray(m.st.view)) return '';
  const root = Number.isFinite(m.st.root) ? m.st.root : 0;
  return `${root}:${m.st.view.map(round9).join(',')}`;
}

export function playCacheKey(m, chartKind, uhpAngle = 0) {
  if (!m || m.kind === 'B') return '';
  const a = m.kind === 'H' && isHalfPlane(chartKind) ? round9(uhpAngle) : 0;
  return `${encode(m)}|${chartKind}|${a}|${playViewSig(m)}`;
}

/** Riemann's sphere as a flat picture's geometry has it turned; null on another chart. */
const riemannViewIn = (ge) => (ge && ge.chartId === RIEMANN_ID && Array.isArray(ge.riemannView) && ge.riemannView.length === 9 ? ge.riemannView : null);

/** A number of pixels, or 0 for none. */
const orNone = (px) => (px > 0 ? px : 0);

function pxHyperbolic(pv, line) {
  const G = pv.geom, scale = G && G.originScale > 0 ? G.originScale : pv.originScale;
  return scale > 0 ? scale * timesMiddle(G, line) : 0;
}

/** How many times as fast as the line's own points the middle of the picture goes. */
function timesMiddle(G, line) {
  if (line && line.horo && line.X) return Math.max(1e-4, line.X[2]);
  if (line && line.orbit && line.p) return Math.max(0.5, Math.hypot(line.p[0], line.p[1]));
  if (!(G && G.chartId !== UHP_ID && line && line.F && !line.lead)) return 1;
  const fl = flowAt(line.F, line.Fi || inv(line.F)), sp = Math.hypot(fl[0], fl[1]);
  return Number.isFinite(sp) && sp > 1 ? sp : 1;
}

function pxRound(pv, line) {
  const Gs = pv.sphereGeom;
  if (Gs && isSheetChart(Gs.chartId)) return orNone(line && !line.pan ? Gs.originScale : Gs.S);
  return orNone(Gs && Gs.originScale > 0 ? Gs.originScale : pv.originScale);
}

export function createPlayView({ deps, state }) {
  const playViewKey = (m) => {
    if (!m || m.kind === 'B') return '';
    const ck = typeof deps.getChartKind === 'function' ? deps.getChartKind() : '';
    const sc = typeof deps.getSphereChart === 'function' ? deps.getSphereChart() : '';
    const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : '';
    const ua = m.kind === 'H' && isHalfPlane(ck) && typeof deps.getUhpAngle === 'function' ? round9(deps.getUhpAngle()) : 0;
    return `${m.kind}|${encode(m)}|${ck}|${sc}|${ec}|${ua}`;
  };

  const euclidChart = () => (typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : 'plane');
  const onBall = () => euclidChart() === 'riemann';
  const onMap = () => typeof deps.getSphereChart === 'function' && isSheetChart(deps.getSphereChart());

  const riemannViewOf = () => {
    const disc = deps.getDisc();
    if (!disc) return null;
    return (typeof disc.euclidGeom === 'function' && riemannViewIn(disc.euclidGeom()))
      || (typeof disc.paintView === 'function' && riemannViewIn(disc.paintView()?.euclidGeom))
      || null;
  };

  const playPoseSig = (m) => {
    const base = playViewSig(m);
    if (m && m.kind === 'S' && m.st && Array.isArray(m.st.peircePan)) {
      return `${base}|${round9(m.st.peircePan[0])},${round9(m.st.peircePan[1])}`;
    }
    if (m && m.kind === 'E') {
      const rv = riemannViewOf();
      if (rv) return `${base}|${rv.map(round9).join(',')}`;
    }
    return base;
  };

  const inRing = () => {
    const m = deps.page.view.m;
    return !!m && m.kind === 'E' && deps.isFrieze(m) && euclidChart() === 'ring';
  };

  const ringKappaNow = () => {
    const disc = deps.getDisc?.();
    const ge = disc && typeof disc.euclidGeom === 'function' ? disc.euclidGeom() : null;
    return ge && ge.ringKappa > 0 ? ge.ringKappa : RING_KAPPA;
  };

  function playPxPerUnit(m, line = null) {
    const disc = deps.getDisc();
    const pv = disc && typeof disc.paintView === 'function' ? disc.paintView() : null;
    if (!pv || !m || m.kind === 'B') return 0;
    return m.kind === 'H' ? pxHyperbolic(pv, line) : m.kind === 'S' ? pxRound(pv, line) : pxFlat(m, pv, line);
  }

  function pxFlat(m, pv, line) {
    const Ge = pv.euclidGeom, onChart = !!Ge && Ge.chartId !== PLANE_ID;                // (the plane itself is chart 0)
    const scale = orNone(onChart ? Ge.originScale : pv.scaleE);
    if (line && line.orbit && line.orbitAt) return scale && scale * Math.max(0.5, Math.hypot(line.orbitAt[0], line.orbitAt[1]));
    if (onChart && Ge.chartId === RING_ID) return Ge.ringMid > 0 && Ge.ringKappa > 0 ? Ge.ringMid / Ge.ringKappa : 0;
    if (!deps.isRosette(m) || (onChart && Ge.chartId !== RIEMANN_ID)) return scale;
    return onChart ? orNone(0.55 * Ge.Rpx) : orNone(0.5 * pv.Rpx);
  }

  /**
   * What a named generator's pace is multiplied by far in on Riemann's sphere. Its period goes by in Play's own time at any zoom (goSpeed), and that was said of pictures that ended at 8 times: the middle of one a thousand times in went by at some
   * 100,000 px a second. So from 8 on it goes as many px a second as it goes there; and a turn about a place that is in the picture or near it, infinity too, as fast as ever, for no corner of the picture goes farther then than half of its diagonal.
   */
  function shareDeep(line) {
    const disc = deps.getDisc(), G = typeof disc?.paintView === 'function' ? disc.paintView()?.euclidGeom : null;
    if (!riemannViewIn(G) || !(G.zoom > ZOOM_MAX)) return 1;
    const { p, s2 } = unprojectEuclid(G, ...onTheBall(ballOf(G), 0.5 * G.W, 0.5 * G.H)), at = line.orbit && line.orbitAt;
    const way = line.axis ? Math.hypot(...cross3(line.axis, s2)) * G.Rpx : at ? Math.hypot(p[0] - at[0], p[1] - at[1]) * euclidScaleAt(G, p) : G.Rpx;   // (how far the middle goes in a turn of 1, px)
    return Math.min(1, Math.max(ZOOM_MAX / G.zoom, (0.5 * Math.hypot(G.W, G.H)) / way));
  }

  const goSpeed = (line = null) => {
    const m = deps.page.view.m;
    const ref = line || goingSlide(state);
    const rate = Math.abs(exactRate(state.path.rate));
    // Named generators traverse 1 generator period per base animation period (TC_PERIOD) at 1x,
    // completely decoupled from zoom and viewport pixel scale (n-1216-123314, n-1217-123109), but far in on Riemann's sphere.
    if (typeof state.path.dir === 'string' && ref) {
      const genLen = ref.genLen > 0 ? ref.genLen : ref.len;
      if (genLen > 0 && Number.isFinite(genLen)) {
        return ((rate * genLen) / TC_PERIOD) * shareDeep(ref);
      }
    }
    const pxPer = playPxPerUnit(m, ref);
    return pxPer > 0 ? (rate * PLAY.PX_PER_SEC) / pxPer : rate * PLAY.V * (inRing() ? ringKappaNow() * PLAY.RING : 1) * chartPace(m);
  };

  /** What the pace is multiplied by on each chart, where the picture cannot say its pixels. */
  function chartPace(m) {
    const chartKind = deps.page.view.chartKind;
    if (m && m.kind === 'H') return isHalfPlane(chartKind) ? PLAY.UHP : chartKind === 'band' ? PLAY.BAND : 1;
    if (m && m.kind === 'S') return !onMap() ? 1 : deps.isFluidy() ? 1.6 : 0.9;
    return m && m.kind === 'E' && deps.isFluidy() && !deps.isRosette(m) ? PLAY.INK_FLAT : 1;
  }

  return { playViewKey, euclidChart, onBall, onMap, riemannViewOf, playPoseSig, inRing, ringKappaNow, playPxPerUnit, goSpeed };
}
