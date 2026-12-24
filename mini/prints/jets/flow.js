// The flow of a fluid that nothing can squeeze. Local velocity is measured in an
// orthonormal frame. In conformal coordinates its flux carries one factor of the metric
// scale. The pressure Poisson equation therefore uses an ordinary flat stencil.
// So a sheet of the flow holds the flux, and the pressure beside it.
import { pressureOf } from './pressure.js';

export const flowGLSL = (aspect) => `
  uniform sampler2D velocity;
  uniform float dt, seconds; // a step and the time
  // What the flow loses by the second, and how far it spreads, in areas of a texel.
  const float DRAG = .846, SPREAD = 15.;
  vec2 flux(vec2 p) { return read(velocity,p).xy; }
  vec2 flow(vec2 p) { return flux(p)/scale(p); }
  float pressure(vec2 p) { return read(velocity,p).z; }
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
  // The flow after a wind has carried it along, the one in the middle of the way.
  vec2 moved(vec2 p, vec2 middle, vec2 wind) {
    vec2 q = p-drift(wind,middle,dt);
    return exp(-DRAG*dt)*times(along(fromPage(fract(q*side)),fromPage(fract(p*side))),smoothed(q));
  }
  ${pressureOf(aspect)}
  // The pressure half way, and the flow without its divergence with the whole of it.
  vec3 press(vec2 p) { return vec3(flow(p),early(p).z); }
  vec3 freed(vec2 p) { vec3 all = late(p); return vec3((flux(p)-all.xy)/scale(p),all.z); }`;
