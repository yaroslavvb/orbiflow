// unfold-figure.js — the first leg of Unfold begins on the page's own figure: where The Folding's coordinates lie on it, by the
// first of the ways that the sheet and the figure allow. Pure: no DOM, no WebGL.

import { toKleinPt } from './unfold-scene.js';
import { handleLeadSets } from './unfold-handle-lead.js';
import { leadPlan, leastTurn } from './unfold-lead.js';
import { turnAbout } from './unfold-cell.js';
import { add, addScaled } from './vendor/zipper/geo/vec.js';
import { patternTurn } from './unfold-eye.js';
import { cross2, fittedTurn } from './unfold-fit.js';
import { mapUnfold } from './unfold.js';
import { PLANE, foldedCorners, cutSquares, planar, makeXform, similarity, makeStartSets, onDisc, startOn, drawIn, standIn } from './unfold-figure-place.js';
import { onRoundPlate, ballSpikes, plateCorners, onCorners, twoCornerPlate, oneCornerPlate, conePlateHyp } from './unfold-figure-ways.js';

/**
 * Where The Folding's coordinates lie on the page's figure, and how the first leg goes.
 *   fig   { pose, feats }: figure.js's pose of the surface as the stage shows it ({ pieces, centre, radius }), and
 *         model.js's featuresOf ([{ i, kind, order, color }])
 * -> null with no figure; else {
 *      kind    'morph': a ball whose ends are the cone points becomes the pillow, corner on spike;
 *              'plate': a plate of mirrors becomes the tile, corner on corner;
 *              'cone-plate': a plate with a cone point on it closes like a book;
 *              'tube', 'band', 'handle', 'pouch', 'crosscap', 'bottle', 'necks', 'spindle': unfold-lead.js's plans;
 *              'fade': the folded surface stands in the figure's place and the view fades between them (with `exact`
 *              it is the figure itself; with `sets` its points start on the figure after all, as the handles' do)
 *      sc, turn, cf, cw    a point p of The Folding is the world's cw + sc Q (p - cf), Q: x, y, z to U, V, N turned
 *                          by `turn` in the plane
 *      q       Q as a quaternion; toWorld(p, out), toFold(X, out)
 *      home    { c, r }: the page's frame of its figure (world), which the first leg starts in
 *      match   for each class of marked points, the page's feature it is (its index), or -1
 *    }
 * It maps the scene at t = 1 (mapUnfold) and keeps, for a motion, where every point starts (from) and ends (to).
 */
export function placeOnFigure(scene, fig) {
  const place = fitOnFigure(scene, fig);
  if (place && typeof place.toFold === 'function') place.pinch = figurePinch(fig.pose, place);
  if (place && !scene.hyp?.round) place.patternTurn = patternTurn(scene, place);
  // Every plate with a cone point closes by a turn (mapLead), and not on straight chords alone, which pinch its triangles
  // flat on the way: those of 3∗ to 0.4 % of their size, 270 at a time, where by a turn the least keeps 52 %. Where the
  // corner does not say which turn it is (a plate with none, two of them, one at infinity), it is the one that brings the
  // plate nearest to its pouch. (2∗: 0.9 % and 19 %, 2∗22: 3 and 85, 5∗2: 0.7 and 75, 2∗∞∞: 1.0 and 68.)
  if (place && place.kind === 'cone-plate' && place.sets && !place.carry && place.cf) {
    const sheet = place.sets.find((set) => set.arr === scene.pos);
    if (sheet) place.carry = fittedTurn(sheet.from, sheet.to, place.cf);
  }
  return place;
}

/**
 * The lines the page's figure is pinched along, in the fold's frame: of every cross-cap it draws, the seam where the cap
 * passes through itself, which the page draws as a red capsule (gl3-mesh.js, emitCrosscap: from R + H - k to R + H + k
 * out along the end's direction). A sheet that lies on the figure passes through itself there and only touches itself
 * doing so, which nothing can find on the sheet (self-cross.js says why): unfold-cross.js draws these lines instead.
 * Each is a Float32Array of its two ends.
 */
export function figurePinch(pose, place) {
  const out = [], q = [0, 0, 0];
  for (const p of (pose && pose.pieces) || []) {
    if (p.shape === 'plate' || p.shape === 'tube') continue;
    for (const e of p.ends || []) {
      if (e.kind !== 'cross' || !e.dir || !Number.isFinite(p.R + e.H + e.k)) continue;
      const line = new Float32Array(6);
      for (let i = 0; i < 2; i++) {
        const d = p.R + e.H + (i ? e.k : -e.k);
        place.toFold(addScaled(p.c, e.dir, d), q);
        line.set(q, 3 * i);
      }
      out.push(line);
    }
  }
  return out;
}

/**
 * placeOnFigure's place: of the ways below, the first that the sheet and the figure allow. What they read is `on`:
 *   scene, pose, feats    what placeOnFigure is given;   one: the figure's piece, null where it has more;   home
 *   corners               the folded sheet's marked points (foldedCorners)
 *   round, klein          whether the scene is of the sphere, and whether it is drawn in the Klein disc
 *   match, err            the place's own, which each of them fills
 */
function fitOnFigure(scene, fig) {
  const pose = fig && fig.pose, feats = (fig && fig.feats) || [];
  if (!scene || !pose || !pose.pieces || !pose.pieces.length || !(pose.radius > 0)) return null;
  mapUnfold(scene, 1);
  const { hyp } = scene, { fold } = scene.group, home = { c: [pose.centre[0], pose.centre[1], pose.centre[2]], r: pose.radius };
  // (a surface that says itself where it lies on the page's figure: unfold-open.js, whose sheet is that figure)
  if (hyp && typeof hyp.placeOn === 'function') {
    const own = hyp.placeOn(scene, pose, feats, { home, makeXform, ...PLANE });
    if (own) return own;
  }
  const one = pose.pieces.length === 1 ? pose.pieces[0] : null, plate = one && one.shape === 'plate' ? one.plate : null, round = !!(hyp && hyp.round);
  const on = { scene, pose, feats, one, home, corners: foldedCorners(scene), round, klein: !!(hyp && hyp.chart === 'klein' && !round && !hyp.open), match: new Map(), err: 0 };
  let place = null;
  if (plate && fold === 'hinge') place = twoCornerPlate(on) || (!hyp || round ? oneCornerPlate(on) : hyp.O && hyp.mesh ? conePlateHyp(on) : null);
  else if (plate && fold === 'disc') place = (round && hyp.globe && plate.round ? onRoundPlate(on) : null) || onCorners(on, 'plate', plateCorners(on));
  else if (one && !one.shape && fold === 'hinge') place = onCorners(on, 'morph', ballSpikes(on));
  return place || byPlan(on);
}

/**
 * A surface that rolls shut or keeps a mouth (the tube, the band, the ball with a handle, the pouch): its sheet
 * starts on the page's figure too, by the plan unfold-lead.js makes for that figure. The place is the
 * stand-in's, turned as the plan asks: by its own angle; or so that its marks stand as near as a turn brings
 * them to the figure's (the pouch: its two cone points and its mouth); or so that the seam round the ring's
 * tube opens where the handle has its waist.
 * (a ball with necks, of the hyperbolic plane: a mirror's rim or a funnel beside cone points and cusps. It is
 *  given the picture's plane, which is this file's)
 */
function byPlan(on) {
  const { scene, pose, feats, match } = on, { hyp } = scene, base = standIn(on), klein = on.klein && !hyp.handle;
  if (klein) drawIn(scene, 'disc');
  const plan = leadPlan(scene, pose, feats, PLANE);
  if (!plan) {
    if (klein) drawIn(scene, 'klein');
    if (hyp && hyp.handle) {
      const sets = handleLeadSets(scene, base, pose);
      if (sets) base.sets = sets;
      if (scene.axis && scene.axis.length) base.axis = scene.axis;
    }
    return base;
  }
  let turn = turnOfPlan(scene, plan, base, klein);
  if (plan.match) for (const [cls, ft] of plan.match) match.set(cls, ft);
  if (plan.least) {
    // (a start that stays where it is, and asks the closed sheet to turn to where its points have the least way to go;
    //  a point that goes round an axle, from where it stands unturned)
    const still = onDisc(similarity(on, plan.kind, base.sc, 0, base.cf, base.cw), klein), at = plan.make(still), r = at && at.round;
    if (at) turn = -leastTurn(scene, still, base.cw, PLANE, r ? (x, y, z, sd, out) => turnAbout(r.axles[r.at.i], -r.at.by, at(x, y, z, sd, out)) : at);
  }
  const sim = similarity(on, plan.kind, base.sc, turn, base.cf, base.cw), startW = plan.make(onDisc(sim, klein));
  if (klein) drawIn(scene, 'klein');
  if (!startW) return base;
  const round = startW.round ? { at: startW.round.at, axles: startW.round.axles.map(({ o, d }) => { const a = sim.toFold(o), b = sim.toFold(add(o, d)); return { o: a, d: [0, 1, 2].map((i) => (b[i] - a[i]) * sim.sc) }; }) } : null;
  sim.sets = makeStartSets(scene, startOn(sim, startW, klein), !!plan.flat, round);
  if (round) sim.axles = round.axles;
  sim.oneSided = !!plan.oneSided;
  if (plan.flat) cutSquares(scene, sim.sets[0].from);
  // mapUnfold builds new double lines at every t. Keep the ones paired with the first leg for a scrub back.
  if (scene.axis?.length) sim.axis = scene.axis;
  return sim;
}
/** The turn a plan asks of the stand-in's place, where it says: its `turn`, or by its `marks` or its `waist`. */
function turnOfPlan(scene, plan, base, klein) {
  if (Number.isFinite(plan.turn)) return plan.turn;
  if (plan.marks) {
    let S = 0, C = 0;
    for (const mk of plan.marks) {
      const mkA = klein ? toKleinPt(mk.a[0], mk.a[1], 0) : mk.a;
      const a = [(mkA[0] - base.cf[0]) * base.sc, (mkA[1] - base.cf[1]) * base.sc], b = planar(mk.b, base.cw);
      S += cross2(a, b); C += a[0] * b[0] + a[1] * b[1];
    }
    if (Math.hypot(S, C) > 1e-9) return Math.atan2(S, C);
  } else if (plan.waist) {
    const P = scene.fold.params;
    let bx = 0, by = 0, bl = -1;
    for (const e of scene.edges) {
      if (e.mirror) continue;
      let sx = 0, sy = 0;
      const k = e.out.length / 3;
      for (let i = 0; i < k; i++) { const x = e.out[3 * i] - P.center[0], y = e.out[3 * i + 1] - P.center[1], l = Math.hypot(x, y) || 1; sx += x / l; sy += y / l; }
      // (the seam round the tube: all of it in one direction from the ring's middle)
      if (Math.hypot(sx, sy) / k > bl) { bl = Math.hypot(sx, sy) / k; bx = sx; by = sy; }
    }
    const w = planar(plan.waist, base.cw);
    if (bl > 0.9 && Math.hypot(w[0], w[1]) > 1e-9) { const a = Math.atan2(w[1], w[0]) - Math.atan2(by, bx); return Math.atan2(Math.sin(a), Math.cos(a)); }
  }
  return base.turn;
}
