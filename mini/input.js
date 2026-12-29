// The hand moves the view. For each picture it gives one drag, turn and zoom in CSS
// pixels, and the chart decides how the drag moves its model. A zoom only changes the
// lens, never the surface or its symmetries.
import { contacts, locate } from './input/contacts.js';
import { wheel } from './input/wheel.js';
import { ORIGIN, apply, bearingOf, blend, minus, mul, range, sum, times } from './math.js';

export function input(canvas, state, eye, { reset, aim }) {
  // The hyperbolic picture is always the one that it began with, slid through its middle.
  // Then how it is turned depends on where it stands, not on the way there, and a round of
  // many strokes brings it back as it was. Such a slide is two half turns, one about the
  // middle and one half way to where the first middle is now. Keep that place, not so far
  // off that numbers fail, and begin anew after a turn. A chart with a slide of its own
  // keeps its depth here.
  let stand;
  function anew() {
    stand = { half: ORIGIN, depth: 0 };
  }

  // Move the model straight from q back to p, or on from there so many times as far.
  function carry(G, p, q, far) {
    if (G.curvature >= 0) return (t) => G.translate(G.mix(p, q, t), p);
    const from = stand.half;
    const back = G.turn(from);
    const to = G.norm(sum(apply(back, p), q));
    const half = G.norm(G.mix(from, to, far));
    stand.half = G.mix(ORIGIN, half, Math.min(1, 4 / G.dist(ORIGIN, half)));
    return (t) => mul(back, G.turn(G.mix(from, to, t)));
  }

  // What goes far enough without a finger aims Play. The view goes against the picture.
  let run; // how far the picture went lately in that way
  function steer(dx, dy) {
    run = sum(times(Math.exp(-Math.hypot(dx, dy) / 120), run), [-dx, dy]);
    if (Math.hypot(...run) <= 40) return;
    aim(bearingOf(run));
    run = [0, 0];
  }

  // The hand goes some `way`: across, down, by an angle and in log scale. A finger holds the
  // point of the picture that is under it. When it lets go the picture `runs` on past that
  // place as fast as it was, and a scroll does the same at the pointer. Two fingers hold no
  // point. They move the middle as far as they go, and so does everything where the chart
  // is too narrow far out. A turn and a zoom are about a place on the screen.
  let over; // whether the hand has been over the picture since it came down
  function gesture({ source, at, end, half, about, way: [dx, dy, angle, zoom], runs }) {
    const { scene, chart } = state;
    const { along, edge, slide, pans, centered, level, ball, inset = 0.002 } = chart;
    // What the hand moves is the model, or the ball that it lies on.
    const { G, toModel } = ball ?? { G: scene.G, toModel: chart.toModel };
    const { center, radius, zoom: scale, ball: turned } = eye.view();
    const through = ([x, y]) => [(x - center[0]) / radius, (center[1] - y) / radius];
    // Two fingers turn a ring or a rosette by their twist, and by their slide the more the farther they are
    // from its middle. Both together are the turn of a hand that holds it. Within 28 px of it a finger slips.
    // A flick goes round from where the finger was at the `end`, for the picture came after it some way behind.
    const round = along && !level;
    const place = through(round && runs ? end : at);
    const lever = radius * (round ? Math.hypot(...place) : 1); // px to a radian round, or to a radius along
    const share = round && half ? 1 / (1 + (lever / half) ** 2) : 0;
    const by = times((1 - share) / radius, [dx, -dy]);
    const slip = 28 / radius;
    const allowed = (z, margin = inset) => !!along || edge(z) > margin;
    // How far one can go from a place on the chart to another one.
    function upTo(from, to, margin) {
      let part = 0;
      for (let d = 1; d > 1e-7; d /= 2)
        if (part + d <= 1 && allowed(blend(from, to, part + d), margin)) part += d;
      return blend(from, to, part);
    }
    // A finger that holds a point takes it there in one step, and a band always goes in one.
    // All else goes in 32 small steps, so that a way twice as long goes twice as far, where a
    // single step would leap at a rim. Close to one even those can go so far that numbers fail,
    // so eight units in a picture have to do.
    function move(a, b, doublings = 0) {
      const before = { ...stand };
      const [p, q] = [a, b].map(toModel);
      const part = Math.min(1, 8 / 2 ** doublings / G.dist(p, q));
      const step = slide?.(a, b, slip, stand) ?? carry(G, p, G.mix(p, q, part), 2 ** doublings);
      if (eye.transform((t) => range(doublings).reduce((M) => mul(M, M), step(t)), source)) return;
      // Up a cusp the view goes only so deep. Go half as far then, and so on. A flick that just stood
      // there would leap once more when it has slowed down.
      stand = before;
      if (Math.hypot(...minus(a, b)) > 1e-7) move(a, blend(a, b, 0.5), doublings);
    }

    // On such a ball two fingers hold their point after all, and deep in a picture, for its middle is far away.
    const held = (!half || level || (ball && allowed(place)) || scale > 16) && !centered;
    if (!held || state.playing) anew();
    if (source === 'wheel') over = allowed(place);
    if (Math.hypot(dx, dy) > 1e-7) {
      if (pans) eye.shift(dx, dy, source);
      else {
        const doublings = level || (held && !runs) ? 0 : 5;
        // What was let go near the rim or beyond it runs on a little further in, and beside
        // the picture all goes by the middle. A strip goes by any place, and a ring has no middle.
        const near = runs && source !== 'wheel' ? upTo([0, 0], place, 0.1) : place;
        const a = along ? place : held && (over || !runs) ? near : [0, 0];
        const b = sum(a, times(0.5 ** doublings, by));
        // Over the rim a finger holds the last point that it had, and takes it up again where
        // it comes back. One from outside takes hold only when it is there.
        if (allowed(a)) move(a, upTo(a, b), doublings);
        else if (allowed(b) && over) move(upTo(b, a), b);
        over ||= !runs && (allowed(a) || allowed(b));
      }
      // A flick turns Play. Some pictures only go along or round. In the others Play takes the way of the model in
      // the middle, and how the ball under it was turned decides which that is.
      const [x, y] = minus(...[by, [0, 0]].map((z) => chart.toModel(z, turned)));
      const way = times(Math.hypot(dx, dy) / Math.hypot(x, y), [x, -y]);
      const [ahead, up] = along ? [lever * along(place, sum(place, by), slip), 0] : way;
      if (runs && state.playing && (along || !slide)) steer(ahead, up);
    }
    // Positive screen angle is clockwise. A model's y axis points up. A picture that pans
    // has the same point of the chart under the fingers as before.
    const now = runs ? at : sum(at, [dx, dy]);
    const still = about && allowed(through(about)) ? about : now;
    const there = through(still);
    const pivot = pans ? minus(there, by) : there;
    if (angle && !level && (allowed(pivot) || source === 'wheel')) {
      eye.turn(toModel(centered || !allowed(pivot) ? [0, 0] : pivot), angle * (share || 1));
      anew();
    }
    // A ball stays in the middle of the screen, and a band at its height. There the model
    // slides back under the fingers. Play has every picture by its middle.
    if (zoom) {
      const stays = level || (scene.G.curvature > 0 && !pans);
      eye.zoom(Math.exp(zoom), stays || (state.playing && !pans) ? center : still);
      const then = times(radius / eye.view().radius, there);
      if (stays && !state.playing && allowed(there) && allowed(then)) move(there, then);
    }
  }

  const touch = contacts(canvas, gesture);
  const scroll = wheel(canvas, gesture, touch, () => eye.view().center);
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    scroll.stop();
    over = false;
    run = [0, 0];
    // A stroke from near the middle goes straight, whatever was before.
    const { center, radius } = eye.view();
    if (Math.hypot(...minus(locate(canvas, e), center)) < radius / 4) stand.half = ORIGIN;
    // A field would keep the focus, for the default of a touch is prevented below.
    globalThis.document?.activeElement?.blur();
  });
  // So does a scroll after a rest.
  let scrolled = 0;
  canvas.addEventListener('wheel', ({ timeStamp }) => {
    if (timeStamp - scrolled > 1200) [stand.half, run] = [ORIGIN, [0, 0]];
    scrolled = timeStamp;
  });
  canvas.addEventListener('dblclick', (e) => {
    e.preventDefault();
    reset();
  });
  // Without the last one iPadOS makes a double click of two quick taps, and waits for a long press.
  for (const type of ['contextmenu', 'selectstart', 'touchstart'])
    canvas.addEventListener(type, (e) => e.preventDefault(), { passive: false });

  function stop(hidden) {
    touch.stop(hidden);
    scroll.stop();
    run = [0, 0];
    anew();
  }
  stop();
  return {
    stop,
    step(now, dt) {
      const active = touch.step(now, dt);
      return scroll.step(now, dt) || active;
    },
  };
}
