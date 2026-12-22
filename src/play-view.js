// play-view.js — the picture as Play asks about it: which view it is, so as to know it again, and how fast Play goes in it.
//
//   playViewKey(m)              the surface with its numbers, and the chart it is on
//   playPoseSig(m)              how the picture stands there; playViewSig(m) is the part of it that the surface's own state has
//   playCacheKey(m, chart, …)   both, as a line that was worked out is kept by
//   euclidChart(), sphereChart()    which chart a flat surface is on, and a round one
//   riemannViewOf()             how Riemann's sphere is turned; null where the pattern is on another chart
//   inRing(), ringKappaNow()    a frieze closed to a ring, and how many of its units go to a radian there
//   playPxPerUnit(m, line)      how many pixels the middle of the picture goes for one unit of a slide along the line
//   goSpeed(line)               Play's pace along it, in units a second

import { isHalfPlane } from './plan-pattern.js';
import { RING_KAPPA } from './euclid-chart.js';
import { exactRate } from './play-path.js';
import { TC_PERIOD } from './tc-store.js';
import { flowAt } from './play-keep.js';
import { inv } from './hyp.js';
import { encode } from './model.js';
import { PLAY } from './play-numbers.js';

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
  const sphereChart = () => (typeof deps.getSphereChart === 'function' ? deps.getSphereChart() : 'globe');

  const riemannViewOf = () => {
    const disc = deps.getDisc();
    if (!disc) return null;
    if (typeof disc.euclidGeom === 'function') {
      const ge = disc.euclidGeom();
      if (ge && ge.chartId === 2 && Array.isArray(ge.riemannView) && ge.riemannView.length === 9) return ge.riemannView;
    }
    if (typeof disc.paintView === 'function') {
      const pv = disc.paintView();
      const ge = pv && pv.euclidGeom;
      if (ge && ge.chartId === 2 && Array.isArray(ge.riemannView) && ge.riemannView.length === 9) return ge.riemannView;
    }
    return null;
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
    if (m.kind === 'H') {
      const G = pv.geom;
      const base = G && G.originScale > 0 ? G.originScale : pv.originScale;
      if (!(base > 0)) return 0;
      let flow = 1;
      if (line && line.horo && line.X) {
        flow = Math.max(1e-4, line.X[2]);
      } else if (line && line.orbit && line.p) {
        flow = Math.max(0.5, Math.hypot(line.p[0], line.p[1]));
      } else if (G && G.chartId !== 1 && line && line.F && !line.lead) {
        const fl = flowAt(line.F, line.Fi || inv(line.F));
        const sp = fl ? Math.hypot(fl[0], fl[1]) : 1;
        if (Number.isFinite(sp) && sp > 1) flow = sp;
      }
      return base * flow;
    }
    if (m.kind === 'S') {
      const Gs = pv.sphereGeom;
      if (Gs && Gs.chartId === 2) {
        const base = line && !line.pan ? Gs.originScale : Gs.S;
        return base > 0 ? base : 0;
      }
      const base = Gs && Gs.originScale > 0 ? Gs.originScale : pv.originScale;
      return base > 0 ? base : 0;
    }
    if (m.kind === 'E') {
      const Ge = pv.euclidGeom;
      if (line && line.orbit && line.orbitAt) {
        const base = Ge && Ge.chartId !== 0 ? (Ge.originScale > 0 ? Ge.originScale : 0) : (pv.scaleE > 0 ? pv.scaleE : 0);
        if (!(base > 0)) return 0;
        return base * Math.max(0.5, Math.hypot(line.orbitAt[0], line.orbitAt[1]));
      }
      if (Ge && Ge.chartId !== 0) {
        if (Ge.chartId === 3) return Ge.ringMid > 0 && Ge.ringKappa > 0 ? Ge.ringMid / Ge.ringKappa : 0;
        if (Ge.chartId === 2 && deps.isRosette(m)) return Ge.Rpx > 0 ? 0.55 * Ge.Rpx : 0;
        return Ge.originScale > 0 ? Ge.originScale : 0;
      }
      if (deps.isRosette(m)) return pv.Rpx > 0 ? 0.5 * pv.Rpx : 0;
      return pv.scaleE > 0 ? pv.scaleE : 0;
    }
    return 0;
  }

  const goSpeed = (line = null) => {
    const m = deps.page.view.m;
    const ref = line || (state.play && state.play.kind === 'go' ? state.play : null);
    const rate = Math.abs(exactRate(state.path.rate));
    // Named generators traverse 1 generator period per base animation period (TC_PERIOD) at 1x,
    // completely decoupled from zoom and viewport pixel scale (n-1216-123314, n-1217-123109).
    if (typeof state.path.dir === 'string' && ref) {
      const genLen = ref.genLen > 0 ? ref.genLen : ref.len;
      if (genLen > 0 && Number.isFinite(genLen)) {
        return (rate * genLen) / TC_PERIOD;
      }
    }
    const pxPer = playPxPerUnit(m, ref);
    if (pxPer > 0) return (rate * PLAY.PX_PER_SEC) / pxPer;
    const chartKind = deps.page.view.chartKind;
    const sphereChart = deps.getSphereChart();
    const fluidy = deps.isFluidy();
    const isRosette = deps.isRosette(m);
    return rate * PLAY.V * (inRing() ? ringKappaNow() * PLAY.RING : 1) * (
      m && m.kind === 'H' && isHalfPlane(chartKind)
        ? PLAY.UHP
        : m && m.kind === 'H' && chartKind === 'band'
          ? PLAY.BAND
        : (m && m.kind === 'S' && sphereChart === 'peirce')
          ? (fluidy ? 1.6 : 0.9)
          : isRosette
            ? 1
            : fluidy && m && m.kind === 'E'
              ? PLAY.INK_FLAT
              : 1
    );
  };

  return { playViewKey, euclidChart, sphereChart, riemannViewOf, playPoseSig, inRing, ringKappaNow, playPxPerUnit, goSpeed };
}
