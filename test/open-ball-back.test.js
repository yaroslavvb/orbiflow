// A ball that Unfold has laid open draws back when its tile is turned out of the pane (src/open-ball.js, src/printed-unfold.js).
//
// Since the night of Sun 27 Dec 2026 such a ball turns freely, and one ordinary swipe left nothing at all in the pane where the tile is small: of ∗532 at its flat tile in 52 of a hundred turns, of 532 in 37, of ∗432 in 23. Asked whether it should shrink back while the tile
// is out of sight, he typed: "ball shrink back so that it gets back in view" (Mon 28 Dec 2026). The class: the balls of all fourteen families, from the flat tile to the last copies, on each of his screens, under every hand. (What is no larger than the pane is as it was:
// open-ball.test.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { apart, drag, openSheet, stopsOn, twoFingers } from './_open-hand-helpers.js';
import { SWIPES, swipeAs } from './_his-swipes.js';
import { I3, PLANES, apply, mul } from '../src/three-planes.js';
import { between, handOf, handToken } from '../src/open-hand.js';
import { printFrame } from '../src/printed-unfold.js';
import { heldAt, roundsOf, turnTo } from '../src/open-ball.js';
import { quatToMat3 } from '../src/sphere.js';

const { inv } = PLANES[-1], DEG = Math.PI / 180, FAMILIES = ['332', '*332', '3*2', '432', '*432', '532', '*532', '33', '*44', '3*', '3x', '223', '*223', '2*3'];
/** Those that are larger than the pane as one open tile: the smaller the tile, the larger. */
const LARGE = ['*532', '532', '*432', '3*2', '432', '*332', '332', '*223'];
/** What is his of the Surface's pane, CSS px: the laptop's beside the panel, and all of it; the iPad; Spacesheep's frame; two phones. */
const PANES = { laptop: [1357, 908], 'laptop, wide': [1705, 1000], iPad: [1376, 760], 'iPad, in the frame': [1000, 700], phone: [443, 560], 'phone, tall': [448, 760] }, FOOT = 0.08;
const about = ([x, y, z], a) => { const l = Math.hypot(x, y, z), s = Math.sin(a / 2) / l; return quatToMat3([x * s, y * s, z * s, Math.cos(a / 2)]); };
/** The turn that takes what the pane has in its middle that way (an angle, from the right to the left) and so far. */
const over = (way, deg) => about([-Math.sin(way), Math.cos(way), 0], deg * DEG);
const WAYS = Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4);
const ballAt = (sig, { tile = 0, size = PANES.laptop, by = null, ...how } = {}) => { const S = openSheet(sig, { tile, size, corner: [0, 0], foot: FOOT, ...how }); if (by) { S.parts.openHand.put({ by }); S.frames(4); } return S; };
const byOf = (S) => S.print.hand?.by.slice() ?? I3, sizeOf = (S) => S.parts.stage.sheetSeen().r;
/** Two fingers, whose places at a share s of their way `at` says, there in so many pictures, and held until the picture has come to them. */
const twoFingersAlong = (S, at, n) => { at(0).forEach((p, i) => S.say('pointerdown', i + 1, p)); S.frames(); for (let i = 1; i <= n; i++) { at(i / n).forEach((p, k) => S.say('pointermove', k + 1, p)); S.frames(); } S.frames(30); };
/** By how much two turns differ, degrees. */
const turned = (A, B = I3) => (2 / DEG) * Math.asin(Math.min(1, Math.hypot(...A.map((v, i) => v - B[i])) / Math.sqrt(8)));
/** The picture with the ball turned so, whatever the hand has done: { r, x, y } px, and its frame. zoom: his own;  tile, size: at that share of the copies' way, and in a pane so large, where not as the sheet stands */
function lies(S, by, { zoom = 1, tile = S.told.tile, size = S.pane.size } = {}) {
  const [W, H] = size, f = printFrame({ ...S.told, tile: tile || 1e-9, zoom, off: [0, 0], hand: by && { by, zoom: 1, off: [0, 0] } }, W, H, W);
  return { f, W, H, tile: tile || 1e-9, r: (f.x * W) / 2, front: (f.front * W) / 2, own: (f.own * W) / 2, x: (W * (1 + f.shift[0])) / 2, y: (H * (1 - f.shift[1])) / 2 };
}
/** Is a place of the tile, or of a copy of it that is out, in what is clear of the pane, 4 px from its edge? Each is asked at places all over it. */
function inPane(S, { f, r, x, y, W, H, tile }) {
  const { copies } = S.told.shape, { ring } = copies, all = (S.places ??= [[0, 0, 1], ...ring.flatMap((p, i) => [1, 0.6].map((u) => { const q = ring[(i + 1) % ring.length], e = p.map((v, k) => (u * (v + q[k])) / 2 + (1 - u) * (k === 2)), l = Math.hypot(...e); return e.map((v) => v / l); }))]);
  for (let i = 0; i < copies.count; i++) { const g = copies.at(i, tile), M = g && mul(f.camera, g); if (M && all.some((p) => { const q = apply(M, p), u = x + r * q[0], v = y - r * q[1]; return u > 4 && u < W - 4 && v > 4 && v < H * (1 - FOOT) - 4; })) return true; }
  return false;
}

/** The same of a ball that he has brought nearer, where the tile's places stand far apart: does anything that has come to rest lie, in front or on the far side, at one of thirty by twenty places of the pane? */
function isOpenThere(S, { f, r, x, y, W, H, tile }) {
  for (let i = 0; i < 600; i++) {
    const u = ((((i % 30) + 0.5) * W) / 30 - x) / r, v = (y - ((Math.floor(i / 30) + 0.5) * H * (1 - FOOT)) / 20) / r, z = Math.sqrt(1 - u * u - v * v);
    if (z > 0.02 && [z, -z].some((w) => S.told.shape.aside(tile, mul(turnTo([u, v, w], [0, 0, 1]), f.camera), 1) === 0)) return true;
  }
  return false;
}

test('whichever way a ball is turned and however far, some of what lies open is in the pane; and from a quarter of the way round on so is all of the ball', () => {
  // (as it was, a quarter of the way round nothing was left there of the tile of 332, whose ball is 1.3 times as large as the pane)
  let large = 0;
  for (const sig of FAMILIES) { const S = ballAt(sig); for (const [name, size] of Object.entries(PANES)) for (const tile of name === 'laptop' ? [0, 0.05, 0.1, 0.22, 0.3, 0.4, 0.5, 0.6] : [0, 0.22]) for (const way of WAYS) for (let deg = 0; deg <= 180; deg += 10) {
    const at = lies(S, over(way, deg), { tile, size }), { r, x, y, front, own, H } = at, says = `${sig} at ${tile} of the copies’ way, ${name}, turned ${deg} degrees by ${(way / DEG).toFixed(0)}`;
    assert.ok(inPane(S, at), `${says}: nothing of what lies open is in the pane, a ball of ${r.toFixed(0)} px`);
    // (as the copies come it goes to where the Pattern has it, whose globe the strip of keys lies over by a little)
    if (own) { large++; if (deg >= 90) assert.ok(Math.abs(r - own) < 1e-6 && y - r > -0.5 && y + r < H * (tile || front < 1.2 * own ? 1 : 1 - FOOT) + 0.5 && x - r > 0, `${says}: the ball reaches from ${(y - r).toFixed(0)} to ${(y + r).toFixed(0)} px, in a pane that is clear to ${(H * (1 - FOOT)).toFixed(0)}`); }
    assert.ok(r <= front * (1 + 1e-12) && r >= Math.min(front, own) - 1e-6, `${says}: ${r} px, for ${front} in front and ${own} in all`);
  } }
  assert.ok(large > 5000, `${large} of a ball that draws back`);
});

test('its size goes by how far it is turned over and by nothing else: the farther the smaller, the same whichever way, and with no turn, or home again, what it was to the last digit', () => {
  for (const sig of LARGE) {
    const S = ballAt(sig), rest = lies(S, null), sizes = WAYS.map((way) => Array.from({ length: 91 }, (_, i) => lies(S, over(way, 2 * i)).r));
    assert.ok(Math.abs(lies(S, I3).r - rest.r) < 1e-9 && Math.abs(lies(S, about([0, 0, 1], 2)).r - rest.r) < 1e-9, `${sig}: ${rest.r} px, and with a hand that has not turned it, or about the pane's middle alone, ${lies(S, I3).r}`);
    for (const l of sizes) l.forEach((r, i) => { assert.ok(Math.abs(r - sizes[0][i]) < 1e-6, `${sig} at ${2 * i} degrees: ${r} px one way and ${sizes[0][i]} another`); assert.ok(!i || r <= l[i - 1] + 1e-9, `${sig}: it grows from ${l[i - 1]} to ${r} px as it goes on to ${2 * i} degrees`); });
    // (two degrees: 23 px of a hand on ∗532)
    assert.ok(sizes[0].every((r, i) => !i || r > 0.95 * sizes[0][i - 1]), `${sig}: a step of more than 5 % in two degrees`);
    // (a slide there, and a double click)
    if (LARGE.indexOf(sig) % 3) continue;
    for (let i = 0; i < 30; i++) { S.say('wheel', 0, [679, 454], { deltaX: 6, deltaY: 26, deltaMode: 0 }); S.frames(); } S.frames(30);
    assert.ok(sizeOf(S) < 0.8 * rest.r && Math.abs(sizeOf(S) - lies(S, byOf(S)).r) < 1e-9, `${sig}: ${sizeOf(S)} px after 800 px of a slide, of ${rest.r}`);
    let was = sizeOf(S); assert.ok(S.parts.openHand.comeBack() > 0); for (let i = 0; i < 60; i++) { S.frames(); const r = sizeOf(S); assert.ok(r >= was - 1e-9 && r < 1.13 * was, `${sig}: on the way home from ${was} to ${r} px in a picture`); was = r; }
    assert.equal(sizeOf(S), rest.r);
  }
});

test('under his own swipes it draws back in the same motion: at every picture there is some of the tile, and nothing within the whole ball’s reach goes farther by it than the hand goes', () => {
  // (as it was, 195 of the 267 pictures of the three had nothing of the tile of ∗532 in them, and 43 of 272 of ∗332's. A size that comes after the turn by a clock leaves 45 bare in all of his seventeen)
  for (const sig of ['*532', '532', '*432', '*332']) for (const [name, path] of Object.entries(SWIPES)) {
    const S = ballAt(sig), { own } = S.parts.stage.sheetSeen(); let r = sizeOf(S), by = byOf(S), most = 0, small = r, n = 0;
    swipeAs(S, path, [0.416 * 1717, 0.617 * 908], () => {
      n++; const now = sizeOf(S), at = byOf(S), step = Math.abs(Math.log(now / r)), hand = turned(at, by) * DEG * r;
      assert.ok(inPane(S, lies(S, at)), `${sig}, ${name}: nothing of the tile at picture ${n}`);
      assert.ok(own * step < hand + 1, `${sig}, ${name}, picture ${n}: ${(own * step).toFixed(0)} px by the size, and ${hand.toFixed(0)} by the hand`);
      most = Math.max(most, step); small = Math.min(small, now); r = now; by = at;
    });
    assert.ok(small < 1.15 * own && most < 0.36, `${sig}, ${name}: down to ${small.toFixed(0)} px of ${own.toFixed(0)}, by at most ${(100 * (Math.exp(most) - 1)).toFixed(0)} % in a picture`);
  }
});

test('a place stays under a finger, a pencil and a mouse as the ball gets smaller there, and between two fingers; near the whole ball’s rim it slips a little, and nothing whirls', () => {
  const [W, H] = PANES.laptop; let drew = 0;
  let n = 0;
  for (const sig of LARGE) for (const more of [{ pointerType: 'touch' }, { pointerType: 'pen' }, { pointerType: 'mouse' }]) for (const from of [[0, 0], [30, 190], [-170, -60]]) for (const way of WAYS) {
    // (every third of them all)
    if (n++ % 3) continue;
    const S = ballAt(sig), { x, y, own, r } = S.parts.stage.sheetSeen(), A = [x + from[0], y + from[1]], B = [A[0] + 300 * Math.cos(way), A[1] + 300 * Math.sin(way)], far = Math.hypot(B[0] - x, B[1] - y), p = S.under(A), says = `${sig}, ${more.pointerType}, from ${from} by ${(way / DEG).toFixed(0)}`;
    if (B[1] < 8 || B[1] > H * (1 - FOOT) || B[0] < 8 || B[0] > W - 8 || far > own) continue;
    let was = byOf(S), whirls = 0; S.say('pointerdown', 1, A, more); S.frames();
    for (let i = 1; i <= 30; i++) { S.say('pointermove', 1, [A[0] + 10 * i * Math.cos(way), A[1] + 10 * i * Math.sin(way)], more); S.frames(); whirls = Math.max(whirls, turned(byOf(S), was)); was = byOf(S); }
    S.frames(30); const off = apart(S.at(p), B); if (sizeOf(S) < 0.95 * r) drew++;
    assert.ok(off < (far < 0.75 * own ? 0.5 : 12), `${says}: ${off.toFixed(1)} px beside the hand, ${(far / own).toFixed(2)} of the way to the whole ball's rim`);
    assert.ok(whirls < 10, `${says}: ${whirls.toFixed(1)} degrees in a picture of 10 px`);
    S.say('pointerup', 1, B, more);
  }
  assert.ok(drew > 60, `${drew} of them on a ball that had drawn back by then`);
  for (const sig of ['*532', '432', '*332']) { const S = ballAt(sig), { x, y } = S.parts.stage.sheetSeen(), p = S.under([x, y + 60]); twoFingers(S, [[x - 90, y + 60], [x + 90, y + 60]], [[x - 50, y - 180], [x + 130, y - 180]], { moves: 40, stay: 40 }); assert.ok(apart(S.at(p), [x + 40, y - 180]) < 1.5, `${sig}: ${apart(S.at(p), [x + 40, y - 180])} px beside the middle of two fingers`); }
});

test('two fingers on a trackpad take it on and on, wherever the pointer is, beside the ball too: it never stands still and never whirls; and back again it is as it was', () => {
  const [W, H] = PANES.laptop;
  for (const sig of ['*532', '*332']) for (const [px, py] of [[0, 0], [0, 0.6], [0.62, 0], [0.9, 0.1], [0, -0.9], [-0.8, -0.8]]) for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0]]) {
    const S = ballAt(sig), at = [(W * (1 + px)) / 2, (H * (1 + py)) / 2], front = sizeOf(S), slide = (n, k, each = () => {}) => { for (let i = 0; i < n; i++) { S.say('wheel', 0, at, { deltaX: 20 * k * dx, deltaY: 20 * k * dy, deltaMode: 0 }); S.frames(); each(i); } S.frames(30); }, says = `${sig}, the pointer at ${px}, ${py}, by ${dx}, ${dy}`;
    let was = byOf(S), all = 0; slide(150, 1, (i) => { const now = byOf(S), a = turned(now, was); all += a; if (i > 8) assert.ok(a > 0.8 && a < 6, `${says}: ${a.toFixed(2)} degrees by 20 px, at ${sizeOf(S).toFixed(0)} px`); was = now; });
    assert.ok(all > 290, `${says}: ${all.toFixed(0)} degrees by 3000 px`);
    slide(150, -1); assert.ok(turned(byOf(S)) < 3 && Math.abs(sizeOf(S) / front - 1) < 0.01, `${says}: ${turned(byOf(S)).toFixed(1)} degrees and ${(sizeOf(S) - front).toFixed(1)} px from where it was`);
  }
});

test('what he has brought nearer himself stays as near while what is open is in the pane’s middle, goes back as far as it must, and comes back to that; and a pinch on the drawn-back ball is his too', () => {
  for (const sig of FAMILIES) { const S = ballAt(sig); for (const tile of [0, 0.22, 0.5]) for (const zoom of [1.5, 3, 8]) for (const way of WAYS) for (let deg = 0; deg <= 180; deg += 30) {
    const at = lies(S, over(way, deg), { zoom, tile }), says = `${sig} at ${tile}, ${zoom} times nearer, turned ${deg} degrees by ${(way / DEG).toFixed(0)}`;
    assert.ok(inPane(S, at) || isOpenThere(S, at), `${says}: nothing is in the pane`);
    if (zoom >= 3 && S.told.shape.aside(at.tile, at.f.camera, 1) === 0) assert.ok(at.r > 0.99 * at.front, `${says}: ${at.r.toFixed(0)} px of ${at.front.toFixed(0)}, with some of what is open in the middle of the pane`);
    assert.ok(at.r <= at.front * (1 + 1e-12), `${says}: larger than he has it`);
  } }
  // (by Safari's two fingers, three times nearer; and with the tile behind)
  for (const sig of ['*532', '*332']) for (const deg of [0, 180]) {
    const S = ballAt(sig, { by: over(1, deg + 1e-3) }), was = sizeOf(S), xy = [679, 454]; S.say('gesturestart', 0, xy, { scale: 1, rotation: 0 }); S.frames(); for (let k = 1; k <= 40; k++) { S.say('gesturechange', 0, xy, { scale: 1 + 0.03 * k, rotation: 0 }); S.frames(); } S.say('gestureend', 0, xy, { scale: 2.2, rotation: 0 }); S.frames(90);
    const zoom = S.page.view.patZoom; assert.ok(zoom > 2 && Math.abs(sizeOf(S) / was / zoom - 1) < 0.02, `${sig}, turned ${deg}: ${zoom.toFixed(2)} times nearer by the hand, and the ball ${(sizeOf(S) / was).toFixed(2)} times as large`);
    S.parts.openHand.put({ by: inv(byOf(S)) }); S.frames(4); assert.ok(Math.abs(sizeOf(S) / (zoom * lies(S, null).r) - 1) < 1e-6, `${sig}: ${sizeOf(S)} px with the tile in front again, ${zoom} times ${lies(S, null).r}`);
  }
});

test('a pinch brings it nearer from its first px on, however far it is turned: it never gets smaller by that, and never leaps; and the tile that he pinches stays by the fingers', () => {
  // (the law under a zoom of his was another than the one without: at a hundredth of a zoom the ball of ∗532, turned by 30 degrees, went from 703 px to 478 in one picture, and round by 15 degrees. Found by a pinch on the tile, Mon 28 Dec 2026)
  for (const sig of FAMILIES) { const S = ballAt(sig); for (const tile of [0, 0.22, 0.5]) for (const way of WAYS) for (let deg = 0; deg <= 180; deg += 15) {
    let was = lies(S, over(way, deg), { tile }).r;
    for (const [zoom, most] of [[1.001, 1.003], [1.05, 1.11], [1.2, 1.3], [1.5, 1.4], [2, 1.5], [3, 1.6], [8, 2.7]]) { const { r } = lies(S, over(way, deg), { tile, zoom }); assert.ok(r > was * (1 - 1e-9) && r < was * most, `${sig} at ${tile}, turned ${deg} degrees by ${(way / DEG).toFixed(0)}, brought nearer to ${zoom}: from ${was.toFixed(1)} to ${r.toFixed(1)} px`); was = r; }
  } }
  for (const sig of [...LARGE, '33']) for (const deg of [20, 35, 50, 65]) {
    const S = ballAt(sig, { by: over(1.7, deg) }), at = S.at([0, 0, 1]), p = S.under(at); let r = sizeOf(S), by = byOf(S);
    if (at[1] < 8 || at[1] > 830) continue;
    for (let i = 1; i <= 30; i++) { S.say('wheel', 0, at, { deltaX: 0, deltaY: -3, deltaMode: 0, ctrlKey: true }); S.frames(); const now = sizeOf(S), turn = byOf(S); assert.ok(now > r * (1 - 1e-6) && now < 1.17 * r && turned(turn, by) < 5.5, `${sig}, turned ${deg}, picture ${i}: from ${r.toFixed(0)} to ${now.toFixed(0)} px and round by ${turned(turn, by).toFixed(1)} degrees`); r = now; by = turn; }
    // (by the whole ball's rim it cannot be held: what comes nearer so fast from there is beside the fingers then)
    const { x, y, own } = S.parts.stage.sheetSeen(), far = apart(at, [x, y]) / own, off = apart(S.at(p), at); assert.ok(far > 0.98 || off < (far < 0.75 ? 1 : 150), `${sig}, turned ${deg}: ${off.toFixed(1)} px beside the fingers, ${far.toFixed(2)} of the way to the whole ball's rim`);
  }
});

test('two fingers that slide it, part and turn at once, and a ball put aside with Alt and turned with Shift: in no picture does it leap from one size to another', () => {
  // (each of the three things that two fingers do in one picture went by the size that the ball had before the first: the place between them was another at the second, and that was brought under them. Of ∗532, 1.65 times nearer, the ball went from
  // 723 px to 314 in one picture. And with its middle out of the pane it was turned about the pane's, drew back from under that, and the drag went on from where it had begun. Both found by hands by lot, Mon 28 Dec 2026)
  const [W, H] = PANES['iPad, in the frame']; let most = 0, n = 0;
  for (const sig of [...LARGE, '*44']) for (const nearer of [1, 1.65, 3]) for (const [from, to, wide, turn] of [[[0.4, 0.5], [0.62, 0.3], 1.3, 0.4], [[0.7, 0.35], [0.45, 0.65], 0.8, -0.5], [[0.35, 0.3], [0.5, 0.12], 1.6, 0.2]]) {
    if (n++ % 2) continue;
    const S = ballAt(sig, { size: [W, H] }); if (nearer > 1) { S.parts.openHand.zoomBy(Math.log(nearer)); S.frames(60); }
    const fingers = (s) => [1, -1].map((e) => { const a = 0.6 + turn * s, l = 90 * e * (1 + (wide - 1) * s); return [W * (from[0] + (to[0] - from[0]) * s) + l * Math.cos(a), H * (from[1] + (to[1] - from[1]) * s) + l * Math.sin(a)]; });
    fingers(0).forEach((p, i) => S.say('pointerdown', i + 1, p)); S.frames(); let r = sizeOf(S), by = byOf(S);
    for (let i = 1; i <= 20; i++) { fingers(i / 20).forEach((p, k) => S.say('pointermove', k + 1, p)); S.frames(); const now = sizeOf(S), step = Math.abs(Math.log(now / r)), round = turned(byOf(S), by); most = Math.max(most, step); assert.ok(step < 0.16 && round < 11, `${sig}, ${nearer} times nearer, picture ${i}: from ${r.toFixed(0)} to ${now.toFixed(0)} px and round by ${round.toFixed(1)} degrees`); r = now; by = byOf(S); }
  }
  for (const sig of ['*532', '33', '432']) {
    const S = ballAt(sig, { by: over(0.3, 40) }); S.parts.openHand.zoomBy(Math.log(2)); S.frames(60); drag(S, [500, 400], [1250, 430], { moves: 20, stay: 30, pointerType: 'mouse', altKey: true })(); S.frames(30); const { r, x, y } = S.parts.stage.sheetSeen();
    const hold = { pointerType: 'mouse', shiftKey: true }; S.say('pointerdown', 1, [300, 200], hold); for (let i = 1; i <= 24; i++) { S.say('pointermove', 1, [300 + 12 * i, 200 + 18 * i], hold); S.frames(); const now = S.parts.stage.sheetSeen(); assert.ok(Math.abs(now.r / r - 1) < 1e-9 && apart([now.x, now.y], [x, y]) < 1e-6, `${sig}, its middle at ${x.toFixed(0)}, ${y.toFixed(0)}, picture ${i}: ${now.r.toFixed(0)} px for ${r.toFixed(0)}`); }
  }
});

test('Alt takes the ball along px for px whatever its size is, and it stays there as it comes near again; Shift turns it about its middle at one size, with the stops that it had', () => {
  for (const sig of ['*532', '*332']) for (const deg of [0, 120]) {
    const S = ballAt(sig, { by: over(0.4, deg + 1e-3) }), was = S.parts.stage.sheetSeen(), hold = { pointerType: 'mouse', altKey: true }; drag(S, [700, 400], [790, 340], { moves: 12, stay: 30, ...hold })(); S.frames(30);
    const now = S.parts.stage.sheetSeen(); assert.ok(Math.hypot(now.x - was.x - 90, now.y - was.y + 60) < 0.1 && Math.abs(now.r - was.r) < 1e-6, `${sig}, turned ${deg}: it went ${(now.x - was.x).toFixed(1)}, ${(now.y - was.y).toFixed(1)} px for 90, -60`);
    S.parts.openHand.put({ by: inv(byOf(S)) }); S.frames(4); const home = S.parts.stage.sheetSeen(), at = lies(S, null); assert.ok(Math.hypot(home.x - at.x - 90, home.y - at.y + 60) < 0.1, `${sig}: with the tile in front it stands ${(home.x - at.x).toFixed(1)}, ${(home.y - at.y).toFixed(1)} px beside its place`);
  }
  for (const sig of ['*532', '532', '*432']) for (const deg of [25, 70, 150]) {
    const S = ballAt(sig, { by: over(2.1, deg), picks: true }), was = sizeOf(S), { x, y } = S.parts.stage.sheetSeen(), on = (a) => [x + 210 * Math.cos(a), y - 210 * Math.sin(a)], hold = { pointerType: 'mouse', shiftKey: true };
    assert.ok(stopsOn(S).length > 1, `${sig}, turned ${deg}: it has stops`);
    S.say('pointerdown', 1, on(0.2), hold); S.frames(); for (let i = 1; i <= 24; i++) { S.say('pointermove', 1, on(0.2 + 0.055 * i), hold); S.frames(); assert.ok(Math.abs(sizeOf(S) / was - 1) < 1e-9, `${sig}: ${sizeOf(S)} px as it turns about its middle, for ${was}`); } S.frames(40); S.say('pointerup', 1, on(1.52), hold);
  }
});

test('as Unfold goes on with the ball turned away, and back, its size goes with the way and never leaps; at the pattern it is the globe’s; and a link opens it in the same size', () => {
  for (const [sig, deg] of [['*532', 50], ['*532', 100], ['532', 180], ['432', 100], ['*332', 60]]) {
    const S = ballAt(sig, { by: over(0.9, deg) }), { own } = S.parts.stage.sheetSeen(); let r = sizeOf(S);
    const go = (from, to) => { for (let i = 0; i <= 50; i++) { S.way(0, from + ((to - from) * i) / 50); S.frames(); const now = sizeOf(S); assert.ok(Math.abs(Math.log(now / r)) < 0.05 && (deg < 90 || now < 1.08 * own), `${sig}, turned ${deg}, at ${(from + ((to - from) * i) / 50).toFixed(2)}: from ${r.toFixed(0)} to ${now.toFixed(0)} px in a fiftieth of the way`); r = now; } };
    go(0, 0.94); assert.ok(Math.abs(r - 0.47 * 908) < 1e-6, `${sig}: ${r} px before the end, and the globe has ${0.47 * 908}`);
    go(0.94, 0.4); assert.ok(own > 0);
  }
  for (const [sig, deg] of [['*532', 30], ['532', 75], ['*432', 160], ['332', 75]]) { const S = ballAt(sig, { by: over(2.2, deg) }), says = handToken(S.parts.openHand.part(), -1), T = ballAt(sig); T.parts.openHand.put(handOf(says, -1)); T.frames(4); assert.ok(Math.abs(sizeOf(T) / sizeOf(S) - 1) < 1e-5, `${sig}, ${says}: ${sizeOf(T)} px for ${sizeOf(S)}`); }
});

// ---- what the second reader found, Mon 28 Dec 2026

test('as Unfold goes on with a ball that he has brought nearer and turned away its size goes evenly: none of the copies has it leap as it lands', () => {
  // (each of them told in the last tenth of its way: three times nearer the ball of ∗532 went from 1213 px to 1588 in two pictures, by itself, and stood still before and after that. The pictures are as many as the page takes for that way)
  const N = 230;
  for (const sig of ['*532', '532', '*432', '*332', '3*2', '33']) { const S = ballAt(sig, { by: over(0.3, 1) }); for (const zoom of [1.5, 2, 3]) for (const way of [0.2, 3.34, 5.4]) for (const deg of [30, 50, 70, 140]) {
    let was = 0, went = 0;
    for (let i = 1; i <= N; i++) {
      const at = lies(S, over(way, deg), { zoom, tile: i / N }), size = Math.log(at.r), goes = i > 1 ? size - was : 0, says = `${sig}, ${zoom} times nearer, turned ${deg} by ${(way / DEG).toFixed(0)}, at ${(i / N).toFixed(3)} of the copies’ way`;
      assert.ok(Math.abs(goes) < 0.13, `${says}: from ${Math.exp(was).toFixed(0)} to ${at.r.toFixed(0)} px in a picture`);
      assert.ok(i < 3 || Math.abs(goes - went) < 0.06, `${says}: by ${(100 * went).toFixed(1)} % in one picture and ${(100 * goes).toFixed(1)} in the next, to ${at.r.toFixed(0)} px`);
      was = size; went = goes;
    }
  } }
});

test('a ball that is turned over has its outline however far he draws it back; and that goes softly as the copies fill it, with a zoom of his too', () => {
  // (a pinch that drew ∗532 back, turned over, did nothing to its size, and took the outline away: that went by how much larger than the pane the ball was with his zoom. And 1.3 times nearer it was all there till 0.85 of the way, and gone in the next picture)
  for (const sig of ['*532', '532', '*432', '*332']) { const S = ballAt(sig); for (const zoom of [1, 0.8, 0.6, 0.45, 0.35]) for (const deg of [60, 170]) { const { f, r } = lies(S, over(1, deg), { zoom }); assert.ok(f.outline > (deg > 90 ? 0.999 : 0.74), `${sig}, ${zoom} times as near, turned ${deg}: ${f.outline.toFixed(2)} of its outline, a ball of ${r.toFixed(0)} px`); } assert.equal(lies(S, I3, { zoom: 0.5 }).f.outline, 0); }
  let all = 0;
  for (const sig of FAMILIES) { const S = ballAt(sig, { by: over(0.3, 1) }); for (const zoom of [0.6, 1, 1.3, 2]) for (const deg of [60, 100, 175]) { let was = null; for (let i = 0; i <= 172; i++) { const { f } = lies(S, over(1.7, deg), { zoom, tile: i / 230 }); assert.ok(was === null || Math.abs(f.outline - was) < 0.17, `${sig}, ${zoom} times nearer, turned ${deg}, at ${(i / 230).toFixed(3)} of the copies’ way: from ${was?.toFixed(2)} to ${f.outline.toFixed(2)} of its outline in a picture`); was = f.outline; all = Math.max(all, was); } assert.equal(was, 0); } }
  assert.ok(all > 0.99);
});

test('a turn and a pinch about a place beside the ball’s middle leave that place under the hand to the px, however the ball’s size goes by it', () => {
  // (as it draws back its middle goes up a little, clear of the strip of keys, and a turn did not count that: the place between two fingers went 12 px aside. And where a pinch brought the ball to where it has no need to draw back, 4)
  const HANDS = {
    'two fingers that turn': (S, [x, y]) => { const at = (s) => [1, -1].map((e) => [x + 90 * e * Math.cos(0.3 + 2.1 * s), y + 90 * e * Math.sin(0.3 + 2.1 * s)]); twoFingersAlong(S, at, 40); },
    'two fingers that come together': (S, [x, y]) => twoFingersAlong(S, (s) => [1, -1].map((e) => [x + (126 * e) / (1 + 0.8 * s), y + (36 * e) / (1 + 0.8 * s)]), 40),
    'a slide with Shift': (S, at) => { for (let i = 0; i < 30; i++) { S.say('wheel', 0, at, { deltaX: 9, deltaY: 0, deltaMode: 0, shiftKey: true }); S.frames(); } S.frames(40); },
    'a pinch on a trackpad': (S, at) => { for (let i = 0; i < 30; i++) { S.say('wheel', 0, at, { deltaX: 0, deltaY: 2, deltaMode: 0, ctrlKey: true }); S.frames(); } S.frames(40); },
  };
  let most = 0;
  for (const [name, hand] of Object.entries(HANDS)) for (const [sig, tile] of [['*532', 0], ['*332', 0], ['*332', 0.22], ['432', 0]]) for (const deg of [0, 25, 60, 120]) for (const [dx, dy] of [[160, -90], [-200, 60]]) {
    const S = ballAt(sig, { tile, by: deg ? over(0.7, deg) : null }), { x, y, r } = S.parts.stage.sheetSeen(), at = [x + dx, y + dy], p = S.under(at); hand(S, at); const off = apart(S.at(p), at), now = S.parts.stage.sheetSeen(); most = Math.max(most, Math.abs(Math.log(now.r / r)));
    assert.ok(off < 0.2, `${name}, ${sig} at ${tile}, turned ${deg}, ${dx}, ${dy} from the middle: the place is ${off.toFixed(1)} px beside it, on a ball that went from ${r.toFixed(0)} to ${now.r.toFixed(0)} px`);
  }
  assert.ok(most > 0.4, `by ${most} at the most`);
});

test('a mouse has such a ball follow it as closely as one that does not draw back, and is a mouse to the meters', () => {
  // (it goes the finger's way there, for the ball may be gone from under it, and by the finger's filter the picture was twice as far behind it: 48 px at a stroke of 24 a picture, for 21)
  const behind = (sig, tile, pointerType) => {
    const S = ballAt(sig, { tile }), { x, y } = S.parts.stage.sheetSeen(), p = S.under([x + 20, y + 60]), at = [x + 20, y + 60], off = []; S.say('pointerdown', 1, at, { pointerType }); S.frames();
    for (const [dx, dy, n] of [[0, -24, 9], [0, 16, 8], [-12, 0, 6]]) for (let i = 0; i < n; i++) { at[0] += dx; at[1] += dy; S.say('pointermove', 1, at, { pointerType }); S.frames(); off.push(apart(S.at(p), at)); }
    const held = S.disc.panPhase().source; S.say('pointerup', 1, at, { pointerType }); S.frames(); return { off, held, runs: S.disc.panPhase()?.source };
  };
  const plain = behind('33', 0, 'mouse').off;
  for (const [sig, tile] of [['223', 0], ['*332', 0.22], ['*332', 0], ['*532', 0]]) { const { off, held, runs } = behind(sig, tile, 'mouse'); off.forEach((v, i) => assert.ok(Math.abs(v - plain[i]) < 0.6, `${sig} at ${tile}, picture ${i}: ${v.toFixed(1)} px behind the mouse, and ${plain[i].toFixed(1)} on 33`)); assert.deepEqual([held, runs], ['mouse', 'mouse']); }
  const finger = behind('*332', 0, 'touch'); assert.ok(Math.max(...finger.off) > 1.8 * Math.max(...plain) && finger.held === 'touch' && finger.runs === 'touch');
});

test('a ball that has little or nothing left to draw back has its places held nearly to the rim; and out over the rim and back it turns evenly, and the hand finds it as it was', () => {
  // (a hand held each of them no farther out than 0.8 of its radius, and the place slipped by 16 px at the rim of 223, which draws back by a thirtieth, and of his ∗332 half open)
  for (const [sig, tile] of [['223', 0], ['3*', 0], ['5x', 0], ['*332', 0.22], ['*432', 0.22]]) for (const way of [0.2, 1.8, 4.1]) for (const pointerType of ['touch', 'mouse']) {
    const S = ballAt(sig, { tile }), { x, y } = S.parts.stage.sheetSeen(), far = (d) => [x + d * Math.cos(way), y + d * Math.sin(way)], p = S.under(far(190)), says = `${sig} at ${tile}, by ${(way / DEG).toFixed(0)}, ${pointerType}`, more = { pointerType }; let d = 190;
    S.say('pointerdown', 1, far(d), more); S.frames();
    const go = (to, step) => { while (Math.abs(to - d) > 1e-9) { d += Math.sign(to - d) * Math.min(step, Math.abs(to - d)); S.say('pointermove', 1, far(d), more); S.frames(); } S.frames(40); };
    for (const [share, px] of [[0.85, 0.5], [0.95, 1], [0.98, 5]]) { while (d < share * sizeOf(S) - 1) { go(Math.min(d + 6, share * sizeOf(S)), 6); } const off = apart(S.at(p), far(d)); assert.ok(off < px, `${says}: ${off.toFixed(1)} px beside the hand, ${(d / sizeOf(S)).toFixed(2)} of the way to the rim`); }
    // (beside the ball it goes on, by less)
    const was = byOf(S); go(sizeOf(S) + 120, 6); assert.ok(turned(byOf(S), was) > 15, `${says}: ${turned(byOf(S), was).toFixed(0)} degrees beside the ball`);
    go(190, 6); assert.ok(turned(byOf(S)) < 1, `${says}: back again, and ${turned(byOf(S)).toFixed(1)} degrees from where it was`); S.say('pointerup', 1, far(d), more);
  }
  // (and evenly over the rim, out and in again: held to the rim itself, a finger of 8 px a picture turned ∗332 by 20 degrees in one of them, and 332 by 12. A ball of one size that is so held, 33, is turned by 9)
  for (const [sig, tile] of [['223', 0], ['*332', 0.22], ['*223', 0], ['332', 0], ['*332', 0], ['532', 0], ['*532', 0]]) for (const [way, aside] of [[0.3, 0], [0.3, 0.5]]) for (const pointerType of ['touch', 'mouse']) {
    const S = ballAt(sig, { tile }), { x, y, r, own } = S.parts.stage.sheetSeen(), whole = Math.min(r, own), at = (s) => [x + s * Math.cos(way) - aside * whole * Math.sin(way), y + s * Math.sin(way) + aside * whole * Math.cos(way)], more = { pointerType }, N = Math.round((1.25 * whole) / 8); let was = byOf(S), most = 0, over = false;
    S.say('pointerdown', 1, at(0), more); S.frames();
    for (let i = 1; i <= 2 * N; i++) { const to = at(8 * (i <= N ? i : 2 * N - i)); S.say('pointermove', 1, to, more); S.frames(); most = Math.max(most, turned(byOf(S), was)); was = byOf(S); over ||= apart(to, [x, y]) > 1.05 * sizeOf(S); }
    S.say('pointerup', 1, at(0), more); assert.ok(over && most < 5.5, `${sig} at ${tile}, ${pointerType}, ${aside ? 'aslant' : 'straight'} over the rim: ${most.toFixed(1)} degrees in a picture of 8 px`);
  }
});

test('while the shutter is open the outline is wherever it was: rings that lie side by side over all of its way, each by its share of the light; and one that stands is one', () => {
  // (it was smeared as the places of the ball are, and goes no way of theirs: it stood sharp in the middle of its way, with a glow on its inner side, and a swipe had it go in by steps. By px: tools/check, the section of this lane)
  const [W, H] = PANES.laptop, told = (S, deg, tile) => ({ ...S.told, tile: tile || 1e-9, zoom: 1, off: [0, 0], hand: { by: over(0.5, deg), zoom: 1, off: [0, 0], goes: I3 } });
  for (const [sig, tile, a, b] of [['*532', 0, 20, 26], ['*532', 0, 58, 70], ['*532', 0, 80, 66], ['*332', 0, 30, 38], ['532', 0.22, 40, 52]]) for (const soft of [0, 0.6, 1]) {
    const S = ballAt(sig, { tile }), was = told(S, a, tile), now = told(S, b, tile), moves = between(was, now, -1), at = (x) => printFrame({ ...now, ...moves(x) }, W, H, W), steps = 1 + soft, says = `${sig} at ${tile}, from ${a} to ${b} degrees, a soft end of ${soft}`;
    const rings = roundsOf([at(0), at(steps / 2), at(steps)], { soft, wide: W, high: H }), px = rings.map(({ f }) => (f.x * W) / 2), all = [0, steps].map((x) => (at(x).x * W) / 2).sort((x, y) => x - y);
    assert.ok(rings.length > 1 && Math.abs(rings.reduce((sum, r) => sum + r.share, 0) - 1) < 1e-6 && rings.every((r) => r.share > 0 && r.f.outline > 0 && r.f.outline <= 1), `${says}: ${rings.length} rings`);
    // (each beside the next, with neither a gap nor a px that two of them have, from the one end to the other, and where the ball was then. None is less than a px wide)
    px.forEach((r, i) => {
      assert.ok(Math.abs(r - (at(((i + 0.5) / rings.length) * steps).x * W) / 2) < 1, `${says}: ring ${i} at ${r.toFixed(1)} px`); if (!i) return;
      const apart = Math.abs(r - px[i - 1]), wide = (rings[i].wide + rings[i - 1].wide) / 2; assert.ok(Math.abs(apart - wide) < 0.35 || (wide < 1.2 && apart < wide), `${says}: ring ${i} is ${apart.toFixed(2)} px from the one before, and they are ${wide.toFixed(2)} wide`);
    });
    const ends = [px[0], px.at(-1)].map((r, i) => [r, rings.at(-i).wide / 2]).sort((x, y) => x[0] - y[0]); assert.ok(Math.abs(ends[0][0] - ends[0][1] - all[0]) < 1 && Math.abs(ends[1][0] + ends[1][1] - all[1]) < 1, `${says}: from ${ends[0][0]} to ${ends[1][0]} px of ${all}`);
  }
  const S = ballAt('*532'), still = [110, 118, 126].map((deg) => printFrame(told(S, deg, 0), W, H, W)); assert.deepEqual(roundsOf(still, { soft: 1, wide: W, high: H }), [{ share: 1, wide: 0, f: still[1] }]);
  const none = [0, 1, 2].map((deg) => printFrame(told(ballAt('33'), 60 + deg, 0), W, H, W)); assert.equal(roundsOf(none, { soft: 1, wide: W, high: H }), null);
});

test('the shutter has the ball as large as it was at each moment of a picture: a step ago as in the picture before, and on the way there between the two', () => {
  for (const sig of ['*532', '432']) for (const [a, b] of [[20, 26], [60, 71], [100, 80]]) {
    const S = ballAt(sig), [W, H] = S.pane.size, frame = (deg) => ({ ...S.told, tile: 1e-9, zoom: 1, off: [0, 0], hand: { by: over(0.5, deg), zoom: 1, off: [0, 0], goes: I3 } }), was = frame(a), now = frame(b), moves = between(was, now, -1), size = (x) => printFrame({ ...now, ...moves(x) }, W, H, W).x;
    const [r0, r1] = [was, now].map((f) => printFrame(f, W, H, W).x); assert.ok(r0 !== r1 && Math.abs(size(1) - r0) < 1e-12 && Math.abs(size(0) - r1) < 1e-12, `${sig}, ${a} to ${b} degrees: ${size(1)} for ${r0}, and ${size(0)} for ${r1}`);
    for (const x of [0.25, 0.5, 0.75]) assert.ok((size(x) - r0) * (size(x) - r1) <= 0, `${sig}, ${a} to ${b} degrees, ${x} of a step ago: ${size(x)}, and not between ${r0} and ${r1}`);
  }
});

test('from 0.85 of the way on, on the plane and in the hyperbolic plane nothing draws back, whatever a hand does', () => {
  for (const sig of FAMILIES) { const S = ballAt(sig); for (const tile of [0.7, 0.85, 0.97]) for (const zoom of [0.4, 1, 3]) for (const deg of [40, 90, 180]) { const { r, front, own, f, y } = lies(S, over(1.1, deg), { zoom, tile }); assert.ok(r === front && !own && !f.outline && y === lies(S, null, { zoom, tile }).y, `${sig} at ${tile}: ${r} px for ${front}`); } }
  for (const [sig, tile] of [['*632', 0], ['442', 0.5], ['*237', 0], ['3333', 0.5]]) { const S = openSheet(sig, { tile, size: PANES.laptop, corner: [0, 0] }); drag(S, [600, 400], [760, 500])(); S.frames(40); const { r, front, own } = S.parts.stage.sheetSeen(); assert.ok(S.print.hand && r === front && !own && !S.picture().f.outline, `${sig} at ${tile}: ${r}, ${front}, ${own}`); }
});

test('the place that is held has one turn that brings it under the hand, told to a hundredth of a px', () => {
  // (a ball by itself: an ellipse of 1200 and 400 px, turned over from where its tile is in front)
  const size = (by) => 1 / Math.sqrt(Math.max(0, by[8]) ** 2 / 1200 ** 2 + (1 - Math.max(0, by[8]) ** 2) / 400 ** 2);
  for (const deg of [0, 15, 35, 60, 90, 130]) for (const [x, y] of [[0, 0], [0, 200], [-120, 160], [250, 0], [-90, -250]]) for (const [dx, dy] of [[0, 30], [25, -10], [-40, 0]]) {
    const by = over(1.3, deg), r = size(by), at = [x + dx, y + dy], p = [x / r, y / r, Math.sqrt(1 - (x * x + y * y) / r ** 2)], { to: q, off, then } = heldAt(p, at, (M) => ({ r: size(mul(M, by)), up: 0 }), { r, own: 400 });
    assert.equal(then.r, size(mul(turnTo(p, q), by))); assert.ok(off < 0.02 && Math.abs(off - Math.hypot(then.r * q[0] - at[0], then.r * q[1] - at[1])) < 1e-9, `turned ${deg}, from ${x}, ${y} by ${dx}, ${dy}: ${off.toFixed(3)} px beside it`);
    const M = turnTo(p, q); assert.ok(Math.hypot(...apply(M, p).map((v, i) => v - q[i])) < 1e-12 && turned(mul(M, inv(M))) < 1e-6);
  }
});
