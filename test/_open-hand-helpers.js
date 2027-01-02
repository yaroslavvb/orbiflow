// _open-hand-helpers.js — a surface that Unfold has laid open under a hand, in Node, by a clock turned by hand: a test says what the hand does, and asks where a place of the tile stands.
//
// What a hand goes through is the page's own, each part made as the page makes it: its state and its questions, the disc and what a drag, a pinch and a tap on it do (page-disc.js), the camera, the charts, the print
// and the change of panes at the end (torus-print.js, page-print.js), the hand (page-open-hand.js), and the stage (gl3.js) on a card that keeps nothing. Until Fri 25 Dec 2026 this file had the disc's
// handlers, that change and the stage's word for where the picture lies written out a second time, and a fault in the page's own lines was seen by no test. What only hears of it is a stand-in (quiet). What
// is left of the page, Unfold's own view, the keys and the loop, is in open-hand-page.test.js, which plays the whole of it.
import { createDisc } from '../src/disc.js';
import { createFunnelAim } from '../src/funnel-aim.js';
import { createPageAsk } from '../src/page-ask.js';
import { createPageCamera } from '../src/page-camera.js';
import { createPageCharts } from '../src/page-charts.js';
import { createPaneBridge } from '../src/page-pane.js';
import { createPageDisc } from '../src/page-disc.js';
import { createPageOpenHand } from '../src/page-open-hand.js';
import { createPagePick } from '../src/page-pick.js';
import { createPagePrint } from '../src/page-print.js';
import { createPageStage } from '../src/page-stage.js';
import { createPageState } from '../src/page-state.js';
import { createTorusPrint } from '../src/torus-print.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { loop } from '../src/loop.js';
import { modelPose, posedAs } from '../src/gl3-model.js';
import { printedShape } from '../src/printed-shapes.js';
import { makeModel, parseSignature, refreshView } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { ROSETTE_VIEW, ROSETTE_WHOLE, rosetteLocked, rosetteWhole } from '../src/euclid-rosette.js';
import { euclidSubtype, isFrieze, isRosette } from '../src/euclid-chart.js';
import { poincareOf, seenAt } from '../src/disc-pole.js';
import { makeOpen } from '../src/open-unfold.js';
import { printFrame } from '../src/printed-unfold.js';
import { I3, PLANES, apply, mul } from '../src/three-planes.js';
import { whole } from '../src/in-steps.js';
import { swapGlobals, fakeCanvas } from './_dom.js';
import { createProxyMockGl } from './_gl-mock.js';

const noop = () => {}, no = () => false;
/** What a test does not look at: every member of it is there and does nothing. */
const quiet = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : noop) });
/** The page's clock, ms; and whether the reader asks for less motion. (Each test file has a process of its own, and the page's globals stay in it) */
export const clock = { now: 5000 }, reader = { calm: false };
/** The Pattern's stage off the screen, CSS px. panel: where the panel begins that lies over the pane's right (open-space.js), null: there is none. */
const SMALL = 580;
export const panel = { left: null };
const flat2d = () => new Proxy({ measureText: () => ({ width: 14 }) }, { get: (o, k) => o[k] ?? noop, set: () => true });
const canvasOf = (rect, own = {}) => fakeCanvas({ ctx2d: flat2d, width: 2 * rect().width, height: 2 * rect().height, id: 'chain', className: 'chain-gl', classList: { contains: no }, getBoundingClientRect: rect, ...own });
const smallRect = () => ({ left: -2400, top: 0, width: SMALL, height: SMALL });
swapGlobals({
  document: { createElement: () => canvasOf(smallRect), documentElement: { classList: { contains: (c) => c === 'bleed' && panel.left !== null } }, getElementById: () => null, querySelector: () => ({ getBoundingClientRect: () => ({ left: panel.left, width: 300 }) }) }, window: { devicePixelRatio: 2, addEventListener: noop, matchMedia: () => ({ matches: reader.calm }) }, getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
  performance: { now: () => clock.now }, requestAnimationFrame: () => 1, cancelAnimationFrame: noop,
});

/** The disc told of a surface, as the page tells it when that is opened (page-load.js, standInChart). */
export function fitDisc(disc, m) {
  disc.kind = m.kind;
  if (m.kind !== 'E') return disc;
  disc.setEuclidSubtype(euclidSubtype(m) || 'wallpaper');
  const all = isRosette(m) && rosetteWhole(m.st.rosette), det = m.euclid && !isRosette(m) && !isFrieze(m) ? modelOfEuclid(m.st).det : 0;
  disc.setWhole(all ? ROSETTE_WHOLE : 0); disc.setCover(isRosette(m) && !all ? ROSETTE_VIEW : 0); disc.setKept(isRosette(m) && rosetteLocked(m.st.rosette)); disc.setCellScale(det > 4.01 ? 2 / Math.sqrt(det) : 1);
  return disc;
}
/** The Pattern itself, in a pane so large, in that chart, so near and with its middle there: as it stands at the end of Unfold. */
export function patternOf(m, { size: [width, height], openW = width, chart, zoom = 1, off = [0, 0] }) {
  const disc = fitDisc(createDisc(canvasOf(() => ({ left: 0, top: 0, width, height }))), m);
  disc.setChart(chart); disc.setViewOffset(...off); disc.setZoom(zoom);
  panel.left = openW < width ? openW : null;
  try { disc.resize(); } finally { panel.left = null; }
  return disc;
}

const CHART = { H: 'disc', E: 'plane', S: 'globe' }, KAPPA = { H: 1, E: 0, S: -1 };

/** What the stage is told, as a picture on the pane: where a place of the tile's plane stands there, px of the window, and back. */
export function pictureOn(told, kind, { size: [W, H], corner: [left, top] = [0, 0], openW = W }) {
  // (the tile alone is drawn as the mesh that folds, as large as with its first copies, and no hand moves that: gl3-printed.js, sheetOnScreen. So the print is to say a little of the copies' way from a hand's first
  // touch on, and until Fri 25 Dec 2026 this said it itself: with the line for it taken out of torus-print.js the tile stood still under a hand, and no test failed)
  const f = printFrame(told.tile ? told : { ...told, tile: 1e-9, hand: null }, W, H, openW), plane = PLANES[KAPPA[kind]];
  return {
    f, r: (f.x * W) / 2, mid: [left + (W * (1 + f.shift[0])) / 2, top + (H * (1 - f.shift[1])) / 2],
    at(p) { const q = apply(f.camera, p), [u, v] = kind === 'H' ? seenAt(q, f.pole) : [q[0], q[1]]; return [left + (W * (1 + f.shift[0] + u * f.x)) / 2, top + (H * (1 - f.shift[1] - v * f.y)) / 2]; },
    under([x, y]) {
      const u = ((2 * (x - left)) / W - 1 - f.shift[0]) / f.x, v = (1 - (2 * (y - top)) / H - f.shift[1]) / f.y;
      return apply(plane.inv(f.camera), kind === 'E' ? [u, v, 1] : kind === 'S' ? [u, v, Math.sqrt(1 - u * u - v * v)] : plane.lift(...poincareOf(u, v, f.pole)));
    },
  };
}
/** A deep camera with its lengths in parts of the radius that it has at a zoom of 1, to nine digits: the same in a pane of any size (hyp-deep-zoom.js, deepInPane). */
export function inItsPane(d) {
  if (!d) return d;
  const by = d.kap * Math.exp(d.logZ), nine = (v) => Number(v.toPrecision(9));
  return { ...d, h0Px: nine(by * d.h0Px), kap: nine(d.kap / by), mid: nine(by * (d.mid ?? 0)), vRefPx: nine(by * d.vRefPx), unitPx: nine(by * d.unitPx), scalePx: nine(by * d.scalePx), logScalePx: nine(d.logScalePx + Math.log(by)) };
}
const CHART_OF = { H: () => 'chartKind', S: () => 'sphereChart', E: (m) => ({ rosette: 'rosetteChart', frieze: 'friezeChart' }[euclidSubtype(m)] ?? 'wallpaperChart') };

/**
 * A surface lying open: { tile, t } of the way made, and three frames of rest there.
 *   size, corner, openW   the Surface's pane: how large it is, where it stands in the window, and how much of its width is clear of the panel
 *   chart, flat, zoom, off   how he has the Pattern (flat: a wallpaper);  kind: the print;  mode: 'plane' for Plain
 *   fenced                false: a hand takes it as far as it likes, and what lies open does not stay in sight (open-wall.js)
 *   late                  what the Pattern paints comes to the Surface a picture later, as in WebKit (canvas-bytes.js)
 *   eye                   where the Surface's eye stands, { az, el }, before anything opens: then the side that it sees is the one to open, and the Pattern stands for that as the page has it (page-guests.js, makeOwn). Without it the
 *                         front opens, and the Pattern stands where it stood
 *   picks                 what lies under a place, and where a turn comes to rest, are told by the page itself (page-pick.js)
 *   marked                the marks of the group are shown on the Pattern: at the end of Unfold what the Surface wore last goes from under them by and by (torus-print.js, layEdges)
 *   apart                 the Pattern can be painted apart from any frame, for what the Surface alone has (page-loop.js, drawApart): S.said.apart, how the disc stood each time, and where it had SPOTS of the pattern, or those
 *                         places of the open tile that S.said.marks names, px of its stage; and after them those of the pattern that S.said.places names
 *   S.said.reach          how far a scroll reaches from its middle, by the measure of the plane, as the Scrolls' own view tells it
 */
export const SPOTS = [[0, 0], [0.31, 0.12], [-0.2, 0.37], [0.05, -0.44]];
export function openSheet(sig, { tile = 0, t = 0, kind = 'pebbles', mode = 'paint', size = [1200, 800], corner = [40, 60], openW = size[0], foot = 0.08, chart = null, flat = null, zoom = 1, off = [0, 0], ready = noop, fenced = true, apart = false, marked = false, late = false, picks = false, eye = null } = {}) {
  const m = makeModel(parseSignature(sig)), plane = PLANES[KAPPA[m.kind]], page = createPageState(), [W, H] = size, pane = { size, corner, openW }, paneRect = () => ({ left: corner[0], top: corner[1], width: W, height: H });
  whole(makeOpen(m, 1)); if (m.kind === 'H') whole(makeOpen(m, 0));
  ready(m);
  Object.assign(page.view, { m, wallpaperChart: 'plane', rosetteChart: 'plane', friezeChart: 'plane', sphereChart: 'globe', chartKind: 'disc', patZoom: zoom, patLogZoom: Math.log(zoom) });
  if (chart ?? flat) page.view[CHART_OF[m.kind](m)] = chart ?? flat;
  Object.assign(page.print, { kind, torusMode: mode, unpainted: mode === 'plane' }); Object.assign(page.layout, { mainTab: 'surface', decomposing: false }); Object.assign(page.pane, { dirty2: false, scStale: false });
  const ask = createPageAsk(page, { fluidHasPiece: no, paneSize: () => disc.rect() }), said = { draws: 0, asked: 0, stage: 0, within: [], apart: [], play: 0, tapped: 0, painted: 0, reset: 0, url: 0 }, parts = {};
  // (up: Unfold's own view, as the page's parts ask for it)
  let told = null, up = eye && { busy: no };
  /** The panel stands over the right of this pane while something is asked of it. */
  const beside = (act) => { const was = panel.left; panel.left = openW < W ? corner[0] + openW : null; try { return act(); } finally { panel.left = was; } };
  // ---- what only hears of a hand. (With the Jets a drag over the Pattern paints them)
  Object.assign(parts, {
    url: quiet({ touch: () => { said.url++; } }), cuts: quiet(), words: quiet(), views: quiet(), timeColor: quiet(), pick: quiet(), printMenu: quiet(), body: quiet(), places: quiet({ wayHome: () => { said.reset++; } }), pacer: createMotionPacer({ rate: '60hz', shutter: 2 }),
    copies: quiet({ painting: () => page.print.kind === 'fluid' }), fluid: quiet({ onPaintStart: () => { said.painted++; } }), guests: { unfNow: () => up, zipNow: () => null, guestKinds: quiet() }, surfaceViews: { front: () => printedShape(m), coming: () => false },
    layout: quiet({ both: no, shown2: () => page.layout.mainTab === 'pattern', redrawAll: () => { page.pane.dirty2 = true; } }), meters: quiet({ governor: quiet(), fidelity: quiet(), syncMon: quiet(), getSkipLog: () => null, getPanDrift: () => null }),
    play: { getPlay: () => null, handOnPlay: () => { said.play++; }, playAt: () => { said.tapped++; }, ride: noop, reframe: noop, asked: () => null, askedHere: () => null, syncGo: noop },
  });
  // ---- the two stages. (The Surface's hears every event after the hand has: it does nothing with those on what lies open, and turns the figure by the others)
  const hearing = () => { const heard = {}; return { heard, addEventListener: (type, fn) => { (heard[type] ??= []).push(fn); } }; };
  const gl = createProxyMockGl(), own3 = hearing(), c3 = canvasOf(paneRect, { id: 'c3', getContext: (what) => (what === 'webgl2' ? gl : null), setPointerCapture: noop, releasePointerCapture: noop, hasPointerCapture: no, ...own3 }), stage3El = hearing();
  gl.canvas = c3;
  const stage = parts.stage = beside(() => createPageStage({ page, parts, dom: { $: (id) => (id === 'c3' ? c3 : null) } })), tell = stage.setTorusUnfold;
  stage.setTorusUnfold = (w) => { told = w; said.stage++; if (w?.shape && stage.pose?.model !== w.shape.id) stage.setPose(posedAs(w.shape.id, [0, 0, 0], 1, modelPose(w.shape.id)?.pieces[0])); tell(w); };
  if (!fenced) { const { sheetSeen } = stage; stage.sheetSeen = () => { const seen = sheetSeen(); return seen && { ...seen, wall: null }; }; }
  // (at the end of Unfold the Pattern's own stage stands in the Surface's pane: page-print.js, lend)
  const isLent = () => !!parts.print?.lent(), discRect = () => (isLent() ? paneRect() : smallRect()), c2 = canvasOf(discRect), disc = parts.disc = createPageDisc({ page, ask, parts, dom: { $: () => c2 } }), moves = () => disc.resize();
  fitDisc(disc, m);
  disc.lockY = isFrieze(m);
  // (which of them are called while the disc is another stage's: torus-print.js lays it for the next picture, and not then)
  for (const what of ['setChart', 'putAside', 'setZoom', 'setDeep']) { const own = disc[what]; disc[what] = (...v) => { if (disc.isElsewhere()) said.within.push(what); return own(...v); }; }
  disc.setChart(ask.activeChart()); disc.setViewOffset(...off); disc.setZoom(zoom);
  parts.loop = { camAcc: quiet(), isFluidBare: no, isBareFluidRimCurrent: no, beforePan: noop, invalidateBareFluidRimKey: noop, draw2In: {} };
  parts.pane = createPaneBridge({ canvas: null, stage2: null, perf: quiet(), spanPanePush: 0, finishGlSync: noop, page, getDisc: () => disc, getTimes: () => null, getLastFrameBlurred: no, marksOn: no, ensureCommas: noop, ensureGeoFresh: noop });
  Object.assign(parts.pane, { pane: quiet(), paneBuild: noop });
  // (the page's loop sleeps as soon as a frame asks for no other, goes on once something asks (loop.js, request), and plays no frame that has no work: frame-state.js, frameGate. Until Fri 25 Dec 2026 every frame was played
  // here, and no test saw that a finger which had rested and was lifted woke nothing on the page: what it had taken out of the pane stayed out there)
  let awake = true;
  const strands = late && canvasOf(smallRect, { getContext: (what) => (what === 'webgl2' ? gl2 : flat2d()), addEventListener: noop, classList: { contains: (c) => c === 'chain-gl' } }), gl2 = late && Object.assign(createProxyMockGl(), { canvas: strands, NO_ERROR: 0, VIEWPORT: 'at', getParameter: (what) => (what === 'at' ? [0, 0, 1, 1] : 16384) });
  if (late) Object.defineProperty(navigator, 'vendor', { value: 'Apple Computer, Inc.', configurable: true });
  const stage2 = { getBoundingClientRect: smallRect, querySelectorAll: () => [strands || canvasOf(smallRect)], querySelector: () => null }, redraw = () => { awake = page.pane.dirty2 = true; };
  // (as page.js has the loop make it: the chart that it is told is the one that the Pattern is painted in)
  const print = parts.loop.torusPrint = createTorusPrint({ stage, disc, page, isDark: () => !said.light, unfolds: () => !!up, ownChart: ask.renderChart, marked: () => marked, scrollReach: () => said.reach ?? 0, stage2, onCellChange: () => { said.asked++; redraw(); }, onLines: redraw, ...(apart && { drawApart: () => {
    // (where a place of the tile lies in the pattern: by where the picture that is worn has it, and the view that this was drawn from)
    const { cell, shape } = told, at = said.marks && mul(plane.inv(said.view), cell.own ? I3 : cell.seen ?? shape.near), spots = [...(said.marks?.map((x) => apply(at, x)) ?? SPOTS.map((p) => plane.lift(...p))), ...(said.places ?? [])];
    print.through(() => said.apart.push({ finer: disc.finer, folded: disc.folded, px: print.px(), spots: spots.map((p) => disc.toScreen(apply(m.st.view, p))) }), (draw) => draw()); return true;
  } }) });
  delete navigator.vendor;
  parts.print = createPagePrint({ page, ask, parts, dom: { stage2, stage3El, workEl: { dataset: {} }, slotMain: { insertBefore: moves }, slotSmall: { append: moves } } });
  parts.aim = createFunnelAim({ moveStep: (...how) => parts.camera.moveStep(...how), weaveOpts: {}, page });
  parts.charts = createPageCharts({ page, ask, parts }); parts.camera = createPageCamera({ page, ask, parts });
  parts.openHand = createPageOpenHand({ page, ask, parts, dom: { $: () => c3, stage3El } });
  if (picks) parts.pick = createPagePick({ page, ask, parts, dom: { still: false } });

  // ---- a frame, as page-loop.js has it: the hand's step, the Pattern's picture where it is to be drawn, and what the figure wears of it
  // (rect: the disc finds how large it is as it draws, and with that how many px the plane's unit has. Until Fri 25 Dec 2026 it was one here, and what a flat surface wears had any number of the screen's px to one of its own)
  function draw() {
    if (page.print.torusMode !== 'paint') { print.follow(); return; }
    let drew = false;
    print.through(() => { if (print.ruled) page.pane.dirty2 = false; else if (page.pane.dirty2) { page.pane.dirty2 = false; drew = true; said.draws++; said.view = page.view.m.st.view.slice(); disc.setChart(print.chart() || ask.renderChart()); disc.rect(); } }, (standing) => standing());
    print.paint(drew);
  }
  function send(type, pointerId, [x, y], more) {
    const ev = { type, target: c3, pointerId, pointerType: 'touch', isPrimary: pointerId === 1, clientX: x, clientY: y, button: 0, buttons: /up|cancel/.test(type) ? 0 : 1, timeStamp: clock.now, stopped: 0, preventDefault() { this.stopped++; }, stopPropagation() { this.stopped++; }, ...more };
    // (at the end the Pattern's own canvas has the hand. latched: but not what the browser goes on sending to the stage that it began on)
    if (isLent() && !more.latched) { if (type.startsWith('pointer')) disc.pointer(ev); else if (type === 'wheel') disc.wheel(ev); else disc.gesture(ev); return ev; }
    for (const { heard } of [stage3El, ...(ev.target === c3 ? [own3] : [])]) for (const fn of heard[type] ?? []) fn(ev);
    return ev;
  }
  const works = () => disc.moving() || disc.holding() || page.pane.dirty2 || page.pane.dirty3, stirs = () => { awake = page.pane.dirty3 = true; };
  const S = {
    page, disc, print, parts, m, said, pane, c3,
    /** The way of Unfold as the page tells it (page-guests.js, unroll): so much of the figure, so much of the copies' way. At its end the Pattern's own stage stands there, and goes as the way goes back. */
    way(tNow, tileNow) { stirs(); beside(() => { parts.openHand.unroll({ t: tNow, tile: tileNow, foot }); parts.print.syncTorus(false, true, true); loop.cancelLater('opening'); }); },
    /** The page has another print, or other colours: it has the panes drawn again, and asks for a frame. */
    wake() { awake = page.pane.dirty2 = page.pane.dirty3 = true; },
    /** So many frames, `each` before each of them. → does the last one ask for another? */
    frames(n = 1, each = noop) {
      let more = false;
      for (let i = 0; i < n; i++) {
        each(i); clock.now += 1000 / 60;
        const asked = awake || loop.isActive(); loop.close();
        if (!asked || !works()) { awake = more = false; continue; }
        page.pane.dirty3 = false; beside(() => { page.hand.inTick = true; more = parts.openHand.step(clock.now, 1000 / 60); page.hand.inTick = false; draw(); }); awake = more;
      }
      return more;
    },
    say: (type, pointerId, xy, more = {}) => beside(() => send(type, pointerId, xy, more)),
    get told() { return told; },
    picture: () => pictureOn(told, m.kind, pane),
    /** The place of the tile's plane that is at a place of the window, and where a place of it stands. */
    under: (xy) => S.picture().under(xy), at: (p) => S.picture().at(p),
    /** How the Pattern stands. (Its deep camera by its own radius: that goes with the pane, and the Pattern's stage is SMALL while it is off the screen.) */
    stands: () => { const { off, deep } = disc.placed(); return { view: m.st.view.slice(), root: m.st.root, zoom: page.view.patZoom, off, deep: inItsPane(deep) }; },
    toEnd: () => S.way(0, 1), fromEnd: (tileNow, tNow = 0) => S.way(tNow, tileNow),
    /** Unfold is put away: the figure stands there shut, by itself. */
    putAway() { beside(() => { parts.openHand.unroll(null); up = null; }); },
  };
  // (the stage measures its pane as it is first told of a figure, and once: until Fri 25 Dec 2026 the panel stood nowhere then, and the stage had all of the pane where the test had the picture beside the panel)
  beside(() => {
    if (eye) { stage.view = { ...stage.view, ...eye }; for (const pole of m.kind === 'H' ? [1, 0] : [1]) whole(makeOpen(m, pole, print.facing)); parts.openHand.takeSide(true); }
    print.unfold({ t: 1, tile: 0, foot }); print.reset(mode, zoom);
  });
  for (const [a, b] of [[0.5, 0], [t, 0], ...(tile ? [[0, tile / 2], [0, tile]] : [])]) { S.way(a, b); S.frames(3, stirs); }
  return S;
}

/**
 * P, a sheet at the end of Unfold, has the Pattern as large as what lies open in S, on a disc or a globe, at the same place of the pane and with the same places of it in sight. (What is seen of S is not the Pattern as it stands: the rest of the
 * eye's own way lies between the two)
 */
export function showsAs(P, S) {
  const { inv } = PLANES[KAPPA[S.m.kind]], { x, y, r } = S.parts.stage.sheetSeen(), base = P.disc.RpxBase(), mid = P.disc.paneMiddle(), zoom = r / base, { goes } = S.told.shape;
  P.disc.stop(); P.disc.letGo(); P.frames(4);
  Object.assign(P.m.st, { root: S.m.st.root, view: mul(mul(S.picture().f.camera, inv(mul(S.print.hand?.by ?? I3, goes))), S.m.st.view) }); refreshView(P.m);
  P.parts.camera.placeAt(zoom, [(x - mid[0]) / base, (y - mid[1]) / base]); P.disc.setZoom(zoom); P.frames(4);
  return P;
}
/** The stops of a turn about the middle of that picture, degrees: of what lies open those that a mouse is told as it comes down there with Shift, and of the Pattern at the end its own. */
export function stopsOn(S) {
  const { pick, print, stage } = S.parts, told = (stops) => (stops ?? []).map(({ by }) => (180 * by) / Math.PI).sort((a, b) => a - b);
  if (print.lent()) return told(pick.turnStops(S.disc.cx(), S.disc.cy()));
  const { left, top, x, y } = stage.sheetSeen(), at = [left + x + 200, top + y]; let own = null;
  S.parts.pick = { ...pick, turnStops: (...where) => (own = pick.turnStops(...where)) };
  S.say('pointerdown', 1, at, { pointerType: 'mouse', shiftKey: true }); S.say('pointerup', 1, at, { pointerType: 'mouse' }); S.parts.pick = pick;
  return told(own);
}
export const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const between = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
/** One finger (or `more`: a mouse, a pen) goes from A to B and stays there till the picture has come to it. → its lift */
export function drag(S, A, B, { id = 1, moves = 20, stay = 20, ...more } = {}) {
  S.say('pointerdown', id, A, more); S.frames();
  for (let k = 1; k <= moves; k++) { S.say('pointermove', id, between(A, B, k / moves), more); S.frames(); }
  S.frames(stay);
  return () => S.say('pointerup', id, B, more);
}
/** Two fingers go from A and B to A2 and B2. → their lift */
export function twoFingers(S, [A, B], [A2, B2], { moves = 24, stay = 24 } = {}) {
  S.say('pointerdown', 1, A); S.say('pointerdown', 2, B); S.frames();
  for (let k = 1; k <= moves; k++) { S.say('pointermove', 1, between(A, A2, k / moves)); S.say('pointermove', 2, between(B, B2, k / moves)); S.frames(); }
  S.frames(stay);
  return () => { S.say('pointerup', 1, A2); S.say('pointerup', 2, B2); };
}
/** A mouse's wheel, so many notches (in: more than none) at a place, and what it does played out. */
export function notches(S, n, [x, y]) {
  for (let k = 0; k < Math.abs(n); k++) { const d = n > 0 ? -4.000244 : 4.000244; S.say('wheel', 0, [x, y], { deltaX: 0, deltaY: d, deltaMode: 0, wheelDeltaY: d < 0 ? 120 : -120 }); S.frames(4); }
  S.frames(90);
}
/** Two fingers on a trackpad in Safari: `type` gesturestart, gesturechange or gestureend, k of the way of a pinch that brings it nearer and turns it. */
export function pinchOf(S, type, k, xy) { S.say(type, 0, xy, { scale: 1 + 0.02 * k, rotation: 3 * k }); S.frames(); }
/** Two fingers slide on a trackpad: `n` events of (dx, dy) px, one a frame. */
export function swipe(S, n, dx, dy, [x, y], each = noop) {
  for (let k = 0; k < n; k++) { each(k); S.say('wheel', 0, [x, y], { deltaX: dx, deltaY: dy, deltaMode: 0, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy }); S.frames(); }
}
