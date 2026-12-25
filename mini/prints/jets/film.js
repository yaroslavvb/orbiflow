// The flow of one tick of the clock, on film. A symmetry in time brings the jets round
// after a tick, on the next page, and after some of them the flow comes round too. From
// then on nothing has to be solved, for the film has the flow of any moment.
//
// Where a crossing turns time round, some jets blow and the others catch, in one fluid.
// The clocks of two copies that run opposite ways have a constant sum. So what the jets
// that catch do to the fluid now, the others do at a mirrored moment, turned round. The
// flow that is solved and filmed is that of the jets that blow. The flow of both carries
// it, and the half of the others comes from the film of the last tick.
//
// The film of the landing comes with the page, see landing.js.
import { PERIOD } from '../../clock.js';
import { mod, range } from '../../math.js';

// A film can come as an image, with fewer shots than it has, one above the other. A shot has the two
// numbers of a flow side by side. Each is the root of its share of the fastest one, for most of a flow
// is slow.
export const image = { shots: 30, fastest: 1.2 };

export const filmGLSL = (turned) => `
  uniform sampler2D shot, mirrored; // what the jets that blow do now and at the mirrored moment
  uniform float ahead, sum; // how far the clocks of the first are ahead, and the sum of two
  uniform float pull;
  vec2 blown(vec2 p) { return read(shot,pageAt(p,ahead,1.,0)).xy; }
  // Where time never turns round there is nothing to catch.
  vec2 caught(vec2 p) { return ${turned ? '-read(mirrored,pageAt(p,sum,-1.,0)).xy' : 'vec2(0.)'}; }
  // Small differences grow in a fluid, so it never comes round to a hair. Pull it toward
  // the film of the last tick.
  vec3 hold(vec2 p) { return vec3(mix(flow(p),blown(p),pull),pressure(p)); }
  // A shot between two of an image.
  uniform sampler2D image;
  uniform float at;
  vec2 shown(vec2 p, float shot) {
    p = vec2(.5*p.x,(mod(shot,${image.shots}.)+p.y)/${image.shots}.);
    vec2 root = 2.*vec2(read(image,p).x,read(image,p+vec2(.5,0.)).x)-1.;
    return ${image.fastest}*root*abs(root);
  }
  vec2 developed(vec2 p) { return mix(shown(p,floor(at)),shown(p,floor(at)+1.),fract(at)); }`;

// A period is so many stretches of time of about a thirtieth of a second, each with one wind. A
// whole number of them fills each of the m ticks of an assignment.
export const stretchesOf = (m) => m * Math.round((30 * PERIOD) / m);

// After so many periods the film of the flow is closed, and after so many that of the ink. By
// then all but a few percent of the ink is from the closed film.
export const periods = { flow: 3, ink: 5 };

// Which shot has the flow of which moment. All moments here are in stretches.
export function filmOf({ m, turned, first, divisions }, sheet) {
  const period = stretchesOf(m);
  const tick = period / divisions;
  const mirror = (period / m) * first; // the sum of two mirrored moments, but for whole ticks
  const end = periods.flow * period;
  const film = range(tick).map(() => sheet({ format: 'RG16F' }));
  let taken = -1; // the last stretch on film

  // A page does now what the page whose clock is ahead by so many periods did so many ticks
  // ago. The sum of the clocks of two mirrored pages is less by as much.
  const ahead = (ticks) => mod(ticks / divisions, 1);
  const sum = (ahead) => mod(first / m - ahead, 1);
  // The last shot of a stretch, and the last one of the mirrored stretch, if there is any.
  function shotOf(i) {
    return { shot: film[mod(i, tick)], ahead: ahead(Math.ceil((i - taken) / tick)) };
  }
  function mirrorOf(i) {
    if (!turned) return {};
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
    return film[mod(i, tick)];
  }
  const known = () => taken + 1 === end;
  return { tick, mirror, end, ahead, sum, shotOf, mirrorOf, windOf, pullOf, next, known };
}

// Take all of a film from an image.
export function develop(film, pass, numbers) {
  const developed = pass('developed(p)');
  for (const i of range(film.tick))
    developed(film.next(film.end - film.tick + i), { image: numbers, at: (i * image.shots) / film.tick });
}
