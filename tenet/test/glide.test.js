// What the picture does when the hand has let it go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ZOOM_RUN_TAU } from '../../src/release.js';
import { createGlide } from '../stage/glide.js';

const MS = 1000 / 60;
/** Every picture until it stands still. */
function play(glide, ms = MS) {
  const all = [];
  while (glide.on && all.length < 1000) all.push(glide.step(ms));
  return all;
}
const sum = (all, key) => all.reduce((s, one) => s + one[key], 0);

test('a notch of the wheel goes out whole, over some pictures, and starts and stops eased', () => {
  for (const ms of [MS, MS / 2, 50]) {
    const glide = createGlide();
    glide.zoom(0.14);
    const all = play(glide, ms);
    assert.ok(Math.abs(sum(all, 'zoom') - 0.14) < 1e-12);
    assert.ok(all.length * ms > 200 && all.length * ms < 700, `${all.length * ms} ms`);
    if (ms > 20) continue;
    const steps = all.map(({ zoom }) => zoom), most = Math.max(...steps);
    assert.ok(most < 0.025, 'no picture is more than 2.5 % larger than the last'); assert.ok(steps[0] < most / 2 && steps.at(-1) < most / 5);
  }
});
test('notches add up, and one the other way takes back what is left', () => {
  const glide = createGlide(), all = [];
  for (let i = 0; i < 4; i++) { glide.zoom(0.14); all.push(glide.step(MS)); }
  glide.zoom(-0.56); assert.ok(glide.on && !glide.runs);
  assert.ok(Math.abs(sum([...all, ...play(glide)], 'zoom')) < 1e-12);
});
/** A hand that goes so many points a millisecond for `n` pictures, and lets go `rest` milliseconds after its last move. */
function flick(vx, vy, { n = 12, rest = 4 } = {}) {
  const glide = createGlide();
  for (let i = 0; i <= n; i++) glide.hand(vx * i * MS, vy * i * MS, 1000 + i * MS);
  glide.letGo(1000 + n * MS + rest);
  return glide;
}
test('a flick runs on the way the hand went, ever slower, about half a second of its speed', () => {
  const all = play(flick(1, -0.5)), x = sum(all, 'x');
  assert.ok(x > 400 && x < 600, String(x)); assert.ok(Math.abs(sum(all, 'y') + x / 2) < 1e-9);
  for (let i = 1; i < all.length; i++) assert.ok(all[i].x <= all[i - 1].x + 1e-9);
  assert.ok(all.at(-1).x < 0.35, 'it does not stop dead');
});
test('a hand that is slow, or that rests before it lets go, leaves the picture where it is', () => {
  assert.equal(flick(0.05, 0).on, false);
  assert.equal(flick(1, 0, { rest: 120 }).on, false);
  assert.equal(createGlide().on, false);
});
/** Two fingers in turns, as a screen tells of them: they go from `a` to `b` points apart in `ms` milliseconds, and their middle by (x, y). They leave `rest` ms after their last move, the second `later` ms after the first. */
function pinch(a, b, ms, { x = 0, y = 0, rest = 4, later = 12, then = () => {} } = {}) {
  const glide = createGlide(), at = (k, side) => { const p = Math.min(1, k * MS / ms); return [500 + x * p + side * (a + (b - a) * p) / 2, 400 + y * p]; };
  glide.pair(at(0, -1), at(0, 1), 1000);
  const n = Math.round(ms / MS);
  for (let k = 1; k <= n; k++) { glide.pair(at(k, -1), at(k - 1, 1), 1000 + k * MS, 7); glide.pair(at(k, -1), at(k, 1), 1000 + k * MS + 0.3, 8); }
  const about = glide.part(1000 + ms + rest, 700); then(glide, 1000 + ms + rest); glide.letGo(1000 + ms + rest + later);
  return { glide, about };
}
test('two fingers that part and leave zoom on, by as much as in Orbiflow, about the point that stood still between them', () => {
  const { glide, about } = pinch(120, 180, 150), all = play(glide), on = sum(all, 'zoom');
  assert.ok(Math.abs(about[0] - 500) < 1e-6 && Math.abs(about[1] - 400) < 1e-6);
  const speed = Math.log(180 / (120 + 60 * (150 - 90) / 150)) / 90; // over the last 90 ms
  assert.ok(Math.abs(on / (ZOOM_RUN_TAU * speed) - 1) < 0.1, `${on} and ${ZOOM_RUN_TAU * speed}`);
  assert.ok(Math.abs(all[0].zoom / MS / speed - 1) < 0.1, 'it goes on as fast as the fingers went');
  for (let i = 1; i < all.length; i++) assert.ok(all[i].zoom <= all[i - 1].zoom + 1e-9 && !all[i].x && !all[i].y);
  assert.ok(all.at(-1).zoom < 1e-3 && all.length * MS < 1600);
  const back = pinch(180, 120, 150); assert.ok(sum(play(back.glide), 'zoom') < -0.3);
  const aside = pinch(120, 180, 150, { x: -30 }); assert.ok(aside.about[0] > 540, `${aside.about}`); // the middle went left while they parted: what stood still lies to the right
});
test('two fingers that slide side by side leave a slide behind, and those that rest first leave nothing', () => {
  const all = play(pinch(150, 152, 150, { x: 90 }).glide); assert.ok(sum(all, 'x') > 200 && !sum(all, 'zoom'));
  assert.equal(pinch(120, 180, 150, { rest: 80 }).glide.on, false); assert.equal(pinch(120, 121, 150).glide.on, false);
});
test('a finger that stays on is a hand of its own: its flick is not the pinch', () => {
  assert.equal(pinch(120, 180, 150, { later: 90 }).glide.on, false);
  const flicks = (glide, t) => { for (let i = 0; i <= 12; i++) glide.hand(i * MS, 0, t + i * MS); };
  const all = play(pinch(120, 180, 150, { later: 12 * MS + 4, then: flicks }).glide); assert.ok(sum(all, 'x') > 400 && !sum(all, 'zoom'));
});
test('a press on a picture that has all but stopped does what it does on one that stands', () => {
  const glide = flick(1, 0); glide.step(MS); assert.ok(glide.fast);
  while (glide.fast) glide.step(MS);
  let left = 0; while (glide.on) left += glide.step(MS).x;
  assert.ok(left > 10 && left < 80, `${left}`); // points it still goes when a press counts again
});
test('a hand that comes down stops all of it', () => {
  const glide = flick(1, 0);
  glide.step(MS); assert.ok(glide.runs); glide.stop(); assert.equal(glide.on, false);
  glide.zoom(0.3); glide.stop(); assert.equal(glide.on, false);
});
