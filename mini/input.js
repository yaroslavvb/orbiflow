// The hand moves the view. For each picture it gives one drag, turn and zoom in CSS
// pixels, and the chart decides how the drag moves its model. A zoom only changes the
// lens, never the surface or its symmetries.
import { heldIn } from './charts.js';
import { contacts, locate } from './input/contacts.js';
import { allowed, dragger, upTo } from './input/drag.js';
import { wheel } from './input/wheel.js';
import { through } from './lens.js';
import { bearingOf, minus, sum, times } from './math.js';

// How far round the middle it is from one place to another, clockwise. Within r of it a finger slips.
const sweep = ([x, y], [u, v], r) => Math.atan2(y * u - x * v, Math.max(x * u + y * v, r * r));

export function input(canvas, state, eye, { reset, aim }) {
  const { drag, forget, straighten } = dragger(state, eye);

  // What goes far enough without a finger aims Play.
  let run; // how far the picture went lately in that way
  function steer(dx, dy) {
    run = sum(times(Math.exp(-Math.hypot(dx, dy) / 120), run), [dx, -dy]);
    if (Math.hypot(...run) <= 40) return;
    aim(bearingOf(run));
    run = [0, 0];
  }

  // How far a hand turns a picture that only goes round, in so many steps. Two fingers do so by their twist, and by
  // their slide the more the farther they are from its middle. Both together are the turn of a hand that holds it. A
  // flick goes round from where the finger was at the `end`, for the picture came after it some way behind.
  function roundBy({ at, end, half, way: [dx, dy, angle], runs }, view, steps) {
    const place = through(view, runs ? end : at);
    const lever = view.radius * Math.hypot(...place); // px to a radian
    const share = half ? 1 / (1 + (lever / half) ** 2) : 0;
    const by = times((1 - share) / view.radius / steps, [dx, -dy]);
    const arc = steps * sweep(place, sum(place, by), 28 / view.radius);
    if (runs && state.playing) steer(lever * arc, 0);
    return arc + angle * (share || 1);
  }

  // The hand goes some `way`: across, down, by an angle and in log scale. A finger holds the
  // point of the picture that is under it. When it lets go the picture `runs` on past that
  // place as fast as it was, and a scroll does the same at the pointer. Two fingers hold no
  // point. They move the middle as far as they go, and so does everything where the chart
  // is too narrow far out. A turn and a zoom are about a place on the screen.
  let over; // whether the hand has been over the picture since it came down
  function gesture(deed) {
    const { source, at, half, about, runs } = deed;
    const { scene, chart } = state;
    const { slide, turns, pans, centered, level, ball } = chart;
    const view = eye.view();
    const { center, radius } = view;
    const onChart = (spot) => through(view, spot);
    let [dx, dy, angle, zoom] = deed.way;
    const now = runs ? at : sum(at, [dx, dy]);
    const place = onChart(at);
    // On such a ball two fingers hold their point after all, and deep in a picture, for its middle is far away.
    const held = (!half || level || (ball && allowed(chart, place)) || view.zoom > 16) && !centered;
    // A finger that holds a point takes it there in one step, and a band always goes in one. All else
    // goes in 32 small steps, so that a way twice as long goes twice as far, where a single step would
    // leap at a rim.
    const doublings = level || (held && !runs) ? 0 : 5;
    if (turns) [dx, dy, angle] = [0, 0, roundBy(deed, view, 2 ** doublings)];
    const by = times(1 / radius, [dx, -dy]);
    if (!held || state.playing) forget();
    if (source === 'wheel') over = allowed(chart, place);
    if (Math.hypot(dx, dy) > 1e-7) {
      if (pans) eye.shift(dx, dy, source);
      else {
        // What was let go near the rim or beyond it runs on a little further in, and beside
        // the picture all goes by the middle.
        const near = runs && source !== 'wheel' ? upTo(chart, [0, 0], place, 0.1) : place;
        const a = held && (over || !runs) ? near : [0, 0];
        const b = sum(a, times(0.5 ** doublings, by));
        // Over the rim a finger holds the last point that it had, and takes it up again where
        // it comes back. One from outside takes hold only when it is there.
        const [from, to] = [a, b].map((z) => allowed(chart, z));
        if (from) drag(a, upTo(chart, a, b), source, doublings);
        else if (to && over) drag(upTo(chart, b, a), b, source);
        over ||= !runs && (from || to);
      }
      // A flick turns Play, but for one that only rolls a ball. A strip only goes along.
      if (runs && state.playing && !ball && (scene.figure || !slide)) steer(dx, scene.figure ? 0 : dy);
    }
    // Positive screen angle is clockwise. A model's y axis points up. A picture that pans
    // has the same point of the chart under the fingers as before.
    const still = about && allowed(chart, onChart(about)) ? about : now;
    const there = onChart(still);
    const pivot = pans ? minus(there, by) : there;
    if (angle && !level && (allowed(chart, pivot) || source === 'wheel')) {
      const middle = centered || !allowed(chart, pivot);
      eye.turn(heldIn(state).toModel(middle ? [0, 0] : pivot), angle);
      forget();
    }
    // A ball stays in the middle of the screen, and a band at its height. There the model
    // slides back under the fingers. Play has every picture by its middle.
    if (zoom) {
      const stays = level || (scene.G.curvature > 0 && !pans);
      eye.zoom(Math.exp(zoom), stays || (state.playing && !pans) ? center : still);
      const then = times(radius / eye.view().radius, there);
      const holds = stays && !turns && !state.playing;
      if (holds && [there, then].every((z) => allowed(chart, z))) drag(there, then, source);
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
    if (Math.hypot(...minus(locate(canvas, e), center)) < radius / 4) straighten();
    // A field would keep the focus, for the default of a touch is prevented below.
    globalThis.document?.activeElement?.blur();
  });
  // So does a scroll after a rest.
  let scrolled = 0;
  canvas.addEventListener('wheel', ({ timeStamp }) => {
    if (timeStamp - scrolled > 1200) {
      straighten();
      run = [0, 0];
    }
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
    forget();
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
