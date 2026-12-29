// two-taps-figure.test.js — two taps on one place of what stands in space bring it nearer there (src/two-taps.js): the closed figure of the Surface (gl3.js), and the patch of Zip it up (vendor/zipper/render3d-hand.js,
// render3d-motion.js) under every hand that it has on the page. Where the finger was is looked up here by another way than theirs. The Pattern, and what Unfold has laid open, are in two-taps.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createStage3, EYE0 } from '../src/gl3.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { meetsFirst, rayAt } from '../src/gl3-pick.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { setFramesAhead } from '../src/ahead.js';
import { cutsOf, makeModel, parseSignature, piecesOf } from '../src/model.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { axesOf } from '../src/turn.js';
import { GIVES, WAY_MS } from '../src/two-taps.js';
import { createPatchHand } from '../src/zipview-hand.js';
import { makeCamera, ZOOM_MAX } from '../src/vendor/zipper/render3d-camera.js';
import { installHand } from '../src/vendor/zipper/render3d-hand.js';
import { createCameraMotion, restingCamera } from '../src/vendor/zipper/render3d-motion.js';
import { createTurning } from '../src/vendor/zipper/turning.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { eyeAt } from './_eye.js';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { createProxyMockGl } from './_gl-mock.js';
import { FRAME, turned } from './_figure-hand.js';
import { openSheet } from './_open-hand-helpers.js';
import { clock as sheetClock } from './_pattern-hand.js';
import { rng } from './support.js';

const HANDS = ['touch', 'pen', 'mouse'], apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), along = (p, way, by) => p.map((v, i) => v + by * way[i]);
/** One of the page's three hands taps a place: down for `held` ms, up, and `rest` ms after it. */
function tap(F, at, { type = 'touch', held = 50, rest = 110, ...more } = {}) { F.say('pointerdown', 1, at, { pointerType: type, ...more }); F.wait(held); F.say('pointerup', 1, at, { pointerType: type, ...more }); F.wait(rest); }
const twice = (F, at, more) => { tap(F, at, more); tap(F, at, { ...more, rest: 0 }); };
/** Frames until nothing moves any more, `each` after each. → how many of them */
function rests(F, each = () => {}) { let n = 0; while (F.moves() && n < 90) { F.frame(); n++; each(); } return n; }

/**
 * What a finger has under it at [x, y], of a mesh as it is seen now: by the triangles as they stand on the screen, and not by a ray. show(p) → [x, y, how far it is before the eye], or null; at: `stride` numbers for each place; corners, n of them. → { p, far }, or null
 */
function seen(show, { at, stride, corners, n, points }) {
  const place = (i) => [at[stride * i], at[stride * i + 1], at[stride * i + 2]], shown = Array.from({ length: points }, (_, i) => show(place(i)));
  return ([x, y]) => {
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
  };
}

test('the first place that a line of sight meets: a ball where it comes in, a sheet by its triangles, the nearest of several, and nothing behind the eye', () => {
  const r = rng(7), some = () => [0, 1, 2].map(() => 2 * r() - 1);
  // (a ball of triangles beside a ball that is told by its middle and its radius)
  const at = [], corners = [], N = 40, M = 80; for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const a = (Math.PI * i) / N, b = (2 * Math.PI * j) / M; at.push(Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a), 9); if (i < N && j < M) { const o = i * (M + 1) + j; corners.push(o, o + 1, o + M + 1, o + 1, o + M + 2, o + M + 1); } }
  const mesh = { at, stride: 4, corners, n: corners.length }, none = { at: [], stride: 4, corners: [], n: 0 }, ball = (c, R) => ({ ...none, balls: [{ c, R }] });
  let met = 0;
  for (let k = 0; k < 300; k++) {
    const eye = some().map((v) => 4 * v), way = some().map((v, i) => 1.4 * v - eye[i]); if (Math.hypot(...eye) < 1.2) continue;
    const far = meetsFirst(eye, way, ball([0, 0, 0], 1)), near = Math.max(0, -eye.reduce((s, v, i) => s + v * way[i], 0) / way.reduce((s, v) => s + v * v, 0)), least = Math.hypot(...along(eye, way, near));
    assert.equal(far < Infinity, least < 1, `it is met where the line goes through it: ${least}`);
    if (!(far < Infinity)) continue;
    met++; const p = along(eye, way, far); assert.ok(far > 0 && Math.abs(Math.hypot(...p) - 1) < 1e-9 && p.reduce((s, v, i) => s + v * way[i], 0) < 0, 'where it comes in, and not where it goes out');
    if (least < 0.98) assert.ok(Math.hypot(...along(p, along(eye, way, meetsFirst(eye, way, mesh)), -1)) < 0.03, 'and the ball of triangles as well');
  }
  assert.ok(met > 60 && met < 240, `${met} of them`);
  assert.equal(meetsFirst([0, 0, 5], [0, 0, 2], ball([0, 0, 0], 1)), Infinity, 'it is behind the eye'); assert.equal(meetsFirst([0, 0, 5], [0, 0, 2], mesh), Infinity);
  assert.ok(Math.abs(meetsFirst([0, 0, 5], [0, 0, -2], { ...mesh, balls: [{ c: [0, 0, 2], R: 0.5 }] }) - 1.25) < 1e-12, 'the nearer of the two'); assert.ok(Math.abs(meetsFirst([0.01, 0, 5], [0, 0, -2], { ...mesh, balls: [{ c: [0, 0, -2], R: 0.5 }] }) - 2) < 0.01);
  assert.equal(meetsFirst([0, 0, 5], [0, 0, -1], none), Infinity);
});

// (what a tap means is looked for along that line: gl3-pick.js, page-body.js. Beside the panel of a wide window, and after a zoom about a place of it, the figure does not stand in the middle of its pane)
test('the line of sight through a place of the pane goes through what is seen there, wherever the figure stands in it', () => {
  const r = rng(3);
  for (const by of [[0, 0], [-0.25, 0], [0.5, -0.4], [1.3, 0.8]]) for (let k = 0; k < 20; k++) {
    const cam = eyeAt(0.7 * r(), by, 9, r()), p = [0, 1, 2].map(() => 2 * r() - 1), { VP } = cam, w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15], [x, y] = [0, 1].map((i) => (VP[i] * p[0] + VP[4 + i] * p[1] + VP[8 + i] * p[2] + VP[12 + i]) / w);
    const way = rayAt(300 * (1 + x), 300 * (1 - y), cam, 600, 600, 0.5), to = p.map((v, i) => v - cam.eye[i]), far = Math.hypot(...to), off = Math.hypot(...to.map((v, i) => v / far - way[i]));
    assert.ok(off < 1e-5, `with its middle at ${by}: ${((off * 180) / Math.PI).toFixed(3)} degrees beside it`);
  }
});

const DECO = { color: () => [0.9, 0.6, 0], name: () => '', order: () => 0, port: () => null, twisting: null, selected: new Set(), loop: null, cutNo: () => '', cutSide: () => -1, guest: false };
/**
 * The Surface's stage with the closed figure of `sig` on it, on a card that draws nothing, by a clock turned by hand. calm: the reader asks for less motion;  onTap: what the page does with a tap.
 *   under(xy)   the place of the figure that is seen there, or null;   shows(p)   where a place of it stands in the window
 */
function figure(sig, { size = [800, 600], calm = false, onTap = () => null } = {}) {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']), page = swapGlobals({ window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: calm, addEventListener() {} }) } });
  const heard = {}, gl = createProxyMockGl(), rect = { left: 30, top: 50, width: size[0], height: size[1] };
  const canvas = gl.canvas = { width: 0, height: 0, style: {}, clientWidth: size[0], clientHeight: size[1], getContext: (kind) => (kind === 'webgl2' ? gl : null), addEventListener(type, fn) { (heard[type] ??= []).push(fn); }, setAttribute() {}, setPointerCapture() {}, getBoundingClientRect: () => rect };
  const S = createStage3(canvas, null, { loop: { request() {} }, pacer: createMotionPacer({ rate: '60hz' }), onTap }), m = makeModel(parseSignature(sig)), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, P = pose(build(v), v), mesh = createFigureMesh();
  S.setPose(P, DECO); S.setCuff(false, true); S.frame(P.centre, P.radius, true); mesh.clear(); mesh.lay(P, { ...DECO, openCusps: true }, S.theme, { cuff: 0, coarse: false, printed: null, bare: null, tubeLines: [] });
  let beat = clock.now();
  const F = {
    S, end() { page.restore(); clock.uninstall(); }, wait(ms) { clock.tick(ms); },
    say(type, pointerId, [clientX, clientY], more = {}) { for (const fn of heard[type] || []) fn({ type, target: canvas, pointerId, pointerType: 'touch', isPrimary: pointerId === 1, clientX, clientY, button: 0, buttons: /up|cancel/.test(type) ? 0 : 1, timeStamp: clock.now(), preventDefault() {}, stopPropagation() {}, ...more }); },
    frame() { const to = Math.max(beat + FRAME, clock.now()); clock.tick(to - clock.now()); beat = to; F.asked = S.tick(clock.now(), { draw: true, stepSec: 1 / 60 }); },
    moves: () => S.wheeling() || !!S.loopState(clock.now()).wantTick,
    shows(p) { const s = S.project(p); return s && [s.x + rect.left, s.y + rect.top, s.w]; },
    under: (at) => F.look()(at),
    /** The figure as it is seen now: → what is under a place of it. */
    look() { const mine = seen(F.shows, { at: mesh.pverts, stride: 12, corners: mesh.pidx, n: mesh.piSolid, points: mesh.pn }); return (at) => F.nearest(at, mine(at)); },
    nearest([x, y], on) {
      // (and its balls, which are told by their middles: the line of sight there, by the eye that the stage tells of, and where that goes through the place on the screen)
      const { q, target, radius, zoom, fov, margin, openAspect } = S.camera(), { r, u, e } = axesOf(q), eye = along(target, e, (radius * Math.max(1, 1 / openAspect) * margin) / Math.sin(fov / 2) / zoom), O = along(eye, e, -1), [o, a, b] = [O, along(O, r, 1), along(O, u, 1)].map(F.shows);
      const way = along(along(e.map((v) => -v), r, (x - o[0]) / (a[0] - o[0])), u, (y - o[1]) / (b[1] - o[1])), t = meetsFirst(eye, way, { at: [], stride: 3, corners: [], n: 0, balls: P.pieces.filter((piece) => !piece.plate && !piece.tube && piece.c && piece.R > 0).map(({ c, R }) => ({ c, R })) });
      if (t < Infinity && (!on || t < on.far)) return along(eye, way, t);
      return on && on.p;
    },
    zoom: () => S.view.zoom, put: () => [S.view.x, S.view.y], calm,
  };
  S.render(clock.now()); for (let i = 0; i < 4; i++) F.frame();
  return F;
}
/** Places of the pane where something of the figure is seen, and where nothing is. */
function places(F, size = [800, 600]) {
  const on = [], off = [], look = F.look();
  for (let i = 1; i < 8; i++) for (let j = 1; j < 6; j++) { const at = [30 + (size[0] * i) / 8, 50 + (size[1] * j) / 6]; (look(at) ? on : off).push(at); }
  return { on, off };
}
/** A closed figure of each kind: a ball with cone points, mirrors, funnels, handles, crosscaps, cusps, a pillow, a plate. */
const FIGURES = ['332', '*532', '2222', 'ooo', '3*3', '22x', 'xx', '23i', 'ff', '3333', '*642', '22*'];
const withFigure = (sig, more, act) => { const F = figure(sig, more); try { return act(F); } finally { F.end(); } };

test('two taps on the closed figure make it twice as large, in a third of a second, and the place of it that was tapped stays under the finger, whichever hand it is', () => {
  const said = [], many = [];
  for (const sig of FIGURES) for (const size of [[800, 600], [412, 640]]) {
    const { on } = withFigure(sig, { size }, (F) => places(F, size)); many.push(on.length);
    // (each hand at two places of its own)
    for (const [k, at] of Array.from({ length: 6 }, (_, k) => [k, on[Math.floor(((k + 0.5) * on.length) / 6)]])) withFigure(sig, { size }, (F) => {
      const type = HANDS[k % 3];
      const p = F.under(at), z = F.zoom(), name = `${sig}, ${type}, ${size[0]} px wide, at ${at.map(Math.round)}`; let most = 0, leap = 0, was = z, smeared = 0;
      twice(F, at, { type }); const n = rests(F, () => { most = Math.max(most, apart(F.shows(p), at)); leap = Math.max(leap, Math.log(F.zoom() / was)); was = F.zoom(); smeared += F.S.blurInfo().blurActive ? 1 : 0; });
      if (!(Math.abs(F.zoom() / z - 2) < 1e-9)) said.push(`${name}: ${F.zoom() / z} times`);
      if (!(most < 0.05)) said.push(`${name}: the place slips by ${most.toFixed(2)} px`);
      if (!(n >= 15 && n <= 26 && leap < 0.075)) said.push(`${name}: ${n} pictures, ${leap.toFixed(3)} in one`);
      if (!(smeared >= 10)) said.push(`${name}: ${smeared} of them are exposed`);
    });
  }
  assert.ok(Math.min(...many) >= 3, `something is seen of each: ${many}`);
  assert.deepEqual(said.slice(0, 20), []);
});

test('in a hole of it, and close by its rim, the place in the plane of its middle stays there; far beside it nothing is held, and it comes nearer about its middle', () => {
  const R = 0.47 * 600; let holes = 0;
  for (const sig of ['ooo', '332', '2222']) for (const type of HANDS) withFigure(sig, {}, (F) => {
    const { off } = places(F), at = off[0]; assert.ok(off.length > 2 && apart(at, [430, 350]) > R, sig); twice(F, at, { type }); rests(F);
    assert.ok(Math.abs(F.zoom() - 2) < 1e-9 && apart(F.put(), [0, 0]) === 0, `${sig}, ${type}: ${F.zoom()} times, at ${F.put()}`);
    F.S.resetView(); F.frame(); const near = off.find((p) => apart(p, [430, 350]) < 0.95 * R); if (!near) return; holes++;
    const { target, q } = F.S.camera(), { r, u } = axesOf(q), k = F.S.camera().radius / R, p = along(along(target, r, k * (near[0] - 430)), u, k * (350 - near[1])), from = F.shows(p); let most = 0;
    F.wait(600); twice(F, near, { type }); rests(F, () => { most = Math.max(most, apart(F.shows(p), from)); }); assert.ok(Math.abs(F.zoom() - 2) < 1e-9 && most < 0.06 * R && apart(F.put(), [0, 0]) > 0.02, `${sig}, ${type} at ${near.map(Math.round)}: ${F.zoom()} times, the place goes ${most.toFixed(1)} px`);
  });
  assert.ok(holes >= 6, `${holes} of them`);
});

test('two and three double taps on one place keep it there, and one that comes in the middle of the way before it goes on from where that is; at another place, that one is held', () => {
  for (const sig of ['332', 'ooo', '3*3']) for (const rest of [500, 70]) withFigure(sig, {}, (F) => {
    const at = places(F).on[2], p = F.under(at); let most = 0;
    twice(F, at); for (let i = 0; i < rest / FRAME; i++) { F.frame(); most = Math.max(most, apart(F.shows(p), at)); }
    twice(F, at); rests(F, () => { most = Math.max(most, apart(F.shows(p), at)); });
    // (3.5 times is as near as a figure comes)
    assert.ok(most < 0.05 && Math.abs(F.zoom() - 3.5) < 1e-9, `${sig}, ${rest} ms between them: ${F.zoom()} times, ${most.toFixed(2)} px aside`);
  });
  withFigure('ooo', {}, (F) => {
    const { on } = places(F), at = on[1]; twice(F, at); F.frame(); F.frame(); F.frame(); const there = [at[0] + 60, at[1] + 20]; tap(F, there); const p = F.under(there); tap(F, there, { rest: 0 }); if (!p) return; let most = 0; rests(F, () => { most = Math.max(most, apart(F.shows(p), there)); });
    assert.ok(most < 0.2, `the second place slips by ${most.toFixed(2)} px`);
  });
});

test('a figure that is as near as it comes gives way a little and comes back to where it was', () => {
  for (const type of HANDS) withFigure('332', {}, (F) => {
    const { S } = F; S.view = { ...S.view, zoom: 3.5, x: 0.1, y: 0.05 }; S.request(); F.frame(); F.frame(); const at = [430, 350], p = F.under(at), before = F.put(); let least = 9, most = 0, slips = 0;
    twice(F, at, { type }); const n = rests(F, () => { least = Math.min(least, F.zoom()); most = Math.max(most, F.zoom()); slips = Math.max(slips, apart(F.shows(p), at)); });
    assert.ok(least < 3.5 * Math.exp(-0.9 * GIVES) && least > 3.5 * Math.exp(-1.01 * GIVES) && most <= 3.5 && Math.abs(F.zoom() - 3.5) < 1e-9 && slips < 0.05 && n < 30, `${type}: to ${least} and to ${F.zoom()}, ${slips.toFixed(2)} px aside, ${n} pictures`);
    assert.ok(apart(before, F.put()) < 1e-3, `${type}: it stands at ${F.put()}, and stood at ${before}`);
  });
});

test('made smaller again it comes back to where it stood, by whatever hand, and what brings the figure home brings it home at once', () => {
  const smaller = {
    'the key −': (F) => { for (let i = 0; i < 9; i++) { F.say('keydown', 0, [0, 0], { key: '-' }); F.frame(); } },
    'a wheel': (F) => { for (let i = 0; i < 40; i++) { F.say('wheel', 0, [400, 300], { deltaX: 0, deltaY: 9, deltaMode: 0, ctrlKey: true }); F.frame(); } rests(F); },
    'two fingers': (F) => { let e = 200; F.say('pointerdown', 1, [430 - e, 350]); F.say('pointerdown', 2, [430 + e, 350]); F.frame(); while (e > 60) { e *= 0.94; F.say('pointermove', 1, [430 - e, 350]); F.say('pointermove', 2, [430 + e, 350]); F.frame(); } for (let i = 0; i < 30; i++) F.frame(); F.say('pointerup', 1, [430 - e, 350]); F.say('pointerup', 2, [430 + e, 350]); rests(F); },
  };
  for (const own of [[0, 0], [0.2, -0.1]]) for (const [name, hand] of Object.entries(smaller)) withFigure('332', {}, (F) => {
    const { S } = F; S.putAt(...own); S.request(); F.frame(); const at = places(F).on[1]; twice(F, at); rests(F); assert.ok(apart(F.put(), own) > 0.05, `it stands aside by ${F.put()}`); assert.deepEqual(S.place(), own, 'and no hand has put it there');
    let last = apart(F.put(), own); const zooms = []; hand(F); zooms.push(F.zoom());
    assert.ok(F.zoom() < 1.0001 && apart(F.put(), own) < 1e-9, `${name}: at ${F.zoom()} times it stands at ${F.put()}, for ${own}`); assert.ok(last > 0);
  });
  withFigure('332', {}, (F) => { const { S } = F; twice(F, places(F).on[1]); rests(F); S.resetView(); F.frame(); assert.deepEqual([S.view.zoom, S.view.x, S.view.y, S.aside()], [1, 0, 0, null]); });
  // (a zoom that a wheel makes after them is about that place too, but for the perspective: it goes a third as far as it would about the middle. And in and out again it is the very view)
  withFigure('332', {}, (F) => {
    const at = places(F).on[1], p = F.under(at); twice(F, at); rests(F); const was = [F.zoom(), ...F.put()]; for (const way of [-1, 1]) { for (let i = 0; i < 12; i++) { F.say('wheel', 0, [400, 300], { deltaX: 0, deltaY: 3 * way, deltaMode: 0, ctrlKey: true }); F.frame(); } rests(F); const far = apart(at, [430 + 282 * was[1], 350 + 282 * was[2]]) * (F.zoom() / 2 - 1); if (way < 0) assert.ok(F.zoom() > 2.3 && apart(F.shows(p), at) < 0.4 * far, `${F.zoom()} times: the place is ${apart(F.shows(p), at).toFixed(1)} px from the finger's, for ${far.toFixed(1)}`); }
    assert.ok([F.zoom(), ...F.put()].every((v, i) => Math.abs(v - was[i]) < 1e-9), `there and back: ${F.zoom()}, ${F.put()}, and it was ${was}`);
  });
  // (halfway back it stands halfway, and nothing leaps)
  withFigure('332', {}, (F) => { twice(F, places(F).on[1]); rests(F); const far = apart(F.put(), [0, 0]), z = F.zoom(); for (let i = 0; i < 5; i++) { F.say('keydown', 0, [0, 0], { key: '-' }); F.frame(); assert.ok(Math.abs(apart(F.put(), [0, 0]) / far - (F.zoom() - 1) / (z - 1)) < 1e-9, `${F.zoom()} times: ${apart(F.put(), [0, 0]) / far}`); } });
});

test('what a hand does meanwhile it does: a press stops nothing, a drag turns the figure and lets go of the place, and a hand that takes the whole of it along does', () => {
  withFigure('ooo', {}, (F) => {
    const at = places(F).on[2]; twice(F, at); F.frame(); F.frame(); F.say('pointerdown', 1, [420, 330]); rests(F, () => {}); for (let i = 0; i < 30; i++) F.frame(); assert.ok(Math.abs(F.zoom() - 2) < 1e-9, `a finger that comes down: ${F.zoom()}`); F.say('pointerup', 1, [420, 330]);
  });
  withFigure('ooo', {}, (F) => {
    const at = places(F).on[2], q = F.S.camera().q; twice(F, at); F.frame(); F.say('pointerdown', 1, [420, 330]); for (let i = 1; i < 9; i++) { F.say('pointermove', 1, [420 + 9 * i, 330]); F.frame(); } const { x, y } = F.S.view; for (let i = 0; i < 30; i++) F.frame();
    assert.ok(Math.abs(F.zoom() - 2) < 1e-9 && turned(q, F.S.camera().q) > 15 && x === F.S.view.x && y === F.S.view.y, `a drag: ${F.zoom()} times, turned by ${turned(q, F.S.camera().q)}`); F.say('pointerup', 1, [492, 330]);
  });
  withFigure('ooo', {}, (F) => {
    const at = places(F).on[2]; twice(F, at); rests(F); const put = F.put(), alt = { pointerType: 'mouse', altKey: true }; F.say('pointerdown', 1, [400, 300], alt); for (let i = 1; i < 9; i++) { F.say('pointermove', 1, [400 + 5 * i, 300], alt); F.frame(); } rests(F); F.say('pointerup', 1, [440, 300], alt); rests(F); const unit = 0.47 * 600;
    assert.ok(Math.abs((F.put()[0] - put[0]) * unit - 40) < 1e-6 && Math.abs(F.S.place()[0] * unit - 40) < 1e-6, `Alt and a drag: by ${(F.put()[0] - put[0]) * unit} px, and its own place is ${F.S.place()[0] * unit}`);
  });
  // (a figure that a flick has left turning is stopped by the first tap, as ever, and the two of them bring it nearer)
  withFigure('ooo', {}, (F) => {
    for (let i = 0; i <= 6; i++) { F.say(i ? 'pointermove' : 'pointerdown', 1, [300 + 18 * i, 330], { pointerType: 'mouse' }); F.frame(); } F.say('pointerup', 1, [408, 330], { pointerType: 'mouse' }); for (let i = 0; i < 3; i++) F.frame(); assert.ok(F.S.loopState(0).autonomous, 'it runs on');
    const at = [430, 340]; tap(F, at, { type: 'mouse' }); F.frame(); const p = F.under(at), { q } = F.S.camera(); tap(F, at, { type: 'mouse', rest: 0 }); let most = 0; rests(F, () => { if (p) most = Math.max(most, apart(F.shows(p), at)); }); assert.ok(Math.abs(F.zoom() - 2) < 1e-9 && turned(q, F.S.camera().q) < 1e-6 && most < 0.05, `${F.zoom()} times, ${most} px`);
  });
});

test('the first tap does at once what a tap does there, and what it has chosen the second takes back; no other two presses are a double tap', () => {
  for (const type of HANDS) { const did = []; withFigure('3333', { onTap: (end) => { did.push(end ? 'chosen' : 'let go'); return () => did.push('taken back'); } }, (F) => {
    const at = places(F).on[3]; tap(F, at, { type }); assert.equal(did.length, 1, type); tap(F, at, { type, rest: 0 }); assert.deepEqual([did.length, did[1]], [2, 'taken back'], `${type}: ${did}`); rests(F); assert.ok(Math.abs(F.zoom() - 2) < 1e-9);
    F.wait(600); tap(F, at, { type }); assert.equal(did.length, 3, 'one that comes by itself later is a tap');
  }); }
  const at = [430, 340], none = {
    'two places': (F, type) => { tap(F, at, { type }); tap(F, [at[0] + 40, at[1]], { type }); }, 'too late': (F, type) => { tap(F, at, { type, rest: 480 }); tap(F, at, { type }); }, 'the second is held': (F, type) => { tap(F, at, { type }); tap(F, at, { type, held: 520 }); },
    'a tap and a drag': (F, type) => { tap(F, at, { type }); F.say('pointerdown', 1, at, { pointerType: type }); for (let i = 1; i < 6; i++) { F.say('pointermove', 1, [at[0] + 6 * i, at[1]], { pointerType: type }); F.frame(); } F.wait(200); F.say('pointerup', 1, [at[0] + 30, at[1]], { pointerType: type }); }, 'a finger and a mouse': (F) => { tap(F, at); tap(F, at, { type: 'mouse' }); },
  };
  for (const [name, hand] of Object.entries(none)) for (const type of HANDS) withFigure('332', {}, (F) => { hand(F, type); rests(F); assert.equal(F.zoom(), 1, `${name}, ${type}`); });
  for (const more of [{ button: 2 }, { ctrlKey: true }]) withFigure('332', {}, (F) => { for (let i = 0; i < 2; i++) tap(F, at, { type: 'mouse', ...more }); rests(F); assert.equal(F.zoom(), 1); });
});

/** What an address says of this view, and what a page opened from it takes for the eye. */
function throughAddress(stageView) {
  const m = makeModel('2222'), defaultTabOf = () => 'pattern', state = { m, viewOf: () => ({ orders: m.st.orders, pieces: [], cuts: [] }), L: null, fresh: { key: '', v: '', g: '' }, chartKind: 'plane', activeEuclidChart: 'plane', opensIn: () => 'plane', print: { kind: 'jets', theta: [] }, sel: [], mainTab: 'surface', defaultTabOf, decomposing: false, eye0: EYE0, patZoom: 1, viewOffset: [0, 0] };
  const words = fullAddress({ ...state, stageView }); return { words, eye: lookOf('#' + words, m, { prints: ['jets'], eye0: EYE0, flatChartOf: () => 'plane', defaultTabOf }).eye };
}

test('the address holds it, and beside it where a hand has put the figure: a page opened from there has the figure as it stood, and there too it comes back as it is made smaller, to where the hand had it', () => {
  for (const own of [[0, 0], [0.2, -0.1]]) for (const z of [1, 0.8]) withFigure('ooo', {}, (F) => {
    F.S.view = { ...F.S.view, zoom: z, x: own[0], y: own[1] }; F.S.request(); F.frame(); F.frame();
    const mid = [430 + 282 * own[0], 350 + 282 * own[1]], at = places(F).on.sort((a, b) => apart(b, mid) - apart(a, mid))[0], p = F.under(at); twice(F, at); rests(F); const { x, y } = F.S.view, name = `from ${z} times at ${own}`; assert.ok(Math.hypot(x - own[0], y - own[1]) > 0.05, name);
    const { words, eye } = throughAddress(F.S.view); assert.match(words, /&put=(?:-?[\d.]+_){4}[\d.]+(?:&|$)/, name);
    withFigure('ooo', {}, (G) => {
      G.S.view = eye; G.S.request(); G.frame(); G.frame(); assert.ok(apart(G.shows(p), at) < 0.6, `${name}: the place stands at ${G.shows(p)}, for ${at}`); assert.ok(apart(G.S.place(), own) < 2e-3 && apart(G.put(), [x, y]) < 1e-3, `${name}: a hand has it at ${G.S.place()}`);
      for (let i = 0; i < 9; i++) { G.say('keydown', 0, [0, 0], { key: '-' }); G.frame(); } assert.ok(G.zoom() < z && apart(G.put(), own) < 2e-3, `${name}: ${G.zoom()} times, at ${G.put()}`);
    });
  });
});

test('a link of before, with the figure put aside by a hand and brought nearer by a wheel, is that yet: made smaller it stays where the hand has put it', () => {
  withFigure('332', {}, (F) => {
    const { eye } = throughAddress({ az: 0.3, el: 0.4, zoom: 1.8, roll: 0, x: 0.5, y: -0.3 }); assert.deepEqual([eye.x, eye.y, eye.lean], [0.5, -0.3, undefined]);
    F.S.view = eye; F.S.request(); F.frame(); F.frame(); for (let i = 0; i < 7; i++) { F.say('keydown', 0, [0, 0], { key: '-' }); F.frame(); }
    assert.ok(F.zoom() < 0.9 && apart(F.put(), [0.5, -0.3]) < 1e-9, `${F.zoom()} times it stands at ${F.put()}`);
    // (and a word that no page has written is none)
    for (const bad of [[0.1, 0.2], [0.1, NaN, 1], [0.1, 0.1, 3]]) { F.S.view = { ...eye, lean: bad }; assert.deepEqual([F.S.place(), F.put()], [[0.5, -0.3], [0.5, -0.3]], `${bad}`); }
  });
});

test('another surface stands in the middle, or where a hand has put the one before: what two taps had shifted was about a place of that', () => {
  for (const own of [[0, 0], [0.3, 0.1]]) for (const when of ['at rest', 'on the way']) withFigure('ooo', {}, (F) => {
    F.S.putAt(...own); F.S.request(); F.frame(); twice(F, places(F).on[1]); if (when === 'at rest') rests(F); else for (let i = 0; i < 6; i++) F.frame(); assert.ok(apart(F.put(), own) > 0.02);
    F.S.another(); assert.deepEqual(F.put(), own); rests(F); assert.ok(apart(F.put(), own) < 1e-9 && Math.abs(F.zoom() - 2) < 1e-9, `${when}, ${own}: ${F.zoom()} times at ${F.put()}`);
  });
});

test('a figure that Unfold holds half open comes nearer too, and shut again it stands as two taps on the closed one would have left it, in sight', () => {
  // (it shows a part of its place alone there. What kept the tapped place under the finger took it six times as far as it is wide, and shut again nothing of it was in the pane)
  for (const sig of ['3333', '532', '442']) for (const t of [0.7, 0.35, 0.16, 0.05]) for (const by of [[110, -90], [-60, 120]]) {
    const S = openSheet(sig, { t }), { stage } = S.parts, all = () => { S.wake(); S.frames(); stage.render(sheetClock.now, { draw: true, stepSec: 1 / 60 }); }; stage.veil(true); all(); all();
    const at = [640 + by[0], 460 + by[1]], unit = 0.47 * 800, name = `${sig}, ${t} open, by ${by}`; for (let i = 0; i < 2; i++) { S.say('pointerdown', 1, at); sheetClock.now += 50; S.say('pointerup', 1, at); if (!i) for (let k = 0; k < 6; k++) all(); } for (let i = 0; i < 40; i++) all();
    const { zoom, x, y } = stage.view, mid = stage.aside(); assert.ok(Math.abs(zoom - 2) < 1e-9, `${name}: ${zoom} times`); assert.ok(mid, name);
    // (the pane stands 40 px to the right and 60 down in the window)
    assert.ok(Math.abs(x * unit + by[0]) < 0.35 * 110 && Math.abs(y * unit + by[1]) < 0.35 * 120, `${name}: its middle goes ${Math.round(x * unit)}, ${Math.round(y * unit)} px aside, for ${-by[0]}, ${-by[1]}`);
  }
});

test('a figure under a sheet of paper is brought nearer about the place of its middle plane that was tapped; with less motion asked for it is there in a tenth of a second; and at rest nothing is asked for', () => {
  withFigure('ooo', {}, (F) => {
    const { S } = F; S.veil(true); F.frame(); const { target, q } = S.camera(), { r, u } = axesOf(q), p = along(along(target, r, 0.35), u, 0.2), [x, y] = F.shows(p), stood = [x, y]; twice(F, stood); let most = 0, n = 0; while (S.wheeling() && n < 60) { F.frame(); n++; most = Math.max(most, apart(F.shows(p), stood)); }
    assert.ok(Math.abs(F.zoom() - 2) < 1e-9 && most < 0.05, `${F.zoom()} times, ${most} px aside`);
  });
  withFigure('ooo', { calm: true }, (F) => { const at = places(F).on[2], p = F.under(at); twice(F, at); let n = 0; while (F.S.wheeling() && n < 60) { F.frame(); n++; } assert.ok(n <= Math.ceil(WAY_MS / 3 / FRAME) + 2 && Math.abs(F.zoom() - 2) < 1e-9 && apart(F.shows(p), at) < 0.05, `${n} pictures, ${F.zoom()} times`); });
  withFigure('ooo', {}, (F) => { for (let i = 0; i < 40; i++) F.frame(); assert.equal(F.S.loopState(0).wantTick, false); const at = places(F).on[2]; twice(F, at); assert.ok(F.S.loopState(0).wantTick); for (let i = 0; i < 60; i++) F.frame(); assert.deepEqual([F.S.loopState(0).wantTick, F.S.wheeling()], [false, false]); });
});

/**
 * The patch of Zip it up under all the hands that it has on the page, in the page's order: the renderer's own (render3d-hand.js), what makes a turntable of it (turning.js), and the page's (zipview-hand.js); a bent sheet stands for it.
 * calm: the reader asks for less motion
 */
function patch({ size = [800, 600], calm = false } = {}) {
  let now = 5000, asked = [], put = [0, 0]; const heard = {}, rect = { left: 30, top: 50, width: size[0], height: size[1] }, listener = (where) => ({ addEventListener(type, fn, how) { (heard[`${where} ${type}${how?.capture || how === true ? ' first' : ''}`] ||= []).push(fn); } });
  const stage = listener('stage'), canvas = { ...listener('canvas'), parentElement: stage, setPointerCapture() {}, releasePointerCapture() {}, style: {}, hasAttribute: () => true, getBoundingClientRect: () => rect, contains: () => false };
  const own = performance.now, was = swapGlobals({ requestAnimationFrame: (cb) => { asked.push({ cb }); return asked.length; }, cancelAnimationFrame: (id) => { if (asked[id - 1]) asked[id - 1].cb = null; }, window: { addEventListener() {}, matchMedia: () => ({ matches: calm, addEventListener() {} }) } });
  performance.now = () => now; setFramesAhead(false);
  // (a sheet bent like a saddle, 1.6 across)
  const pos = [], tri = [], N = 24; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const x = (1.6 * i) / N - 0.8, y = (1.6 * j) / N - 0.8; pos.push(x, y, 0.35 * (x * x - y * y)); if (i < N && j < N) { const o = i * (N + 1) + j; tri.push(o, o + N + 1, o + 1, o + 1, o + N + 1, o + N + 2); } }
  const pane = { canvas, surf: { pos: Float32Array.from(pos), tri: Uint32Array.from(tri), n: pos.length / 3, m: tri.length / 3 }, cam: restingCamera(), M: makeCamera(), expo: {}, input: { pointers: new Map(), hist: [], dragging: false }, cssW: size[0], cssH: size[1], openW: size[0], shiftX: 0, camVersion: 0, lastAdvance: now };
  const R = { ...createCameraMotion(pane, { schedule() {}, invalidate() {}, settleLabels() {} }), render() {}, reducedMotion: calm };
  installHand(pane, { ...R, schedule() {}, invalidate() {} }); createTurning(R, stage, canvas); R.setFrame({ center: [0, 0, 0], radius: 1.2 }, true);
  const hand = createPatchHand({ canvas, root: listener('root') }, { stageNow: () => ({ R }), isOpen: () => true, isBusy: () => false, figurePlace: { now: () => put, put: (v) => { put = v; } } }, { onFrame() { F.told++; }, onStill() {}, onIdle() { F.idle++; } }); hand.listen(); hand.firstView(true);
  const F = {
    R, hand, pane, told: 0, idle: 0, end() { performance.now = own; setFramesAhead(true); was.restore(); }, wait(ms) { now += ms; }, own: () => put,
    say(type, pointerId, [clientX, clientY], more = {}) { let on = true; const ev = { type, pointerId, pointerType: 'touch', target: canvas, clientX, clientY, button: 0, timeStamp: now, stopPropagation() { on = false; }, preventDefault() {}, ...more }; for (const where of ['root', 'root first', 'stage first', 'canvas', 'stage']) if (on) for (const fn of heard[where.includes('first') ? `${where.split(' ')[0]} ${type} first` : `${where} ${type}`] || []) fn(ev); },
    frame() { now += FRAME; const list = asked; asked = []; for (const { cb } of list) cb?.(now); R.advance(now); R.updateMatrices(); },
    moves: () => R.isAnimating(),
    shows([x, y, z]) { const { pv } = pane.M, w = pv[3] * x + pv[7] * y + pv[11] * z + pv[15]; return [rect.left + (0.5 + (0.5 * (pv[0] * x + pv[4] * y + pv[8] * z + pv[12])) / w) * size[0], rect.top + (0.5 - (0.5 * (pv[1] * x + pv[5] * y + pv[9] * z + pv[13])) / w) * size[1], w]; },
    under: (at) => seen(F.shows, { at: pos, stride: 3, corners: tri, n: tri.length, points: pos.length / 3 })(at)?.p ?? null,
    zoom: () => R.getView().zoom, lean: () => pane.cam.lean.slice(),
  };
  for (let i = 0; i < 3; i++) F.frame();
  return F;
}
const withPatch = (more, act) => { const F = patch(more); try { return act(F); } finally { F.end(); } };

test('the patch of Zip it up has the same: twice as large about the place that was tapped, by every hand, evenly, and its own place in the pane is not another\'s', () => {
  const said = [];
  for (const size of [[800, 600], [412, 640]]) for (const type of HANDS) for (const [i, j] of [[0, 0], [-0.12, -0.06], [0.15, 0.05], [0, -0.1]]) withPatch({ size }, (F) => {
    const at = [30 + size[0] / 2 + i * size[0], 50 + size[1] / 2 + j * size[0]], p = F.under(at), name = `${type}, ${size[0]} px wide, at ${at.map(Math.round)}`; assert.ok(p, name); let most = 0, leap = 0, was = 1;
    twice(F, at, { type }); const n = rests(F, () => { most = Math.max(most, apart(F.shows(p), at)); leap = Math.max(leap, Math.log(F.zoom() / was)); was = F.zoom(); });
    if (!(Math.abs(F.zoom() - 2) < 1e-9 && most < 0.05 && n >= 15 && n <= 22 && leap < 0.075)) said.push(`${name}: ${F.zoom()} times, ${most.toFixed(2)} px aside, ${n} pictures, ${leap.toFixed(3)} in one`);
    if (apart(F.own(), [0, 0]) || apart(F.R.getView().put, [0, 0])) said.push(`${name}: the figure is told of ${F.own()}`);
    if (!(F.told >= 14)) said.push(`${name}: the page was told of ${F.told} pictures`);
  });
  assert.deepEqual(said, []);
  withPatch({}, (F) => { const at = [60, 80]; assert.equal(F.under(at), null); twice(F, at); rests(F); assert.ok(Math.abs(F.zoom() - 2) < 1e-9 && apart(F.lean(), [0, 0]) === 0, 'and beside it about its middle'); });
});

test('and at its end it gives way and comes back; made smaller it comes back to the middle; its keys bring it home; a tremble, a second place, a late tap and a drag are what they were', () => {
  withPatch({}, (F) => {
    const at = [470, 330], p = F.under(at); let most = 0; const all = []; for (let k = 0; k < 3; k++) { twice(F, at); let least = 9; const n = rests(F, () => { least = Math.min(least, F.zoom()); most = Math.max(most, apart(F.shows(p), at)); }); all.push([+F.zoom().toFixed(6), least < F.zoom() * Math.exp(-0.9 * GIVES), n < 25]); }
    assert.deepEqual(all, [[2, true, true], [ZOOM_MAX, true, true], [ZOOM_MAX, true, true]].map((v, k) => (k === 2 ? v : [v[0], all[k][1], true]))); assert.ok(most < 0.05, `${most} px aside`); assert.equal(all[2][1], true, 'the third gives way');
    const far = apart(F.lean(), [0, 0]), z = F.zoom(); assert.ok(far > 0.05);
    for (let i = 0; i < 30; i++) { F.say('wheel', 0, at, { deltaX: 0, deltaY: 8, deltaMode: 0, ctrlKey: true }); F.frame(); assert.ok(apart(F.lean(), [0, 0]) <= far * Math.max(0, (Math.exp(F.pane.cam.zl) - 1) / (z - 1)) + 1e-9); } rests(F); assert.ok(F.zoom() < 1 && apart(F.lean(), [0, 0]) === 0, `by a wheel: ${F.zoom()} times, at ${F.lean()}`);
  });
  for (const key of ['0', 'Home']) withPatch({}, (F) => { twice(F, [470, 330]); rests(F); assert.ok(apart(F.lean(), [0, 0]) > 0.02); F.say('keydown', 0, [0, 0], { key }); rests(F); assert.deepEqual([F.zoom(), ...F.lean(), ...F.pane.cam.put].map((v) => v + 0), [1, 0, 0, 0, 0], key); });
  // (the target over the pane: page-places.js)
  withPatch({}, (F) => { twice(F, [470, 330]); rests(F); F.hand.firstView(true); F.frame(); assert.deepEqual([F.zoom(), F.lean()], [1, [0, 0]]); });
  const at = [470, 330];
  withPatch({}, (F) => { tap(F, [at[0] + 6, at[1] - 4]); F.say('pointerdown', 1, [at[0] - 3, at[1]]); F.wait(30); F.say('pointermove', 1, at); F.frame(); const p = F.under(at); F.say('pointerup', 1, at); let most = 0; rests(F, () => { most = Math.max(most, apart(F.shows(p), at)); }); assert.ok(Math.abs(F.zoom() - 2) < 1e-9 && most < 0.1, `a tremble: ${F.zoom()} times, ${most} px aside`); });
  for (const [name, hand] of Object.entries({ 'two places': (F, type) => { tap(F, at, { type }); tap(F, [at[0] + 40, at[1]], { type }); }, 'too late': (F, type) => { tap(F, at, { type, rest: 480 }); tap(F, at, { type }); }, 'a tap and a drag': (F, type) => { tap(F, at, { type }); F.say('pointerdown', 1, at, { pointerType: type }); for (let i = 1; i < 6; i++) { F.say('pointermove', 1, [at[0] + 9 * i, at[1]], { pointerType: type }); F.frame(); } F.wait(200); F.say('pointerup', 1, [at[0] + 45, at[1]], { pointerType: type }); } })) for (const type of HANDS) withPatch({}, (F) => { hand(F, type); rests(F); assert.equal(F.zoom(), 1, `${name}, ${type}`); });
  // (which two are one is told by their own times, however late a busy page hears of them)
  for (const [apartMs, heardMs, want] of [[200, 700, 2], [700, 200, 1]]) withPatch({}, (F) => {
    const say = (type, stamp) => F.say(type, 1, at, { timeStamp: stamp }), t0 = 5100; say('pointerdown', t0); F.wait(50); say('pointerup', t0 + 50); F.wait(heardMs - 50); say('pointerdown', t0 + apartMs); say('pointerup', t0 + apartMs + 50); rests(F); assert.ok(Math.abs(F.zoom() - want) < 1e-9, `${apartMs} ms apart, heard ${heardMs} ms apart: ${F.zoom()} times`);
  });
  // (turned meanwhile it holds no other place, and comes as near)
  withPatch({}, (F) => { const { q } = F.R.getView(); twice(F, at); F.frame(); F.say('pointerdown', 1, at); for (let i = 1; i < 9; i++) { F.say('pointermove', 1, [at[0] + 8 * i, at[1]]); F.frame(); } const lean = F.lean(); for (let i = 0; i < 30; i++) F.frame(); assert.ok(Math.abs(F.zoom() - 2) < 1e-9 && turned(q, F.R.getView().q) > 10 && apart(lean, F.lean()) === 0, `${F.zoom()} times, turned by ${turned(q, F.R.getView().q)}`); });
  // (a wheel in the middle of the way has its own zoom besides)
  withPatch({}, (F) => { twice(F, at); F.frame(); F.frame(); F.say('wheel', 0, at, { deltaX: 0, deltaY: 10, deltaMode: 0, ctrlKey: true }); rests(F); assert.ok(Math.abs(F.zoom() - 2 * Math.exp(-0.11)) < 1e-3, `${F.zoom()} times`); });
  withPatch({ calm: true }, (F) => { const p = F.under(at); twice(F, at); const n = rests(F); assert.ok(n <= Math.ceil(WAY_MS / 3 / FRAME) + 2 && Math.abs(F.zoom() - 2) < 1e-9 && apart(F.shows(p), at) < 0.05, `with less motion: ${n} pictures`); });
  withPatch({}, (F) => { for (let i = 0; i < 60; i++) F.frame(); assert.ok(!F.moves()); tap(F, at); for (let i = 0; i < 60; i++) F.frame(); assert.ok(!F.moves(), 'nothing of it is left at rest'); });
});
