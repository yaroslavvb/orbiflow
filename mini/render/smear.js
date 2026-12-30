// Another pass over a moving picture. The first one has drawn the instant in the middle of
// its exposure. Spread the light of every point over its way. A point goes with the motion of
// the model, so it follows the arcs of the chart, faster here and slower there.
//
// One pass takes the light of five places on the way, this one and two to either side. The
// next takes that of five such means, further apart, and so on. See shutter.js.
import { mul } from '../math.js';

// What the shader has to know of the other places of a pass, for a view that shows the one in the middle. There the
// model stood elsewhere behind the lens. Where the lens itself was another, a lens as far off on the other side
// shows what was seen there where it is now.
export function seenElsewhere(G, { center, radius, matrix }, { from, share }) {
  const back = G.inverse(matrix);
  return {
    share,
    places: from.length,
    lenses: from.flatMap(({ center: c, radius: r }) => [
      ...center.map((x, i) => x + (x - c[i]) * (radius / r)),
      radius ** 2 / r,
    ]),
    turns: from.map((other) => mul(back, other.matrix)),
    balls: from.map((other) => other.ball),
  };
}

export default `
  uniform sampler2D light;
  uniform vec3 lenses[4];       // the lens of each other place, mirrored
  uniform mat3 turns[4];        // from the model as it was seen there to the model here
  uniform mat3 balls[4];        // how the ball under it was turned there
  uniform int places;           // how many of the four are given
  uniform float share[4];       // the light of each, beside that of this one
  // Light for another pass, or colors for the screen.
  vec4 develop(vec3 light) { return vec4(more == 1 ? light : colorOf(light),1.); }
  // Where the picture has what a pixel showed at another place, and how far that is from the
  // edge of the chart.
  vec3 spotAt(vec2 here, vec3 point, int i) {
    if (onBall) point = toModel(here,balls[i]);
    vec2 z = fromModel(turns[i]*point,here,point);
    return vec3(onScreen(lenses[i],z),chartEdge(z));
  }
  void main() {
    vec2 here = through();
    float rim = chartEdge(here);
    // Round a disc or a ball it is black, without a look. That is half of a wide screen.
    if (rim < -.05) { result = vec4(0.,0.,0.,1.); return; }
    vec3 still = textureLod(light,uv,0.).rgb;
    // The rim itself stands still, and beyond it there is nothing to spread.
    if (rim*lens.z <= .5) { result = develop(still); return; }
    vec3 point = toModel(here,ball), spot = vec3(uv,rim), way;
    vec4 sum = vec4(still,1.);
    for (int i = 0; i < 4; i++) {
      // On a short way the first place gives the others, halfway there and as far behind.
      if (i < places) way = spotAt(here,point,i)-spot;
      else way *= i == 1 ? .5 : i == 2 ? -1. : 2.;
      // There is no light from out of sight, and no way on from there. (To leave the loop
      // instead costs an iPad a tenth of its time.) Past the edge of the screen the light is
      // that of the edge.
      vec3 other = spot+way;
      if (other.z > 0.) sum += share[i]*vec4(textureLod(light,other.xy,0.).rgb,1.);
      else if (places == 1) way = vec3(0.);
    }
    result = develop(mix(still,sum.rgb/sum.a,smoothstep(.5,2.5,rim*lens.z)));
  }`;
