// A single changing vertex buffer for the figure that wears its print.
// Static UVs and indices are uploaded only when switching meshes. Tiles
// use the smaller flat mesh. The original figure pipeline owns the eye,
// exposure and material (gl3.js).
import { axesOf, leanOf, qconj, qpow, qmul, rollQ, viewOf } from './turn.js';
import { HOME_EYE } from './round-plate.js';
import { I3, apply, det, inv, mul as product, rot } from './hyp.js';
import { sameView } from './three-planes.js';
import { inv3, parseHexRgb, rgbToLin, smooth } from './gl-math.js';
import { LANDS, inversePlane, printFrame } from './printed-unfold.js';
import { isDiscShape } from './printed-shapes.js';
import { chartGeom, viewRadius } from './chart.js';
import { seamsSeen } from './open-seams.js';
import { SKIN_GLSL } from './skin-shaders.js';
import { SCROLL_SKIN_GLSL, noScrolls } from './skin-scrolls.js';
import { POLE_GLSL } from './disc-pole.js';
import { GLOBE_LIGHT_GLSL } from './sphere-gl-shaders.js';
import { globeLightInk, rimInk } from './marks.js';
import { liftOf, skinParts, skinStart } from './skin-print.js';
import { WHOLE } from './open-shape.js';
import { fadeCol, mirrorCol } from './gl3-mesh.js';
import { TINT, TINTS, tintsOf, tintTable } from './body-tints.js';
import { featuresOf } from './model.js';
import { GLOBE_DEPTH_GLSL, SHADE_GLSL, depthOf, layerOf } from './open-edges.js';
import { COMMA_GLSL } from './open-comma.js';
import { createStand, meshOff } from './open-landed.js';
import { FINER, PARTS, SMALL, WORN, inkOf } from './open-picture.js';
import { PRINT_TONE } from './unfold-look.js';
import { ALL_OUT } from './vendor/folding/journey.js';

const home = viewOf(HOME_EYE.az + 0.16, HOME_EYE.el + 0.31);
/** And how it stands for an eye that looks from behind, whose back is then the front of its opening (open-unfold.js): the same, half round. */
const away = qmul([0, 1, 0, 0], home);
// Turn the band so the jet near its seam is visible from the start.
const band = qmul([0, Math.sin(1.15), 0, Math.cos(1.15)], home);

/** How the closed figure stands: as its shape says (start); else facing the home eye a little from the side, turned in the picture by its shape's `stand`. */
const standOf = ({ start, stand = 0, behind = false }, disc) => start ?? (disc ? qmul(rollQ(-stand), behind ? away : home) : band);
/** The three ways of the closed figure's own frame in the stage's world. */
export const standing = (shape) => axesOf(standOf(shape, isDiscShape(shape.id)));
/** What is up in the drawing of such a one: of a flat body the whole of its plane, as an eye straight before it has it (`plane`); of the cylinder its axis, in the stage's axes, as it goes up the picture at home (`up`). (gl3-model.js, leansIn) */
export const upIn = (id) => (isDiscShape(id) ? { plane: home } : { up: axesOf(viewOf(HOME_EYE.az, HOME_EYE.el + 0.31)).u });

// It comes to face the eye while it opens, and lies then as its tile will lie in the pattern: turned by f.turn in the picture.
// (His note of Tue 22 Dec 2026, 12:02: "maybe change the orientation so that you need to do less rotation in the end". The open
// tile used to make that turn with all of its copies, on their last way to the pattern.)
// It comes there by the shorter way round, and past half a turn from where it stood that is another one: the figure leaps. One picture is all of one side: what an exposure has of a time before the leap lies
// where the figure would have come from on the side of the picture's own eye (f.eye). Until Sun 27 Dec 2026 a leap was taken for no way at all, and stood as one sharp picture among smeared ones.
// But as far as a hand has turned it in its picture while it stood there (c.rolled, the eye's: gl3.js) it goes round as it is, and is on its way to lie so much turned.
const turnOf = (f, c) => f.turn + (c.rolled || 0);
/** How it stands on that way, as `start` tells how it did. */
function standsNow(f, c) {
  const start = standOf(f, f.disc), facing = (c) => qmul(qmul(rollQ(-turnOf(f, c)), c.q), qconj(start)), way = facing(c), own = f.eye ? facing(f.eye) : way;
  const same = own[3] * way.reduce((s, v, i) => s + v * own[i], 0) < 0 ? -1 : 1;
  return qmul(qpow(way.map((v) => same * v), f.align, true), start);
}
const printAxes = (f, c) => axesOf(standsNow(f, c));
/** And how far it leans in the picture beside how its tile will lie there, radians anticlockwise (turn.js, leanOf). */
export const leansAsTile = (f, c) => leanOf(qmul(qmul(c.q, qconj(standsNow(f, c))), rollQ(-f.turn)));

/**
 * How large one unit of the mesh is in the stage's world, and where the mesh has its middle. The page's own figure opens where it stands and as large as it stands
 * (open-unfold.js: f.out, f.centre), and comes on its way to the size and the place its tile has in the picture: half the picture's height is c.dist / c.P[5] of the
 * world, there where the eye looks at. Every other shape opens about the world's middle, as large as its mesh says.
 */
export const sizeOf = (f, c) => (f.out ? f.trim * f.out ** (1 - f.rise) * ((f.half * c.dist) / c.P[5]) ** f.rise : 1);
const placeOf = (f, c) => (f.out ? f.centre.map((v, i) => v + f.rise * (c.tg[i] - v)) : f.centre);

// The motion pass reads local vertices directly from the colour pass.
// Fold its changing axes and its mix towards the flat sheet into a single
// clip matrix, before the perspective divide, just as in PRINTED_VERTEX.
export function printedHullCamera(f, c, out) {
  const { r, u, e } = printAxes(f, c), size = sizeOf(f, c), [mx, my, mz] = placeOf(f, c);
  const P = c.VP, M = out.VP, k = 1 - f.face;
  for (let i = 0; i < 3; i++) {
    const v = i === 0 ? r : i === 1 ? u : e;
    for (let j = 0; j < 4; j++) M[4*i+j] = k * size * (P[j]*v[0] + P[4+j]*v[1] + P[8+j]*v[2]);
    out.r[i] = c.r[0]*v[0] + c.r[1]*v[1] + c.r[2]*v[2];
    out.u[i] = c.u[0]*v[0] + c.u[1]*v[1] + c.u[2]*v[2];
  }
  const turn = turnOf(f, c), c1 = Math.cos(turn), s1 = Math.sin(turn);
  M[0] += f.face * f.x * c1; M[4] -= f.face * f.x * s1;
  M[1] += f.face * f.y * s1; M[5] += f.face * f.y * c1;
  for (let j = 0; j < 4; j++) M[12+j] = k * (P[12+j] + P[j]*mx + P[4+j]*my + P[8+j]*mz);
  M[12] += f.face * f.shift[0]; M[13] += f.face * f.shift[1];
  M[15] += f.face;
  return out;
}
/** What the figure's own program (gl3-shaders.js, VS_PATCH) is told to draw lines that are laid in the mesh's own units, where it stands now: `eye` and `light` as they are seen from there. -> how large a unit is */
export function linesOnPrint(f, c, light, out) {
  const { r, u, e } = printAxes(f, c), size = sizeOf(f, c), at = placeOf(f, c), d = [0, 1, 2].map((i) => c.eye[i] - at[i]);
  printedHullCamera(f, c, out);
  [r, u, e].forEach((v, i) => { out.eye[i] = (v[0]*d[0] + v[1]*d[1] + v[2]*d[2]) / size; out.light[i] = v[0]*light[0] + v[1]*light[1] + v[2]*light[2]; });
  return size;
}

/**
 * Where the points of a figure that opens (open-unfold.js) stand in the picture, css px, as PRINTED_VERTEX has them, for the marks that go with it (gl3-names.js):
 *   at(p)   of the point of the sheet that is at p, in the stage's world, when it is shut -> { x, y, w }
 *   mid     of the sheet's middle;   way: how far it is on its way to lie flat, for what the marks do meanwhile;   left: how much there is of them (they go as the copies come)
 */
export function sheetOnScreen(frame, c, w, h, openW) {
  const { shape, t, tile } = frame, f = printFrame(frame, w, h, openW), { closed, unit } = shape.shut, M = tile > 0 ? f.camera : rot(turnOf(f, c));
  // (the mesh on its way has the places of the picture itself, and is only turned in it)
  const pole = tile > 0 ? f.pole : 1, flat = (x, y) => {
    const r = f.kappa * (x * x + y * y), q = apply(M, f.disc ? [2 * x, 2 * y, 1 + r] : [x, y, 1]), k = f.ball && tile > 0 ? 1 - r : f.disc ? q[2] + pole * (1 - r) : 1;
    return [(q[0] / k) * f.x + f.shift[0], (q[1] / k) * f.y + f.shift[1], 0, 1];
  };
  const { r, u, e } = printAxes(f, c), size = sizeOf(f, c), mid = placeOf(f, c), pos = tile > 0 ? null : shape.mesh.at(t).pos;
  const px = (own, x, y) => {
    const on = [0, 1, 2].map((i) => mid[i] + size * (r[i] * own[0] + u[i] * own[1] + e[i] * own[2])), there = flat(x, y);
    const [a, b, , k] = [0, 1, 2, 3].map((j) => (1 - f.face) * (c.VP[j] * on[0] + c.VP[4 + j] * on[1] + c.VP[8 + j] * on[2] + c.VP[12 + j]) + f.face * there[j]);
    return { x: ((a / k) * 0.5 + 0.5) * w, y: (0.5 - (b / k) * 0.5) * h, w: k };
  };
  const from = axesOf(standOf(f, f.disc)), known = (shape.shut.known ??= new Map());
  function nearest(p) {
    const word = p.map((v) => v.toFixed(3)).join();
    if (known.has(word)) return known.get(word);
    const d = p.map((v, i) => v - f.centre[i]), at = [from.r, from.u, from.e].map((v) => ((v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / f.out) * unit);
    let best = 0, low = Infinity;
    for (let i = 0; i < closed.length; i += 3) { const s = (closed[i] - at[0]) ** 2 + (closed[i + 1] - at[1]) ** 2 + (closed[i + 2] - at[2]) ** 2; if (s < low) { low = s; best = i / 3; } }
    known.set(word, best);
    return best;
  }
  return {
    mid: px([0, 0, 0], 0, 0), way: 1 - t, left: 1 - smooth(tile / 0.12),
    at(p) { const v = nearest(p), x = shape.uv[2 * v], y = shape.uv[2 * v + 1]; return pos ? px([pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]], pos[3 * v], pos[3 * v + 1]) : px([0, 0, 0], x, y); },
  };
}

// The folded double torus and cylinder use a separate colour pass. Put the
// same triangles into the stage's motion and silhouette mesh, once per shape.
// At t=1 the vertex shader's axes are constant and its flat mix is zero.
export function emitPrintedHull(G, shape) {
  const { pos, norm, tri } = shape.mesh.at(1);
  const { r, u, e } = standing(shape);
  const p = [0, 0, 0], n = [0, 0, 0], unused = [0, 0, 0, 0];
  const base = G.pn();
  G.room(pos.length / 3, tri.length);
  for (let j = 0; j < pos.length; j += 3) {
    for (let i = 0; i < 3; ++i) {
      p[i] = r[i] * pos[j] + u[i] * pos[j+1] + e[i] * pos[j+2];
      n[i] = r[i] * norm[j] + u[i] * norm[j+1] + e[i] * norm[j+2];
    }
    G.put(p, n, unused, 0, 0);
  }
  for (let j = 0; j < tri.length; j += 3) G.tri(base + tri[j], base + tri[j+1], base + tri[j+2]);
}

export const PRINTED_VERTEX = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec2 aUV;
layout(location=3) in vec3 aPlace;
uniform mat4 uVP;
uniform mat3 uAxes, uPlace, uSource, uNearest;
uniform vec3 uCentre;
uniform vec4 uFrame;
uniform vec2 uShift;                 // where the picture's middle is, on the screen
uniform float uPole;                 // uPole: the disc that the hyperbolic plane is drawn in, 1 Poincare's, 0 Klein's
uniform bool uSheet, uCopies, uTurning;
uniform float uDepth;
out vec3 vBall;                      // on a round surface: where on the globe the place lies, as the globe is seen
out vec3 vN; out vec3 vWorld; out vec4 vCol; out vec2 vT;
// The place in the flat picture; and as a vector, for a print that is a rule (skin-shaders.js): once for how it changes from
// pixel to pixel, and once taken inside the triangle, where a pixel on its edge has its middle outside.
out vec2 vPic; out vec3 vPlace, vNear; centroid out vec3 vInside;
${POLE_GLSL}${GLOBE_DEPTH_GLSL}
// Transforms arrive in row-major order. Homogeneous coordinates avoid
// division by 1-r² near the rim of the Poincaré disc. (uFrame.z: the
// geometry, 1, 0 or -1. uTurning: a copy that turns over a mirror as a
// card does. That is no motion of the disc, and its length is taken anew.
// p is a place of Poincare's disc, and what comes is one of the disc of that pole)
vec2 project(vec2 p, mat3 M, float pole) {
  if (uFrame.z == 0.) return (vec3(p,1.) * M).xy;
  float r = uFrame.z*dot(p,p);
  vec3 q = vec3(2.*p,1.+r) * M;
  return seenFrom(q, uTurning ? sqrt(max(0., q.z*q.z - uFrame.z*dot(q.xy,q.xy))) : 1.-r, pole);
}
// The place of the globe that a place of the flat picture is, its top at the picture's middle.
vec3 onBall(vec2 p) { float r = dot(p, p); return vec3(2.*p, 1. - r)/(1. + r); }
void main() {
  vT = vec2(0., 6.);
  vN = vec3(0.,0.,1.);
  vWorld = vec3(0.);
  vPlace = vNear = vInside = vBall = vec3(0.,0.,1.);
  if (uSheet) {
    vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.-1.;
    gl_Position = vec4(p,0.,1.);
    vPic = (p - uShift)/uFrame.xy;
    vCol = vec4(vPic,0.,1.);
    return;
  }
  // Where the print is read, a picture of it: where the place lies in it; and where the copy of it does that stands nearest the
  // picture's middle (printed-near.js), which comes as a vector, in the frame of the hexagon it lies in.
  vNear = aPlace*uNearest;
  vCol = vec4(project(aUV, uSource, 1.), 0., 1.);
  if (uFrame.z < 0.) {
    // (the globe is a round body: what is nearer the eye is before what is not, and of copies in one place the earlier before the later)
    vPlace = onBall(aUV); vBall = vPlace*uPlace; vPic = aUV;
    if (uCopies) { gl_Position = vec4(vBall.xy*uFrame.xy + uShift, globeDepth(uDepth, vBall.z), 1.); return; }
  }
  if (uCopies) {
    // (in the disc a pixel's ink is read off where the pixel lies, as the whole sheet's is: sampleAt. Mixed from the triangle's
    // corners it was up to 80 px out on a tile with strong Twists, and the pattern's lines were torn along the waists)
    vPic = project(aUV, uPlace, uPole);
    if (uFrame.z != 0.) vCol.xy = vPic;
    gl_Position = vec4(vPic*uFrame.xy + uShift, uDepth, 1.);
    return;
  }
  // (a triangle's inside is a mix of its corners' vectors: a line of the pattern stays straight in it. A mix of their places
  // in the disc would bend it)
  vPic = uPole == 1. ? aUV : seenFrom(vec3(2.*aUV, 1. + dot(aUV, aUV)), 1. - dot(aUV, aUV), uPole);
  vPlace = vInside = aPlace;
  vWorld = uCentre + uAxes*aPos;
  vN = uAxes*aNrm;
  vT.x = length(aNrm);
  vec4 p = uVP*vec4(vWorld,1.);
  // (the mesh lies flat in the places of the picture itself, and is only turned in it)
  gl_Position = mix(p, vec4(project(aPos.xy, uPlace, 1.)*uFrame.xy + uShift, 0., 1.), uFrame.w);
}`;

/** The most ends that fade on one figure, for which the card has room; any more stand solid. */
const ENDS = 16;
export const PRINTED_FRAGMENT = `
#define ENDS ${ENDS}
#define TINTS ${TINTS}
uniform vec4 uFrame;
uniform bool uSheet, uCopies, uTurning;
uniform mat3 uSource;
uniform float uDiscReach, uNear, uPole, uFineLens;
uniform vec4 uLens;                                       // so many times nearer than at zoom 1 the picture was drawn, across and down, of its own two sides; and how far beside its middle that of the disc stands in it (torus-print.js, spot)
uniform vec2 uHeld;                                       // 1 where a flat picture ends at its edge, across a strip and round a rosette, and does not begin again there
uniform highp sampler2D uFine, uBefore;
uniform float uOld;                                       // how much there is still of the picture that was worn before this one, of the same tile (gl3.js, recolour)
// The finer parts of that picture, of what lies open and has been brought nearer (open-picture.js, finerParts), the finest first: how many; the middle of each in the picture, and in uFine; from there to the
// part, of its own two sides, by columns; those sides in uFine, and between which distances from the picture's middle it gives way to that (open-picture.js, endsOf; 0 0: nowhere).
uniform int uParts;
uniform vec4 uPartAt[${PARTS}], uPartBy[${PARTS}], uPartSide[${PARTS}];
// Of them all: whether the picture begins again beside itself, either way; how much there is of them, for they go as the way of Unfold goes on; and where they are parts of the picture before this one, its uLens (0: they are of this
// one), and which place of that lies here. (Several numbers to a vector: a phone has room for 224 of those and no more, test/skin-scrolls.test.js)
uniform vec4 uPartsAll; uniform mat3 uPartsFrom;
${POLE_GLSL}
/** Where the print is read of a place of the picture: a place of the plane, or of Poincare's disc. */
vec2 readAt(vec2 p) {
  if (uFrame.z == 0.) return uSheet ? (vec3(p,1.) * uSource).xy : p;
  // (a copy on the globe has where it is read from its own corners, near one another as they are)
  if (uSheet || (uCopies && uFrame.z > 0.)) {
    p = discOf(p, uPole);
    float r = uFrame.z*dot(p,p);
    if (r > 1.) discard;
    vec3 q = vec3(2.*p,1.+r) * uSource;
    p = q.xy / (q.z + (uTurning ? sqrt(max(0., q.z*q.z - uFrame.z*dot(q.xy,q.xy))) : 1.-r));
  }
  return p;
}
/** Where a place of the disc, or of the globe, lies in a picture of it that was drawn so many times nearer. */
vec2 laidIn(vec2 p, vec2 lens) {
  // (a picture that is Klein's disc itself has no reach, and says so by a minus)
  if (uDiscReach < 0.0) p *= 2./(1. + dot(p,p));
  if (uDiscReach > 0.0) {
    float rp = length(p);
    if (rp > 1e-6) {
      float clamped = min(0.99999, rp);
      float rho = log((1.0 + clamped) / (1.0 - clamped));
      float re = rho / uDiscReach;
      if (uSheet && re > 1.0) discard;
      p *= min(1.0, re) / rp;
    }
  }
  // (the ball's equal-area picture has the whole of it)
  if (lens.x < 0.) p *= -1./sqrt(1. + dot(p, p));
  return vec2(0.5) + vec2(0.47,-0.47)*lens*p;
}
vec2 laid(vec2 p) { return uFrame.z == 0. ? mix(p, clamp(p, .002, .998), uHeld) : laidIn(p, uLens.xy) + uLens.zw; }
vec2 sampleAt(vec2 p) { return laid(readAt(p)); }
${SKIN_GLSL}${SCROLL_SKIN_GLSL}
in vec2 vPic; in vec3 vPlace, vNear; centroid in vec3 vInside; in vec3 vBall;
// On a round surface: how much of the Pattern's own light lies on the globe (sphere-gl-shaders.js), whether the page is dark, half the line of its rim, px, and how much of that line there is;
// the light's colour, and the rim's.
uniform vec4 uGlobe;
uniform float uGlobePx;                                   // the globe's radius, px
uniform vec3 uGlobeShine, uGlobeRim;
${GLOBE_LIGHT_GLSL}
${SHADE_GLSL}
/** A colour of the globe in its light, at q of its radius from the middle; seen from within, through where a copy is still to come, it lies in the shade. */
vec3 globeLit(vec3 c, vec3 q) {
  vec3 lit = mix(c, linToSrgb(applyGlobeLighting(srgbToLin(c), q.xy, vec2(0.), 1., uGlobeShine, uGlobe.y)), uGlobe.x);
  return lit*shadeAt(q.z);
}
// The page's own figure, painted (skin-sheet.js), has two sides, and the other one has each piece in its other tone, as the pattern has a
// mirror image: 0, all is seen as the pattern is; 2, all as its mirror image; 1 and 3, the front of a triangle so and its back the other way.
uniform int uBehind;
// The cuffs of a figure that is cut (body-figure.js) are drawn over its print in one colour: how much of them there is.
uniform vec4 uCuff;
// Under Plain a figure that is cut has the colours of its ends as the bare figure has them (body-tints.js, which says what the numbers are): how many ends, and the ink of a neck's
// band, of a ring that is lit, and of a mirror. The place is told on the closed shape (vPlace is that then), so the colours go with the pieces.
uniform int uTints;
uniform vec4 uTintAt[TINTS], uTintWay[TINTS], uTintBy[TINTS];
uniform vec3 uTintInk[3];
// For a figure as it opens (open-unfold.js): 1, the front of its open tile is the figure's outside; 2, its inside; 0, it is another shape.
uniform int uSide;
// The page's own figure has ends that run on for ever and fade: a cusp's horn, a corner at infinity, a strip's end, a rosette's rim (rim.js, openEndsOf; leftAt is this). uEndPart: 0 there is
// none; 1 only what has not begun to fade; 2 only what has, which is drawn after the rest and over it. (uEnds -1: the figure opens, and a normal is as long as there is
// left to see of its point: open-shape.js, openMesh)
uniform int uEnds, uEndPart;
uniform vec4 uEndAt[ENDS], uEndWay[ENDS];
// (so much of the bare figure is to stand over this one: gl3.js, bareLeft. Where that is half gone itself the two would be there twice)
uniform float uOver;
uniform float uShutInk;                                   // Plain, a surface with one side: how much each face has still of the colour that it had while the figure was shut (open-faces.js; in vPlace then)
uniform vec4 uPale;                                       // the colour that a flat surface's end pales into under Plain, and how far
uniform mat3 uPlace;
// Is it the front of the sheet that is seen here? A copy that lies on the globe shows it on the near half, or its back if it came over a mirror, and so says the place itself. (Along a copy's border there are
// triangles that are as thin as a hair and stand steep. Near the globe's rim they turned their back to the eye, and there were hairs of the other colour)
bool foreseen() { return uCopies && uFrame.z < 0. ? (vBall.z > 0.) == (determinant(uPlace) > 0.) : gl_FrontFacing; }
vec3 paled(vec3 c) { return mix(c, uPale.rgb, uPale.a*(1. - min(1., vT.x))); }
float endLeft(vec3 p) {
  if (uEndPart == 0) return 1.;
  float left = uEnds < 0 && vT.x < .998 ? vT.x : 1.;
  for (int i = 0; i < uEnds; i++) {
    vec3 v = p - uEndAt[i].xyz; float t = dot(v, uEndWay[i].xyz), r = length(uEndWay[i].xyz), k = uEndWay[i].w;
    // (k < 0: out every way at once from a point, or from the ring that has the way for its axis; -1/k so far)
    if (k < 0.) {
      float h = r > 0. ? t/r : 0.;
      left = min(left, 1. - smoothstep(uEndAt[i].w, 1., -k*length(vec2(sqrt(max(0., dot(v, v) - h*h)) - r, h))));
    } else if (t > 0. && dot(v, v)*r*r - t*t < 0.16) left = min(left, 1. - smoothstep(uEndAt[i].w, 1., pow(t, k)));
  }
  if ((left < 1.) != (uEndPart == 2) || left < 0.004) discard;
  return left < 1. ? left*(1. - uOver)/max(1e-4, 1. - uOver*left) : left;
}
bool onCuff = false;                                      // a cuff goes over all that is on the shape but a point's tip: a cut about two half-turns ends on both, and they were white there
vec3 tinted(vec3 c, bool front) {
  vec3 dx = dFdx(vPlace), dy = dFdy(vPlace);
  float full = front ? 1. : .55;                        // (the inside of an end has as much less of its colour as the bare figure gives it: gl3-shaders.js)
  for (int i = 0; i < TINTS; i++) {
    if (i >= uTints) break;
    vec3 v = vPlace - uTintAt[i].xyz, n = uTintWay[i].xyz; vec4 by = uTintBy[i];
    int kind = int(uTintAt[i].w + .5);
    if (onCuff && kind != ${TINT.tip} && kind != ${TINT.thorn}) continue;
    float h = dot(v, n), far = length(v), s = 0.; vec3 aside = v - h*n; float r = max(1e-6, length(aside)), code = uTintWay[i].w;
    bool lit = by.w > 1.5;
    vec3 ink = code < -1.5 ? uTintInk[2] : code < 0. ? uTintInk[0] : vec3(floor(code/65536.), floor(mod(code, 65536.)/256.), mod(code, 256.))/255.;
    if (kind == ${TINT.neck}) {
      // (an edge across the axis is a plane, and as sharp as a pixel; the bell begins under the band)
      if (r > by.z || h < by.x - 1.) continue;
      float px = max(1e-7, abs(dot(n, dx)) + abs(dot(n, dy)));
      if (mod(by.w, 2.) > .5) c = mix(c, ink, clamp((h - by.y)/px + 1.5, 0., 1.)*min(1., 1.35*full));
      c = mix(c, uTintInk[int(lit)], clamp((h - by.x)/px + .5, 0., 1.)*clamp((by.y - h)/px + .5, 0., 1.)*full*(1. - 2.5*fract(by.w)));
    } else if (kind == ${TINT.tip}) {
      if (h <= 0. || far > by.y) continue;
      vec3 to = (aside*(h/r) - n*r)/(far*far);
      float t = atan(r, h), w = 1.2*(abs(dot(to, dx)) + abs(dot(to, dy))), foot = 1./by.x;
      c = mix(c, ink, 1. - smoothstep(.24, .36 + w*by.x, t*by.x));
      if (lit) c = mix(c, uTintInk[1], smoothstep(foot, foot + min(w, .035), t)*(1. - smoothstep(foot + .1, foot + .1 + w, t)));
    } else if (kind == ${TINT.cross}) {
      if (h < by.y) continue;
      vec3 to = aside/r;
      c = mix(c, lit ? uTintInk[1] : ink, clamp((by.x - r)/max(1e-7, abs(dot(to, dx)) + abs(dot(to, dy))) + .5, 0., 1.)*min(by.z, full));
    } else if (kind == ${TINT.thorn}) {
      if (abs(h) > by.y) continue;
      vec3 to = aside/r;
      c = mix(c, ink, 1. - smoothstep(.24, .36 + 1.2*by.x*(abs(dot(to, dx)) + abs(dot(to, dy))), r*by.x));
    } else {
      if (kind == ${TINT.horn}) { if (h < by.z*far) continue; s = pow(max(0., (far - by.x)*by.y), .6667); }
      else { if (r > by.z || h < -.1) continue; s = pow(max(0., (h + .035)*by.y), .7407); }
      c = mix(c, ink, smoothstep(.16, .44, s)*(front ? 1. : .3));
    }
  }
  return c;
}
// The figure wears no print: how much of its motif there is on it (less than 0: it wears one), and where that lies on the tile (open-comma.js; uComma.z 0: it has none, and uMotif is
// how much of the other side's colour is mixed in). A copy that has come over a mirror shows its other side then, as a card does. Of the rim that the whole sheet has round a disc then, half its line, px, and how much of that there is.
uniform float uMotif;
uniform vec3 uComma;
uniform vec2 uPlainRim;                                   // (less than 0: that line alone, and nothing within it)
${COMMA_GLSL}
// How the place changes over a pixel, on the smooth surface that the triangles stand for. By its own tilt a triangle at a
// crease that is seen nearly edge on has a line of the pattern broad where its neighbours have it thin, and shows a tick
// along its side. The next pixel's ray is followed to the plane across the smooth normal, and back into the triangle's own.
void smoothStep(inout vec3 qx, inout vec3 qy) {
  vec3 n = normalize(vN), v = normalize(vWorld - uEye), a = dFdx(vWorld), b = dFdy(vWorld);
  float c = dot(n, v), aa = dot(a, a), ab = dot(a, b), bb = dot(b, b), d = aa*bb - ab*ab;
  if (!(d > 1e-9*aa*bb)) return;
  c = (c < 0. ? -1. : 1.)*max(abs(c), .25);
  vec3 s = a - v*(dot(n, a)/c), t = b - v*(dot(n, b)/c);
  vec2 k = vec2(dot(a, s), dot(b, s)), m = vec2(dot(a, t), dot(b, t));
  k = vec2(bb*k.x - ab*k.y, aa*k.y - ab*k.x)/d; m = vec2(bb*m.x - ab*m.y, aa*m.y - ab*m.x)/d;
  vec3 x = qx, y = qy;
  qx = k.x*x + k.y*y; qy = m.x*x + m.y*y;
}
/** The place of the globe that is seen at p of its radius from the middle. */
vec3 ballAt(vec2 p) { p *= min(1., .9999/max(1e-6, length(p))); return vec3(p, sqrt(1. - dot(p, p))); }
float printed = 1.;                     // how much of the pixel the print covers: less where a sheet ends
uniform float uBare;                    // how much is gone of what a strip's sheet has beyond its print (which is as wide as the Pattern draws it, skin-open.js): nothing on the tile, all in the pattern
// The print as a rule. Once the mesh lies flat, a place is read off where it stands in the picture and not off its corners,
// so the sheet, its copies and the Pattern's own canvas after them show one picture.
vec4 skinTile() {
  skBehind = (uBehind > 1) != ((uBehind & 1) == 1 && !gl_FrontFacing);
  bool flatly = uSheet || uCopies || uFrame.w == 1., disc = uSheet && uSkinK > 0., ball = uSkinK < 0. && (uSheet || uCopies);
  float r = length(vPic), pixel = max(1e-6, length(vec2(dFdx(r), dFdy(r))));
  if (disc && r > 1. + 3.*pixel) discard;
  vec2 at = discOf(disc ? vPic*min(1., .9999/max(r, 1e-6)) : vPic, uPole);
  vec3 there = ball ? (uSheet ? ballAt(vPic) : vPlace)*uSkinFrom : flatly || uFrame.w > 0. ? skinAt(at) : vPlace;
  vec3 q = skinSheet(flatly ? there : mix(vPlace, there, uFrame.w)), qx = dFdx(q), qy = dFdy(q);
  if (!flatly) { smoothStep(qx, qy); q = skinSheet(mix(vInside, there, uFrame.w)); }
  // (called in this one place: a compiler lays a function out wherever it is called, and this one is most of the program. With two, a card that had not
  // seen the program took 200 ms over its first draw and not 150)
  vec4 c = skinInk(q, qx, qy);
  // (beyond the waist of an open funnel there is no print, but what the Pattern has there: open-beyond.js. A copy has its bell there, in the plain colour of its side)
  if (disc) { c = skinRim(mix(skBeyond, c.rgb, c.a), r, pixel, uPole == 1. ? r : length(at)); printed = c.a; c.a = 1.; }
  else if (uBare > 0.) printed = mix(1., c.a, uBare);
  return c;
}
/** The Clocks and the Scrolls, which a closed figure works out for itself: a place of its own there is one of the pattern (skin-scrolls.js). */
vec4 scrollTile() {
  vec3 q = scrollSheet(vPlace), qx = dFdx(q), qy = dFdy(q);
  smoothStep(qx, qy);
  return scrollInk(scrollSheet(vInside), qx, qy);
}
/** So many px of a picture lie along one of the screen's, the way that it is drawn out most: a and b are the ways that its place goes to the next one across and up, in px of the picture (open-picture.js, sightOf: one over soft). */
float along(vec2 a, vec2 b) { float s = dot(a,a) + dot(b,b), d = a.x*b.y - a.y*b.x; return sqrt(.5*max(0., s - sqrt(max(0., s*s - 4.*d*d)))); }
/** What the picture has at the place p of the plane or the disc, off its finer parts where they reach: the finest lies over the others, and by the border of each what lies under it comes in again, in the end the picture itself.
    Where they are parts of the picture before this one each is seen where it is finer than this one. */
vec4 finely(vec4 there, vec2 p, vec2 at) {
  if (uParts == 0) return there;
  float own = 0.;
  if (uPartsAll.w != 0.) {
    if (uFrame.z == 0.) at = (vec3(p,1.) * uPartsFrom).xy;
    else { vec2 px = vec2(textureSize(uTorus, 0)); own = along(dFdx(at)*px, dFdy(at)*px); float r = uFrame.z*dot(p,p); vec3 q = vec3(2.*p,1.+r) * uPartsFrom; at = laidIn(q.xy/(q.z + 1. - r), vec2(uPartsAll.w)); }
  }
  // (how it changes from pixel to pixel is taken here, before one pixel goes another way than the next)
  vec2 ax = dFdx(at), ay = dFdy(at);
  float left = 1., outward = distance(at, vec2(.5)); vec2 all = vec2(textureSize(uFine, 0));
  vec4 seen = vec4(0.);
  for (int i = 0; i < uParts; i++) {
    mat2 by = mat2(uPartBy[i]); vec4 side = uPartSide[i];
    vec2 d = at - uPartAt[i].xy, q = by*(d - uPartsAll.xy*floor(d + .5)), dx = (by*ax)*side.xy, dy = (by*ay)*side.xy;
    float has = left*(1. - smoothstep(${WORN[0]}, ${WORN[1]}, max(abs(q.x), abs(q.y))));
    if (side.w > 0.) has *= 1. - smoothstep(side.z, side.w, outward);
    // (one that is read much smaller than it was painted gives way as well, and over another picture than its own it is seen where it is the finer: open-picture.js, SMALL and FINER)
    float px = along(dx*all, dy*all);
    has *= 1. - smoothstep(${SMALL[0].toFixed(1)}, ${SMALL[1].toFixed(1)}, px);
    if (own > 0.) has *= smoothstep(${FINER[0].toFixed(2)}, ${FINER[1].toFixed(2)}, px/own);
    if (has <= 0.) continue;
    seen += has*textureGrad(uFine, uPartAt[i].zw + q*side.xy, dx, dy);
    left -= has;
    if (left <= 0.) break;
  }
  return mix(there, seen + left*there, uPartsAll.z);
}
// The print as a picture. The closed figure reads the nearest copies (uNear 1), and the tile, once it is flat, itself: a band is as
// wide in the picture as so many pixels at the most, and so not quite as wide in every copy. It goes over from the one to the
// other while it opens, where nobody sees it.
vec4 printTile() {
  if (uMotif >= 0.) return uComma.z > 0. ? vec4(0., 0., 0., uMotif > 0. ? ${(1 - PRINT_TONE).toFixed(3)}*uMotif*commaAt(readAt(vCol.rg), uComma) : 0.) : vec4(uSide == 1 ? uBack : uFront, uMotif);
  if (uSkin > 0) return skinTile();
  if (uScOn.x > 0) return scrollTile();
  vec3 q = uSheet && uFrame.z < 0. ? ballAt(vPic) : vec3(0.);
  vec2 p = readAt(uSheet && uFrame.z < 0. ? q.xy/(1. + q.z) : vCol.rg), at = laid(p);
  vec4 ink = texture(uTorus, at);
  if (uOld > 0.) ink = mix(ink, texture(uBefore, at), uOld);
  vec4 there = finely(ink, p, at);
  if (max(uNear, uCrisp) <= 0.) return there;
  // (a triangle's inside is a mix of its corners' vectors here as well: of their places in the picture, a line had teeth far from the picture's middle, one to a triangle)
  vec2 near = vNear.xy/(vNear.z + sqrt(max(0., vNear.z*vNear.z - dot(vNear.xy, vNear.xy))));
  // (once it rests, off one of several pictures, each from nearer by: fine-coat.js)
  if (uFineLens > 0.) return mix(there, texture(uFine, vec2(.5) + vec2(.47,-.47)*uFineLens*near), uNear);
  // (the Jets, which run on, and have one picture for all of the figure: gl3-shaders.js, torusInk)
  ink = torusInk(uNear > 0. ? sampleAt(near) : at);
  return uNear > 0. ? mix(there, ink, uNear) : ink;
}
/** The colour of a pixel of an open sheet, that no light of the figure's falls on any more. The globe has its own, and a rim. */
vec3 openInk(vec3 c) {
  if (uFrame.z > 0. && uSheet && uMotif >= 0.) {
    float r = length(vPic), d = (r - 1.)/max(1e-6, length(vec2(dFdx(r), dFdy(r)))), line = uPlainRim.y*clamp(abs(uPlainRim.x) - abs(d) + .5, 0., 1.);
    printed = uPlainRim.x < 0. ? line : max(clamp(.5 - d, 0., 1.), line);
    if (printed <= 0.) discard;
    return mix(c, uGlobeRim, line/printed);
  }
  if (uFrame.z >= 0.) return c;
  vec3 q = uSheet ? ballAt(vPic) : vBall;
  float r = uSheet ? length(vPic) : length(vBall.xy), d = (r - 1.)*uGlobePx, line = uGlobe.w*step(-.02, q.z)*clamp(uGlobe.z - abs(d) + .5, 0., 1.);
  if (uSheet) printed = max(clamp(.5 - d, 0., 1.), line);
  if (printed <= 0.) discard;
  return mix(globeLit(c, q), uGlobeRim, line/printed);
}`;

const NONE = [0, 0, 0];
/** The middle of a flat picture's corners, as a vector. */
function middleOf(kappa, uv) {
  const c = [0, 0, 0];
  for (let i = 0; i < uv.length; i += 2) liftOf(kappa, uv[i], uv[i + 1]).forEach((v, k) => { c[k] += 2 * v / uv.length; });
  return c;
}

/**
 * The copies that are gathered round the eye's own middle once those that came one after the other are out (open-copies.js, about) come up in this share of what is left of the way.
 * Until Thu 24 Dec 2026 the outermost ring of 237, 500 tiles with their edges, stood there at a stroke.
 */
const GATHERS = 0.5;
/**
 * Under Plain they come up sooner: from here on, and they are there when the others have landed. By now the ring of the pattern's own ground has run out to the rim (printed-unfold.js, groundOf), and Plain has no print to
 * show on it, but one colour, which the copies have together. Until Thu 24 Dec 2026 it stood so round ∗237, a tenth of the radius wide, with no tile and no edge in it, for a third of a second.
 */
const RUNS_OUT = 0.74;
/** So deep the outer copies lie, behind all that the opening had planned, and what lies behind them: what is past the waists of the funnels (its depth alone), and the ring. */
const OUTERMOST = 0.9995, PAST = 0.9998, RING = 0.9999;
/**
 * How much of the closed figure is there still. The figure that the scissors cut (body-figure.js) has its outside's colour all round under Plain, and the open tile of a surface with one side
 * shows its other side here and there; and its ends have their colours (body-tints.js), which the tile has not: so the tile comes over the figure in the first hundredth of the way, and goes as it shuts. (The bare figures have the same: gl3.js, bareLeft)
 */
const SHUT_TILL = 0.02;
/** A surface with one side has its shut colours whole as it begins to open, and none of them when so much of it is still to come. */
const SHUT_INK = 0.45;
/** The copies fewer sides away from the tile than this are the near ones. */
const NEAR = 3;
/** How far a flat surface's end pales in the bare figure (gl3-shaders.js, vT.y 2). */
const PALE = 0.72;
function shutLeft({ shape, t, plain }) {
  const x = plain && shape.opens && shape.closed?.figure ? 1 - (1 - t) / SHUT_TILL : 0;
  return x > 0 ? x * x * (3 - 2 * x) : 0;
}
/** How many times nearer its picture was drawn, as the program is told it: the ball's equal-area picture says so by a minus. */
const lensOf = (cell) => (cell?.lens || 1) * (cell?.even ? -1 : 1);
/** edges: what draws the edges of a tile that opens, and of its copies, over the print (open-edges.js, createEdgePass); null: nothing does. many: what draws the copies at rest that wear no print (open-plain.js, createPlainPass); null: each is a draw of its own. */
/** The pane's corners and the middles of its sides, as places of the plane that the tile lies in. */
const borderOf = ({ camera, shift, x, y }) => { const back = inversePlane(camera); return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]].map(([u, v]) => apply(back, [(u - shift[0]) / x, (v - shift[1]) / y, 1])); };

export function createPrintPass(gl, program, unit, edges = null, many = null) {
  const { p, u } = program;
  let seat = null, told = null;                                                // (told: what an open figure was last drawn as, for the telemetry: open-seams.js)
  const buffers = Array.from({length: 4}, () => gl.createBuffer()), blank = gl.createBuffer(), faced = { faces: null, at: null };
  // All that this program draws has its corners laid out in one way, whichever of the four slots it reads: a figure, one in
  // parts, the flat copies, the whole sheet. To the graphics driver another layout is another program, and it builds what it
  // draws with at the first draw. Until Wed 23 Dec 2026 there were three, and a Quotient after the Jets, its first turn and the
  // end of Unfold could each lose a picture to that (13 to 17 ms on an M4 that had not seen the program before).
  const feed = (i, from) => { gl.bindBuffer(gl.ARRAY_BUFFER, from); gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 0, 0); };
  function layout(...from) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    from.forEach((buffer, i) => { gl.enableVertexAttribArray(i); feed(i, buffer); });
    return vao;
  }
  const vao = layout(buffers[0], buffers[1], buffers[2], buffers[0]);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[3]);
  const sheet = layout(blank, blank, blank, blank);
  gl.bufferData(gl.ARRAY_BUFFER, 48, gl.STATIC_DRAW);   // (the program knows where its four corners are)
  gl.bindVertexArray(null);
  let last = null, time = -1, step = 0;
  function upload(m, t) {
    // (the same body in another pattern, double-mesh.js: only where each corner is read is another. step: its pieces have moved apart, body-figure.js)
    const steps = m.step ?? 0, same = !!m.body && m.body === last?.body && t === 1 && time === 1 && steps === step;
    if (last !== m) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[2]);
      gl.bufferData(gl.ARRAY_BUFFER, m.uv, gl.STATIC_DRAW);
      if (!same) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.tri, gl.STATIC_DRAW);
    }
    if (!same && (last !== m || time !== t || steps !== step)) {
      for (let i = 0; i < 2; ++i) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]);
        // Unused on flat copies. Allocate enough for the enabled attribute.
        gl.bufferData(gl.ARRAY_BUFFER, (i ? m.norm : m.pos) ?? 6*m.uv.length, gl.DYNAMIC_DRAW);
      }
    }
    last = m; time = t; step = steps;
  }
  const put = (slot, M) => gl.uniformMatrix3fv(slot, false, M);
  /** The tile of the disc, which is on the card already, with its corners moved by M: a layout of its own, whose triangles are the tile's. */
  const lone = { vao: null, uv: gl.createBuffer(), at: new Float32Array(0) };
  function placed({ uv }, M) {
    if (!lone.vao) { lone.vao = layout(buffers[0], buffers[1], lone.uv, buffers[0]); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[3]); }
    if (lone.at.length !== uv.length) lone.at = new Float32Array(uv.length);
    for (let i = 0; i < uv.length; i += 2) {
      const x = 2 * uv[i], y = 2 * uv[i + 1], z = 1 + (x * x + y * y) / 4, a = M[0] * x + M[1] * y + M[2] * z, b = M[3] * x + M[4] * y + M[5] * z, c = M[6] * x + M[7] * y + M[8] * z, w = c + Math.sqrt(Math.max(0, c * c - a * a - b * b));
      lone.at[i] = a / w; lone.at[i + 1] = b / w;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, lone.uv); gl.bufferData(gl.ARRAY_BUFFER, lone.at, gl.DYNAMIC_DRAW);
    return lone.vao;
  }
  // (a mesh of more than 65535 points has indices of 32 bits: handle-sheet.js, indicesOf)
  const triangles = (tri, count = tri.length) => gl.drawElements(gl.TRIANGLES, count, tri.BYTES_PER_ELEMENT === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
  // The VAO already has positions and normals at the hull shader's slots.
  // Keep both camera endpoints alive until the segment has been submitted.
  const slot = () => ({ VP: new Float32Array(16), r: new Float32Array(3), u: new Float32Array(3) });
  const motion = {
    frame: null, from: slot(), to: slot(), round: null,
    draw() {
      gl.bindVertexArray(vao);
      triangles(last.tri);
    },
    sweep,
  };
  /**
   * What the border of the sheet passes over, for the ways that the shutter smears it along (blur3.js, HULL_VS, uOut 0): of each stretch the four corners between where it was and where it is. The normals say that of a closed
   * figure, which turns away all round; but a sheet has an edge, and at a tip of it all of them point one way: the tip was drawn where it was and where it is, a whole way apart, and the picture of the middle of the exposure
   * stood between the two as a sharp shard (found Sun 27 Dec 2026 on fff, 3333 and o3x half open, under a twist and with Alt). Laid out as the sheet is, for to the graphics driver another layout is another program.
   */
  const swept = { vao: null, at: gl.createBuffer(), end: gl.createBuffer(), ends: new Float32Array(0), of: null, mesh: null, t: -1 };
  function sweep() {
    const { round } = motion, n = 3 * (round?.length ?? 0);                     // (two triangles to a stretch, and two numbers)
    if (!n) return;
    swept.vao ??= layout(swept.at, swept.end, swept.at, swept.at);
    gl.bindVertexArray(swept.vao);
    if (swept.of !== round) {
      gl.bindBuffer(gl.ARRAY_BUFFER, swept.end);
      gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: 3 * n }, (_, i) => (i % 3 ? 0 : [-1, -1, 1, 1, -1, 1][(i / 3) % 6])), gl.STATIC_DRAW);
    }
    if (swept.of !== round || swept.mesh !== last || swept.t !== time) {
      if (swept.ends.length !== 3 * n) swept.ends = new Float32Array(3 * n);
      for (let k = 0; k < n; k++) { const v = 3 * round[2 * Math.floor(k / 6) + [0, 1, 0, 0, 1, 1][k % 6]]; for (let i = 0; i < 3; i++) swept.ends[3 * k + i] = last.pos[v + i]; }
      gl.bindBuffer(gl.ARRAY_BUFFER, swept.at); gl.bufferData(gl.ARRAY_BUFFER, swept.ends, gl.DYNAMIC_DRAW);
    }
    Object.assign(swept, { of: round, mesh: last, t: time });
    gl.drawArrays(gl.TRIANGLES, 0, n);
  }
  // A mesh in parts, its triangles sorted by part, and each part's places told in the frame of the hexagon it lies in: for a
  // rule (skin-print.js, skinParts), or for a picture that is read off the nearest copies (printed-near.js). It stays on the
  // card while it is the same one. `tell`: what the program is told of a part before it is drawn.
  const parted = { made: null, tri: gl.createBuffer(), places: gl.createBuffer() };
  function drawParts(made, tell) {
    const wide = made.tri.BYTES_PER_ELEMENT;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, parted.tri);
    gl.bindBuffer(gl.ARRAY_BUFFER, parted.places);
    if (parted.made !== made) {
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, made.tri, gl.STATIC_DRAW);
      gl.bufferData(gl.ARRAY_BUFFER, made.places, gl.STATIC_DRAW);
      parted.made = made;
    }
    for (const [k, it] of made.parts.entries()) {
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 12 * it.from);
      tell(it, k);
      gl.drawElements(gl.TRIANGLES, it.count, wide === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, it.first * wide);
    }
    feed(3, buffers[0]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[3]);
  }
  // A mesh of the disc that stays on the card while it is the same one: the copies that have come to rest (open-landed.js), and what lies beyond the waists (open-beyond.js). Its corners are laid out as all
  // others are, in one buffer that each slot reads.
  function staying() {
    const on = { mesh: null, at: gl.createBuffer(), tri: gl.createBuffer(), vao: null };
    return (mesh) => {
      if (!on.vao) { on.vao = layout(on.at, on.at, on.at, on.at); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, on.tri); }
      gl.bindVertexArray(on.vao);
      if (on.mesh === mesh) return;
      on.mesh = mesh;
      gl.bindBuffer(gl.ARRAY_BUFFER, on.at);
      // (as long as the widest slot asks for: three numbers a corner)
      gl.bufferData(gl.ARRAY_BUFFER, 6 * mesh.uv.length, gl.STATIC_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.uv);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.tri, gl.STATIC_DRAW);
    };
  }
  const restedOn = staying(), beyondOn = staying(), standOf = createStand();
  /** The mesh dressed for a rule, as long as mesh and rule stand. And (landed) where the way of each flat copy begins. */
  const dressed = { uv: null, rule: null, made: null }, landed = { copies: null, uv: null, home: null, rule: null, starts: [], beside: null };
  function dress(m, shape, rule) {
    if (shape.partsOf) return shape.partsOf(rule);
    if (dressed.uv !== m.uv || dressed.rule !== rule) Object.assign(dressed, { uv: m.uv, rule, made: skinParts(rule, m, shape.home) });
    return dressed.made;
  }
  /** Under Plain a figure that is cut has the colours of its ends (body-tints.js): the ends of the bare figure that it stands for, once for each, and where its points are on the closed shape, once for each mesh. */
  const tinted = { cut: null, at: gl.createBuffer(), sheet: null, tints: null };
  function tintsOn({ figure, sheet }, theme, chosen) {
    if (tinted.sheet !== sheet) { const by = new Map(featuresOf(figure.home).map((x) => [x.key, x.color])); Object.assign(tinted, { sheet, tints: tintsOf(sheet.pose, (key) => by.get(key)) }); }
    if (!tinted.tints.length) return false;
    if (tinted.cut !== figure.cut) { tinted.cut = figure.cut; gl.bindBuffer(gl.ARRAY_BUFFER, tinted.at); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(figure.cut.X), gl.STATIC_DRAW); }
    const cuffs = tinted.tints.some((x) => x.rimOf !== undefined) ? figure.cuffs(theme, chosen) : [], open = (c) => cuffs.find((q) => figure.cut.sides.some((x) => x.c === c && 3 * x.from === q.first))?.share ?? 0;
    const { n, at, way, by } = tintTable(tinted.tints, chosen, open);
    gl.uniform4fv(u.uTintAt, at); gl.uniform4fv(u.uTintWay, way); gl.uniform4fv(u.uTintBy, by); gl.uniform3fv(u.uTintInk, [...theme.ink, ...(theme.hi || theme.ink), ...mirrorCol(theme)]);
    gl.uniform1i(u.uTints, n);
    feed(3, tinted.at);
    return true;
  }
  /**
   * Where the way of the places of copy i begins, told in the flat mesh's own picture: the same for as long as the rule, the copies and the tile's own place stand, wherever the copy is on its way.
   * g: where one lies that the opening had not planned, for a hand has slid the plane to there.
   */
  function landing(shape, rule, i, g) {
    // (a slide makes the shape anew at each step, and none of this is another by it)
    const home = shape.home ?? I3, { copies, flat: { uv } } = shape;
    if (landed.copies !== copies || landed.uv !== uv || landed.rule !== rule || !sameView(landed.home, home)) Object.assign(landed, { copies, uv, home, rule, starts: [], beside: new WeakMap() });
    const from = (at) => skinStart(rule, product(home, at), middleOf(rule.kappa, uv)), { starts, beside } = landed;
    if (i < copies.count) return starts[i] ??= from(copies.at(i, 1));
    if (!beside.has(g)) beside.set(g, from(g));
    return beside.get(g);
  }
  // wear, px, near: the rule that the print is, where it is one (skin-shaders.js); the pixels of this picture to a CSS
  // pixel; and how much nearer than at home the eye is, for the most that a line may be wide. behind: how a painted figure's sides are seen (uBehind), where not as it stands.
  // theme: the figure's colours, by which its edges have theirs. (frame.lines: only the edges are drawn, over the Pattern itself, which stands behind the stage: torus-print.js, edgesOver;
  // and, while the last picture goes, that under them: so much of it has gone, frame.gone)
  // chosen: which ends of a figure that is cut are chosen: their cuffs are lit.
  // sharp: the textures of the pictures that a figure at rest is read off (frame.fine: which part of it is read in which, and how)
  // scrolls: what tells the program of the Clocks or the Scrolls that a closed figure works out for itself (skin-scrolls.js; frame.scrolls: what they show now, and the mesh in parts)
  // finer: the texture of the finer parts of what lies open (frame.parts: where each lies in the picture, the finest first;  frame.partsIn: in which one, where that is not the picture that is worn: open-picture.js, sightOf;
  // frame.partsMuch: how much there is of them, 1 where that is not said)
  // over: how much of the bare figure is to stand over this one. runs: the picture is the Jets' own canvas
  // old: { unit, much }, the picture that was worn before this one, and how much of it there is still; null: nothing
  // through: the edges alone go through a shutter, which has them drawn as they lay in another frame, for a pane so large (edge-shutter.js, expose); null: they are sharp
  function draw(frame, c, w, h, common, openW = w, { wear = null, px = 1, near = 1, behind = null, theme = null, chosen = () => false, sharp = null, scrolls = null, finer = null, over = 0, runs = false, through = null, old = null } = {}) {
    const { shape, t, tile, plain } = frame, copy = tile > 0, opens = !!shape.opens, shut = shutLeft(frame);
    if (shut) {
      draw({ ...frame, shape: shape.closed, t: 1 }, c, w, h, common, openW, { wear, px, near, theme, chosen, runs, old });
      if (shut === 1) return;
      gl.clear(gl.DEPTH_BUFFER_BIT);
    }
    const f = printFrame(frame, w, h, openW), pen = edges && theme && shape.edges ? { f, w, h, px, theme } : null;
    seat = t > 0 ? null : { x: w * (1 + f.shift[0]) / 2, y: h * (1 - f.shift[1]) / 2, unit: (w * f.x / 2) * (copy || !f.kappa ? 1 : shape.copies?.grown?.(0) ?? 1), M: f.kappa || !f.camera ? I3 : f.camera };
    told = t > 0 || !opens ? null : { shape, tile, camera: copy ? f.camera : shape.camera(0), lined: false, width: w, height: h };
    // (a strip and a rosette do not fill the plane: what is there beside them is no sheet, and a rule says where the strip's print ends)
    const alone = !!shape.fades && !f.disc && (plain || !!wear?.on), beside = !!shape.fades && !f.disc && !alone;
    // (at the end: the copies whose edges are drawn, of a small tile a net of thousands; and those that are drawn themselves, where the whole print is on no one sheet)
    const last = f.ball && tile >= LANDS[-1], all = f.full || last || frame.lines, net = (all && shape.net?.(f.mid)) || null, seen = () => shape.whole?.(f.mid, f.kappa ? undefined : borderOf(f)), whole = all && !(net && !plain) ? seen() ?? shape.copies : null;
    // (gathers: may the pane lack some of those that were planned round the tile? In the hyperbolic plane it does, and on the flat one where a hand has slid that)
    const gathers = f.disc || (!f.ball && !!frame.hand), comes = f.full && !f.ball ? smooth((tile - ALL_OUT) / (GATHERS * (1 - ALL_OUT))) : 1, late = gathers ? comes : 1;
    const soon = plain && gathers ? smooth((tile - RUNS_OUT) / (ALL_OUT - RUNS_OUT)) : late, more = plain && gathers && !all && soon > 0 ? seen() : null;
    // (past the waists of its funnels nothing of the ring is seen that comes out from under the last copies; and the bells that the copies have there go when all of those are at rest, with the edges on them)
    if (pen && f.full && f.disc) pen.bells = 1 - comes;
    // (past the waist of a funnel no copy lies, however many there are, nor beside a strip: what the pattern has there comes up over the last picture of them. Beside a strip of stones that is their
    // ground, and until Thu 24 Dec 2026 a third of the pane went black at a stroke. And a hand may have the picture so much smaller, or so far off, that the copies do not fill the pane)
    const past = comes < 1 && (f.disc ? shape.edges?.goesOn : beside || !!frame.hand);
    // (far out the copies are told from where the picture stands, and with a print each by itself: its mesh of them all is as short of digits)
    const stand = copy ? standOf(f.camera) : null, off = !!stand && meshOff(f.camera, (f.x * w * px) / 2);
    const edging = (over, share, by = pen) => { if (told) told.lined = true; edges.onCopies(by, shape, by.f.camera, share, over, over ? net ?? whole : shape.copies, late, stand); edges.onSheet(by, shape, by.f.camera, { depth: depthOf(0, shape.copies.count, over), over }); };
    gl.useProgram(p); common(program);
    // (the most that a line may be wide is the Pattern's own at the end: there it grows with the zoom, and on a wallpaper
    // shrinks with it too. The flat tile before has the page's plain widths)
    const e = smooth((tile - ALL_OUT) / (1 - ALL_OUT)), most = (near + (1 - near)*f.face)**(1 - e) * (f.disc ? Math.max(1, frame.zoom) : frame.zoom)**e;
    const worn = wear?.on, undo = f.kappa > 0 ? inv : inv3, made = f.disc ? tile/LANDS[f.kappa] : tile;
    wear?.look(u, px, most);
    if (frame.scrolls && scrolls) scrolls.look(u, frame.scrolls, px); else if (u.uScOn) noScrolls(gl, u, unit);
    if (u.uBehind) gl.uniform1i(u.uBehind, behind ?? (opens ? +(!copy && !!shape.closed.front) : { up: 1, down: 3 }[shape.front] ?? 0));
    if (u.uSide) gl.uniform1i(u.uSide, shape.side || 0);
    if (u.uTurning) gl.uniform1i(u.uTurning, 0);
    gl.uniform1i(u.uTorus, unit);
    if (u.uBefore) { gl.uniform1i(u.uBefore, old ? old.unit : unit); gl.uniform1f(u.uOld, old ? old.much : 0); }
    const parts = !plain && !wear?.on && finer?.places && frame.parts?.length ? frame.parts : null, before = parts && frame.partsIn;
    if (u.uFine) { gl.uniform1i(u.uFine, parts ? finer.unit : unit); gl.uniform1f(u.uFineLens, 0); gl.uniform1i(u.uParts, parts ? parts.length : 0); }
    if (parts) {
      const { wide, high, at } = finer.places, of = (before || frame).cell, [endsU, endsV] = of?.ends || [0, 0], again = of?.inverse ? 1 : 0;
      finer.bind();
      gl.uniform4fv(u.uPartAt, parts.flatMap(({ mid }, k) => { const [x, y, w, h] = at[k]; return [...mid, (x + w / 2) / wide, (y + h / 2) / high]; })); gl.uniform4fv(u.uPartBy, parts.flatMap(({ by }) => by));
      gl.uniform4fv(u.uPartSide, parts.flatMap(({ ends }, k) => [at[k][2] / wide, at[k][3] / high, ...(ends ?? [0, 0])]));
      gl.uniform4f(u.uPartsAll, again * (1 - endsU), again * (1 - endsV), frame.partsMuch ?? 1, before ? lensOf(before.cell) : 0);
      partsFrom(I3, I3);
    }
    /** Which place of the picture before this one lies at a place of this one, where a copy is read in the one by `then` and in the other by `now`. */
    function partsFrom(now, then) { if (before) put(u.uPartsFrom, product(product(before.view, then), undo(product(shape.view, now)))); }
    // (as the closed donut has them, which the stage draws itself: gl3.js. Read otherwise as it began to open, they went soft in one picture. On the tile the Pattern's own follows)
    if (u.uCrisp) gl.uniform1f(u.uCrisp, runs && !copy ? smooth((t - 0.35) / 0.4) : 0);
    gl.uniform4f(u.uRoll, 0, 1-f.face, 0, 0);
    gl.uniform4f(u.uFrame, f.x, f.y, f.kappa, f.face);
    if (f.ball && u.uGlobe) {
      const dark = !!theme && theme.ink[0] > 0.5;
      gl.uniform1f(u.uGlobePx, f.x * w / 2);
      gl.uniform4f(u.uGlobe, frame.lit ?? 1, +dark, 0.65 * px, e);
      gl.uniform3fv(u.uGlobeShine, rgbToLin(parseHexRgb(globeLightInk(dark)))); gl.uniform3fv(u.uGlobeRim, parseHexRgb(rimInk(dark)));
    }
    // (Plain: the closed figure has no motif, and it comes as the sheet comes to lie flat)
    const motif = (much, at = shape.comma, none = plain) => { if (u.uMotif) { gl.uniform1f(u.uMotif, !none ? -1 : much); gl.uniform3fv(u.uComma, at || NONE); } };
    // (what fills the picture where the copies are too small to be seen has the colour that they have together)
    if (copy) motif(shape.turns ? 0.5 : 0, NONE); else motif(shape.comma ? smooth((0.75 - t) / 0.5) : 0);
    if (plain) {
      gl.uniform2f(u.uPlainRim, 0.65 * px, e);
      gl.uniform3fv(u.uGlobeRim, parseHexRgb(rimInk(!!theme && theme.ink[0] > 0.5)));
    }
    if (u.uShift) gl.uniform2f(u.uShift, ...f.shift);
    if (u.uPole) gl.uniform1f(u.uPole, f.pole);
    if (u.uDiscReach) gl.uniform1f(u.uDiscReach, frame.cell?.pole === 0 ? -1 : frame.cell?.reach || 0);
    if (u.uLens) { const lens = lensOf(frame.cell), { sides: [across, down] = [1, 1], aside = [0, 0] } = frame.cell ?? {}; gl.uniform4f(u.uLens, lens / across, lens / down, ...aside); }
    if (u.uHeld) gl.uniform2fv(u.uHeld, frame.cell?.ends || [0, 0]);
    gl.uniform1i(u.uSheet, +f.full); gl.uniform1i(u.uCopies, +copy);
    if (u.uEndPart) gl.uniform1i(u.uEndPart, 0);
    put(u.uSource, plain ? I3 : f.read);
    if (frame.lines && !(frame.gone < 1)) { if (pen && through) through((f, w, h, px) => edging(true, 1, { ...pen, f, w, h, px })); else if (pen) edging(true, 1); return; }
    const bare = plain && f.full && f.disc ? shape.beyond?.(f.mid) : null;
    if (bare) {
      // (Plain has nothing beyond a waist: there the bells go, and what is left of it all is the line round the disc)
      gl.uniform1i(u.uSheet, 0);
      copiesOver(1, whole);
      gl.depthMask(false); gl.enable(gl.BLEND);
      if (comes > 0) { gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(u.uGone, 1 - comes); layBeyond(bare, -0.05); gl.uniform1f(u.uGone, 0); }
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(u.uPlainRim, -0.65 * px, e); gl.uniform1i(u.uSheet, 1); gl.bindVertexArray(sheet);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND); gl.depthMask(true);
      if (pen) edging(true, 1);
      return;
    }
    if (f.full) {
      const gone = past ? 1 - comes : frame.gone > 0 ? frame.gone : 0;
      if (past) { gl.uniform1i(u.uSheet, 0); copiesOver(1, shape.copies, false); gl.uniform1i(u.uSheet, 1); gl.depthMask(true); put(u.uSource, plain ? I3 : f.read); partsFrom(I3, I3); motif(shape.turns ? 0.5 : 0, NONE); }
      if (gone) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(u.uGone, gone); }
      if (worn) {
        wear.from(u, skinStart(wear.rule, product(shape.home ?? I3, undo(f.camera))));
        if (f.kappa > 0) wear.rim(u, viewRadius(chartGeom(f.pole ? 'disc' : 'klein', w, h, 0, frame.zoom, openW, ...(frame.off || [0, 0]).map((v) => 0.47 * Math.min(openW, h) * v))), px, e);
      }
      gl.bindVertexArray(sheet);
      // (no rule and no picture has the motif at every place of it: the copies lie on the sheet with theirs. So do a strip's, whose print goes on between them, and the bare rest of them goes now)
      if (plain || alone) gl.depthMask(false);
      if (u.uBare) gl.uniform1f(u.uBare, +alone);
      if (!(plain && alone)) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (past) { gl.disable(gl.BLEND); gl.uniform1f(u.uGone, 0); }
      if (plain || alone) { gl.depthMask(true); gl.uniform1i(u.uSheet, 0); if (u.uBare) gl.uniform1f(u.uBare, plain ? 0 : e); tiles(1, whole); }
      if (u.uBare) gl.uniform1f(u.uBare, 0);
      if (frame.gone > 0) { gl.disable(gl.BLEND); gl.uniform1f(u.uGone, 0); }
      if (pen) edging(true, 1);
      return;
    }
    gl.bindVertexArray(vao);
    if (!copy) {
      const m = shape.mesh.at(t);
      upload(m, t);
      const { r, u: up, e } = printAxes(f, c), size = sizeOf(f, c), axes = [...r,...up,...e].map((v) => size*v), at = placeOf(f, c), way = rot(turnOf(f, c));
      put(u.uAxes, axes);
      if (u.uCentre) gl.uniform3fv(u.uCentre, at);
      put(u.uPlace, way);
      const ends = t === 1 ? (shape.ends || []).slice(0, ENDS) : [], fades = opens && shape.fades && t > 1 - WHOLE;
      // (under Plain a flat surface's end pales into the page's own colour and stays solid, and what lies behind it does not show through. As it opens it begins as that)
      const pales = fades && plain && !f.kappa, fading = !pales && (ends.length > 0 || fades);
      if (pales) gl.uniform4f(u.uPale, ...fadeCol(theme), PALE);
      const inks = plain && shape.faces ? smooth((t - SHUT_INK) / (1 - SHUT_INK)) : 0;
      if (inks) {
        gl.bindBuffer(gl.ARRAY_BUFFER, (faced.at ??= gl.createBuffer()));
        if (faced.faces !== shape.faces) { faced.faces = shape.faces; gl.bufferData(gl.ARRAY_BUFFER, shape.faces, gl.STATIC_DRAW); }
        feed(3, faced.at); gl.uniform1f(u.uShutInk, inks);
      }
      const all = () => {
        if (worn) drawParts(dress(m, shape, wear.rule), ({ start }) => wear.from(u, start));
        else if (frame.scrolls && scrolls) drawParts(frame.scrolls.made, (_, k) => scrolls.from(u, frame.scrolls.starts[k]));
        else if (!parts && frame.fine && sharp?.sound(frame.fine.pictures.length)) {
          const { pictures } = frame.fine;
          let on = -1;
          gl.uniform1i(u.uFine, sharp.unit); gl.uniform1f(u.uNear, smooth((t - 0.35)/0.4));
          drawParts(frame.fine, ({ read, picture: k }) => { if (k !== on) { sharp.bind(on = k); gl.uniform1f(u.uFineLens, pictures[k].lens); } put(u.uNearest, read); });
          gl.uniform1f(u.uNear, 0); gl.uniform1f(u.uFineLens, 0); gl.uniform1i(u.uFine, unit);
        } else if (frame.near) {
          gl.uniform1f(u.uNear, smooth((t - 0.35)/0.4));
          drawParts(frame.near, ({ at }) => put(u.uNearest, product(frame.view, at)));
          gl.uniform1f(u.uNear, 0);
        } else motion.draw();
      };
      if (fading) {
        gl.uniform1i(u.uEndPart, 1); gl.uniform1f(u.uOver, over);
        gl.uniform1i(u.uEnds, ends.length || -1);
        if (ends.length) { gl.uniform4fv(u.uEndAt, ends.flatMap((x) => [...x.at, x.from])); gl.uniform4fv(u.uEndWay, ends.flatMap((x) => [...x.way, x.round ? -1/x.round : 1/x.pow])); }
      }
      const tints = !inks && !!u.uTints && plain && t === 1 && !!theme && !!shape.figure && !!shape.sheet?.pose && tintsOn(shape, theme, chosen);
      if (shut) {
        // (it comes as one thing, and no part of it shows through another: its depth is laid first)
        gl.colorMask(false, false, false, false); all(); gl.colorMask(true, true, true, true);
        gl.uniform1f(u.uGone, shut); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      all();
      if (fading) {
        // (over what stands behind, and of each end only what is nearest the eye, as gl3.js, paint, has the bare figure's. But of an end as wide as its tube both walls, the far one first, which is seen from
        // inside: else that was there at a stroke, behind the near one, as far as it had not begun to pale itself)
        const walls = ends.some((x) => x.wide) ? [gl.FRONT, gl.BACK] : [0];
        gl.uniform1i(u.uEndPart, 2);
        gl.depthFunc(gl.LEQUAL);
        for (const other of walls) {
          if (other) { gl.enable(gl.CULL_FACE); gl.cullFace(other); }
          gl.colorMask(false, false, false, false); all(); gl.colorMask(true, true, true, true);
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); all(); gl.disable(gl.BLEND);
        }
        gl.disable(gl.CULL_FACE);
        gl.depthFunc(gl.LESS);
        gl.uniform1i(u.uEndPart, 0);
      }
      if (shut) { gl.disable(gl.BLEND); gl.depthFunc(gl.LESS); gl.uniform1f(u.uGone, 0); }
      if (pales) gl.uniform4f(u.uPale, 0, 0, 0, 0);
      if (inks) { feed(3, buffers[0]); gl.uniform1f(u.uShutInk, 0); }
      const cuffs = (t === 1 && theme && shape.figure?.cuffs(theme, chosen)) || [];
      if (cuffs.length) {
        gl.bindVertexArray(vao);
        gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        for (const x of cuffs) { gl.uniform4f(u.uCuff, ...x.rgb, x.share); gl.drawElements(gl.TRIANGLES, x.count, gl.UNSIGNED_INT, 4 * x.first); }
        gl.uniform4f(u.uCuff, 0, 0, 0, 0);
        gl.disable(gl.BLEND); gl.depthFunc(gl.LESS);
      }
      // (a tip has its colour over a cuff that ends on it)
      if (tints) { gl.bindVertexArray(vao); gl.uniform1i(u.uTints, 0); feed(3, buffers[0]); }
      if (pen && t < 1 && told) told.lined = true;
      if (pen && t < 1) edges.onSheet(pen, shape, way, { mesh: m, t, place: { VP: c.VP, eye: c.eye, at, axes }, left: edges.comes(t), depth: -0.001 });
      if (t > 0 && t < 1) {
        motion.frame = f; motion.round = shape.edges?.round;
        return motion;
      }
      return;
    }
    if (last && frame.gone > 0) {
      // (the globe goes as one thing: its depth is laid first)
      gl.colorMask(false, false, false, false); copiesOver(made); gl.colorMask(true, true, true, true);
      gl.uniform1f(u.uGone, frame.gone); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      copiesOver(made);
      gl.disable(gl.BLEND); gl.depthFunc(gl.LESS); gl.uniform1f(u.uGone, 0);
    } else copiesOver(made, more ?? shape.copies);
    if (pen) edging(last, made);
    // (a ball that has drawn back, for its tile has been turned aside, is seen by its outline: open-ball.js)
    if (pen && f.outline > 0 && !frame.outlined) edges.outline(pen, f.outline);
    /** The copies, and the pattern itself behind them all: it comes out from under the last ones to the rim of the disc, where they end. But not beyond the waist of a funnel, where no copy lies either. */
    // (deep: they lay their depth. Not where the whole sheet comes over them)
    function copiesOver(made, copies = shape.copies, deep = true) {
      // (where the last of them land they reach further at a stroke, and it with them)
      const ground = shape.ground?.(Math.min(made, 1 - 1e-6)), bare = ground && shape.beyond?.(f.mid);
      if (bare) {
        // (its depth alone, and all that lies deeper is not seen there)
        gl.colorMask(false, false, false, false); layBeyond(bare, PAST); gl.colorMask(true, true, true, true);
      }
      gl.depthMask(deep);
      if (ground) { gl.bindVertexArray(vao); upload(ground, tile); lay(ground, I3, I3, RING, () => skinStart(wear.rule, shape.home)); }
      tiles(made, copies);
    }
    /** What lies beyond the waists, in one colour and with no print, so deep. */
    function layBeyond(mesh, depth) {
      motif(0, NONE, true);
      if (u.uTurning) gl.uniform1i(u.uTurning, 0);
      put(u.uPlace, f.camera); gl.uniform1f(u.uDepth, depth);
      beyondOn(mesh); triangles(mesh.tri);
      motif(shape.turns ? 0.5 : 0, NONE);
    }
    /** Every copy, when the share `made` of them is made. Earlier rings stay in front while new tiles move out from under them. */
    function tiles(made, copies = shape.copies) {
      // Where all the copies are alike each has the ink of the one that lies nearest the middle of the print and is the sharpest of them:
      // the tile itself, until a hand has slid that away. Where a coloring tells them apart each is read where it will land, so that it
      // brings its own colours.
      const inkIn = (view) => (frame.hand && f.kappa > 0 ? inkOf(view, copies) : copies.at(0, 1)), own = plain ? I3 : shape.alike?.() ? inkIn(shape.view) : null, then = before && own ? inkIn(before.view) : undefined, planned = shape.copies.count;
      // (how deep they lie is told among those that the opening had planned, as their edges tell it: open-edges.js, depthOf. The others lie behind them all)
      const deep = (i) => (i < planned ? layerOf(i, planned) : OUTERMOST);
      motif(+!!shape.comma);
      // (what has come to rest: before all that is on its way, and behind its own edges. Not where a copy has a print of its own, which lies nowhere else in the picture: a picture of the one tile, and Plain's motif)
      const still = plain || off || frame.cell?.own ? null : shape.landed?.at(made), torn = stand ? (M) => !!shape.landed?.tears?.(product(stand.back, M)) : (_, i) => shape.landed?.worn?.[i] === 2;
      if (still) { restedOn(shape.landed.mesh); lay(shape.landed.mesh, I3, I3, deep(still.count - 0.75), () => skinStart(wear.rule, shape.home), still.indices); }
      gl.bindVertexArray(vao);
      upload(shape.flat, t);
      const resting = !plain || !many || !theme || f.ball ? 0 : made >= 1 ? planned : shape.copies.landed?.(made) ?? 0;
      if (resting) {
        // (all those that rest under Plain together, as the landed ones are above; the ones that the opening had not planned come up)
        const rest = (from, to, gone) => many.draw(f, { flat: shape.flat, copies, landed: shape.landed, stand, from, to, camera: f.camera, depth: deep(to - 0.75), side: shape.side, comma: shape.comma, inks: [theme.front, theme.back], gone });
        rest(0, resting, frame.gone > 0 ? frame.gone : 0);
        if (soon > 0 && copies.count > planned) {
          if (soon < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
          rest(planned, copies.count, soon < 1 ? 1 - soon : frame.gone > 0 ? frame.gone : 0);
          if (soon < 1) gl.disable(gl.BLEND);
        }
        gl.useProgram(p); gl.bindVertexArray(vao);
        // (what the card would tear from wherever it is told, of a tile that reaches so far, comes each by itself)
        if (stand && shape.landed?.tears) for (let i = 0; i < (soon === 1 ? copies.count : resting); i++) { const M = i < resting || i >= planned ? copies.at(i, 1) : null; if (M && torn(M)) lay(shape.flat, M, I3, deep(i), null, undefined, true, true); }
      }
      for (let i = still?.count ?? resting, n = resting ? planned : copies.count; i < n; ++i) {
        const placement = (i < planned ? shape.copies : copies).at(i, made);
        if (late < 1 && i === planned) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(u.uGone, 1 - late); }
        if (!placement) continue;
        // (one that turns over a mirror stands upright first, a sliver along an arc, and in long triangles it went out over that: the near ones, large as they are, are drawn in small ones, open-fine.js)
        const single = torn(placement, i), m = shape.fine && !single && copies.depth(i) < NEAR && Math.abs(det(placement)) < 1 - 1e-6 ? shape.fine : shape.flat;
        upload(m, t);
        // (a copy on its way shows the ink of the place it will land on)
        lay(m, placement, own ?? copies.at(i, 1), deep(i), () => landing(shape, wear.rule, i, copies.at(i, 1)), undefined, single, false, then);
      }
      if (late < 1) { gl.disable(gl.BLEND); gl.uniform1f(u.uGone, 0); }
    }
    // (from: where the way of its places begins, told in its own disc, for a print that is a rule)
    // (single: a copy that the card's numbers would tear, and its places are reckoned here: open-landed.js, TORN. lies: it is at rest, however far. then: the copy whose ink it has in the picture before this one)
    function lay(m, placement, rest, depth, from, count, single = false, lies = false, then = rest) {
      // (read where the place lies in the picture. The sheet's own way there, f.read, begins on the screen: with it the copies under a horn's or a funnel's last picture showed the print a second time, turned)
      const at = product(f.camera, placement), read = plain ? rest : product(shape.view, rest), size = lies ? 1 : Math.abs(det(placement)), turning = f.kappa > 0 && size < 1 - 1e-6;
      if (size < 0.01 && !f.ball) return;          // (seen from the side)
      const back = f.ball ? null : turning ? inv3(at) : undo(at);
      if (u.uTurning) gl.uniform1i(u.uTurning, +turning);
      put(u.uPlace, single ? I3 : at);
      put(u.uSource, f.kappa > 0 ? product(read, back) : read);
      partsFrom(rest, then);
      if (worn) { const { M, at: begins, R } = from(); wear.from(u, { M: back ? product(M, back) : M, at: begins, R, turning }); }
      gl.uniform1f(u.uDepth, depth);
      if (single) gl.bindVertexArray(placed(m, at));
      triangles(m.tri, count);
      if (single) gl.bindVertexArray(vao);
    }
  }
  /** Where a place of the flat picture stands as it was last drawn, css px: of the disc itself, whose radius is one, or of the plane that the tile lies in. null while the figure is still on its way. */
  draw.spot = ([x, y]) => { if (!seat) return null; const q = apply(seat.M, [x, y, 1]); return { x: seat.x + q[0] * seat.unit, y: seat.y - q[1] * seat.unit }; };
  /** The outline of a ball that went in or out while the shutter was open, laid over the picture that has come of that, which has none (frame.outlined). rounds: where it was (open-ball.js, roundsOf);  pen: { w, h, px, theme };  ground: what it is seen on. */
  draw.outline = (rounds, pen, ground) => edges?.swept(pen, rounds, ground);
  /** The seams of the open tile and of the copies beside it, as they were last drawn (open-seams.js); null while the figure is on its way, and of one that does not open. */
  draw.seams = () => (told ? seamsSeen(told, draw.spot) : null);
  /**
   * The first draws that belong to this pass (gl3.js, "what the stage is made of, and when"): 0, with this program, three corners in one place; 1 and 2, of the edges; 3 and 4, of the copies that wear no print;
   * 5 and 6, with this program again, laid over what is there, as the last copies come and a cut opens, and with no colour, as the depth of what comes as one thing is laid.
   */
  draw.first = (wear, n = 0) => {
    if (n === 1 || n === 2) { edges?.first(n === 2); return; }
    if (n === 3 || n === 4) { many?.first(n === 4); return; }
    const seen = n !== 6;
    gl.useProgram(p); wear.look(u); if (u.uScOn) noScrolls(gl, u, unit); gl.bindVertexArray(sheet);
    if (n === 5) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    gl.colorMask(seen, seen, seen, seen); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.colorMask(true, true, true, true);
  };
  return draw;
}
