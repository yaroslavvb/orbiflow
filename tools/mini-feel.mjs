#!/usr/bin/env node
// Do Orbiflow Mini and the full app feel the same under a hand? This plays the same fingers to the
// code of both (src/pattern-gestures.js and mini/input.js), with no browser, and prints where each
// picture comes to rest: how far its middle has gone in px and where to, how much larger it is, and
// how far it has turned. mini/test/gestures.js has the gestures, and the last column is what it
// says of the full app, which mini/test/feel.test.js holds Mini to.
//   node tools/mini-feel.mjs [--hz=120] [--rate=120]    pictures a second of Mini, and reports of a finger
import { parseArgs } from 'node:util';
import { fingers } from '../mini/test/kit.js';
import { gestures, ipad, outcome, played } from '../mini/test/gestures.js';
import * as H from '../src/hyp.js';

const { values } = parseArgs({
  options: { hz: { type: 'string', default: '120' }, rate: { type: 'string', default: '120' } },
});
const [hz, rate] = [+values.hz, +values.rate];

// The clock of the page, for the full app reads it.
let clock = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
const { attachPatternGestures } = await import('../src/pattern-gestures.js');

// The hand of the full app over a disc, with what src/page-camera.js does for it. It draws 60
// pictures a second on every screen.
function full({ ways, lifts }) {
  const { width, height } = ipad,
    R0 = 0.47 * height;
  const S = {
    V: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    home: [0, 0, 1],
    cx: width / 2,
    cy: height / 2,
    R: R0,
    zoom: 1,
  };
  const heard = {};
  const canvas = {
    addEventListener: (t, f) => (heard[t] ??= []).push(f),
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
    style: {},
  };
  const D = {
    kind: 'H',
    chart: 'disc',
    scaleE: 100,
    lockY: false,
    toPoint(x, y) {
      const u = (x - S.cx) / S.R,
        v = (S.cy - y) / S.R;
      return u * u + v * v < 0.9998 ? { z: [u, v], p: H.fromDisc(u, v) } : null;
    },
  };
  const rect = { left: 0, top: 0, width, height };
  const none = () => {},
    no = () => false;
  attachPatternGestures(
    canvas,
    D,
    {
      getRect: () => rect,
      getWheelRect: () => rect,
      invalidateRect: none,
      getRpx: () => S.R,
      getCx: () => S.cx,
      getCy: () => S.cy,
      geom: () => ({
        chart: 'disc',
        S: S.R,
        Rpx: S.R,
        cx: S.cx,
        cy: S.cy,
        W: width,
        H: height,
        originScale: S.R / 2,
        deep: null,
      }),
      scaleAt: () => S.R / 2,
    },
    {
      onPan(from, to, more, anew) {
        const a = H.fromDisc(...from),
          b = H.fromDisc(...to);
        if (!(a[2] >= 1) || !(b[2] >= 1)) return false;
        const step = H.straightStep(anew ? a : S.home, a, b);
        S.V = H.mul(step.S, S.V);
        S.home = anew === true ? [0, 0, 1] : step.mid;
        return true;
      },
      onTurn(p, a, held) {
        S.V = H.mul(H.turnAbout(p, a), S.V);
        // Two fingers that hold the picture leave home where it stands.
        if (!held) S.home = [0, 0, 1];
      },
      onZoom(f, x, y) {
        const next = Math.max(0.35, S.zoom * f),
          k = next / S.zoom;
        if (Math.abs(next - S.zoom) < 1e-9) return false;
        if (Number.isFinite(x)) {
          S.cx = x + k * (S.cx - x);
          S.cy = y + k * (S.cy - y);
        }
        S.zoom = next;
        S.R = R0 * next;
        return true;
      },
      onTap: none,
      onPanEnd: none,
      onMotion: none,
      onReset: none,
      isWheelZoomKey: no,
      isPainting: no,
      onPaintStart: none,
      onPaintMove: none,
      onPaintEnd: none,
    },
  );
  const events = fingers(ways, lifts, rate),
    start = 100,
    tick = 1000 / 60;
  for (clock = start + tick; events.length || clock < start + 5000; clock += tick) {
    const now = clock;
    while (events.length && start + events[0][0] + 8 <= now) {
      const [ms, type, pointerId, x, y] = events.shift();
      clock = start + ms + 8;
      const e = {
        type: 'pointer' + type,
        pointerId,
        pointerType: 'touch',
        button: 0,
        buttons: type === 'up' ? 0 : 1,
        clientX: x + width / 2,
        clientY: y + height / 2,
        timeStamp: start + ms,
        target: canvas,
        isPrimary: true,
        preventDefault: none,
        stopPropagation: none,
      };
      for (const f of heard[e.type] ?? []) f({ ...e, getCoalescedEvents: () => [e] });
    }
    clock = now;
    D.step(now, tick);
  }
  const show = (p) => {
    const [u, v] = H.toDisc(H.apply(S.V, p));
    return [S.cx + S.R * u, S.cy - S.R * v];
  };
  return outcome({
    middle: [S.cx, S.cy],
    radius: S.R,
    points: [
      [0, 0, 1],
      [1e-6, 0, 1],
    ].map(show),
  });
}

const say = ([gone, to, zoom, turned]) =>
  `${gone.toFixed(0)} px to ${to.toFixed(0)}°, ×${zoom.toFixed(2)}, ${turned.toFixed(1)}°`;
console.table(
  Object.entries(gestures).map(([gesture, g]) => ({
    gesture,
    'the full app': say(full(g)),
    [`Mini at ${hz}`]: say(played(g, { hz, rate })),
    'as the test has it': g.full ? say(g.full) : '',
  })),
);
