// The live picture. It moves the pattern by the refreshes of the screen, gives each side a picture when one is due, and
// counts what the screen missed.
import { account } from '../mini/meter/skips.js';
import { stopwatch } from '../mini/render/stopwatch.js';
import { surface } from '../mini/surface.js';
import { assign } from '../mini/time-color.js';
import { ahead, handover } from '../mini/timing.js';
import { aim } from './aim.js';
import { carry, exp, move } from './flow.js';
import { governor } from './governor.js';
import { hand } from './hand.js';
import { motion, steady, wheel } from './motion.js';
import { bestRate } from './notes.js';
import { pacing } from './pacing.js';
import { painter } from './picture.js';
import { rateOf, standsFor } from './predict.js';
import { retina } from './retina.js';

const head = 20; // the pictures in which a new surface gets its first two seconds of ink

/** `foot` gives the pixels at the bottom of the canvas that the keys cover, `curves` the points of each side's rule. */
export function stage(canvas, state, { tell, foot, curves }) {
  const paint = painter(canvas);
  const paths = motion(2);
  const pacer = pacing({ fastest: navigator.maxTouchPoints > 1 && !/Android/.test(navigator.userAgent) ? 120 : Infinity });
  const best = bestRate();
  const watch = stopwatch(paint.gl);
  const room = governor();
  const meter = account(ahead, book);
  let scene, look;
  let rider, hop; // the dot that rides on the pattern, in the conformal picture, and the way to the next in its row
  let hz = 60;
  let known = false; // the screen has told how fast it is
  let last; // the refresh of the newest picture
  let drawn = {}; // which of its pictures each side is at
  let stale = true; // something else than the motion has changed
  let quiet = 0; // refreshes since the pattern moved
  let led = false; // the last way was the hand's
  let filling = 0;
  let adding; // the pictures that a retina still has to get

  // ---- the surface and the window

  function open() {
    const next = surface(state.sig);
    if (next.kind === 'S') throw Error('The lab takes patterns of the plane and of the hyperbolic plane.');
    const tc = assign(next, state.tc);
    paint.show(next, tc);
    scene = next;
    // A wheel turns about the corner or the cone of the highest order.
    const [top] = scene.features.filter((f) => f.order > 1 && f.order < 100).sort((p, q) => q.order - p.order);
    paths.stand(scene, tc, top?.home ?? scene.opening);
    filling = head;
    fit();
    if (look) seat();
  }
  function fit() {
    const size = [canvas.clientWidth, canvas.clientHeight];
    if (!size[0] || !size[1] || !scene) return;
    const k = scene.G.curvature;
    const dpr = Math.min(devicePixelRatio, 2.5) * room.scale();
    const free = size[1] - foot();
    const rim = 0.47 * Math.min(size[0], free);
    const radius = (k ? rim : rim / (scene.radius * 3.4)) * state.zoom;
    const was = look;
    look = { k, size, dpr, rim, lens: [size[0] / 2, free / 2, radius], unit: radius / (k ? 1 : 0.5) };
    paint.resize(size, dpr);
    // The dot keeps its place on the screen, whatever size the pattern has now.
    rider = was && rider ? rider.map((x) => (((x * was.unit) / was.rim) * rim) / look.unit) : start();
    line();
  }
  const onScreen = ([x, y]) => [look.lens[0] + x * look.unit, look.lens[1] - y * look.unit];
  const inPicture = ([x, y]) => [(x - look.lens[0]) / look.unit, (look.lens[1] - y) / look.unit];
  // On the disc a hand past the rim pulls no further.
  const inside = (w) => (look.k ? w.map((x) => x * Math.min(1, 0.97 / Math.max(1e-9, Math.hypot(...w)))) : w);

  // ---- the motion and the dots

  const second = () => steady(state, look); // the motion that is set, for a second
  const spins = () => state.kind === 'spin';
  const start = () => (spins() ? [0, (wheel * look.rim) / look.unit] : [0, 0]);
  const heading = () => [Math.cos((state.angle * Math.PI) / 180), Math.sin((state.angle * Math.PI) / 180)];

  /** Put the dot at its start: on the wheel, or in the middle of a row that lies along the motion. */
  function seat() {
    rider = start();
    line();
  }
  function line() {
    const [c, s] = heading();
    const [w, h] = look.size;
    const across = Math.min(w / Math.max(0.01, Math.abs(c)), h / Math.max(0.01, Math.abs(s))) / look.unit;
    const far = look.k ? 0.97 : across / 2;
    hop = [0, c * far, s * far];
    if (!spins()) rider = [c * along(rider), s * along(rider)];
    stale = true;
  }
  const along = ([x, y]) => heading()[0] * x + heading()[1] * y;
  const hops = (n) => exp(look.k, hop, n);
  // A dot that has gone half way to the next one's place gives way to the one behind it.
  function ride(step) {
    rider = move(look.k, step, rider);
    if (spins()) return;
    const half = Math.abs(along(move(look.k, hops(0.5), [0, 0])));
    if (Math.abs(along(rider)) > half) rider = move(look.k, hops(-Math.sign(along(rider))), rider);
  }
  /** Where to look, `part` of a refresh from now: [x, y, strength]. */
  function dots(part) {
    const { k } = look;
    if (state.dot === 'stays') return [[...onScreen(start()), 1]];
    const on = exp(k, second(), part / hz);
    const row = spins() ? [rider] : [-2, -1, 0, 1, 2].map((n) => move(k, hops(n), rider));
    return row.map((w) => {
      const at = move(k, on, w);
      return [...onScreen(at), k && !spins() ? Math.max(0, Math.min(1, 8 * (0.88 - Math.hypot(...at)))) : 1];
    });
  }

  // ---- the hand

  const touch = hand(canvas, {
    catches: () => state.kind === 'hand',
    pressed: () => tell({ pressed: true }),
    tapped: () => tell({ tapped: true }),
    zoomed(by) {
      state.zoom = Math.max(0.25, Math.min(8, state.zoom * by));
      fit();
      tell({ changed: true });
    },
    // It goes on as fast as it was let go, and that becomes the speed.
    thrown(velocity) {
      if (state.kind !== 'hand') return;
      if (!velocity) return tell({ stopped: true });
      const [x, y] = velocity;
      tell({ thrown: { speed: Math.hypot(x, y), angle: (Math.atan2(-y, x) * 180) / Math.PI } });
    },
  });
  // The way of the hand since the last picture, as a motion of the pattern.
  function drag({ by, from, to }) {
    const { k, rim, lens } = look;
    if (by && spins()) return exp(k, [-(Math.abs(by[0]) > Math.abs(by[1]) ? by[0] : by[1]) / (wheel * rim) / 2, 0, 0]);
    const [p, q] = (by ? [lens, by.map((x, i) => lens[i] + x)] : [from, to]).map(inPicture).map(inside);
    if (spins()) return exp(k, [Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1]) / 2, 0, 0]);
    return carry(k, p, q);
  }

  // ---- the two sides

  const sides = () => (state.view === 'both' ? ['a', 'b'] : [state.view]);
  /** Where they meet: the normal of a line through the middle in pixels, or the radius of a ring. */
  function meet() {
    if (spins()) return [0, 0, wheel * look.rim];
    // The hand goes any way, and there the line lies along the window.
    if (state.kind === 'hand') return look.size[0] < look.size[1] ? [1, 0, 0] : [0, 1, 0];
    const [c, s] = heading();
    const up = c + s * 1e-3 > 0 ? 1 : -1; // the first side is above the line, or on its left
    return [s * up, c * up, 0];
  }
  const seam = (side) => (state.view === 'both' ? [...meet(), (side === 'a') === !state.swap ? -1 : 1] : [0, 0, 0, 0]);
  const shutter = (side) => (state.trial?.side === side ? { ...state[side], blur: state.trial.blur } : state[side]);
  const seen = () => ({ ...look, pose: paths.pose() });

  // ---- a picture

  function tick(now) {
    requestAnimationFrame(tick);
    if (!look || document.hidden) return;
    const beat = pacer.step(now);
    watch.poll(beat.refresh);
    if (beat.known && (beat.hz !== hz || !known)) {
      // Until the new rate has a name every picture seems to be late, so the count begins anew with it.
      [hz, known, stale] = [beat.hz, true, true];
      recount();
      tell({ hz });
    }
    // The dots go on at every refresh, so the screen gets a picture at each.
    schedule(now, { ...beat, div: 1, drawHz: hz, dt: 1 / hz, draw: true });
  }
  const schedule = handover(draw, meter.handed);

  function draw(now, beat) {
    if (document.hidden || !look) return;
    const { refresh } = beat;
    const held = touch.step(beat.at);
    if (state.eye) return held ? tell({ taken: true }) : addUp();
    adding = null;
    const began = performance.now();
    const gone = Math.min(hz / 4, refresh - (last ?? refresh - 1));
    last = refresh;

    // Where the hand leads nobody knows what comes next, and a smear can only be of what was.
    const leads = !!held || (state.kind === 'hand' && !state.playing);
    if (leads !== led) paths.rest();
    if (led && !leads) line();
    led = leads;
    const step = held ? drag(held) : state.playing ? exp(look.k, second(), gone / hz) : null;
    if (step) {
      paths.go(step);
      ride(step);
    }
    quiet = step ? 0 : quiet + 1;
    const flows = filling || state.playing || state.kind === 'hand';
    if (!flows && !stale && quiet > 5) return;

    // Two sides that both leave out refreshes take turns, and each picture has the graphics card for itself.
    const stands = sides().map((side) => standsFor(state[side], hz));
    const turns = Math.min(...stands) > 1;
    const due = sides().filter((side, i) => {
      const n = Math.floor((refresh + (turns ? i : 0)) / stands[i]);
      const comes = stale || drawn[side] !== n;
      drawn[side] = n;
      return comes;
    });
    const work = watch.time(() => {
      paint.flow(filling === head ? 2 : flows ? gone / hz : 0, look);
      const shutters = due.map((side) => aimed(side, leads, held));
      if (due.length) paint.sharp(seen(), state.lines, shutters);
      due.forEach((side, i) => paint.expose(seen(), shutters[i], { seam: seam(side) }));
      paint.present(look, dots(leads || !state.playing ? 0 : 0.5));
    });
    stale = false;
    if (filling) return filling--, meter.rest();
    meter.drawn({ now, beat, active: !!step, work, cpuMs: performance.now() - began });
  }
  function aimed(side, leads, held) {
    const steady = second().map((x) => x / rateOf(state[side], hz));
    const way = leads ? paths.take(+(side === 'b')) : { now: steady };
    const moves = !!held || state.dot === 'moves';
    const dot = held?.to ? inside(inPicture(held.to)) : moves ? rider : start();
    return aim(shutter(side), { ...way, dot, moves, curve: curves[side], ahead: !leads }, look);
  }

  // Give the retina a picture at each refresh until it has them all.
  function addUp() {
    [last, drawn] = [undefined, {}];
    meter.rest();
    // An address can begin here, and a new surface has no ink yet.
    if (filling) return paint.flow(filling-- === head ? 2 : 1 / hz, look);
    if (!adding && !stale) return;
    if (stale) {
      const moves = state.dot === 'moves';
      adding = retina(paint, {
        ...{ hz, look, moves, second: second(), seen: paths.seen, lines: state.lines, dot: moves ? rider : start() },
        sides: sides().map((side) => ({ shutter: shutter(side), curve: curves[side], seam: seam(side) })),
        aimed: (shutter, way) => aim(shutter, way, look),
      });
    }
    stale = false;
    if (!adding.next().done) return;
    adding = null;
    paint.present(look, dots(0));
  }

  function book(picture) {
    if (room.observe(picture, picture.beat.drawHz)) {
      fit();
      meter.clear(); // what came late at another size says nothing about this one
    }
    const { skips, fps, work, now } = picture;
    tell({ report: { hz, best: best(hz, now), skips, fps, ms: work.ms, scale: room.scale() } });
  }
  function recount() {
    meter.clear();
    if (room.clear()) fit();
  }

  new ResizeObserver(() => {
    if (!scene) return;
    fit();
    tell({ changed: true });
  }).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    pacer.rest();
    meter.rest();
    paths.rest();
    [last, drawn] = [undefined, {}];
  });
  requestAnimationFrame(tick);

  return {
    ...{ open, fit, seat, line, sides, meet, recount },
    /** A shutter has changed, or what is shown. */
    change: () => (stale = true),
    look: () => look,
    hz: () => hz,
  };
}
