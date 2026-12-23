// A single changing vertex buffer for the live double torus or cylinder.
// Static UVs and indices are uploaded only when switching meshes. Tiles
// use the smaller flat mesh. The original figure pipeline owns the eye,
// exposure and material (gl3.js).
import { axesOf, qconj, qpow, qmul, viewOf } from './turn.js';
import { HOME_EYE } from './round-plate.js';
import { I3, inv, mul as product } from './hyp.js';
import { inv3, smooth } from './gl-math.js';
import { printFrame } from './printed-unfold.js';
import { isDiscShape } from './printed-shapes.js';
import { SKIN_GLSL } from './skin-shaders.js';
import { liftOf, skinParts, skinStart } from './skin-print.js';

const home = viewOf(HOME_EYE.az + 0.16, HOME_EYE.el + 0.31);
// Turn the band so the jet near its seam is visible from the start.
const band = qmul([0, Math.sin(1.15), 0, Math.cos(1.15)], home);

function printAxes(f, q) {
  const start = f.start ?? (f.disc ? home : band);
  return axesOf(qmul(qpow(qmul(q, qconj(start)), f.align), start));
}

// The motion pass reads local vertices directly from the colour pass.
// Fold its changing axes and its mix towards the flat sheet into a single
// clip matrix, before the perspective divide, just as in PRINTED_VERTEX.
export function printedHullCamera(f, c, out) {
  const { r, u, e } = printAxes(f, c.q);
  const P = c.VP, M = out.VP, k = 1 - f.face;
  for (let i = 0; i < 3; i++) {
    const v = i === 0 ? r : i === 1 ? u : e;
    for (let j = 0; j < 4; j++) M[4*i+j] = k * (P[j]*v[0] + P[4+j]*v[1] + P[8+j]*v[2]);
    out.r[i] = c.r[0]*v[0] + c.r[1]*v[1] + c.r[2]*v[2];
    out.u[i] = c.u[0]*v[0] + c.u[1]*v[1] + c.u[2]*v[2];
  }
  M[0] += f.face * f.x;
  M[5] += f.face * f.y;
  M[12] = k * P[12] + f.face * f.shiftX;
  M[13] = k * P[13];
  M[14] = k * P[14];
  M[15] = k * P[15] + f.face;
  return out;
}

// The folded double torus and cylinder use a separate colour pass. Put the
// same triangles into the stage's motion and silhouette mesh, once per shape.
// At t=1 the vertex shader's axes are constant and its flat mix is zero.
export function emitPrintedHull(G, shape) {
  const { pos, norm, tri } = shape.mesh.at(1);
  const { r, u, e } = axesOf(shape.start ?? (isDiscShape(shape.id) ? home : band));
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
uniform mat3 uAxes, uPlace, uSource;
uniform vec4 uFrame;
uniform float uShiftX;
uniform bool uSheet, uCopies;
uniform float uDepth;
out vec3 vN; out vec3 vWorld; out vec4 vCol; out vec2 vT;
// The place in the flat picture; and as a vector, for a print that is a rule (skin-shaders.js): once for how it changes from
// pixel to pixel, and once taken inside the triangle, where a pixel on its edge has its middle outside.
out vec2 vPic; out vec3 vPlace; centroid out vec3 vInside;

// Transforms arrive in row-major order. Homogeneous coordinates avoid
// division by 1-r² near the rim of the Poincaré disc.
vec2 project(vec2 p, mat3 M) {
  if (uFrame.z == 0.) return (vec3(p,1.) * M).xy;
  float r = dot(p,p);
  vec3 q = vec3(2.*p,1.+r) * M;
  return q.xy / (q.z + (1.-r));
}
void main() {
  vT = vec2(0., 6.);
  vN = vec3(0.,0.,1.);
  vWorld = vec3(0.);
  vPlace = vInside = vec3(0.,0.,1.);
  if (uSheet) {
    vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.-1.;
    gl_Position = vec4(p,0.,1.);
    vPic = (p - vec2(uShiftX, 0.))/uFrame.xy;
    vCol = vec4(vPic,0.,1.);
    return;
  }
  vCol = vec4(project(aUV, uSource), 0., 1.);
  if (uCopies) {
    vPic = project(aUV, uPlace);
    gl_Position = vec4(vPic*uFrame.xy + vec2(uShiftX, 0.), uDepth, 1.);
    return;
  }
  // (a triangle's inside is a mix of its corners' vectors: a line of the pattern stays straight in it. A mix of their places
  // in the disc would bend it)
  vPic = aUV;
  vPlace = vInside = aPlace;
  vWorld = uAxes*aPos;
  vN = uAxes*aNrm;
  vec4 p = uVP*vec4(vWorld,1.);
  gl_Position = mix(p, vec4(aPos.xy*uFrame.xy + vec2(uShiftX, 0.), 0., 1.), uFrame.w);
}`;

/** The most ends that fade on one figure, for which the card has room; any more stand solid. */
const ENDS = 16;
export const PRINTED_FRAGMENT = `
#define ENDS ${ENDS}
uniform vec4 uFrame;
uniform bool uSheet, uCopies;
uniform mat3 uSource;
uniform float uDiscReach, uLens;
vec2 sampleAt(vec2 p) {
  if (uFrame.z == 0.) return uSheet ? (vec3(p,1.) * uSource).xy : p;
  if (uSheet) {
    float r = dot(p,p);
    if (r > 1.) discard;
    vec3 q = vec3(2.*p,1.+r) * uSource;
    p = q.xy / (q.z + (1.-r));
  }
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
  return vec2(0.5) + vec2(0.47,-0.47)*uLens*p;
}
${SKIN_GLSL}
in vec2 vPic; in vec3 vPlace; centroid in vec3 vInside;
// The page's own figure, painted (skin-sheet.js), has two sides, and the other one has each piece in its other tone, as the pattern has a
// mirror image: 0, all is seen as the pattern is; 2, all as its mirror image; 1 and 3, the front of a triangle so and its back the other way.
uniform int uBehind;
// The page's own figure has ends that run on for ever and fade: a cusp's horn, a corner at infinity (rim.js, openEndsOf; leftAt is this). uEndPart: 0 there is
// none; 1 only what has not begun to fade; 2 only what has, which is drawn after the rest and over it.
uniform int uEnds, uEndPart;
uniform vec4 uEndAt[ENDS], uEndWay[ENDS];
float endLeft(vec3 p) {
  if (uEndPart == 0) return 1.;
  float left = 1.;
  for (int i = 0; i < uEnds; i++) {
    vec3 v = p - uEndAt[i].xyz; float t = dot(v, uEndWay[i].xyz), l = 1./dot(uEndWay[i].xyz, uEndWay[i].xyz);
    if (t > 0. && dot(v, v) - t*t*l < 0.16*l) left = min(left, 1. - smoothstep(uEndAt[i].w, 1., pow(t, uEndWay[i].w)));
  }
  if ((left < 1.) != (uEndPart == 2) || left < 0.004) discard;
  return left;
}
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
// The print as a rule. Once the mesh lies flat, a place is read off where it stands in the picture and not off its corners,
// so the sheet, its copies and the Pattern's own canvas after them show one picture.
vec4 skinTile() {
  skBehind = (uBehind > 1) != ((uBehind & 1) == 1 && !gl_FrontFacing);
  if (uSheet && uSkinK > 0. && dot(vPic, vPic) >= 1.) discard;
  bool flatly = uSheet || uCopies || uFrame.w == 1.;
  vec3 there = flatly || uFrame.w > 0. ? skinAt(vPic) : vPlace;
  vec3 q = skinSheet(flatly ? there : mix(vPlace, there, uFrame.w)), qx = dFdx(q), qy = dFdy(q);
  if (flatly) return skinInk(q, qx, qy);
  smoothStep(qx, qy);
  return skinInk(skinSheet(mix(vInside, there, uFrame.w)), qx, qy);
}
vec4 printTile() { return uSkin > 0 ? skinTile() : texture(uTorus, sampleAt(vCol.rg)); }`;

/** The middle of a flat picture's corners, as a vector. */
function middleOf(kappa, uv) {
  const c = [0, 0, 0];
  for (let i = 0; i < uv.length; i += 2) liftOf(kappa, uv[i], uv[i + 1]).forEach((v, k) => { c[k] += 2 * v / uv.length; });
  return c;
}

export function createPrintPass(gl, program, unit) {
  const { p, u } = program;
  const vao = gl.createVertexArray(), buffers = Array.from({length: 4}, () => gl.createBuffer());
  gl.bindVertexArray(vao);
  for (let i = 0; i < 3; ++i) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 0, 0);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[3]);
  gl.bindVertexArray(null);
  let last = null, time = -1;
  function upload(m, t) {
    if (last !== m) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[2]);
      gl.bufferData(gl.ARRAY_BUFFER, m.uv, gl.STATIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.tri, gl.STATIC_DRAW);
    }
    if (last !== m || time !== t) {
      for (let i = 0; i < 2; ++i) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]);
        // Unused on flat copies. Allocate enough for the enabled attribute.
        gl.bufferData(gl.ARRAY_BUFFER, (i ? m.norm : m.pos) ?? 6*m.uv.length, gl.DYNAMIC_DRAW);
      }
    }
    last = m; time = t;
  }
  const put = (slot, M) => gl.uniformMatrix3fv(slot, false, M);
  // (a mesh of more than 65535 points has indices of 32 bits)
  const triangles = (tri) => gl.drawElements(gl.TRIANGLES, tri.length, tri.BYTES_PER_ELEMENT === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
  // The VAO already has positions and normals at the hull shader's slots.
  // Keep both camera endpoints alive until the segment has been submitted.
  const slot = () => ({ VP: new Float32Array(16), r: new Float32Array(3), u: new Float32Array(3) });
  const motion = {
    frame: null, from: slot(), to: slot(),
    draw() {
      gl.bindVertexArray(vao);
      triangles(last.tri);
    },
  };
  // A mesh dressed for a rule (skin-print.js, skinParts): its triangles by the hexagon they lie in, each part's places told
  // there. Kept while mesh and rule stand. And where the way of each flat copy begins.
  const dressed = { m: null, uv: null, rule: null, parts: [], tri: gl.createBuffer(), places: gl.createBuffer() }, landed = { shape: null, rule: null, starts: [] };
  function dress(m, shape, rule) {
    if (dressed.uv === m.uv && dressed.rule === rule) return;
    const { tri, places, parts } = skinParts(rule, m, shape.home);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, dressed.tri);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tri, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, dressed.places);
    gl.bufferData(gl.ARRAY_BUFFER, places, gl.STATIC_DRAW);
    Object.assign(dressed, { uv: m.uv, rule, parts });
  }
  function drawDressed(m, shape, wear) {
    const wide = m.tri.BYTES_PER_ELEMENT;
    dress(m, shape, wear.rule);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, dressed.tri);
    gl.bindBuffer(gl.ARRAY_BUFFER, dressed.places);
    gl.enableVertexAttribArray(3);
    dressed.parts.forEach(({ first, count, start }, k) => {
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 12 * k * (m.uv.length / 2));
      wear.from(u, start);
      gl.drawElements(gl.TRIANGLES, count, wide === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, first * wide);
    });
    gl.disableVertexAttribArray(3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[3]);
  }
  /** Where the way of the places of copy i begins, told in the flat mesh's own picture: the same for as long as rule and shape stand, wherever the copy is on its way. */
  function landing(shape, rule, i) {
    if (landed.shape !== shape || landed.rule !== rule) Object.assign(landed, { shape, rule, starts: [] });
    return landed.starts[i] ??= skinStart(rule, product(shape.home ?? I3, shape.copies.at(i, 1)), middleOf(rule.kappa, shape.flat.uv));
  }
  // wear, px, near: the rule that the print is, where it is one (skin-shaders.js); the pixels of this picture to a CSS
  // pixel; and how much nearer than at home the eye is, for the most that a line may be wide. behind: how a painted figure's sides are seen (uBehind), where not as it stands
  return function draw(frame, c, w, h, common, openW = w, { wear = null, px = 1, near = 1, behind = null } = {}) {
    const { shape, t, tile } = frame, copy = tile > 0;
    const f = printFrame(frame, w, h, openW);
    gl.useProgram(p); common(program);
    // (the most that a line may be wide is the Pattern's own at the end: there it grows with the zoom, and on a wallpaper
    // shrinks with it too. The flat tile before has the page's plain widths)
    const e = smooth((tile - 0.8)/0.2), most = (near + (1 - near)*f.face)**(1 - e) * (f.disc ? Math.max(1, frame.zoom) : frame.zoom)**e;
    const worn = wear?.on, undo = f.disc ? inv : inv3;
    wear?.look(u, px, most);
    if (u.uBehind) gl.uniform1i(u.uBehind, behind ?? { up: 1, down: 3 }[shape.front] ?? 0);
    gl.uniform1i(u.uTorus, unit);
    gl.uniform4f(u.uRoll, 0, 1-f.face, 0, 0);
    gl.uniform4f(u.uFrame, f.x, f.y, +f.disc, f.face);
    if (u.uShiftX) gl.uniform1f(u.uShiftX, f.shiftX);
    if (u.uDiscReach) gl.uniform1f(u.uDiscReach, frame.cell?.reach || 0);
    if (u.uLens) gl.uniform1f(u.uLens, frame.cell?.lens || 1);
    gl.uniform1i(u.uSheet, +f.full); gl.uniform1i(u.uCopies, +copy);
    put(u.uSource, f.read);
    if (f.full) {
      if (worn) wear.from(u, skinStart(wear.rule, product(shape.home ?? I3, undo(f.camera))));
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }
    gl.bindVertexArray(vao);
    const m = copy ? shape.flat : shape.mesh.at(t);
    upload(m, t);
    if (!copy) {
      const { r, u: up, e } = printAxes(f, c.q);
      put(u.uAxes, [...r,...up,...e]);
      const all = () => { if (worn) drawDressed(m, shape, wear); else motion.draw(); }, ends = t === 1 ? (shape.ends || []).slice(0, ENDS) : [];
      gl.uniform1i(u.uEndPart, ends.length ? 1 : 0);
      if (ends.length) {
        gl.uniform1i(u.uEnds, ends.length);
        gl.uniform4fv(u.uEndAt, ends.flatMap((x) => [...x.at, x.from])); gl.uniform4fv(u.uEndWay, ends.flatMap((x) => [...x.way, 1/x.pow]));
      }
      all();
      if (ends.length) {
        // (over what stands behind, and of each end only what is nearest the eye, as gl3.js, paint, has the bare figure's)
        gl.uniform1i(u.uEndPart, 2);
        gl.depthFunc(gl.LEQUAL);
        gl.colorMask(false, false, false, false); all(); gl.colorMask(true, true, true, true);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); all(); gl.disable(gl.BLEND);
        gl.depthFunc(gl.LESS);
      }
      if (t > 0 && t < 1) {
        motion.frame = f;
        return motion;
      }
      return;
    }
    // Earlier rings stay in front while new tiles move out from under them.
    const copies = shape.copies;
    for (let i = 0; i < copies.count; ++i) {
      const placement = copies.at(i, f.disc ? tile/0.8 : tile);
      if (!placement) continue;
      const place = product(f.camera, placement);
      put(u.uPlace, place);
      put(u.uSource, product(f.read, copies.at(i, 1)));
      // (a copy on its way shows the ink of the place it will land on)
      if (worn) { const { M, at, R } = landing(shape, wear.rule, i); wear.from(u, { M: product(M, undo(place)), at, R }); }
      gl.uniform1f(u.uDepth, i/copies.count);
      gl.drawElements(gl.TRIANGLES, m.tri.length, gl.UNSIGNED_SHORT, 0);
    }
  };
}
