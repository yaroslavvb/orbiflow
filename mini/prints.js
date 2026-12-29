// What a surface can be painted with. A print has
//   id, name    for links and for the list
//   glsl        vec3 paint(Sample s), the color of a point. See render.js for Sample and
//               surface/shader.js for what it can call. An ink i of the pattern shows as
//               shifted(i,s.shift) in a copy
//   uniforms    (scene, tc) => what the shader reads of the two
//   animated    true if it moves by itself. Only then Time + Color has a key
//   create      (gpu, scene, tc) => a simulation. That is a function that goes on to a picture, and
//               gives uniforms for it, its grid, how far a solve is and whether it looks anew
import jets from './prints/jets.js';
import clocks from './prints/clocks.js';
import pebbles from './prints/pebbles.js';
import quotient from './prints/quotient.js';

export const prints = [jets, clocks, pebbles, quotient];
