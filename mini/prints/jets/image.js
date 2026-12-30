// How the film of the landing stands in a picture, see landing.js. That has fewer shots than a film. The rows of
// a flow stand apart there, each with all its shots one above the other and the first once more, for a
// file gets small when neighbors are alike. The two numbers of a flow stand side by side. Each is the root
// of its share of the fastest one, for most of a flow is slow. tools/mini-landing.mjs in the repository
// writes it so.
import { range } from '../../math.js';

export const image = { shots: 30, fastest: 1.2 };

export const imageGLSL = `
  // A shot between two of an image.
  uniform sampler2D image;
  uniform float at;
  vec2 shown(float x, float row) {
    vec2 p = vec2(.5*x,(${image.shots + 1}.*row+at+.5)/float(textureSize(image,0).y));
    vec2 root = 2.*vec2(read(image,p).x,read(image,p+vec2(.5,0.)).x)-1.;
    return ${image.fastest}*root*abs(root);
  }
  vec2 developed(vec2 p) {
    float y = p.y*float(textureSize(image,0).y/${image.shots + 1})-.5, row = floor(y);
    return mix(shown(p.x,row),shown(p.x,row+1.),y-row);
  }`;

// Take all of a film from a picture of its numbers.
export function develop(film, pass, numbers) {
  const developed = pass('developed(p)');
  for (const i of range(film.tick))
    developed(film.next(film.end - film.tick + i), { image: numbers, at: (i * image.shots) / film.tick });
}
