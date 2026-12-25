// The flow of a fluid that nothing can squeeze. Local velocity is measured in an
// orthonormal frame. In conformal coordinates its flux carries one factor of the metric
// scale. The pressure Poisson equation therefore uses an ordinary flat stencil.
// So a sheet of the flow holds the flux, and the pressure beside it.
import { young } from '../../clock.js';
import { range } from '../../math.js';
import { touch } from './atlas.js';
import { coarse } from './far.js';
import { pressureOf } from './pressure.js';

// The flow keeps one grid. Its texel is what makes the fluid thick, and a small cell looks best
// in a thick one, on the hyperbolic plane only with a clock. A page has a whole number of texels.
export function flowSize({ scene: { kind, cost }, side }) {
  const texels = {
    H: side > 1 && cost < 2.06 ? 113 : 160,
    E: touch ? 224 : 320,
    S: cost > 1.94 ? 96 : 160,
  }[kind];
  return side * Math.floor(Math.min(texels, 480 / side));
}

export const flowGLSL = (span) => `
  uniform sampler2D velocity;
  uniform float dt, seconds; // a step and the time
  // What the flow loses by the second, and how far it spreads, in areas of a texel.
  const float DRAG = .846, SPREAD = 15.;
  vec2 flux(vec2 p) { return read(velocity,p).xy; }
  vec2 flow(vec2 p) { return flux(p)/scale(p); }
  float pressure(vec2 p) { return read(velocity,p).z; }
  // The wind that carries the flow and the ink. What the jets that catch do to it is on film.
  vec2 caught(vec2 p);
  vec2 wind(vec2 p) { return flow(p)+caught(p); }
  // How far a velocity at p takes a point of the page in so many seconds.
  vec2 drift(vec2 v, vec2 p, float seconds) { return seconds*v/(scale(p)*span*side); }
  // The flow after what its thickness spreads in a step. A look between two texels, a part f of
  // the way, spreads it by f(1-f) already. Take that off, or a fast stream would be thicker than
  // a slow one. A page has as many texels up as across, so on a long one they are long too. On one
  // of more than four squares five looks could not spread so far across, and next to nothing along.
  vec2 smoothed(vec2 p) {
    vec2 f = fract(p/(dx+dy)-.5), s = .5*(SPREAD*dt*clamp(span.yx/span,.25,4.)-f*(1.-f));
    return (1.-2.*(s.x+s.y))*flow(p)+s.x*(flow(p+dx)+flow(p-dx))+s.y*(flow(p+dy)+flow(p-dy));
  }
  // What goes straight from a to b in the disc turns by along(a,b), for a straight line is
  // an arc there.
  vec2 along(vec2 a, vec2 b) {
    vec2 way = normalize(vec2(1.,0.)+.25*curvature*times(bar(a),b));
    return times(way,way);
  }
  // The flow after the wind has carried it along for a step, the one in the middle of the way.
  vec2 moved(vec2 p) {
    vec2 middle = p-drift(wind(p),p,.5*dt), q = p-drift(wind(middle),middle,dt);
    return exp(-DRAG*dt)*times(along(fromPage(fract(q*side)),fromPage(fract(p*side))),smoothed(q));
  }
  ${pressureOf(span)}
  // The pressure half way, and the flow without its divergence with the whole of it.
  vec3 press(vec2 p) { return vec3(flow(p),early(p).z); }
  vec3 freed(vec2 p) { vec3 all = late(p); return vec3((flux(p)-all.xy)/scale(p),all.z); }`;

// Solve for the flow, by a quarter of a stretch of time at once, for a narrow stream leaves its
// nozzle in less than a 60th of a second. In the middle of each stretch a film gets a shot of it.
export function solver({ scene, run, pass, sheetsOf, flowSheet, film, winds, stretch }) {
  const blow = pass('vec3(push(p,moved(p)+fall(p)),pressure(p))');
  const [press, free, sift, gather] = ['press(p)', 'freed(p)', 'surplusOf(p)', 'farOf(p)'].map(pass);
  const carry = pass('wind(p)');
  const [hold, shoot] = film ? ['hold(p)', 'flow(p)'].map(pass) : [];
  let [velocity, spare] = [flowSheet(), flowSheet()];
  // The far part of the pressure and what it is made from.
  const farSheet = sheetsOf(1, ...coarse(scene.span));
  const [surplus, far] = range(2).map(() => farSheet({ format: 'RG16F' }));

  // Take the divergence out of the flow. What little is left makes the far pressure, which the
  // next step feels.
  function relax({ velocity, spare, surplus, far }) {
    press(spare, { velocity });
    free(velocity, { velocity: spare });
    sift(surplus, { velocity });
    gather(far, { surplus });
  }
  return function march(quarter) {
    const here = Math.floor(quarter / 4); // the stretch that goes on
    const part = quarter % 4;
    const moment = { seconds: young(((quarter + 1) * stretch) / 4), dt: stretch / 4 };
    const inputs = { velocity, spare, far, ...moment, ...film?.mirrorOf(here) };
    run('blow', { scene, pass, ...inputs }, ({ spare, ...inputs }) => blow(spare, inputs));
    [velocity, spare] = [spare, velocity];
    run('pressure', { scene, pass, velocity, spare, surplus, far }, relax);
    if (film && part === 1) {
      hold(spare, { velocity, ...film.shotOf(here), pull: film.pullOf(here) });
      [velocity, spare] = [spare, velocity];
      shoot(film.next(here), { velocity });
    }
    // The wind of a stretch is the one in its middle, and until then the last one there is.
    if (part < 2) carry(winds.next(here), { velocity, ...film?.mirrorOf(here) });
  };
}
