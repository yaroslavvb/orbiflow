// The hand reports one similarity per frame in CSS pixels. Each projection
// decides how a slide moves its model, leaving all camera edits on the same
// shutter timeline. Optical zoom never alters the surface or its symmetries.
import { contacts } from './navigation/contacts.js';
import { wheel } from './navigation/wheel.js';
import { clamp } from './navigation/config.js';
import { compose, invIso, mul } from './math.js';

const mix = (a, b, t) => a + (b - a) * t;
const local = ([x, y], { center, radius }) => [(x - center[0]) / radius, (center[1] - y) / radius];

// Upper half-plane slides are affine maps of its complex coordinate.
// Translation along the real axis and dilation preserve the point at
// infinity. Build the inverse so the camera follows the finger.
function halfPlane([x, y], [u, v]) {
  return (t) => {
    const scale = (1 + y) / (1 + mix(y, v, t));
    const d = x - scale * mix(x, u, t),
      h = (d * d) / 2;
    const c = (scale + 1 / scale) / 2,
      s = (scale - 1 / scale) / 2;
    return mul([1, -d, d, d, 1 - h, h, d, -h, 1 + h], [1, 0, 0, 0, c, s, 0, s, c]);
  };
}

// Horizontal position is distance along the central geodesic. Move to
// the matching foot, change height there, then move back along the band.
function band([x, y], [u, v]) {
  const a = Math.PI / 2;
  const height = (q) => Math.asinh(Math.tan(q * a));
  const along = (d) => {
    const c = Math.cosh(d),
      s = Math.sinh(d);
    return [c, 0, s, 0, 1, 0, s, 0, c];
  };
  // A coast can carry its pivot far past the screen. At either end of
  // the band a tiny vertical displacement then requires exponentially
  // large, cancelling boosts. Move the pivot inwards, keeping the slide
  // length, and limit a single frame to six hyperbolic units.
  const run = clamp((x - u) * a, -6, 6);
  if (y === v) return (t) => along(t * run);
  return (t) => {
    const mid = clamp(mix(x, u, t / 2) * a, -3, 3);
    const d = clamp(height(y) - height(mix(y, v, t)), -6, 6);
    const c = Math.cosh(d),
      s = Math.sinh(d);
    return compose(along(mid + (t * run) / 2), [1, 0, 0, 0, c, s, 0, s, c], along((t * run) / 2 - mid));
  };
}

export function input(canvas, state, eye, reset) {
  const midpoint = () => eye.view().center;

  function gesture({ from, to, scale, angle }, source = 'drag') {
    const { chart, projection, chartParameter, scene } = state;
    const { G } = scene;
    const view = eye.view();
    const point = (p) => projection.toModel(p, chartParameter?.value);
    const allowed = (z) => projection.edge(z) > (chartParameter?.inset ?? 0.002);
    const dx = to[0] - from[0],
      dy = to[1] - from[1];
    const pixels = Math.hypot(dx, dy);
    let a = local(from, view),
      b = local(to, view);
    // A coast should not get stranded outside the chart. Preserve its
    // screen displacement, using a safe anchor when the old one leaves.
    if (!allowed(a) || !allowed(b)) {
      a = [0, 0];
      b = [dx / view.radius, -dy / view.radius];
    }
    if (pixels > 1e-7) {
      if (chart === 'peirce') eye.shift(dx, dy, source);
      else {
        // Compress unusually large deltas without crossing a finite rim.
        for (let i = 0; i < 16 && !allowed(b); i++) b = b.map((x) => x / 2);
        let slide;
        if (chart === 'uhp') slide = halfPlane(a, b);
        else if (chart === 'band') slide = band(a, b);
        else {
          // Assign a fixed orientation to every address. Consecutive
          // transforms then cancel at a shared endpoint, so a closed
          // drag in a disc returns exactly to its initial heading.
          const start = point(a),
            end = point(b);
          if (scene.kind === 'H') {
            const base = G.lift(start);
            slide = (t) => mul(base, invIso('H', G.lift(G.mix(start, end, t))));
          } else slide = (t) => G.translate(G.mix(start, end, t), start);
        }
        eye.transform(slide, pixels, source);
      }
    }
    if (angle && chart !== 'band') {
      // Positive screen angle is clockwise. A model's y axis points up.
      const pivot = chartParameter || !allowed(b) ? G.origin : point(chart === 'peirce' ? a : b);
      eye.turn(pivot, -angle);
    }
    if (scale !== 1 && Number.isFinite(scale)) {
      eye.zoom(scale, chartParameter ? midpoint() : to);
    }
  }

  const touch = contacts(canvas, gesture);
  const scroll = wheel(canvas, gesture, { busy: touch.held, catchMotion: touch.stop, midpoint });
  canvas.addEventListener('pointerdown', scroll.stop);
  canvas.addEventListener('dblclick', (e) => {
    e.preventDefault();
    reset?.();
  });
  for (const type of ['contextmenu', 'selectstart']) canvas.addEventListener(type, (e) => e.preventDefault());

  function stop() {
    touch.stop();
    scroll.stop();
    eye.cancel();
  }
  return {
    step(now, dt = 1 / 60) {
      const active = touch.step(now);
      return scroll.step(dt) || active;
    },
    stop,
    zoomBy: scroll.zoomBy,
    turnBy: scroll.turnBy,
    zoomTo: (z) => scroll.targetZoom(Math.log(z / eye.view().zoom)),
  };
}
