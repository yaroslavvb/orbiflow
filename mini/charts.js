// A chart maps the picture, in view radii with y pointing up, to the model. The first six words make one, and a drag
// then moves the model straight from one point to another. The others are for whom they stand under.
//   id, name   for links, for the list and for its icon in ui/icons.js
//   kind       the geometry that it shows, S, E or H, or the strip of a frieze up to its rims, or a rosette
//   toModel    the map, and glsl, the same as the body of a function of z in a shader
//   fromModel  the way back, to tell how far a picture goes, and backGLSL, the same as the
//              body of a function of p in a shader, or a place outside the edge for a point
//              out of sight. It can start from z, which is not far away and shows q
//   edge       the distance to its rim, negative outside, and edgeGLSL, the same
//   zoom       the limits of its zoom, inside zoomRange
// The list, viewer/state.js:
//   on         (scene, tc) => what of it depends on the surface, such as its map and its uniforms
//   opposite   only for surfaces with a symmetry to the opposite point
// The lens, camera.js and camera/travel.js:
//   round      it stands beside the toolbar and not under it, as what ends at a circle does
//   start      its zoom at the start, if that is not the one that a link of the full app has for z=1
//   fits       it shows a few cells, where others show a whole ball
//   middle     a place to tell its scale by, where that is not its center
//   sheet      of a map that repeats, how many units a view radius has in the numbers that tell its slide, see full.js
// The hand, input.js:
//   slide      (a, b, { depth }) => { motion, depth }, its own way to move the model for a drag from a to b, and how
//              deep the picture stands then
//   turns      the motion of the model for so far round clockwise, of a picture that goes no other way
//   ball       the space and the map of a ball that the model lies on. A hand turns that ball, and the model
//              stays where it is on it. The maps above get the turn as well, or else take that of the start
//   pans       a drag moves the picture and not the model, up and down at most so far
//   centered   a drag and a turn by its middle, wherever the hand is
//   level      no turning
//   inset      how far inside its edge the pivot of a drag has to stay
// Play, play/course.js:
//   under      the point of its ball where a point of a plane lies. Play rolls such a ball
// The shaders, render.js and viewer/picture.js:
//   far        copies as small as you like, and points too many walls away to go home over them one by one
//   largest    how large the largest copies in sight are for a turn of its ball, beside those of the whole ball
import flat from './charts/flat.js';
import figures from './charts/figures.js';
import hyperbolic from './charts/hyperbolic.js';
import spherical from './charts/sphere.js';

// A surface opens in the first chart of its kind.
export const charts = [...hyperbolic, ...flat, ...figures, ...spherical];
export { zoomRange } from './charts/edges.js';
export { plane } from './charts/flat.js';
export { lean } from './charts/sphere.js';

// What a hand moves is the model, or the ball that it lies on.
export const heldIn = ({ chart, scene }) => chart.ball ?? { G: scene.G, toModel: chart.toModel };

export const chartGLSL = ({ kind, edgeGLSL, glsl, backGLSL, ball }) => `
  const vec3 border = vec3(${kind === 'strip' ? '0.' : '.32,.38,.37'}); // a strip has no line at its rims
  uniform float setting; // a scale of the chart that depends on the surface
  uniform mat3 ball; // how the ball under the model is turned
  const bool onBall = ${!!ball};
  // A card can lose the asinh of a large negative number.
  float arsinh(float x) { return sign(x)*asinh(abs(x)); }
  // The half of a ball that faces us, and all of one from the stereographic plane.
  vec3 onGlobe(vec2 z) { return vec3(z,sqrt(max(0.,1.-dot(z,z)))); }
  vec2 facing(vec3 p) { return p.z > 0. ? p.xy : vec2(2.); }
  vec3 raised(vec2 z) { float k = 2./(1.+dot(z,z)); return vec3(k*z,k-1.); }
  float chartEdge(vec2 z) { return ${edgeGLSL}; }
  vec3 toModel(vec2 z, mat3 ball) { ${glsl} }
  vec2 fromModel(vec3 p, vec2 z, vec3 q) { ${backGLSL} }`;
