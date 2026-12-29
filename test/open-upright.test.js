// open-upright.test.js — what lies open is turned with Shift, comes to rest where the pattern stands upright, and the stage shows by what for as long as the hand is down (src/open-upright.js; the Pattern's own: turn-sign.test.js)
import test from 'node:test';
import assert from 'node:assert/strict';

import { openSheet, pictureOn } from './_open-hand-helpers.js';
import { layOn, stripsOf } from '../src/open-upright.js';
import { sceneNear } from '../src/place-target.js';
import { I3, PLANES, apply, mul } from '../src/three-planes.js';

const DEG = Math.PI / 180, KAPPA = { H: 1, E: 0, S: -1 }, SHIFT = { pointerType: 'mouse', shiftKey: true }, [W, H] = [1200, 800];
/** Turned by a mouse with Shift about the picture's middle, till it stands at a stop of that kind, and held there: { S, shown, sign, lift }. shown: what the stage was told, one word after the other. null: it has no such stop */
function turnedTo(sig, how, kind) {
  const S = openSheet(sig, { size: [W, H], corner: [0, 0], picks: true, ...how }), { stage, pick } = S.parts, shown = [], own = stage.setUpright; let stops = null;
  stage.setUpright = (sign) => { shown.push(sign); own(sign); };
  S.parts.pick = { ...pick, turnStops: (...at) => (stops ??= pick.turnStops(...at)) };
  const { x, y } = stage.sheetSeen(), at = (a) => [x + 200 * Math.cos(a), y - 200 * Math.sin(a)];
  S.say('pointerdown', 1, at(0.3), SHIFT); S.frames();
  const stop = stops?.filter(({ by, of }) => Math.abs(by) > 0.2 && of[kind]).sort((a, b) => Math.abs(a.by) - Math.abs(b.by))[0]; if (!stop) return null;
  for (let i = 1; i <= 40; i++) { S.say('pointermove', 1, at(0.3 + (stop.by * i) / 40), SHIFT); S.frames(); }
  S.frames(40);
  return { S, stop, shown, sign: shown.at(-1), middle: [x, y], lift: () => S.say('pointerup', 1, at(0.3 + stop.by), SHIFT) };
}
/** How far that is from upright, or from level, degrees. */
const askew = (dx, dy) => { const a = Math.atan2(dy, dx) / DEG; return Math.abs(a - 90 * Math.round(a / 90)); };
/** Where the page has the points of the group in the picture as it lies open: those of its model's scene, seen past what is left of the eye's own way. */
function pointsSeen(S) {
  const { m, disc } = S, plane = PLANES[KAPPA[m.kind]], mid = m.kind === 'S' ? [0, 0, 1] : disc.toPoint(disc.cx(), disc.cy()).p, sc = sceneNear(m, mid, m.kind === 'H' ? 3.6 : 8), seen = S.picture();
  // (a place of the Pattern's own view is a place of the tile by the way that the hand and the tile's own have it: the tile's middle at `near`)
  const { hand, shape } = S.told, tile = plane.inv(mul(hand?.by ?? I3, shape.goes));
  return [...sc.cones, ...(sc.corners || [])].map(({ p }) => seen.at(apply(tile, p)));
}

test('at a stop what stands upright is lit where it is seen on what lies open: on the tile and among its copies, on the plane, in both discs and on balls, turned and slid', () => {
  const seen = { p: 0, n: 0, ends: 0 };
  for (const [sig, how] of [['*642', {}], ['3333', { tile: 0.24 }], ['237', { chart: 'klein' }], ['*237', { tile: 0.5, chart: 'klein' }], ['442', {}], ['*632', { tile: 0.4 }], ['2222', { tile: 0.7 }], ['*332', { tile: 0.44 }], ['532', { tile: 0.1 }], ['332', { tile: 0.7 }], ['3*2', { tile: 0.3 }]]) for (const kind of Object.keys(seen)) {
    const T = turnedTo(sig, how, kind); if (!T) continue;
    const { S, sign, middle, stop } = T, says = `${sig} at ${how.tile ?? 0}, ${kind} at ${(stop.by / DEG).toFixed(1)}`, laid = S.parts.stage.upright(); seen[kind]++;
    assert.ok(sign?.glow === 1 && laid.glow === 1 && laid.rings.length === sign.rings.length && laid.rows.length === sign.rows.length, `${says}: it is shown`);
    // (each ring is round a point of the pattern, where the picture that lies open has that)
    const points = kind === 'n' ? [] : pointsSeen(S); for (const at of sign.rings) assert.ok(points.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < 0.6), `${says}: at ${at[0].toFixed(1)}, ${at[1].toFixed(1)} is no point of the pattern`);
    if (kind === 'p') { const [at] = sign.rings; assert.ok(sign.rings.length === 1 && askew(at[0] - middle[0], at[1] - middle[1]) < 0.05, `${says}: ${askew(at[0] - middle[0], at[1] - middle[1]).toFixed(2)} degrees askew`); }
    // (a line is upright or level as it goes by the middle: where that is nearest to it)
    if (kind === 'n') { const [row] = sign.rows, near = row.reduce((k, q, i) => (Math.hypot(q[0] - middle[0], q[1] - middle[1]) < Math.hypot(row[k][0] - middle[0], row[k][1] - middle[1]) ? i : k), 0), i = Math.max(1, Math.min(row.length - 2, near)), [a, b] = [row[i - 1], row[i + 1]]; assert.ok(sign.rows.length === 1 && row.length > 8 && askew(b[0] - a[0], b[1] - a[1]) < 3, `${says}: ${askew(b[0] - a[0], b[1] - a[1]).toFixed(1)} degrees askew`); }
    // and it goes as the hand goes: the line fades, and nothing is told of any more
    T.lift(); S.frames(30); assert.ok(T.shown.at(-1) === null && S.parts.stage.upright() === null && !S.disc.moving(), `${says}: with the hand gone it goes`);
  }
  assert.ok(seen.p > 1 && seen.n > 4 && seen.ends > 4, JSON.stringify(seen));
});

test('it goes with the picture through every moment of an exposure, and a ring stays round', () => {
  for (const [sig, how, kind] of [['*642', {}, 'n'], ['3333', { tile: 0.24 }, 'ends'], ['442', {}, 'ends'], ['*332', { tile: 0.44 }, 'n'], ['532', { tile: 0.1 }, 'ends']]) {
    const { S, sign } = turnedTo(sig, how, kind), f = S.picture().f, laid = layOn(sign, f, W, H), strips = stripsOf(laid, f, W, H), px = (s, k) => [((s[6 * k] + s[6 * k + 3]) / 2 + 1) * (W / 2), (1 - (s[6 * k + 1] + s[6 * k + 4]) / 2) * (H / 2)];
    assert.equal(strips.length, sign.rows.length + sign.rings.length);
    sign.rows.forEach((row, i) => row.forEach((q, k) => { const [x, y] = px(strips[i], k); assert.ok(Math.hypot(x - q[0], y - q[1]) < 0.05, `${sig}: place ${k} of the line is ${Math.hypot(x - q[0], y - q[1])} px beside`); }));
    // (told of a picture that a hand has turned on: each of its places goes as the pattern under it does)
    const g = pictureOn({ ...S.told, hand: { ...S.told.hand, by: mul([Math.cos(0.1), -Math.sin(0.1), 0, Math.sin(0.1), Math.cos(0.1), 0, 0, 0, 1], S.told.hand.by) } }, S.m.kind, S.pane), on = stripsOf(laid, g.f, W, H);
    laid.rings.forEach((p, i) => { const s = on[sign.rows.length + i], c = g.at(p); for (let k = 0; k < s.length / 6; k++) { const [x, y] = px(s, k); assert.ok(Math.abs(Math.hypot(x - c[0], y - c[1]) - 13) < 0.02, `${sig}: a ring is ${Math.hypot(x - c[0], y - c[1]).toFixed(2)} px large there`); } });
    laid.rows.forEach((row, i) => row.forEach((p, k) => { const [x, y] = px(on[i], k), c = g.at(p); assert.ok(Math.hypot(x - c[0], y - c[1]) < 0.05, `${sig}: and turned on it is ${Math.hypot(x - c[0], y - c[1])} px beside`); }));
    for (const s of on) assert.ok(s.every(Number.isFinite) && s.every((v, i) => i % 3 !== 2 || Math.abs(v) === 2.9000000953674316 || Math.abs(Math.abs(v) - 2.9) < 1e-6));
  }
});

test('on the Pattern itself, and beside what lies open under a hand on that, the stage and the Pattern each show only what is theirs', () => {
  const T = turnedTo('*642', {}, 'n'), { S } = T; assert.ok(S.disc.turnSign().elsewhere, 'the hand is on the stage');
  T.lift(); S.frames(30); S.toEnd(); S.frames(60); const { shown } = T, { length } = shown;
  const mid = [S.disc.cx(), S.disc.cy()], at = (a) => [mid[0] + 200 * Math.cos(a), mid[1] - 200 * Math.sin(a)];
  S.say('pointerdown', 1, at(0.3), SHIFT); for (let i = 1; i <= 60; i++) { S.say('pointermove', 1, at(0.3 + i * DEG), SHIFT); S.frames(); }
  assert.ok(shown.length === length && !(S.disc.turnSign()?.elsewhere), 'at the end the Pattern has the hand, and its own sign');
});
