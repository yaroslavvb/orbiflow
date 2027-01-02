// page-places.js — home, and the places that the picture can be brought to: a feature, a generator, a cut.
//
//   centre(keepGo)          home: no zoom, no turn, the surface's own frame
//   wayHome()               Reload, by every hand: the place that is kept, the generator Play goes by, or home
//   placeChosen(pt)         a place of Reload's list; keptPlace() is the one it goes to
//   centreOnWayId(id), centreOnGen(base, set, gen), wayChosen()   a generator, by Play's list or by Time + Color's
//   showCut(id)             the picture glides until the cut's line runs through its middle: stepGlide, frame by frame
//   lightPlace(pt)          the generator of a place is drawn over the picture while a pointer is on it in the list
//   installRightClick()     a right click on a feature of the pattern brings it to the middle

import { request } from './loop.js';
import { pan, recentre, forgetCam } from './model.js';
import { uhpBorelMotion, toUhp, chartGeom } from './chart.js';
import { standOnBand, nearerWayUp, layPart } from './band-line.js';
import { euclidSubtype, isFrieze, defaultRiemannView } from './euclid-chart.js';
import { mul, inv, frameToward, dist, footOn, pointOn, tidyFar, straightStep, partStep, ORIGIN } from './hyp.js';
import { stepSphere } from './sphere.js';
import { picToDomMatrix } from './fluid-domain.js';
import { tcGens, tcGroup } from './tc-kernel.js';
import { apply3, describeIso, invIso, mul3 } from './tc-group.js';
import { slideShown } from './gen-names.js';
import { isoTargetOf } from './play-way-matrix.js';
import { copyNear } from './place-target.js';
import { nearestOf } from './play-way-near.js';
import { aimedStep } from './page-views.js';
import { findSpecialTarget, specialPointsOf } from './centre-pop.js';

export function createPagePlaces({ page, ask, parts, dom: { $, still, p2El, stage2 } }) {
  const { disc, pane: { pane }, fluid } = parts;
  const { hasPattern, onBand, activeEuclidChart, zoomTold } = ask;
  const { uhpAngleFor, aim, aimNow, aimedDisc } = parts.aim;

  /**
   * What is going is put down: a glide, the cut whose slider was held, the names as they were seeded, and Play. `keepGo`:
   * Play as it was asked for (playCtrl.asked()), where the caller takes it up again after the move; it is then set aside
   * and not stopped.
   */
  function putDown(keepGo) {
    page.hand.glide = null;
    if (keepGo) parts.play.clearPlay(); else parts.play.stopPlay();
    parts.cuts.unslide(); page.hand.probedSlideId = null; page.pane.tagsSeeded = false;
  }
  /** The view is brought home, and nothing is drawn of it yet: a place or a generator is found from there, and the picture goes on to it. `keepGo`: as putDown has it. */
  function goHome(keepGo) {
    parts.meters.getSkipLog()?.recordEvent('centre', { from: zoomTold(), to: zoomTold(1) });
    parts.meters.fidelity.suppress(450);
    parts.meters.fidelity.resetMetrics();
    parts.meters.governor.suppressMotionAdaptation(1500);
    parts.meters.resetFidelityZoom(1);
    parts.loop.resetRestOnCentre();
    page.pane.sharpAnchor = null;
    disc.invalidateSharpAnchor();
    putDown(keepGo);
    page.view.patZoom = 1;
    page.view.patLogZoom = 0;
    disc.setDeep(null);
    disc.setViewOffset(0, 0);
    disc.setZoom(1);
    if (pane && pane.setZoom) pane.setZoom(1, { sync: false });
    disc.stop(); disc.resetNames();
    parts.camera.standAnew();
    recentre(page.view.m);
    if (page.view.m.kind === 'S') disc.setPeircePan(page.view.m.st.peircePan);
    parts.play.asChosen();
    if (page.view.m.kind === 'H') { page.view.uhpAngle = uhpAngleFor(page.view.m, page.view.chartKind); parts.charts.openAxis(); disc.setChart(page.view.chartKind, page.view.uhpAngle); }
    if (page.view.m.kind === 'E') {
      const sub = euclidSubtype(page.view.m) || 'wallpaper';
      page.view.riemannView = defaultRiemannView(sub, activeEuclidChart()); page.view.turnedBalls = {}; page.view.riemannSubtype = sub;
      disc.setEuclidSubtype(sub);
      disc.setRiemannView(page.view.riemannView);
      parts.charts.syncRingCopies();
      parts.charts.syncLockY();
    }
    aim.top = aim.bot = false;
    { const turned = aim.turns; aimNow(true); if (aim.turns !== turned) forgetCam(page.view.m); }
    if (onBand()) { const S = standOnBand(page.view.m); if (S) { page.view.gone = S.slice(); forgetCam(page.view.m); } page.view.bandDepth = 0; page.view.bandLost = false; }
    parts.cuts.ensureGeoFresh();
  }
  /**
   * The picture stands where it was to go: it is drawn anew, Play goes on if it was on (`keepGo`: playCtrl.asked() of before
   * the move), and the address is written. Once for a press: until Wed 23 Dec 2026 a place of Reload's list had the commas'
   * pane built and the address written for the picture at home as well, which nobody saw.
   */
  function arrive(keepGo) {
    parts.loop.resetRestOnCentre();
    parts.pane.paneBuild(false, true);
    parts.cuts.refreshPreview();
    fluid.markDirty();
    page.pane.dirty2 = true;
    if (!(keepGo && parts.play.takeUp(keepGo))) { request(); parts.url.address(); }
  }
  /** The picture is brought home; at the end of Unfold, to where that has it while nobody has moved it: about the middle of the tile (page-open-hand.js, lead). */
  function centre(keepGo = null) { goHome(keepGo); if (parts.print.lent()) parts.openHand.lead(); arrive(keepGo); }
  function showCut(id) {
    if (page.view.m.kind !== 'H') return;
    parts.cuts.finishMoves(); page.hand.glide = null; parts.play.stopPlay();
    page.hand.farCut = null;
    parts.scene.ensureScene();
    const its = (sc) => nearestOf(sc.lines, (l) => (String(l.c) === String(id) ? Math.abs(l.n[2]) : Infinity));
    const best = (page.pane.sc && its(page.pane.sc)) || copyNear(page.view.m, 7, its);
    if (!best) { parts.words.say(`No line of ${parts.words.cutName(id)} is within reach of the picture here: drag the pattern towards it.`, 'warn'); return; }
    const foot = footOn(ORIGIN, best.n), d = dist(ORIGIN, foot) - 0.002;
    const name = parts.words.cutName(id), Name = name[0].toUpperCase() + name.slice(1);
    // (on the band the cut's waist is laid level in the middle as well: the chart then shows what goes round that cut, and
    // Play slides the sheet along it)
    const lay = onBand() ? nearerWayUp(best.n) : undefined;
    if (!(d > 1e-3) && !(lay && Math.abs(lay[0]) > 1e-6)) { parts.words.say(`<b>${Name}</b> runs through the middle of the pattern already.`); return; }
    page.hand.glide = { id, p: foot, b: pointOn(frameToward(foot, ORIGIN), d), lay, e: 0, t0: 0 };
    parts.words.say(`<b>${Name}</b> runs through the middle of the pattern now: its sliders move the side across it.`);
    if (still) stepGlide(Infinity);
    request();
  }
  function stepGlide(t, dtMs = NaN) {
    const g = page.hand.glide;
    if (!g) return false;
    let u;
    if (!Number.isFinite(t)) u = 1;
    else if (Number.isFinite(dtMs) && dtMs > 0) { g.elapsed = (g.elapsed || 0) + dtMs; u = Math.min(1, g.elapsed / 420); }
    else { if (!g.t0) g.t0 = t; u = Math.min(1, (t - g.t0) / 420); }
    const e = u * u * (3 - 2 * u);
    if (e > g.e) {
      const share = u >= 1 ? 1 : (e - g.e) / (1 - g.e);
      g.e = e;
      if (page.view.chartKind === 'uhp') {
        const G = chartGeom('uhp', 2, 2, page.view.uhpAngle);
        const left = uhpBorelMotion(page.view.uhpAngle, toUhp(G, g.p), toUhp(G, g.b));
        if (left) parts.camera.moveStep(u >= 1 ? left : { S: left.part(share), part: left.part, frac: share });
      } else if (g.lay) {
        const n = g.lay, part = (f) => layPart(n, f);
        if (parts.camera.moveStep({ S: part(share), part, frac: share }) && u >= 1) { page.view.bandDepth = 0; page.view.bandLost = false; }
      } else {
        if (g.about === undefined) g.about = aimedDisc(true);
        if (g.about !== null && aimedDisc(g.about === 0) === g.about) {
          const left = aimedStep(g.p, g.b, g.about);
          if (left) parts.camera.moveStep(u >= 1 ? left : { S: left.part(share), part: left.part, frac: share });
          page.view.home = ORIGIN.slice();
        } else {
          const left = straightStep(page.view.home, g.p, g.b);
          if (left.d > 0) parts.camera.moveStep(u >= 1 ? left : partStep(left, left.d * share));
        }
      }
    }
    if (u >= 1) { page.hand.glide = null; page.hand.probedSlideId = null; parts.pane.settleAll(); if (!page.hand.inTick) parts.pane.panePush(false); parts.cuts.refreshPreview(); fluid.markDirty(); page.pane.dirty2 = true; parts.url.address(); return false; }
    return true;
  }
  /** The picture, at home, is moved so that `target` stands in its middle (place-target.js, findSpecialTarget; play-controller.js, wayTarget). */
  function moveToTarget(target) {
    if (!target) return;
    if (target.kind === 'S') {
      const p = target.p;
      if (p[2] < -0.999999) stepSphere(page.view.m.st, Math.PI, 0, 0);
      else pan(page.view.m, p, [0, 0, 1]);
      page.view.moves++; page.view.movedAt = performance.now();
    } else if (target.kind === 'E') {
      const p = target.p, ec = activeEuclidChart();
      if (isFrieze(page.view.m) && (ec === 'plane' || ec === 'ring')) {
        pan(page.view.m, [p[0], 0], [0, 0]);
        page.view.m.st.view[5] = 0;
        disc.carryFlat(-p[0], 0);
      } else {
        pan(page.view.m, [p[0], p[1]], [0, 0]);
        disc.carryFlat(-p[0], -p[1]);
      }
      if (page.view.m.euclid) parts.camera.fenceFlat();
      page.view.moves++; page.view.movedAt = performance.now();
    } else if (target.kind === 'H' && target.S) {
      if (dist(ORIGIN, target.p) > 1e-9) {
        parts.camera.moveStep({ S: target.S }, 0, true, true);
        parts.pane.settleAll();
        forgetCam(page.view.m);
      }
    }
  }
  /**
   * A place of Reload's list is brought to the middle. Play goes on through it: his note of Thu 17 Dec 2026, 09:53,
   * "When the thing is animating and I change a different camera view by a long press on reload, it shouldn't stop the
   * animation; the animation should continue." Until then the way home stopped Play, and so did every place.
   */
  function centreOn(pt) {
    if (!page.view.m || page.view.m.kind === 'B' || !pt) { centre(); return; }
    const keepGo = parts.play.asked();
    goHome(keepGo);
    // (the scene is the picture's as it stands, and the picture has just gone home: the scene of before the move would
    //  give the place where it was seen from there, so that a place chosen twice, or from a view dragged aside, came
    //  to another spot on a flat or a round surface. The address does not change with the view, so the scene is told.)
    page.pane.scStale = true;
    moveToTarget(findSpecialTarget(page.view.m, pt, page.view.m.kind === 'H' ? null : parts.scene.ensureScene()));
    arrive(keepGo);
  }
  /**
   * A press on Reload while Play's path is a generator of the list (an orbit about Q3, the mirror ∗6–∗4): the generator
   * is brought to the middle, and Play goes on if it was on. His note of Wed 16 Dec 2026, 13:03: "if I selected a
   * trajectory like orbit 4 or orbit 6, then just a single click on the reset should center on the generator, so I can
   * orbit it more clearly." A generator that is one place's own (the turn about Q3) is centred as that place of Reload's
   * list is: one move for both. Says whether it did: with no generator chosen, or one that has no place of its own (a
   * slide of the plane, a spin), the caller goes home (wayHome). It is the one that he chose, also where a swipe has led Play
   * off it since: Play goes round it again from there (play-set-path.js, asChosen).
   */
  function centreOnWay() {
    if (!page.view.m || page.view.m.kind === 'B') return false;
    const dir = parts.play.chosenDir();
    if (dir === null || dir === undefined || typeof dir === 'number') return false;
    const id = parts.play.wayPlace(dir), pt = id === null ? null : specialPointsOf(page.view.m).find((x) => x.id === id) || null;
    if (pt) { centreOn(pt); return true; }
    if (!parts.play.wayTarget(dir, parts.timeColor.tcCardBase())) return false;
    const keepGo = parts.play.asked();
    goHome(keepGo);
    // (where the generator is, told anew from home: the picture has just moved)
    moveToTarget(parts.play.wayTarget(dir, parts.timeColor.tcCardBase()));
    arrive(keepGo);
    return true;
  }
  /** Map a generator matrix `M` in domain `base` to a centre target `{ kind, p, S? }` in the current picture frame. */
  function genTargetOf(base, M) {
    if (!page.view.m || page.view.m.kind === 'B' || !base || !M) return null;
    let what = null;
    try {
      const P = picToDomMatrix(page.view.m, base);
      if (!P) return null;
      // (a slide of the plane has no line of its own: the step that is lit for it is brought there, tc-over.js)
      if (page.view.m.kind === 'E' && describeIso('E', M).type === 'slide') return { kind: 'E', p: apply3(page.view.m.st.view, slideShown(page.view.m, base, tcGroup(base).p0, M).mid) };
      const Mpic = page.view.m.kind === 'H' ? tidyFar(mul(inv(P.M), mul(M, P.M)))
        : page.view.m.kind === 'E' ? mul3(invIso('E', P.Vi), mul3(M, P.Vi))
          : page.view.m.kind === 'S' ? mul3(P.view, mul3(M, invIso('S', P.view))) : null;
      what = Mpic ? describeIso(page.view.m.kind, Mpic) : null;
    } catch { /* no motion of the picture */ }
    return isoTargetOf(page.view.m.kind, what, { withLimit: true });
  }
  /** Right-clicking a generator row in Time + Color centres the picture on that generator (n-1219-125855). */
  function centreOnGen(base, setIdx, genIdx) {
    if (!page.view.m || page.view.m.kind === 'B') return false;
    const b = base || parts.timeColor.tcCardBase();
    const gens = b ? tcGens(b, setIdx) : null;
    const g = gens && gens[genIdx];
    if (!g || !g.M) return false;
    if (!genTargetOf(b, g.M)) return false;
    const keepGo = parts.play.asked();
    goHome(keepGo);
    moveToTarget(genTargetOf(b, g.M));
    arrive(keepGo);
    parts.url.touch();
    return true;
  }
  /** Right-clicking a generator chip inside Play's trajectory menu centres it without toggling Play (n-1219-125855). */
  function centreOnWayId(wayId) {
    if (!page.view.m || page.view.m.kind === 'B' || !wayId) return false;
    const id = parts.play.wayPlace(wayId), pt = id === null ? null : specialPointsOf(page.view.m).find((x) => x.id === id) || null;
    if (pt) { centreOn(pt); parts.url.touch(); return true; }
    if (!parts.play.wayTarget(wayId, parts.timeColor.tcCardBase())) return false;
    const keepGo = parts.play.asked();
    goHome(keepGo);
    moveToTarget(parts.play.wayTarget(wayId, parts.timeColor.tcCardBase()));
    arrive(keepGo);
    parts.url.touch();
    return true;
  }
  /**
   * The way home, by every hand: a press on Reload (and its hold where the surface has no place to list), the keys 0
   * and Home. (A double click on the picture was one until Mon 28 Dec 2026: by his note of that day, 18:19, it brings
   * the picture nearer, two-taps.js.) A generator of the list chosen in Play is brought to the middle
   * (centreOnWay); with none, or one that has no place of its own, the picture goes home. Play goes on through either:
   * his note of Thu 17 Dec 2026, 13:51, "reload button … change the position shouldn't stop the rotation motion". Until
   * then a press with no place to go to stopped Play (a slide of the plane, a glide, the shortest closed geodesic), and
   * the keys stopped it whatever its path and never went to the generator.
   */
  function wayHome() {
    const kept = keptPlace();
    if (kept) { centreOn(kept); return; }
    // (Play as it was asked for, from home: it goes on at once, or waits for the pattern to be in sight with its key pressed)
    if (!centreOnWay()) centre(parts.play.asked());
  }
  /** The place Reload goes to (page.choice.centreAt keeps its id): one of the surface's named places, or null for none. */
  function keptPlace() {
    if (page.choice.centreAt === null || !page.view.m || page.view.m.kind === 'B') return null;
    return specialPointsOf(page.view.m).find((x) => x.id === page.choice.centreAt) || null;
  }
  /** A place was chosen in Reload's list: it comes to the middle and is kept; the kept one, pressed again, is put down and the picture goes home. */
  function placeChosen(pt) {
    if (pt && pt.id === page.choice.centreAt) { page.choice.centreAt = null; wayHome(); parts.url.touch(); return; }
    page.choice.centreAt = pt ? pt.id : null;
    centreOn(pt);
    parts.url.touch();
  }
  /**
   * A path was chosen in Play's list by its key: its generator comes to the middle, as a press on Reload brought it
   * until now, and Play goes on if it was on. His note of Fri 18 Dec 2026, 09:24: "choosing a motion after the long
   * press, like the ∗6 or the ∗4, should automatically center the page appropriately, so the motion selector also
   * activates an appropriate centering command." A path with no place of its own (a slide of the plane) moves nothing.
   */
  function wayChosen() {
    page.choice.centreAt = null;
    centreOnWay();
    // (his note of Sat 19 Dec 2026, 12:16: choosing a trajectory centres it and starts it right away)
    if (!parts.play.isOn()) parts.play.toggleByHand();
    parts.url.touch();
  }
  /** The generator of a place of Reload's list is lit over the picture while a mouse, a Pencil or the keyboard is on the place (null: none). */
  let placeLit = false;
  function lightPlace(pt) {
    let M = null;
    try { M = pt ? parts.play.placeMatrix(pt.id, parts.timeColor.tcCardBase()) : null; } catch { /* a place that no generator goes with */ }
    if (M) { placeLit = true; parts.timeColor.tcOverlay.show(M); }
    else if (placeLit) { placeLit = false; parts.timeColor.tcOverlay.hide(); }
  }

  /**
   * A right click on a feature of the picture brings it to the middle, as one on its row in the lists does (n-1219-125855), and
   * Reload keeps it. The picture has no menu of the browser's (page-ui-input.js, handsOnPane): over empty ground nothing
   * happens. A finger's hold is no right click: the picture is held so.
   */
  function installRightClick() {
    stage2.addEventListener('contextmenu', (ev) => {
      if ((ev.target !== $('c2') && ev.target !== p2El && ev.target !== stage2) || ev.pointerType === 'touch' || !hasPattern() || parts.copies.painting()) return;
      const r = disc.rect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      const at = disc.toPoint(x, y) || (disc.toRimPoint && disc.toRimPoint(x, y)), unit = at ? disc.unitAt(at.p) : 0, pt = at && parts.pick.placeAt(at.p, unit);
      // (a mirror between two corners is no place of the list: it is known as the way of Play's that runs along it)
      if (!pt) { const R = at && parts.pick.mirrorAt(at.p, unit); if (R) centreOnWayId(parts.play.mirrorWay(R)); return; }
      page.choice.centreAt = pt.id;
      centreOn(pt);
      parts.url.touch();
    });
  }

  return {
    putDown, centre, showCut, stepGlide, centreOnGen, centreOnWayId, wayHome, keptPlace, placeChosen, wayChosen, lightPlace,
    installRightClick,
  };
}
