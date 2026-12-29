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

// The film of the landing comes as an image, see landing.js, with fewer shots than a film has. The rows of
// a flow stand apart there, each with all its shots one above the other and the first once more, for a
// file gets small when neighbors are alike. The two numbers of a flow stand side by side. Each is the root
// of its share of the fastest one, for most of a flow is slow.
export const image = { shots: 15, fastest: 1.2 };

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
  vec2 shown(float x, float row) {
    vec2 p = vec2(.5*x,(${image.shots + 1}.*row+at+.5)/float(textureSize(image,0).y));
    vec2 root = 2.*vec2(read(image,p).x,read(image,p+vec2(.5,0.)).x)-1.;
    return ${image.fastest}*root*abs(root);
  }
  vec2 between(vec2 p) {
    float y = p.y*float(textureSize(image,0).y/${image.shots + 1})-.5, row = floor(y);
    return mix(shown(p.x,row),shown(p.x,row+1.),y-row);
  }
  // An image has 256 grays, and thin streams would get knots from what they leave out. The mean of four
  // places is smooth.
  vec2 developed(vec2 p) {
    vec2 a = .5*(dx+dy), b = .5*(dx-dy);
    return .25*(between(p+a)+between(p-a)+between(p+b)+between(p-b));
  }`;

// A period is so many stretches of time of about a thirtieth of a second, each with one wind. A
// whole number of them fills each of the m ticks of an assignment.
export const stretchesOf = (m) => m * Math.round((30 * PERIOD) / m);

// After so many periods the film of the flow is closed, and after so many that of the ink. By
// then what is left of older ink is too thin to show.
export const periods = { flow: 3, ink: 5 };

// Which shot has the flow of which moment. All moments here are in stretches, and so is the period.
export function filmOf({ m, turned, first, divisions }, period, sheet) {
  const tick = period / divisions;
  const mirror = (period / m) * first; // the sum of two mirrored moments, but for whole ticks
  const film = range(tick).map((moment) => ({ shot: sheet({ format: 'RG16F' }), moment }));
  let begin = 0; // the first stretch of these jets
  let taken = -1; // the last one on film
  const end = () => begin + periods.flow * period;

  // A page does now what the page whose clock is ahead by so many periods did so many ticks
  // ago. The sum of the clocks of two mirrored pages is less by as much.
  const ahead = (ticks) => mod(ticks / divisions, 1);
  const sum = (ahead) => mod(first / m - ahead, 1);
  // The last shot of a stretch, and the last one of the mirrored stretch, if there is any.
  function shotOf(i) {
    const { shot, moment } = film[mod(i, tick)];
    return { shot, ahead: ahead((i - moment) / tick) };
  }
  function mirrorOf(i) {
    if (!turned) return {};
    const { shot, ahead } = shotOf(mirror - 1 - i);
    return { mirrored: shot, sum: sum(ahead) };
  }
  const windOf = (i) => ({ ...shotOf(i), ...mirrorOf(i) });
  // The more shots are left to take, the less each is pulled. So the way to the film of the
  // last tick gets shorter in even steps, and the end leads to the start.
  const pullOf = (i) => (i < begin + tick ? 0 : 1 / (end() - i));
  // The sheet for a new shot.
  function next(i) {
    taken = i;
    film[mod(i, tick)].moment = i;
    return film[mod(i, tick)].shot;
  }
  const known = () => taken + 1 === end();
  // From a stretch on other jets blow, and their flow has to come round too.
  const again = (i) => (begin = i);
  return { tick, mirror, end, ahead, sum, shotOf, mirrorOf, windOf, pullOf, next, known, again };
}

// Take all of a film from an image.
export function develop(film, pass, numbers) {
  const developed = pass('developed(p)');
  for (const i of range(film.tick))
    developed(film.next(film.end() - film.tick + i), { image: numbers, at: (i * image.shots) / film.tick });
}
