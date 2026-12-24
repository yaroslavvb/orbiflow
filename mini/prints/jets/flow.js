// The flow of a fluid that nothing can squeeze. Local velocity is measured in an
// orthonormal frame. In conformal coordinates its flux carries one factor of the metric
// scale. The pressure Poisson equation therefore uses an ordinary flat stencil.
// So a sheet of the flow holds the flux, and the pressure beside it.
import { pressureOf } from './pressure.js';

export const flowGLSL = (aspect) => `
  uniform sampler2D velocity;
  uniform vec2 aspect;
  uniform float dt, seconds; // a step and the time
  // The look of the flow, by the second: what it loses, and how much it is smoothed and
  // swirled.
  const float DRAG = .846, SMOOTH = 7., SWIRL = 3.;
  vec2 flux(vec2 p) { return read(velocity,p).xy; }
  vec2 flow(vec2 p) { return flux(p)/scale(p); }
  float pressure(vec2 p) { return read(velocity,p).z; }
  // How far a velocity at p takes a point of the page in so many seconds.
  vec2 drift(vec2 v, vec2 p, float seconds) { return seconds*v/(scale(p)*span*side); }
  float curl(vec2 p) {
    mat2 d = mat2(flux(p+dx)-flux(p-dx),flux(p+dy)-flux(p-dy));
    return .5*(aspect.x*d[0].y-aspect.y*d[1].x)/(scale(p)*scale(p));
  }
  vec2 stir(vec2 p) {
    vec2 mean = .25*(flow(p+dx)+flow(p-dx)+flow(p+dy)+flow(p-dy));
    vec2 v = mix(flow(p),mean,1.-exp(-SMOOTH*dt));
    // Where time turns round the pressure is a better one, and the plumes roll up by themselves.
    if (phases > divisions) return v;
    // On the ridge of a curl its slope has no direction. So the swirl goes out there,
    // or it would fray the edges of the ink.
    vec2 g = aspect*vec2(abs(curl(p+dx))-abs(curl(p-dx)),abs(curl(p+dy))-abs(curl(p-dy)));
    return v+SWIRL*dt*curl(p)*vec2(g.y,-g.x)/(length(g)+.5*abs(curl(p))+1e-6);
  }
  // Turn one direction by another. What goes straight from a to b in the disc turns
  // by along(a,b), for a straight line is an arc there.
  vec2 turn(vec2 a, vec2 b) { return mat2(a,-a.y,a.x)*b; }
  vec2 along(vec2 a, vec2 b) {
    vec2 way = normalize(vec2(1.,0.)+.25*curvature*turn(vec2(a.x,-a.y),b));
    return turn(way,way);
  }
  // The flow after a wind has carried it along.
  vec2 moved(vec2 p, vec2 wind) {
    vec2 q = p-drift(wind,p,dt);
    return exp(-DRAG*dt)*turn(along(fromPage(fract(q*side)),fromPage(fract(p*side))),stir(q));
  }
  ${pressureOf(aspect)}
  // The pressure half way, and the flow without its divergence with the whole of it.
  vec3 press(vec2 p) { return vec3(flow(p),early(p).z); }
  vec3 project(vec2 p) { vec3 all = late(p); return vec3((flux(p)-all.xy)/scale(p),all.z); }`;
