// A single changing vertex buffer for the live double torus or cylinder.
// Static UVs and indices are uploaded only when switching meshes. Tiles
// use the smaller flat mesh. The original figure pipeline owns the eye,
// exposure and material (gl3.js).
import { axesOf, qconj, qpow, qmul, rollQ, viewOf } from './turn.js';
import { HOME_EYE } from './round-plate.js';
import { I3, inv, mul as product, rot } from './hyp.js';
import { inv3, smooth } from './gl-math.js';
import { printFrame } from './printed-unfold.js';
import { isDiscShape } from './printed-shapes.js';
import { chartGeom, viewRadius } from './chart.js';
import { SKIN_GLSL } from './skin-shaders.js';
import { liftOf, skinParts, skinStart } from './skin-print.js';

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
layout(location=3) in vec3 aPlace;
uniform mat4 uVP;
uniform mat3 uAxes, uPlace, uSource, uNearest;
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
  // Where the print is read, a picture of it: where the place lies in it; and where the copy of it does that stands nearest the
  // picture's middle (printed-near.js), which comes as a vector, in the frame of the hexagon it lies in.
  vec3 near = aPlace*uNearest;
  vCol = vec4(project(aUV, uSource), near.xy/(near.z + 1.));
  if (uCopies) {
    // (in the disc a pixel's ink is read off where the pixel lies, as the whole sheet's is: sampleAt. Mixed from the triangle's
    // corners it was up to 80 px out on a tile with strong Twists, and the pattern's lines were torn along the waists)
    vPic = project(aUV, uPlace);
    if (uFrame.z != 0.) vCol.xy = vPic;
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
  gl_Position = mix(p, vec4(project(aPos.xy, uPlace)*uFrame.xy + vec2(uShiftX, 0.), 0., 1.), uFrame.w);
}`;

/** The most ends that fade on one figure, for which the card has room; any more stand solid. */
const ENDS = 16;
export const PRINTED_FRAGMENT = `
#define ENDS ${ENDS}
uniform vec4 uFrame;
uniform bool uSheet, uCopies;
uniform mat3 uSource;
uniform float uDiscReach, uLens, uNear;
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
  return vec2(0.5) + vec2(0.47,-0.47)*uLens*p;
}
${SKIN_GLSL}
in vec2 vPic; in vec3 vPlace; centroid in vec3 vInside;
// The page's own figure, painted (skin-sheet.js), has two sides, and the other one has each piece in its other tone, as the pattern has a
// mirror image: 0, all is seen as the pattern is; 2, all as its mirror image; 1 and 3, the front of a triangle so and its back the other way.
uniform int uBehind;
// Is the open tile seen from within the closed figure? Then its ground is the figure's inside, on the copies too (a flat pillow: unfold-pillow.js).
uniform bool uWithin;
// The page's own figure has ends that run on for ever and fade: a cusp's horn, a corner at infinity, a strip's end, a rosette's rim (rim.js, openEndsOf; leftAt is
// this). uEndPart: 0 there is none; 1 only what has not begun to fade; 2 only what has, which is drawn after the rest and over it.
uniform int uEnds, uEndPart;
uniform vec4 uEndAt[ENDS], uEndWay[ENDS];
float endLeft(vec3 p) {
  if (uEndPart == 0) return 1.;
  float left = 1.;
  for (int i = 0; i < uEnds; i++) {
    vec3 v = p - uEndAt[i].xyz; float t = dot(v, uEndWay[i].xyz), r = length(uEndWay[i].xyz), k = uEndWay[i].w;
    // (k < 0: out every way at once from a point, or from the ring that has the way for its axis; -1/k so far)
    if (k < 0.) {
      float h = r > 0. ? t/r : 0.;
      left = min(left, 1. - smoothstep(uEndAt[i].w, 1., -k*length(vec2(sqrt(max(0., dot(v, v) - h*h)) - r, h))));
    } else if (t > 0. && dot(v, v)*r*r - t*t < 0.16) left = min(left, 1. - smoothstep(uEndAt[i].w, 1., pow(t, k)));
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
float printed = 1.;                     // how much of the pixel the print covers: less where a sheet ends
// The print as a rule. Once the mesh lies flat, a place is read off where it stands in the picture and not off its corners,
// so the sheet, its copies and the Pattern's own canvas after them show one picture.
vec4 skinTile() {
  skBehind = (uBehind > 1) != ((uBehind & 1) == 1 && !gl_FrontFacing);
  bool flatly = uSheet || uCopies || uFrame.w == 1., disc = uSheet && uSkinK > 0.;
  float r = length(vPic), pixel = max(1e-6, length(vec2(dFdx(r), dFdy(r))));
  if (disc && r > 1. + 3.*pixel) discard;
  vec3 there = flatly || uFrame.w > 0. ? skinAt(disc ? vPic*min(1., .9999/max(r, 1e-6)) : vPic) : vPlace;
  vec3 q = skinSheet(flatly ? there : mix(vPlace, there, uFrame.w)), qx = dFdx(q), qy = dFdy(q);
  if (!flatly) { smoothStep(qx, qy); q = skinSheet(mix(vInside, there, uFrame.w)); }
  // (called in this one place: a compiler lays a function out wherever it is called, and this one is most of the program. With two, a card that had not
  // seen the program took 200 ms over its first draw and not 150)
  vec4 c = skinInk(q, qx, qy);
  if (disc) { c = skinRim(c.rgb, r, pixel); printed = c.a; c.a = 1.; }
  return c;
}
// The print as a picture. The closed figure reads the nearest copies (uNear 1), and the tile, once it is flat, itself: a band is as
// wide in the picture as so many pixels at the most, and so not quite as wide in every copy. It goes over from the one to the
// other while it opens, where nobody sees it.
vec4 printTile() {
  if (uSkin > 0) return skinTile();
  vec4 there = texture(uTorus, sampleAt(vCol.rg));
  return uNear > 0. ? mix(there, texture(uTorus, sampleAt(vCol.ba)), uNear) : there;
}`;

/** The middle of a flat picture's corners, as a vector. */
function middleOf(kappa, uv) {
  const c = [0, 0, 0];
  for (let i = 0; i < uv.length; i += 2) liftOf(kappa, uv[i], uv[i + 1]).forEach((v, k) => { c[k] += 2 * v / uv.length; });
  return c;
}

export function createPrintPass(gl, program, unit) {
  const { p, u } = program;
  const buffers = Array.from({length: 4}, () => gl.createBuffer()), blank = gl.createBuffer();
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
  let last = null, time = -1;
  function upload(m, t) {
    // (the same body in another pattern, double-mesh.js: only where each corner is read is another)
    const same = !!m.body && m.body === last?.body && t === 1 && time === 1;
    if (last !== m) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[2]);
      gl.bufferData(gl.ARRAY_BUFFER, m.uv, gl.STATIC_DRAW);
      if (!same) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.tri, gl.STATIC_DRAW);
    }
    if (!same && (last !== m || time !== t)) {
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
    for (const it of made.parts) {
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 12 * it.from);
      tell(it);
      gl.drawElements(gl.TRIANGLES, it.count, wide === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, it.first * wide);
    }
    feed(3, buffers[0]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[3]);
  }
  /** The mesh dressed for a rule, as long as mesh and rule stand. And (landed) where the way of each flat copy begins. */
  const dressed = { uv: null, rule: null, made: null }, landed = { shape: null, rule: null, starts: [] };
  function dress(m, shape, rule) {
    if (dressed.uv !== m.uv || dressed.rule !== rule) Object.assign(dressed, { uv: m.uv, rule, made: skinParts(rule, m, shape.home) });
    return dressed.made;
  }
  /** Where the way of the places of copy i begins, told in the flat mesh's own picture: the same for as long as rule and shape stand, wherever the copy is on its way. */
  function landing(shape, rule, i) {
    if (landed.shape !== shape || landed.rule !== rule) Object.assign(landed, { shape, rule, starts: [] });
    return landed.starts[i] ??= skinStart(rule, product(shape.home ?? I3, shape.copies.at(i, 1)), middleOf(rule.kappa, shape.flat.uv));
  }
  // wear, px, near: the rule that the print is, where it is one (skin-shaders.js); the pixels of this picture to a CSS
  // pixel; and how much nearer than at home the eye is, for the most that a line may be wide. behind: how a painted figure's sides are seen (uBehind), where not as it stands
  function draw(frame, c, w, h, common, openW = w, { wear = null, px = 1, near = 1, behind = null } = {}) {
    const { shape, t, tile } = frame, copy = tile > 0;
    const f = printFrame(frame, w, h, openW);
    gl.useProgram(p); common(program);
    // (the most that a line may be wide is the Pattern's own at the end: there it grows with the zoom, and on a wallpaper
    // shrinks with it too. The flat tile before has the page's plain widths)
    const e = smooth((tile - 0.8)/0.2), most = (near + (1 - near)*f.face)**(1 - e) * (f.disc ? Math.max(1, frame.zoom) : frame.zoom)**e;
    const worn = wear?.on, undo = f.disc ? inv : inv3;
    wear?.look(u, px, most);
    if (u.uWithin) gl.uniform1i(u.uWithin, +!!shape.within);
    if (u.uBehind) gl.uniform1i(u.uBehind, behind ?? { up: 1, down: 3 }[shape.front] ?? 0);
    gl.uniform1i(u.uTorus, unit);
    gl.uniform4f(u.uRoll, 0, 1-f.face, 0, 0);
    gl.uniform4f(u.uFrame, f.x, f.y, +f.disc, f.face);
    if (u.uShiftX) gl.uniform1f(u.uShiftX, f.shiftX);
    if (u.uDiscReach) gl.uniform1f(u.uDiscReach, frame.cell?.reach || 0);
    if (u.uLens) gl.uniform1f(u.uLens, frame.cell?.lens || 1);
    gl.uniform1i(u.uSheet, +f.full); gl.uniform1i(u.uCopies, +copy);
    if (u.uEndPart) gl.uniform1i(u.uEndPart, 0);
    put(u.uSource, f.read);
    if (f.full) {
      if (worn) {
        wear.from(u, skinStart(wear.rule, product(shape.home ?? I3, undo(f.camera))));
        if (f.disc) wear.rim(u, viewRadius(chartGeom('disc', w, h, 0, frame.zoom, openW)), px, e);
      }
      gl.bindVertexArray(sheet);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }
    gl.bindVertexArray(vao);
    if (!copy) {
      const m = shape.mesh.at(t);
      upload(m, t);
      const { r, u: up, e } = printAxes(f, c.q);
      put(u.uAxes, [...r,...up,...e]);
      put(u.uPlace, rot(f.turn));
      const ends = t === 1 ? (shape.ends || []).slice(0, ENDS) : [];
      const all = () => {
        if (worn) drawParts(dress(m, shape, wear.rule), ({ start }) => wear.from(u, start));
        else if (frame.near) {
          gl.uniform1f(u.uNear, smooth((t - 0.35)/0.4));
          drawParts(frame.near, ({ at }) => put(u.uNearest, product(frame.view, at)));
          gl.uniform1f(u.uNear, 0);
        } else motion.draw();
      };
      if (ends.length) {
        gl.uniform1i(u.uEndPart, 1);
        gl.uniform1i(u.uEnds, ends.length);
        gl.uniform4fv(u.uEndAt, ends.flatMap((x) => [...x.at, x.from])); gl.uniform4fv(u.uEndWay, ends.flatMap((x) => [...x.way, x.round ? -1/x.round : 1/x.pow]));
      }
      all();
      if (ends.length) {
        // (over what stands behind, and of each end only what is nearest the eye, as gl3.js, paint, has the bare figure's)
        gl.uniform1i(u.uEndPart, 2);
        gl.depthFunc(gl.LEQUAL);
        gl.colorMask(false, false, false, false); all(); gl.colorMask(true, true, true, true);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); all(); gl.disable(gl.BLEND);
        gl.depthFunc(gl.LESS);
        gl.uniform1i(u.uEndPart, 0);
      }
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
    // (from: where the way of its places begins, told in its own disc, for a print that is a rule)
    function lay(m, placement, rest, depth, from) {
      const at = product(f.camera, placement), read = product(f.read, rest);
      put(u.uPlace, at);
      put(u.uSource, f.disc ? product(read, inv(at)) : read);
      if (worn) { const { M, at: begins, R } = from(); wear.from(u, { M: product(M, undo(at)), at: begins, R }); }
      gl.uniform1f(u.uDepth, depth);
      triangles(m.tri);
    }
    // The pattern itself, behind them all: it comes out from under the last ones to the rim of the disc, where they end.
    const ground = shape.ground?.(made);
    if (ground) { upload(ground, tile); lay(ground, I3, I3, 0.9999, () => skinStart(wear.rule, shape.home)); }
    upload(shape.flat, t);
    for (let i = 0; i < copies.count; ++i) {
      const placement = copies.at(i, made);
      // (a copy on its way shows the ink of the place it will land on)
      if (placement) lay(shape.flat, placement, own ?? copies.at(i, 1), i/copies.count, () => landing(shape, wear.rule, i));
    }
  }
  /** The first draw with this program (gl3.js, "what the stage is made of, and when"): three corners in one place. */
  draw.first = (wear) => { gl.useProgram(p); wear.look(u); gl.bindVertexArray(sheet); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  return draw;
}
