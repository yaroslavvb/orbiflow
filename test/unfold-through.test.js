// One press of Unfold goes through the tile to the pattern (his note of Thu 10 Dec 2026, 17:29: "To unfold and
// tile, it requires two presses of a button. Make it so that it's just a single press. Maybe there is like a pause in
// the middle before the tiling, but it should happen autonomously"). The legs a press plays, as the view asks for them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeToPattern, TILE_REST_MS, OPEN_HOLD_MS, holdLeft, scrubRest } from '../src/unfoldview.js';
import { createSyncMonitor } from '../src/vsync.js';
import { enhanceRange } from '../src/vendor/folding/timeline.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { flag, flagDefs } from '../src/flags.js';

const lay = { a: 0.45 };

test('Unfold counts a blocked scrub but leaves a stationary thumb at rest', () => {
  for (const hz of [60, 90, 120]) for (const gap of [155, 175, 205, 239]) {
    for (const blocked of [true, false]) {
      const mon = createSyncMonitor();
      let next, t = 1000;
      const watch = scrubRest(() => mon.rest('surface'), cb => {
        assert.equal(next, undefined);
        next = cb;
        return 1;
      }, () => { next = undefined; });
      const beat = at => { const cb = next; next = undefined; cb(at); };
      const draw = () => {
        const id = mon.frame('surface', t, hz, 1);
        mon.ended(id, t + 1.5);
        watch.drawn(t);
      };
      for (let i = 0; i < 9; ++i) {
        t += 1000 / hz;
        draw();
        beat(t); // The callback for the same display frame is not an idle frame.
      }
      if (blocked) {
        beat(t + gap); // One late callback cannot excuse a stall.
      } else {
        for (let i = 1; i <= 3; i++) beat(t + i * 1000 / hz);
        assert.equal(next, undefined);
      }
      t += gap;
      draw();
      assert.equal(mon.stats().skips > 0, blocked, `${hz} Hz after ${gap} ms, blocked=${blocked}`);
      watch.clear(); // Starting playback or closing the view cancels the observer.
      assert.equal(next, undefined);
    }
  }
});

const shape = (pts) => pts.map((p) => (p.rest ? `rest ${p.rest}` : `to ${p.j}`)).join(', ');

test('from the surface one press is three legs: to the tile, a rest there, on to the pattern', () => {
  const pts = routeToPattern(lay, 0, true);
  assert.equal(shape(pts), `to 0.45, rest ${TILE_REST_MS}, to 1`);
  assert.ok(pts[0].gather === 1 && pts[2].gather === 1, 'both legs at their own pace');
  // part of the way up the fold the press goes on the same way
  assert.equal(shape(routeToPattern(lay, 0.2, true)), `to 0.45, rest ${TILE_REST_MS}, to 1`);
});

test('the rest is a rest one sees, and short: between half a second and a second and a half', () => {
  assert.ok(TILE_REST_MS >= 500 && TILE_REST_MS <= 1500, `the rest: ${TILE_REST_MS} ms`);
  assert.ok(TILE_REST_MS >= OPEN_HOLD_MS, 'no shorter than the wait before the first play');
});

test('from the tile, or past it, a press plays the one leg to the pattern, with no rest', () => {
  assert.equal(shape(routeToPattern(lay, 0.45, true)), 'to 1');
  assert.equal(shape(routeToPattern(lay, 0.7, true)), 'to 1');
  assert.ok(routeToPattern(lay, 0.45, true).every((p) => !p.rest));
});

test('at the pattern a press makes the copies once more: back onto the tile, quickly, and out again', () => {
  const pts = routeToPattern(lay, 1, true);
  assert.equal(shape(pts), 'to 0.45, to 1');
  assert.ok(pts[0].gather > 1, 'the copies are gathered faster than they were made');
});

test('a press just short of a closed pattern finishes it, and only the endpoint replays', () => {
  const closed = { ...lay, exactPattern: true };
  assert.equal(shape(routeToPattern(closed, 0.99999)), 'to 1');
  assert.equal(shape(routeToPattern(closed, 1)), 'to 0.45, to 1');
  assert.equal(shape(routeToPattern(lay, 0.99999)), 'to 0.45, to 1', 'ordinary stop tolerance');
});

test('the address keeps a partial layer distinct from Pattern on reopening', () => {
  const m = makeModel(parseSignature('*642'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const opts = { prints: ['jets'], defaultTabOf: () => 'pattern', eye0: { az: 0, el: 0, zoom: 1 } };
  const state = {
    m, viewOf, fresh: {}, L: build(viewOf()), chartKind: 'disc', print: { kind: 'jets', theta: [0, 0, 0] },
    patZoom: 1, sel: [], mainTab: 'surface', defaultTabOf: opts.defaultTabOf, decomposing: false,
  };
  for (const j of [0, 0.5, 0.9312, 0.9994, 0.9995, 0.99999, 1 - Number.EPSILON, 1]) {
    const hash = fullAddress({ ...state, unfPos: j }), read = lookOf(hash, m, opts).unf;
    assert.equal(read, j >= 0.9995 ? j : Math.round(j * 1000) / 1000);
    assert.equal(fullAddress({ ...state, unfPos: read }), hash);
  }
});

test('a surface that is its own tile (a kaleidoscope: no fold) has the one leg, and no rest', () => {
  assert.equal(shape(routeToPattern({ a: 0 }, 0, true)), 'to 1');
});

test('a surface that is not cut, with a first leg from the page\'s figure: to the tile and on to the pattern, with no rest between', () => {
  // (his note of Fri 11 Dec 2026, 18:11, on ∗532: "drop the little pause ... the pause only needs for the surfaces
  //  where I need to do some cuts")
  const pts = routeToPattern(lay, 0, true, false);
  assert.equal(shape(pts), 'to 0.45, to 1');
  assert.ok(pts.every((p) => !p.rest) && pts.every((p) => p.gather === 1), 'each leg at its own pace, and nothing waits');
  assert.equal(shape(routeToPattern(lay, 0.2, true, false)), 'to 0.45, to 1');
  // (from the tile on, and at the pattern, it is as every surface's)
  assert.equal(shape(routeToPattern(lay, 0.45, true, false)), 'to 1');
  assert.equal(shape(routeToPattern(lay, 1, true, false)), 'to 0.45, to 1');
  // (with the flag off the press still stops at the tile)
  assert.equal(shape(routeToPattern(lay, 0, false, false)), 'to 0.45');
  // (a surface that is cut rests, said or not)
  assert.equal(shape(routeToPattern(lay, 0, true, true)), shape(routeToPattern(lay, 0, true)));
});

test('with the flag off the press stops at the tile, as it did', () => {
  assert.equal(shape(routeToPattern(lay, 0, false)), 'to 0.45');
  assert.equal(shape(routeToPattern(lay, 0.45, false)), 'to 1');
});

test('the flag is on as the page ships, and has a line that says what it does', () => {
  assert.equal(flag('unfold.through'), true);
  const row = flagDefs()['unfold.through'];
  assert.ok(row && row.def === true && /one press/i.test(row.desc || ''), 'the flag is listed with its words');
});

test('the hold before the first play is counted from the press: a sheet that takes longer to make does not move any later, until the making takes most of it', () => {
  assert.equal(holdLeft(0), OPEN_HOLD_MS);
  assert.equal(130 + holdLeft(130), OPEN_HOLD_MS);
  assert.equal(300 + holdLeft(300), OPEN_HOLD_MS);
  assert.ok(holdLeft(2000) >= 150, 'and the picture is drawn before it moves');
});

test('only a stationary tap on the end cap finishes a closed pattern from inside the thumb grab zone', () => {
  // Thumb 22 px wide, track from x = 11 to x = 211, thumb centre at x = 210.
  for (const pointerType of ['mouse', 'pen', 'touch']) {
    const rail = Object.assign(new EventTarget(), {
      hasAttribute: (k) => k === 'data-scrub', setAttribute() {}, removeAttribute() {},
      getBoundingClientRect: () => ({ left: 0, width: 222 }),
    });
    const input = Object.assign(new EventTarget(), { parentElement: rail, min: '0', max: '1' });
    let closed = true;
    const undo = enhanceRange(input, () => closed);
    const send = (type, clientX) => rail.dispatchEvent(Object.assign(new Event(type), { pointerType, pointerId: 1, button: 0, clientX, clientY: 10 }));
    function gesture(x, moves = [], end = 'pointerup') {
      input.value = '0.995';
      send('pointerdown', x);
      assert.equal(input.value, '0.995', `${pointerType}: press alone keeps the thumb in place`);
      for (const at of moves) send('pointermove', at);
      send(end, x);
      return Number(input.value);
    }
    assert.equal(gesture(211), 1);
    assert.equal(gesture(210), 0.995, 'just short of the end');
    assert.equal(gesture(219, [182, 219]), 0.995, 'dragged away and back');
    assert.equal(gesture(219, [], 'pointercancel'), 0.995);
    assert.equal(gesture(219, [], 'lostpointercapture'), 0.995);
    closed = false;
    assert.equal(gesture(219), 0.995, 'ordinary rail still grabs the thumb');
    undo();
  }
});
