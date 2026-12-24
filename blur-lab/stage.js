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
import { bestRate, screenNow } from './notes.js';
import { pacing } from './pacing.js';
import { painter } from './picture.js';
import { rateOf, standsFor } from './predict.js';
import { retina } from './retina.js';
import { within } from './settings.js';

const android = /Android/.test(navigator.userAgent);
const head = 20; // the pictures in which a new surface gets its first two seconds of ink

/** `foot` gives the pixels at the bottom of the canvas that the keys cover, `rules` what the shutters leave open. */
export function stage(canvas, state, { tell, foot, rules }) {
  const paint = painter(canvas);
  const paths = motion(2);
  const pacer = pacing({ fastest: navigator.maxTouchPoints > 1 && !android ? 120 : Infinity });
  const best = bestRate();
  const watch = stopwatch(paint.gl);
  const room = governor();
  const meter = account(ahead, book);
  let scene, tc, look;
  let hub; // the corner or the cone of the highest order, about which a wheel turns
  let rider; // the dot that rides on the pattern, in the conformal picture
  let rows = []; // the ways to the next dot along the motion, and across it
  let hz = 60;
  let known = false; // the screen has told how fast it is
  let on; // the screen that the window is on
  let last; // the refresh of the newest picture
  let drawn = {}; // which of its pictures each side is at
  let stale = true; // something else than the motion has changed
  let quiet = 0; // refreshes since the pattern moved
  let led = false; // the last way was the hand's
  let rests = false; // the pattern stands
  let filling = 0;
  let adding; // the pictures that a retina still has to get

  // ---- the surface and the window

  function open() {
    const next = surface(state.sig);
    if (next.kind === 'S') throw Error('The lab takes patterns of the plane and of the hyperbolic plane.');
    const colors = assign(next, state.tc);
    paint.show(next, colors);
    [scene, tc] = [next, colors];
    [hub] = scene.features.filter((f) => f.order > 1 && f.order < 100).sort((p, q) => q.order - p.order);
    paths.stand(scene, tc, hub?.home ?? scene.opening);
    adding = null;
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
    const all = 0.47 * Math.min(size[0], free);
    // The disc fills the window. A flat pattern is as large as in Orbiflow, where 12 cells of ∗632 cover .4 by .4 of its
    // shorter side. Every flat cell has the area 2 here.
    const radius = (k ? all : (0.4 * Math.min(innerWidth, innerHeight)) / Math.sqrt(24)) * state.zoom;
    const rim = k ? Math.min(all, radius) : all; // of the wheel. On a small disc it is that of the disc
    const was = look;
    look = { k, size, dpr, ratio: devicePixelRatio, rim, lens: [size[0] / 2, free / 2, radius], unit: radius / (k ? 1 : 0.5) };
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

  /** Another motion. The dot goes to its start, on the wheel or in the middle of its row, and the wheel to its hub. */
  function seat() {
    if (spins()) paths.stand(scene, tc, hub?.home ?? scene.opening);
    rider = start();
    line();
  }
  /** Lay the row of dots along the motion, through the middle. */
  function line() {
    const [c, s] = heading();
    const [w, h] = look.size;
    rows = [[c, s], [-s, c]].map((way) => {
      const across = Math.min(...[w, h].map((size, i) => size / Math.max(0.01, Math.abs(way[i])))) / look.unit;
      return { way, hop: [0, ...way.map((x) => x * (look.k ? 0.97 : across / 2))] };
    });
    if (!spins()) rider = rows[0].way.map((x) => x * part(rider, rows[0].way));
    stale = true;
  }
  const part = ([x, y], [c, s]) => c * x + s * y;
  const hops = ({ hop }, n) => exp(look.k, hop, n);
  function ride(step) {
    rider = move(look.k, step, rider);
    if (spins()) return;
    // A dot that has gone half way to the next one's place gives way to the one behind it.
    for (const row of rows) {
      const [gone, half] = [rider, move(look.k, hops(row, 0.5), [0, 0])].map((w) => part(w, row.way));
      if (Math.abs(gone) > Math.abs(half)) rider = move(look.k, hops(row, -Math.sign(gone)), rider);
    }
  }
  /** Where to look, `part` of a refresh from now: [x, y, strength]. */
  function dots(part) {
    const { k } = look;
    if (state.dot === 'stays') return [[...onScreen(start()), 1]];
    const go = exp(k, second(), part / hz);
    const all = spins() ? [rider] : [-2, -1, 0, 1, 2].map((n) => move(k, hops(rows[0], n), rider));
    return all.map((w) => {
      const at = move(k, go, w);
      return [...onScreen(at), k && !spins() ? within(8 * (0.88 - Math.hypot(...at)), [0, 1]) : 1];
    });
  }

  // ---- the hand

  const touch = hand(canvas, {
    catches: () => state.kind === 'hand',
    pressed: () => tell({ pressed: true }),
    tapped: () => tell({ tapped: true }),
    zoomed(by, at) {
      const held = inside(inPicture(at));
      state.zoom = within(state.zoom * by, [0.25, 8]);
      fit();
      // What is under the hand stays there, but a wheel keeps its hub in the middle.
      if (!spins()) paths.shift(carry(look.k, held, inside(inPicture(at))));
      tell({ changed: true });
    },
    // It goes on as it was let go, and that becomes the motion that is set.
    thrown(velocity, at) {
      if (!velocity) return state.kind === 'hand' && tell({ stopped: true });
      const [x, y] = velocity;
      if (!spins()) return tell({ thrown: { speed: Math.hypot(x, y), angle: (Math.atan2(-y, x) * 180) / Math.PI } });
      const [p, q] = at.map((v, i) => v - look.lens[i]);
      const turn = (p * y - q * x) / (p * p + q * q);
      tell({ thrown: { speed: Math.abs(turn) * wheel * look.rim, angle: turn < 0 ? 180 : 0 } });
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
  // How fast it goes, told whenever that has been steady for a moment.
  const pace = { quick: 0, slow: 0, told: 0 };
  function feel({ by, from, to }, seconds, now) {
    const [x, y] = by ?? to.map((v, i) => v - from[i]);
    const speed = Math.hypot(x, y) / seconds;
    const near = (was, time) => was + (speed - was) * -Math.expm1(-seconds / time);
    [pace.quick, pace.slow] = [near(pace.quick, 0.05), near(pace.slow, 0.15)];
    if (pace.slow < 100 || Math.abs(pace.quick / pace.slow - 1) > 0.15 || now - pace.told < 200) return;
    pace.told = now;
    tell({ felt: pace.slow });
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

  // When a screen slows down every picture seems to come late, until the new rate has its name. Beats that are all as
  // far apart are not counted until then.
  let heard; // the refresh of the last beat
  let apart = 1; // refreshes between the last two
  let run = 0; // so many beats have been as far apart
  let counted = 0; // skips
  let sure = 0; // those before that run
  function listen({ refresh }) {
    const came = refresh - (heard ?? refresh - 1);
    run = came > 1 && came === apart ? run + 1 : 0;
    if (!run) sure = counted;
    [heard, apart] = [refresh, came];
  }

  function tick(now) {
    requestAnimationFrame(tick);
    if (!look || document.hidden) return;
    if (look.ratio !== devicePixelRatio) fit(); // the window has gone to another screen
    const beat = pacer.step(now);
    watch.poll(beat.refresh);
    listen(beat);
    if (beat.known && (beat.hz !== hz || !known)) {
      // The count begins anew with the new rate.
      [hz, known, stale] = [beat.hz, true, true];
      if (on !== (on = screenNow())) recount();
      else forget();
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
    const stands = sides().map((side) => standsFor(state[side], hz));
    // A picture is made for the middle of its stand. One that stands for good goes on to there, so that no side jumps
    // back when it stops.
    if (rests !== (rests = !leads && !state.playing)) {
      const on = exp(look.k, second(), ((rests ? 1 : -1) * Math.max(...stands)) / 2 / hz);
      paths.shift(on);
      ride(on);
    }
    const step = held ? drag(held) : state.playing ? exp(look.k, second(), gone / hz) : null;
    if (step) {
      paths.go(step);
      ride(step);
    }
    if (held) feel(held, gone / hz, now);
    else pace.quick = pace.slow = 0;
    quiet = step ? 0 : quiet + 1;
    const flows = filling || state.playing || state.kind === 'hand';
    if (!flows && !stale && quiet > 5) return meter.rest(); // and the first one after a pause is not late
    if (paint.resize(look.size, look.dpr)) drawn = {}; // here, for it empties the canvas

    // Two sides that both leave out refreshes take turns, and each picture has the graphics card for itself.
    const turns = Math.min(...stands) > 1;
    const due = sides().filter((side, i) => {
      const n = Math.floor((refresh + (turns ? i : 0)) / stands[i]);
      const comes = drawn[side] !== n || (stale && !step); // in motion the next picture is soon enough
      drawn[side] = n;
      return comes;
    });
    const trails = leads || state.kind === 'hand'; // also after a throw, or the pattern would leap when it is let go
    const work = watch.time(() => {
      paint.flow(filling === head ? 2 : flows ? gone / hz : 0, look);
      const shutters = due.map((side) => aimed(side, trails, held));
      if (due.length) paint.sharp(seen(), state.lines, shutters);
      due.forEach((side, i) => paint.expose(seen(), shutters[i], { seam: seam(side) }));
      paint.present(look, dots(trails || rests ? 0 : 0.5));
    });
    stale = false;
    if (filling) return filling--, meter.rest();
    meter.drawn({ now, beat, active: !!step, work, cpuMs: performance.now() - began });
  }
  function aimed(side, trails, held) {
    const way = trails ? paths.take(+(side === 'b')) : { now: second().map((x) => x / rateOf(state[side], hz)) };
    const moves = !!held || state.dot === 'moves';
    const dot = held?.to ? inside(inPicture(held.to)) : moves ? rider : start();
    return aim(shutter(side), { ...way, dot, moves, curve: rules[side], ahead: !trails, lead: rests ? 0 : 0.5 }, look);
  }

  // Give the retina a few pictures at each refresh until it has them all. What changes meanwhile has to wait for the
  // next time, or a slider would hold it up for as long as it moves.
  function addUp() {
    [last, drawn] = [undefined, {}];
    meter.rest();
    // An address can begin here, and a new surface has no ink yet.
    if (filling) return paint.flow(filling-- === head ? 2 : 1 / hz, look);
    if (!adding && !stale) return;
    const emptied = paint.resize(look.size, look.dpr);
    if (emptied || !adding) {
      const [moves, picture, pose] = [state.dot === 'moves', look, paths.pose()];
      adding = retina(paint, {
        ...{ hz, look, moves, second: second(), lines: state.lines, dot: moves ? rider : start() },
        seen: (way) => paths.seen(way, pose),
        sides: sides().map((side) => ({ shutter: shutter(side), curve: rules[side], seam: seam(side) })),
        aimed: (shutter, way) => aim(shutter, way, picture),
      });
      stale = false;
    }
    let done;
    // (After another size all at once, for nothing else would stand in the window.)
    for (let i = 0; !done && (i < 3 || emptied); i++) ({ done } = adding.next());
    if (!done) return;
    adding = null;
    paint.present(look, dots(0));
  }

  // ---- what came late

  function book(picture) {
    // Chrome on Android refreshes twice as often while a finger moves. No picture gets smaller for that.
    const extra = android && hz > 70 && !document.fullscreenElement;
    if (!extra && room.observe(picture, picture.beat.drawHz)) {
      fit();
      meter.clear(); // what came late at another size says nothing about this one
    }
    counted = run < 4 ? picture.skips : sure;
    report(picture);
  }
  const report = ({ now, work, fps }) => tell({ report: { hz, best: best(hz, now), skips: counted, fps, ms: work?.ms, scale: room.scale() } });
  function forget() {
    run = Infinity; // the pictures that still wait are booked now, and count for nothing
    meter.rest();
    meter.clear();
    [run, sure, counted] = [0, 0, 0];
  }
  /** Count anew, and at the full size. */
  function recount() {
    forget();
    if (room.clear()) fit();
    report({ now: performance.now() });
  }

  new ResizeObserver(() => {
    if (!scene) return;
    fit();
    tell({ changed: true });
  }).observe(canvas);
  canvas.addEventListener('webglcontextlost', () => tell({ lost: true }));
  document.addEventListener('visibilitychange', () => {
    pacer.rest();
    meter.rest();
    paths.rest();
    [last, drawn, heard] = [undefined, {}, undefined];
  });
  requestAnimationFrame(tick);

  return {
    ...{ open, fit, seat, line, sides, meet, recount },
    /** A shutter has changed, or what is shown. */
    change: () => (stale = true),
    look: () => look,
    hz: () => hz,
    /** The order of the hub, and whether there is only one of its kind in a cell. */
    hub: () => ({ order: hub?.order, alone: scene.features.filter((f) => f.order === hub?.order).length === 1 }),
  };
}
