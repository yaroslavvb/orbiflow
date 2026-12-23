// The hand moves the view. For each picture it gives one drag, turn and zoom in CSS
// pixels, and the chart decides how the drag moves its model. A zoom only changes the
// lens, never the surface or its symmetries.
import { contacts } from './input/contacts.js';
import { wheel } from './input/wheel.js';
import { minus, mix, mul, range } from './math.js';

// Move the model straight from q back to p. In the hyperbolic plane go by the one
// frame that G.lift gives to each point. The slides of a closed drag then cancel, and
// the heading comes back to what it was. By G.translate it would come back turned.
function carry(G, p, q) {
  if (G.curvature >= 0) return (t) => G.translate(G.mix(p, q, t), p);
  const base = G.lift(p);
  return (t) => mul(base, G.inverse(G.lift(G.mix(p, q, t))));
}

export function input(canvas, state, eye, reset) {
  const midpoint = () => eye.view().center;

  function gesture({ from, to, scale, angle }, source = 'drag') {
    const { G } = state.scene;
    const { toModel, edge, slide, pans, centered, level, inset = 0.002 } = state.chart;
    const { center, radius } = eye.view();
    const local = ([x, y]) => [(x - center[0]) / radius, (center[1] - y) / radius];
    const allowed = (z) => edge(z) > inset;
    const [dx, dy] = minus(to, from);
    // A scroll holds no point. It goes from the middle in 32 small steps, so that one
    // twice as long goes twice as far, where a single step would leap at a rim.
    const doublings = source === 'wheel' ? 5 : 0;
    // When the picture itself pans, the finger stays on the same chart point.
    let a = local(from);
    let b = pans ? a : a.map((x, i) => mix(x, local(to)[i], 0.5 ** doublings));
    // A coast should not get stranded outside the chart. Preserve its
    // screen displacement, using a safe anchor when the old one leaves.
    if (!allowed(a) || !allowed(b)) {
      a = [0, 0];
      b = [dx / radius, -dy / radius];
    }
    // Compress unusually large deltas without crossing a finite rim.
    for (let i = 0; i < 16 && !allowed(b); i++) b = b.map((x) => x / 2);
    if (Math.hypot(dx, dy) > 1e-7) {
      const step = slide?.(a, b) ?? carry(G, toModel(a), toModel(b));
      if (pans) eye.shift(dx, dy, source);
      else eye.transform((t) => range(doublings).reduce((M) => mul(M, M), step(t)), source);
    }
    // Positive screen angle is clockwise. A model's y axis points up.
    if (angle && !level) eye.turn(centered ? G.origin : toModel(b), angle);
    if (scale !== 1) eye.zoom(scale, centered ? center : to);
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
    // The view once the short glides of the zoom and the turn have ended.
    goal() {
      const { zoom, turned } = eye.view();
      const left = scroll.left();
      return { zoom: eye.zoomFor(zoom * Math.exp(left.zoom)), turned: turned - left.turn };
    },
    turnBy: scroll.turnBy,
    zoomTo: (z) => scroll.zoomBy(Math.log(z / eye.view().zoom)),
  };
}
