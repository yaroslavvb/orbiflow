// The way from an open Unfold to the scissors. His note of Thu 24 Dec 2026, 11:03: "When I start unfolding, the cut button disappears and is replaced by the layers. I need a better location for the cut
// button, so I can always activate it". The key keeps its place now, and at a press the shape folds up from where it stands and is cut then (unfoldview.js, foldUp; page-bar-keys.js).
// The class: from every place of the way, at rest and in a play, on a surface that is cut and on one that is its own tile; and whatever else a hand does before the shape is closed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { createUnfoldView } from '../src/unfoldview.js';
import { isFrameHandoverPending } from '../src/ahead.js';

const calm = { matches: false, addEventListener() {} };
function element(own = {}) {
  const attrs = new Map(), heard = new Map();
  return {
    style: { setProperty() {} }, dataset: {}, clientWidth: 800, clientHeight: 600, offsetTop: 540,
    addEventListener(type, f) { heard.set(type, [...(heard.get(type) || []), f]); },
    setAttribute: (k, v) => attrs.set(k, v), getAttribute: (k) => attrs.get(k) ?? null, hasAttribute: (k) => attrs.has(k), removeAttribute: (k) => attrs.delete(k),
    querySelectorAll: () => [], closest: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), focus() {},
    fire(type, more) { for (const f of heard.get(type) || []) f({ type, preventDefault() {}, stopPropagation() {}, ...more }); },
    ...own,
  };
}
/** Unfold as the page has it for a figure that its stage opens (page-guests.js), at the place `at` of its way. */
async function opened(at, whole = false, picture = () => null, nearer = 1) {
  const clock = fakeClock({ now: 1000 }).install(['timers', 'performance', 'frames']);
  const page = swapGlobals({ window: { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => calm } });
  const next = element(), scrub = element(), range = element({ min: 0, max: 1, value: 0 }), figure = element(), seen = [], told = [];
  const view = createUnfoldView({ root: element({ append() {} }), canvas: element(), nav: element(), next, scrub, range, under: [figure] }, {
    host: { torus: () => 'quotient', own: () => ({ ready: true, copies: 3, more: 1, whole, told: { geo: 'h' } }), makeOwn: () => false, canUnroll: () => true, picture, nearer: () => nearer, unroll: (j) => { if (j) { seen.push(j.t > 0 ? 1 - j.t : 1 + j.tile); told.push(j); } } },
  });
  const beat = async () => { clock.frame(); while (isFrameHandoverPending()) await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); };
  assert.equal(view.open('h:3.3.3.3', { at }), true);
  await beat();
  const until = async (is, most = 400) => { let n = 0; while (!is() && n < most) { await beat(); n++; } return n; };
  return { view, next, scrub, range, figure, seen, told, beat, until, close() { view.close({ now: true }); clock.uninstall(); page.restore(); } };
}

for (const whole of [false, true]) test(`from every place of the way the shape folds up, in little more than a second, and is shut as it stands closed${whole ? ' (one that is its own tile)' : ''}`, async () => {
  for (const at of [0.02, 0.2, 0.5, 0.7, 1]) {
    const u = await opened(at, whole);
    try {
      let done = 0;
      u.seen.length = 0;
      u.view.foldUp(() => { done++; assert.equal(u.view.isOpen(), false, `${at}: shut before the scissors come`); });
      assert.equal(done, 0, `${at}: not at a stroke`);
      const n = await u.until(() => done);
      assert.equal(done, 1, `${at}: the scissors come`);
      assert.ok(n >= 10 && n <= 75, `${at}: ${n} pictures`);
      // (every step of it is a small one, and it only goes one way)
      const steps = u.seen.slice(1).map((v, i) => u.seen[i] - v);
      assert.ok(steps.every((d) => d > -1e-9 && d < 0.2), `${at}: ${Math.min(...steps)} to ${Math.max(...steps)}`);
      await u.beat(); await u.beat();
      assert.equal(done, 1);
    } finally { u.close(); }
  }
});

test('on the closed shape, and at a second press, they come at once', async () => {
  const u = await opened(0), v = await opened(0.8);
  try {
    let done = 0;
    u.view.foldUp(() => { done++; });
    assert.deepEqual([done, u.view.isOpen()], [1, false]);
    v.view.foldUp(() => { done += 10; });
    await v.beat(); await v.beat();
    assert.equal(done, 1);
    v.view.foldUp(() => { done += 100; });
    assert.deepEqual([done, v.view.isOpen()], [101, false]);
    for (let i = 0; i < 90; i++) await v.beat();
    assert.equal(done, 101, 'and the first press brings nothing any more');
  } finally { v.close(); u.close(); }
});

test('at the tile the page is told whether the way goes on at once: there nothing is to be painted for what comes after it', async () => {
  for (const whole of [false, true]) {
    const u = await opened(0, whole);
    try {
      u.view.play('pattern');
      await u.until(() => u.view.pos() >= 1, 900);
      const at = u.told.filter((j) => j.t === 0 && j.tile === 0).map((j) => j.passes);
      assert.ok(u.view.pos() >= 1 && at.length > 0 && at.every((is) => is === whole), `${whole ? 'its own tile' : 'cut'}: ${at}`);
    } finally { u.close(); }
  }
});

test('in a play the shape turns back from where it is', async () => {
  const u = await opened(0.1);
  try {
    let done = 0;
    u.view.play('pattern');
    for (let i = 0; i < 20; i++) await u.beat();
    const j = u.view.pos();
    assert.ok(j > 0.1);
    u.view.foldUp(() => { done++; });
    await u.beat();
    assert.ok(u.view.pos() <= j + 1e-9);
    assert.ok((await u.until(() => done)) <= 75);
  } finally { u.close(); }
});

test('a hand that wants something else on the way keeps Unfold open, and no scissors come later', async () => {
  const wants = {
    'the strip is taken': (u) => u.view.to(0.6), 'it is paused': (u) => u.view.pause(), 'it is sent to the pattern': (u) => u.view.play('pattern'), 'it is sent to the shape': (u) => u.view.play('surface'),
  };
  for (const [name, want] of Object.entries(wants)) {
    const u = await opened(0.9);
    try {
      let done = 0;
      u.view.foldUp(() => { done++; });
      for (let i = 0; i < 6; i++) await u.beat();
      want(u);
      for (let i = 0; i < 900; i++) await u.beat();
      assert.deepEqual([done, u.view.isOpen()], [0, true], name);
    } finally { u.close(); }
  }
});

// (Escape, and Zip it up at once: that hides the page's figure, and its ball stands there. As Unfold's last picture had faded, the figure came back under the ball)
test('what hides the page\'s figure while the last picture of Unfold fades has the last word', async () => {
  let gone = 0;
  const last = element({ remove() { gone++; } }), u = await opened(1, false, () => last);
  try {
    u.view.close();
    await u.beat(); await u.beat();
    assert.deepEqual([u.view.isOpen(), gone, u.figure.style.opacity ?? ''], [false, 0, ''], 'its last picture fades over the closed figure, which stands there whole');
    u.figure.style.opacity = '0';
    for (let i = 0; i < 60; i++) await u.beat();
    assert.deepEqual([gone, u.figure.style.opacity], [1, '0']);
  } finally { u.close(); }
});

// (Three things that a reader found, Thu 24 Dec 2026. The whole of the zoom lies in the last fifth of the copies' way: from 11 times as near the picture went 2.5 times smaller from one frame to the next)
test('a Pattern that he has brought nearer goes home by small steps before it folds up', async () => {
  const smooth = (x) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };
  for (const near of [3.3, 11, 0.4]) {
    const u = await opened(1, false, () => null, near);
    try {
      let done = 0;
      u.seen.length = 0;
      u.view.foldUp(() => { done++; });
      const n = await u.until(() => done), size = u.seen.map((v) => Math.pow(near, smooth((v - 1 - 0.8) / 0.2))), most = Math.max(...size.slice(1).map((v, i) => Math.abs(Math.log(v / size[i]))));
      assert.equal(done, 1);
      assert.ok(most < 0.2, `${near} times as near: ${Math.exp(most).toFixed(2)} times from one picture to the next`);
      assert.ok(n <= 170, `${near} times as near: ${n} pictures`);
    } finally { u.close(); }
  }
});

test('where hardly a copy is out yet the shape begins to fold up at once', async () => {
  for (const at of [0.501, 0.52, 0.54]) {
    const u = await opened(at);
    try {
      let done = 0;
      u.seen.length = 0;
      u.view.foldUp(() => { done++; });
      const first = await u.until(() => u.seen.some((v) => v < 1));
      assert.ok(first <= 14, `${at}: ${first} pictures`);
      await u.until(() => done);
      assert.equal(done, 1);
    } finally { u.close(); }
  }
});

test('a hand on the rail stops it, and be it at the very place where a leg of the way ends', async () => {
  const u = await opened(1);
  try {
    let done = 0;
    u.view.foldUp(() => { done++; });
    for (let i = 0; i < 8; i++) await u.beat();
    u.scrub.fire('pointerdown', { button: 0, isPrimary: true, pointerId: 1, clientX: 400 });
    u.view.to(0.5);
    for (let i = 0; i < 200; i++) await u.beat();
    assert.deepEqual([done, u.view.isOpen(), u.view.pos()], [0, true, 0.5]);
  } finally { u.close(); }
});
