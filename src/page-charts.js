// page-charts.js — the chart the pattern is shown in: taking another, and what each of them keeps.
//
//   openIn(look, another)       the view that a hyperbolic surface opens in
//   setChart(kind)              another view of the same surface, with what goes by the old one let go: FAMILY has what
//                               each geometry's charts do as one is taken; whyNotView says why the list has one gray
//   stepView()                  the next view in the list
//   the ring                    a frieze closed on itself: how many of its repeats stand on it, and its geometry
//   the half-plane              the line that a catalogue's picture is zoomed along (openAxis)
//   the band                    the line of the surface that lies level in it, and how far the middle is off that line
//   placeInMiddle()             the place of the pattern in the middle of its pane, which a slider leaves where it is; around a slider's
//                               step noteLine() and holdBand() keep the band's line level

import { request } from './loop.js';
import { fence, forgetCam, turnHeld } from './model.js';
import { takesTc } from './print-kinds.js';
import { chartOf, chartGeom, defaultHypChart, hasHypChart, isAllFunnel, isHypChart, defaultUhpAngle, scaleAt, unproject } from './chart.js';
import { DEEP_ENTER_LOG_Z, deepInPane, deepMiddle, safeLinearZoom, stepDeepAside } from './hyp-deep-zoom.js';
import { toBandView, bandStandsBy, bandLineOf, bandLines, createLineKept, heldLevel, levelLineIs, waistLength } from './band-line.js';
import { SPHERE_CHARTS, sphereChartOf, sphereSubtype, normSphereChart } from './sphere-chart.js';
import { standOf, standSphere } from './sphere.js';
import { EUCLID_CHARTS, EUCLID_RING_COPIES, ringCopies, ringPeriodOf, euclidChartOf, euclidSubtype, normEuclidChart, nextEuclidChart, isFrieze, defaultRiemannView, euclidChartGeom, euclidScaleAt, unprojectEuclid } from './euclid-chart.js';
import { apply, mul, rot, tidy, turnOf, ORIGIN } from './hyp.js';
import { cusped } from './tree.js';
import { catalogAxis } from './uhp-axis.js';
import { isAimedModel, nextChart, nextSphereChart } from './page-views.js';
import { isHalfPlane } from './plan-pattern.js';
import { unfoldsOnto, straightRim, isOfTubes, liesLevel, asBall } from './chart-kinds.js';
import { placeUnit } from './place-hand.js';
import { ringRound } from './ring-chart.js';
import { repeatsUnder } from './ring-copies.js';
import { picToPieceRaw } from './fluid-domain.js';

/** So many CSS px has a unit of the plane where something of the pattern can be seen. */
const SEEN_PX = 12;

/** The charts that an address asks for, before any surface is up. */
export function chartsFromAddress(page, href) {
  page.view.chartKind = chartOf(href); page.view.sphereChart = sphereChartOf(href);
  page.view.wallpaperChart = euclidChartOf(href, 'wallpaper'); page.view.friezeChart = euclidChartOf(href, 'frieze'); page.view.rosetteChart = euclidChartOf(href, 'rosette');
}

export function createPageCharts({ page, ask, parts }) {
  const { disc, fluid } = parts;
  const print = page.print;
  const { isKind, activeEuclidChart, onBand, radialRefused, activeSphereChart, patZoomMin, paneSize } = ask;
  const { aimTilt, aims, aim, uhpAngleFor, aimNow } = parts.aim;

  /**
   * The view that a hyperbolic surface opens in: its address's; else the one that he chose, and with none chosen the surface's own (chart.js, defaultHypChart). `another`: than the one that was up; the same one opened anew stays in its view.
   * The one that he chose stays his where a surface has it not, and is there again on the next that has it: the geodesic strip, the ring of a tube.
   */
  function openIn(look, another) {
    const { view, choice } = page;
    if (look) { view.chartKind = look.chart; choice.chartHis = look.whose?.chart === undefined ? look.chartHis : look.whose.chart; } else if (another) view.chartKind = choice.chartHis ?? defaultHypChart(view.m);
    if (!hasHypChart(view.chartKind, view.m)) view.chartKind = defaultHypChart(view.m);
  }
  function openAxis(saved = false) {
    page.view.zoomAxis = page.view.chartKind === 'uhp' && isKind('H') ? catalogAxis(page.view.m, page.view.uhpAngle, saved) : null;
  }
  const flatSubtype = () => euclidSubtype(page.view.m) || 'wallpaper';
  const setActiveEuclidChart = (c) => {
    const sub = flatSubtype(), nc = normEuclidChart(c, sub);
    if (sub === 'rosette') page.view.rosetteChart = nc; else if (sub === 'frieze') page.view.friezeChart = nc; else page.view.wallpaperChart = nc;
    return nc;
  };
  const activeRingCopies = () => {
    if (!isKind('E') || !isFrieze(page.view.m) || !takesTc(print.kind)) return EUCLID_RING_COPIES;
    const d = parts.timeColor.tcFluidDomain();
    if (d) return ringCopies(ringPeriodOf(d));
    const base = parts.timeColor.tcBase();
    const plan = base ? parts.timeColor.clocksPlan(page.view.m, base) : null;
    return ringCopies(ringPeriodOf(plan));
  };
  /** The ring of a tube (ring-chart.js) goes by the surface's Length as that stands, and by eight repeats, or as many as close its colors and its times. */
  function syncRing() {
    const m = page.view.m, base = isAllFunnel(m) && takesTc(print.kind) ? parts.timeColor.tcBase() : null, tc = base && (parts.timeColor.tcFluidDomain() || parts.timeColor.clocksPlan(m, base))?.tc;
    if (isAllFunnel(m)) disc.setRingRound(waistLength(m), ringCopies(tc ? repeatsUnder(tc, picToPieceRaw(m, base), waistLength(m)) : 1));
  }
  const syncRingCopies = () => {
    const copies = activeRingCopies();
    disc.setRingCopies(copies);
    syncRing();
    return copies;
  };
  const activeEuclidGeom = () => {
    const box = disc.rect();
    const copies = syncRingCopies();
    return euclidChartGeom(activeEuclidChart(), box && box.width > 0 ? box.width : 400, box && box.height > 0 ? box.height : 400, {
      subtype: flatSubtype(), zoom: page.view.patZoom, scaleE: disc.scaleE, cellScale: disc.cellScale, riemannView: page.view.riemannView, ringCopies: copies,
    });
  };
  const syncLockY = () => { disc.lockY = isFrieze(page.view.m) && activeEuclidChart() === 'plane'; };

  /**
   * The place of the pattern that stands in the middle of its pane, by how it stands there also while the Surface is in front of it: what a slider leaves where it is (slider-hold.js). Where there is nothing of the pattern, or it
   * is too small to be seen, as by a rim and far out on Riemann's sphere, it is the nearest place that can be: over the screen towards the chart's own middle, and then through the plane towards the picture's.
   */
  function placeInMiddle() {
    // (the geodesic strip's own line stays where it is, and the picture has been shifted along the ends by a hand: strip-chart.js. The ring has nothing in its middle: there it is the place at the top of its waist)
    if (isKind('H') && isOfTubes(page.view.chartKind)) return ORIGIN.slice();
    // (with the Surface in front it has the small pane, and in one of another shape the half-plane's middle is another place: a slider that was taken back there left the picture .06 of the plane's unit aside. Found Sun 27 Dec 2026)
    const { width: W, height: H } = paneSize();
    const flat = isKind('E'), { off, deep } = disc.placed(), zoom = page.view.patZoom, fitW = W + 2 * disc.freeMid(), aside = off.map((v) => v * placeUnit(fitW, H));
    const G = flat ? euclidChartGeom(activeEuclidChart(), W, H, { subtype: flatSubtype(), zoom, scaleE: disc.scaleE, cellScale: disc.cellScale, riemannView: page.view.riemannView, fitW, panX: aside[0], panY: aside[1] })
      : chartGeom(page.view.chartKind, W, H, page.view.uhpAngle, zoom, fitW, ...aside, deep);
    const placeAt = flat ? unprojectEuclid : unproject, pxAt = flat ? euclidScaleAt : scaleAt;
    let at = null;
    for (let f = 1; f > 0 && !at; f = deep ? 0 : f - 1 / 64) at = placeAt(G, G.cx + f * (fitW / 2 - G.cx), G.cy + f * (H / 2 - G.cy));
    let [x, y] = at && Number.isFinite(at.p[0] + at.p[1]) ? at.p : ORIGIN;
    for (;;) {
      const p = [x, y, flat ? 1 : Math.hypot(1, x, y)];
      if (pxAt(G, p) >= SEEN_PX || !(Math.hypot(x, y) > 1e-3)) return p;
      x *= 0.9; y *= 0.9;
    }
  }

  // THE BAND (chart.js; his note of Sat 12 Dec 2026, 22:03). The picture stands on it by a line of the surface
  // (band-line.js): level, and bandDepth under the middle of the picture, 0 as it opens. bandLost: something else than a
  // hand has moved the picture, and where the line lies is looked up when it is next wanted. (On the geodesic strip that
  // line is always the strip's own, there a hand moves the picture off it in its pane; and on the ring the waist: bandDepth stays 0.)
  const lineKept = createLineKept();
  const bandNow = () => {
    if (isOfTubes(page.view.chartKind)) return 0;
    if (page.view.bandLost) {
      page.view.bandLost = false;
      const go = parts.play.getPlay(), { depth, n } = go && go.kind === 'go' && !(go.len > 0) ? { depth: 0, n: null } : bandStandsBy(page.view.m);
      page.view.bandDepth = depth; lineKept.is(page.view.m, n);
    }
    return page.view.bandDepth;
  };
  /** What brings the band's line back to where it belongs, under a hand that slides the picture along it; null: it is there. */
  const bandBack = () => lineKept.back(page.view.m, bandNow());
  /** For the checks: which line it is, the repeat along it, how far the middle is above it, and how far the nearest line of its kind lies off the place that says (0: it is there). */
  function bandState() {
    if (!onBand()) return null;
    const depth = bandNow(), want = [0, Math.cosh(depth), -Math.sinh(depth)], lines = bandLines(page.view.m), l = bandLineOf(page.view.m);
    const off = Math.min(...lines.concat(lines.loops || []).map((q) => Math.min(...[1, -1].map((s) => Math.max(...want.map((v, i) => Math.abs(s * q.n[i] - v)))))));
    return { kind: l.kind, len: lines.length ? lines[0].len : 0, depth, off: lines.length ? off : 0 };
  }
  /** The picture goes by the motion that `find` says, null for none. (find is asked while the Pattern stands as it does with no hand on an open tile: page-open-hand.js, turns) */
  function goBy(find) {
    if (parts.openHand.turns(find)) return;
    const S = find();
    if (S) parts.camera.moveStep({ S }, 0, true, true);
  }
  /** Stand the picture on the band's line: the copy of it that is nearest, level across the middle. */
  function openBand() {
    goBy(() => (onBand() ? toBandView(page.view.m) : null));
    page.view.bandDepth = 0; page.view.bandLost = false;
  }
  /** The strip's own middle line, as it is seen from the middle of the pane (band-line.js): `way`, `far`, and `up`, 1 where that way is up in the strip. Past 16 times the camera says how near the strip's edge is, and where (hyp-deep-zoom.js). */
  function stripThere() {
    const { deep } = disc.placed();
    if (!deep) return { way: Math.PI / 2, far: 0, up: 1 };
    const { mode, nx, ny, h0Px, kap } = deep;
    return { way: mode === 2 ? Math.atan2(ny, -nx) : Math.PI / 2, far: Math.asinh(1 / Math.tan(h0Px * kap)), up: nx + ny };
  }
  /** A slider is about to change the surface: which of its lines the picture stands by. (A tube's one line stays where it is, whatever its Length: tree.js, setLength) */
  function noteLine() {
    const m = page.view.m, held = m.st._held;
    if (!onBand() || !held || held.line !== undefined) return;
    const { way, far, up } = stripThere();
    // (past 16 times a hand slides the picture as it likes, and it stands by none then)
    held.line = page.view.bandLost && disc.placed().deep ? null : levelLineIs(m, held.at, way, far - up * bandNow());
  }
  /** It has, and what stood in the middle of the picture stands there still (slider-hold.js): the picture is turned about that, so that its line lies level again. */
  function holdBand() {
    const m = page.view.m, held = m.st._held;
    if (isAllFunnel(m)) disc.setRingRound(waistLength(m), ringRound().repeats, true);        // (a slider leaves the colors and the times as they are)
    if (!onBand() || m.st.elementary) return;
    if (!held?.line) { page.view.bandLost = true; return; }
    const { way, far, up } = stripThere(), to = heldLevel(m, held.line, held.at, way), depth = up * (far - to.far);
    if (to.S) {
      if (!parts.camera.moveStep({ S: to.S, depthAt: () => depth, allowExcursion: true }, 0, true, true)) { page.view.bandLost = true; return; }
      turnHeld(m, to.S);
    }
    page.view.bandDepth = depth;
    if (isOfTubes(page.view.chartKind)) openBand();
  }
  /**
   * Leaving the band for another chart. On the band the picture is turned so that its line lies level; every other chart has
   * a rule of its own for how a picture stands that has been moved from its opening place, and the picture is turned about
   * its middle to stand so ("the picture is never left turned"): as one slide from home leaves it on the disc, with the same
   * point of the rim up where home has a point up (an aimed surface, the half-plane).
   */
  function leaveBand(kind) {
    if (!onBand()) return;
    goBy(() => {
      const up = kind === 'uhp' && cusped(page.view.m.st) ? defaultUhpAngle(page.view.m) : 0;
      let a = -turnOf(page.view.gone);
      if (kind === 'uhp' || isAimedModel(page.view.m)) { const X = apply(page.view.gone, [Math.sin(up), Math.cos(up), 1]); a = Math.PI / 2 - up - Math.atan2(X[1], X[0]); }
      return Number.isFinite(a) && Math.abs(Math.sin(a / 2)) > 1e-9 ? rot(a) : null;
    });
  }

  /** Why a view of the list is gray, in few words; '' for one that can be taken. */
  const whyNotView = (chart) => (radialRefused(chart) ? 'Not with this print' : '');

  /**
   * The deep camera is of the chart it was gone into (hyp-deep-zoom.js). The next one, `chart`, opens on the place that stood
   * in the middle of the picture, as large there as it was, or as near to that as a zoom without the deep camera comes. (The middle of the part that the panel leaves free: the pane's own brought what stood there 180 px aside, until Sun 27 Dec 2026.)
   */
  function leaveDeep(chart = page.view.chartKind) {
    const { deep: kept } = disc.placed();
    if (!kept) return;
    // (while the Surface is in front the disc stands on a stage of another size, and the camera is still of the pane that the Pattern was seen in: until Sun 27 Dec 2026 the next chart opened 1.4 times too near from there)
    const { width, height } = disc.rect(), geomOf = (kind) => chartGeom(kind, width, height, 0, 1, width + 2 * disc.freeMid()), had = geomOf(page.view.chartKind);
    const deep = deepInPane(kept, page.view.chartKind === 'band' ? had.SBase : had.RpxBase, !!had.upright);
    // (only the disc and Klein's have a middle beside the pane's, and their radius is the unit of a zoom)
    const unit = 1 / (deep.kap * Math.exp(deep.logZ)), at = deep.mid ? stepDeepAside(deep, width, height, -deep.mid, 0, unit, unit) : null, { T, scale } = deepMiddle(at?.deep ?? deep, width, height);
    disc.setDeep(null);
    if (isKind('H')) { parts.camera.applyDeepShift(at ? mul(at.S_picToOld, T) : T); forgetCam(page.view.m); }
    page.view.patLogZoom = Math.max(0, Math.min(DEEP_ENTER_LOG_Z, Math.log(scale / geomOf(chart).originScale)));
    page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
    // (while Unfold is on its way the disc paints what the figure wears, as near as that wants it)
    if (print.torusMode !== 'paint') disc.setZoom(page.view.patZoom);
  }
  /**
   * The zoom is brought between the new chart's two ends: on a flat surface, between those of the place that is in its middle now; and the maps of a ball end each at a number of its own (sphere-chart.js, sphereZoomEnds). Of a ball that is done
   * once the Pattern is seen (page-print.js, syncTorus), for what lies open of it on the Surface is a globe in any of them, and may be nearer than the map comes
   */
  function keepZoomWithin() {
    const was = page.view.patZoom, now = Math.max(patZoomMin(), Math.min(parts.camera.zoomEnd(), was));
    if (now !== was) { parts.camera.setZoom(now, true); parts.meters.resetFidelityZoom(page.view.patZoom); }
  }
  /** The picture is stood on the tile that its middle is in. */
  function fenceIn() {
    for (let k = 0; k < 3; k++) {
      const C = fence(page.view.m);
      if (!C) break;
      if (Array.isArray(C)) { const { clocksCam } = parts.camera; page.view.gone = tidy(mul(C, page.view.gone)); clocksCam.M = mul(C, clocksCam.M); parts.openHand.moved(C); }
      parts.pane.settleAll();
    }
    forgetCam(page.view.m);
  }

  // ---- a chart of each family is taken; `stood`: how an aimed surface stood before (its tilt, and whether by its own top)

  function takeSphereChart(chart) {
    page.view.sphereChart = chart;
    disc.setChart(chart);
    // (Lee's triangle has the ball stand by its own axes; the others have it as the hand left it)
    if (isKind('S')) { parts.openHand.stoodBy(() => standSphere(page.view.m.st, chart)); disc.setPeircePan(page.view.m.st.peircePan); }
  }
  function takeEuclidChart(chart) {
    const sub = flatSubtype(), was = activeEuclidChart();
    setActiveEuclidChart(chart);
    // (the ball and the inverted plane are turned each by itself, and each stands again as the hand left it)
    if (was !== chart && asBall(was)) page.view.turnedBalls[was] = page.view.riemannView;
    if (page.view.riemannSubtype !== sub) { page.view.turnedBalls = {}; page.view.riemannSubtype = sub; }
    if (asBall(chart)) page.view.riemannView = page.view.turnedBalls[chart] || (was === chart ? page.view.riemannView : defaultRiemannView(sub, chart));
    disc.setEuclidSubtype(sub);
    syncRingCopies();
    disc.setChart(chart);
    disc.setRiemannView(page.view.riemannView);
    syncLockY();
  }
  function takeHypChart(chart, changed, stood) {
    if (changed) leaveDeep(chart);
    if (changed && liesLevel(page.view.chartKind)) leaveBand(chart);
    page.view.chartKind = chart;
    if (isKind('H')) keepZoomWithin();
    if (chart !== 'uhp' && isKind('H')) fenceIn();
    goBy(() => { page.view.uhpAngle = !isKind('H') ? 0 : stood.sure && chart === 'uhp' && stood.tilt === 0 ? 0 : uhpAngleFor(page.view.m, chart); return null; });
    if (changed) openAxis();
    disc.setChart(chart, page.view.uhpAngle);
    if (changed) openBand();
  }

  /** The families of charts, by the geometry: the chart that a name comes to there, the one that is up, and the taking. */
  const FAMILY = {
    S: { has: (kind) => SPHERE_CHARTS.includes(kind), named: (kind) => normSphereChart(kind, isKind('S') ? sphereSubtype(page.view.m) : null), now: activeSphereChart, take: takeSphereChart },
    E: { has: (kind) => EUCLID_CHARTS.includes(kind), named: (kind) => normEuclidChart(kind, flatSubtype()), now: activeEuclidChart, take: takeEuclidChart },
    H: { has: isHypChart, named: (kind) => kind, now: () => page.view.chartKind, take: takeHypChart },
  };

  /**
   * The Pattern comes to the end of Unfold, in its own chart (page-print.js). What a hand on the copies had still to go was told there on the disc, the globe or the plane, and means another way in any
   * other chart. slid: what a hand has done there (open-hand.js), which moved it as a disc or a globe is moved: the band stands on its line again, the half-plane has its cusp at the top, and Lee's triangle,
   * which has the ball stand by its own axes, is as it was before. And a flat pattern's ball is as much larger or smaller about the middle of its pane: with its own middle left where a wheel had
   * brought it, one that a hand had made smaller on the open tile stood outside the pane.
   */
  function afterSheet(slid) {
    const { kind } = page.view.m, chart = FAMILY[kind]?.now();
    if (unfoldsOnto(chart)) return;
    disc.stop();
    if (slid && kind === 'S' && standOf(chart) !== 'ball') { parts.pane.nameAgain(slid); fluid.markDirty(); page.pane.dirty2 = true; }
    if (slid && kind === 'E') { const { zoom, off } = parts.openHand.placedBefore(); disc.setViewOffset(...off.map((v) => (v * page.view.patZoom) / zoom)); }
    if (!slid || kind !== 'H') return;
    // (the band and the half-plane have their middle in the pane's always. Where a wheel had brought the open tile nearer about a place, they stood aside by as much, and a link had them in the middle)
    if (straightRim(chart) || liesLevel(chart)) disc.setViewOffset(0, 0);
    if (liesLevel(chart)) openBand();
    if (isHalfPlane(chart)) disc.setChart(chart, page.view.uhpAngle = uhpAngleFor(page.view.m, chart));
  }

  function setChart(kind, quiet = false) {
    // (the surface's own first, for a strip of the plane and a tube both have a ring)
    const geometry = [page.view.m?.kind, ...Object.keys(FAMILY)].find((k) => FAMILY[k]?.has(kind)), hyp = geometry === 'H';
    if (!geometry || radialRefused(kind)) return;
    if (hyp && isKind('H') && !hasHypChart(kind, page.view.m)) return;
    const { named, now, take } = FAMILY[geometry];
    parts.meters.fidelity.suppress(450);
    parts.meters.resetFidelityZoom(page.view.patZoom || 1);
    const chart = named(kind), changed = chart !== now();
    const keepGo = quiet ? null : parts.play.askedHere();
    // (where Unfold has the Pattern about its tile, a chart that the stage does not unfold onto has it as it stood before)
    const unfolds = changed && !!parts.guests.unfNow();
    if (unfolds && !unfoldsOnto(chart)) parts.openHand.leadBack();
    const stood = { tilt: aimTilt(), sure: !!page.view.m && aims() && aim.top && !aim.loose };
    // (the view that the surface opens in is no choice: gone back to it, the page opens each surface in its own again. Nor is the disc that a print brings which a radial view does not draw: page-print.js)
    if (hyp && !radialRefused(now())) page.choice.chartHis = chart === defaultHypChart(page.view.m) ? null : chart;
    take(chart, changed, stood);
    // (its zoom first: what lies open under a hand stayed as near as the plane had been when the ring was taken, and shrank at the hand's next motion)
    if (changed) { disc.setViewOffset(0, 0); if (isKind('E') || (isKind('S') && (page.layout.mainTab === 'pattern' || print.torusMode === 'tiled'))) keepZoomWithin(); parts.openHand.chartTaken(); }
    if (unfolds && unfoldsOnto(chart)) parts.openHand.stand();
    parts.views.syncChartUI();
    parts.play.syncGo();
    if (hyp && isKind('H') && parts.guests.unfNow()) parts.guests.unfNow().setChart(page.view.chartKind);
    // (at the end of Unfold the Pattern itself stands there, and the edges of its tiles over it: torus-print.js)
    if (print.torusMode === 'tiled') parts.print.syncTorus(true);
    if (page.view.m) { if (aimTilt() !== stood.tilt) { aim.top = aim.bot = false; } aimNow(true); }
    if (!changed && quiet) return;
    parts.meters.endStreak();
    if (changed) parts.meters.governor.newView();      // (what a late card had made softer was the picture of another chart)
    parts.meters.governor.resetWindow();
    parts.meters.governor.suppressMotionAdaptation(1500);
    parts.loop.invalidateBareFluidRimKey();
    parts.places.putDown(keepGo);
    disc.stop(); disc.resetNames();
    page.view.home = ORIGIN.slice();
    if (hyp && isKind('H')) parts.pane.paneBuild(false, true);
    if (geometry === 'S' && isKind('S')) parts.words.say();
    fluid.markDirty();
    page.pane.dirty2 = true;
    if (!(keepGo && parts.play.takeUp(keepGo))) { request(); if (!quiet) parts.url.address(); }
    parts.meters.viewChanged('chart');
  }
  /** The next view of the list; Unfold, while it is open, has two of its own. */
  const stepView = () => setChart(isKind('S') ? nextSphereChart(activeSphereChart(), sphereSubtype(page.view.m))
    : isKind('E') ? nextEuclidChart(activeEuclidChart(), euclidSubtype(page.view.m))
      : isKind('H') && parts.guests.unfNow() ? (page.view.chartKind === 'klein' ? 'disc' : 'klein')
        : nextChart(page.view.chartKind, page.view.m));

  return {
    openIn, openAxis, setActiveEuclidChart, syncRingCopies, activeEuclidGeom, syncLockY, placeInMiddle, bandNow, bandBack, bandState, noteLine, holdBand,
    whyNotView, setChart, stepView, leaveDeep, afterSheet,
    keepZoomWithin,
  };
}
