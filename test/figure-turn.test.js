// figure-turn.test.js — Shift, or Cmd, with a drag turns a figure in space about the line of sight, as it turns the Pattern (turn-hand.js): the closed figure of the Surface, and one that Unfold has part of the way open (gl3.js), and the patch of
// Zip it up (zipview-hand.js). His note of Fri 1 Jan 2027, 15:39: "I want full featured controls in the unfolding shape menu. I think I'm missing the rotation around the third axis, like around the axis that's perpendicular to the screen". Until then
// two fingers on the glass and Safari's trackpad turned the figure so, and no mouse; and nothing turned the patch. Each figure stands on a clock turned by hand (_held-figure.js, _open-hand-helpers.js).
import test from 'node:test';
import assert from 'node:assert/strict';

import { apart, patch, placesOn, rests, surface } from './_held-figure.js';
import { clock, openSheet } from './_open-hand-helpers.js';
import { turned } from './_figure-hand.js';
import { leansIn, modelPose, upOf } from '../src/gl3-model.js';
import { printedHullCamera, standing } from '../src/gl3-printed.js';
import { printFrame } from '../src/printed-unfold.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { cutsOf, makeModel, parseSignature, piecesOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { FAMOUS } from '../src/famous-data.js';
import { HOME_EYE } from '../src/round-plate.js';
import { movingShapes } from '../src/printed-shapes.js';
import { madeOf } from '../src/surface-mesh.js';
import { SHAPES } from '../src/surface-shapes.js';
import { axesOf, azElRollOf, viewOf } from '../src/turn.js';
import { dot3, wrapTurn } from '../src/gl-math.js';

const DEG = Math.PI / 180, KEYS = [['Shift', { shiftKey: true }], ['Cmd', { metaKey: true }]], HANDS = ['mouse', 'pen', 'touch'], deg = (a) => (a / DEG).toFixed(3);
/** A closed figure of each kind: balls with cone points, mirrors, funnels, handles, crosscaps, cusps, a pillow, plates, a tube; other drawings of a surface; and the patch. */
const FIGURES = [['332'], ['*532'], ['2222'], ['ooo'], ['oo'], ['3*3'], ['22x'], ['xx'], ['23i'], ['ff'], ['3333'], ['*642'], ['22*'], ['ooo', 'pretzel'], ['x', 'boy'], ['o', 'clifford'], ['**', 'catenoid'], ['the patch']];
const withFigure = ([sig, model = ''], more, act) => { const F = sig === 'the patch' ? patch(more) : surface(sig, { model, ...more }); try { return act(F); } finally { F.end(); } };
/** How the figure is turned, the eye's three numbers; and where its middle stands in the window. */
const turnNow = (F) => (F.S ? F.S.q : F.R.getView().q), eyeOf = (F) => azElRollOf(turnNow(F)), middleOf = (F) => F.shows(F.S ? F.S.camera().target : F.pane.cam.center).slice(0, 2);
const round = ([x, y], a, r) => [x + r * Math.cos(a), y - r * Math.sin(a)];
/** How far the figure, or the patch, leans in its picture from standing upright. */
const leansOf = (F) => (F.S ? leansIn(F.pose(), turnNow(F)) : eyeOf(F).roll), quarters = (a) => Math.abs(wrapTurn(4 * a)) / 4;
/** A hand with that key held comes down `r` px from the middle c, at the angle `from`, goes round it by `by` radians in so many pictures, and rests for `stay` more; `seen` is asked after each. → its lift */
function turns(F, by, { key = KEYS[0][1], pointerType = 'mouse', c = middleOf(F), from = 0.3, r = 180, frames = Math.max(1, Math.ceil(Math.abs(by) / (1.5 * DEG))), stay = 40, seen = () => {} } = {}) {
  const more = { pointerType, ...key };
  F.say('pointerdown', 1, round(c, from, r), more); F.frame();
  for (let i = 1; i <= frames; i++) { F.say('pointermove', 1, round(c, from + (by * i) / frames, r), more); F.frame(); seen(from + (by * i) / frames); }
  for (let i = 0; i < stay; i++) { F.frame(); seen(from + by); }
  return () => F.say('pointerup', 1, round(c, from + by, r), more);
}

test('with Shift and with Cmd alike, by a mouse, a pencil and a finger, each kind of figure goes round its own middle with the hand, and what was under it stays there; the eye\'s other two turns are as they were, and it stays as it is let go', () => {
  const said = [];
  for (const [f, figure] of FIGURES.entries()) for (const [h, pointerType] of HANDS.entries()) for (const [name, key] of [KEYS[(f + h) % 2]]) for (const by of [(f % 2 ? -1 : 1) * 131 * DEG]) withFigure(figure, { size: [[1200, 800], [443, 771]][h % 2] }, (F) => {
    const c = middleOf(F), on = placesOn(F).on.filter((at) => apart(at, c) > 60).sort((a, b) => apart(b, c) - apart(a, c))[0], r = apart(on, c), from = Math.atan2(c[1] - on[1], on[0] - c[0]), p = F.under(on), was = eyeOf(F), s = `${figure.join(', ')}, ${name}, a ${pointerType}`;
    const lift = turns(F, by, { key, pointerType, c, from, r }), now = eyeOf(F);
    if (!(Math.abs(wrapTurn(now.roll - was.roll - by)) < 1e-6)) said.push(`${s}: the hand went ${deg(by)}, the picture ${deg(now.roll - was.roll)}`);
    if (!(Math.abs(wrapTurn(now.az - was.az)) < 1e-6 && Math.abs(now.el - was.el) < 1e-6 && apart(middleOf(F), c) < 1e-3)) said.push(`${s}: the eye went from ${deg(was.az)}, ${deg(was.el)} to ${deg(now.az)}, ${deg(now.el)}, and the middle by ${apart(middleOf(F), c)}`);
    if (!(apart(F.shows(p), round(c, from + by, r)) < 0.02)) said.push(`${s}: what it held is ${apart(F.shows(p), round(c, from + by, r)).toFixed(2)} px from it`);
    lift(); rests(F); for (let i = 0; i < 20; i++) F.frame();
    if (!(Math.abs(wrapTurn(eyeOf(F).roll - now.roll)) < 1e-9 && !F.moves())) said.push(`${s}: it runs on, to ${deg(eyeOf(F).roll)}`);
  });
  assert.deepEqual(said.slice(0, 12), [], `${said.length} of ${FIGURES.length * 3}`);
});

test('a figure has an up of its own, which goes straight up the picture at home: of what is round about an axis that is it, of a drawing what is up in it, and of a ball and a plate the stage\'s own. A body that faces the eye goes by its whole plane, seen from before it and from behind', () => {
  const home = viewOf(HOME_EYE.az, HOME_EYE.el), said = [], poseOf = (sig) => { const m = makeModel(parseSignature(sig)), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }; return pose(build(v), v); }, drawn = (id) => modelPose(id, madeOf(SHAPES[id], 0.5));
  const sigs = [...new Set(Object.values(FAMOUS.entries).map(({ sig }) => sig))]; assert.ok(sigs.length > 100); for (const sig of ['332', '*632', '2222', '23i']) assert.deepEqual(upOf(poseOf(sig)), [0, 0, 1], sig);
  for (const [name, P] of [...sigs.map((sig) => [sig, poseOf(sig)]), ...[...Object.keys(movingShapes), 'torus'].map((id) => [id, modelPose(id)]), ...Object.keys(SHAPES).filter((_, i) => i % 12 === 0).map((id) => [id, drawn(id)])]) { const lean = leansIn(P, home), flat = P.pieces[0].plane; if (!(Math.abs(lean) < (flat ? 3.3 * DEG : 1e-6))) said.push(`${name}: ${deg(lean)}`); }
  assert.deepEqual(said, []);
  // (of all the ways that it can be turned in its picture there is none in which the two ways of the plane, added up, go farther right and up; from behind, left and up)
  const { plane } = modelPose('double').pieces[0], own = axesOf(plane); assert.ok(modelPose('triple').pieces[0].plane && modelPose('hyp-pillow').pieces[0].plane && modelPose('cylinder').pieces[0].up);
  for (let i = 0; i < 60; i++) {
    const q = viewOf(0.7 * i, 1.4 * Math.sin(i), 2.1 * i), { r, u, e } = axesOf(q), side = dot3(own.e, e) < 0 ? -1 : 1, far = (by) => { const c = Math.cos(by), s = Math.sin(by), at = (v) => [c * dot3(v, r) + s * dot3(v, u), c * dot3(v, u) - s * dot3(v, r)]; return side * at(own.r)[0] + at(own.u)[1]; }, lean = leansIn(modelPose('double'), q);
    for (let by = -Math.PI; by < Math.PI; by += 0.05) assert.ok(far(by) <= far(lean) + 1e-9, `${i}: turned back by ${deg(lean)} they go ${far(lean)}, and by ${deg(by)} ${far(by)}`);
  }
  // (about that axis it is as wide one way as another: by where the points of its mesh stand)
  for (const [name, model] of [['ff'], ['*'], ...['torus', 'catenoid', 'utah_teapot'].map((id) => ['o', id])]) withFigure([name, model], {}, (F) => {
    const { made, up = upOf(F.pose()) } = F.pose().pieces[0], at = made ? made.pos : Float32Array.from({ length: 3 * F.mesh.pn }, (_, i) => F.mesh.pverts[12 * Math.floor(i / 3) + (i % 3)]), n = at.length / 3, mid = [0, 1, 2].map((k) => { let s = 0; for (let i = k; i < 3 * n; i += 3) s += at[i]; return s / n; }), along = [0, 0, 0];
    for (let i = 0; i < 3 * n; i += 3) { const d = [0, 1, 2].map((k) => at[i + k] - mid[k]), far = dot3(d, up); for (let k = 0; k < 3; k++) along[k] += (far * d[k]) / n; } const aside = Math.hypot(...along.map((v, k) => v - dot3(along, up) * up[k])) / Math.hypot(...along);
    assert.ok(model === 'utah_teapot' ? aside > 0.05 : aside < 0.01, `${model ?? name}: ${aside.toFixed(4)} beside its axis`);
  });
});

test('it comes to rest where the figure stands upright, and a quarter and a half round from there, from wherever the eye is: it stands there while the hand goes by, glides in from beside it, and never leaps', () => {
  for (const [f, figure] of FIGURES.entries()) for (const to of [0, 1, 2, 3]) withFigure(figure, {}, (F) => {
    const view = [{ az: 0.4, el: 0.5, roll: 1.012 }, { az: -2.5, el: -0.35, roll: -2.2 }, { az: 1.1, el: 1.2, roll: 0.4 }][(f + to) % 3], s = `${figure.join(', ')}, ${to} quarters`;
    if (F.S) F.S.view = { ...view, zoom: 1 }; else F.hand.firstView(false, { q: viewOf(view.az, view.el, view.roll), zoom: 1 });
    F.frame(); const way = [], due = wrapTurn((to * Math.PI) / 2 - leansOf(F)), by = due + Math.sign(due) * 1.4 * DEG, lift = turns(F, by, { frames: Math.ceil(Math.abs(by) / (0.5 * DEG)), seen: () => way.push(wrapTurn(eyeOf(F).roll - view.roll - by)) });
    const at = () => Math.abs(wrapTurn(leansOf(F) - (to * Math.PI) / 2));
    assert.ok(at() < 1e-6, `${s}: with the hand 1.4 degrees past it the figure is ${deg(at())} degrees off`); lift(); rests(F); assert.ok(at() < 1e-6, `${s}: and stays there`);
    const steps = way.map((v, i) => Math.abs(wrapTurn(v - (i ? way[i - 1] : v)))); assert.ok(Math.max(...steps) < 1.6 * DEG, `${s}: ${deg(Math.max(...steps))} degrees in a picture, where the hand goes 0.5`);
  });
});

/** The eyes' homes that the prints give (ink-side.js: the Swirls and Draw have oo, ooo, 222222, 3333, ff and ∗ from the side and from behind), and one as of a body that is seen a little aslant; and the eye that he had as he spoke. */
const HOMES = [[0, 0.2], [138, 0.2], [-128, 0.2], [60, 0.2], [180, 0.2], [36, 0.42]].map(([by, el]) => ({ az: wrapTurn(HOME_EYE.az + by * DEG), el })), HIS = { az: 0.059, el: 0.563, roll: 1.012 };
/** A hand with Shift goes round the middle from there by all of these one after another, each in steps of a degree, and rests: where does the picture come to rest? */
function goesBy(F, c, all, r = 200) {
  const more = { pointerType: 'mouse', shiftKey: true }; let a = 0.3; F.say('pointerdown', 1, round(c, a, r), more); F.frame();
  for (const by of all) { const n = Math.ceil(Math.abs(by) / DEG); for (let i = 1; i <= n; i++) { F.say('pointermove', 1, round(c, a + (by * i) / n, r), more); F.frame(); } a += by; } for (let i = 0; i < 40; i++) F.frame(); F.say('pointerup', 1, round(c, a, r), more);
}

test('at home it rests as it stands there, wherever its print has the home of its eye: by its own up alone the nearest place of rest was 13 to 27 degrees from there, with oo and ∗ in Draw and ff in the Swirls. And a little way from home, and with his own eye, by its own', () => {
  const closed = (sig, act) => { const S = opening(sig, 0.97), { stage } = S.parts, { mid } = seen(S); S.way(1, 0); S.frame(); act(S, stage, stage.pose, mid, sig); }, held = (figure, act) => withFigure(figure, {}, (F) => act(F, F.S, F.pose(), middleOf(F), figure.join()));
  const all = [...['oo', 'ooo', '3333', '**', 'o'].map((sig) => (act) => closed(sig, act)), ...[['ff'], ['*'], ['332'], ['*642'], ['o', 'utah_teapot']].map((figure) => (act) => held(figure, act))];
  for (const [k, one] of all.entries()) for (const [h, home] of HOMES.entries()) if (k < 2 || (k + h) % 2) for (const to of [(k + h) % 4 > 1 ? 1 : 0]) one((F, stage, pose, mid, name) => {
    stage.homeAt(home); stage.resetView(); F.frame(); goesBy(F, mid, [to ? 60 * DEG : 30 * DEG, to ? 31.4 * DEG : -31.4 * DEG]); const { az, el, roll } = azElRollOf(stage.q);
    assert.ok(Math.abs(roll - (to * Math.PI) / 2) < 1e-6 && Math.abs(wrapTurn(az - home.az)) < 1e-6 && Math.abs(el - home.el) < 1e-6, `${name}, home ${deg(home.az)}, ${deg(home.el)}: it rests at ${deg(roll)}`);
  });
  // (his own eye, whose picture was turned by 58 degrees: the two holes of oo, its long way, come to lie level)
  closed('oo', (S, stage, pose, mid) => {
    for (const home of HOMES) {
      stage.homeAt(home); stage.view = { ...HIS, zoom: 1 }; S.frame(); const lean = leansIn(pose, stage.q); goesBy(S, mid, [-lean - 1.4 * DEG]); assert.ok(Math.abs(leansIn(pose, stage.q)) < 1e-6, `he had it at ${deg(lean)}, and it rests at ${deg(leansIn(pose, stage.q))}`);
      const { pos } = S.told.shape.mesh.at(1), { r, u } = axesOf(stage.q), own = standing(S.told.shape); let xx = 0, xy = 0, yy = 0;
      for (let i = 0; i < pos.length; i += 3) { const p = [0, 1, 2].map((k) => own.r[k] * pos[i] + own.u[k] * pos[i + 1] + own.e[k] * pos[i + 2]), x = dot3(p, r), y = dot3(p, u); xx += x * x; xy += x * y; yy += y * y; }
      assert.ok(Math.abs(Math.atan2(2 * xy, xx - yy) / 2) < 2 * DEG, `its long way lies ${deg(Math.atan2(2 * xy, xx - yy) / 2)} degrees from level`);
    }
  });
});

test('such a press chooses nothing and is no tap, and a click with the key is the click that it was; the key let go, or pressed, in the middle of a stroke changes nothing of it', () => {
  for (const [name, key] of KEYS) {
    const held = (F) => turned([0, 0, 0, 1], F.S.q);
    withFigure(['ooo'], {}, (F) => { turns(F, 40 * DEG, { key })(); rests(F); assert.equal(F.taps, 0, `${name}: a turn chooses nothing`); const at = placesOn(F).on[3]; F.wait(600); F.say('pointerdown', 1, at, { pointerType: 'mouse', ...key }); F.frame(); F.say('pointerup', 1, at, { pointerType: 'mouse', ...key }); rests(F); assert.equal(F.taps, 1, `${name}: a click does`); assert.ok(Math.abs(eyeOf(F).roll - 40 * DEG) < 1e-6); });
    // (let go half-way: it turns on, and lets go in no run)
    withFigure(['ooo'], {}, (F) => { const c = middleOf(F), was = eyeOf(F); F.say('pointerdown', 1, round(c, 0, 200), { pointerType: 'mouse', ...key }); for (let i = 1; i <= 40; i++) { F.say('pointermove', 1, round(c, i * DEG, 200), { pointerType: 'mouse', ...(i < 20 ? key : {}) }); F.frame(); } F.say('pointerup', 1, round(c, 40 * DEG, 200), { pointerType: 'mouse' }); rests(F); const now = eyeOf(F); assert.ok(Math.abs(now.roll - was.roll - 40 * DEG) < 1e-6 && Math.abs(now.az - was.az) < 1e-6, `${name}, let go: ${deg(now.roll)}, az ${deg(now.az - was.az)}`); });
    // (and pressed half-way: it is the drag that it was)
    const ends = [{}, key].map((more) => withFigure(['ooo'], {}, (F) => { const c = middleOf(F); F.say('pointerdown', 1, round(c, 0, 200), { pointerType: 'mouse' }); for (let i = 1; i <= 40; i++) { F.say('pointermove', 1, round(c, i * DEG, 200), { pointerType: 'mouse', ...(i > 20 ? more : {}) }); F.frame(); } F.wait(200); F.say('pointerup', 1, round(c, 40 * DEG, 200), { pointerType: 'mouse' }); rests(F); return held(F); }));
    assert.ok(ends[0] > 20 && Math.abs(ends[0] - ends[1]) < 1e-9, `${name}, pressed: ${ends}`);
  }
});

test('a second finger takes the figure from it, as it takes the Pattern; Alt with the key moves the whole of it, and a side button and Control turn nothing; and it goes about its middle where that stands, aside and nearer too', () => {
  for (const figure of [['ooo'], ['the patch']]) {
    const touch = { pointerType: 'touch', shiftKey: true };
    withFigure(figure, {}, (F) => { const c = middleOf(F), a = round(c, 0.2, 90), b = round(c, 0.2 + Math.PI, 90); turns(F, 50 * DEG, { pointerType: 'touch', c, from: 0.2 - 50 * DEG, r: 90, stay: 4 }); const was = F.zoom(), roll = eyeOf(F).roll; F.say('pointerdown', 2, b, touch); F.frame(); for (let i = 1; i <= 20; i++) { F.say('pointermove', 1, round(c, 0.2, 90 + 3 * i), touch); F.say('pointermove', 2, round(c, 0.2 + Math.PI, 90 + 3 * i), touch); F.frame(); } F.wait(200); F.say('pointerup', 1, a, touch); F.say('pointerup', 2, b, touch); rests(F); assert.ok(F.zoom() > 1.4 * was && Math.abs(wrapTurn(eyeOf(F).roll - roll)) < 4 * DEG, `${figure}: the two pinch it, ${F.zoom()} times, turned on by ${deg(eyeOf(F).roll - roll)}`); });
    // (at once, though the hand was fast: what it has still to go is not made. And the finger that is left when the other lifts drags it, as with no key)
    withFigure(figure, {}, (F) => { const c = middleOf(F), b = round(c, 2.5, 90); turns(F, 50 * DEG, { pointerType: 'touch', c, r: 90, stay: 0, frames: 10 }); F.say('pointerdown', 2, b, touch); const { roll } = eyeOf(F); for (let i = 0; i < 20; i++) F.frame(); assert.ok(Math.abs(wrapTurn(eyeOf(F).roll - roll)) < 1e-9, `${figure}: it turns on by ${deg(eyeOf(F).roll - roll)} under two that rest`); F.wait(200); F.say('pointerup', 2, b, touch); const q = eyeOf(F), a = round(c, 0.3 + 50 * DEG, 90); for (let i = 1; i <= 20; i++) { F.say('pointermove', 1, [a[0] + 4 * i, a[1]], touch); F.frame(); } assert.ok(Math.abs(wrapTurn(eyeOf(F).az - q.az)) > 20 * DEG, `${figure}: the one that is left turned it by ${deg(eyeOf(F).az - q.az)}`); });
    withFigure(figure, {}, (F) => { const c = middleOf(F), alt = { pointerType: 'mouse', altKey: true }; turns(F, 60 * DEG, { c, stay: 0, frames: 8 })(); F.say('pointerdown', 2, c, alt); const { roll } = eyeOf(F); for (let i = 1; i <= 20; i++) { F.say('pointermove', 2, [c[0] + 3 * i, c[1]], alt); F.frame(); } assert.ok(Math.abs(wrapTurn(eyeOf(F).roll - roll)) < 1e-9, `${figure}: under Alt it turns on by ${deg(eyeOf(F).roll - roll)}`); });
    withFigure(figure, {}, (F) => { const c = middleOf(F), was = eyeOf(F); turns(F, 40 * DEG, { key: { shiftKey: true, altKey: true }, c })(); rests(F); assert.ok(Math.abs(eyeOf(F).roll - was.roll) < 1e-9 && apart(middleOf(F), c) > 50, `${figure}, with Alt: turned by ${deg(eyeOf(F).roll - was.roll)}, and gone ${apart(middleOf(F), c)} px`); });
    for (const key of [{ shiftKey: true, ctrlKey: true }, { shiftKey: true, button: 2 }]) withFigure(figure, {}, (F) => { const roll = eyeOf(F).roll; turns(F, 40 * DEG, { key })(); rests(F); assert.ok(Math.abs(wrapTurn(eyeOf(F).roll - roll - 40 * DEG)) > 5 * DEG, `${figure}, ${JSON.stringify(key)}: turned by ${deg(eyeOf(F).roll - roll)}`); });
    withFigure(figure, {}, (F) => {
      const at = placesOn(F).on[2]; for (let i = 0; i < 20; i++) { F.say('wheel', 0, at, { deltaX: 0, deltaY: -3, deltaMode: 0, ctrlKey: true }); F.frame(); } rests(F);
      turns(F, 10 * DEG, { key: { altKey: true } })(); rests(F); const c = middleOf(F), was = eyeOf(F); assert.ok(F.zoom() > 1.6 && apart(c, [F.corner[0] + F.size[0] / 2, F.corner[1] + F.size[1] / 2]) > 20);
      turns(F, 47 * DEG, { c, r: 220 })(); rests(F); assert.ok(Math.abs(eyeOf(F).roll - was.roll - 47 * DEG) < 1e-6 && apart(middleOf(F), c) < 0.01, `${figure}, aside: turned by ${deg(eyeOf(F).roll - was.roll)}, and its middle went ${apart(middleOf(F), c)} px`);
    });
  }
});

test('a wheel with Shift, and two fingers that slide with it, turn the figure and the patch as they turn the Pattern: fifteen degrees a notch and a quarter turn in 260 px, about the place under the cursor; and as a finger has it they do nothing', () => {
  for (const figure of [['ooo'], ['the patch']]) for (const [name, events, due] of [['a mouse', Array(3).fill({ deltaX: 0, deltaY: 100, wheelDeltaY: -120 }), 45], ['a trackpad', Array(26).fill({ deltaX: 5, deltaY: 1, wheelDeltaX: -15, wheelDeltaY: -3 }), 45], ['a trackpad, up and down', Array(26).fill({ deltaX: 0, deltaY: -5, wheelDeltaY: 15 }), -45]]) withFigure(figure, {}, (F) => {
    const { on } = placesOn(F), at = on[Math.floor(on.length / 3)], p = F.under(at), was = eyeOf(F), s = `${figure}, ${name}`; let most = 0;
    for (const ev of events) { F.say('wheel', 0, at, { deltaMode: 0, shiftKey: true, ...ev }); F.frame(); most = Math.max(most, apart(F.shows(p), at)); } for (let i = 0; i < 60; i++) { F.frame(); most = Math.max(most, apart(F.shows(p), at)); }
    const now = eyeOf(F); assert.ok(Math.abs(wrapTurn(now.roll - was.roll) - due * DEG) < 1e-3 && Math.abs(wrapTurn(now.az - was.az)) < 1e-6 && Math.abs(now.el - was.el) < 1e-6, `${s}: turned by ${deg(wrapTurn(now.roll - was.roll))}`); assert.ok(most < 0.1, `${s}: the place under the cursor went ${most.toFixed(2)} px`);
    const q = eyeOf(F); F.wait(400); F.say('pointerdown', 1, at, { pointerType: 'touch' }); F.frame(); for (const ev of events) { F.say('wheel', 0, at, { deltaMode: 0, shiftKey: true, ...ev }); F.frame(); } assert.ok(Math.abs(eyeOf(F).roll - q.roll) < 1e-9, `${s}: under a finger`);
  });
});

/** Two fingers twist it by 60 degrees in twelve pictures and let go: the first of them, and the other at once, or so many pictures later. */
function flicks(F, c, later = 0, r = 90) {
  const on = (a) => [round(c, a, r), round(c, a + Math.PI, r)], touch = { pointerType: 'touch' }; on(0).forEach((p, i) => F.say('pointerdown', i + 1, p, touch)); F.frame();
  for (let k = 1; k <= 12; k++) { on(5 * k * DEG).forEach((p, i) => F.say('pointermove', i + 1, p, touch)); F.frame(); } const [a, b] = on(60 * DEG); F.say('pointerup', 1, a, touch); F.wait?.(8); for (let i = 0; i < later; i++) F.frame(); F.say('pointerup', 2, b, touch);
}
const goesHome = (F) => { if (F.S) F.S.resetView(); else { F.hand.stopSpin(true); F.hand.firstView(true); } };

test('a twist that is let go in a flick runs on, the patch as far as the closed figure, and one that stands part of the way open as a body; and all that ends such a run ends it: home, a press, Alt with a drag, the wheel. Until Sat 2 Jan 2027 the patch went home and turned on from there, by 150 degrees', () => {
  const ran = (F, act = null) => { const c = middleOf(F), home = turnNow(F); flicks(F, c); for (let i = 0; i < 4; i++) F.frame(); const was = turnNow(F); act?.(F, c); for (let i = 0; i < 300; i++) F.frame(); return { on: turned(was, turnNow(F)), home: turned(home, turnNow(F)) }; }, alt = { pointerType: 'mouse', altKey: true }, mouse = { pointerType: 'mouse' };
  const ends = { 'a press': (F, c) => { F.say('pointerdown', 3, c, mouse); F.frame(); F.say('pointerup', 3, c, mouse); }, 'Alt and a drag': (F, c) => { F.say('pointerdown', 3, c, alt); for (let i = 1; i <= 10; i++) { F.say('pointermove', 3, [c[0] + 4 * i, c[1]], alt); F.frame(); } F.say('pointerup', 3, [c[0] + 40, c[1]], alt); }, 'the wheel': (F, c) => { F.say('wheel', 0, [c[0] + 60, c[1]], { deltaX: 0, deltaY: -100, deltaMode: 0, wheelDeltaY: 120 }); } };
  const whole = [['ooo'], ['the patch']].map((figure) => withFigure(figure, {}, (F) => ran(F).on)); assert.ok(whole[0] > 60 && Math.abs(whole[0] - whole[1]) < 2, `they run on by ${whole}`);
  for (const figure of [['ooo'], ['the patch']]) {
    for (const [name, act] of Object.entries(ends)) withFigure(figure, {}, (F) => { const { on } = ran(F, act); assert.ok(on < 1e-6, `${figure}, ${name}: it turns on by ${on}`); });
    withFigure(figure, {}, (F) => { const { home } = ran(F, goesHome); assert.ok(home < 1e-6, `${figure}: put home it ends ${home} degrees off`); });
    // (and as the hand has it still, or a wheel: home all the same, and a hand that goes on turns it from there)
    withFigure(figure, {}, (F) => { const home = turnNow(F), at = placesOn(F).on[4]; for (let i = 0; i < 3; i++) F.say('wheel', 0, at, { deltaX: 0, deltaY: 100, deltaMode: 0, wheelDeltaY: -120, shiftKey: true }); F.frame(); goesHome(F); for (let i = 0; i < 60; i++) F.frame(); assert.ok(turned(home, turnNow(F)) < 1e-6, `${figure}, after a wheel with Shift: ${turned(home, turnNow(F))} degrees off`); });
    withFigure(figure, {}, (F) => { const was = eyeOf(F), c = middleOf(F); turns(F, 50 * DEG, { c, stay: 0 }); goesHome(F); assert.ok(Math.abs(wrapTurn(eyeOf(F).roll)) < 1e-6); for (let i = 1; i <= 40; i++) { F.say('pointermove', 1, round(c, 0.3 + (50 + i) * DEG, 180), { pointerType: 'mouse', shiftKey: true }); F.frame(); } for (let i = 0; i < 20; i++) F.frame(); const now = eyeOf(F); assert.ok(Math.abs(wrapTurn(now.roll - 39.5 * DEG)) < 0.6 * DEG && Math.abs(wrapTurn(now.az - was.az)) < 1e-6, `${figure}: under the hand that goes on ${deg(now.roll)}, az ${deg(now.az - was.az)}`); });
    // (one finger that stays down has it: nothing runs as that lifts, and nothing is left for what comes next)
    withFigure(figure, {}, (F) => { flicks(F, middleOf(F), 12); const was = turnNow(F); for (let i = 0; i < 30; i++) F.frame(); ends['Alt and a drag'](F, middleOf(F)); for (let i = 0; i < 60; i++) F.frame(); assert.ok(turned(was, turnNow(F)) < 0.1, `${figure}, one finger later than the other: it turns on by ${turned(was, turnNow(F))}`); });
    // (a wheel that zooms it straight after one that turns it takes nothing from that)
    withFigure(figure, {}, (F) => { const at = placesOn(F).on[4], was = eyeOf(F).roll, z = F.zoom(); for (let i = 0; i < 3; i++) { F.say('wheel', 0, at, { deltaX: 0, deltaY: 100, deltaMode: 0, wheelDeltaY: -120, shiftKey: true }); F.frame(); } F.say('wheel', 0, at, { deltaX: 0, deltaY: -100, deltaMode: 0, wheelDeltaY: 120 }); for (let i = 0; i < 60; i++) F.frame(); assert.ok(Math.abs(wrapTurn(eyeOf(F).roll - was) - 45 * DEG) < 1e-3 && Math.abs(Math.log(F.zoom() / z) - 0.14) < 1e-3, `${figure}: three notches with Shift and one without turn it by ${deg(eyeOf(F).roll - was)}, ${F.zoom() / z} times as large`); });
    // (a click that slips by five px is none)
    withFigure(figure, {}, (F) => { const c = middleOf(F), was = turnNow(F); F.say('pointerdown', 1, c, mouse); F.wait(8); F.say('pointermove', 1, [c[0] + 3, c[1]], mouse); F.wait(8); F.say('pointermove', 1, [c[0] + 5, c[1]], mouse); F.say('pointerup', 1, [c[0] + 5, c[1]], mouse); for (let i = 0; i < 120; i++) F.frame(); assert.ok(turned(was, turnNow(F)) < 1e-9, `${figure}: a click that slips turns it by ${turned(was, turnNow(F))}`); });
  }
  for (const [sig, t] of [['oo', 0.5], ['*632', 0.3]]) { const S = opening(sig, t), { mid } = seen(S); flicks(S, mid); const was = seen(S); let on = 0, last = was, off = 0; for (let i = 0; i < 240; i++) { S.frame(); const now = seen(S), one = turnOf(last, now); on += one.by; off = Math.max(off, one.off); last = now; } assert.ok(Math.abs(on / DEG - withFigure(['ooo'], { size: [1200, 800] }, (F) => { flicks(F, middleOf(F)); const q = turnNow(F); for (let i = 0; i < 240; i++) F.frame(); return turned(q, turnNow(F)); })) < 1 && off < 0.05, `${sig} at ${t}: it runs on by ${deg(on)}, ${off.toFixed(2)} px out of shape`); }
});

test('a mouse\'s wheel brings the patch of Zip it up nearer, as much as it does the closed figure, with no key and as smoothly; and two fingers that slide turn both', () => {
  const ends = [['ooo'], ['the patch']].map((figure) => withFigure(figure, {}, (F) => {
    const at = placesOn(F).on[5], zs = [F.zoom()]; for (let k = 0; k < 4; k++) { F.say('wheel', 0, at, { deltaX: 0, deltaY: -100, deltaMode: 0, wheelDeltaY: 120 }); for (let i = 0; i < 6; i++) { F.frame(); zs.push(F.zoom()); } } rests(F);
    assert.ok(Math.max(...zs.map((z, i) => Math.log(z / (zs[i - 1] ?? z)))) < 0.075, `${figure}: ${Math.max(...zs.map((z, i) => Math.log(z / (zs[i - 1] ?? z)))).toFixed(3)} in one picture`);
    const q = eyeOf(F), z = F.zoom(); F.wait(400); for (let i = 0; i < 10; i++) { F.say('wheel', 0, at, { deltaX: 6, deltaY: 2, deltaMode: 0, wheelDeltaX: -18, wheelDeltaY: -6 }); F.frame(); } for (let i = 0; i < 30; i++) F.frame(); assert.ok(Math.abs(eyeOf(F).az - q.az) > 5 * DEG && Math.abs(F.zoom() - z) < 1e-9, `${figure}: two fingers turned it by ${deg(eyeOf(F).az - q.az)}`);
    return Math.log(z);
  }));
  assert.ok(Math.abs(ends[0] - 4 * 0.14) < 1e-3 && Math.abs(ends[0] - ends[1]) < 1e-3, `${ends}`);
});

test('a hand that goes by close beside the middle, or through it, turns the figure no faster than on a circle of 48 px round that, or of a small one on a sixth of its radius: what it takes hold of beyond that stays under it', () => {
  for (const figure of [['ooo'], ['the patch']]) withFigure(figure, { size: [334, 328] }, (F) => { turns(F, 47 * DEG, { r: 30 })(); rests(F); assert.ok(Math.abs(eyeOf(F).roll - 47 * DEG) < 1e-6, `${figure}, small: ${deg(eyeOf(F).roll)}`); });
  for (const figure of [['ooo'], ['*642'], ['the patch']]) for (const px of [6, 12, 24]) for (const past of [0, 3, 9, 20, 40]) withFigure(figure, {}, (F) => {
    const [x, y] = middleOf(F), more = { pointerType: 'mouse', shiftKey: true }; let was = eyeOf(F).roll, most = 0; F.say('pointerdown', 1, [x - 200, y - past], more); F.frame();
    for (let u = -200; u <= 200; u += px) { F.say('pointermove', 1, [x + u, y - past], more); F.frame(); const now = eyeOf(F).roll; most = Math.max(most, Math.abs(wrapTurn(now - was))); was = now; }
    assert.ok(most <= 1.15 * (px / 48) + 2 * DEG, `${figure}, ${px} px a picture, ${past} px beside the middle: ${deg(most)} degrees in one, where the circle would go ${deg(px / 48)}`);
  });
});

// ---- a figure that Unfold holds part of the way open
/** Where the places of the sheet stand in the pane as it is on its way, px from its left top corner, by the page's own camera and frame: some of its mesh. */
function seen(S) {
  const [W, H] = S.pane.size, { told, parts: { stage } } = S, { q, target, radius, zoom, fov, margin, openAspect, shiftX } = stage.camera(), ft = 1 / Math.tan(fov / 2), far = (radius * Math.max(1, 1 / openAspect) * margin) / Math.sin(fov / 2) / zoom, { r, u, e } = axesOf(q), near = 0.05, back = far + 10 * radius;
  const P = [(ft * H) / W, 0, 0, 0, 0, ft, 0, 0, -shiftX, 0, (back + near) / (near - back), -1, 0, 0, (2 * back * near) / (near - back), 0], eye = target.map((v, i) => v + e[i] * far), off = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]), V = [r[0], u[0], e[0], 0, r[1], u[1], e[1], 0, r[2], u[2], e[2], 0, off(r), off(u), off(e), 1], VP = new Float64Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) VP[4 * i + j] += P[4 * k + j] * V[4 * i + k];
  const f = printFrame({ ...told, eye: null }, W, H, W), M = printedHullCamera(f, { q, rolled: stage.view.rolled, r, u, e, tg: target, dist: far, P, VP }, { r: [], u: [], e: [], VP: new Float64Array(16) }).VP, { pos } = told.shape.mesh.at(told.t), at = [];
  for (let i = 0; i < pos.length; i += 3 * Math.max(1, Math.floor(pos.length / 300))) { const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]], w = M[3] * x + M[7] * y + M[11] * z + M[15]; at.push([(0.5 + (0.5 * (M[0] * x + M[4] * y + M[8] * z + M[12])) / w) * W, (0.5 - (0.5 * (M[1] * x + M[5] * y + M[9] * z + M[13])) / w) * H]); }
  return { at, mid: [S.pane.corner[0] + (W * (1 + f.shift[0])) / 2, S.pane.corner[1] + (H * (1 - f.shift[1])) / 2] };
}
/** By how much the picture `is` is the picture `was`, turned, radians anticlockwise; and how far any place of it is beside that, px. */
function turnOf({ at: was }, { at: is }) {
  const n = was.length, mid = (all) => all.reduce(([x, y], [u, v]) => [x + u / n, y + v / n], [0, 0]), a = mid(was), b = mid(is); let s = 0, c = 0, off = 0;
  was.forEach((p, i) => { const [u, v, x, y] = [p[0] - a[0], a[1] - p[1], is[i][0] - b[0], b[1] - is[i][1]]; c += u * x + v * y; s += u * y - v * x; });
  const g = Math.atan2(s, c); was.forEach((p, i) => { const [u, v, x, y] = [p[0] - a[0], a[1] - p[1], is[i][0] - b[0], b[1] - is[i][1]]; off = Math.max(off, Math.hypot(x - u * Math.cos(g) + v * Math.sin(g), y - u * Math.sin(g) - v * Math.cos(g))); });
  return { by: g, off };
}
/** A surface that stands `t` shut, under the stage's own hand: frame() draws the page and the stage. */
function opening(sig, t, more) {
  const S = openSheet(sig, { t, ...more }), { stage } = S.parts; stage.veil(true); stage.render(clock.now);
  return Object.assign(S, { frame() { S.wake(); S.frames(); stage.render(clock.now, { draw: true, stepSec: 1 / 60 }); }, goes(to, n = 1) { const from = S.told.t; for (let i = 1; i <= n; i++) { S.way(from + ((to - from) * i) / n, 0); S.frame(); } } });
}
/** One that opens of each kind: with handles, a pillow, crosscaps, plates, a ball, a strip, the donut and the cylinder, a cusp. */
const OPENS = ['oo', '3333', 'xx', '*632', '332', '*532', '22i', 'o', '**', '23i'];

test('part of the way open the figure goes round with the hand all the same, as a body, at every place of the way and however often round: two fingers and a hand with Shift had 3 degrees for 5 half-way, and the picture leapt by 137 past half a turn', () => {
  const said = [];
  for (const sig of OPENS) for (const t of [0.97, 0.7, 0.5, 0.3, 0.12, 0.02]) {
    const S = opening(sig, t), { mid } = seen(S), more = { pointerType: 'mouse', shiftKey: true }; let was = seen(S), all = 0, leap = 0, off = 0;
    const step = () => { S.frame(); const now = seen(S), one = turnOf(was, now); all += one.by; leap = Math.max(leap, Math.abs(one.by)); off = Math.max(off, one.off); was = now; };
    let far = 0, by = 0; const goes = (to) => { const n = Math.round((to - by) / (4 * DEG)); for (let i = 1; i <= n; i++) { S.say('pointermove', 1, round(mid, 0.3 + by + ((to - by) * i) / n, 240), more); step(); } by = to; for (let i = 0; i < 40; i++) step(); return Math.abs(all - by); };
    // (at the one end or at the other it is clear of a place of rest)
    S.say('pointerdown', 1, round(mid, 0.3, 240), more); step(); far = Math.min(goes(400 * DEG), goes(420 * DEG));
    // (and where it sets out from such a place again it comes after the hand, as on the Pattern)
    if (!(far < 0.01 * DEG && leap < 7 * DEG && off < 0.05)) said.push(`${sig} at ${t}: ${deg(far)} beside the hand, ${deg(leap)} in one picture, ${off.toFixed(2)} px out of shape`);
    S.say('pointerup', 1, round(mid, 0.3 + by, 240), more);
  }
  assert.deepEqual(said, []);
});

test('there it rests as its tile will lie, whose lines are level and upright then, from wherever the eye sees it; and until it has begun to turn to the eye as the closed one does. It rested where no hand had turned it, and quarters from there: the line between the two halves of oo 58 degrees from level half-way, until Sat 2 Jan 2027', () => {
  // (as the page sees that by all of its places; the more of them lie aside from one another as on the tile, the nearer to flat it is. A strip that was a cylinder is never like its tile there)
  const EYES = [HIS, { ...HOME_EYE, roll: 0 }, { az: 1.1, el: 0.3, roll: 0.4 }], more = { pointerType: 'mouse', shiftKey: true };
  for (const [i, sig] of ['oo', 'ooo', '3333', 'xx', '*632', '632', '***', '332', '22i', 'o', '23i'].entries()) for (const [t, near] of [[0.5, 7.5], [0.3, 2]]) for (const view of i ? [EYES[(i + (t < 0.4)) % 3]] : EYES) {
    const flat = opening(sig, 0.0005), lies = seen(flat), S = opening(sig, t), { stage } = S.parts; stage.view = { ...view, zoom: 1 }; S.frame(); const { mid } = seen(S), now = () => stage.view.rolled ?? 0; let a = 0.3, stood = 0, last = NaN;
    // (the hand goes round by degrees until the picture stays while it goes on)
    S.say('pointerdown', 1, round(mid, a, 240), more); S.frame(); for (let n = 0; n < 200 && stood < 3; n++) { a += 0.6 * DEG; S.say('pointermove', 1, round(mid, a, 240), more); S.frame(); stood = Math.abs(wrapTurn(now() - last)) < 1e-4 ? stood + 1 : 0; last = now(); } for (let k = 0; k < 30; k++) S.frame();
    const by = quarters(turnOf(lies, seen(S)).by); assert.ok(stood === 3 && by < near * DEG, `${sig} at ${t}, the eye at ${deg(view.az)}, ${deg(view.el)}, ${deg(view.roll)}: it rests ${deg(by)} degrees from how its tile lies`); S.say('pointerup', 1, round(mid, a, 240), more);
  }
  for (const sig of ['632', 'oo', '332']) { const S = opening(sig, 0.9), { stage } = S.parts; stage.view = { ...HOME_EYE, roll: 0, zoom: 1 }; S.frame(); goesBy(S, seen(S).mid, [30 * DEG, -31.4 * DEG], 240); assert.ok(Math.abs(azElRollOf(stage.q).roll) < 1e-6, `${sig}, hardly open: it rests at ${deg(azElRollOf(stage.q).roll)}`); }
});

test('there two fingers that twist, and a wheel with Shift, turn it as far as they go', () => {
  for (const sig of ['oo', '*632', 'xx']) for (const t of [0.7, 0.3]) {
    const S = opening(sig, t), { mid } = seen(S);
    const was = seen(S); for (let i = 0; i < 3; i++) { S.say('wheel', 0, mid, { deltaX: 0, deltaY: -100, deltaMode: 0, wheelDeltaY: 120, shiftKey: true }); S.frame(); } for (let i = 0; i < 60; i++) S.frame(); assert.ok(Math.abs(turnOf(was, seen(S)).by + 45 * DEG) < 0.01 * DEG, `${sig} at ${t}: three notches, ${deg(turnOf(was, seen(S)).by)}`);
    const two = (a) => [round(mid, a, 90), round(mid, a + Math.PI, 90)], is = seen(S), touch = { pointerType: 'touch' }; two(0).forEach((p, i) => S.say('pointerdown', i + 1, p, touch)); S.frame(); for (let k = 1; k <= 40; k++) { two((60 * DEG * k) / 40).forEach((p, i) => S.say('pointermove', i + 1, p, touch)); S.frame(); } for (let i = 0; i < 40; i++) S.frame();
    // (their first seven degrees are none: two that pinch turn a little without meaning to)
    const went = turnOf(is, seen(S)).by; assert.ok(went > 50 * DEG && went < 54 * DEG, `${sig} at ${t}: two fingers by 60 degrees, ${deg(went)}`);
  }
});

test('a figure that is turned there and goes on its way: as it comes to lie flat it turns back, evenly, and lies as its tile lies; nearly there and back it is the same again, and from flat it folds up as it would have stood; and shut it stands as the hand left it', () => {
  for (const sig of OPENS) {
    const plain = opening(sig, 0.4), S = opening(sig, 0.4), { stage } = S.parts, eye = stage.q, { mid } = seen(S), notches = (n) => { for (let i = 0; i < n; i++) { S.say('wheel', 0, mid, { deltaX: 0, deltaY: 100, deltaMode: 0, wheelDeltaY: -120, shiftKey: true }); S.frame(); } for (let i = 0; i < 60; i++) S.frame(); };
    notches(9); const left = (t) => { plain.goes(t); return wrapTurn(turnOf(seen(plain), seen(S)).by); }; assert.ok(Math.abs(left(0.4) - 135 * DEG) < 1e-3, `${sig}: turned by ${deg(left(0.4))}`);
    const way = []; for (const t of [0.35, 0.3, 0.25, 0.2, 0.15, 0.1, 0.05, 0.01]) { S.goes(t); way.push(left(t)); } assert.ok(way.every((v, i) => v <= (i ? way[i - 1] : 136 * DEG) + 1e-6 && v > -1e-6) && way.at(-1) < 0.5 * DEG, `${sig}: on its way to lie flat ${way.map((v) => (v / DEG).toFixed(0)).join(' ')}`);
    for (const t of [0.1, 0.2, 0.3, 0.4]) S.goes(t); assert.ok(Math.abs(left(0.4) - 135 * DEG) < 1e-3, `${sig}: and back it is ${deg(left(0.4))}`);
    // (flat it lies as it would, and the eye has nothing of it; and from there it folds up as it stood before)
    S.goes(0); plain.goes(0); assert.ok(turned(eye, stage.q) < 1e-6 && !stage.view.rolled, `${sig}: flat, the eye is ${turned(eye, stage.q)} degrees off`); S.goes(0.4); assert.ok(Math.abs(left(0.4)) < 1e-6);
    // (and shut)
    notches(7); S.goes(0.99, 12); const { roll } = azElRollOf(stage.q), was = azElRollOf(eye).roll; assert.ok(Math.abs(wrapTurn(roll - was - 105 * DEG)) < 1e-3, `${sig}: nearly shut the eye has ${deg(roll - was)}`); S.goes(1); assert.ok(Math.abs(wrapTurn(azElRollOf(stage.q).roll - roll)) < 1e-9 && !stage.view.rolled, `${sig}: and shut`);
  }
});

test('while Unfold goes on by itself under the hand, from nearly shut to flat and back, the figure leaps nowhere, and it lies flat as it would', () => {
  for (const sig of ['oo', '*632', '332', 'o']) {
    const S = opening(sig, 0.95), plain = opening(sig, 0.95), { mid } = seen(S), more = { pointerType: 'mouse', shiftKey: true }; let a = 0.3, leap = 0, was = seen(S), stood = seen(plain); S.say('pointerdown', 1, round(mid, a, 240), more); S.frame();
    /** The next picture: the hand 2.4 degrees on, and the slider at t. How far has the figure gone beside one that no hand turns? */
    const on = (t) => { a += 2.4 * DEG; S.say('pointermove', 1, round(mid, a, 240), more); S.goes(t); plain.goes(t); const now = seen(S), stands = seen(plain); if (t > 0) leap = Math.max(leap, Math.abs(wrapTurn(turnOf(was, now).by - turnOf(stood, stands).by))); was = now; stood = stands; };
    for (let i = 89; i >= 0; i--) on((0.95 * i) / 90); assert.ok(Math.abs(turnOf(seen(plain), seen(S)).by) < 1e-6, `${sig}: flat it lies ${deg(turnOf(seen(plain), seen(S)).by)} degrees beside that`);
    for (let i = 0; i < 20; i++) S.frame(); S.goes(0.001); plain.goes(0.001); was = seen(S); stood = seen(plain); for (let i = 1; i <= 90; i++) on((0.95 * i) / 90);
    // (near the flat tile what the hand has given it goes, and the hand goes on: the two together)
    assert.ok(leap < 4.5 * DEG, `${sig}: ${deg(leap)} degrees in one picture`);
  }
});

test('a stroke that begins on one side of the flat tile and ends on the other leaps nowhere: the Pattern\'s hand has it while that lies flat, and the figure\'s as it stands', () => {
  for (const sig of ['oo', '3333', '*632']) {
    const S = opening(sig, 0.3, { picks: true }), { stage, disc: { turnHand } } = S.parts, { mid } = seen(S), more = { pointerType: 'mouse', shiftKey: true }; let a = 0.3, was = seen(S), leap = 0;
    const goes = (by, n) => { for (let i = 1; i <= n; i++) { S.say('pointermove', 1, round(mid, a + (by * i) / n, 240), more); S.frame(); if (S.told.t > 0) { const now = seen(S); leap = Math.max(leap, Math.abs(turnOf(was, now).by)); was = now; } } a += by; };
    S.say('pointerdown', 1, round(mid, a, 240), more); S.frame(); goes(50 * DEG, 40); assert.ok(leap < 2.2 * DEG && Math.abs(stage.view.rolled - 50 * DEG) < 2 * DEG, `${sig}: the figure, ${deg(stage.view.rolled ?? 0)}`);
    // (the thumb takes it to the flat tile under the hand, which goes on there)
    S.goes(0, 24); S.frame(); const view = S.m.st.view.slice(); goes(40 * DEG, 40); for (let i = 0; i < 40; i++) S.frame();
    const went = turnHand(); assert.ok(went?.held && Math.abs(went.turned) > 25 * DEG && Math.abs(went.turned) < 50 * DEG && S.m.st.view.some((v, i) => Math.abs(v - view[i]) > 0.05), `${sig}: the tile went ${went && deg(went.turned)}`);
    // (and back up: the picture goes home first, and then it is the figure that the hand has, from where it is)
    S.goes(0.02); for (let i = 0; i < 80; i++) S.frame(); S.goes(0.3, 20); for (let i = 0; i < 30; i++) S.frame(); was = seen(S); leap = 0; goes(30 * DEG, 30); for (let i = 0; i < 30; i++) S.frame(); assert.ok(leap < 2.2 * DEG && Math.abs(wrapTurn(stage.view.rolled ?? 0) - 30 * DEG) < 3.1 * DEG, `${sig}: and the figure again ${deg(stage.view.rolled ?? 0)}, ${deg(leap)} in a picture`);
    S.say('pointerup', 1, round(mid, a, 240), more);
  }
});

test('a link has it: how far the figure is turned, and how much of that a hand has given one that stands part of the way open', () => {
  const m = makeModel('2222'), eye0 = { az: -0.32, el: 0.2, zoom: 1, roll: 0 }, state = { m, viewOf: () => ({ orders: m.st.orders, pieces: [], cuts: [] }), L: null, fresh: { key: '', v: '', g: '' }, chartKind: 'plane', activeEuclidChart: 'plane', opensIn: () => 'plane', print: { kind: 'jets', theta: [] }, sel: [], mainTab: 'surface', defaultTabOf: () => 'pattern', decomposing: false, eye0, patZoom: 1, viewOffset: [0, 0] };
  const words = (view) => fullAddress({ ...state, stageView: { ...eye0, ...view } }), read = (text) => lookOf('#' + text, m, { prints: ['jets'], eye0, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' }).eye;
  assert.match(words({ roll: 1.0123 }), /&eye=-0.32_0.2_1_1.012(&|$)/); const { rolled: none, ...eye } = read(words({ roll: 1.0123 })); assert.equal(none, undefined); assert.equal(eye.roll, 1.012);
  const open = words({ roll: -2.5, rolled: 1.5 }); assert.match(open, /&eye=-0.32_0.2_1_-2.5_1.5(&|$)/); assert.deepEqual([read(open).roll, read(open).rolled], [-2.5, 1.5]);
  // (turned once round there, and the eye as it was)
  assert.match(words({ roll: 0, rolled: -0.7 }), /&eye=-0.32_0.2_1_0_-0.7(&|$)/); for (const bad of ['k=2222&eye=1_2', 'k=2222&eye=1_0_1_1_x', 'k=2222&eye=1_0_1_1_1_1']) assert.equal(read(bad).az, eye0.az, bad);
  // (a figure that a hand has turned there is not at home, and the address says so, though the eye stands there; and another surface in its place has nothing of it)
  { const S = opening('oo', 0.35), { stage } = S.parts; stage.view = { ...stage.home, rolled: -0.7 }; S.frame(); assert.ok(stage.view.rolled === -0.7 && !stage.isHome()); stage.another(); assert.ok(!stage.view.rolled && stage.isHome()); }
  // (and the stage stands so: the same picture on the page that it opens)
  for (const sig of ['oo', '*632']) {
    const S = opening(sig, 0.35), { mid } = seen(S), more = { pointerType: 'mouse', shiftKey: true }; S.parts.stage.view = { az: 0.06, el: 0.56, zoom: 1, roll: 1 }; S.frame(); S.say('pointerdown', 1, round(mid, 0.3, 240), more); for (let i = 1; i <= 60; i++) { S.say('pointermove', 1, round(mid, 0.3 + (200 * DEG * i) / 60, 240), more); S.frame(); } for (let i = 0; i < 30; i++) S.frame();
    const T = opening(sig, 1); T.parts.stage.view = { ...S.parts.stage.view }; T.frame(); T.goes(0.35); const { by, off } = turnOf(seen(S), seen(T)); assert.ok(Math.abs(by) < 1e-6 && off < 0.01, `${sig}: the link's picture is ${deg(by)} degrees and ${off.toFixed(2)} px off`);
  }
});
