// The hand reports one similarity per frame in CSS pixels. The projection
// decides how a drag moves its model, and every edit joins the same shutter
// timeline. Optical zoom never alters the surface or its symmetries.
import { contacts } from './input/contacts.js';
import { wheel } from './input/wheel.js';
import { minus, mul } from './math.js';

// Move the model straight from q back to p. Every address in the hyperbolic
// plane has a fixed orientation. Consecutive slides then cancel at a shared
// endpoint, so a closed drag returns exactly to its initial heading.
function carry(G, p, q) {
  if (G.sgn >= 0) return (t) => G.translate(G.mix(p, q, t), p);
  const base = G.lift(p);
  return (t) => mul(base, G.inverse(G.lift(G.mix(p, q, t))));
}

export function input(canvas, state, eye, reset) {
  const midpoint = () => eye.view().center;

  function gesture({ from, to, scale, angle }, source = 'drag') {
    const { projection, chartParameter: radial, scene } = state,
      { center, radius } = eye.view();
    const local = ([x, y]) => [(x - center[0]) / radius, (center[1] - y) / radius];
    const point = (z) => projection.toModel(z, radial?.value);
    const allowed = (z) => projection.edge(z) > (radial?.inset ?? 0.002);
    const [dx, dy] = minus(to, from);
    // When the picture itself pans, the finger stays on the same chart point.
    let a = local(from),
      b = projection.pans ? a : local(to);
    // A coast should not get stranded outside the chart. Preserve its
    // screen displacement, using a safe anchor when the old one leaves.
    if (!allowed(a) || !allowed(b)) {
      a = [0, 0];
      b = [dx / radius, -dy / radius];
    }
    // Compress unusually large deltas without crossing a finite rim.
    for (let i = 0; i < 16 && !allowed(b); i++) b = b.map((x) => x / 2);
    if (Math.hypot(dx, dy) > 1e-7) {
      if (projection.pans) eye.shift(dx, dy, source);
      else eye.transform(projection.slide?.(a, b) ?? carry(scene.G, point(a), point(b)), source);
    }
    // Positive screen angle is clockwise. A model's y axis points up.
    if (angle && !projection.level) eye.turn(radial ? scene.G.origin : point(b), angle);
    if (scale !== 1) eye.zoom(scale, radial ? center : to);
  }

  const touch = contacts(canvas, gesture);
  const scroll = wheel(canvas, gesture, touch, midpoint);
  canvas.addEventListener('pointerdown', scroll.stop);
  canvas.addEventListener('dblclick', (e) => {
    e.preventDefault();
    reset();
  });
  for (const type of ['contextmenu', 'selectstart']) canvas.addEventListener(type, (e) => e.preventDefault());

  return {
    step(now, dt) {
      const active = touch.step(now, dt);
      return scroll.step(now, dt) || active;
    },
    stop() {
      touch.stop();
      scroll.stop();
    },
    turnBy: scroll.turnBy,
    zoomTo: (z) => scroll.zoomBy(Math.log(z / eye.view().zoom)),
  };
}
