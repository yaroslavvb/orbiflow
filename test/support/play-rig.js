// play-rig.js — Play's controller (src/play-controller.js) over a surface of its own, with a pane that has a size and a hand that is never there: a slide goes frame by frame with no page. For the tests of the
// way that Play goes, and how fast (test/play-legs.test.js).
//
//   createPlayRig(sig, …)      { m, ctrl, run(n, each), setZoom, paintView, movePattern(from, to), pull(S), drag(…), flick(dir), rest(far), take(chart), goHome() }; run: so many frames of a sixtieth of a second, each(i) before each of them; pull: a hand moves the picture by S and lets go
//                              drag: a hand on the picture under Play, which turns it by `turn` and slides it by `far` the way `way` (radians) in twenty frames, as page-camera.js tells it to Play, and lets go; meanwhile: what is done half way; flick: a swipe that steers, and its picture comes to rest, or, not `rests`, runs on till rest(far)
//                              take: the picture is seen in another of its round charts, as page-charts.js has it (setChart); goHome: a press on Reload (page-places.js, goHome and arrive)
//   pointsOf(m), kindsOf(m)    the surface's points of an order near the middle, { p, order, id }; and the nearest of each kind, the highest order first
//   bring(m, p)                the point p of the picture is brought to its middle
import { playState } from './play-state.js';
import { makeModel, parseSignature, featuresOf, shift, pan, recentre, settle, refreshView, cuspDepth, funnelDepth, placed, CUSP_DEPTH_MAX, CUSP_DEPTH_MAX_UHP, FUNNEL_DEPTH_MAX } from '../../src/model.js';
import { I3, ORIGIN, apply, mul, slide, tidy } from '../../src/hyp.js';
import { chartGeom } from '../../src/chart.js';
import { sphereChartGeom, isSheetChart } from '../../src/sphere-chart.js';
import { panPeirce, stepSphere } from '../../src/sphere.js';
import { euclidSubtype, euclidChartGeom, defaultRiemannView, stepRiemannView, spinRiemannView, RING_KAPPA } from '../../src/euclid-chart.js';
import { asBall } from '../../src/chart-kinds.js';
import { createPlayController } from '../../src/play-controller.js';
import { scene } from '../../src/pattern.js';
import { looseWeave } from '../../src/page-weave.js';
import { WEAVE } from '../../src/flat-weave.js';

export function createPlayRig(sig, { chart = '', W = 1717, H = 852, deps = {} } = {}) {
  const m = makeModel(parseSignature(sig)), subtype = euclidSubtype(m) || 'wallpaper', feats = featuresOf(m);
  let ck = chart || 'disc', sc = chart || 'globe', ec = chart || 'plane', zoom = 1, gone = I3.slice(), riemannView = defaultRiemannView(subtype, ec), t = 1000, held = false, isThrown = false, swipe = null, swipes = 0;
  const paintView = () => {
    const geom = m.kind === 'H' ? chartGeom(ck, W, H, 0, zoom) : null, sphereGeom = m.kind === 'S' ? sphereChartGeom(sc, W, H, m.st.peircePan, zoom) : null, euclidGeom = m.kind === 'E' ? euclidChartGeom(ec, W, H, { subtype, zoom, riemannView }) : null, G = geom || sphereGeom || euclidGeom;
    return { kind: m.kind, W, H, zoom, originScale: G.originScale, scaleE: G.scaleE, Rpx: G.Rpx, geom, sphereGeom, euclidGeom };
  };
  const settleAll = () => { if (m.kind === 'H' && !m.st.elementary && !(apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre)[2] < Math.cosh(2.2))) settle(m); };
  const moveStep = ({ S, allowExcursion }) => {
    const was = { view: m.st.view.slice(), root: m.st.root, gone, deep: cuspDepth(m), far: funnelDepth(m) };
    shift(m, S); gone = tidy(mul(S, gone)); settleAll();
    const cap = allowExcursion || ck === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX, end = allowExcursion ? CUSP_DEPTH_MAX_UHP : FUNNEL_DEPTH_MAX;
    if (!placed(m) || cuspDepth(m) > Math.max(cap, was.deep) + 1e-9 || funnelDepth(m) > Math.max(end, was.far) + 1e-9) { m.st.view = was.view; m.st.root = was.root; gone = was.gone; refreshView(m); return; }
    ctrl.ride(S);
  };
  const movePattern = (from, to) => {
    const dx = to[0] - from[0], dy = to[1] - from[1];
    if (m.kind === 'S') { if (isSheetChart(sc)) panPeirce(m.st, dx, dy); else pan(m, from, to); } else if (asBall(ec)) riemannView = stepRiemannView(riemannView, from, to);
    else pan(m, [0, 0], ec === 'ring' ? [RING_KAPPA * dx, 0] : [dx, m.st.frieze ? 0 : dy]);
  };
  const turnPattern = (p, a, free = false) => {
    if (m.kind === 'S') { stepSphere(m.st, p[0] * a, p[1] * a, p[2] * a); return; }
    if (asBall(ec) && !free) { riemannView = spinRiemannView(riemannView, a); return; }
    const c = Math.cos(a), s = Math.sin(a);
    m.st.view = mul([c, -s, p[0] - c * p[0] + s * p[1], s, c, p[1] - s * p[0] - c * p[1], 0, 0, 1], m.st.view);
  };
  const nothing = () => {}, isOf = (key) => (mod) => !!mod?.st?.[key];
  const ctrl = createPlayController({
    ...playState(() => m, { getChartKind: () => ck, getGone: () => gone }),
    getSphereChart: () => sc, activeEuclidChart: () => (m.kind === 'E' ? ec : 'plane'), getWeave: () => null, getWeaveOpts: () => WEAVE, looseWeave: () => looseWeave(m),
    isFluidy: () => false, isRosette: isOf('rosette'), isFrieze: isOf('frieze'), isShown2: () => true, isStill: () => false,
    getDisc: () => ({ stop: () => { swipe = null; isThrown = false; }, hasHand: () => held, moving: () => isThrown, swipeInfo: () => swipe, euclidGeom: () => paintView().euclidGeom, paintView }),
    getPaneState: () => ({ paneOn: false, paneB: null, setPaneB: nothing }), resetGone: () => { gone = I3.slice(); }, resetHome: nothing, getSkipLog: () => null, getGoBtn: () => null,
    orderAt: (f) => (Number.isFinite(feats[f]?.order) ? feats[f].order : 0), playable: () => null, moveStep, movePattern, movePlane: (dx, dy) => pan(m, [0, 0], [dx, dy]), turnPattern, settleAll, fenceFlat: () => false, panePush: nothing, refreshPreview: nothing,
    fluidMarkDirty: nothing, markDirty2: nothing, request: nothing, address: nothing, clearGlide: nothing, unslide: nothing, finishMoves: nothing, ...deps,
  });
  const run = (n, each = null) => { for (let i = 0; i < n; i++) { each?.(i); t += 1000 / 60; ctrl.stepPlay(t, 1000 / 60); } };
  const pull = (S) => { held = true; run(3); shift(m, S); gone = tidy(mul(S, gone)); settleAll(); run(3); held = false; run(1); };
  /** One small step of a hand. */
  const nudge = (turn, far, way) => {
    const c = Math.cos(turn), s = Math.sin(turn), dx = far * Math.cos(way), dy = far * Math.sin(way);
    if (m.kind === 'H') { const S = mul([c, -s, 0, s, c, 0, 0, 0, 1], slide(ORIGIN, [Math.sinh(far) * Math.cos(way), Math.sinh(far) * Math.sin(way), Math.cosh(far)])); shift(m, S); gone = tidy(mul(S, gone)); settleAll(); ctrl.ride(S); }
    else if (m.kind === 'S') { if (isSheetChart(sc)) panPeirce(m.st, dx, dy); else stepSphere(m.st, -dy, dx, turn); }
    else if (asBall(ec)) movePattern([0, 0, 1], [Math.sin(far) * Math.cos(way), Math.sin(far) * Math.sin(way), Math.cos(far)]);
    else if (m.st.frieze) movePattern([0, 0], [dx, 0]); else m.st.view = mul([c, -s, dx, s, c, dy, 0, 0, 1], m.st.view);
  };
  const drag = ({ turn = 0, far = 0, way = 0, meanwhile = null }) => { held = true; ctrl.handOnPlay(); for (let i = 0; i < 20; i++) { nudge(turn / 20, far / 20, way); if (i === 9) meanwhile?.(); run(1); } held = false; run(1); };
  const flick = (dir, rests = true) => { held = true; ctrl.handOnPlay(); swipe = { steering: true, dir, seq: ++swipes, kind: 'flick' }; run(12); held = false; isThrown = !rests; if (rests) run(60); };
  /** The picture that a flick has thrown runs on by so much in twenty frames, unless something has stopped it, and comes to rest. */
  const rest = (far = 0) => { for (let i = 0; i < 20 && isThrown; i++) { nudge(0, far / 20, Math.atan2(swipe.dir[1], swipe.dir[0])); run(1); } isThrown = false; run(1); };
  const take = (to) => { const asked = ctrl.askedHere(); ck = sc = ec = to; ctrl.clearPlay(); return ctrl.takeUp(asked ?? {}); };
  const goHome = () => { const asked = ctrl.asked(); ctrl.clearPlay(); gone = I3.slice(); recentre(m); ctrl.asChosen(); if (asked) ctrl.takeUp(asked); };
  return { m, ctrl, paintView, run, pull, drag, flick, rest, take, goHome, movePattern, setZoom: (z) => { zoom = z; } };
}

export function pointsOf(m, R = 4) {
  const sc = scene(m, R, { cache: false }), feats = featuresOf(m), out = [], add = (c, order, id) => { if (order >= 2 && order < Infinity && !(c.port && !c.corner)) out.push({ p: c.p, order, id }); };
  for (const c of sc.cones) add(c, feats[c.f]?.order, 'f' + c.f);
  if (m.kind === 'H') for (const c of sc.corners) if (!c.ideal) add(c, m.st.corners[c.k], 'k' + c.k);
  return out;
}
const far = (m, p) => (m.kind === 'H' ? Math.acosh(Math.max(1, p[2])) : m.kind === 'S' ? Math.acos(Math.min(1, p[2])) : Math.hypot(p[0], p[1]));
export function kindsOf(m) {
  const by = new Map();
  for (const c of pointsOf(m)) if (!by.has(c.id) || far(m, c.p) < far(m, by.get(c.id).p)) by.set(c.id, c);
  return [...by.values()].sort((a, b) => b.order - a.order);
}
export function bring(m, p) {
  if (m.kind === 'H') { shift(m, slide(p, ORIGIN)); settle(m); } else if (m.kind === 'E') pan(m, [p[0], p[1]], [0, 0]);
  else { const l = Math.hypot(p[0], p[1]), a = Math.atan2(l, p[2]); if (l > 1e-12) stepSphere(m.st, (p[1] / l) * a, (-p[0] / l) * a, 0); }
}
export { far };
