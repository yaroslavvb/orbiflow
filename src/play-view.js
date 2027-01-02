// play-view.js — the picture as Play asks about it: which view it is, so as to know it again, and how fast Play goes in it.
//
//   playViewKey(m)              the surface with its numbers, and the chart it is on
//   playPoseSig(m)              how the picture stands there; playViewSig(m) is the part of it that the surface's own state has
//   playCacheKey(m, chart, …)   both, as a line that was worked out is kept by
//   standsAt(m), lineStopped(m)  how it stands, for whoever has to know whether it has moved since; and the line that Play stopped on, where it has not, nor the path been given another way
//   pathHere()                   the path, { rate, dir }, as the card and the address have it
//   euclidChart()               which chart a flat surface is on
//   onBall(), onMap()           a flat surface on Riemann's sphere, which Play turns; a round one on a map that covers the plane (a sheet)
//   isFromUnder()               does one look on the end of that ball's axis round which Spin goes with the clock?
//   onInverted()                a flat surface on the inverted plane: Play goes on the plane itself there, round infinity, and that stays where a hand has put it
//   riemannViewOf()             how Riemann's sphere is turned; null where the pattern is on another chart
//   inRing(), ringKappaNow()    a frieze closed to a ring, and how many of its units go to a radian there; onTubeRing(): a tube on its own
//   playPxPerUnit(m, line)      how many pixels the middle of the picture goes for one unit of a slide along the line
//   goSpeed(line)               Play's pace along it, in units a second; paceNow(q, dt, free) that of a slide that goes, in this frame
//   sincePlace(q, p), afterPlace(line, secs, gone)   how long ago a slide left a place, the point p or another, and where one along the line would be as long after its own, at Play's speed (play-legs.js)
//   tiltOf(deps), turnOf(deps)  how far the half-plane stands turned in the picture's frame, and that frame on the screen, radians
//   isAngled(deps, m)           may a way of Play lie at any angle in this view? On the band, a strip and their rings there are two, and in the half-plane its up and its level are the chart's own
//   isOwnView(m)                the same, and on no ball that lies over a plane, nor on a sheet of a ball: in all the charts of which this is true the surface shows one picture, so that a line goes on from one to the next
//   turnedWay(way, by)          a way, [x, y], turned by so much: from the screen into the frame by -turnOf, and back

import { isHalfPlane } from './plan-pattern.js';
import { RING_KAPPA, euclidScaleAt, unprojectEuclid } from './euclid-chart.js';
import { ballOf, onTheBall, placeAt } from './ball-near.js';
import { cross3 } from './gl-math.js';
import { ZOOM_MAX } from './chart-common.js';
import { exactRate } from './play-path.js';
import { TC_PERIOD } from './tc-store.js';
import { flowAt } from './play-keep.js';
import { ORIGIN, apply, inv } from './hyp.js';
import { project, unproject } from './chart.js';
import { motionOf } from './play-ride.js';
import { encode } from './model.js';
import { PLAY } from './play-numbers.js';
import { goingSlide, pathMeant, slideOf } from './play-state.js';
import { createPlayLegs } from './play-legs.js';
import { UHP_ID, PLANE_ID, RIEMANN_ID, RING_ID } from './chart-ids.js';
import { isSheetChart, liesLevel } from './chart-kinds.js';
import { isRingChart } from './ring-chart.js';

export const tiltOf = (deps) => (typeof deps.getUhpAngle === 'function' ? deps.getUhpAngle() : deps.page.view.uhpAngle) || 0;
export const turnOf = (deps) => (typeof deps.getFrameTurn === 'function' ? deps.getFrameTurn() : 0) || 0;
export const isAngled = (deps, m) => (m.kind === 'H' ? !isHalfPlane(deps.page.view.chartKind) && !liesLevel(deps.page.view.chartKind) : m.kind === 'E');
export const turnedWay = ([x, y], by) => { const c = Math.cos(by), s = Math.sin(by); return [c * x - s * y, s * x + c * y]; };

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

/** So many px a unit of the plane takes in the middle of the pane on the inverted plane. */
const pxMiddle = (G) => { const N = ballOf(G); return placeAt(N, ...onTheBall(N, 0.5 * G.W, 0.5 * G.H)).px; };
/** How far the plane's infinity stands from there, px: a unit grows as the square of that. */
const pxToInfinity = (G) => Math.sqrt((pxMiddle(G) * G.RpxBase * G.zoom) / G.cellScale);
/** So many px a unit of the plane takes half the pane's height from infinity (the picture's radius unzoomed), for at infinity itself it takes none; and where a hand has slid infinity farther aside than that, in the pane's middle. */
const pxInverted = (G) => Math.max((G.RpxBase * G.cellScale) / G.zoom, pxMiddle(G));

/** A number of pixels, or 0 for none. */
const orNone = (px) => (px > 0 ? px : 0);

/**
 * A slide's pace is told by the picture's own middle. In the disc, in Klein's and in a radial view that is the chart's, and where the picture is zoomed in beside it, it lies outside of the window: there the pace is told by what is in the
 * window (pxInWindow), and between the two, from the window's edge to half its size beyond, by as much of each. (Until Sun 27 Dec 2026 it was the chart's middle wherever the window was: what one saw went up to twice as fast as it should, and
 * a slide that had set out past 16 times, by a line in the window, all but stood still once the zoom had come out below that. And by the rim of Klein's disc past 16 times, which has one scale along the rim and another across it, it is told so too.)
 */
function pxHyperbolic(pv, line) {
  const G = pv.geom, scale = G && G.originScale > 0 ? G.originScale : pv.originScale, own = scale > 0 ? scale * timesMiddle(G, line) : 0;
  const w = pv.fitW > 0 ? pv.fitW : pv.W, h = pv.H;
  if (!(own > 0) || !G || G.chartId === UHP_ID || !line || line.lead || !(line.F || line.X || line.p) || !(w > 0 && h > 0)) return own;
  const [x, y] = project(G, ORIGIN), out = G.deep?.mode === 3 ? 1 : Math.min(1, (2 * Math.max(0, -x, x - w)) / w + (2 * Math.max(0, -y, y - h)) / h);
  if (!(out > 0)) return own;
  const seen = pxInWindow(G, line, w, h, Math.min(1e-4, 1 / own));
  return seen > 0 ? own + (seen - own) * out : own;
}
/** So many px a unit of the slide takes what stands in the middle of the window; or half of what it takes the fastest place there, where that is more. by: a step to tell it by, of a px or less. */
function pxInWindow(G, line, w, h, by) {
  const S = motionOf({ ...line, Fi: line.Fi || (line.F && inv(line.F)) }, by), goes = (x, y) => {
    const at = unproject(G, x, y); if (!at) return 0;
    const a = project(G, at.p), b = project(G, apply(S, at.p)), px = Math.hypot(b[0] - a[0], b[1] - a[1]) / by;
    return Number.isFinite(px) ? px : 0;
  };
  let most = 0;
  for (const u of [0.02, 0.5, 0.98]) for (const v of [0.02, 0.5, 0.98]) most = Math.max(most, goes(u * w, v * h));
  return Math.max(goes(0.5 * w, 0.5 * h), 0.5 * most);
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

export function createPlayView({ deps, state, getTcBase = () => ({}) }) {
  const playViewKey = (m) => {
    if (!m || m.kind === 'B') return '';
    const ck = typeof deps.getChartKind === 'function' ? deps.getChartKind() : '';
    const sc = typeof deps.getSphereChart === 'function' ? deps.getSphereChart() : '';
    const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : '';
    const ua = m.kind === 'H' && isHalfPlane(ck) && typeof deps.getUhpAngle === 'function' ? round9(deps.getUhpAngle()) : 0;
    return `${m.kind}|${encode(m)}|${ck}|${sc}|${ec}|${ua}`;
  };

  const euclidChart = () => (typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : 'plane');
  const onBall = () => euclidChart() === 'riemann', onInverted = () => euclidChart() === 'inverted';
  const onMap = () => typeof deps.getSphereChart === 'function' && isSheetChart(deps.getSphereChart());

  const riemannViewOf = () => {
    const disc = deps.getDisc();
    if (!disc) return null;
    return (typeof disc.euclidGeom === 'function' && riemannViewIn(disc.euclidGeom()))
      || (typeof disc.paintView === 'function' && riemannViewIn(disc.paintView()?.euclidGeom))
      || null;
  };

  /** The ball under a flat picture shows its other end: infinity's, as on the inverted plane, or since a hand has turned it over. What goes round its axis against the clock goes with it for who looks on that. (The disc keeps the stand of that ball when a round surface is up, whose Spin is about the middle of the view) */
  const isFromUnder = () => deps.page.view.m?.kind === 'E' && (riemannViewOf()?.[8] ?? 1) < 0;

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

  const isOwnView = (m) => (m.kind === 'S' ? !onMap() : isAngled(deps, m) && !(m.kind === 'E' && (onBall() || onInverted())));

  /** (On the hyperbolic plane it is the page's record of the picture's motion, which only a motion changes: the picture's own numbers are others for the same picture once a stop has settled it on another tile) */
  const standsAt = (m) => (m.kind === 'H' ? deps.page.view.gone.join() : playPoseSig(m));
  const lineStopped = (m) => { const was = state.lastStoppedLine; return was && was.dir === pathMeant(state).dir && was.viewKey === playViewKey(m) && was.at === standsAt(m) ? was.line : null; };
  /**
   * At rest too it says where Play will go: the angle that a swipe off a way with a name has led to for as long as the picture stands as Play left it, and from then on the name again. And so it says the name as soon as a slide has set out along that way: the address is written before its first picture.
   * (And where Play waits with the Surface in front and a hand slides the hyperbolic plane there, on what Unfold has laid open, a line is chosen anew once it goes on, play-controller.js, sightChanged, and that is the name's)
   */
  function pathHere() {
    const q = slideOf(state), { held } = state, isSlid = deps.page.view.m?.kind === 'H' && !!held?.q && held.gone !== deps.page.view.gone;
    if (q ? q.named || isSlid : !lineStopped(deps.page.view.m)) state.path = pathMeant(state);
    return state.path;
  }

  const inRing = () => {
    const m = deps.page.view.m;
    return !!m && m.kind === 'E' && deps.isFrieze(m) && euclidChart() === 'ring';
  };

  const ringKappaNow = () => {
    const disc = deps.getDisc?.();
    const ge = disc && typeof disc.euclidGeom === 'function' ? disc.euclidGeom() : null;
    return ge && ge.ringKappa > 0 ? ge.ringKappa : RING_KAPPA;
  };

  /** Is it a surface that is all funnel, on its ring (ring-chart.js)? The picture goes round there and no other way, for under any other motion its repeats would not meet. */
  const onTubeRing = () => deps.page.view.m?.kind === 'H' && isRingChart(deps.page.view.chartKind);

  function playPxPerUnit(m, line = null) {
    const disc = deps.getDisc();
    const pv = disc && typeof disc.paintView === 'function' ? disc.paintView() : null;
    if (!pv || !m || m.kind === 'B') return 0;
    return m.kind === 'H' ? pxHyperbolic(pv, line) : m.kind === 'S' ? pxRound(pv, line) : pxFlat(m, pv, line);
  }

  function pxFlat(m, pv, line) {
    const Ge = pv.euclidGeom, onChart = !!Ge && Ge.chartId !== PLANE_ID;                // (the plane itself is chart 0)
    // (from 8 times on a cell there is so small that at as many px as ever it would go by faster than one can see: it goes as at 8)
    if (onChart && Ge.chart === 'inverted') return line?.axis ? pxToInfinity(Ge) : Math.max(pxInverted(Ge), (Ge.RpxBase * Ge.cellScale) / ZOOM_MAX);
    const scale = orNone(onChart ? Ge.originScale : pv.scaleE);
    if (line && line.orbit && line.orbitAt) return scale && scale * Math.max(0.5, Math.hypot(line.orbitAt[0], line.orbitAt[1]));
    if (onChart && Ge.chartId === RING_ID) return Ge.ringMid > 0 && Ge.ringKappa > 0 ? Ge.ringMid / Ge.ringKappa : 0;
    if (!deps.isRosette(m) || (onChart && Ge.chartId !== RIEMANN_ID)) return scale;
    return onChart ? orNone(0.55 * Ge.Rpx) : orNone(0.5 * pv.Rpx);
  }

  /**
   * What the pace of a way that goes by the print's period is multiplied by far in. The period goes by in Play's own time at any zoom, and that was said of pictures that ended at 8 times: the middle of one a thousand times in went by at some
   * 100,000 px a second. So from 8 on it goes as many px a second as it goes there; and a turn about a place that is in the picture or near it, on Riemann's sphere infinity too, as fast as ever, for no corner of the picture goes farther then
   * than half of its diagonal.
   */
  function shareDeep(line) {
    const pv = deps.getDisc()?.paintView?.(), G = pv?.euclidGeom, m = deps.page.view.m;
    if (G?.chart === 'inverted') return shareInverted(G, line);
    const ball = riemannViewIn(G), zoom = ball ? G.zoom : m?.kind === 'H' ? pv?.zoom : 1;
    if (!(zoom > ZOOM_MAX)) return 1;
    return Math.min(1, Math.max(ZOOM_MAX / zoom, (0.5 * Math.hypot(pv.W ?? G.W, pv.H ?? G.H)) / (ball ? pxOnBall(G, line) : playPxPerUnit(m, line))));
  }
  /** And on the inverted plane, where a hand has slid infinity far out of the pane and a cell is larger than all of it: no faster than the plane itself goes at 8 times; and a turn as on the ball. */
  function shareInverted(G, line) {
    const isTurn = line.axis || line.orbit, most = isTurn ? 0.5 * Math.hypot(G.W, G.H) : (ZOOM_MAX * G.RpxBase * G.cellScale) / 2.35, px = line.axis ? pxToInfinity(G) : pxInverted(G);
    if (!line.orbit || !line.orbitAt || !(px > most)) return Math.min(1, most / px);
    const { p } = unprojectEuclid(G, 0.5 * G.W, 0.5 * G.H);
    return Math.min(1, most / (px * Math.hypot(p[0] - line.orbitAt[0], p[1] - line.orbitAt[1])));
  }
  /** How far the middle of a picture of Riemann's sphere goes in a turn of 1, px. */
  function pxOnBall(G, line) {
    const { p, s2 } = unprojectEuclid(G, ...onTheBall(ballOf(G), 0.5 * G.W, 0.5 * G.H)), at = line.orbit && line.orbitAt;
    return line.axis ? Math.hypot(...cross3(line.axis, s2)) * G.Rpx : at ? Math.hypot(p[0] - at[0], p[1] - at[1]) * euclidScaleAt(G, p) : G.Rpx;
  }

  const legs = createPlayLegs({ deps, state, onBall, getTcBase });
  const rateNow = () => Math.abs(exactRate(state.path.rate));

  /**
   * A way that the path names or aims at goes by the print's period (play-legs.js): at 1 from one place to the next one like it, whatever the zoom (his notes of 16, 17 and 27 Dec 2026). One that has no next place: a named one its generator
   * in TC_PERIOD, an angle by the pixels, as the page's own line does, but on a ball no slower than the period has it (leastOf): zoomed in it goes as many pixels a second as it does at 1. A way that he chose by its name has such a pace also where a swipe has led Play off it.
   */
  const goSpeed = (line = null) => {
    const m = deps.page.view.m, ref = line || goingSlide(state), { path: { dir }, chosen: { byName } } = state;
    if (dir !== null && ref) {
      const own = legs.paceOf(ref, rateNow()), genLen = ref.genLen > 0 ? ref.genLen : ref.len;
      if (own > 0) return rateNow() * own * shareDeep(ref);
      if (byName && genLen > 0 && Number.isFinite(genLen)) return ((rateNow() * genLen) / TC_PERIOD) * shareDeep(ref);
    }
    const pxPer = playPxPerUnit(m, ref), byPixels = pxPer > 0 ? (rateNow() * PLAY.PX_PER_SEC) / pxPer : rateNow() * PLAY.V * (inRing() ? ringKappaNow() * PLAY.RING : 1) * chartPace(m);
    const least = dir !== null && ref ? legs.leastOf(ref) : 0;
    return least > 0 ? Math.max(byPixels, (rateNow() * least) / Math.max(1, deps.getDisc()?.paintView?.()?.zoom || 1)) : byPixels;
  };

  /** The pace of the slide q in a frame of `dt` ms. free: no hand is at the picture, and the slide is on its line. */
  const paceNow = (q, dt, free) => (state.path.dir === null ? goSpeed(q) : legs.keepStep(q, dt, free, rateNow(), () => shareDeep(q), () => goSpeed(q)));

  /** What the pace is multiplied by on each chart, where the picture cannot say its pixels. */
  function chartPace(m) {
    const chartKind = deps.page.view.chartKind;
    if (m && m.kind === 'H') return isHalfPlane(chartKind) ? PLAY.UHP : liesLevel(chartKind) ? PLAY.BAND : 1;
    if (m && m.kind === 'S') return !onMap() ? 1 : deps.isFluidy() ? 1.6 : 0.9;
    return m && m.kind === 'E' && deps.isFluidy() && !deps.isRosette(m) ? PLAY.INK_FLAT : 1;
  }

  return { playViewKey, euclidChart, onBall, onInverted, onMap, isOwnView, riemannViewOf, isFromUnder, playPoseSig, standsAt, lineStopped, pathHere, inRing, ringKappaNow, onTubeRing, playPxPerUnit, goSpeed, paceNow, sincePlace: legs.sincePlace, afterPlace: (line, secs, gone) => legs.afterPlace(line, secs, rateNow(), gone), forgetLegs: legs.forget, freeFar: legs.freeFar };
}
