// What the model says of the sides and of the methods, for the picture and for the panel. It is asked for anew at each
// change, and desk.js works it out between the pictures: first what is set, then the table, then the curves of the map.
import { desk } from './desk.js';
import { askedOf, curveOf, judge } from './predict.js';
import { method, methodOf, methods, writeSide } from './settings.js';
import { openIn } from './shutter.js';

/** `look` and `hz` tell of the picture and its screen, and `told` hears when there is something new. */
export function numbers(state, { look, hz }, told) {
  const sums = desk(told);
  /** A shutter at the rate that the numbers are for. A slower screen does not show it, but they can say what it would do. */
  const asked = (shutter) => ({ ...shutter, rate: askedOf(shutter, hz()) });
  // Whether all goes with the dot.
  const isFlat = () => state.kind !== 'spin' && !look().k;
  const where = () => {
    const { k, unit, rim, size } = look();
    return [state.kind === 'spin', state.angle, state.dot, state.mine, k, unit, rim, size].join();
  };
  const at = (shutter, speed) => ['at', speed, writeSide(asked(shutter)), where()].join();
  // The map shows how much blur is enough. Where the blur is given, and something else is open, only the hand needs it.
  const ruled = (shutter) => (openIn(shutter) === 'follow' ? shutter : { ...shutter, blur: 'least' });
  const curve = (shutter) => ['curve', writeSide(asked(ruled(shutter))), where()].join();

  /** The methods for the motion that is set, and what the side of the panel has if that is none of them. */
  function rows() {
    const kind = isFlat() ? 'flat' : 'past';
    const own = methodOf(state[state.side]);
    return methods.filter((m) => !m.on || m.on === kind || m === own).map((m) => ({ ...m, shutter: method(m.id, rateFor(state.side)) }));
  }
  // Orbiflow draws at 60. Its rate is not one that somebody chose, so the next method gets the one from before.
  const chosen = {};
  function rateFor(side) {
    const { rate } = state[side];
    if (methodOf(state[side])?.id !== 'today') chosen[side] = rate;
    return chosen[side] ?? (hz() < 100 ? 60 : 120);
  }

  return {
    ...{ isFlat, rows, rateFor },
    /** Ask for all of it. `beside` is what the pointer is on: [speed, shutter]. */
    ask(beside) {
      if (!look()) return;
      const picture = look();
      const now = structuredClone({ ...state, trial: undefined });
      const one = (shutter, speed = state.speed) => [at(shutter, speed), () => judge({ ...now, speed }, asked(shutter), picture)];
      const { a, b, side } = state;
      sums.want([
        ...[state[side], side === 'a' ? b : a].map((shutter) => one(shutter)),
        ...(beside ? [one(beside[1], beside[0])] : []),
        ...rows().map(({ shutter }) => one(shutter)),
        ...[state[side], side === 'a' ? b : a].map((shutter) => [curve(shutter), () => curveOf(now, asked(ruled(shutter)), picture)]),
      ]);
    },
    /** What is known of a shutter: its edge, its ghosts and what it leaves open. */
    of: (shutter, speed = state.speed) => sums.get(at(shutter, speed)),
    /** How much blur is enough by the step, where that is what is open or could be. */
    enough: (shutter) => (openIn(shutter) === 'follow' ? undefined : sums.get(curve(shutter))),
    /** What a shutter leaves open: exact at the speed that is set, and by the curve at others. */
    rule(shutter) {
      if (!openIn(shutter)) return undefined;
      const point = sums.get(at(shutter, state.speed))?.point;
      const points = sums.get(curve(shutter)) ?? [];
      if (!point) return points;
      return [...points.filter(([step]) => Math.abs(step / point[0] - 1) > 0.03), point].sort((p, q) => p[0] - q[0]);
    },
  };
}
