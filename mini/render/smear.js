// Another pass over a moving picture. The first one has drawn an instant from the middle of
// its exposure, or a few. Spread the light of every point over its way, so that nothing is
// left to see between two instants. A point goes with the motion of the model, so it follows
// the arcs of the chart, faster here and slower there.
//
// One pass takes the light of five places on the way, this one and two to either side. The
// next takes that of five such means, further apart, and so on. See shutter.js.
export default `
  uniform sampler2D light;
  uniform vec3 lens, lenses[4]; // center and radius of the view, and mirrored for each other place, see camera.js
  uniform mat3 turns[4];        // from the model as it was seen there to the model here
  uniform int places;           // how many of the four are given
  uniform float share[4];       // the light of each, beside that of this one
  uniform int more;             // yet another pass follows
  // Where the picture has what a pixel showed at another place, and how far that is from the
  // edge of the chart.
  vec3 spotAt(vec2 here, vec3 point, mat3 turn, vec3 there) {
    vec2 z = here;
    if (turn != mat3(1.)) z = fromModel(turn*point,here,point); // it takes long on the square and the triangle
    vec2 spot = (there.xy+z*vec2(1.,-1.)*there.z)/size;
    return vec3(spot.x,1.-spot.y,chartEdge(z));
  }
  void main() {
    vec2 here = through(lens);
    float rim = chartEdge(here);
    // Round a disc or a ball it is black, without a look. That is half of a wide screen.
    if (rim < -.05) { result = vec4(0.,0.,0.,1.); return; }
    vec3 still = textureLod(light,uv,0.).rgb;
    // The rim itself stands still, and beyond it there is nothing to spread.
    if (rim*lens.z <= .5) { result = more == 1 ? vec4(still,1.) : develop(still); return; }
    vec3 point = toModel(here), spot = vec3(uv,rim), way;
    vec4 sum = vec4(still,1.);
    for (int i = 0; i < 4; i++) {
      // On a short way the first place gives the others, halfway there and as far behind.
      if (i < places) way = spotAt(here,point,turns[i],lenses[i])-spot;
      else way *= i == 1 ? .5 : i == 2 ? -1. : 2.;
      // There is no light from out of sight, and no way on from there. (To leave the loop
      // instead costs an iPad a tenth of its time.) Past the edge of the screen the light is
      // that of the edge.
      vec3 other = spot+way;
      if (other.z > 0.) sum += share[i]*vec4(textureLod(light,other.xy,0.).rgb,1.);
      else if (places == 1) way = vec3(0.);
    }
    vec3 mean = mix(still,sum.rgb/sum.a,smoothstep(.5,2.5,rim*lens.z));
    result = more == 1 ? vec4(mean,1.) : develop(mean);
  }`;
