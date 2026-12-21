// page-camera.js — how the pattern is moved, turned and zoomed, by a hand and by Play.
//
// A move changes the surface's own view (model.js, pan and shift) and tells what goes by it: the picture that is up
// (disc.carry), the exposure of the frame (the loop's camAcc), the pane, Play's line, the chosen marks. Each of the
// geometries has its own way to be moved; on the hyperbolic plane every move goes through moveStep.
//
//   movePattern(from, to, …)     the point under the hand goes where the hand went, in the chart's own coordinates
//   turnPattern(p, angle, …)     about the point p
//   moveStep(step, …)            one step of the hyperbolic plane (hyp.js, straightStep and its kin). One that would go
//                                too deep into a cusp or a funnel is taken back, and halved up to three times
//   zoomPattern(factor, x, y)    about a point of the screen
//   setZoom(z)                   to a number, about the middle
//   applyDeepShift(S)            the picture's frame is another, and nothing moves on the screen (hyp-deep-zoom.js)

import { request } from './loop.js';
import { pan, shift, fence, forgetCam, refreshView, cuspDepth, CUSP_DEPTH_MAX, CUSP_DEPTH_MAX_UHP, funnelDepth, FUNNEL_DEPTH_MAX, placed } from './model.js';
import { uhpBorelMotion, uhpAnchorZoom, bandMotion, toBand } from './chart.js';
import { DEEP_ENTER_LOG_Z, DEEP_EXIT_LOG_Z, safeLinearZoom, enterDeepFromChart, exitDeepToChart, stepDeepZoom, maybePushCheckpoint } from './hyp-deep-zoom.js';
import { isFrieze, isRosette, stepRiemannView, spinRiemannView } from './euclid-chart.js';
import { apply, mul, inv, fromDisc, tidy, straightStep, partStep, turnAbout, ORIGIN } from './hyp.js';
import { funnelAt, funnelled } from './tree.js';
import { so21StepToPSU } from './vendor/motion/motion-60hz.js';
import { psuMul } from './vendor/psu.js';
import { ROSETTE_CELL, rosetteTurn, rosetteShare } from './euclidean.js';
import { stepSphere, panPeirce } from './sphere.js';
import { AIM, aimedStep, funnelDragStep } from './page-views.js';

export function createPageCamera({
  page, ask, funnelAim, fluid, clocksCam, playRide, disc, paneBridge, pane, panePush, settleAll, getPageLoop, governor,
  activeEuclidGeom, bandNow, getPlayCtrl, refreshPreview, address, touch,
}) {
  const { activeSphereChart, activeEuclidChart, lockedRosette, patZoomMin, patZoomMax, clampPatZoom } = ask;
  const { railUhp, aimedDisc, railAlong, aims, aim, aimKept, aimNow } = funnelAim;

  const ROSETTE_GRIP_PX = 28;
  const rosettePoint = () => { const c = 0.5 * ROSETTE_CELL, V = page.view.m.st.view; return [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5], 1]; };
  function handFlat() {
    const h = disc && disc.hand ? disc.hand() : null, at = h ? disc.toPoint(h.x, h.y) : null;
    return at && disc.scaleE > 0 ? { x: at.z[0], y: at.z[1], r: h.r / disc.scaleE } : null;
  }
  function fenceFlat() {
    if (isRosette(page.view.m)) { const h = disc.halfE(); return fence(page.view.m, h[0], h[1]); }
    return fence(page.view.m, disc.Rpx() / disc.scaleE, disc.Rpx() / disc.scaleE);
  }

  const markPatternDirty = () => {
    if (getPageLoop().isFluidBare()) { fluid.setNeedsRender(true); page.pane.scStale = true; }
    else { fluid.markDirty(); page.pane.dirty2 = true; }
    request();
  };

  function shiftPvFlat(dx, dy) {
    if (page.choice.pv && page.choice.pv.a) for (const k of ['a', 'b', 'p']) if (page.choice.pv[k]) page.choice.pv[k] = [page.choice.pv[k][0] + dx, page.choice.pv[k][1] + dy, 1];
  }
  function mapPvFlat(at) {
    if (page.choice.pv && page.choice.pv.a) for (const k of ['a', 'b', 'p']) if (page.choice.pv[k]) page.choice.pv[k] = at(page.choice.pv[k]);
  }
  function stepRingX(dWx, recordTrip = false) {
    shiftPvFlat(dWx, 0);
    pan(page.view.m, [0, 0], [dWx, 0]);
    page.view.m.st.view[5] = 0; if (page.view.m.euclid) fenceFlat(); page.view.m.st.view[5] = 0;
    page.view.moves++; getPageLoop().camAcc.addE([1, 0, dWx, 0], page.hand.inTick);
    if (recordTrip) page.view.trip += Math.abs(dWx);
    disc.carryFlat(dWx, 0); page.view.movedAt = performance.now();
    markPatternDirty();
  }
  function rotateFlatAbout(a, px = 0, py = 0, rotation = null) {
    const c = rotation ? rotation[0] : Math.cos(a), s = rotation ? rotation[1] : Math.sin(a);
    const tx = px - c * px + s * py, ty = py - s * px - c * py;
    const R = [c, -s, tx, s, c, ty, 0, 0, 1];
    const at = (q) => [R[0] * q[0] + R[1] * q[1] + tx, R[3] * q[0] + R[4] * q[1] + ty, 1];
    mapPvFlat(at);
    page.view.m.st.view = mul(R, page.view.m.st.view); page.view.moves++;
    getPageLoop().camAcc.addE([c, s, tx, ty], page.hand.inTick);
    disc.carryFlatBy(at); page.view.movedAt = performance.now();
    return { at };
  }

  function movePattern(from, to, batch = false, anew = false, sample = null, anchor = false) {
    if (page.view.m.kind === 'B') return;
    page.hand.probedSlideId = null;
    if (page.view.m.kind === 'S') {
      if (activeSphereChart() === 'peirce') { panPeirce(page.view.m.st, to[0] - from[0], to[1] - from[1]); disc.setPeircePan(page.view.m.st.peircePan); }
      else pan(page.view.m, from, to);
      page.view.moves++; page.view.trip += Math.hypot(to[0] - from[0], to[1] - from[1]); page.view.movedAt = performance.now();
      markPatternDirty();
      return;
    }
    if (page.view.m.kind === 'E') {
      const ec = activeEuclidChart();
      if (ec === 'riemann') {
        page.view.riemannView = stepRiemannView(page.view.riemannView, from, to);
        if (disc.setRiemannView) disc.setRiemannView(page.view.riemannView);
        page.view.moves++; page.view.trip += Math.hypot(to[0] - from[0], to[1] - from[1]); page.view.movedAt = performance.now();
        markPatternDirty();
        return;
      }
      if (ec === 'ring') {
        const dTh = Math.atan2(Math.sin(to[0] - from[0]), Math.cos(to[0] - from[0]));
        stepRingX(activeEuclidGeom().ringKappa * dTh, true);
        return;
      }
      if (lockedRosette()) {
        const P = rosettePoint(), h = handFlat();
        if (h) turnPattern(P, rosetteTurn(h.x - P[0], h.y - P[1], to[0] - from[0], to[1] - from[1], h.r, ROSETTE_GRIP_PX / disc.scaleE), false, true);
        return;
      }
      const frieze = isFrieze(page.view.m);
      let dx = to[0] - from[0], dy = frieze ? 0 : to[1] - from[1];
      shiftPvFlat(dx, dy);
      const x0 = page.view.m.st.view[2], y0 = page.view.m.st.view[5];
      pan(page.view.m, from, frieze ? [to[0], from[1]] : to);
      if (frieze) page.view.m.st.view[5] = 0;
      const held = page.view.m.euclid && fenceFlat();
      if (frieze) page.view.m.st.view[5] = 0;
      if (held && isRosette(page.view.m)) { dx = page.view.m.st.view[2] - x0; dy = page.view.m.st.view[5] - y0; }
      getPageLoop().camAcc.addE([1, 0, dx, frieze ? 0 : held ? page.view.m.st.view[5] - y0 : dy], page.hand.inTick);
      page.view.trip += Math.hypot(dx, dy);
      disc.carryFlat(dx, dy); page.view.movedAt = performance.now();
      markPatternDirty();
      return;
    }
    if (page.view.chartKind === 'uhp') {
      if (sample) sample.halfPlane = true;
      const target = anchor ? to : railUhp(from, to);
      const step = uhpBorelMotion(page.view.uhpAngle, from, target);
      if (step) {
        const applied = funnelDragStep(page.view.m, step, page.view.home, page.view.uhpAngle);
        if (sample && (target !== to || applied !== step)) sample.excluded = true;
        return moveStep(applied, 0, batch, anchor, sample);
      }
      return false;
    }
    if (page.view.chartKind === 'band') {
      const depth = bandNow();
      let step = bandMotion(depth, from, to);
      // (as funnelDragStep does: the middle goes no further into a funnel than it may, and along its waist as far as the hand)
      const f = step && funnelled(page.view.m.st) ? funnelAt(page.view.m.geo, apply(inv(step.S), ORIGIN)) : null;
      if (f && f.depth > FUNNEL_DEPTH_MAX) {
        const c = Math.cosh(FUNNEL_DEPTH_MAX), s = Math.sinh(FUNNEL_DEPTH_MAX);
        step = bandMotion(depth, toBand(f.foot.map((x, i) => c * x - s * f.n[i])), [0, 0]);
        if (sample && step) sample.excluded = true;
      }
      return step ? moveStep(step, 0, batch, false, sample) : false;
    }
    const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]);
    if (!(a[2] >= 1) || !(b[2] >= 1) || !Number.isFinite(a[2] + b[2])) return false;
    const deepNow = disc.deep ? disc.deep() : null;
    if (deepNow && deepNow.mode !== 2) {
      // In local deep UHP modes (1: disc/uhp, 3: klein, 4: band), drag via exact drift-free uhpBorelMotion.
      const toLocalUhp = (p) => {
        const den = p[1] > 0 ? (1 + p[0] * p[0]) / Math.max(1e-12, p[2] + p[1]) : Math.max(1e-12, p[2] - p[1]);
        return [p[0] / den, 1 / den];
      };
      const step = uhpBorelMotion(0, toLocalUhp(a), toLocalUhp(b));
      if (step) {
        deepNow.checkpoints = null;
        return moveStep({ ...step, allowExcursion: true }, 0, batch, true, sample);
      }
      return false;
    }
    if (deepNow && deepNow.mode === 2) {
      deepNow.checkpoints = null;
      if (anew) page.view.home = a.slice();
      const step = straightStep(page.view.home, a, b);
      const moved = moveStep({ ...step, allowExcursion: true }, 0, batch, true, sample);
      if (anew) page.view.home = ORIGIN.slice();
      return moved;
    }
    const aboutSide = anchor ? null : aimedDisc(!(to[1] - from[1] > Math.abs(to[0] - from[0])));
    if (aboutSide !== null) {
      if (sample) sample.excluded = true; // A rail or aimed slide can deliberately change the endpoint.
      const along = railAlong(from, to, a, b);
      const step = along !== null ? uhpBorelMotion(0, [0, 1], [0, Math.exp(along)]) : aimedStep(a, b, aboutSide);
      let moved = true;
      if (step) moved = moveStep(funnelDragStep(page.view.m, step, page.view.home, along !== null ? 0 : aboutSide), 0, batch);
      page.view.home = ORIGIN.slice();
      return moved;
    }
    if (anew) page.view.home = a.slice();
    const step = straightStep(page.view.home, a, b), applied = funnelDragStep(page.view.m, step, page.view.home);
    if (sample && applied !== step) sample.excluded = true;
    const moved = moveStep(applied, 0, batch, anchor, sample);
    if (anew) page.view.home = ORIGIN.slice();
    return moved;
  }

  function turnPattern(p, a, free = false, own = false, rotation = null) {
    if (!p || !Number.isFinite(a) || Math.abs(a) < 1e-9 || !p.every(Number.isFinite) || page.view.m.kind === 'B') return;
    page.hand.probedSlideId = null;
    if (page.view.m.kind === 'S') {
      stepSphere(page.view.m.st, p[0] * a, p[1] * a, p[2] * a, rotation);
      page.view.moves++; page.view.movedAt = performance.now(); markPatternDirty(); return;
    }
    if (page.view.m.kind === 'E') {
      const ec = activeEuclidChart();
      if (ec === 'riemann' && !free) {
        page.view.riemannView = spinRiemannView(page.view.riemannView, a);
        if (disc.setRiemannView) disc.setRiemannView(page.view.riemannView);
        page.view.moves++; page.view.movedAt = performance.now(); markPatternDirty(); return;
      }
      if (ec === 'ring' && !free) { stepRingX(-activeEuclidGeom().ringKappa * a, false); return; }
      if (isFrieze(page.view.m) && !free) return;
      if (!free && !own && lockedRosette()) {
        const P = rosettePoint(), h = handFlat();
        a *= h ? rosetteShare(h.x - P[0], h.y - P[1], h.r) : 1;
        p = P;
        if (Math.abs(a) < 1e-12) return;
      }
      const x0 = page.view.m.st.view[2], y0 = page.view.m.st.view[5];
      rotateFlatAbout(a, p[0], p[1], rotation);
      if (page.view.m.euclid && !free && fenceFlat()) {
        const hx = page.view.m.st.view[2] - x0, hy = page.view.m.st.view[5] - y0;
        disc.carryFlat(hx, hy);
        getPageLoop().camAcc.addE([1, 0, hx, hy], page.hand.inTick);
      }
      markPatternDirty();
      return;
    }
    if (!(p[2] >= 1)) return;
    if (page.view.chartKind === 'band' && !free) return;                        // (the strip lies level, as a frieze does: a hand slides it and turns nothing)
    moveStep({ S: turnAbout(p, a) }, 0, true);
    page.view.home = ORIGIN.slice();
  }

  function moveStep(step, halved = 0, batch = false, aiming = false, sample = null) {
    const S = step && step.S;
    if (!S || !S.every(Number.isFinite) || (step.mid && !step.mid.every(Number.isFinite))) return false;
    const ride = (X) => { if (page.choice.pv && page.choice.pv.a) { page.choice.pv.a = apply(X, page.choice.pv.a); page.choice.pv.b = apply(X, page.choice.pv.b); if (page.choice.pv.line) page.choice.pv.line = apply(X, page.choice.pv.line); } if (page.hand.glide) { page.hand.glide.p = apply(X, page.hand.glide.p); if (page.hand.glide.lay) page.hand.glide.lay = apply(X, page.hand.glide.lay); } };
    const was = { view: page.view.m.st.view.slice(), root: page.view.m.st.root, home: page.view.home, gone: page.view.gone, clocksCam: clocksCam.M, trip: page.view.trip, p: page.hand.glide ? page.hand.glide.p : null, lay: page.hand.glide ? page.hand.glide.lay : null, depth: cuspDepth(page.view.m), fdepth: funnelDepth(page.view.m), B: paneBridge.B, cam: page.view.m.geo && page.view.m.geo.cam ? page.view.m.geo.cam.slice() : null, camPrev: page.view.m.geo && page.view.m.geo.camPrev ? page.view.m.geo.camPrev.slice() : null, camEpoch: page.view.m.geo ? (page.view.m.geo.camEpoch || 0) : 0 };
    const back = () => { page.view.m.st.view = was.view; page.view.m.st.root = was.root; page.view.home = was.home; page.view.gone = was.gone; clocksCam.M = was.clocksCam; page.view.trip = was.trip; paneBridge.B = was.B; if (page.hand.glide) { page.hand.glide.p = was.p; page.hand.glide.lay = was.lay; } refreshView(page.view.m); if (page.view.m.geo) { page.view.m.geo.cam = was.cam; page.view.m.geo.camPrev = was.camPrev; page.view.m.geo.camEpoch = was.camEpoch; page.view.m.geo._expectedView = was.view.slice(); page.view.m.geo._expectedRoot = was.root; } refreshPreview(); disc.carry(inv(S)); };
    ride(S);
    disc.carry(S); page.view.movedAt = performance.now();
    shift(page.view.m, S); if (step.mid) page.view.home = step.mid; page.view.gone = tidy(mul(S, page.view.gone)); clocksCam.M = mul(S, clocksCam.M); if (!(Math.abs(page.view.gone[8]) < 1e12)) page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1]; page.view.trip += Math.acosh(Math.max(1, S[8])); page.view.moves++;
    // Capture the applied pose before standing() can replace the root frame.
    if (sample) sample.after = page.view.m.geo.M?.[sample.root];
    if (!standing()) { back(); return false; }
    const excursion = !!(step && step.allowExcursion);
    const cuspCap = excursion || page.view.chartKind === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX;
    const funnelCap = excursion ? CUSP_DEPTH_MAX_UHP : FUNNEL_DEPTH_MAX;
    if (cuspDepth(page.view.m) > Math.max(cuspCap, was.depth) + 1e-9 || funnelDepth(page.view.m) > Math.max(funnelCap, was.fdepth) + 1e-9) {
      back();
      if (sample) sample.excluded = true; // Depth limit deliberately shortens this motion.
      if (halved < 3) {
        if (step.part) {
          const rootPart = step.rootPart || step.part, frac = (step.frac || 1) * 0.5;
          return moveStep({ S: rootPart(frac), part: rootPart, rootPart, frac, depthAt: step.depthAt }, halved + 1, batch);
        }
        if (step.F) return moveStep(partStep(step, step.d / 2), halved + 1, batch);
      }
      return false;
    }
    if (step.depthAt) page.view.bandDepth = step.depthAt(step.frac || 1);
    else if (!page.view.bandLost && page.view.chartKind === 'band') {                      // (Play's own slide along the band's line leaves it where it is)
      const c = Math.cosh(page.view.bandDepth), s = Math.sinh(page.view.bandDepth), n = apply(S, [0, c, -s]);
      page.view.bandLost = !(Math.abs(n[0]) + Math.abs(n[1] - c) + Math.abs(n[2] + s) < 1e-7 * c);
    }
    if (playRide) playRide(S);
    const gS = step.psu || so21StepToPSU(S);
    getPageLoop().camAcc.addH(gS, page.hand.inTick);
    if (page.pane.sharpAnchor) { page.pane.sharpAnchor.accH = psuMul(gS, page.pane.sharpAnchor.accH); page.pane.sharpAnchor.moves = page.view.moves; }
    if (page.view.zoomAxis && !page.view.zoomAxis.advance(S, (before, after) => {
      if (paneBridge.on && paneBridge.B) paneBridge.B = mul(paneBridge.B, mul(inv(before), after));
    })) page.view.zoomAxis = null;
    if (!page.view.zoomAxis && !aiming && aims()) { if (aim.top || aim.bot) aimKept(S); aim.travel += Math.acosh(Math.max(1, S[8])); if (aim.travel > (aim.top || aim.bot ? AIM.EVERY : AIM.SEEK)) aimNow(); }
    if (!batch && !page.hand.inTick) panePush(true);
    markPatternDirty();
    return true;
  }

  function standing() {
    if (page.view.m.kind !== 'H') return true;
    if (!page.view.m.st.view.every(Number.isFinite)) return false;
    if (page.view.m.st.elementary) return true;
    const c = apply(page.view.m.geo.M[page.view.m.st.root], page.view.m.geo.hex[page.view.m.st.root].centre);
    if (!c.every(Number.isFinite)) return false;
    if (c[2] < Math.cosh(2.2)) return true;
    settleAll();
    return page.view.m.st.view.every(Number.isFinite) && placed(page.view.m);
  }

  function applyDeepShift(S_picToOld) {
    if (!page.view.m || page.view.m.kind !== 'H' || !S_picToOld || !S_picToOld.every(Number.isFinite)) return;
    const S = inv(S_picToOld);
    shift(page.view.m, S);
    page.view.gone = tidy(mul(S, page.view.gone));
    if (!(Math.abs(page.view.gone[8]) < 1e12)) page.view.gone = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    clocksCam.M = mul(S, clocksCam.M);
    if (playRide) playRide(S);
    if (page.choice.pv && page.choice.pv.a) { page.choice.pv.a = apply(S, page.choice.pv.a); page.choice.pv.b = apply(S, page.choice.pv.b); if (page.choice.pv.line) page.choice.pv.line = apply(S, page.choice.pv.line); }
    if (page.hand.glide) { page.hand.glide.p = apply(S, page.hand.glide.p); if (page.hand.glide.lay) page.hand.glide.lay = apply(S, page.hand.glide.lay); }
    disc.carry(S);
    settleAll();
    forgetCam(page.view.m);
    page.view.moves++;
  }

  function restoreDeepCheckpoint(cp) {
    if (!cp || !page.view.m || page.view.m.kind !== 'H') return;
    page.view.m.st.view = cp.view.slice();
    page.view.m.st.root = cp.root;
    if (cp.colorPerm && page.view.m.st.colorSym) page.view.m.st.colorPerm = cp.colorPerm.slice();
    refreshView(page.view.m);
    forgetCam(page.view.m);
    page.view.moves++;
  }

  function zoomPattern(factor, x = NaN, y = NaN, dLogZArg = NaN) {
    if (!Number.isFinite(factor) || !(factor > 0)) return false;
    // The catalog's closed UHP line can travel indefinitely in either direction
    // with the rim at the foot. A sideways pan leaves that line (moveStep).
    // Free views and explicit optical zooms keep the pointer as their pivot.
    if (page.view.zoomAxis && page.view.patZoom === 1 && !(disc.deep && disc.deep()) && !getPlayCtrl().getPlay()) {
      if (Math.abs(factor - 1) < 1e-9) return false;
      if (!page.hand.inTick) getPageLoop().beforePan();
      const moved = movePattern([0, 1], [0, factor], false, true, null, true);
      if (moved && !page.hand.inTick) touch();
      return moved;
    }
    const isPlaying = !!(getPlayCtrl().getPlay() && getPlayCtrl().getPlay().kind === 'go');
    const dLogZIn = Number.isFinite(dLogZArg) ? dLogZArg : Math.log(factor);
    if (page.view.m && page.view.m.kind === 'H' && (dLogZIn > 0 || dLogZIn < 0)) {
      const deepCur = disc.deep ? disc.deep() : null;
      const minLogZ = Math.log(patZoomMin());
      // (a view whose zoom has an end, a radial one, stops there: the deep camera past 16 is not for it)
      const targetLogZ = Math.min(Math.log(patZoomMax('H')), Math.max(minLogZ, page.view.patLogZoom + dLogZIn));
      if (deepCur || targetLogZ > DEEP_ENTER_LOG_Z) {
        if (Math.abs(targetLogZ - page.view.patLogZoom) < 1e-11) return false;
        if (!page.hand.inTick) getPageLoop().beforePan();
        const boxD = disc.rect();
        const Wd = boxD.width, Hd = boxD.height;
        const RpxBaseD = disc.RpxBase(), SBaseD = disc.SBase();
        const ax = !isPlaying && Number.isFinite(x) ? x : 0.5 * Wd;
        const ay = !isPlaying && Number.isFinite(y) ? y : 0.5 * Hd;
        let d = deepCur;
        let stepUsed = targetLogZ - page.view.patLogZoom;
        if (!d) {
          // Enter deep mode at the current view first, saving exact reversible entry checkpoint.
          const G0 = disc.hypGeom();
          const ent = enterDeepFromChart(G0, Wd, Hd, page.view.patLogZoom);
          d = ent.deep;
          d.checkpoints = [{
            logZ: page.view.patLogZoom, nx: d.nx, ny: d.ny, h0Px: d.h0Px, kap: d.kap, mode: d.mode,
            vRefPx: d.vRefPx, logScalePx: d.logScalePx, scalePx: d.scalePx,
            view: page.view.m.st.view.slice(), root: page.view.m.st.root,
            colorPerm: page.view.m.st.colorPerm ? page.view.m.st.colorPerm.slice() : null,
            exitChart: { viewOffset: disc.viewOffset().slice(), patZoom: page.view.patZoom, patLogZoom: page.view.patLogZoom },
          }];
          applyDeepShift(ent.T_enter);
          disc.setDeep(d);
        }
        if (targetLogZ <= DEEP_EXIT_LOG_Z) {
          const entry = d.checkpoints && d.checkpoints[0] && d.checkpoints[0].exitChart ? d.checkpoints[0] : null;
          if (entry) {
            restoreDeepCheckpoint(entry);
            disc.setDeep(null);
            disc.setViewOffset(...entry.exitChart.viewOffset);
            page.view.patLogZoom = entry.exitChart.patLogZoom;
            page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
            if (disc.setZoom) disc.setZoom(page.view.patZoom);
            if (targetLogZ < page.view.patLogZoom - 1e-6) {
              return zoomPattern(Math.exp(targetLogZ - page.view.patLogZoom), x, y, targetLogZ - page.view.patLogZoom);
            }
          } else {
            const ex = exitDeepToChart({ ...d, logZ: targetLogZ }, Wd, Hd, RpxBaseD, SBaseD);
            applyDeepShift(ex.T_exit);
            disc.setDeep(null);
            disc.setViewOffset(ex.viewOffX, ex.viewOffY);
            page.view.patLogZoom = ex.logZ;
            page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
            if (disc.setZoom) disc.setZoom(page.view.patZoom);
          }
        } else {
          // Restore saved checkpoint if zooming straight back down past one (zero drift on reversible zooms).
          const cpLast = d.checkpoints && d.checkpoints.length > 1 ? d.checkpoints[d.checkpoints.length - 1] : null;
          if (stepUsed < 0 && cpLast && targetLogZ <= cpLast.logZ) {
            d.checkpoints.pop();
            const st = stepDeepZoom(cpLast, Wd, Hd, targetLogZ - cpLast.logZ, ax, ay, RpxBaseD, SBaseD);
            st.deep.checkpoints = d.checkpoints;
            restoreDeepCheckpoint(cpLast);
            applyDeepShift(st.S_picToOld);
            d = st.deep;
          } else {
            // Chunk large zoom jumps so every incremental S_picToOld stays O(1) and settles safely.
            let rem = stepUsed;
            const maxChunk = 1.0;
            while (Math.abs(rem) > 1e-12) {
              const chunk = Math.abs(rem) > maxChunk ? Math.sign(rem) * maxChunk : rem;
              const st = stepDeepZoom(d, Wd, Hd, chunk, ax, ay, RpxBaseD, SBaseD);
              st.deep.checkpoints = d.checkpoints;
              applyDeepShift(st.S_picToOld);
              d = st.deep;
              if (chunk > 0) maybePushCheckpoint(d, page.view.m.st.view, page.view.m.st.root, page.view.m.st.colorPerm);
              rem -= chunk;
            }
          }
          disc.setDeep(d);
          page.view.patLogZoom = d.logZ;
          page.view.patZoom = safeLinearZoom(page.view.patLogZoom);
        }
        governor.suppressMotionAdaptation(1500);
        page.pane.sharpAnchor = null;
        if (disc.invalidateSharpAnchor) disc.invalidateSharpAnchor();
        if (pane && pane.setZoom) pane.setZoom(page.view.patZoom, { sync: false });
        getPageLoop().camAcc.addZoom(stepUsed, 0.5 * Wd - ax, 0.5 * Hd - ay);
        if (!page.hand.inTick) { if (paneBridge.on) panePush(false); touch(); }
        page.pane.scStale = true;
        page.pane.dirty2 = true;
        if (fluid) fluid.markDirty();
        page.view.movedAt = performance.now();
        request();
        return true;
      }
    }
    const ec = page.view.m && page.view.m.kind === 'E' ? activeEuclidChart() : null;
    const hasPointer = !isPlaying && Number.isFinite(x) && Number.isFinite(y) && page.view.m && page.view.m.kind !== 'B';
    // Pure Euclidean screen-space zoom (scales chart center (cx, cy) and radius Rpx around (x, y) with zero hyperbolic
    // translation or spherical rolling) on Poincaré/Klein discs, projected/Riemann/ring Euclidean charts, and locked rosettes.
    const screenZoom = hasPointer && (
      (page.view.m.kind === 'H' && page.view.chartKind !== 'uhp' && page.view.chartKind !== 'band')
      || (page.view.m.kind === 'E' && (ec !== 'plane' || lockedRosette()))
    );
    let beforePt = null, beforeUhp = null, beforeBand = null, box = null, uhpY = y;
    let rawNextZoom = page.view.patZoom * factor;
    if (hasPointer && !screenZoom) {
      if (page.view.m.kind === 'H' && page.view.chartKind === 'uhp') {
        const G1 = disc.hypGeom ? disc.hypGeom() : null;
        if (G1 && G1.S > 0) {
          uhpY = Math.min(y, G1.y0 - 0.5);
          const u1 = (x - G1.cx) / G1.S, v1 = (G1.y0 - uhpY) / G1.S;
          if (v1 > 1e-4) {
            beforeUhp = [u1, v1];
            rawNextZoom = uhpAnchorZoom(G1, page.view.patZoom, factor, uhpY);
          }
        }
      } else if (page.view.m.kind === 'H' && page.view.chartKind === 'band') {
        const p = disc.toPoint(x, y);
        beforeBand = p ? toBand(p.p) : null;
      } else if (page.view.m.kind === 'E' && isFrieze(page.view.m) && ec === 'plane') {
        box = disc.rect();
        beforePt = disc.toPoint(x, box && box.height > 0 ? box.height * 0.5 : y);
      } else if (!lockedRosette()) {
        beforePt = disc.toPoint(x, y);
      }
    }
    const prevZoomForLog = page.view.patZoom;
    const nextZoom = Math.max(patZoomMin(), clampPatZoom(rawNextZoom));
    if (Math.abs(nextZoom - page.view.patZoom) < 1e-9) return false;
    // A final two-finger sample can arrive on release, before the next
    // animation tick. Include its pivot correction even for a fixed midpoint.
    if (!page.hand.inTick) getPageLoop().beforePan();
    page.view.patZoom = nextZoom;
    page.view.patLogZoom = Math.log(nextZoom);
    governor.suppressMotionAdaptation(1500);
    let zoomDx = 0, zoomDy = 0;
    if (screenZoom && disc.setZoomAbout) {
      const cx = disc.cx(), cy = disc.cy();
      disc.setZoomAbout(page.view.patZoom, x, y);
      // Only the displacement caused by this gesture can be exposed.
      // A layout change or a recentre between draws must stay sharp.
      if (page.view.m.kind === 'H' || (page.view.m.kind === 'E' && ec === 'riemann')) {
        zoomDx = disc.cx() - cx;
        zoomDy = disc.cy() - cy;
      }
      page.pane.sharpAnchor = null;
      if (disc.invalidateSharpAnchor) disc.invalidateSharpAnchor();
    } else if (disc.setZoom) {
      disc.setZoom(page.view.patZoom);
    }
    if (pane && pane.setZoom) pane.setZoom(page.view.patZoom, { sync: false });
    if (hasPointer && !screenZoom) {
      if (page.view.m.kind === 'E' && beforePt) {
        const afterPt = disc.toPoint(x, isFrieze(page.view.m) && ec === 'plane' && box ? box.height * 0.5 : y);
        if (afterPt) movePattern(beforePt.z, afterPt.z, true, true, null, true);
        if (isFrieze(page.view.m)) page.view.m.st.view[5] = 0;
      } else if (page.view.m.kind === 'H' && page.view.chartKind === 'uhp' && beforeUhp) {
        const G2 = disc.hypGeom ? disc.hypGeom() : null;
        if (G2 && G2.S > 0) {
          const u2 = (x - G2.cx) / G2.S, v2 = (G2.y0 - uhpY) / G2.S;
          if (v2 > 1e-4) movePattern(beforeUhp, [u2, v2], true, true, null, true);
        }
      } else if (beforeBand) {
        const p = disc.toPoint(x, y), after = p ? toBand(p.p) : null;
        if (after && Math.abs(beforeBand[1]) < 1.5 && Math.abs(after[1]) < 1.5) movePattern(beforeBand, after, true, true);
      } else if (page.view.m.kind === 'S' && beforePt) {
        const afterPt = disc.toPoint(x, y);
        if (activeSphereChart() === 'peirce' && afterPt && beforePt.pq && afterPt.pq) movePattern(beforePt.pq, afterPt.pq, true, true, null, true);
        else if (afterPt && beforePt.p && afterPt.p) movePattern(beforePt.p, afterPt.p, true, true, null, true);
      }
    }
    getPageLoop().camAcc.addZoom(Math.log(nextZoom / Math.max(1e-6, prevZoomForLog)), zoomDx, zoomDy);
    if (!page.hand.inTick) { if (paneBridge.on) panePush(false); touch(); }
    if ((getPageLoop().isFluidBare() && getPageLoop().isBareFluidRimCurrent()) || (page.view.m && page.view.m.kind === 'E' && activeEuclidChart() === 'riemann')) {
      if (getPageLoop().isFluidBare()) fluid.setNeedsRender(true);
      else fluid.markDirty();
      page.pane.scStale = true;
      page.pane.dirty2 = true;
    } else { fluid.markDirty(); page.pane.dirty2 = true; }
    page.view.movedAt = performance.now();
    request();
    return true;
  }

  function setZoom(z, quiet = false) {
    const nz = Math.max(patZoomMin(), clampPatZoom(z));
    const deepWas = disc.deep ? disc.deep() : null;
    if (page.view.m && page.view.m.kind === 'H' && (deepWas || nz > Math.exp(DEEP_ENTER_LOG_Z))) {
      const dLog = Math.log(nz) - page.view.patLogZoom;
      zoomPattern(nz / Math.max(1e-12, page.view.patZoom), NaN, NaN, dLog);
      if (!quiet) address();
      return page.view.patZoom;
    }
    page.view.patZoom = nz;
    page.view.patLogZoom = Math.log(nz);
    governor.suppressMotionAdaptation(1500);
    if (disc.setDeep) disc.setDeep(null);
    if (disc.setZoom) disc.setZoom(page.view.patZoom);
    if (pane && pane.setZoom) pane.setZoom(page.view.patZoom, { sync: false });
    if (paneBridge.on) panePush(false);
    if ((getPageLoop().isFluidBare() && getPageLoop().isBareFluidRimCurrent()) || (page.view.m && page.view.m.kind === 'E' && activeEuclidChart() === 'riemann')) {
      if (getPageLoop().isFluidBare()) fluid.setNeedsRender(true);
      else fluid.markDirty();
      page.pane.scStale = true;
      page.pane.dirty2 = true;
    } else { fluid.markDirty(); page.pane.dirty2 = true; }
    page.view.movedAt = performance.now();
    request();
    if (!quiet) address();
    return page.view.patZoom;
  }

  return { fenceFlat, movePattern, turnPattern, moveStep, applyDeepShift, zoomPattern, setZoom };
}
