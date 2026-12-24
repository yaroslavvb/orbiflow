// What the model says of the sides and of the methods, for the picture and for the panel. It is asked for anew at each
// change, and desk.js works it out between the pictures: first what is set, then the table, then the curves of the map.
import { desk } from './desk.js';
import { askedOf, curveOf, judge, rateOf } from './predict.js';
import { method, methodOf, methods, writeSide } from './settings.js';
import { openIn } from './shutter.js';

/**
 * `look` tells of the picture, `hz` of its screen when no finger makes that hurry, and `shown` of the screen right now.
 * `told` hears when there is something new, and `time` is for the desk.
 */
export function numbers(state, { look, hz, shown = hz }, told, time) {
  const sums = desk(told, time);
  /** A shutter at the rate that the numbers are for. A slower screen does not show it, but they can say what it would do. */
  const asked = (shutter) => ({ ...shutter, rate: askedOf(shutter, hz()) });
  /** The same shutter at the rate that the screen gives it. The live picture goes by that. */
  const live = (shutter) => ({ ...shutter, rate: rateOf(shutter, shown()) });
  // Whether all goes with the dot.
  const isFlat = () => state.kind !== 'spin' && !look().k;
  // What the numbers go by besides the speed and the shutter: not the direction, and on the plane the zoom only in steps.
  const where = () => {
    const { k, unit, rim, size, page, cell } = look();
    return [state.kind === 'spin', state.dot, state.lines, state.mine, k, k && unit, rim, size, page, cell].join();
  };
  const at = (shutter, speed) => ['at', speed, writeSide(asked(shutter)), where()].join();
  // The map shows how much blur is enough. Where the blur is given, and something else is open, only the hand needs it.
  const ruled = (shutter) => (openIn(shutter) === 'follow' ? shutter : { ...shutter, blur: 'least' });
  const curve = (shutter) => ['curve', writeSide(asked(ruled(shutter))), where()].join();
  // After a zoom or another size the curve from before does until the new one is there.
  const last = new Map();
  function curveFor(shutter) {
    const own = [state.kind === 'spin', writeSide(asked(ruled(shutter)))].join();
    const points = sums.get(curve(shutter)) ?? last.get(own);
    if (last.size > 100) last.clear();
    if (points) last.set(own, points);
    return points;
  }

  /**
   * The methods for the motion that is set, and as a `guest` what a side of the panel had meanwhile that is none of them.
   * A guest stays as long as the list is for that motion, or all below it would move from under the hand.
   */
  function rows() {
    const kind = isFlat() ? 'flat' : 'past';
    if (listed !== (listed = kind + state.lines)) guests.clear();
    guests.add(methodOf(state[state.side]));
    // Lines are as dark as black and as light as white, and the model knows too little of what crisp does to them.
    const isGuest = (m) => (!!m.on && m.on !== kind) || (state.lines && !!m.crisp);
    return methods.filter((m) => !isGuest(m) || guests.has(m)).map((m) => ({ ...m, guest: isGuest(m), shutter: method(m.id, rateFor(state.side)) }));
  }
  let listed;
  const guests = new Set();
  // Orbiflow draws at 60. Its rate is not one that somebody chose, so the next method gets the one from before.
  let chosen = {};
  function rateFor(side) {
    const { rate } = state[side];
    if (methodOf(state[side])?.id !== 'today') chosen[side] = rate;
    return chosen[side] ?? (hz() < 100 ? 60 : 120);
  }

  return {
    ...{ isFlat, rows, rateFor, live },
    /** Another state begins, with nothing from the one before. */
    forget() {
      chosen = {};
      guests.clear();
    },
    /** Ask for all of it. `beside` is what the pointer is on: [speed, shutter]. */
    ask(beside) {
      if (!look()) return;
      const picture = look();
      const now = structuredClone({ ...state, trial: undefined });
      const one = (shutter, speed = state.speed) => [at(shutter, speed), () => judge({ ...now, speed }, asked(shutter), picture)];
      const all = (shutter) => [curve(shutter), () => curveOf(now, asked(ruled(shutter)), picture)];
      const { a, b, side } = state;
      const sides = [state[side], side === 'a' ? b : a];
      const open = sides.map(live).filter(openIn);
      sums.want([
        ...[...sides, ...open].map((shutter) => one(shutter)),
        ...(beside ? [one(beside[1], beside[0])] : []),
        ...rows().map(({ shutter }) => one(shutter)),
        ...[...sides, ...open].map(all),
      ]);
    },
    /** What is known of a shutter: its edge, its ghosts and what it leaves open. */
    of: (shutter, speed = state.speed) => sums.get(at(shutter, speed)),
    /** How much blur is enough by the step, where that is what is open or could be. */
    enough: (shutter) => (openIn(shutter) === 'follow' ? undefined : curveFor(shutter)),
    /** What a shutter leaves open: exact at the speed that is set, and by the curve at others. */
    rule(shutter) {
      if (!openIn(shutter)) return undefined;
      const point = sums.get(at(shutter, state.speed))?.point;
      const points = curveFor(shutter) ?? [];
      if (!point) return points;
      return [...points.filter(([step]) => Math.abs(step / point[0] - 1) > 0.03), point].sort((p, q) => p[0] - q[0]);
    },
  };
}
