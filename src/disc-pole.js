// disc-pole.js — the two round pictures of the hyperbolic plane that a surface can unfold into, by one number. Pure: no DOM, no GL.
//
// A place of the plane is a point (x, y, z) of the hyperboloid (hyp.js). Seen from the point (0, 0, −pole) below it, it stands in the picture at
// (x, y) / (z + pole). With pole 1 that is Poincaré's disc, where every angle is true; with pole 0 it is Klein's, where every line is straight; and between
// the two the one goes over into the other. So the opening that ends in Klein's disc is the same as the one that ends in Poincaré's, with another number
// (open-shape.js, open-unfold.js, gl3-printed.js). Until Thu 24 Dec 2026 a surface opened in Klein's disc as a sheet of paper that wore no print.
//
// What a print is read by does not change: the place in Poincaré's disc (`uv` of a mesh, the pictures the Pattern's stage draws), or the place itself.
//
//   poleOf(chart)          the number of a chart by its name: 0 of 'klein', 1 of every other
//   seenAt(p, pole)        where the place p stands: [x, y]
//   seenFar(d, pole)       how far from the middle of the picture a place stands that lies d from it
//   poincareOf(x, y, pole) the place of Poincaré's disc that stands there: [x, y]
//   POLE_GLSL              the two ways on the card: seenFrom(q, len, pole) of a vector q and its length, discOf(p, pole) of a place of the picture

const POLE = { klein: 0 };
export const poleOf = (chart) => POLE[chart] ?? 1;

export function seenAt(p, pole) { const k = 1 / (p[2] + pole); return [p[0] * k, p[1] * k]; }

export const seenFar = (d, pole) => Math.sinh(d) / (Math.cosh(d) + pole);

export function poincareOf(x, y, pole) {
  const s = x * x + y * y, d = Math.sqrt(Math.max(1e-16, 1 - s + s * pole * pole)), k = (pole + d) / (d * (1 + d) + s * pole * (1 - pole));
  return [x * k, y * k];
}

export const POLE_GLSL = `
/** Where the place that the vector q tells stands in the disc seen from (0, 0, -pole), q being so long. */
vec2 seenFrom(vec3 q, float len, float pole) { return q.xy/(q.z + pole*len); }
/** The place of Poincare's disc that stands at p there. */
vec2 discOf(vec2 p, float pole) {
  if (pole == 1.) return p;
  float s = dot(p, p), d = sqrt(max(1e-8, 1. - s + s*pole*pole));
  return p*(pole + d)/(d*(1. + d) + s*pole*(1. - pole));
}`;
