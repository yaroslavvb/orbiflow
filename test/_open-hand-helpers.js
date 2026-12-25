// _open-hand-helpers.js — a surface that Unfold has laid open under a hand, in Node: the page's own state, disc, camera, charts, print and hand (src/page-open-hand.js), with a stage that only keeps what it is
// told, and a clock turned by hand. Nothing is drawn. The page twin (tools/lib/page-twin) runs the whole built page so; here a test says what the hand does and asks where a place of the tile stands.
import { createDisc } from '../src/disc.js';
import { createFunnelAim } from '../src/funnel-aim.js';
import { createPageAsk } from '../src/page-ask.js';
import { createPageCamera } from '../src/page-camera.js';
import { createPageCharts } from '../src/page-charts.js';
import { createPaneBridge } from '../src/page-pane.js';
import { createPageOpenHand } from '../src/page-open-hand.js';
import { createPageState } from '../src/page-state.js';
import { createTorusPrint } from '../src/torus-print.js';
import { makeModel, parseSignature } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { ROSETTE_VIEW, ROSETTE_WHOLE, rosetteWhole } from '../src/euclid-rosette.js';
import { euclidSubtype, isFrieze, isRosette } from '../src/euclid-chart.js';
import { poincareOf, seenAt } from '../src/disc-pole.js';
import { makeOpen } from '../src/open-unfold.js';
import { printFrame } from '../src/printed-unfold.js';
import { wallOf } from '../src/open-wall.js';
import { PLANES, apply } from '../src/three-planes.js';
import { whole } from '../src/in-steps.js';
import { swapGlobals, fakeCanvas } from './_dom.js';

const noop = () => {}, no = () => false;
/** What a test does not look at: every member of it is there and does nothing. */
const quiet = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : noop) });
/** The page's clock, ms; and whether the reader asks for less motion. (Each test file has a process of its own, and the page's globals stay in it) */
export const clock = { now: 5000 }, reader = { calm: false };
/** The Pattern's stage off the screen, CSS px. panel: where the panel begins that lies over the pane's right (open-space.js), null: there is none. */
const SMALL = 580, panel = { left: null };
const flat2d = () => new Proxy({ measureText: () => ({ width: 14 }) }, { get: (o, k) => o[k] ?? noop, set: () => true });
const canvasOf = (rect) => fakeCanvas({ ctx2d: flat2d, width: 2 * rect().width, height: 2 * rect().height, id: 'chain', className: 'chain-gl', classList: { contains: no }, getBoundingClientRect: rect });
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
  disc.setWhole(all ? ROSETTE_WHOLE : 0); disc.setCover(isRosette(m) && !all ? ROSETTE_VIEW : 0); disc.setCellScale(det > 4.01 ? 2 / Math.sqrt(det) : 1);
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
  // (the tile alone is as large as it is with its first copies: gl3.js, sheetSeen)
  const f = printFrame({ ...told, tile: told.tile || 1e-9 }, W, H, openW), plane = PLANES[KAPPA[kind]];
  return {
    f, r: (f.x * W) / 2, mid: [left + (W * (1 + f.shift[0])) / 2, top + (H * (1 - f.shift[1])) / 2],
    at(p) { const q = apply(f.camera, p), [u, v] = kind === 'H' ? seenAt(q, f.pole) : [q[0], q[1]]; return [left + (W * (1 + f.shift[0] + u * f.x)) / 2, top + (H * (1 - f.shift[1] - v * f.y)) / 2]; },
    under([x, y]) {
      const u = ((2 * (x - left)) / W - 1 - f.shift[0]) / f.x, v = (1 - (2 * (y - top)) / H - f.shift[1]) / f.y;
      return apply(plane.inv(f.camera), kind === 'E' ? [u, v, 1] : kind === 'S' ? [u, v, Math.sqrt(1 - u * u - v * v)] : plane.lift(...poincareOf(u, v, f.pole)));
    },
  };
}

/**
 * A surface lying open: { tile, t } of the way made, and three frames of rest there.
 *   size, corner, openW   the Surface's pane: how large it is, where it stands in the window, and how much of its width is clear of the panel
 *   fenced                what lies open stays in sight (open-wall.js). Without it a hand takes it as far as it likes
 *   chart, flat, zoom, off   how he has the Pattern (flat: a wallpaper);  kind: the print;  mode: 'plane' for Plain
 */
export function openSheet(sig, { tile = 0, t = 0, kind = 'pebbles', mode = 'paint', size = [1200, 800], corner = [40, 60], openW = size[0], foot = 0.08, chart = null, flat = 'plane', zoom = 1, off = [0, 0], ready = noop, fenced = false } = {}) {
  const m = makeModel(parseSignature(sig)), page = createPageState(), [W, H] = size, pane = { size, corner, openW };
  whole(makeOpen(m, 1)); if (m.kind === 'H') whole(makeOpen(m, 0));
  ready(m);
  Object.assign(page.view, { m, wallpaperChart: flat, rosetteChart: 'plane', friezeChart: 'plane', sphereChart: 'globe', chartKind: 'disc', patZoom: zoom, patLogZoom: Math.log(zoom) });
  if (chart && m.kind === 'H') page.view.chartKind = chart;
  Object.assign(page.print, { kind, torusMode: mode, unpainted: mode === 'plane' }); Object.assign(page.layout, { mainTab: 'surface', decomposing: false }); Object.assign(page.pane, { dirty2: false, scStale: false });
  const ask = createPageAsk(page, { fluidHasPiece: no }), said = { draws: 0, asked: 0, stage: 0, within: [], play: 0, reset: 0, url: 0 }, parts = { stage: null, disc: null };
  let told = null, lent = false;
  // ---- the parts that a hand goes through, and those that only hear of it. (At the end of Unfold the Pattern's own stage stands in the Surface's pane)
  const discRect = () => (lent ? { left: corner[0], top: corner[1], width: W, height: H } : smallRect()), disc = parts.disc = createDisc(canvasOf(discRect), {
    // (as page-disc.js hands it on)
    onPan: (from, to, batch, anew) => { parts.play.handOnPlay(); parts.camera.movePattern(from, to, batch, anew); }, onTurn: (p, a) => { parts.play.handOnPlay(); parts.camera.turnPattern(p, a); }, onPanEnd: () => parts.pane.settleAll(),
    onZoom: (factor, x, y, twin, source, by) => (page.print.torusMode === 'paint' && !disc.isElsewhere() ? undefined : parts.camera.zoomPattern(factor, x, y, by, source === 'asked')),
    onReset: () => { said.reset++; },
  });
  fitDisc(disc, m);
  disc.lockY = isFrieze(m);
  // (which of them are called while the disc is another stage's: torus-print.js lays it for the next picture, and not then)
  for (const what of ['setChart', 'putAside', 'setZoom', 'setDeep']) { const own = disc[what]; disc[what] = (...v) => { if (disc.isElsewhere()) said.within.push(what); return own(...v); }; }
  disc.setChart(ask.activeChart()); disc.setViewOffset(...off); disc.setZoom(zoom);
  parts.stage = {
    setTorusUnfold: (w) => { told = w; said.stage++; }, setSkin: noop, setTorusTile: noop, setFine: noop, keepLast: noop, card: () => 'desktop_high', side: () => Math.max(W, H), figurePx: () => 400,
    // (gl3.js, sheetSeen, of the same frame)
    sheetSeen(given = 0) { if (!told?.shape || !(told.t === 0 || told.tile > 0)) return null; const { f, r, mid } = pictureOn(told, m.kind, { size, openW }); return { wall: fenced && told.hand ? wallOf(told.shape, told.tile || 1e-9, f, pictureOn({ ...told, hand: null, zoom: told.hand.zoom, off: told.hand.off }, m.kind, { size, openW }).f, given) : null, left: corner[0], top: corner[1], width: W, height: H, openW, x: mid[0], y: mid[1], r, chart: f.pole ? 'disc' : 'klein' }; },
  };
  Object.assign(parts, {
    url: quiet({ touch: () => { said.url++; } }), cuts: quiet(), words: quiet(), places: quiet(), views: quiet(), timeColor: quiet(), copies: quiet({ painting: no }), fluid: quiet(), guests: { unfNow: () => null }, meters: { governor: quiet(), fidelity: quiet(), getSkipLog: () => null, resetFidelityZoom: noop, endStreak: noop, viewChanged: noop },
    play: { getPlay: () => null, handOnPlay: () => { said.play++; }, ride: noop, asked: () => null, syncGo: noop }, print: { lent: () => lent, syncTorus: noop },
  });
  parts.loop = { camAcc: quiet(), isFluidBare: no, isBareFluidRimCurrent: no, beforePan: noop, invalidateBareFluidRimKey: noop };
  parts.pane = createPaneBridge({ canvas: null, stage2: null, perf: quiet(), spanPanePush: 0, finishGlSync: noop, page, getDisc: () => disc, getTimes: () => null, getLastFrameBlurred: no, marksOn: no, ensureCommas: noop, ensureGeoFresh: noop });
  Object.assign(parts.pane, { pane: quiet(), paneBuild: noop });
  const print = parts.loop.torusPrint = createTorusPrint({
    stage: parts.stage, disc, page, isDark: () => true, ownChart: ask.activeChart, stage2: { getBoundingClientRect: smallRect, querySelectorAll: () => [canvasOf(smallRect)], querySelector: () => null }, onCellChange: () => { said.asked++; page.pane.dirty2 = true; },
  });
  parts.aim = createFunnelAim({ moveStep: (...how) => parts.camera.moveStep(...how), weaveOpts: {}, page });
  parts.charts = createPageCharts({ page, ask, parts }); parts.camera = createPageCamera({ page, ask, parts });
  const heard = {}, c3 = { id: 'c3', setPointerCapture: noop };
  parts.openHand = createPageOpenHand({ page, ask, parts, dom: { $: () => c3, stage3El: { addEventListener: (type, fn) => { (heard[type] ??= []).push(fn); } } } });

  // ---- a frame, as page-loop.js has it: the hand's step, the Pattern's picture where it is to be drawn, and what the figure wears of it
  function draw() {
    if (page.print.torusMode !== 'paint') { print.follow(); return; }
    let drew = false;
    print.through(() => { if (print.ruled) page.pane.dirty2 = false; else if (page.pane.dirty2) { page.pane.dirty2 = false; drew = true; said.draws++; said.view = page.view.m.st.view.slice(); disc.setChart(print.chart() || ask.activeChart()); } }, (standing) => standing());
    print.paint(drew);
  }
  function send(type, pointerId, [x, y], more) {
    const ev = { type, target: c3, pointerId, pointerType: 'touch', isPrimary: pointerId === 1, clientX: x, clientY: y, button: 0, buttons: /up|cancel/.test(type) ? 0 : 1, timeStamp: clock.now, stopped: 0, preventDefault() { this.stopped++; }, stopPropagation() { this.stopped++; }, ...more };
    // (at the end the Pattern's own canvas has the hand)
    if (lent) { if (type.startsWith('pointer')) disc.pointer(ev); else if (type === 'wheel') disc.wheel(ev); else disc.gesture(ev); } else for (const fn of heard[type] ?? []) fn(ev);
    return ev;
  }
  const S = {
    page, disc, print, parts, m, said, pane, heard, c3,
    /** The way of Unfold as the page tells it: so much of the figure, so much of the copies' way. */
    way(tNow, tileNow) { parts.openHand.unroll({ t: tNow, tile: tileNow, foot }); },
    /** So many frames, `each` before each of them. → does the last one ask for another? */
    frames(n = 1, each = noop) { let more = false; for (let i = 0; i < n; i++) { each(i); clock.now += 1000 / 60; page.hand.inTick = true; more = parts.openHand.step(clock.now, 1000 / 60); page.hand.inTick = false; draw(); } return more; },
    say: (type, pointerId, xy, more = {}) => send(type, pointerId, xy, more),
    get told() { return told; },
    picture: () => pictureOn(told, m.kind, pane),
    /** The place of the tile's plane that is at a place of the window, and where a place of it stands. */
    under: (xy) => S.picture().under(xy), at: (p) => S.picture().at(p),
    /** How the Pattern stands. */
    stands: () => ({ view: m.st.view.slice(), root: m.st.root, zoom: page.view.patZoom, off: disc.placed().off.slice() }),
    /** The end of Unfold: the Pattern's own stage stands there (page-print.js, syncTorus); and the way back from it. */
    toEnd() { S.way(0, 1); page.print.torusMode = 'tiled'; lent = true; disc.resize(); disc.setChart(ask.activeChart(), page.view.uhpAngle); disc.takeBack(page.view.patZoom); parts.charts.afterSheet(print.hand); print.reset('tiled', page.view.patZoom); },
    fromEnd(tileNow, tNow = 0) { S.way(tNow, tileNow); page.print.torusMode = mode; disc.letGo(); lent = false; disc.resize(); print.reset(mode, page.view.patZoom); },
  };
  print.unfold({ t: 1, tile: 0, foot }); print.reset(mode, zoom);
  for (const [a, b] of [[0.5, 0], [t, 0], ...(tile ? [[0, tile / 2], [0, tile]] : [])]) { S.way(a, b); S.frames(3); }
  return S;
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
/** Two fingers slide on a trackpad: `n` events of (dx, dy) px, one a frame. */
export function swipe(S, n, dx, dy, [x, y], each = noop) {
  for (let k = 0; k < n; k++) { each(k); S.say('wheel', 0, [x, y], { deltaX: dx, deltaY: dy, deltaMode: 0, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy }); S.frames(); }
}
