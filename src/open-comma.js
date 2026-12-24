// open-comma.js — the motif of a surface that wears no print, on its open tile and on every copy of it. Pure: no DOM, no GL.
//
// Plain, the surface has its two colours and nothing on them. Closed that is a figure; laid flat, one tile and all its copies are one colour, and only their edges say
// where a tile is and none of them which way up it lies. The Folding's paper had a motif in its deeper tone for that. So has the open tile here: one comma, as the page's own
// commas are cut (motifs.js, buildCommaPoly), in the middle of the largest circle that the tile has room for. It comes up as the sheet comes to lie flat (gl3-printed.js):
// the closed figure has none, and so the press changes nothing. A copy that lies over a mirror has it the other way round, as it should.
//
//   commaIn(ring, spots, kappa)   -> [x, y, k], where it lies in the tile's flat picture and how many times larger than there it is drawn, for commaAt, in whose own frame its arc has
//                             the radius 1. ring: the tile's outline there, [[x, y], …]; spots: places in it to look from; kappa -1: the picture is a globe's, and is larger the farther out
//   commaSought(ring, spots, kappa, rest)   the same in steps (in-steps.js): every place is asked for every side of the outline, some 6 ms of work on a large tile
//   roomAt(ring, p)        how far the outline is from p, less than 0 outside it
//   COMMA_GLSL             commaAt(p, at): how much of the pixel at p of that picture the comma covers

import { whole } from './in-steps.js';

/** Its head's radius, how far round its tail goes, and the circle that holds it all: x, y, radius (its arc is 1 about the origin, the head at the angle 0). */
export const HEAD = 0.38, SWEEP = 2, HELD = [0.46, 0.3, 1.02];
/** So much of the room the comma takes. */
const SHARE = 0.74;

export function roomAt(ring, [x, y]) {
  let least = Infinity, inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j], [bx, by] = ring[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2);
    if (ay > y !== by > y && x < ax + ((y - ay) / dy) * dx) inside = !inside;
  }
  return (inside ? 1 : -1) * Math.sqrt(least);
}

export function* commaSought(ring, spots, kappa, rest) {
  const roomOf = (p) => roomAt(ring, p) / (kappa < 0 ? 1 + p[0] * p[0] + p[1] * p[1] : 1);
  let at = null, room = 0;
  for (const p of spots) { const r = roomOf(p); if (r > room) { room = r; at = p; } yield* rest(); }
  if (!at) return null;
  // (from the best of the places uphill, in ever smaller steps, and looking about in other ways each time: along the middle of two sides there is but one way up)
  for (let step = room / 2, turn = 0; step > room / 200; step /= 2, turn += 0.17) for (let again = true; again;) {
    again = false;
    yield* rest();
    for (let k = 0; k < 16; k++) {
      const a = turn + (k * Math.PI) / 8, p = [at[0] + step * Math.cos(a), at[1] + step * Math.sin(a)], r = roomOf(p);
      if (r > room * 1.0005) { room = r; at = p; again = true; }
    }
  }
  return [...at, HELD[2] / (SHARE * roomAt(ring, at))];
}
export const commaIn = (ring, spots, kappa = 0) => whole(commaSought(ring, spots, kappa, function* () {}));

export const COMMA_GLSL = `
float commaAt(vec2 p, vec3 at) {
  p = at.z*(p - at.xy) + vec2(${HELD[0]}, ${HELD[1]});
  vec2 x = dFdx(p), y = dFdy(p);
  float px = sqrt(abs(x.x*y.y - x.y*y.x)) + 1e-9, u = atan(p.y, p.x)/${SWEEP.toFixed(1)}, d = length((p - vec2(1., 0.))/vec2(1., .9)) - ${HEAD};
  if (u > 0.) d = min(d, u < 1. ? abs(length(p) - 1. + .08*u) - ${HEAD}*pow(1. - u, 1.25) : length(p - .92*vec2(cos(${SWEEP.toFixed(1)}), sin(${SWEEP.toFixed(1)}))));
  // (one that is but a few pixels large would only flicker)
  return clamp(.5 - d/px, 0., 1.)*smoothstep(1.5, 4., 1./px);
}`;
