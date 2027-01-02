// _held-figure.js — the two figures in space that a hand brings nearer, each on a clock turned by hand and a card that draws nothing: the closed figure of the Surface (gl3.js), and the patch of Zip it up (vendor/zipper/render3d-*.js) under all the
// hands that it has on the page, in the page's order; and the hands. For figure-hold.test.js: how far does the place that was under a hand stand from it?
//   surface(sig, { size, calm, model })   patch({ size, calm, view })   →      (model: one of its other drawings, by its name: surface-shapes.js)
//     say(type, id, [x, y], more)   an event, px of the window;   frame(), wait(ms), moves()   the next picture, so long within one, is anything of it still to come;   end()
//     under([x, y])   the place of the figure that is seen there, told by its triangles as they stand on the screen, and not by a line of sight as the page does it;   shows(p)   where it stands in the window
//     stands(model, atOnce)    another drawing comes in the figure's place, framed at once or by and by (the closed figure alone)
//     taps, pose(), mesh       how many taps the closed figure has told the page of;   what the stage was given to draw, and its mesh (gl3-figure.js)
//     zoom(), aside(), own()   how near, and how far aside for a place that is held, and where a hand has put it, in the measure of a figure's place
import { createStage3 } from '../src/gl3.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { modelPose } from '../src/gl3-model.js';
import { meetsFirst } from '../src/gl3-pick.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { setFramesAhead } from '../src/ahead.js';
import { cutsOf, makeModel, parseSignature, piecesOf } from '../src/model.js';
import { madeOf } from '../src/surface-mesh.js';
import { SHAPES } from '../src/surface-shapes.js';
import { axesOf } from '../src/turn.js';
import { createPatchHand } from '../src/zipview-hand.js';
import { makeCamera } from '../src/vendor/zipper/render3d-camera.js';
import { installHand } from '../src/vendor/zipper/render3d-hand.js';
import { createCameraMotion, restingCamera } from '../src/vendor/zipper/render3d-motion.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { createProxyMockGl } from './_gl-mock.js';

export const FRAME = 1000 / 60, apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), half = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const along = (p, way, by) => p.map((v, i) => v + by * way[i]), CORNER = [30, 50];
/** What is seen at [x, y] of a mesh, by its triangles as `show` has their corners on the screen: → { p, far }, or null. */
function seenAt(show, { at, stride, corners, n, points }, [x, y]) {
  const place = (i) => [at[stride * i], at[stride * i + 1], at[stride * i + 2]], shown = Array.from({ length: points }, (_, i) => show(place(i)));
  let far = Infinity, p = null;
  for (let k = 0; k + 2 < n; k += 3) {
    const a = shown[corners[k]], b = shown[corners[k + 1]], c = shown[corners[k + 2]]; if (!a || !b || !c) continue;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
    if (!(u >= -1e-7 && v >= -1e-7 && u + v <= 1 + 1e-7)) continue;
    // (what goes evenly over the screen is one over how far it is)
    const over = [(1 - u - v) / a[2], u / b[2], v / c[2]], now = 1 / (over[0] + over[1] + over[2]);
    if (now < far) { far = now; p = [0, 1, 2].map((i) => now * over.reduce((sum, w, j) => sum + w * place(corners[k + j])[i], 0)); }
  }
  return p && { p, far };
}

const DECO = { color: () => [0.9, 0.6, 0], name: () => '', order: () => 0, port: () => null, twisting: null, selected: new Set(), loop: null, cutNo: () => '', cutSide: () => -1, guest: false };
export function surface(sig, { size = [800, 600], calm = false, model = '' } = {}) {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), page = swapGlobals({ window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: calm, addEventListener() {} }) } });
  const heard = {}, gl = createProxyMockGl(), rect = { left: CORNER[0], top: CORNER[1], width: size[0], height: size[1] };
  const canvas = gl.canvas = { width: 0, height: 0, style: {}, clientWidth: size[0], clientHeight: size[1], getContext: (kind) => (kind === 'webgl2' ? gl : null), addEventListener(type, fn) { (heard[type] ??= []).push(fn); }, setAttribute() {}, setPointerCapture() {}, getBoundingClientRect: () => rect };
  const S = createStage3(canvas, null, { loop: { request() {} }, pacer: createMotionPacer({ rate: '60hz' }), onTap: () => { F.taps++; return null; } }), m = makeModel(parseSignature(sig)), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, mesh = createFigureMesh(); let P, beat = clock.now();
  const stands = (drawing, atOnce) => { P = drawing ? modelPose(drawing, madeOf(SHAPES[drawing])) : pose(build(v), v); S.setPose(P, DECO); S.frame(P.centre, P.radius, atOnce); mesh.clear(); mesh.lay(P, { ...DECO, openCusps: true }, S.theme, { cuff: 0, coarse: false, printed: null, bare: null, tubeLines: [] }); };
  S.setCuff(false, true); stands(model, true);
  const F = {
    S, stands, size, taps: 0, pose: () => P, mesh, corner: CORNER, unit: 0.47 * Math.min(...size), end() { page.restore(); clock.uninstall(); }, wait(ms) { clock.tick(ms); },
    say(type, pointerId, [clientX, clientY], more = {}) { for (const fn of heard[type] || []) fn({ type, target: canvas, pointerId, pointerType: 'touch', isPrimary: pointerId === 1, clientX, clientY, button: 0, buttons: /up|cancel/.test(type) ? 0 : 1, timeStamp: clock.now(), preventDefault() {}, stopPropagation() {}, ...more }); },
    frame() { const to = Math.max(beat + FRAME, clock.now()); clock.tick(to - clock.now()); beat = to; S.tick(clock.now(), { draw: true, stepSec: 1 / 60 }); },
    moves: () => S.wheeling() || !!S.loopState(clock.now()).wantTick,
    shows(p) { const s = S.project(p); return s && [s.x + rect.left, s.y + rect.top, s.w]; },
    under(at) {
      const on = seenAt(F.shows, { at: mesh.pverts, stride: 12, corners: mesh.pidx, n: mesh.piSolid, points: mesh.pn }, at), { q, target, radius, zoom, fov, margin, openAspect } = S.camera(), { r, u, e } = axesOf(q);
      // (and its balls, which are told by their middles: the line of sight there, by the eye that the stage tells of, and where that goes through the place on the screen)
      const eye = along(target, e, (radius * Math.max(1, 1 / openAspect) * margin) / Math.sin(fov / 2) / zoom), O = along(eye, e, -1), [o, a, b] = [O, along(O, r, 1), along(O, u, 1)].map(F.shows), way = along(along(e.map((w) => -w), r, (at[0] - o[0]) / (a[0] - o[0])), u, (at[1] - o[1]) / (b[1] - o[1]));
      const t = meetsFirst(eye, way, { at: [], stride: 3, corners: [], n: 0, balls: P.pieces.filter((piece) => !piece.plate && !piece.tube && piece.c && piece.R > 0).map(({ c, R }) => ({ c, R })) });
      return t < Infinity && (!on || t < on.far) ? along(eye, way, t) : on && on.p;
    },
    zoom: () => S.view.zoom, own: () => S.place(), aside: () => { const { x, y } = S.view, [a, b] = S.place(); return [x - a, y - b]; },
  };
  S.render(clock.now()); for (let i = 0; i < 4; i++) F.frame();
  return F;
}

export function patch({ size = [800, 600], calm = false, view = null } = {}) {
  let now = 5000, asked = [], put = [0, 0]; const heard = {}, rect = { left: CORNER[0], top: CORNER[1], width: size[0], height: size[1] }, listener = (where) => ({ addEventListener(type, fn, how) { (heard[`${where} ${type}${how?.capture || how === true ? ' first' : ''}`] ||= []).push(fn); } });
  const stage = listener('stage'), canvas = { ...listener('canvas'), parentElement: stage, setPointerCapture() {}, releasePointerCapture() {}, style: {}, hasAttribute: () => true, getBoundingClientRect: () => rect, contains: () => false };
  const own = performance.now, was = swapGlobals({ requestAnimationFrame: (cb) => { asked.push({ cb }); return asked.length; }, cancelAnimationFrame: (id) => { if (asked[id - 1]) asked[id - 1].cb = null; }, window: { addEventListener() {}, matchMedia: () => ({ matches: calm, addEventListener() {} }) } });
  performance.now = () => now; setFramesAhead(false);
  // (a sheet bent like a saddle, 1.6 across, stands for the patch)
  const pos = [], tri = [], N = 24; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const x = (1.6 * i) / N - 0.8, y = (1.6 * j) / N - 0.8; pos.push(x, y, 0.35 * (x * x - y * y)); if (i < N && j < N) { const o = i * (N + 1) + j; tri.push(o, o + N + 1, o + 1, o + 1, o + N + 1, o + N + 2); } }
  const pane = { canvas, surf: { pos: Float32Array.from(pos), tri: Uint32Array.from(tri), n: pos.length / 3, m: tri.length / 3 }, cam: restingCamera(), M: makeCamera(), expo: {}, input: { pointers: new Map(), hist: [], dragging: false }, cssW: size[0], cssH: size[1], openW: size[0], shiftX: 0, camVersion: 0, lastAdvance: now };
  const R = { ...createCameraMotion(pane, { schedule() {}, invalidate() {}, settleLabels() {} }), render() {}, reducedMotion: calm }; let told = 0;
  installHand(pane, { ...R, schedule() {}, invalidate() {} }); R.setFrame({ center: [0, 0, 0], radius: 1.2 }, true);
  const hand = createPatchHand({ canvas, root: listener('root') }, { stageNow: () => ({ R }), isOpen: () => true, isBusy: () => false, figurePlace: { now: () => put, put: (v) => { put = v; } } }, { onFrame() { told++; }, onStill() {}, onIdle() {} }); hand.listen(); hand.firstView(!view, view);
  const F = {
    R, hand, pane, size, corner: CORNER, unit: 0.47 * Math.min(...size), told: () => told, end() { performance.now = own; setFramesAhead(true); was.restore(); }, wait(ms) { now += ms; },
    say(type, pointerId, [clientX, clientY], more = {}) { let on = true; const ev = { type, pointerId, pointerType: 'touch', target: canvas, clientX, clientY, button: 0, timeStamp: now, stopPropagation() { on = false; }, preventDefault() {}, ...more }; for (const where of ['root', 'root first', 'stage first', 'canvas', 'stage']) if (on) for (const fn of heard[where.includes('first') ? `${where.split(' ')[0]} ${type} first` : `${where} ${type}`] || []) fn(ev); },
    frame() { now += FRAME; const list = asked; asked = []; for (const { cb } of list) cb?.(now); R.advance(now); R.updateMatrices(); },
    moves: () => R.isAnimating(),
    shows([x, y, z]) { const { pv } = pane.M, w = pv[3] * x + pv[7] * y + pv[11] * z + pv[15]; return [rect.left + (0.5 + (0.5 * (pv[0] * x + pv[4] * y + pv[8] * z + pv[12])) / w) * size[0], rect.top + (0.5 - (0.5 * (pv[1] * x + pv[5] * y + pv[9] * z + pv[13])) / w) * size[1], w]; },
    under: (at) => seenAt(F.shows, { at: pos, stride: 3, corners: tri, n: tri.length, points: pos.length / 3 }, at)?.p ?? null,
    zoom: () => Math.exp(pane.cam.zl), own: () => put.slice(), aside: () => pane.cam.lean.slice(),
  };
  for (let i = 0; i < 3; i++) F.frame();
  return F;
}

/** Places of the pane where something of the figure is seen, `n` of them from a grid, in its order; and where nothing is. */
export function placesOn(F, n) {
  const on = [], off = [], [w, h] = F.size, [x0, y0] = F.corner;
  for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) { const at = [x0 + (w * i) / 10, y0 + (h * j) / 10]; (F.under(at) ? on : off).push(at); }
  return { on: n ? Array.from({ length: n }, (_, k) => on[Math.floor(((k + 0.5) * on.length) / n)]) : on, off };
}
/** Pictures until nothing moves any more; `each(at)` after each, with the place that the hand has it at. */
export function rests(F, each = () => {}, at = null) { let n = 0; while (F.moves() && n < 240) { F.frame(); n++; each(at); } return n; }

// ---- the hands. Each brings the figure from 1 to 3 times and back at one place, or turns its picture there, and calls each(place) after every picture in which it is known where the hand has the figure (null: it is on its way there). each.sets(), if
// there is one, before each stroke of several: that holds what it finds there, and from nearer something else may stand in front.
const there = (k) => (k < 0.5 ? 2 * k : 2 - 2 * k), two = (at, e, a = 0) => [-1, 1].map((s) => [at[0] + s * e * Math.cos(a), at[1] + s * e * Math.sin(a)]);
/** Two fingers that go by put(k) → [a, b], k from 0 to 1 in so many pictures, and lift after `rest` more. → where their middle is at the end */
export function fingers(F, put, steps, each = () => {}, { kinds = ['touch', 'touch'], rest = 40, lift = true } = {}) {
  const say = (type, k) => put(k).forEach((p, i) => F.say(type, i + 1, p, { pointerType: kinds[i] })); let was = half(...put(0));
  F.say('pointerdown', 1, put(0)[0], { pointerType: kinds[0] }); F.wait(12); F.say('pointerdown', 2, put(0)[1], { pointerType: kinds[1] }); F.frame(); each(was);
  for (let i = 1; i <= steps; i++) { say('pointermove', i / steps); F.frame(); const now = half(...put(i / steps)); each(apart(now, was) < 1e-9 ? now : null); was = now; }
  for (let i = 0; i < rest; i++) { F.frame(); each(i > rest - 5 ? was : null); }
  if (lift) say('pointerup', 1);
  return was;
}
function wheels(F, at, each, steps, more, pictures = 1) { each.sets?.(); for (const deltaY of steps) { F.say('wheel', 0, at, { deltaX: 0, deltaY, deltaMode: 0, ...more }); for (let i = 0; i < pictures; i++) { F.frame(); each(at); } } rests(F, each, at); F.wait(300); }
function gesture(F, at, each, scale, rotation = 0) { each.sets?.(); F.say('gesturestart', 0, at, { scale: 1, rotation: 0 }); for (let i = 1; i <= 40; i++) { F.say('gesturechange', 0, at, { scale: scale ** (i / 40), rotation: (rotation * i) / 40 }); F.frame(); each(at); } F.wait(200); F.say('gestureend', 0, at, { scale, rotation }); rests(F, each, at); }
const stroke = (F, at, each, from, to, steps = 24, more) => { each.sets?.(); fingers(F, (k) => two(at, from * (to / from) ** k), steps, each, more); rests(F, each, at); F.wait(200); };
export const NEARER = {
  'two fingers': (F, at, each) => { fingers(F, (k) => two(at, 45 * 3 ** there(k)), 80, each); rests(F, each, at); },
  'two fingers, in two strokes and in two': (F, at, each) => { for (const [from, to] of [[45, 80], [45, 80], [80, 45], [80, 45]]) stroke(F, at, each, from, to); },
  'a finger and a pencil': (F, at, each) => { fingers(F, (k) => two(at, 45 * 3 ** there(k)), 80, each, { kinds: ['touch', 'pen'] }); rests(F, each, at); },
  'a flick of a pinch': (F, at, each) => { stroke(F, at, each, 70, 119, 9, { rest: 0 }); stroke(F, at, each, 119, 70, 9, { rest: 0 }); },
  "a trackpad's pinch": (F, at, each) => { for (const s of [-1, 1]) wheels(F, at, each, Array(40).fill((s * Math.log(3)) / 40 / 0.012), { ctrlKey: true }); },
  "a mouse's wheel": (F, at, each) => { for (const s of [-1, 1]) wheels(F, at, each, Array(8).fill(s * 120), { wheelDeltaY: -s * 120 }, 6); },
  'a wheel with Cmd': (F, at, each) => { for (const s of [-1, 1]) wheels(F, at, each, Array(44).fill(s * 10), { metaKey: true }); },
  "Safari's pinch": (F, at, each) => { for (const to of [3, 1 / 3]) gesture(F, at, each, to); },
};
export const TURNED = {
  'a twist of two fingers': (F, at, each) => { fingers(F, (k) => two(at, 70, (Math.PI / 2) * k), 40, each); rests(F, each, at); },
  'a flick of a twist': (F, at, each) => { fingers(F, (k) => two(at, 70, 0.9 * k), 9, each, { rest: 0 }); rests(F, each, at); },
  "Safari's twist": (F, at, each) => gesture(F, at, each, 1, 90),
  'a twist and a pinch at once': (F, at, each) => { fingers(F, (k) => two(at, 60 * 2 ** k, (Math.PI / 2) * k), 50, each); rests(F, each, at); },
};
/** And two whose middle goes along. → where it is at the end */
export const ALONG = {
  'a thumb rests and a finger goes': (F, at, each) => { const a = [at[0] - 45, at[1]], to = fingers(F, (k) => [a, [at[0] - 45 + 90 * 2.5 ** k, at[1]]], 50, each); rests(F, each, to); return to; },
  'a pinch goes along': (F, at, each) => { const to = fingers(F, (k) => two([at[0] + 60 * k, at[1] - 90 * k], 60 * 2 ** k), 50, each); rests(F, each, to); return to; },
  'a pinch and a twist go along': (F, at, each) => { const to = fingers(F, (k) => two([at[0] - 50 * k, at[1] + 60 * k], 60 * 2.2 ** k, -1.3 * k), 60, each); rests(F, each, to); return to; },
};
export { two };
