// A single changing vertex buffer for the live double torus or cylinder.
// Static UVs and indices are uploaded only when switching meshes. Tiles
// use the smaller flat mesh. The original figure pipeline owns the eye,
// exposure and material (gl3.js).
import { axesOf, qconj, qpow, qmul, rollQ, viewOf } from './turn.js';
import { HOME_EYE } from './round-plate.js';
import { I3, inv, mul as product, rot } from './hyp.js';
import { printFrame } from './printed-unfold.js';
import { isDiscShape } from './printed-shapes.js';

const home = viewOf(HOME_EYE.az + 0.16, HOME_EYE.el + 0.31);
// Turn the band so the jet near its seam is visible from the start.
const band = qmul([0, Math.sin(1.15), 0, Math.cos(1.15)], home);

/** How the closed figure stands: as its shape says (start); else facing the home eye a little from the side, turned in the picture by its shape's `stand`. */
const standOf = ({ start, stand = 0 }, disc) => start ?? (disc ? qmul(rollQ(-stand), home) : band);

// It comes to face the eye while it opens, and lies then as its tile will lie in the pattern: turned by f.turn in the picture.
// (His note of Tue 22 Dec 2026, 12:02: "maybe change the orientation so that you need to do less rotation in the end". The open
// tile used to make that turn with all of its copies, on their last way to the pattern.)
function printAxes(f, q) {
  const start = standOf(f, f.disc), facing = qmul(rollQ(-f.turn), q);
  return axesOf(qmul(qpow(qmul(facing, qconj(start)), f.align), start));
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
  const c1 = Math.cos(f.turn), s1 = Math.sin(f.turn);
  M[0] += f.face * f.x * c1; M[4] -= f.face * f.x * s1;
  M[1] += f.face * f.y * s1; M[5] += f.face * f.y * c1;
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
  const { r, u, e } = axesOf(standOf(shape, isDiscShape(shape.id)));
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
uniform mat4 uVP;
uniform mat3 uAxes, uPlace, uSource;
uniform vec4 uFrame;
uniform float uShiftX;
uniform bool uSheet, uCopies;
uniform float uDepth;
out vec3 vN; out vec3 vWorld; out vec4 vCol; out vec2 vT;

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
  if (uSheet) {
    vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.-1.;
    gl_Position = vec4(p,0.,1.);
    vCol = vec4((p - vec2(uShiftX, 0.))/uFrame.xy,0.,1.);
    return;
  }
  vCol = vec4(project(aUV, uSource), 0., 1.);
  if (uCopies) {
    // (in the disc a pixel's ink is read off where the pixel lies, as the whole sheet's is: sampleAt. Mixed from the triangle's
    // corners it was up to 80 px out on a tile with strong Twists, and the pattern's lines were torn along the waists)
    vec2 at = project(aUV, uPlace);
    if (uFrame.z != 0.) vCol.xy = at;
    gl_Position = vec4(at*uFrame.xy + vec2(uShiftX, 0.), uDepth, 1.);
    return;
  }
  vWorld = uAxes*aPos;
  vN = uAxes*aNrm;
  vec4 p = uVP*vec4(vWorld,1.);
  gl_Position = mix(p, vec4(project(aPos.xy, uPlace)*uFrame.xy + vec2(uShiftX, 0.), 0., 1.), uFrame.w);
}`;

export const PRINTED_FRAGMENT = `
uniform vec4 uFrame;
uniform bool uSheet, uCopies;
uniform mat3 uSource;
uniform float uDiscReach;
vec2 sampleAt(vec2 p) {
  if (uFrame.z == 0.) return uSheet ? (vec3(p,1.) * uSource).xy : p;
  if (uSheet || uCopies) {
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
  return vec2(0.5) + vec2(0.47,-0.47)*p;
}`;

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
  // (a mesh of more than 65535 points has indices of 32 bits: handle-sheet.js, indicesOf)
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
  return function draw(frame, c, w, h, common, openW = w) {
    const { shape, t, tile } = frame, copy = tile > 0;
    const f = printFrame(frame, w, h, openW);
    gl.useProgram(p); common(program);
    gl.uniform1i(u.uTorus, unit);
    gl.uniform4f(u.uRoll, 0, 1-f.face, 0, 0);
    gl.uniform4f(u.uFrame, f.x, f.y, +f.disc, f.face);
    if (u.uShiftX) gl.uniform1f(u.uShiftX, f.shiftX);
    if (u.uDiscReach) gl.uniform1f(u.uDiscReach, frame.cell?.reach || 0);
    gl.uniform1i(u.uSheet, +f.full); gl.uniform1i(u.uCopies, +copy);
    put(u.uSource, f.read);
    if (f.full) {
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }
    gl.bindVertexArray(vao);
    if (!copy) {
      upload(shape.mesh.at(t), t);
      const { r, u: up, e } = printAxes(f, c.q);
      put(u.uAxes, [...r,...up,...e]);
      put(u.uPlace, rot(f.turn));
      motion.draw();
      if (t > 0 && t < 1) {
        motion.frame = f;
        return motion;
      }
      return;
    }
    // Earlier rings stay in front while new tiles move out from under them.
    const copies = shape.copies, made = f.disc ? tile/0.8 : tile;
    // Where all the copies are alike each has the ink of the tile itself, which lies nearest the middle of the print and is the
    // sharpest of them. Where a coloring tells them apart each is read where it will land, so that it brings its own colours.
    const own = shape.alike?.() ? copies.at(0, 1) : null;
    function lay(m, placement, rest, depth) {
      const at = product(f.camera, placement), read = product(f.read, rest);
      put(u.uPlace, at);
      put(u.uSource, f.disc ? product(read, inv(at)) : read);
      gl.uniform1f(u.uDepth, depth);
      triangles(m.tri);
    }
    // The pattern itself, behind them all: it comes out from under the last ones to the rim of the disc, where they end.
    const ground = shape.ground?.(made);
    if (ground) { upload(ground, tile); lay(ground, I3, I3, 0.9999); }
    upload(shape.flat, t);
    for (let i = 0; i < copies.count; ++i) {
      const placement = copies.at(i, made);
      if (placement) lay(shape.flat, placement, own ?? copies.at(i, 1), i/copies.count);
    }
  };
}
