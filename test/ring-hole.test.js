// ring-hole.test.js — a hand that is drawn through the hole of a ring, a flat strip's or a tube's (src/hand-chart.js, roundBy). Over the ring a hand turns it by the angle that it goes round the middle, for what it holds stays under it. In the hole it holds nothing; and by the angle
// alone a finger that went by 8 px beside the middle whipped the whole ring round by 74 degrees in one picture, and all of it was plain circles for a moment. Found in a pass over the page, Wed 30 Dec 2026 (Hub #664 and #673).
// The page's own camera, charts and hand, by a clock turned by hand (_pattern-hand.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { patternUnder } from './_pattern-hand.js';

const DEG = Math.PI / 180, SIZES = { phone: [443, 771], laptop: [1717, 908] }, TUBES = ['ff', 'fx', 'f*', '22f'];
/** The surface on its ring: `at()`, how far round that has gone, degrees, as a clock goes; `hole()`, px; and the radius where the strip has its middle line. */
function ringOf(sig, size, len = null) {
  const S = patternUnder(sig, { chart: 'ring', size, slides: TUBES.includes(sig) }), flat = S.m.kind === 'E', { openHand } = S.parts, { moved } = openHand; let slid = 0;
  if (len) S.slide('len', S.sliders()[0][1], len, true);
  if (!flat) openHand.moved = (M) => { slid += Math.asinh(M[2]); moved(M); };
  S.frames(4);
  const G = () => (flat ? S.disc.euclidGeom() : S.disc.hypGeom());
  return Object.assign(S, {
    at: () => (flat ? S.m.st.view[2] / G().ringKappa : slid * G().rn) / DEG,
    hole: () => (flat ? G().ringMid * Math.exp(-1.5 / G().ringKappa) : G().Rpx * G().hole), mid: () => (flat ? G().ringMid : G().Rpx * Math.exp((-G().rn * Math.PI) / 2)),
  });
}
/** A hand goes along `way`, a place for each picture, stays and lifts. → what the ring turned in each picture; and what it did after the lift */
function drawn(S, way, more, stay = 14) {
  const steps = []; let was = S.at(); const frame = (type, xy) => { if (type) S.say(type, 1, xy, more); S.frames(); const now = S.at(); steps.push(now - was); was = now; };
  way.forEach((xy, i) => frame(i ? 'pointermove' : 'pointerdown', xy)); for (let i = 0; i < stay; i++) frame();
  const n = steps.length; frame('pointerup', way.at(-1)); for (let i = 0; i < 90; i++) frame();
  return { held: steps.slice(0, n), after: steps.slice(n) };
}
const most = (steps) => Math.max(...steps.map(Math.abs)), sum = (steps) => steps.reduce((a, b) => a + b, 0);
/** Straight across, `px` a picture, `past` the middle by so many px. */
const across = (S, px, past, reach, to = reach) => { const [cx, cy] = [S.disc.cx(), S.disc.cy()], way = []; for (let x = -reach; x <= to; x += px) way.push([cx + x, cy + past]); return way; };
const HANDS = { finger: { pointerType: 'touch' }, pencil: { pointerType: 'pen' }, mouse: { pointerType: 'mouse' }, 'mouse with Shift': { pointerType: 'mouse', shiftKey: true } };

test('drawn through the hole a ring turns no faster than under a hand on the edge of the hole that goes as fast: every flat strip and every tube, every hand, on a phone and on a laptop, near and far', () => {
  for (const [device, size] of Object.entries(SIZES)) for (const sig of [...EUCLID_FRIEZES, ...TUBES]) for (const [name, more] of Object.entries(HANDS)) for (const px of device === 'phone' ? [6, 12, 24] : [24]) for (const past of [0, 3, 8, 15, 30]) {
    const S = ringOf(sig, size), reach = Math.min(150, 0.42 * Math.min(...size)), { held } = drawn(S, across(S, px, past, reach), more);
    // (a hand's own smoothing may have it go on a little faster than it went, and a stop pulls a turn with Shift to itself)
    const due = px / S.hole() / DEG;
    assert.ok(most(held) <= 1.15 * due + (name.includes('Shift') ? 3 : 0), `${sig} on a ${device}, a ${name}, ${px} px a picture, ${past} px beside the middle: ${most(held).toFixed(1)} degrees in one picture, where the edge of the hole would go ${due.toFixed(1)}`);
    // (and the nearer to the middle, the less: right through it, nothing)
    if (!past) assert.ok(Math.abs(sum(held)) < 0.5, `${sig}, a ${name}: ${sum(held).toFixed(1)} degrees by a hand that went right through the middle`);
  }
});

test('and at every Length of a tube, and brought nearer', () => {
  for (const sig of TUBES) for (const [len, zoom] of [[0.8, 1], [1.3, 1], [5, 1], [7, 1], [2.4, 3], [0.8, 4]]) for (const past of [0, 3, 8]) {
    const S = ringOf(sig, SIZES.phone, len); S.parts.camera.setZoom(zoom); S.disc.setViewOffset(0, 0); S.disc.shiftBy(SIZES.phone[0] / 2 - S.disc.cx(), SIZES.phone[1] / 2 - S.disc.cy()); S.frames(2);
    const { held } = drawn(S, across(S, 12, past, 150), HANDS.finger), due = 12 / S.hole() / DEG;
    assert.ok(most(held) <= 1.15 * due, `${sig}, ${len} long, ${zoom} times, ${past} px beside the middle: ${most(held).toFixed(1)} degrees in one picture, where the edge of the hole, of ${S.hole().toFixed(0)} px, would go ${due.toFixed(1)}`);
  }
});

test('a hand that comes out on the other side holds what is under it then, and what it holds on the ring stays under it to the px, before the hole and after it', () => {
  for (const sig of ['22i', 'ii', 'ff', '22f']) for (const [name, more] of Object.entries(HANDS).slice(0, 3)) {
    const S = ringOf(sig, SIZES.phone), [cx, cy] = [S.disc.cx(), S.disc.cy()], r = 1.15 * S.hole(), wrap = (d) => ((d % 360) + 540) % 360 - 180, bearing = ([x, y]) => Math.atan2(x - cx, cy - y) / DEG;
    const goes = (way, hold) => { for (const xy of way) { S.say('pointermove', 1, xy, more); S.frames(); } S.frames(20); return hold && wrap(bearing(hold()) - bearing(way.at(-1))); };
    const line = (a, b, n = 10) => Array.from({ length: n }, (_, i) => a.map((v, k) => v + ((b[k] - v) * (i + 1)) / n)), A = [cx - r, cy + 9], B = [cx - 1.25 * r, cy - 40], C = [cx + 1.2 * r, cy + 9], D = [cx + 1.1 * r, cy + 60];
    S.say('pointerdown', 1, A, more); S.frames(); const first = S.hold(A);
    assert.ok(Math.abs(goes(line(A, B), first)) < 0.05, `${sig}, a ${name}: over the ring it has what it took hold of`);
    goes(line(B, A)); goes(line(A, C, 24)); const then = S.hold(C);
    assert.ok(Math.abs(goes(line(C, D), then)) < 0.05, `${sig}, a ${name}: and on the other side what is under it as it comes out`);
    S.say('pointerup', 1, D, more);
  }
});

test('a flick that lets go in the hole ends in no whirl: the ring runs on as fast as it went, and never faster', () => {
  for (const sig of ['22i', 'ff', '22f']) for (const name of ['finger', 'mouse']) for (const px of [8, 16, 28]) for (const past of [4, 10, 20, 50]) for (const end of [-30, -10, 0, 10, 30]) {
    const S = ringOf(sig, SIZES.phone), way = across(S, px, past, 9 * px - end, end), { held, after } = drawn(S, way, HANDS[name], 0), due = px / S.hole() / DEG;
    assert.ok(Math.max(most(held), most(after)) <= 1.15 * due, `${sig}, a ${name}, ${px} px a picture, let go ${end} px from the middle: ${most(held).toFixed(1)} and then ${most(after).toFixed(1)} degrees a picture, where the edge of the hole would go ${due.toFixed(1)}`);
  }
});

test('two taps in the hole and a drag at once leap nowhere, and a round that is made in the hole turns the ring that way', () => {
  for (const sig of ['22i', 'ff']) for (const type of ['mouse', 'touch']) for (const from of [[0, 0], [1, 0], [3, 2], [20, 3]]) for (const [dx, dy] of [[-6, 0], [-4, 5]]) {
    const S = ringOf(sig, SIZES.laptop), more = { pointerType: type }; let xy = [S.disc.cx() + from[0], S.disc.cy() + from[1]]; const tap = () => { S.say('pointerdown', 1, xy, more); S.frames(2); S.say('pointerup', 1, xy, more); };
    tap(); S.frames(5); tap(); S.frames(2); S.say('pointerdown', 1, xy, more); let was = S.at(), turn = 0;
    for (let i = 0; i < 24; i++) { xy = [xy[0] + dx, xy[1] + dy]; S.say('pointermove', 1, xy, more); S.frames(); turn = Math.max(turn, Math.abs(S.at() - was)); was = S.at(); }
    assert.ok(turn < 2, `${sig}, a ${type}, from ${from} beside the middle: ${turn.toFixed(0)} degrees in one picture`);
  }
  for (const sig of ['22i', 'ff']) for (const way of [1, -1]) {
    const S = ringOf(sig, SIZES.phone), r = 0.6 * S.hole(), round = Array.from({ length: 49 }, (_, i) => [S.disc.cx() + r * Math.sin((way * i * Math.PI) / 24), S.disc.cy() - r * Math.cos((way * i * Math.PI) / 24)]), { held } = drawn(S, round, HANDS.finger);
    assert.ok(way * sum(held) > 100 && way * sum(held) < 160, `${sig}: once round at ${r.toFixed(0)} px turned it by ${sum(held).toFixed(0)} degrees`);
  }
});
