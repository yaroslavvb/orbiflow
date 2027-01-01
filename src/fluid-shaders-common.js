// fluid-shaders-common.js — Shared GLSL ES 3.00 building blocks for fluid simulation, display, sphere, cusp, and zoom shaders.

import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { SHEETS_GLSL } from './fluid-sheets.js';
import { smoothstep } from './gl-math.js';
import { withFacts } from './gl-utils.js';
/**
 * The text of a program that is drawn with at one scale, the only one that the page has (fluid-quality.js, MULTISCALE_DEFAULT): without the fine eddies that an enlarged picture and a window have at two. Its noise
 * was half of what the card built for the display of the hyperbolic plane, at the first draw of every visit, and nobody saw it.
 */
export const atOneScale = (text) => withFacts(text, { uMsCascade: '0.0', uCascadeAmp: '0.0' });
export const GLSL_HDR = `#version 300 es
precision highp float;
precision highp int;
`;

// The display passes already use uDark > 0.5 for lighting. A third value
// keeps that lighting while giving dark Jets a black ground at every tap.
export const fluidDarkMode = (dark, jets) => dark ? (jets ? 2 : 1) : 0;
export const fluidGroundGLSL = (mode = 'uDark') =>
  `(${mode} > 1.5 ? vec3(0.0) : ${mode} > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973))`;

// The walls of a hyperbolic piece, as packHypWallBuf (fluid-gl-programs.js) packs them: uWallW, a wall's vector, and in its w
// whether the way over it mirrors (-1); uWallInv0 to 2, the matrix that brings a place back over it, and in the first one's w
// which inks change places there.
export const WALL_UBO_GLSL = `
layout(std140) uniform WallBlock {
  vec4 uWallW[${MAX_FLUID_WALLS}];
  vec4 uWallInv0[${MAX_FLUID_WALLS}];
  vec4 uWallInv1[${MAX_FLUID_WALLS}];
  vec4 uWallInv2[${MAX_FLUID_WALLS}];
};`;

/**
 * "Time + Color" with a time reversal (fluid-turn-gl.js): the two inks at a place, both the film's, the one that the jets that blow have laid and the
 * one that is going to be caught (each: colour times amount, and the amount). One wind carries both, so they are two dyes in one fluid: a place shows their mixture,
 * as much of it as there is of the stronger. In the mixture the stronger counts for far more than its share, by the fourth power, for the two are not to be seen one through the other: ink fades with its
 * age, and the one that is nearer in time to its own jet has nearly all of the place. A black one has no claim to it, for it counts by its light where it has little.
 *
 * Nothing but the two inks at the place itself decides. So the picture has no edge that neither ink has: from where the one is stronger to where the other is, each goes over into the other
 * as slowly as the inks grow old along the flow. Until Sun 27 Dec 2026 the one that was stronger round about had a start, and there was a line where the neighbourhoods were alike, on which
 * plumes ended as if they were cut: "I can clearly see the boundary between forward and backward flows, it looks unnatural". `much`: how much there is of the one and of the other (the film
 * comes in by degrees when a solve ends). The same picture comes out when the two change places, and so it keeps the law. (tc-turn.js, turnMeet, says the same.)
 */
export const TURN_MEET_GLSL = `
float inkStrength(vec4 c) { return min(c.a, 2.0 * max(c.r, max(c.g, c.b))) + 1e-3 * c.a; }
vec4 meet(vec4 ink, vec4 film, vec2 much) {
  ink *= much.x; film *= much.y;
  vec2 s = vec2(inkStrength(ink), inkStrength(film)), k = s / max(1e-6, max(s.x, s.y)), w = k * k * k;
  return (w.x * ink + w.y * film) / max(1e-6, dot(w, k));
}
`;

/** A picture read by a cubic (Catmull and Rom's), in five looks between its texels: it takes far less of the finest detail than the card's own reading. */
export const CUBIC_GLSL = `
vec4 cubicAt(sampler2D t, vec2 x) {
  vec2 n = vec2(textureSize(t, 0)), p = x * n - 0.5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2, w = w1 + w2;
  vec2 a = (i - 0.5) / n, m = (i + 0.5 + w2 / w) / n, b = (i + 2.5) / n;
  float l = w0.x * w.y, r = w3.x * w.y, d = w.x * w0.y, u = w.x * w3.y, c = w.x * w.y;
  return (textureLod(t, m, 0.0) * c + textureLod(t, vec2(a.x, m.y), 0.0) * l + textureLod(t, vec2(b.x, m.y), 0.0) * r
    + textureLod(t, vec2(m.x, a.y), 0.0) * d + textureLod(t, vec2(m.x, b.y), 0.0) * u) / (c + l + r + d + u);
}`;

/** An edge in the film's ink is two and a half of its texels wide in the middle, and one in the fluid's own, which goes from cell to cell at every step, four and more (his strip and 442 at one to four times, Mon 28 Dec 2026). So a texel of the film counts for so much of one of the fluid's in the page's measure of sharpness. */
export const FILM_EDGE = 2.5 / 4;
/**
 * How a window of finer ink makes such an edge shorter (steepen): `by` times for each of its own pixels that a cell of the film is wide, and `most` times at the most. That begins where a cell is so many pixels wide as the first number of steepFrom says, and all of it is there at the second. In the plane a pixel of the window
 * is about one of the screen, and a picture that is hardly magnified there is read crisply as it is. A chart that bends the plane (`bends`) shows one as large as two and three of the screen where the plane lies large, and there it begins as soon as a cell is as wide as such a pixel: on the ring a cell of his strip, twelve
 * units long, is 1.3 of them wide, and with the numbers of the plane half of its edges were 3.8 px wide for 2.6 (Thu 31 Dec 2026).
 */
const STEEP = Object.freeze({ by: 1.4, most: 6 }), FROM = Object.freeze([1.2, 2]), FROM_BENT = Object.freeze([0.9, 1.3]);
export const steepFrom = (bends) => (bends ? FROM_BENT : FROM);
/**
 * So an edge that is seen through a window says nothing of how large the film's cells are there. How long a texel of the fluid's own ink would be, whose edges are as wide: `cell`, how long a cell of the film is, `texel`, how long a pixel of the window, both on the surface. By this the page tells how sharp a film is under a
 * window (fluid-display-flat.js, fluid-ppt.js). Until Thu 31 Dec 2026 it went by the film's cells, and called his ∗442 on the inverted plane soft, 2.0 px of the screen to a texel, where half of the edges were 1.9 px wide.
 */
export function edgeTexel(cell, texel, bends = false) {
  const wide = cell / texel, all = smoothstep(...steepFrom(bends), wide);
  return (FILM_EDGE * Math.max(cell, texel)) / (1 + all * (Math.max(1, Math.min(STEEP.most, STEEP.by * wide)) - 1));
}
const inGLSL = (x) => x.toFixed(1), rampGLSL = (from) => `smoothstep(${from.map(inGLSL).join(', ')}, wide)`;
/**
 * An ink of the film where a zoom window magnifies it: `c`, read softly, at the place u of a picture on which the film's cells are `cell` wide in its own coordinates. `grid`: how many
 * cells a pixel of the window goes, across the picture and up it: along the window's one side and its other. A cell need not be as high as it is long, so how many pixels wide it is
 * is counted across the edge. The film's edges are some two cells wide, which is a blur there, beside the window's own ink. So the colours a little way up and down the
 * slope are asked for, and the way from the one to the other is made as short as a pixel or two. A place where the colour goes on evenly stays as it
 * is, for it lies in the middle between its two; and so does one where there is no slope. `by`: how much of this there is to be, for a picture that is hardly magnified is
 * read crisply as it is (`much`: the line that says it, by steepFrom).
 */
const steepenGLSL = (much) => `
vec4 steepen(sampler2D t, vec2 u, vec2 cell, vec4 grid, vec4 c, out float by) {
  vec2 x = vec2(1.5 * cell.x, 0.0), y = vec2(0.0, 1.5 * cell.y);
  vec4 gx = textureLod(t, u + x, 0.0) - textureLod(t, u - x, 0.0), gy = textureLod(t, u + y, 0.0) - textureLod(t, u - y, 0.0);
  // (the way in which the four numbers change most: the first axis of their slopes' squares)
  float a = dot(gx, gx), b = dot(gx, gy), d = dot(gy, gy), l = 0.5 * (a + d) + sqrt(0.25 * (a - d) * (a - d) + b * b);
  vec2 n = a > d ? vec2(l - d, b) : vec2(b, l - a);
  n /= max(1e-9, length(n));
  float wide = 1.0 / max(1e-6, length(n.x * grid.xy + n.y * grid.zw));
  by = ${much};
  n *= 1.75;
  vec4 low = textureLod(t, u - n * cell, 0.0), way = textureLod(t, u + n * cell, 0.0) - low;
  float far = dot(way, way), at = clamp(dot(c - low, way) / max(1e-9, far), 0.0, 1.0), to = clamp(0.5 + (at - 0.5) * clamp(${inGLSL(STEEP.by)} * wide, 1.0, ${inGLSL(STEEP.most)}), 0.0, 1.0);
  return clamp(c + (mix(to, to * to * (3.0 - 2.0 * to), 0.5) - at) * way * smoothstep(1e-4, 4e-3, far), vec4(0.0), vec4(1.0));
}
`;
export const STEEPEN_GLSL = steepenGLSL(rampGLSL(FROM));

/** The fluid's own ink there, or a window's, read as `at` says: once all of the film is there nobody carries it on (fluid-gl-film.js, readUnseen), and nobody asks for it. */
export const ownInkGLSL = (at) => `uGain < 1.0 ? ${at} : vec4(0.0)`;
/**
 * A zoom window's picture where time runs backwards: at each of its pixels the film's two inks, read from their layers at the places `blown` and `caught`, and mixed as the piece's picture has them (meet). Its own ink, `own`, is shown for as much as the film
 * is still to come in. (Until Mon 28 Dec 2026 that was the ink that is blown there: another ink than the piece shows about the window, softer or finer than that, with the engine's own spots at its mouths.)
 */
const windowFilmGLSL = (steepen) => CUBIC_GLSL + TURN_MEET_GLSL + steepen + `
uniform sampler2D uBlown, uCaught;
uniform vec2 uMuch;                      // (how much is shown of the one, and of the other)
uniform float uGain;                     // (how much of the film there is yet)
uniform vec2 uCell;                      // (how large a cell of the film is on such a layer)
uniform vec4 uGrid;                      // (how many of them a pixel of the window goes: steepen)
vec4 filmInk(sampler2D t, vec2 u) {
  // (where a pixel of the window has more than one of the film's cells it is the mean of four places of it, a quarter of its width from its middle; not where the next pixel has come home another way)
  vec2 x = dFdx(u), y = dFdy(u); float wide = sqrt(max(dot(x / uCell, x / uCell), dot(y / uCell, y / uCell))), many = wide < 30.0 ? smoothstep(1.0, 1.5, wide) : 0.0;
  float by; vec4 c = steepen(t, u, uCell, uGrid, textureLod(t, u, 0.0), by); if (by < 1.0) c = mix(cubicAt(t, u), c, by);
  if (many <= 0.0) return c;
  vec2 a = 0.25 * (x + y), b = 0.25 * (x - y);
  return mix(c, 0.25 * (textureLod(t, u + a, 0.0) + textureLod(t, u - a, 0.0) + textureLod(t, u + b, 0.0) + textureLod(t, u - b, 0.0)), many);
}
vec4 withFilm(vec4 own, vec2 blown, vec2 caught) { vec4 film = meet(filmInk(uBlown, blown), filmInk(uCaught, caught), uMuch); return uGain < 1.0 ? mix(own, film, uGain) : film; }
`;
export const WINDOW_FILM_GLSL = windowFilmGLSL(STEEPEN_GLSL);
/** The same for the window of a flat surface, which lies over the plane or over a chart that bends it, and is told which. */
export const FLAT_WINDOW_FILM_GLSL = `
uniform float uBends;` + windowFilmGLSL(steepenGLSL(`uBends > 0.5 ? ${rampGLSL(FROM_BENT)} : ${rampGLSL(FROM)}`));

/**
 * Poincaré's disc and the hyperboloid (fromDisc, toDisc; e1Vec and e2Vec: the disc's two directions at a place), the box of
 * the disc that the piece's pictures show (uvToZ, zToUv; atOf: a place of it as one of the box, 0 to 1 either way and more beyond it), and how long the disc's unit is there (lamH). Where the pictures have sheets (fluid-sheets.js) the box lies in
 * each of their squares, and zToUv is told which. The zoom window has its own of these (HYP_COMMON_GLSL, fluid-hyp-zoom-shaders.js), and they keep a place off the rim by other bounds.
 */
export const HYP_MINKOWSKI_GLSL = SHEETS_GLSL + `
vec3 fromDisc(vec2 z) {
  float r2 = dot(z, z);
  float k = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + r2) * k);
}
vec2 toDisc(vec3 p) {
  return p.xy / max(1.0, 1.0 + p.z);
}
vec3 e1Vec(vec2 z) {
  float r2 = dot(z, z);
  float s = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(s * (1.0 + z.x * z.x - z.y * z.y), s * (2.0 * z.x * z.y), s * (2.0 * z.x));
}
vec3 e2Vec(vec2 z) {
  float r2 = dot(z, z);
  float s = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(s * (2.0 * z.x * z.y), s * (1.0 - z.x * z.x + z.y * z.y), s * (2.0 * z.y));
}
float mdot(vec3 a, vec3 b) {
  return a.x * b.x + a.y * b.y - a.z * b.z;
}
vec2 uvToZ(vec2 uv, vec2 domCenter, vec2 domHalf) {
  return domCenter + (offSheet(uv) * 2.0 - 1.0) * (domHalf / float(sheetsAcross()));
}
vec2 atOf(vec2 z, vec2 domCenter, vec2 domHalf) {
  return (z - domCenter) * float(sheetsAcross()) / (2.0 * domHalf) + 0.5;
}
vec2 zToUv(vec2 z, vec2 domCenter, vec2 domHalf, int sheet) {
  return onSheet(clamp(atOf(z, domCenter, domHalf), 0.001, 0.999), sheet);
}
float lamH(vec2 uv, vec2 domCenter, vec2 domHalf) {
  vec2 z = uvToZ(uv, domCenter, domHalf);
  return 2.0 / (1.0 - min(dot(z, z), 0.985));
}`;

/** The rim of a picture that is a disc of uRpx about uCenter, in the lines of a main() that has declared rimCov, rimSoft and specMask; and those lines alone that go by how far outside of it the pixel is, distRim. */
export const DISC_RIM_ENDS_GLSL = `
    rimCov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (rimCov <= 0.002) discard;
    rimSoft = smoothstep(0.0, 2.0, -distRim * uDpr);
    specMask = smoothstep(1.0, 3.0, -distRim * uDpr);`;
export const DISC_RIM_GLSL = `
    float distRim = length(pos - uCenter) - uRpx;` + DISC_RIM_ENDS_GLSL;

/** The corners of a disc of uMeshR about uCenter, in the lines of a vertex shader's main(). */
export const DISC_MESH_GLSL = `
  // Circumscribed regular 12-gon as 10 wide chord triangles (30 verts, zero hub overdraw)
  int tri = gl_VertexID / 3;
  int s = tri + (gl_VertexID - tri * 3);
  int k = (s & 1) == 0 ? ((12 - (s >> 1)) % 12) : ((s + 1) >> 1);
  float a = float(k) * 0.5235987755982988;
  vec2 p = uCenter + uMeshR * vec2(cos(a), sin(a));
  gl_Position = vec4((p.x / uSize.x) * 2.0 - 1.0, 1.0 - (p.y / uSize.y) * 2.0, 0.0, 1.0);`;

/**
 * Where between two moments of an exposure a pixel begins: every pixel and every frame (uTurn) elsewhere, so that the moments leave
 * a fine grain and no bands.
 */
export const TAP_PHASE_GLSL = `
float tapPhase() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
}`;

/**
 * What a moment weighs in a shutter of one pass: `part` is where it stands in the whole exposure, 0 at this frame's
 * pose and 1 at its far end, and uSoft the exposure's soft end in steps (exposure.js). Alike where uSoft is 0.
 */
export const SOFT_LIGHT_GLSL = `
uniform float uSoft;
float softLight(float part) {
  if (uSoft <= 0.0) return 1.0;
  float x = part * (1.0 + uSoft);
  return clamp(min(x, 1.0 + uSoft - x) / uSoft, 0.0, 1.0);
}`;

/**
 * The ink over its ground in two calls, so that a frame can colour its moments one by one and average their light:
 * inkBaseGLSL(fn) writes `vec3 fn(vec4 dye, vec3 groundShaded)`, the ink's colour over the shaded ground, and
 * inkOverGLSL(fn, dyeOnly) writes `vec4 fn(vec4 dye, vec3 base, vec3 ground, float globeShade, float specMask,
 * float rimSoft, float rimCov)`, the shine laid over such a colour, then the rim's soft edge and its coverage. The
 * sphere's shaders (fluid-sphere-display-shaders.js: sphereInkBase, shadeSphereInkOver) and the Euclidean charts' shutter
 * (fluid-shaders-chart-shut.js: euclidInkBase, shadeEuclidInkOver) take them under names of their own, each text as it was
 * written before, character for character. With `dyeOnly` the shine is off where uDyeOnly says so (the shutter, whose
 * SHADE_FLUID_GLSL declares it); the sphere's has no such switch. The still frames' shading, shadeFluidLod
 * (fluid-shaders-shade.js), has relief terms of its own by magnification and level (mag, lod) and stays apart.
 */
export const inkBaseGLSL = (fn) => `vec3 ${fn}(vec4 dye, vec3 groundShaded) {
  float inkAmt = clamp(dye.a, 0.0, 1.0);
  vec3 bg = uOverlay > 0.5 ? vec3(0.0) : groundShaded;
  if (inkAmt <= 1e-4) return bg;
  vec3 inkCol = clamp(dye.rgb / inkAmt, 0.0, 1.0);
  if (uDark > 0.5) {
    float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
    vec3 litInk = inkCol * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum));
    return mix(bg, litInk, inkAmt);
  }
  vec3 jewel = pow(inkCol, vec3(1.18)) * 0.90;
  return mix(bg, jewel, inkAmt);
}
`;
export function inkOverGLSL(fn, dyeOnly) {
  const off = dyeOnly ? ' * reliefOn' : '';
  return `vec4 ${fn}(vec4 dye, vec3 base, vec3 ground, float globeShade, float specMask, float rimSoft, float rimCov) {
  float inkAmt = clamp(dye.a, 0.0, 1.0);
  if (uOverlay > 0.5 && inkAmt <= 1e-4) return vec4(0.0);
  float relief = max(dot(dye.rgb, vec3(0.299, 0.587, 0.114)), inkAmt * 0.35);
  float dx = dFdx(relief), dy = dFdy(relief);
  vec3 groundShaded = ground * globeShade;
  vec3 col = groundShaded;
  if (inkAmt > 1e-4) {
    vec3 inkCol = clamp(dye.rgb / inkAmt, 0.0, 1.0);
    float lum = dot(inkCol, vec3(0.299, 0.587, 0.114));
${dyeOnly ? '    float reliefOn = uDyeOnly != 0 ? 0.0 : 1.0;\n' : ''}    vec3 nrm = normalize(vec3(-dx * 18.0${off}, dy * 18.0${off}, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl, s4 = s2 * s2, s8 = s4 * s4;
    float spec = s8 * s8 * s2 * specMask${off};
    float edgeSpec = max(0.0, spec - 0.004);
    float darkEdge = uDark > 1.5
      ? max(smoothstep(0.08, 0.45, lum), 0.40 * smoothstep(0.006, 0.035, length(vec2(dx, dy))))
      : smoothstep(0.08, 0.45, lum);
    col = base;
    if (uDark > 0.5) col += vec3(0.16, 0.20, 0.22) * (uDark > 1.5 ? edgeSpec : spec) * darkEdge * inkAmt;
    else col += vec3(0.12) * spec * smoothstep(0.06, 0.4, inkAmt);
    col = clamp(col, 0.0, 1.0);
  }
  if (uOverlay > 0.5) {
    float outA = clamp(max(inkAmt, max(col.r, max(col.g, col.b))) * rimSoft * rimCov, 0.0, 1.0);
    return vec4(col * rimSoft * rimCov, outA);
  }
  col = mix(groundShaded, col, rimSoft);
  return vec4(col * rimCov, rimCov);
}
`;
}

/** A flow held to 28, and to none where it is not a number. */
export function clampVelGLSL(v = 'vel') {
  return `  float sp = length(${v});
  if (!(sp >= 0.0)) ${v} = vec2(0.0);
  else if (sp > 28.0) ${v} *= 28.0 / sp;`;
}

/** Shared 5-tap Catmull-Rom weight & tap coordinate setup. */
function buildCatmullWeightsGLSL(uvExpr = 'uv', resExpr = 'res') {
  return `  vec2 samplePos = ${uvExpr} * ${resExpr};
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 tc0 = (texPos1 - 1.0) / ${resExpr};
  vec2 tc3 = (texPos1 + 2.0) / ${resExpr};
  vec2 tc12 = (texPos1 + w2 / max(vec2(1e-5), w12)) / ${resExpr};
  float s0 = w0.x * w12.y, s1 = w12.x * w0.y, s2 = w12.x * w12.y, s3 = w12.x * w3.y, s4 = w3.x * w12.y;`;
}

/** Full 5-tap Catmull-Rom accumulation body (with optional unsharp neighborhood clamp). */
export function buildCatmull5TapGLSL({
  uvExpr = 'uv',
  resExpr = 'res',
  prepCoords = '',
  sample = (c) => `textureLod(tex, ${c}, 0.0)`,
  c0 = 'vec2(tc0.x, tc12.y)',
  c1 = 'vec2(tc12.x, tc0.y)',
  c2 = 'tc12',
  c3 = 'vec2(tc12.x, tc3.y)',
  c4 = 'vec2(tc3.x, tc12.y)',
  sharpExpr = '',
} = {}) {
  return `${buildCatmullWeightsGLSL(uvExpr, resExpr)}${prepCoords ? `\n${prepCoords}` : ''}
  vec4 t0 = ${sample(c0)}, t1 = ${sample(c1)}, t2 = ${sample(c2)}, t3 = ${sample(c3)}, t4 = ${sample(c4)};
  vec4 resCol = (s0 * t0 + s1 * t1 + s2 * t2 + s3 * t3 + s4 * t4) / max(1e-5, s0 + s1 + s2 + s3 + s4);${sharpExpr ? `
  vec4 nbMin = min(t2, min(min(t0, t4), min(t1, t3))), nbMax = max(t2, max(max(t0, t4), max(t1, t3)));
  resCol = clamp(resCol + (${sharpExpr}) * (t2 - 0.25 * (t0 + t1 + t3 + t4)), nbMin, nbMax);` : ''}`;
}

/** The five taps held inside the picture, `lo` to `hi` (buildCatmull5TapGLSL's prepCoords). */
export const CLAMP_TAPS_GLSL = '  tc0 = clamp(tc0, lo, hi); tc3 = clamp(tc3, lo, hi); tc12 = clamp(tc12, lo, hi);';

/** Shared 8-neighbor seep accumulation block used across 2D, cusp, and spherical dye advection/seep passes. */
export function buildSeep8TapGLSL({
  outVar = 'cur',
  reachVar = 'uSeepReach',
  rateVar = 'uSeepRate',
  capVar = 'uSeepCap',
  offsetsDecl = `int s = ${reachVar}; int d = max(1, (7 * ${reachVar} + 5) / 10);`,
  tapFn,
  guard = true,
  earlyReturn = '',
  indent = '  ',
}) {
  const i1 = indent;
  const i2 = indent + '  ';
  const bodyCore = `${i2}${offsetsDecl}
${i2}vec4 sum = ${tapFn('ivec2(s, 0)')} + ${tapFn('ivec2(-s, 0)')} + ${tapFn('ivec2(0, s)')} + ${tapFn('ivec2(0, -s)')}
${i2}         + ${tapFn('ivec2(d, d)')} + ${tapFn('ivec2(-d, -d)')} + ${tapFn('ivec2(d, -d)')} + ${tapFn('ivec2(-d, d)')};
${i2}float a = 0.125 * sum.a;
${i2}if (a > 1e-4) {
${i2}  float add = min(need, ${rateVar} * a);
${i2}  ${outVar} = clamp(${outVar} + add * vec4(sum.rgb / sum.a, 1.0), vec4(0.0), vec4(1.0));
${i2}}`;
  if (earlyReturn) {
    return `${i1}float need = ${capVar} - ${outVar}.a;
${i1}if (need <= 0.0) { ${earlyReturn} }
${bodyCore.replace(new RegExp('^' + i2, 'gm'), i1)}`;
  }
  const body = `${i2}float need = ${capVar} - ${outVar}.a;\n${i2}if (need > 0.0) {\n${bodyCore}\n${i2}}`;
  return guard ? `${i1}if (${rateVar} > 0.0) {\n${body}\n${i1}}` : body;
}

/** Shared Euclidean wallpaper/frieze symmetry uniforms used across sim, display, and zoom shaders. */
export const E_SYM_MATS_GLSL = `uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform int uFrieze;
`;

export const E_SYM_UNIFORMS_GLSL = `uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uSymCount;
uniform vec4 uSymM[12];
uniform vec2 uSymT[12];
uniform vec4 uSymA[12];
`;

/**
 * How the programs are told that a packet's ink is laid: 1 where its spot has an edge (a well's), 0 where that is soft, and below that the ink of a jet whose nozzle is narrower than the full size (nozzle.js): minus so many times as
 * fast as from one of that size (jet-packets.js, inkRate). A stroke of the pencil is soft at any size of the nozzles.
 */
export const inkKind = (pkt) => (pkt.inkOnly ? 1 : pkt.inkRate > 1 ? -pkt.inkRate : 0);

/**
 * The ink of such a narrow nozzle, for all the programs that lay a jet's. At the full size a jet lays a round soft spot in every step, each half of its width from the last, and they join into a stream. The fluid goes as fast past a
 * nozzle that is five times as narrow: there the same spots stood two and three widths apart, a string of beads, and at the least size with nothing between them. So such a spot is laid along the way that the fluid goes from one lay to the
 * next, and a stream has the same ink in it at any size and any speed, to two hundredths of what the round spots gave it at the full one (test/jets-nozzle.test.js).
 *   inkTimes    how many times as fast a spot is laid (1: as ever), of the kind `kind` (inkKind), which asks to be `r` wide and is laid `wide`: a grid lays none narrower than its cells, and fluid is under that one for longer. (At the full
 *               size it is one outright: a card may find a hair more in r / wide where the two are the same, and a hair more than one is a narrow nozzle)
 *   spotOnWay   how much of a soft spot fluid gets that goes past it, the mean over its way, half of it to either side of the place where it is now. The place is `d2` (squared) from the middle of the spot, `dw` is the product
 *               of the line from there with the way, and `w2` the square of the way's length; `inv`: one over the square of the spot's width. (By the error function, Abramowitz and Stegun's 7.1.27, and over a short way by two terms of the
 *               series: to 1.5 parts in 1000 of a whole spot. It is asked for only where the way comes as near to the spot as a round one is ink at all, for most copies are far from most places)
 *   asRound     a line from a nozzle that is longer along its jet, or the fluid's way past it, as it lies about a round one: shorter along `l`, the jet's way, which says by its length how much (jet-packets.js, inkLongs; none for a round one).
 *               `spotAlong`: how much of such a spot the fluid gets
 */
export const NARROW_INK_GLSL = `
float inkTimes(float kind, float r, float wide) { return kind < -1.0 ? max(1.0, -kind * r / wide) : 1.0; }
float spotOnWay(float d2, float dw, float w2, float inv) {
  float l2 = w2 * inv, t0 = clamp(-dw / max(w2, 1e-20), -0.5, 0.5);
  if ((d2 + t0 * (2.0 * dw + t0 * w2)) * inv > 14.0) return 0.0;
  float l = max(1e-6, sqrt(l2)), mid = dw * inv / l;
  if (l2 < 0.4) return exp(-d2 * inv) * (1.0 + l2 * (2.0 * mid * mid - 1.0) / 12.0);
  vec2 end = vec2(mid + 0.5 * l, mid - 0.5 * l), t = abs(end), q = 1.0 + t * (0.278393 + t * (0.230389 + t * (0.000972 + t * 0.078108)));
  q *= q;
  vec2 part = sign(end) * (1.0 - 1.0 / (q * q));
  return exp(mid * mid - d2 * inv) * 0.8862269 * (part.x - part.y) / l;
}
vec2 asRound(vec2 d, vec2 l) { return d - dot(d, l) * l; }
float spotAlong(vec2 d, vec2 way, vec2 l, float inv) { vec2 a = asRound(d, l), w = asRound(way, l); return spotOnWay(dot(a, a), dot(a, w), dot(w, w), inv); }
`;

/**
 * The way that the fluid goes at a place of the piece from one lay of the ink to the next, by the flow that carries the ink. None is asked for where every nozzle has the full size: uInkWay is 0 then. lineOnDisc: on the hyperbolic
 * plane the line to the place `z` of the disc from a spot near it, whose place is one of the hyperboloid: by the disc's two directions there, as the flow is told, and as long as it is on the surface. (Told by the places in the disc, for a
 * product of two places on the hyperboloid has not the digits for a spot so small.)
 */
export const INK_WAY_GLSL = `
uniform sampler2D uInkFlow;
uniform float uInkWay;                   // (seconds)
vec2 inkWay(vec2 uv) { return uInkWay > 0.0 ? uInkWay * textureLod(uInkFlow, uv, 0.0).xy : vec2(0.0); }
vec2 lineOnDisc(vec3 from, vec2 z) { return (z - from.xy / (1.0 + from.z)) * sqrt(2.0 * (1.0 + from.z) / max(1e-5, 1.0 - dot(z, z))); }`;

/** A spot's ink laid over the ink `cur`: `wExpr`, how much of the spot is at the place; `isHardExpr`, whether it has an edge; `timesExpr`, how many times as fast a soft one is laid (NARROW_INK_GLSL). */
export function blendInkIntoCurGLSL(wExpr, rgbExpr, isHardExpr, indent = '  ', timesExpr = '') {
  return `${indent}float alpha = clamp(1.0 - exp(-(${wExpr}) * (${isHardExpr} > 0.5 ? 0.14 : 1.5${timesExpr ? ` * ${timesExpr}` : ''})), 0.0, 1.0);
${indent}vec3 srcRgb = clamp(${rgbExpr}, 0.0, 1.0) * alpha;
${indent}cur = vec4(clamp(srcRgb + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));`;
}

/** Disable per-fragment fixed-function state for fullscreen WebGL2 passes and bind the quad VAO. */
export function setPassStateGl(gl, vao) {
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  if (vao) gl.bindVertexArray(vao);
}

/** Shared hard-disc / Gaussian splat falloff helper (sim, sphere, cusp). */
export const SPLAT_W_GLSL = `float splatW(float x, float hard) {
  return hard > 0.5 ? 1.0 - smoothstep(0.42, 1.0, x) : exp(-x);
}
`;

/**
 * A place of the lattice's cell as that copy of it, by the cell's symmetries, which lies nearest the cell's middle; seamFade: 0 on
 * the seam between two such copies.
 */
export const EUCLID_FOLD_SEAM_GLSL = `
bool beyondRosette(vec2 uv) {
  return uRosette.x > 0.0 && max(abs(uv.x - 0.5), abs(uv.y - 0.5)) >= 0.5;
}
vec2 foldSymEWithSeam(vec2 uvLat, int frieze, out float seamFade) {
  vec2 bestUv = uvLat;
  seamFade = 1.0;
  if (uSymCount > 1) {
    float bestD2 = 1e9, secondD2 = 1e9;
    for (int k = 0; k < 12; k++) {
      if (k >= uSymCount) break;
      vec4 M = uSymM[k];
      vec2 t = uSymT[k];
      vec2 uvk = vec2(M.x * uvLat.x + M.y * uvLat.y + t.x, M.z * uvLat.x + M.w * uvLat.y + t.y);
      uvk.x = fract(uvk.x);
      uvk.y = frieze == 0 ? fract(uvk.y) : clamp(uvk.y, 0.001, 0.999);
      vec2 duv = uvk - uDomCenter;
      duv.x -= floor(duv.x + 0.5);
      if (frieze == 0) duv.y -= floor(duv.y + 0.5);
      vec2 dc = duv.x * uE1 + duv.y * uE2;
      float d2 = dot(dc, dc);
      if (d2 < bestD2) { secondD2 = bestD2; bestD2 = d2; bestUv = uvk; }
      else if (d2 < secondD2) { secondD2 = d2; }
    }
    seamFade = smoothstep(0.0, 0.025, sqrt(max(0.0, secondD2)) - sqrt(max(0.0, bestD2)));
  }
  return bestUv;
}
`;

/** Shared hyperbolic Dirichlet wall search loop & fold step against WallBlock UBO. */
export const worstWallGLSL = (fnName = 'worstWall', countExpr = 'uWallCount', maxWalls = MAX_FLUID_WALLS) => `
int ${fnName}(vec3 q${countExpr === 'wallCount' ? ', int wallCount' : ''}) {
  float bestZn = q.z * (1.0 - 1e-5);
  int best = -1;
  for (int i = 0; i < ${maxWalls}; i++) {
    if (i >= ${countExpr}) break;
    vec3 w = uWallW[i].xyz;
    float zn = q.z * w.z - q.x * w.x - q.y * w.y;
    if (zn < bestZn) { bestZn = zn; best = i; }
  }
  return best;
}`;

export const overWallXYGLSL = (fnName = 'overWall') => `
vec3 ${fnName}(vec3 q, int i) {
  vec2 qxy = uWallInv0[i].xy * q.x + uWallInv1[i].xy * q.y + uWallInv2[i].xy * q.z;
  return vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
}`;

// A rosette's own cell is one disc of the plane: how much of the flow and of the ink there is at a place of it.
export const ROSETTE_GLSL = `
uniform vec3 uRosette;
float rosetteFlow(vec2 uv) {
  float r = length(uv - 0.5);
  return r >= uRosette.x ? 0.0 : 1.0 - 0.12 * smoothstep(uRosette.y, uRosette.x, r);
}
float rosetteInk(vec2 uv) {
  float r = length(uv - 0.5);
  if (r >= uRosette.x) return 0.0;
  float s = clamp((r - uRosette.y) / max(1e-4, uRosette.x - uRosette.y), 0.0, 1.0);
  return 1.0 - uRosette.z * s * s;
}
`;

/**
 * A colour symmetry (color-sym.js), what the passes and the pictures ask of it. uColorSym: 0 where a piece has none, 1 where its three inks stand in slots that the
 * walls permute, n where the inks of a colouring stand round a wheel of n that they turn; uInk and uInkInv: its inks, or the wheel's white and two directions, and back.
 * What the copy of a place has is three numbers (inkHome, crossInk) and in a table one (inkCode), as color-sym.js has them, and inkBack is that of the way back; inkTurned is an ink of the piece
 * itself in the colours of such a copy, and inkFar what is seen of it where so many copies fall on a pixel that their colours are one. Off the slots the third of the numbers is the sheet that the place is on (fluid-sheets.js), counted from the one that it began on.
 * wallsTell: whether a wall does anything of this at all.
 */
export const COLOR_SYM_UNIFORMS_GLSL = `
uniform int uColorSym;
uniform mat3 uInk;
uniform mat3 uInkInv;
`;
export const COLOR_TURN_GLSL = SHEETS_GLSL + `
bool wallsTell() { return uColorSym != 0 || uSheets != 0; }
ivec3 inkHome() { return uColorSym == 1 ? ivec3(0, 1, 2) : ivec3(0); }
ivec3 crossInk(ivec3 perm, int sw) {
  if (uColorSym != 1) {
    int n = max(1, uColorSym), k = sw % n;
    return ivec3((perm.x + (perm.y == 0 ? k : n - k)) % n, perm.y ^ ((sw / n) % 2), uSheets == 0 ? 0 : (perm.z + sw / (2 * n)) % uSheets);
  }
  if (sw == 1) return perm.yxz;
  if (sw == 2) return perm.xzy;
  return perm;
}
ivec3 inkBack(ivec3 perm) {
  if (uColorSym > 1) return perm.y == 0 ? ivec3((uColorSym - perm.x) % uColorSym, 0, 0) : perm;
  return perm.x == 1 && perm.y == 2 ? ivec3(2, 0, 1) : perm.x == 2 && perm.y == 0 ? ivec3(1, 2, 0) : perm;
}
int inkCode(ivec3 perm) {
  if (uColorSym > 1) return perm.x + uColorSym * perm.y;
  return perm.x == 0 ? (perm.y == 2 ? 2 : 0) : perm.x == 1 ? (perm.y == 0 ? 1 : 3) : (perm.y == 0 ? 4 : 5);
}
ivec3 inkOfCode(int code) {
  if (uColorSym > 1) return ivec3(code % uColorSym, code / uColorSym, 0);
  return code == 1 ? ivec3(1, 0, 2) : code == 2 ? ivec3(0, 2, 1) : code == 3 ? ivec3(1, 2, 0) : code == 4 ? ivec3(2, 0, 1) : code == 5 ? ivec3(2, 1, 0) : ivec3(0, 1, 2);
}
vec3 inkTurned(vec3 rgb, ivec3 perm) {
  if (uColorSym > 1) {
    if (perm.x == 0 && perm.y == 0) return rgb;
    vec3 w = uInkInv * rgb;
    float a = 6.283185307 * float(perm.x) / float(uColorSym), c = cos(a), s = sin(a);
    if (perm.y != 0) w.z = -w.z;
    return uInk * vec3(w.x, c * w.y - s * w.z, s * w.y + c * w.z);
  }
  if (perm.x == 0 && perm.y == 1) return rgb;
  vec3 w = uInkInv * rgb;
  return uInk[perm.x] * w.x + uInk[perm.y] * w.y + uInk[perm.z] * w.z;
}
vec3 inkFar(vec3 rgb) {
  if (uColorSym < 2) return vec3(dot(rgb, vec3(0.3333333)));
  vec3 w = uInkInv * rgb;
  return uInk * vec3(w.x, 0.0, uColorSym == 2 ? w.z : 0.0);
}`;

/** So many copies can differ in their colours at the most: a wheel of eight has as many turns and as many flips. */
export const INK_CODES = 16;
/** The same for a pass of the piece's own pictures, with what its table keeps: the ink `rgb` in the colours of the copy of the number `code`. */
export const COLOR_TWIST_GLSL = COLOR_SYM_UNIFORMS_GLSL + COLOR_TURN_GLSL + `
vec3 inkTwist(vec3 rgb, int code) { return inkTurned(rgb, inkOfCode(code)); }
int foldCode(vec4 f) {
  return int(f.w * 64.0 + 0.5);
}`;

/**
 * What the ink's table of the fold (BAKE_FOLD_LUT_FS) says at a texel: where the texel's own place on the piece is (xy), whether
 * it is there itself (z, and then xy says nothing), and its copy's colours (w, foldCode). It is kept in two numbers a texel where the
 * card has pictures of two (foldDyeFmt): such a picture reads 1 in w, which is no code, a texel at home is told by its place, far off the
 * box (not by one below 0: a piece that reaches past its box has places there), and the number of the copy's colours stands with
 * the first of the two, four to each, for a place lies between -1 and 3 (inkBeside; uInkBeside: 4, or 0 where there is a number of its own for it).
 * In 32 bits a texel of 1024 is told to a two hundredth then.
 */
export const FOLD_AT_HOME_GLSL = 'vec4(-1000.0, 0.0, 1.0, 0.0)';
export const INK_BESIDE_GLSL = `
float inkBeside(float x) { return floor(0.25 * x + 0.25); }`;
export const FOLD_DYE_GLSL = INK_BESIDE_GLSL + `
vec4 foldDye(vec4 f) {
  if (f.w <= 0.5) return f;
  if (f.x < -100.0) return vec4(f.xy, 1.0, 0.0);
  float c = inkBeside(f.x);
  return vec4(f.x - 4.0 * c, f.y, 0.0, c / 64.0);
}`;

/** The grid of a pass of the step: what kind of piece it is, its side, and the box of the disc it shows. */
export const SIM_GRID_UNIFORMS_GLSL = `uniform int uMode;
uniform int uRes;
uniform vec2 uDomCenter;
uniform vec2 uDomHalf;`;

/** The flow `v` of a place that was brought home, turned back to how it stands where the place is (fSim: the table of the flow's fold). */
export function unrotateSimVelGLSL(v = 'vel') {
  return `  if (isFolded) {
    float sigma = fSim.x < 0.0 ? -1.0 : 1.0;
    ${v} = vec2(fSim.z * ${v}.x + fSim.w * ${v}.y, sigma * (-fSim.w * ${v}.x + fSim.z * ${v}.y));
  }`;
}
