// A ball that Unfold has laid open turns under a hand as the globe of the Pattern does: from every place, by as much, and all the way round (src/open-wall.js: it has no wall).
//
// His note of Sun 27 Dec 2026, 20:31, of ∗332 half open: "navigation seems stuck sometimes. Like, if I'm rotating up, I'm not able to do it from all orientations, so navigation seems to be different than navigation in the regular ball view of
// the pattern." In the forty seconds before it he had swiped seventeen times on his trackpad, and a wall that kept what is open near the middle of the pane had held ten of the swipes. The class: the fourteen families of balls, from the flat
// tile to the last copies, and every hand there is. So the Pattern's own globe stands beside the open ball here, as large, at the same place of its pane, with the same places in sight; and each hand goes over both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clock, drag, notches, openSheet, pinchOf, showsAs, stopsOn, twoFingers } from './_open-hand-helpers.js';
import { I3, PLANES, mul } from '../src/three-planes.js';
import { handOf, handToken } from '../src/open-hand.js';
import { quatToMat3 } from '../src/sphere.js';
import { createPrintPass } from '../src/gl3-printed.js';
import { isInSight } from '../src/open-wall.js';

const { inv } = PLANES[-1], DEG = Math.PI / 180;
/** The fourteen, each by one of its own; and the places of the way: the tile alone, his two, and a little before the end. */
const FAMILIES = ['332', '*332', '3*2', '432', '*432', '532', '*532', '33', '*44', '3*', '3x', '223', '*223', '2*3'], PLACES = { 0.5: 0, 0.61: 0.22, 0.85: 0.7, 0.97: 0.94 };
/** So much of his laptop's window the ball had, CSS px, beside the panel; and where his pointer was. */
const PANE = { size: [1357, 908], corner: [0, 0] }, POINTER = [0.416 * 1717, 0.617 * 908];
/** By how much two turns differ, degrees. */
const apart = (A, B = I3) => (2 / DEG) * Math.asin(Math.min(1, Math.hypot(...A.map((v, i) => v - B[i])) / Math.sqrt(8)));
const unit = (q) => { const l = Math.hypot(...q); return q.map((v) => v / l); }, about = (axis, a) => quatToMat3([...unit(axis).map((v) => Math.sin(a / 2) * v), Math.cos(a / 2)]);
/** Where the ball stood after five of his swipes, as its address says it (`hand=`); and by lot as many more as are asked for. */
const HIS = [[0.6083429, -0.6272754, -0.4700638, 0.1244369], [-0.6374372, 0.6597193, 0.3577822, 0.1744596], [-0.7984342, 0.4518292, 0.2328345, 0.3227092], [-0.8237718, 0.4219909, 0.3779572, 0.0217254], [-0.5931047, 0.4553559, -0.1840388, 0.6379715]].map((q) => quatToMat3(unit(q)));
let seed = 27; const lot = () => (seed = (seed * 48271) % 2147483647) / 2147483647, bell = () => Math.sqrt(-2 * Math.log(lot())) * Math.cos(2 * Math.PI * lot()), byLot = (n) => Array.from({ length: n }, () => quatToMat3(unit([bell(), bell(), bell(), bell()])));

/** The ball at that place of the way, turned so by a hand. */
function ballAt(sig, tile, turned) {
  const S = openSheet(sig, { tile, picks: true, ...PANE });
  if (turned) { S.parts.openHand.put({ by: turned }); S.frames(4); }
  return S;
}
/** How the hand has turned it. */
const byOf = (S) => S.print.hand?.by.slice() ?? I3;
/** And the Pattern's globe at the end of Unfold, as large and at the same place, with the same places of the pattern in sight. */
const globes = new Map();
function globeAs(S, sig) {
  if (!globes.has(sig)) { const P = ballAt(sig, 0.7); P.toEnd(); P.frames(40); globes.set(sig, P); }
  const P = showsAs(globes.get(sig), S), { x, y, r } = S.parts.stage.sheetSeen(), G = P.disc.sphereGeom();
  assert.ok(Math.abs(G.Rpx - r) < 1e-6 && Math.hypot(G.cx - x, G.cy - y) < 1e-6, `${sig}: the globe of ${G.Rpx} px at ${G.cx}, ${G.cy} is not as the ball is, ${r} px at ${x}, ${y}`);
  return P;
}
/** The hand goes over both. -> { off: how far the two turns are apart, degrees, turned: how far the globe went, aside: how far the middles of the two lie apart then, px, larger: how many times as large the ball is, more: does either go on } */
function both(S, P, hand) {
  const was = byOf(S), had = P.m.st.view.slice();
  for (const Q of [S, P]) { Q.disc.stop(); clock.now += 400; hand(Q); }
  const T = mul(byOf(S), inv(was)), O = mul(P.m.st.view, inv(had)), { x, y, r } = S.parts.stage.sheetSeen(), G = P.disc.sphereGeom();
  return { off: apart(T, O), turned: apart(O), aside: Math.hypot(G.cx - x, G.cy - y), larger: r / G.Rpx, more: S.disc.moving() || P.disc.moving() };
}

const at = (dx, dy) => [679 + dx, 454 + dy], MOUSE = { pointerType: 'mouse' }, stroke = (to, more) => (S) => { drag(S, at(-60, 70), at(-60 + to[0], 70 + to[1]), { moves: 9, stay: 0, ...more })(); S.frames(220); }, slide = (dx, dy, more = {}, from = POINTER) => (S) => { for (let i = 0; i < 24; i++) { S.say('wheel', 0, from, { deltaX: dx, deltaY: dy, deltaMode: 0, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy, ...more }); S.frames(); } S.frames(70); };
/** Every hand there is on a picture that can be turned, each by the events that a browser sends. (`keeps`: it turns nothing: it brings the ball nearer about its middle, or takes the whole of it along) */
const HANDS = {
  'a slide up on the trackpad': slide(0, 14), 'a slide down': slide(0, -14), 'a slide to the left': slide(14, 0), 'a slide to the right': slide(-14, 0), 'a slide aslant, by the rim': slide(9, 11, {}, at(330, -170)), 'a slide with Shift': slide(11, 0, { shiftKey: true }),
  'a flick of a finger': stroke([40, -190]), 'a flick of a mouse': stroke([-170, -110], MOUSE), 'a flick of a pencil': stroke([150, 90], { pointerType: 'pen' }), 'a mouse from beside the ball': (S) => { drag(S, at(-560, 60), at(-240, -80), { moves: 12, stay: 0, ...MOUSE })(); S.frames(220); },
  'a mouse that comes to rest': (S) => { drag(S, at(120, 40), at(-90, -160), { moves: 14, stay: 20, ...MOUSE })(); S.frames(30); },
  'a mouse with Shift': (S) => { const on = (a) => at(210 * Math.cos(a), -210 * Math.sin(a)); S.say('pointerdown', 1, on(0.2), { ...MOUSE, shiftKey: true }); S.frames(); for (let i = 1; i <= 24; i++) { S.say('pointermove', 1, on(0.2 + 0.055 * i), { ...MOUSE, shiftKey: true }); S.frames(); } S.frames(40); S.say('pointerup', 1, on(1.52), { ...MOUSE, shiftKey: true }); S.frames(40); },
  'two fingers that slide, turn and part': (S) => { twoFingers(S, [at(-110, 30), at(90, -20)], [at(-120, -90), at(150, -110)], { moves: 16, stay: 0 })(); S.frames(220); },
  'two fingers on Safari’s trackpad': (S) => { const xy = at(-70, 60); S.say('gesturestart', 0, xy, { scale: 1, rotation: 0 }); S.frames(); for (let k = 1; k <= 10; k++) pinchOf(S, 'gesturechange', k, xy); S.say('gestureend', 0, xy, { scale: 1.2, rotation: 30 }); S.frames(220); },
  'a notch of a mouse’s wheel': Object.assign((S) => notches(S, 2, at(130, -90)), { keeps: true }), 'a slide with Control': Object.assign(slide(0, -6, { ctrlKey: true }), { zooms: true }), 'a slide with Alt': Object.assign(slide(0, 5, { altKey: true }), { zooms: true }),
  'the key +': Object.assign((S) => { S.parts.openHand.zoomBy(Math.log(1.2)); S.frames(60); }, { keeps: true }),
  'a mouse with Alt': Object.assign((S) => { drag(S, at(30, 20), at(90, -40), { moves: 9, stay: 20, ...MOUSE, altKey: true })(); S.frames(40); }, { keeps: true }),
};

test('under every hand his half-open ball turns as the Pattern’s globe does, from his five orientations and fifteen others, and after it neither goes on', () => {
  const turns = [...HIS, ...byLot(15)];
  for (const [i, turned] of turns.entries()) for (const [name, hand] of Object.entries(HANDS)) {
    // (his own five have every hand, and each of the others every third)
    if (i >= HIS.length && (Object.keys(HANDS).indexOf(name) + i) % 3) continue;
    const S = ballAt('*332', i % 2 ? 0.22 : 0.7, turned), P = globeAs(S, '*332'), { off, turned: went, aside, larger, more } = both(S, P, hand), says = `${name}, from orientation ${i}`;
    assert.ok(off < 0.01, `${says}: the globe goes ${went.toFixed(1)} degrees, and the ball ${off.toFixed(2)} beside that`);
    assert.ok(aside < 0.01 && Math.abs(larger - 1) < 1e-6, `${says}: the ball is ${larger.toFixed(4)} times as large as the globe then, and stands ${aside.toFixed(2)} px beside it`);
    assert.ok(!more, `${says}: it does not come to rest`);
    assert.ok(hand.keeps ? went < 0.01 : hand.zooms || went > 15, `${says}: the globe goes ${went.toFixed(1)} degrees`);
  }
});

test('and so does each of the fourteen families of balls, from the flat tile to the last copies: no motion of a ball is held back, and nothing is brought in by itself', () => {
  const names = ['a slide up on the trackpad', 'a slide to the right', 'a flick of a finger', 'a flick of a mouse', 'a slide down', 'a slide to the left', 'two fingers that slide, turn and part', 'a mouse with Shift'];
  let n = 0;
  for (const sig of FAMILIES) for (const [unf, tile] of Object.entries(PLACES)) for (const turned of byLot(2)) {
    const name = names[n++ % names.length], S = ballAt(sig, tile, turned), P = globeAs(S, sig), { off, turned: went, more } = both(S, P, HANDS[name]), says = `${sig} at ${unf}, ${name}`;
    assert.ok(off < 0.01 && went > 8, `${says}: the globe goes ${went.toFixed(1)} degrees, and the ball ${off.toFixed(2)} beside that`);
    assert.ok(!more && S.parts.openHand.walls === 0, `${says}: it goes on, or was held`);
    const stood = byOf(S); S.frames(40); assert.ok(apart(byOf(S), stood) < 1e-9, `${says}: let go of it goes ${apart(byOf(S), stood)} degrees by itself`);
  }
});

/** Three of his swipes of that evening, as the page kept them: [ms since the first, px across, px up]. The wall had held the first 61 times, the second 137 and the last 36. */
const SWIPES = {
  up: [[0, 0, 5], [33, 0, -1], [49, -2, -6], [66, -4, -19], [91, -5, -32], [100, -2, -20], [116, -3, -35], [132, -4, -28], [150, -2, -24], [166, -2, -14], [183, -1, -10], [208, -2, -14], [225, -2, -6], [308, 1, 1], [325, 3, 6], [342, 3, 10], [365, 11, 70], [383, 9, 69], [399, 6, 64], [416, 5, 105], [441, 5, 110], [466, 1, 161], [491, 0, 252], [516, 0, 171], [542, 0, 159], [575, 0, 194], [608, 0, 179], [650, 0, 159], [691, 0, 170], [741, 0, 168], [791, 0, 137], [841, 0, 108]],
  'on and on': [[541, 0, 1], [573, 6, 13], [591, 5, 25], [624, 3, 52], [649, -5, 36], [674, -5, 28], [699, -2, 57], [724, 0, 65], [749, 0, 71], [774, 0, 69], [791, 0, 42], [816, 0, 57], [833, 0, 35], [858, 0, 45], [883, 0, 41], [908, 0, 35], [940, 0, 42], [983, 0, 41], [1049, 0, 53], [1107, 0, 31], [1217, -1, 20], [1250, -9, -5], [1283, -18, -13], [1308, -16, -11], [1358, -24, -16], [1391, -30, -15], [1424, -21, -9]],
  'and back': [[0, 0, 53], [9, 0, 57], [25, 0, 119], [49, 0, 170], [67, 0, 106], [92, 0, 149], [125, 0, 184], [159, 0, 164], [200, 0, 180], [250, 0, 151], [300, 0, 122], [366, 0, 128], [449, 0, 114], [825, -1, -6], [834, -5, -20], [850, -20, -82], [867, -40, -158], [884, -20, -85], [892, -29, -105], [900, -32, -103], [910, -35, -100], [926, -72, -186], [942, -75, -169], [967, -108, -228]],
};
test('his own swipes turn it as they turn the globe, one after the other', () => {
  const S = ballAt('*332', 0.7, HIS[0]);
  for (const [name, path] of Object.entries(SWIPES)) {
    // (each event in the picture that its time falls into)
    const hand = (Q) => { let i = 0; for (let n = 0; n < 400 && (i < path.length || Q.disc.moving()); n++) { for (; i < path.length && 0.06 * (path[i][0] - path[0][0]) < n + 0.01; i++) { const [, dx, dy] = path[i]; Q.say('wheel', 0, POINTER, { deltaX: dx, deltaY: dy, deltaMode: 0, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy }); } Q.frames(); } };
    const { off, turned } = both(S, globeAs(S, '*332'), hand);
    assert.ok(off < 0.01 && turned > 60, `${name}: the globe goes ${turned.toFixed(1)} degrees, and the ball ${off.toFixed(2)} beside that`);
  }
});

test('sixty slides up take it all the way round, over both of its poles, and back to where it was', () => {
  for (const [sig, tile, turned] of [['*332', 0.7, HIS[0]], ['*332', 0.22, HIS[3]], ['532', 0.94, null], ['33', 0, null]]) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0]]) {
    const S = ballAt(sig, tile, turned), { x, y, r } = S.parts.stage.sheetSeen(), was = byOf(S), step = (2 * Math.PI * r) / 60; let far = 0;
    // (each a sixtieth of the way round, by a pointer in the middle of the ball. A browser tells of whole px and of parts of them)
    for (let i = 0; i < 60; i++) { clock.now += 300; S.say('wheel', 0, [x, y], { deltaX: dx * step, deltaY: dy * step, deltaMode: 0 }); S.frames(24); far = Math.max(far, apart(byOf(S), was)); }
    assert.ok(far > 170 && apart(byOf(S), was) < 0.05, `${sig} at ${tile}, by ${dx}, ${dy}: it went as far as ${far.toFixed(0)} degrees, and is ${apart(byOf(S), was).toFixed(3)} from where it was`);
  }
});

test('home from any turn, by a double click or as the thumb comes to the tile, it goes softly and is there to the last digit; from just half a turn too', () => {
  const half = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0.3, -0.8, 0.52]].map((axis) => about(axis, Math.PI));
  for (const [i, turned] of [...HIS, ...half, ...half.map((M) => mul(M, about([0.2, 1, 0.4], 1e-7))), ...byLot(6)].entries()) for (const how of ['double click', 'thumb']) {
    const S = ballAt(i % 2 ? '*332' : '532', 0.7, turned), before = S.print.hand.view.slice(), says = `turn ${i} (${apart(byOf(S)).toFixed(1)} degrees), ${how}`, whole = apart(byOf(S)); let was = byOf(S), most = 0, n = 0;
    if (how === 'thumb') S.way(0, 0.3); else assert.ok(S.parts.openHand.comeBack() > 0, says);
    for (; n < 80 && S.print.hand; n++) { S.frames(); const now = byOf(S); most = Math.max(most, apart(now, was)); was = now; }
    assert.ok(!S.print.hand && n > 15 && n < 50, `${says}: home after ${n} pictures`);
    // (evenly speeded up and slowed down: half as fast again as the mean at the most)
    assert.ok(most < (1.6 * whole) / n + 0.5, `${says}: ${most.toFixed(1)} degrees in one of ${n} pictures`);
    S.m.st.view.forEach((v, k) => assert.ok(Math.abs(v - before[k]) < 1e-9, `${says}: the Pattern stands as before the hand`));
  }
});

test('as its copies go in again a ball stays as a hand has turned it, with what is open on the far side too, until the thumb is almost at the tile', () => {
  for (const sig of ['*332', '532', '3x']) for (const turned of [HIS[3], about([1, 0, 0], Math.PI)]) {
    const S = ballAt(sig, 0.94, turned), was = byOf(S);
    for (let tile = 0.94; tile > 0.42; tile -= 0.02) { S.way(0, tile); S.frames(2); assert.ok(apart(byOf(S), was) < 1e-9, `${sig} at ${tile.toFixed(2)}: it has turned by ${apart(byOf(S), was).toFixed(2)} degrees`); }
  }
});

test('the link of a ball that is turned anywhere opens the same picture', () => {
  for (const turned of [...HIS, about([1, 0, 0], Math.PI), about([0, 1, 0], Math.PI), ...byLot(8)]) for (const [sig, tile] of [['*332', 0.7], ['532', 0.22]]) {
    const S = ballAt(sig, tile, turned), says = handToken(S.parts.openHand.part(), -1), T = ballAt(sig, tile); T.parts.openHand.put(handOf(says, -1)); T.frames(4);
    assert.ok(apart(T.picture().f.camera, S.picture().f.camera) < 2e-4, `${sig}, ${says}: ${apart(T.picture().f.camera, S.picture().f.camera)} degrees off`);
    assert.equal(handToken(T.parts.openHand.part(), -1), says);
  }
});

test('a ball that is turned so that what is open has left the pane shows its outline, more of it the less is left there; and none where the whole ball is in the pane, as in his view, or where no hand has turned it', () => {
  // (a small tile is drawn large, and the ball round it larger than the pane. Of all the turns of ∗332 at its tile seven in a hundred leave nothing there)
  const gl = new Proxy({ createBuffer: () => ({}), createVertexArray: () => ({}) }, { get: (o, k) => (k in o ? o[k] : /^[A-Z0-9_]+$/.test(String(k)) ? String(k) : () => null) }); let much = [];
  const pass = createPrintPass(gl, { p: {}, u: new Proxy({}, { get: (_, k) => String(k) }) }, 3, { onSheet() {}, onCopies() {}, comes: () => 1, outline: (_, share) => much.push(share) }), camera = { VP: new Float32Array(16), P: new Float32Array(16).fill(1), eye: [0, 0, 5], q: [0, 0, 0, 1], dist: 5, tg: [0, 0, 0], r: [1, 0, 0], u: [0, 1, 0] };
  const drawn = (S) => { much = []; pass(S.told, camera, ...PANE.size, () => {}, PANE.size[0], { theme: { ink: [0.9, 0.9, 0.93], mirror: [0.8, 0.2, 0.2], front: [0, 0, 0], back: [0, 0, 0] }, px: 2 }); return much; };
  const S = ballAt('*332', 0); assert.deepEqual(drawn(S), [], 'no hand has turned it');
  const up = []; for (let deg = 0; deg <= 360; deg += 2) { S.parts.openHand.comeBack(); S.frames(50); S.parts.openHand.put({ by: about([1, 0, 0], deg * DEG + 1e-6) }); S.frames(1); up.push(drawn(S)[0]); }
  assert.ok(up[0] === 0 && up[90] === 0 && up[45] === 1 && up[135] === 1, `in front ${up[0]}, above ${up[45]}, behind ${up[90]}, below ${up[135]}`);
  up.forEach((v, i) => assert.ok(!i || Math.abs(v - up[i - 1]) < 0.35, `from ${up[i - 1]} to ${v} in two degrees, at ${2 * i}`));
  for (const tile of [0.7, 0.94]) for (const turned of [...HIS, ...byLot(12)]) assert.deepEqual(drawn(ballAt('*332', tile, turned)), [0], `at ${tile} of the copies’ way`);
});

test('what lies open on the far side of a ball is in sight to the page’s meter, for a pane that is bare then to be known; and a tile that has been turned out of the pane is not', () => {
  // (the near half alone was asked. Half open and turned by half a turn a ball shows its inside and little else, and the meter took all that for a pane with nothing to be seen in it: a picture that failed to come there would have been told of by nobody)
  const sees = (S) => isInSight(S.told.shape, S.told.tile || 1e-9, S.picture().f), over = (deg) => about([1, 0, 0], deg * DEG);
  for (const sig of ['332', '*332', '3*2', '432', '532']) for (const turned of [I3, over(180), about([0, 1, 0], Math.PI), ...HIS]) assert.ok(sees(ballAt(sig, 0.8, turned)), `${sig}, turned by ${apart(turned).toFixed(0)} degrees: some of it is seen`);
  for (const sig of ['532', '*532', '*432']) for (const deg of [90, 180, 270]) assert.ok(!sees(ballAt(sig, 0, over(deg))), `the tile of ${sig}, turned up by ${deg} degrees, is out of the pane`);
});

test('a turn with Shift comes to rest where the pattern stands upright as it is seen on the open ball, by what of it is in the pane', () => {
  // (the rest of the eye's own way lies between what is seen there and the Pattern as it stands: 14 degrees of it for the tile of 532. The stops were those of the Pattern, until Sun 27 Dec 2026, and by all that is on the near half of the ball,
  // which is larger than the pane where the tile is small: open-hand-disc.test.js has the same of the hyperbolic plane)
  for (const [sig, tile] of [['532', 0], ['*532', 0], ['*332', 0], ['*332', 0.7], ['3*2', 0.22], ['*223', 0.5], ['432', 0.22]]) for (const turned of byLot(3)) {
    const S = ballAt(sig, tile, turned), [a, b] = [stopsOn(S), stopsOn(globeAs(S, sig))];
    assert.ok(a.length > 1 && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.01), `${sig} at ${tile}: ${a.map((v) => v.toFixed(1))} on the ball, and ${b.map((v) => v.toFixed(1))} on the globe that shows the same`);
  }
});
