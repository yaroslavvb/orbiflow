// skin-scrolls.js — the Clocks and the Scrolls on a closed figure, worked out at every pixel of it.
//
// A print that is a picture is painted off the screen, and the figure is read off that (torus-print.js). At rest it is read off several, each as fine as it is seen (fine-coat.js). But the Clocks run, and while they did
// there was one picture for all of the figure: at his laptop's size two to six px of the screen to one of the picture's, at an iPad's half as many again, and the outlines were soft and had teeth. The Quotient beside it is a rule
// (skin-print.js), and sharp at any size.
//
// The Clocks are one too. Every copy of the surface's piece has the one scroll, at a time and in a colour of its own (clocks.js), and a closed figure is as large as one piece. So each pixel is folded home into the piece, over the
// wall that it is farthest beyond, as in the hyperbolic picture (clocks-fold-gl.js), and reads there the scroll that is baked once for all surfaces (clocks-ball-gl.js). On the plane, on the ball and on the hyperbolic plane alike: a
// wall is a line there, the way home over it a matrix, and only the way out from the scroll's middle knows which of the three it is.
// Nothing is painted for it and nothing sent to the card but what each kind of copy shows at the moment, six fours to a kind. (In WebKit a canvas sent to the card costs 6 to 8 ms.)
//
//   scrollsOn(worn, shape, rule, tile) -> what the stage is told: `worn` (clocks-view.js, worn) with the mesh in parts and where the way of each part's places begins; null where it cannot be
//                                   shape: the figure's record, closed or as it opens; null: the donut, which the stage draws itself, and tile: from that one's tile to the plane (torus-print.js, cellOf, home)
//                                   rule: the Quotient's, by which a hyperbolic mesh falls into hexagons (skin-print.js), and by which an opening has its parts already; no other surface needs one
//   SCROLL_SKIN_GLSL                scrollInk(q, qx, qy): the colour of the place q of a part, which goes by qx and qy from pixel to pixel
//   createScrollWear(gl)         -> { look(u, worn, px), from(u, start) }: the program in use is told of it, as a rule's is (skin-shaders.js, createSkinWear). px: pixels of the picture being drawn to a CSS pixel
//   noScrolls(gl, u, spare)         and a program that wears none is told so; spare: a texture unit that has a picture
//   isScrollBaked(), bakeStep()     what is read has to be made first, 40 ms in steps

import { tcLocate } from './tc-kernel.js';
import { KIND_WIDE, SCROLL_LAID_GLSL, bakeScroll, bakeStep, fillScrollTextures, inksOf, packKinds, tellFronts } from './clocks-ball-gl.js';
import { SHUTTER_LIGHT_GLSL, bindTex2D, setTexParams } from './gl-utils.js';
import { skinParts } from './skin-print.js';
import { I3, apply, inv, mul } from './hyp.js';
import { inv3 } from './gl-math.js';
import { sameView } from './three-planes.js';

export { bakeStep };
export const isScrollBaked = () => !!bakeScroll(undefined, 0);

/** A place of a closed figure lies at the most so many walls from the middle of its part. (Three are the most that any surface of the catalogue has between them) */
const STEPS = 16;
const KAPPA = { H: 1, E: 0, S: -1 };
/** The plane and the ball have no hexagons: their meshes are one part, told in the model's home frame. */
const WHOLE = { 0: { rule: 0, kappa: 0, exact: [], at: [0, 0, 0], pre: I3 }, [-1]: { rule: 0, kappa: -1, exact: [], at: [0, 0, 0], pre: I3 } };

// ---- where the figure's places lie

/** A mesh in parts, kept with it for as long as it is told from the same home. */
const cut = new WeakMap();
function partsOf(shape, rule) {
  if (shape.partsOf) return shape.partsOf(rule);
  const mesh = shape.mesh.at(1), home = shape.home ?? I3, had = cut.get(mesh.uv);
  if (had?.rule === rule && sameView(had.home, home)) return had.made;
  const made = skinParts(rule, mesh, home);
  cut.set(mesh.uv, { rule, home, made });
  return made;
}
/** From the frame M that places are told in into the piece, over the walls that the place c lies beyond; and the kind of copy there. */
function startOf({ set, toPiece }, M, c) {
  const to = mul(toPiece, M), { f, vi } = tcLocate(set.tc, apply(to, c));
  return { M: mul(f, to), kind: vi };
}
export function scrollsOn(worn, shape, rule, tile = null) {
  if (!shape) return tile && { ...worn, made: null, starts: [startOf(worn, tile, [0.5, 0.5, 1])] };
  const K = KAPPA[worn.set.kind], by = rule ?? WHOLE[K];
  if (!by) return null;
  const made = partsOf(shape, by), back = K > 0 ? inv : inv3, { tri, places } = made;
  return {
    ...worn, made,
    starts: made.parts.map(({ first, count, from, start, own }) => {
      const o = 3 * (from + tri[first + 3 * Math.floor(count / 6)]);
      return startOf(worn, own ?? mul(shape.home ?? I3, back(start.M)), [places[o], places[o + 1], places[o + 2]]);
    }),
  };
}

// ---- the program

export const SCROLL_SKIN_GLSL = `${SHUTTER_LIGHT_GLSL}${SCROLL_LAID_GLSL}
uniform highp sampler2D uScPiece;     // the piece, four places to a row (pieceOf): two rows of what the scroll is, then one to each of its walls: the line it is, on which what lies beyond it is above 0, and the kind of copy over it; and the way home over it, by columns
uniform highp sampler2D uScTimes;     // the kind that a kind becomes over a wall
uniform ivec2 uScOn;                  // how many rows that has (0: the figure wears no scrolls), and the kind of copy that the way of these places begins in
uniform mat3 uScFrom;                 // and from their frame into the piece (it comes by its rows)
uniform vec2 uScNow;                  // pixels to a CSS pixel; and from where the exposure goes, in steps back from now
// (few uniforms: a phone has room for 224 vectors of them, and the program that draws the figure takes 207 without these. test/skin-scrolls.test.js counts them)
vec4 scOf(int x, int y) { return texelFetch(uScPiece, ivec2(x, y), 0); }
/** The vector of a place, brought onto the plane, the ball or the hyperboloid: a triangle's inside is a mix of its corners'. */
vec3 scrollSheet(vec3 p) { float K = scOf(0, 0).w; return K > 0. ? p*inversesqrt(max(1e-12, p.z*p.z - dot(p.xy, p.xy))) : K < 0. ? normalize(p) : p/p.z; }
/** The same for a place that a motion has carried, by its first two numbers alone on the hyperbolic plane: the card has seven digits, and the way home over a wall of a surface with many handles is long. */
vec3 scrollMoved(vec3 p) { return scOf(0, 0).w > 0. ? vec3(p.xy, sqrt(1. + dot(p.xy, p.xy))) : scrollSheet(p); }
vec4 scrollInk(vec3 q, vec3 qx, vec3 qy) {
  // (its two directions and its place, as lines; the ground; and with them the geometry, 1, 0 or -1, how far it reaches, how many kinds of copy there are, and how strong it is where it is empty)
  vec4 along = scOf(0, 0), across = scOf(1, 0), at = scOf(2, 0), ground = scOf(3, 0);
  float K = along.w, reach = across.w;
  int kind = uScOn.y;
  q = scrollMoved(q*uScFrom); qx = qx*uScFrom; qy = qy*uScFrom;
  for (int i = 0; i < ${STEPS}; i++) {
    float far = 1e-6; int over = -1;
    for (int j = 2; j < uScOn.x; j++) { float s = dot(scOf(0, j).xyz, q); if (s > far) { far = s; over = j; } }
    if (over < 0) break;
    mat3 home = mat3(scOf(1, over).xyz, scOf(2, over).xyz, scOf(3, over).xyz);
    q = scrollMoved(home*q); qx = home*qx; qy = home*qy;
    if (at.w > 1.5) kind = int(255.*texelFetch(uScTimes, ivec2(int(scOf(0, over).w + .5), kind), 0).r + .5);
  }
  vec4 c = vec4(ground.rgb, 1.);
  // the place as the scroll's own frame has it, straight out from its middle, and how far a pixel goes there (clocks-fold-gl.js)
  float A = dot(along.xyz, q), B = dot(across.xyz, q), s2 = A*A + B*B, s = sqrt(s2), up = dot(at.xyz, q), f = 1. - K*s2/6., bend = .3*K*K*s2 - K/3.;
  // (the far half of a ball, where a place lies as far aside as one in front of it does)
  if (K < 0. && up <= 0.) return c;
  if (K != 0. && s > 3e-2) { f = (K > 0. ? asinh(s) : atan(s, up))/s; bend = (inversesqrt(max(1e-6, 1. + K*s2)) - f)/s2; }
  vec2 dA = vec2(dot(along.xyz, qx), dot(along.xyz, qy)), dB = vec2(dot(across.xyz, qx), dot(across.xyz, qy)), df = bend*(A*dA + B*dB), a = (f*dA + A*df)/reach, b = -(f*dB + B*df)/reach;
  layScroll(c, ground.rgb, ground.w, scOf(0, 1), f/reach*vec2(A, -B), vec2(a.x, b.x), vec2(a.y, b.y), kind, 1., 1., uScNow.x, vec2(uScNow.y, 0.));
  return c;
}`;

/**
 * The piece as the card has it, sixteen numbers to a row: what the scroll is, its inks in this theme, and each wall; and the table of the kinds. A place is beyond a wall where it is nearer to the copy of the piece's point over it
 * than to that point itself. (A kind is a byte in the table: there are 192 at the most, tc-kernel.js, CLOCK_MAX_INDEX.)
 */
export function pieceOf({ set, dark, ground }) {
  const { kind, walls, p0, q, r, fr: [a, b], N } = set, c = Math.cos(set.turn || 0), s = Math.sin(set.turn || 0), rows = 2 + walls.length, table = new Float32Array(16 * rows), { faint, tint } = inksOf(dark);
  // (a vector told as a line: what it makes with a place)
  const line = ([x, y, z]) => (kind === 'H' ? [x, y, -z] : kind === 'S' ? [x, y, z] : [x, y, -(x * q[0] + y * q[1])]);
  table.set([
    ...line(a.map((x, i) => c * x - s * b[i])), KAPPA[kind], ...line(a.map((x, i) => s * x + c * b[i])), r, ...(kind === 'S' ? q : [0, 0, 1]), N, ...ground.map((x) => x / 255), faint, ...tint,
  ]);
  walls.forEach(({ w, gInv: g, vi }, i) => {
    const d = [w[0] - p0[0], w[1] - p0[1], w[2] - p0[2]], n = kind === 'E' ? [2 * d[0], 2 * d[1], p0[0] ** 2 + p0[1] ** 2 - w[0] ** 2 - w[1] ** 2] : line(d);
    table.set([...n, vi, g[0], g[3], g[6], 0, g[1], g[4], g[7], 0, g[2], g[5], g[8], 0], 16 * (i + 2));
  });
  return { rows, table, times: Uint8Array.from({ length: N * N }, (_, i) => set.mul[i]) };
}

/** The units of its textures (the shutter's are 0 and 1, the picture's and the sharp ones' 2 and 3, the last picture's 4, the signs' 5). */
const UNITS = { uScroll: 6, uSpine: 7, uKind: 8, uScPiece: 9, uScTimes: 10 };
export function noScrolls(gl, u, spare) {
  gl.uniform2i(u.uScOn, 0, 0);
  for (const name in UNITS) gl.uniform1i(u[name], spare);
}
export function createScrollWear(gl) {
  let on = null, told = null, buf = null;
  for (const what of ['webglcontextlost', 'webglcontextrestored']) gl.canvas?.addEventListener?.(what, () => { on = told = null; });
  function make() {
    const tex = (how) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); setTexParams(gl, gl.TEXTURE_2D, how, how, gl.CLAMP_TO_EDGE); return t; };
    on = { uScroll: tex(gl.LINEAR), uSpine: tex(gl.LINEAR), uKind: tex(gl.NEAREST), uScPiece: tex(gl.NEAREST), uScTimes: tex(gl.NEAREST), kinds: 0 };
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    fillScrollTextures(gl, on.uScroll, on.uSpine);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  function lay(worn) {
    const { set, kinds, still, dark } = worn, N = kinds.length;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (told?.set !== set || told.dark !== dark) {
      const { table, rows, times } = pieceOf(worn);
      bindTex2D(gl, on.uScPiece, UNITS.uScPiece); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, rows, 0, gl.RGBA, gl.FLOAT, table);
      bindTex2D(gl, on.uScTimes, UNITS.uScTimes); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, set.N, set.N, 0, gl.RED, gl.UNSIGNED_BYTE, times); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    }
    buf = packKinds(kinds, still, buf);
    bindTex2D(gl, on.uKind, UNITS.uKind);
    if (on.kinds === N) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, KIND_WIDE, N, gl.RGBA, gl.FLOAT, buf);
    else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, KIND_WIDE, N, 0, gl.RGBA, gl.FLOAT, buf); on.kinds = N; }
    told = worn;
  }
  return {
    look(u, worn, px) {
      if (!on) make();
      // (once for all the moments of an exposure)
      if (told !== worn) lay(worn);
      for (const name in UNITS) gl.uniform1i(u[name], bindTex2D(gl, on[name], UNITS[name]));
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(u.uScNow, px, tellFronts(gl, u, worn));
    },
    from(u, { M, kind }) { gl.uniformMatrix3fv(u.uScFrom, false, M); gl.uniform2i(u.uScOn, 2 + told.set.walls.length, kind); },
  };
}
