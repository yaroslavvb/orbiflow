// The flow of one tick of the clock, on film. A symmetry in time brings the jets round
// after a tick, on the next page, and after some of them the flow comes round too. From
// then on nothing has to be solved, for the film has the flow of any moment.
//
// Where a crossing turns time round, some jets blow and the others catch, in one fluid.
// The clocks of two copies that run opposite ways have a constant sum. So what the jets
// that catch do to the fluid now, the others do at a mirrored moment, turned round. The
// flow that is solved and filmed is that of the jets that blow. The flow of both carries
// it, and the half of the others comes from the film of the last tick.
import { PERIOD } from '../../clock.js';
import { mod, range } from '../../math.js';

export const filmGLSL = `
  uniform sampler2D shot, mirrored; // what the jets that blow do now and at the mirrored moment
  uniform float ahead, sum; // how far the clocks of the first are ahead, and the sum of two
  uniform float pull;
  vec2 blown(vec2 p) { return read(shot,pageAt(p,ahead,1.,0)).xy; }
  vec2 caught(vec2 p) { return -read(mirrored,pageAt(p,sum,-1.,0)).xy; }
  // Small differences grow in a fluid, so it never comes round to a hair. Pull it toward
  // the film of the last tick.
  vec3 hold(vec2 p) { return vec3(mix(flow(p),blown(p),pull),pressure(p)); }`;

// Time goes by stretches of about a thirtieth of a second, each with one wind. A whole
// number of them fills each of the m ticks of an assignment.
export const stretchesOf = (m) => Math.round((30 * PERIOD) / m);

// After so many periods the film of the flow is closed, and after so many that of the ink. By
// then all but a few percent of the ink is from the closed film.
export const periods = { flow: 3, ink: 5 };

// All moments here are in stretches.
export function filmOf({ turned, first, divisions, write }, m, flowField) {
  const tick = (stretchesOf(m) * m) / divisions;
  const mirror = stretchesOf(m) * first; // the sum of two mirrored moments, but for whole ticks
  const end = periods.flow * divisions * tick;
  const film = range(tick).map(() => flowField('RG16F'));
  let taken = -1; // the last stretch on film

  // A page does now what the page whose clock is ahead by so many periods did so many ticks
  // ago. The sum of the clocks of two mirrored pages is less by as much.
  const ahead = (ticks) => mod(ticks / divisions, 1);
  const sum = (ahead) => mod(first / m - ahead, 1);
  // The last shot of a stretch, and the last one of the mirrored stretch.
  function shotOf(i) {
    return { shot: film[mod(i, tick)], ahead: ahead(Math.ceil((i - taken) / tick)) };
  }
  function mirrorOf(i) {
    const { shot, ahead } = shotOf(mirror - 1 - i);
    return { mirrored: shot, sum: sum(ahead) };
  }
  const windOf = (i) => ({ ...shotOf(i), ...(turned && mirrorOf(i)) });

  // Take a shot of the flow. The more of them are left, the less each is pulled. So the way
  // to the film of the last tick gets shorter in even steps, and the end leads to the start.
  // Without a second kind of jets a steady pull keeps the plumes calm.
  const steady = turned ? 0 : 0.09;
  function take(i, velocity, spare) {
    const pull = i < tick ? 0 : Math.max(steady, 1 / (end - i));
    write(spare, 'hold(p)', { velocity, ...shotOf(i), pull });
    write(film[mod(i, tick)], 'flow(p)', { velocity: spare });
    taken = i;
    return [spare, velocity];
  }
  return { tick, mirror, ahead, sum, mirrorOf, windOf, take, known: () => taken + 1 === end };
}
