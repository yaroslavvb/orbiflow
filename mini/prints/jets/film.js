// The flow of a view where time turns round, on film. Some jets blow there and the others
// catch, in one fluid. The clocks of two copies that run opposite ways have a constant sum.
// So what the jets that catch do to the fluid now, the others do at a mirrored moment, turned
// round. The flow that is solved and filmed is that of the jets that blow. The flow of both
// carries it, and the half of the others comes from the film of the last tick.
//
// A film has one tick of the clock, for after a tick the jets come round, on the next page. After
// some of them the flow comes round too. From then on nothing has to be solved, for the film has
// the flow of any moment.
import { mod, range } from '../../math.js';
import { periods } from './time.js';

export const filmGLSL = (turned) => `
  uniform sampler2D shot, mirrored; // what the jets that blow do now and at the mirrored moment
  uniform float ahead, sum; // how far the clocks of the first are ahead, and the sum of two
  uniform float pull;
  vec2 blown(vec2 p) { return read(shot,pageAt(p,ahead,1.,0)).xy; }
  // Where time never turns round there is nothing to catch.
  vec2 caught(vec2 p) { return ${turned ? '-read(mirrored,pageAt(p,sum,-1.,0)).xy' : 'vec2(0.)'}; }
  // Small differences grow in a fluid, so it never comes round to a hair. Pull it toward
  // the film of the last tick.
  vec3 hold(vec2 p) { return vec3(mix(flow(p),blown(p),pull),pressure(p)); }`;

// Which shot has the flow of which moment.
export function filmOf({ period, tick, ahead, sum, mirror }, sheet) {
  const film = range(tick).map((moment) => ({ shot: sheet({ format: 'RG16F' }), moment }));
  const end = periods.flow * period; // so many stretches are solved
  let taken = -1; // the last one on film

  // The last shot of a stretch, and the last one of the mirrored stretch.
  function shotOf(i) {
    const { shot, moment } = film[mod(i, tick)];
    return { shot, ahead: ahead((i - moment) / tick) };
  }
  function mirrorOf(i) {
    const { shot, ahead } = shotOf(mirror - 1 - i);
    return { mirrored: shot, sum: sum(ahead) };
  }
  const windOf = (i) => ({ ...shotOf(i), ...mirrorOf(i) });
  // The more shots are left to take, the less each is pulled. So the way to the film of the
  // last tick gets shorter in even steps, and the end leads to the start.
  const pullOf = (i) => (i < tick ? 0 : 1 / (end - i));
  // The sheet for a new shot.
  function next(i) {
    taken = i;
    film[mod(i, tick)].moment = i;
    return film[mod(i, tick)].shot;
  }
  const known = () => taken + 1 === end;
  return { tick, end, shotOf, mirrorOf, windOf, pullOf, next, known };
}
