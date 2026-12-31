// _pattern-hand.js — the Pattern under a hand, in Node, by a clock turned by hand: a test says what the hand does, and when within a frame, and asks where a place of the pattern stands.
//
// The disc and what a drag, a pinch and a turn on it do (page-disc.js), the hand (pattern-gestures.js), the camera, the charts and a funnel's aim are the page's own, each made as the page makes it and
// called in the page's order. What only hears of them is a stand-in that does nothing. drag, twoFingers, notches and swipe of _open-hand-helpers.js, which has the same hand on an open tile, work on this as well.
import { standOnBand } from '../src/band-line.js';
import { createFunnelAim } from '../src/funnel-aim.js';
import { createPageAsk } from '../src/page-ask.js';
import { createPageCamera } from '../src/page-camera.js';
import { createPageCharts } from '../src/page-charts.js';
import { createPageCuts } from '../src/page-cuts.js';
import { createPageDisc } from '../src/page-disc.js';
import { createPageLoad } from '../src/page-load.js';
import { createPagePick } from '../src/page-pick.js';
import { lookOf } from '../src/page-address.js';
import { createPagePlay } from '../src/page-play.js';
import { createPaneBridge } from '../src/page-pane.js';
import { createPageState } from '../src/page-state.js';
import { createPageUrl } from '../src/page-url.js';
import { defaultRiemannView, euclidSubtype, isFrieze } from '../src/euclid-chart.js';
import { build } from '../src/figure-layout.js';
import { apply, inv, mul, I3 } from '../src/hyp.js';
import { transpose3 } from '../src/gl-math.js';
import { cutsOf, makeModel, parseSignature, piecesOf, setLen, setTw } from '../src/model.js';
import { startRadialParams } from '../src/radial-chart.js';
import { standSphere } from '../src/sphere.js';
import { areaOfState } from '../src/tree.js';
import { clock, fitDisc } from './_open-hand-helpers.js';
import { fakeCanvas } from './_dom.js';

export { clock };
const noop = () => {}, no = () => false, FRAME = 1000 / 60;
const quiet = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : noop) });
/** The Pattern's pane, also while the Surface is in front (page.js). */
const paneOf = (page, parts) => () => (page.layout.mainTab !== 'pattern' && parts.layout.frontPane()) || parts.disc.rect();
const CHART_OF = { H: () => 'chartKind', S: () => 'sphereChart', E: (m) => ({ rosette: 'rosetteChart', frieze: 'friezeChart' }[euclidSubtype(m)] ?? 'wallpaperChart') };
/** What takes a motion of the pattern back, by the geometry. */
export const undoing = { H: inv, S: transpose3, E: ([a, b, x, c, d, y]) => { const k = a * d - b * c; return [d / k, -b / k, (b * y - d * x) / k, -c / k, a / k, (c * x - a * y) / k, 0, 0, 1]; } };

/** The surface `sig` in a chart, in a pane so large (CSS px). plays: with the page's own Play (page-play.js), S.parts.play; playable(S): the mark that a tap is on, as page-pick.js tells it of the picture. picks: with what the page finds in the picture (page-pick.js), a turn's stops among it. slides: with the sliders of its cuts (page-cuts.js), S.slide. */
export function patternUnder(sig, { chart = null, size: [width, height] = [1200, 800], plays = false, playable = no, picks = false, slides = false, model = null } = {}) {
  const m = model ?? makeModel(parseSignature(sig)), page = createPageState(), rect = () => ({ left: 0, top: 0, width, height });
  Object.assign(page.view, { m, chartKind: 'disc', sphereChart: 'globe', wallpaperChart: 'plane', friezeChart: 'plane', rosetteChart: 'plane' });
  if (chart) page.view[CHART_OF[m.kind](m)] = chart;
  page.layout.decomposing = false;
  // (a radial view opens by the size of the surface's tile, and a ball stands by its chart: page-load.js, standInChart)
  if (m.kind === 'H') startRadialParams(areaOfState(m.st), true);
  const parts = {}, ask = createPageAsk(page, { fluidHasPiece: no, paneSize: paneOf(page, parts) });
  // (the ball stands as the page opens it in its chart: page-charts.js)
  if (m.kind === 'E') page.view.riemannView = defaultRiemannView(euclidSubtype(m), ask.activeEuclidChart());
  const flat2d = () => new Proxy({ measureText: () => ({ width: 14 }) }, { get: (o, k) => o[k] ?? noop, set: () => true });
  const c2 = fakeCanvas({ ctx2d: flat2d, width: 2 * width, height: 2 * height, className: 'chain-gl', classList: { contains: no }, getBoundingClientRect: rect });
  // (what the picture has done in all: the camera tells every motion of it to what Unfold has laid open)
  let gone = I3.slice(), beat = clock.now;
  Object.assign(parts, Object.fromEntries(['url', 'cuts', 'words', 'views', 'timeColor', 'pick', 'printMenu', 'body', 'places', 'fluid', 'guests', 'stage', 'print'].map((k) => [k, quiet()])), {
    copies: quiet({ painting: no, drawUi: quiet() }), layout: quiet({ both: no, shown2: () => true }), play: { getPlay: () => null, handOnPlay: noop, playAt: noop, ride: noop, reframe: noop },
    meters: quiet({ governor: quiet(), fidelity: quiet(), syncMon: quiet(), getSkipLog: () => null, getPanDrift: () => null }),
    loop: { camAcc: quiet(), isFluidBare: no, isBareFluidRimCurrent: no, beforePan: noop, torusPrint: quiet({ steady: false, isAway: false }), draw2In: {} },
    openHand: quiet({ on: no, has: no, isTooFar: no, turns: no, moved: (M) => { gone = mul(M, gone); } }),
  });
  const disc = parts.disc = createPageDisc({ page, ask, parts, dom: { $: () => c2 } });
  fitDisc(disc, m);
  disc.lockY = isFrieze(m) && ask.activeEuclidChart() === 'plane';
  parts.pane = createPaneBridge({ canvas: null, stage2: null, perf: quiet(), spanPanePush: 0, finishGlSync: noop, page, getDisc: () => disc, getTimes: () => null, getLastFrameBlurred: no, marksOn: no, ensureCommas: noop, ensureGeoFresh: noop });
  Object.assign(parts.pane, { pane: quiet(), paneBuild: noop });
  parts.aim = createFunnelAim({ moveStep: (...how) => parts.camera.moveStep(...how), weaveOpts: {}, page });
  parts.charts = createPageCharts({ page, ask, parts }); parts.camera = createPageCamera({ page, ask, parts });
  const tellDisc = () => { disc.setChart(ask.activeChart(), page.view.uhpAngle); if (m.kind === 'E') disc.setRiemannView(page.view.riemannView); if (m.kind === 'S') disc.setPeircePan(m.st.peircePan); };
  if (m.kind === 'S') standSphere(m.st, ask.activeChart());
  if (m.kind === 'H') page.view.uhpAngle = parts.aim.uhpAngleFor(m, page.view.chartKind);
  parts.charts.syncRingCopies();
  tellDisc(); disc.resize();
  if (plays) {
    Object.assign(parts, { layout: quiet({ both: no, shown2: () => true, bookOver: no }), pick: quiet({ orderAt: () => 0, playable: () => playable(S) }), scene: quiet({ wv: null }) });
    parts.play = createPagePlay({ page, ask, parts, dom: { $: () => null, still: false } });
  }
  if (picks) parts.pick = createPagePick({ page, ask, parts, dom: { still: false } });
  if (slides) {
    // (the band stands on its line, as the page opens it, and so does the geodesic strip: page-load.js, openBand)
    if (ask.onBand()) { standOnBand(m); disc.setChart(ask.activeChart()); }
    page.figure.L = build(ask.viewOf());
    Object.assign(parts, { layout: quiet({ both: no, shown2: () => true, shown3: no }), scene: quiet({ wv: {} }) });
    Object.assign(parts.loop, { setSlideSettleFrames: noop });
    parts.cuts = createPageCuts({ page, ask, parts });
  }
  const S = {
    page, disc, parts, m, size: [width, height],
    /** An event of a pointer, a wheel or a trackpad at a place of the pane. */
    say(type, pointerId, [clientX, clientY], more = {}) {
      const ev = { type, target: c2, pointerId, pointerType: 'touch', isPrimary: pointerId === 1, clientX, clientY, button: 0, buttons: /up|cancel/.test(type) ? 0 : 1, timeStamp: clock.now, preventDefault: noop, stopPropagation: noop, ...more };
      if (type.startsWith('pointer')) disc.pointer(ev); else if (type === 'wheel') disc.wheel(ev); else disc.gesture(ev);
      return ev;
    },
    /** So many ms go by within the frame: the next one comes at its own time. */
    wait(ms) { clock.now += ms; },
    /** So many frames, `each` before each of them. */
    frames(n = 1, each = noop) {
      for (let i = 0; i < n; i++) {
        each(i); clock.now = beat = Math.max(beat + FRAME, clock.now);
        if (slides) parts.cuts.flushSlide(true);
        page.hand.inTick = true; disc.step(clock.now, FRAME); if (plays) parts.play.stepPlay(clock.now, FRAME); page.hand.inTick = false; tellDisc();
      }
    },
    /** The place of the pattern that is at a place of the pane now: → where it stands whenever it is asked. */
    hold([x, y]) {
      const at = disc.toPoint(x, y), own = apply(undoing[m.kind](gone), at.p);
      let near = [x, y];
      return () => { const s = disc.toScreen(apply(gone, own), near); if (s) near = s; return s; };
    },
    /** How far the picture is turned since then, in degrees, by two places near the middle of the pane. */
    turning() {
      const [cx, cy] = [width / 2, height / 2], M = S.hold([cx, cy]), E = S.hold([cx + 40, cy]);
      return () => { const a = M(), b = E(); return (Math.atan2(a[1] - b[1], b[0] - a[0]) * 180) / Math.PI; };
    },
    gone: () => gone.slice(),
    /** A step of the slider of a cut's Length ('len') or Twist ('tw'), as its card hears it (cut-card.js). `lifts`: the hand lets go of it there (page-cards.js, onSliderChange). */
    slide(what, id, v, lifts = false) {
      parts.cuts.slide((at) => (what === 'tw' ? setTw : setLen)(m, id, v, true, at), id);
      if (!lifts) { S.frames(); return; }
      clearTimeout(page.hand.slideRestTimer); page.hand.slideRestTimer = 0; page.hand.slideUntil = 0; page.hand.probedSlideId = null;
      parts.cuts.flushSlide(false); parts.cuts.ensureGeoFresh(); parts.pane.settleAll();
    },
    /** The sliders of its cuts: [what, id, its value, how far a hundredth of it is]. */
    sliders: () => cutsOf(m).flatMap((c) => [['len', c.id, c.len, 0.064], ...(turns(m, c) ? [['tw', c.id, c.tw, 0.01]] : [])]),
  };
  return S;
}
/** Has a cut a Twist? (cut-card.js, kindOfCut) */
const turns = (m, c) => (m.kind === 'E' ? !m.euclid || c.hasTwist : c.mir === undefined && c.cross === undefined && c.arc === undefined && c.halfFunnel === undefined && !c.open && !c.elementary);

/** The page opens a link's words where S stands, by its own load (page-load.js): what that tells the disc, the camera and the charts is the page's own, and the rest of an opening does nothing. guests: what Unfold and Zip answer it */
export function opens(S, words, guests = {}) {
  const { page, parts, m } = S, paneSize = paneOf(page, parts), ask = createPageAsk(page, { fluidHasPiece: no, paneSize }), more = (own = {}) => quiet(own), el = () => quiet({ dataset: {} });
  Object.assign(parts, { play: more({ ...parts.play }), loop: more({ ...parts.loop }), scene: more({ wv: {} }), figures: more(), cards: more(), surfaceViews: more(), playWarm: more(), about: more({ about: more() }), guests: more({ guestKinds: more(), ...guests }), timeColor: more({ tcDialog: more() }) });
  createPageLoad({ page, ask, parts, dom: { $: el } }).load(m, { look: lookOf('#' + words, m, { prints: ['pebbles'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => ask.activeEuclidChart(), defaultTabOf: () => 'pattern', paneSize }) });
  S.frames(2);
}

/** Anything the page may be asked, answered with nothing. */
const nothing = () => new Proxy(() => null, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : nothing()), apply: () => null });
/** The page's own keeper of its address (page-url.js), asked of the Pattern as S has it: fullAddress() is what the bar would say, miniAddress() what M opens. play: Play's controller, where it goes; planNow: what "Time + Color" has on it; shows: the print that is up, and at what moment it is stopped */
export function urlOf({ page, parts: { disc, charts }, m }, play = null, planNow = () => null, { kind = 'jets', paused = null } = {}) {
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }), ask = { ...createPageAsk(page, { fluidHasPiece: no, paneSize: disc.rect }), viewOf, marksOn: no, marksDefault: no };
  Object.assign(page.print, { kind, theta: [] }); page.figure.L = build(viewOf());
  globalThis.location = new URL('https://yaroslavvb.github.io/orbiflow/');
  const own = {
    disc, charts, stage: { view: { az: -0.32, el: 0.2, zoom: 1, roll: 0 } }, theme: { word: () => '', FRAMED_ELSEWHERE: false }, chrome: { isFull: no }, about: {}, copies: { ...quiet(), clocksView: { pausedAt: () => paused }, drawUi: quiet() },
    fluid: { getNozzle: () => 0.8, getJetsLook: () => null, wellOverride: () => null, getJetStyle: () => null, getWaveInks: () => null, getFieldLook: () => null, getWaveTime: () => 0 }, layout: { defaultTabOf: () => 'pattern' }, body: { isScissors: no, copyWord: () => '' },
    timeColor: { planNow, scrollBase: () => null, clocksPlan: () => null },
    play: play ? { isOn: () => true, isPrintPaused: no, getPath: play.getPath, pathTold: play.pathTold, wayNow: play.wayNow } : { isOn: no, isPrintPaused: () => paused !== null, getPath: () => ({ rate: 1, dir: null }), pathTold: () => ({ rate: 1, dir: null }) },
  };
  return createPageUrl({ page, ask, parts: new Proxy(own, { get: (o, k) => o[k] ?? nothing() }), dom: { framed: false } });
}

export const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** A hand goes along `way`, a place [x, y] for each frame, and stays till the picture has come to it. type: 'touch', 'pen', 'mouse', or 'pair' for two fingers `half` px from their middle on either side. → its lift */
export function along(S, way, { type = 'touch', half = [50, 0], stay = 40, shake = null } = {}) {
  const [ex, ey] = half, two = type === 'pair', more = { pointerType: two ? 'touch' : type };
  // (shake(i): how far a pair's line is turned in a frame that means to turn nothing, radians: no two fingers hold it still)
  const say = (what, [x, y], i) => {
    if (!two) { S.say(what, 1, [x, y], more); return; }
    const a = shake ? shake(i) : 0, u = ex * Math.cos(a) - ey * Math.sin(a), v = ex * Math.sin(a) + ey * Math.cos(a);
    S.say(what, 1, [x - u, y - v], more); S.say(what, 2, [x + u, y + v], more);
  };
  say('pointerdown', way[0], 0); S.frames();
  way.forEach((at, i) => { if (i) { say('pointermove', at, i); S.frames(); } });
  S.frames(stay);
  return () => say('pointerup', way.at(-1), way.length - 1);
}
/** A circle of the hand about c, of r px, so many times round in so many frames each. */
export const round = ([x, y], r, times = 1, n = 48) => Array.from({ length: times * n + 1 }, (_, i) => [x + r * Math.cos((2 * Math.PI * i) / n), y + r * Math.sin((2 * Math.PI * i) / n)]);
/** A straight way from a to b in n frames. */
export const line = (a, b, n = 24) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
