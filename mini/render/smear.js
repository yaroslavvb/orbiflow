// Another pass over a moving picture. The first one has drawn a few instants of its
// exposure, a gap apart. Spread the light of every point over its way through the gap, so
// that nothing is left to see between them. A point goes with the motion of the model, so
// it follows the arcs of the chart, faster here and slower there.
//
// One pass takes the mean of three places on the way. The next takes that of three such
// means, three times as far apart, and so on.
export default `
  uniform sampler2D light;
  uniform vec3 lens, old;   // center and radius of the view, now and a step ago
  uniform mat3 back, forth; // from the model now to the model a step ago, and a step on
  uniform float share;      // the light of either other place, beside that of this one
  uniform int more;         // yet another pass follows
  // There is no light from out of sight. Past the edge of the screen it is that of the edge.
  vec4 lightAt(vec2 here, vec3 point, mat3 step, vec3 then) {
    vec2 z = fromModel(step*point,here,point);
    vec2 spot = (then.xy+z*vec2(1.,-1.)*then.z)/size;
    float seen = chartEdge(z) > 0. ? share : 0.;
    return seen*vec4(texture(light,vec2(spot.x,1.-spot.y)).rgb,1.);
  }
  void main() {
    vec2 here = through(lens);
    float rim = chartEdge(here)*lens.z;
    vec3 still = texture(light,uv).rgb;
    // The rim itself stands still, and beyond it there is nothing to spread.
    if (rim <= .5) { result = more == 1 ? vec4(still,1.) : develop(still); return; }
    vec3 point = toModel(here);
    vec4 sum = vec4(still,1.)+lightAt(here,point,back,old)+lightAt(here,point,forth,2.*lens-old);
    vec3 mean = mix(still,sum.rgb/sum.a,smoothstep(.5,3.,rim));
    result = more == 1 ? vec4(mean,1.) : develop(mean);
  }`;
