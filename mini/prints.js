// What a surface can be painted with. A print has
//   id, name    for links and for the list. nameFor(scene) can give another name
//   glsl        vec3 paint(Sample s), the color of a point. See render.js for Sample and
//               surface/shader.js for what it can call. An ink i of the pattern shows as
//               shifted(i,s.shift) in a copy
//   uniforms    (scene, tc) => what the shader reads of the two
//   animated    true if it moves by itself. Only then Time + Color has a key
//   instants    how many it asks for in an exposure, to blur what moves by itself. One is usual
//   create      (gpu, scene, run, tc) => a simulation, whose advance(picture) steps it and
//               gives more uniforms, its grid and how far a solve is
import jets from './prints/jets.js';
import clocks from './prints/clocks.js';
import pebbles from './prints/pebbles.js';
import quotient from './prints/quotient.js';

export const prints = [jets, clocks, pebbles, quotient];
