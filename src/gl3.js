// gl3.js — draws a pose of the figure (figure.js) with WebGL2: balls with holes, spikes, open necks; picks; labels.
//
//   const S = createStage3(canvas, labelLayer, { onTap(key | null), onChange(), pacer, loop });
//                             pacer, loop: the page's motion pacer and frame loop (loop.js), both required for a stage
//                             that draws: it asks loop.request('surface') for a turn and draws in S.tick(t, pace)
//   S.setPose(pose, deco)     deco: { color(f) -> [r,g,b], name(f), order(f) (a cone point's, for its mark), port(key) -> { name, color, order } (an end of a handle, a crown, a mirror's corner), selected: Set(keys), cutNo(c) -> text, cutSide(c) -> piece id,
//                                     loop: { piece, a, b, n, total, cap: [x, y, z, angle] | null } | null }   (the arc from a to b in the plane across n; the loop Cut will pinch)
//   S.eye()                   the direction from the figure to the eye
//   S.view                    where the eye is, in the numbers the page's address holds: { az, el, zoom, roll } (read whole, or set whole)
//   S.frame(centre, radius, immediate)   what must stay in view (eased)
//   S.render()                draw now;  S.resetView();  S.ok (false without WebGL2)
//   S.setTorusTile(canvas)    copy the Pattern tile onto the torus now (null for the unpainted surface)
//   S.blurInfo()              what the shutter did at the last frame (blur3.js);  S.setMotion({ rate, shutter })
//
// A ball is one unit sphere mesh, moved and scaled; where an end stands on it the fragments are dropped (a clean
// round hole at every size), and the end's own surface (a spike, a neck: surfaces of revolution about the end's axis)
// is built on the CPU each frame and meets the ball along that hole's rim. Both sides of every surface are shaded:
// the outside teal, the inside sand, as on the Classification page.

import { marked, markPath } from './marks.js';
import { handleSilhouetteError } from './handle-faceting.js';
import { cutBandStats } from './cut-band-jagged.js';
import { createTurner, viewOf, azElRollOf, axesOf, qmul, qconj, qpow, qunit, flingVelocity, SPIN_TAU, SPIN_MIN, SPIN_MAX, SPIN_END, SPIN_TURN, SPIN_CATCH } from './turn.js';
import { createBlur3, createGuard, MOST, momentHullParts, hullSegmentCount, gatherTapCount, BLUR3_PROGRAM_SPECS } from './blur3.js';
import { shaderCompile } from './shader-compile.js';
import { createSurfaceAliasProbe, upperTrack } from './surface-alias.js';
import { perf as defaultPerf } from './perf.js';
import { defineFlag, flag, onFlagsChange } from './flags.js';
import { defineKnob, knob, onKnobsChange } from './knobs.js';
import { HOME_EYE } from './round-plate.js';
import { icosphere, add, scale, dot, cross, norm, mirrorCol, sectorTable, emitCrosscap, emitCrown, emitCornerBeads, emitPlate, emitTube, shadeOf, BELL_IN, CORNER_BEAD, BEAD_SEEN, BALL_FOOT_OVER, ballFootScale } from './gl3-mesh.js';
import { CUSP_FADE, cuspHalf, cuspLeft, cuspTint } from './open-end.js';
import { cornerFeats, cornerSpots, funnelSpots } from './rim.js';
import { emitModel } from './gl3-model.js';
import { createPrintPass, emitPrintedHull, printedHullCamera, PRINTED_VERTEX, PRINTED_FRAGMENT } from './gl3-printed.js';
import { buildCatmull5TapGLSL } from './fluid-shaders-common.js';
import { ROLL_VERTEX, setRollUniforms } from './torus-unfold.js';
import { hiddenBehind } from './vendor/zipper/render3d.js';
import { stampOf, gestureReleaseVelocity, GEST_R, createTwinTracker, twinReleaseVelocities, TWIN_LIFT, TWIN_SLIDES, TWIN_MIX } from './release.js';
import { createWheelKind, wheelZoom } from './wheel-kind.js';
import { createWheelRoute, wheelIsPinch, ctrlHeld, wheelModHeld } from './wheel-route.js';
import { classifyGpu, readGlRenderer, detectGovernorDevice } from './governor.js';
import { GLSL_HEAD, compileProgramWithUniforms, createGlBuffer, createTex2D } from './gl-utils.js';
import { createGpuFenceTracker } from './gpu-monitor.js';
import { openCanvasBounds } from './open-space.js';

defineFlag('gl3.fastSliderMesh', true, {
  desc: 'Use coarse 3D surface tessellation while scrubbing sliders and snap back to full mesh at rest',
});
defineKnob('gl3.meshLod', ['full', 'coarse'], 'full');

export const MAXE = 48;
const VS_BALL = `${GLSL_HEAD}layout(location=0) in vec3 aPos;
uniform mat4 uVP; uniform vec3 uC; uniform float uR; uniform mat3 uF;
out vec3 vDir; out vec3 vWorld;
void main() { vec3 d = uF * aPos; vDir = d; vWorld = uC + uR * d; gl_Position = uVP * vec4(vWorld, 1.0); }`;
const FS_COMMON = `
uniform vec3 uEye; uniform vec3 uFront; uniform vec3 uBack; uniform vec3 uLight;
vec3 shade(vec3 base, vec3 n, vec3 world) {
  vec3 v = normalize(uEye - world);
  float wrap = 0.5 + 0.5 * dot(n, uLight);
  vec3 h = normalize(uLight + v);
  float spec = pow(max(dot(n, h), 0.0), 48.0) * 0.16;
  float rim = smoothstep(0.42, 0.0, abs(dot(n, v)));
  vec3 c = base * (0.60 + 0.46 * wrap) + spec;
  return mix(c, c * 0.70, rim);
}`;
const FS_BALL = `${GLSL_HEAD}in vec3 vDir; in vec3 vWorld; out vec4 o;
uniform int uN; uniform vec4 uDirCos[${MAXE}]; uniform vec4 uRing[${MAXE}];
uniform vec3 uLoopA; uniform vec3 uLoopN; uniform vec2 uLoop; uniform vec4 uCap; uniform vec3 uInk; uniform vec3 uCut;
${FS_COMMON}
void main() {
  vec3 d = normalize(vDir);
  float fw = max(1e-4, length(fwidth(d)) * 1.2);
  vec3 base = gl_FrontFacing ? uFront : uBack;
  bool hole = false;
  for (int i = 0; i < ${MAXE}; i++) {
    if (i >= uN) break;
    vec4 dc = uDirCos[i];
    float c = dot(d, dc.xyz);
    if (c > dc.w) { hole = true; break; }
    float band = uRing[i].w;
    if (band > 0.0) {
      // a band round the end's foot, in the end's colour: from the foot out to band radians beyond it.
      // Smooth the inner edge from the analytic hole rim too so both edges of the band anti-alias cleanly.
      float a = acos(clamp(c, -1.0, 1.0)), a0 = acos(clamp(dc.w, -1.0, 1.0));
      float w = fw / max(0.08, sqrt(max(0.0, 1.0 - c * c)));
      float wi = min(w, band * 0.35);
      float k = smoothstep(a0, a0 + wi, a) * smoothstep(a0 + band + w, a0 + band, a);
      base = mix(base, uRing[i].rgb, k);
    }
  }
  if (hole) discard;
  if (uLoop.x > 0.5 && gl_FrontFacing) {
    // the arc between the two chosen ends, dashed (uLoopN: the plane it lies in; uLoop.y: how long it is)
    float t = 0.022, line = 0.0, loopLine = 0.0;
    float off = asin(clamp(dot(d, uLoopN), -1.0, 1.0)), wo = fwidth(off) * 1.2;
    vec3 p = normalize(d - uLoopN * dot(d, uLoopN));
    float along = acos(clamp(dot(p, uLoopA), -1.0, 1.0));
    if (dot(cross(uLoopA, p), uLoopN) > 0.0 && along < uLoop.y) line = smoothstep(t + wo, t, abs(off)) * step(0.5, fract(along / 0.11));
    // the loop that Cut will pinch: the circle round uCap.xyz at the angle uCap.w from it (0: none to show yet)
    float a = acos(clamp(dot(d, uCap.xyz), -1.0, 1.0)), wa = fwidth(a) * 1.2;
    if (uCap.w > 0.0) {
      vec3 e1 = normalize(cross(uCap.xyz, abs(uCap.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0))), e2 = cross(uCap.xyz, e1);
      float nd = floor(6.2831853 * sin(uCap.w) / 0.11 + 0.5);
      loopLine = smoothstep(t * 0.8 + wa, t * 0.8, abs(a - uCap.w)) * step(0.5, fract(atan(dot(d, e2), dot(d, e1)) * nd / 6.2831853));
    }
    // (the arc between the two chosen in ink; the loop Cut will pinch in the colour of the Cut button)
    base = mix(base, uInk, line * 0.9);
    base = mix(base, uCut, loopLine * 0.95);
  }
  vec3 n = gl_FrontFacing ? d : -d;
  o = vec4(shade(base, n, vWorld), 1.0);
}`;
const VS_PATCH = `${GLSL_HEAD}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec4 aCol; layout(location=3) in vec2 aT;
uniform mat4 uVP;
out vec3 vN; out vec3 vWorld; out vec4 vCol; out vec2 vT;
${ROLL_VERTEX}
void main() {
  vN = aNrm; vWorld = aPos; vCol = aCol; vT = aT;
  if (uTiles.x > 0.0) { vT = vec2(0.0, 6.0); gl_Position = unfoldCopy(vCol.rg); return; }
  if (aT.y > 5.5 && uRoll.z > 0.0) unroll(vCol.rg, vWorld, vN);
  gl_Position = uVP * vec4(vWorld, 1.0);
}`;
// Use the same bounded reconstruction as the flat renderer when a texel
// spans several screen pixels. Keep mip filtering on the receding rim.
const TORUS_FRAGMENT = `
uniform vec4 uTiles;
uniform bool uFluidTile;
vec4 torusInk(vec2 uv) {
  vec4 linearInk = texture(uTorus, uv);
  if (!uFluidTile) return linearInk;
  vec2 res = vec2(textureSize(uTorus, 0));
  vec2 px = uv * res;
  float footprint = max(length(dFdx(px)), length(dFdy(px)));
  if (footprint >= 1.35) return linearInk;
${buildCatmull5TapGLSL({ sample: c => `textureLod(uTorus, ${c}, 0.0)`, sharpExpr: '0.2' })}
  return mix(resCol, linearInk, smoothstep(0.9, 1.35, footprint));
}`;
const patchFragment = printed => `${GLSL_HEAD}in vec3 vN; in vec3 vWorld; in vec4 vCol; in vec2 vT; out vec4 o;
uniform highp sampler2D uTorus;
uniform vec4 uRoll;
${printed ? PRINTED_FRAGMENT : TORUS_FRAGMENT}
${FS_COMMON}
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 base = gl_FrontFacing ? uFront : uBack;
  // vT.x: 0 at the tip of a spike or the rim of a neck, 1 at the foot; vT.y: 0 a spike, 1 a neck, 2 faded open rim, 3 solid colour,
  // 4 the surface itself where an end of it runs on for ever and fades (vT.x: how much of it is left; a solid colour's is vCol.a),
  // 5 the same of a crown's cup, whose edge is told as a neck's rim is (vCol.a: how much of it is left),
  // 6 the torus (vCol.rg: where on the tile, from its upper left corner),
  // 7 an open cusp horn (vT.x: feature colour mix, vCol.a: how much of it is left)
  float w = fwidth(vT.x) * 1.2;
  if (vT.y < 0.5) base = mix(base, vCol.rgb, smoothstep(0.36 + w, 0.24, vT.x) * vCol.a);
  else if (vT.y > 6.5) { vec3 tinted = mix(base, vCol.rgb, vT.x * (gl_FrontFacing ? 1.0 : 0.3)); o = vec4(shade(tinted, n, vWorld) * vCol.a, vCol.a); return; }
  else if (vT.y > 5.5) {
    vec4 tile = ${printed ? 'texture(uTorus, sampleAt(vCol.rg))' : 'torusInk(vCol.rg)'};
    bool front = ${printed ? '(uCopies || uSheet) ? uFrame.z < 0.5 : (uFrame.z > 0.5 ? !gl_FrontFacing : gl_FrontFacing)' : 'uTiles.x > 0.0 || gl_FrontFacing'};
    base = mix(front ? uFront : uBack, tile.rgb, tile.a);
    if (dot(n, uEye - vWorld) < 0.0) n = -n;
    // Keep some of the print's original light even on the inner wall. An empty tile has the figure's full shading.
    vec3 lit = mix(shade(base, n, vWorld), base, 0.25 * tile.a);
    // A grazing reflection keeps black ink distinct from the dark page.
    float edge = pow(1.0 - clamp(dot(n, normalize(uEye - vWorld)), 0.0, 1.0), 2.5);
    float dark = 1.0 - smoothstep(0.07, 0.45, max(base.r, max(base.g, base.b)));
    lit += vec3(0.65, 0.83, 1.0) * tile.a * dark * (0.055 * max(dot(n, uLight), 0.0) + 0.21 * edge);
    o = vec4(mix(lit, base, 1.0 - uRoll.y), 1.0);
    return;
  }
  else if (vT.y > 4.5) { o = vec4(shade(mix(base, vCol.rgb, smoothstep(0.17 + w, 0.17, vT.x) * (gl_FrontFacing ? 1.0 : 0.55)), n, vWorld) * vCol.a, vCol.a); return; }
  else if (vT.y > 3.5) { o = vec4(shade(base, n, vWorld) * vT.x, vT.x); return; }
  else if (vT.y > 2.5) { base = vCol.rgb; n = normalize(vN); if (dot(n, normalize(uEye - vWorld)) < 0.0) n = -n; o = vec4(shade(base, n, vWorld) * vCol.a, vCol.a); return; }      // a pane of glass or solid rim/seam: its own colour, lit from whichever side it is seen
  else if (vT.y > 1.5) {
    float fade = smoothstep(0.34, 0.0, vT.x) * vCol.a;
    vec3 lit = shade(base, n, vWorld);
    o = vec4(mix(lit, vCol.rgb, fade * 0.72), 1.0);
    return;
  }
  else base = mix(base, vCol.rgb, min(1.0, smoothstep(0.17 + w, 0.17, vT.x) * (gl_FrontFacing ? 1.0 : 0.55) * vCol.a));      // (a bell's vCol.a is above 1: gl3-mesh.js, BELL_IN)
  o = vec4(shade(base, n, vWorld), 1.0);
}`;
const VS_BEAD = `${GLSL_HEAD}layout(location=0) in vec3 aPos;
uniform mat4 uVP; uniform vec3 uC; uniform float uR;
out vec3 vDir; out vec3 vWorld;
void main() { vDir = aPos; vWorld = uC + uR * aPos; gl_Position = uVP * vec4(vWorld, 1.0); }`;
const FS_BEAD = `${GLSL_HEAD}in vec3 vDir; in vec3 vWorld; out vec4 o; uniform vec3 uCol;
${FS_COMMON}
void main() { o = vec4(shade(uCol, normalize(vDir), vWorld), 1.0); }`;

/** How long a handle's cuffs take to come or go, ms (createStage3, S.setCuff). */
const CUFF_MS = 360;
/** The marks' smear (createStage3, placeLabels): the shortest way that is smeared, css px; a mark's own size along
 * its way; and the faintest a smeared mark is drawn (it is not let vanish on the fastest turn). */
const MARK_SMEAR_MIN = 1.5, MARK_SIZE = 13, MARK_FAINTEST = 0.16;
/** A mark's radius in its box (of 18 to MARK_SIZE px). Of marks of 16 px in the ink's full strength he said, Thu 3 Dec 2026:
 *  "crystallographic generator symbols right now are too prominent, maybe make them a little smaller or faded". They have
 *  been of 13 px since, in a gray of half strength, and since Sat 12 Dec in their features' colours (page.css, .fig-mark),
 *  which stand out from the ground about as much as that gray did: 2.3 to 7.8 to 1 by day, where it had 3.3, and 2.4 to
 *  8.3 by night, where it had 4.7 (the first eight colours; a ninth feature's, an indigo, has 1.5 by night). */
const MARK_R = 6;
/** A mark or a name whose place is so near the edge of the picture that the edge would cut it off stands further in, by
 *  so many css px at the most (at the phone's size the name past the upper end of ∗∞∞∞∞∞∞ was cut off by the top of its
 *  box). One whose place is further out than that goes out with it, as ever. */
const MARK_NUDGE = 14;
/** How far that is: for a place `x` of a thing `half` to either side of it, in a picture `size` wide. */
export const nudgeIn = (x, half, size) => Math.max(-MARK_NUDGE, Math.min(MARK_NUDGE, x < half + 1 ? half + 1 - x : x > size - half - 1 ? size - half - 1 - x : 0));

export function computeMeshSanity(verts, vertCount, idx, idxCount, pose = null) {
  let nonFiniteVerts = 0;
  let zeroAreaTris = 0;
  let maxCuffGap = 0;
  const vCount = Math.max(0, Math.min(vertCount | 0, verts ? Math.floor(verts.length / 12) : 0));
  for (let i = 0; i < vCount; i++) {
    const o = i * 12;
    if (
      !Number.isFinite(verts[o]) || !Number.isFinite(verts[o + 1]) || !Number.isFinite(verts[o + 2])
      || !Number.isFinite(verts[o + 3]) || !Number.isFinite(verts[o + 4]) || !Number.isFinite(verts[o + 5])
    ) {
      nonFiniteVerts++;
    }
  }
  const iCount = Math.max(0, Math.min(idxCount | 0, idx ? idx.length : 0));
  for (let i = 0; i + 2 < iCount; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    if (a >= vCount || b >= vCount || c >= vCount) {
      zeroAreaTris++;
      continue;
    }
    const oa = a * 12, ob = b * 12, oc = c * 12;
    const ux = verts[ob] - verts[oa], uy = verts[ob + 1] - verts[oa + 1], uz = verts[ob + 2] - verts[oa + 2];
    const vx = verts[oc] - verts[oa], vy = verts[oc + 1] - verts[oa + 1], vz = verts[oc + 2] - verts[oa + 2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const area2 = cx * cx + cy * cy + cz * cz;
    if (!Number.isFinite(area2) || area2 <= 1e-18) zeroAreaTris++;
  }
  if (pose && typeof pose === 'object') {
    const tubes = Array.isArray(pose.tubes) ? pose.tubes : [];
    for (let ti = 0; ti < tubes.length; ti++) {
      const t = tubes[ti];
      if (!t || !Array.isArray(t.path) || t.path.length < 2) continue;
      const p0 = t.path[0], p1 = t.path[t.path.length - 1];
      if (t.a && Array.isArray(t.a.rimC) && p0) {
        const d = Math.hypot(p0[0] - t.a.rimC[0], p0[1] - t.a.rimC[1], p0[2] - t.a.rimC[2]);
        if (Number.isFinite(d) && d > maxCuffGap) maxCuffGap = d;
      }
      if (t.b && Array.isArray(t.b.rimC) && p1) {
        const d = Math.hypot(p1[0] - t.b.rimC[0], p1[1] - t.b.rimC[1], p1[2] - t.b.rimC[2]);
        if (Number.isFinite(d) && d > maxCuffGap) maxCuffGap = d;
      }
      if (t.a && Number.isFinite(t.a.rimR) && Number.isFinite(t.rho)) {
        const dr = Math.abs(t.a.rimR - t.rho);
        if (dr > maxCuffGap) maxCuffGap = dr;
      }
      if (t.b && Number.isFinite(t.b.rimR) && Number.isFinite(t.rho)) {
        const dr = Math.abs(t.b.rimR - t.rho);
        if (dr > maxCuffGap) maxCuffGap = dr;
      }
    }
    const pieces = Array.isArray(pose.pieces) ? pose.pieces : [];
    for (let pi0 = 0; pi0 < pieces.length; pi0++) {
      const p = pieces[pi0];
      if (!p || !Array.isArray(p.c) || !Array.isArray(p.ends)) continue;
      for (let ei = 0; ei < p.ends.length; ei++) {
        const e = p.ends[ei];
        if (!e || !Array.isArray(e.dir) || !Array.isArray(e.rimC) || !Number.isFinite(e.rimH)) continue;
        const ex = p.c[0] + e.dir[0] * e.rimH;
        const ey = p.c[1] + e.dir[1] * e.rimH;
        const ez = p.c[2] + e.dir[2] * e.rimH;
        const d = Math.hypot(ex - e.rimC[0], ey - e.rimC[1], ez - e.rimC[2]);
        if (Number.isFinite(d) && d > maxCuffGap) maxCuffGap = d;
      }
    }
  }
  return {
    nonFiniteVerts,
    zeroAreaTris,
    maxCuffGap: Math.round(maxCuffGap * 10000) / 10000,
  };
}

/**
 * Does a part of the figure stand between the eye (ex, ey, ez) and the point (px, py, pz)? A ball of another piece;
 * the point's own piece's ball, when the point is on the far side of it (on the near side a neck's label may stand
 * inside the ball's sphere, where the neck has opened it); or a handle's tube, taken as thick as its waist all
 * along. self: the id of the point's piece (-1: none); selfTube: the index of a tube that does not count.
 */
export function labelCovered(ex, ey, ez, px, py, pz, pieces, tubes, self = -1, selfTube = -1) {
  const vx = px - ex, vy = py - ey, vz = pz - ez, far = Math.hypot(vx, vy, vz);
  if (!(far > 1e-9)) return false;
  const dx = vx / far, dy = vy / far, dz = vz / far, reach = far - 0.05;
  for (let i = 0; i < (pieces ? pieces.length : 0); i++) {
    const q = pieces[i];
    if (q.shape && q.shape !== 'ball') continue;
    const ocx = ex - q.c[0], ocy = ey - q.c[1], ocz = ez - q.c[2];
    // (its own ball: only a point on the half of the ball turned from the eye)
    if (q.id === self && (px - q.c[0]) * ocx + (py - q.c[1]) * ocy + (pz - q.c[2]) * ocz >= 0) continue;
    const b = ocx * dx + ocy * dy + ocz * dz;
    const disc = b * b - (ocx * ocx + ocy * ocy + ocz * ocz - q.R * q.R);
    if (disc > 0) {
      const hit = -b - Math.sqrt(disc);
      if (hit > 0 && hit < reach) return true;
    }
  }
  for (let ti = 0; ti < (tubes ? tubes.length : 0); ti++) {
    const t = tubes[ti], path = t && t.path;
    if (ti === selfTube || !path || path.length < 2 || !(t.rho > 0)) continue;
    const r2 = (0.9 * t.rho) ** 2;
    for (let k = 0; k + 1 < path.length; k++) {
      // the nearest that the line of sight, as far as `reach`, comes to this piece of the tube's middle line
      const a = path[k], c = path[k + 1], ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
      const wx = ex - a[0], wy = ey - a[1], wz = ez - a[2];
      const uu = ux * ux + uy * uy + uz * uz, ud = ux * dx + uy * dy + uz * dz, uw = ux * wx + uy * wy + uz * wz, dw = dx * wx + dy * wy + dz * wz;
      const den = uu - ud * ud;
      let s = den > 1e-12 ? (ud * uw - uu * dw) / den : 0;
      s = s < 0 ? 0 : s > reach ? reach : s;
      let tt = uu > 1e-12 ? (uw + s * ud) / uu : 0;
      tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
      // (the line's nearest point to that point of the piece, once more: the first was for the whole line)
      s = (a[0] + tt * ux - ex) * dx + (a[1] + tt * uy - ey) * dy + (a[2] + tt * uz - ez) * dz;
      s = s < 0 ? 0 : s > reach ? reach : s;
      const gx = ex + s * dx - a[0] - tt * ux, gy = ey + s * dy - a[1] - tt * uy, gz = ez + s * dz - a[2] - tt * uz;
      if (gx * gx + gy * gy + gz * gz < r2) return true;
    }
  }
  return false;
}

/**
 * Pure feature picker for 3D Surface stage: tests handle tubes, interior/ball spikes, crosscaps, necks/mirrors/crowns,
 * and visible feature label boxes with silhouette-aware back-limb tolerance and transitive front/proximity ranking.
 */
export function pickFeature(x, y, { pose, cam, rectW, rectH, fov = 0.5, tubeLines = [], project, labelBoxes = [], touch = false } = {}) {
  if (!pose || !cam || typeof project !== 'function') return null;
  const spikeR = touch ? 24 : 18;
  const crossMin = touch ? 24 : 18, crossPad = touch ? 10 : 7;
  const neckMin = touch ? 22 : 16, neckPad = touch ? 10 : 7;
  const tubeMin = touch ? 16 : 12, tubePad = touch ? 6 : 4;
  const labelPad = touch ? 10 : 6;
  const corePx = touch ? 8 : 6, labelCorePx = touch ? 4 : 2;
  const shift = cam.shiftX || 0, aspect = rectW / Math.max(1, rectH);
  const nx = (x / Math.max(1, rectW)) * 2 - 1 - shift, ny = 1 - (y / Math.max(1, rectH)) * 2, tanH = Math.tan(fov / 2);
  const dir = norm(add(add(cam.f, scale(cam.r, nx * tanH * aspect)), scale(cam.u, ny * tanH)));
  const hidden = (p, self) => {
    const tp = dot([p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]], dir);
    for (const q of pose.pieces) {
      if (q.id === self || (q.shape && q.shape !== 'ball')) continue;
      const oc = [cam.eye[0] - q.c[0], cam.eye[1] - q.c[1], cam.eye[2] - q.c[2]], b = dot(oc, dir), c2 = dot(oc, oc) - q.R * q.R, disc = b * b - c2;
      if (disc > 0 && -b - Math.sqrt(disc) < tp - 0.05 && -b - Math.sqrt(disc) > 0) return true;
    }
    return false;
  };
  const selfOccluded = (at, p, shrink = 0.90) => {
    if (!p || (p.shape && p.shape !== 'ball')) return false;
    const vx = at[0] - cam.eye[0], vy = at[1] - cam.eye[1], vz = at[2] - cam.eye[2];
    const far = Math.hypot(vx, vy, vz);
    if (!(far > 1e-9)) return false;
    const ux = vx / far, uy = vy / far, uz = vz / far;
    const ocx = cam.eye[0] - p.c[0], ocy = cam.eye[1] - p.c[1], ocz = cam.eye[2] - p.c[2];
    const b = ocx * ux + ocy * uy + ocz * uz;
    const r = p.R * shrink;
    const disc = b * b - (ocx * ocx + ocy * ocy + ocz * ocz - r * r);
    if (disc <= 0) return false;
    const hit = -b - Math.sqrt(disc);
    return hit > 0 && hit < far - 0.02;
  };
  const seg = (a, b) => { const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / l2)); return Math.hypot(x - a.x - t * vx, y - a.y - t * vy); };
  const turns = (a, b) => (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x), inFace = (a, b, c) => { const p = turns(a, b), q = turns(b, c), r = turns(c, a); return (p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0); };
  let best = null;
  const offer = (key, end, depth, dist, tier) => {
    if (!end) return;
    if (!best) { best = { key, end, depth, dist, tier }; return; }
    if (tier !== best.tier) { if (tier < best.tier) best = { key, end, depth, dist, tier }; return; }
    if (tier <= 1) {
      if (depth < best.depth - 1e-6 || (Math.abs(depth - best.depth) <= 1e-6 && dist < best.dist)) best = { key, end, depth, dist, tier };
    } else if (dist < best.dist - 1e-6 || (Math.abs(dist - best.dist) <= 1e-6 && depth < best.depth)) {
      best = { key, end, depth, dist, tier };
    }
  };
  // an end of a handle: by its half of the tube
  for (const tl of tubeLines || []) {
    const end = pose.byId && pose.byId[tl.piece] && pose.byId[tl.piece].ends.find((q) => q.key === tl.key);
    if (!end) continue;
    for (const q of tl.line) {
      const a = project(q), b = project(add(q, scale(cam.r, tl.rho)));
      if (!a || !b) continue;
      const coreR = Math.hypot(b.x - a.x, b.y - a.y), rawD = Math.hypot(x - a.x, y - a.y);
      if (rawD > Math.max(tubeMin, coreR + tubePad) || hidden(q, -1)) continue;
      const dist = Math.max(0, rawD - coreR);
      offer(tl.key, end, a.w, dist, dist <= corePx ? 0 : 2);
    }
  }
  for (const p of pose.pieces) {
    const pieceCones = p.shape === 'plate' && p.plate ? p.plate.interiorCones : p.shape === 'tube' && p.tube ? p.tube.cones : null;
    if (pieceCones) {
      for (const ic of pieceCones || []) {
        const a = project(add(p.c, ic.base)), b = project(add(p.c, ic.tip));
        if (!a || !b) continue;
        const rawD = seg(a, b);
        if (rawD <= spikeR) offer(ic.key, { key: ic.key, f: ic.f, kind: 'spike' }, b.w, rawD, rawD <= corePx ? 0 : 2);
      }
      // (an open funnel of a tube or a plate: anywhere on it as the eye sees it, which is on a face between two of its
      // rings, or beside one by a finger's slack. Where two bells lie one behind the other, the one in front)
      let near = null;
      for (const f of funnelSpots(p)) {
        const ax = f.axis || cam.f, e = norm(cross(ax, Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), s = cross(ax, e);
        const ways = f.side ? [scale(f.side, -1), f.side] : Array.from({ length: 17 }, (_, j) => add(scale(e, Math.cos((j * Math.PI) / 8)), scale(s, Math.sin((j * Math.PI) / 8))));
        const rows = f.rings.map((q) => ways.map((d) => project(add(q.at, scale(d, q.wide)))));
        for (let i = 1; i < rows.length; i++) for (let j = 1; j < ways.length; j++) {
          const q = [rows[i - 1][j - 1], rows[i - 1][j], rows[i][j], rows[i][j - 1]];
          if (!q.every(Boolean)) continue;
          const dist = inFace(q[0], q[1], q[2]) || inFace(q[0], q[2], q[3]) ? 0 : Math.min(...q.map((g, k) => seg(g, q[(k + 1) % 4]))), w = (q[0].w + q[1].w + q[2].w + q[3].w) / 4;
          if (!near || dist < near.dist || (dist === near.dist && w < near.w)) near = { f, dist, w };
        }
      }
      if (near && near.dist <= neckPad) offer(near.f.key, near.f.end, near.w, near.dist, near.dist <= corePx ? 0 : 2);
      continue;
    }
    const toEye = norm([cam.eye[0] - p.c[0], cam.eye[1] - p.c[1], cam.eye[2] - p.c[2]]);
    for (const e of p.ends) {
      let dist, depth, at;
      if (e.kind === 'port') continue;
      if (e.kind === 'spike') {
        const a = project(add(p.c, scale(e.dir, p.R * 0.96))), b = project(e.tip);
        if (!a || !b) continue;
        const rawD = seg(a, b);
        if (rawD > spikeR) continue;
        dist = rawD; depth = b.w; at = e.tip;
      } else if (e.kind === 'cross') {
        const mid = e.rimC || e.top, wide = e.rc || e.rimR;
        const a = project(mid), b = project(add(mid, scale(cam.r, wide)));
        if (!a || !b) continue;
        const coreR = Math.hypot(b.x - a.x, b.y - a.y), rawD = Math.hypot(x - a.x, y - a.y);
        if (rawD > Math.max(crossMin, coreR + crossPad)) continue;
        dist = Math.max(0, rawD - coreR); depth = a.w; at = mid;
      } else {
        // (an open funnel is tapped on its bell: round the middle of it, as wide as its lip)
        const bell = e.flare && e.bell ? e.bell : null, mid = bell ? add(e.rimC, scale(e.dir, 0.6 * bell.len * e.rimR)) : e.rimC, wide = bell ? bell.wide * e.rimR : e.rimR;
        const a = project(mid), b = project(add(mid, scale(cam.r, wide)));
        if (!a || !b) continue;
        const coreR = Math.hypot(b.x - a.x, b.y - a.y), rawD = Math.hypot(x - a.x, y - a.y);
        if (rawD > Math.max(neckMin, coreR + neckPad)) continue;
        dist = Math.max(0, rawD - coreR); depth = a.w; at = mid;
      }
      if (hidden(at, p.id)) continue;
      // An end pointing slightly around the back limb stays selectable as long as its tip/feature still peeks past the
      // ball's silhouette (selfOccluded = false) or sits within the extended back-facing angular band.
      const facing = dot(e.dir, toEye);
      const selfOcc = selfOccluded(at, p, 0.90);
      const backLim = e.kind === 'spike' ? -0.60 : -0.55;
      if (facing < backLim && selfOcc) continue;
      offer(e.key, e, depth, dist, (dist <= corePx ? 0 : 2) + (selfOcc ? 1 : 0));
    }
  }
  // Visible feature name labels: tapping/clicking directly on a label (e.g. P6, Q4, R2) selects that feature while
  // keeping .labels pointer-events:none so dragging starting on a label still rotates the 3D surface.
  for (const lb of labelBoxes || []) {
    if (!lb || !lb.end) continue;
    const rx = x < lb.left ? lb.left - x : x > lb.right ? x - lb.right : 0;
    const ry = y < lb.top ? lb.top - y : y > lb.bottom ? y - lb.bottom : 0;
    const dist = Math.hypot(rx, ry);
    if (dist > labelPad) continue;
    offer(lb.key, lb.end, Number.isFinite(lb.depth) ? lb.depth : 1e6, dist, (dist <= labelCorePx ? 0 : 2) + (lb.away ? 1 : 0));
  }
  return best ? best.end : null;
}

/** The stage's view at home (its first view, S.resetView, the 0 and Home keys): round-plate.js's eye, at zoom 1. */
export const EYE0 = { az: HOME_EYE.az, el: HOME_EYE.el, zoom: 1 };

// The shutter uses units 0 and 1. Keep the print on its own unit for every moment, including the sharp
// frame. A transparent texel leaves the torus plain and the patch sampler complete on all other figures.
const TORUS_UNIT = 2;
const fluidTile = source => !!source?.classList?.contains('fluid-gl');

export function createTorusTile(gl, changed) {
  let source = null, tex = null, w = 0, h = 0;
  function upload() {
    const width = source ? source.width : 1, height = source ? source.height : 1;
    gl.activeTexture(gl.TEXTURE0 + TORUS_UNIT);
    try {
      if (!tex || !source || w !== width || h !== height) {
        if (tex) gl.deleteTexture(tex);
        w = width; h = height;
        tex = createTex2D(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT, gl.LINEAR);
        // Enable anisotropic filtering for every curved-surface texture (not just fluid tiles) so handles viewed
        // at grazing angles stay sharp (n-1220-112257, n-1219-151116, n-1220-114849).
        const ext = gl.getExtension?.('EXT_texture_filter_anisotropic');
        if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      } else gl.bindTexture(gl.TEXTURE_2D, tex);
      if (source && tex) {
        // The first row is y = 0. The same canvas can carry a fresh picture every frame.
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    } finally { gl.activeTexture(gl.TEXTURE0); }
  }
  gl.canvas.addEventListener('webglcontextlost', () => { tex = null; });
  gl.canvas.addEventListener('webglcontextrestored', () => { upload(); if (source) changed(); });
  upload();
  return (canvas) => {
    const next = canvas && canvas.width && canvas.height ? canvas : null;
    if (!next && !source) return;
    source = next;
    if (gl.isContextLost()) return;
    upload();
    changed();
  };
}

export function createStage3(canvas, labelLayer, { onTap = () => {}, onChange = () => {}, onFrame = null, onIdle = null, onStill = null, pacer = null, loop = null, perf: perfHooks = defaultPerf, isWheelZoomKey = () => false, sideKeysShift = () => false, asyncCompile = false, onShadersReady = null } = {}) {
  const isDomCanvas = typeof HTMLCanvasElement !== 'undefined' && canvas instanceof HTMLCanvasElement;
  let gl = null, glInited = false, glFailed = false, glResourcesInited = false, stage3GpuClass = 'desktop_high';
  let initialOk = false;
  if (canvas && typeof canvas.getContext === 'function') {
    gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    glInited = true;
    initialOk = !!gl;
  } else {
    glInited = true;
  }
  const S = { ok: initialOk, gl: gl || null, canvas, pose: null, deco: null, tubeLines: [], theme: { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.80, 0.16] }, times: { meshMs: 0, drawMs: 0, labelMs: 0 } };
  // Where the eye is: any view at all (turn.js), and how near. Until Thu 3 Dec 2026 it was an azimuth and an
  // elevation, the elevation stopped short of each pole (his note that day: "I can't rotate the shape freely, when I
  // scroll vertically it rotates until hitting some kind of wall at which point rotation stops").
  // S.view tells it in the numbers the page's address holds: the eye's azimuth and elevation, the zoom, and how far
  // the picture is turned about the line of sight (`roll`, counter-clockwise; 0 for every view the page could show
  // before). It is read whole and set whole: S.view = { az, el, zoom, roll }.
  const clampZoom = (x) => Math.max(0.45, Math.min(3.5, x));
  const turner = createTurner(viewOf(EYE0.az, EYE0.el));
  // (viewSet: the view was set from outside, not turned by a hand: the next frame is drawn sharp, with no smear from where the eye was)
  // (setting it draws nothing, as before: the page asks for the frame when the rest of what it shows is ready)
  // (a view that is set stands still: a run or a swipe still being played out ends there. stopMotion is given its
  // work where the run and the smoother are, further down; a stage that cannot draw never has any)
  let zoom = EYE0.zoom, told = null, toldQ = null, toldZoom = 0, viewSet = true, stopMotion = () => {};
  // (veiled: Unfold's sheet stands over the figure, which is not seen. The eye goes on as a hand and its run move it,
  // and nothing of the figure is drawn: S.veil, and the frame function below)
  let veiled = false, veiledFrames = 0, aliasEpoch = 0;
  Object.defineProperty(S, 'view', {
    enumerable: true,
    get() {
      if (!told || toldQ !== turner.q || toldZoom !== zoom) { toldQ = turner.q; toldZoom = zoom; told = { ...azElRollOf(toldQ), zoom }; }
      return told;
    },
    set(v) {
      if (!v) return;
      aliasEpoch++;
      const num = (x, d) => (Number.isFinite(x) ? x : d);
      stopMotion();
      turner.set(viewOf(num(v.az, EYE0.az), Math.max(-Math.PI / 2, Math.min(Math.PI / 2, num(v.el, EYE0.el))), num(v.roll, 0)));
      zoom = clampZoom(num(v.zoom, EYE0.zoom)); viewSet = true;
    },
  });
  /** The direction from the figure to the eye. */
  S.eye = () => axesOf(turner.q).e;
  /** The view as it is held: the unit quaternion [x, y, z, w] that takes the world to the eye (turn.js). A copy, for the checks. */
  Object.defineProperty(S, 'q', { enumerable: false, get: () => turner.q.slice() });
  // (with no WebGL, or shaders that will not compile, the page still asks these of the stage)
  S.rect = () => ({ left: 0, top: 0, width: 2, height: 2 }); S.wheeling = () => false; S.invalidateRect = () => {};
  S.blurInfo = () => ({ ok: false, blurActive: false, travel: 0, taps: 0, shutter: 0, draws: 0, smears: 0 }); S.setMotion = () => null;
  S.loopState = () => ({ wantTick: false, dirty: false, animating: false, autonomous: false, smeared: false, grace: false });
  S.tick = () => false;
  S.stop = () => {};
  S.camera = () => null;                // (a stage that cannot draw has no eye to lend: unfoldview.js then looks from its own)
  // (the page hands the stage its colours as it opens. A stage that cannot draw had no setTheme, so in a browser with
  // no WebGL2 the page stopped there and never came up: found on Sat 5 Dec 2026. It keeps the colours and draws nothing)
  let meshDiag = { nonFiniteVerts: 0, zeroAreaTris: 0, maxCuffGap: 0, glErr: 0 };
  S.meshStats = () => ({ ...meshDiag });
  S.handleStats = () => null;
  S.cutBandInfo = () => null;
  S.getGpuMetrics = () => null;
  S.resetGpuMonitor = () => {};
  S.setTheme = (t) => { Object.assign(S.theme, t); };
  S.setTorusTile = () => {};
  // (nor had it cuffs to set: there a press of the scissors threw, before the pattern was drawn anew and the address
  //  written, and so did an address with the scissors on, as the page opened: found on Sat 12 Dec 2026)
  S.setCuff = () => {}; S.cuff = () => ({ at: 0, to: 0, ms: CUFF_MS });
  if (!initialOk) { S.setPose = S.frame = S.render = S.resetView = () => {}; S.pick = () => null; S.warm = () => false; return S; }
  const IDENT3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const DEFAULT_CAP = new Float32Array([0, 0, 1, 0]);
  const STRIDE = 12 * 4;
  let gpuFence = null, gpuFrameSeq = 0, compileJob = null;
  let ball = null, patch = null, bead = null, progsReady = !asyncCompile;
  let ico = null, ballMesh = null, hullMesh = null, beadMesh = null;
  let pvao = null, pvb = null, prevPvb = null, pib = null;
  let pverts = null, prevPverts = null, pidx = null, pn = 0, pi = 0, piSolid = 0;
  let faint = [], faintEnds = [], faintOn = false;
  let uploadTorus = null, pendingTorusSource = undefined;
  let blur = null, aliasProbe = null;
  const compile = (vs, fs) => {
    const { prog, u } = compileProgramWithUniforms(gl, vs, fs, 'gl3');
    return { p: prog, u };
  };
  const NOOP_GPU = () => {};
  const gl3SyncPx = new Uint8Array(4);
  const gl3Finish = () => {
    try {
      if (gl && (!gl.isContextLost || !gl.isContextLost())) {
        if (typeof gl.finish === 'function') gl.finish();
        if (typeof gl.readPixels === 'function') {
          const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
          if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, gl3SyncPx);
          if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
        }
      }
    } catch { /* context lost */ }
  };
  const spanMesh = perfHooks && typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('gl3.mesh') : -1;
  const spanDraw = perfHooks && typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('gl3.draw') : -1;
  const spanBlur = perfHooks && typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('blur') : -1;
  const spanLabels = perfHooks && typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('gl3.labels') : -1;
  const ensureGl = () => {
    if (glInited && !gl) return false;
    if (glFailed) return false;
    if (glResourcesInited) return true;
    if (!glInited) {
      glInited = true;
      gl = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }) : null;
      if (!gl) { S.ok = false; S.gl = null; glFailed = true; return false; }
      S.gl = gl;
    }
    glResourcesInited = true;
    stage3GpuClass = gl ? classifyGpu(readGlRenderer(gl), detectGovernorDevice(typeof window !== 'undefined' ? window : undefined, gl)).gpuClass : 'desktop_high';
    gpuFence = createGpuFenceTracker(gl);
    if (canvas && typeof canvas.addEventListener === 'function') {
      canvas.addEventListener('webglcontextlost', () => {
        if (compileJob) { compileJob.cancel(); compileJob = null; }
        if (gpuFence) gpuFence.onContextLost();
      });
    }
    if (perfHooks && typeof perfHooks.registerGl === 'function') perfHooks.registerGl('gl3', gl);
    ico = icosphere(4);
    const icoHull = icosphere(3), icoSmall = icosphere(2);
    const mkMesh = (m) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      createGlBuffer(gl, gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      createGlBuffer(gl, gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, n: m.idx.length };
    };
    ballMesh = mkMesh(ico); hullMesh = mkMesh(icoHull); beadMesh = mkMesh(icoSmall);
    pvao = gl.createVertexArray(); pvb = gl.createBuffer(); prevPvb = gl.createBuffer(); pib = gl.createBuffer();
    gl.bindVertexArray(pvao); gl.bindBuffer(gl.ARRAY_BUFFER, pvb);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, STRIDE, 40);
    gl.bindBuffer(gl.ARRAY_BUFFER, prevPvb);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 12, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pib); gl.bindVertexArray(null);
    pverts = new Float32Array(12 * 4096); prevPverts = new Float32Array(3 * 4096); pidx = new Uint32Array(6 * 4096);
    uploadTorus = createTorusTile(gl, () => { tileDirty = true; request(); });
    if (pendingTorusSource !== undefined) {
      const src = pendingTorusSource;
      pendingTorusSource = undefined;
      if (src) uploadTorus(src);
    }
    blur = createBlur3(gl, compile, { perf: perfHooks, deferPrograms: asyncCompile });
    aliasProbe = createSurfaceAliasProbe(gl);
    if (!asyncCompile) {
      try {
        ball = compile(VS_BALL, FS_BALL);
        patch = compile(VS_PATCH, patchFragment(false));
        bead = compile(VS_BEAD, FS_BEAD);
        gl.useProgram(ball.p); gl.uniformMatrix3fv(ball.u.uF, false, IDENT3); gl.useProgram(null);
        progsReady = true;
      } catch (e) {
        S.ok = false; S.error = String(e.message || e); glFailed = true;
        return false;
      }
    } else {
      const specs = [
        [VS_BALL, FS_BALL, { label: 'gl3' }],
        [VS_PATCH, patchFragment(false), { label: 'gl3' }],
        [VS_BEAD, FS_BEAD, { label: 'gl3' }],
        ...BLUR3_PROGRAM_SPECS.map(([vs, fs]) => [vs, fs, { label: 'gl3-blur' }]),
      ];
      compileJob = shaderCompile.compileBatchAsync(gl, specs, {
        label: 'Compiling 3D surface shaders',
        priority: 0,
        allowItemError: true,
        isCancelled: () => !gl || (typeof gl.isContextLost === 'function' && gl.isContextLost()),
        onDone(compiled, errors) {
          compileJob = null;
          if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) return;
          if (!compiled[0] || !compiled[1] || !compiled[2] || errors[0] || errors[1] || errors[2]) {
            S.ok = false;
            S.error = String((errors[0] || errors[1] || errors[2] || new Error('gl3 compile failed')).message || 'gl3 compile failed');
            glFailed = true;
            return;
          }
          ball = { p: compiled[0].prog, u: compiled[0].u };
          patch = { p: compiled[1].prog, u: compiled[1].u };
          bead = { p: compiled[2].prog, u: compiled[2].u };
          gl.useProgram(ball.p); gl.uniformMatrix3fv(ball.u.uF, false, IDENT3); gl.useProgram(null);
          const blurCompiled = compiled.slice(3, 7);
          if (blur && blurCompiled.every(Boolean)) {
            blur.attachPrograms(blurCompiled.map((c) => ({ p: c.prog, u: c.u })));
          }
          progsReady = true;
          dirty = true;
          request();
          if (typeof onShadersReady === 'function') onShadersReady();
        },
        onError(err) {
          compileJob = null;
          S.ok = false;
          S.error = String((err && err.message) || err);
          glFailed = true;
        },
        onCancel() {
          compileJob = null;
        },
      });
    }
    return true;
  };
  if (!isDomCanvas) {
    if (!ensureGl()) { S.setPose = S.frame = S.render = S.resetView = () => {}; S.pick = () => null; S.warm = () => false; return S; }
  }
  S.resetGpuMonitor = () => { if (gpuFence) gpuFence.reset(); };
  S.getGpuMetrics = () => {
    if (!gpuFence) return null;
    const fst = gpuFence.stats();
    return {
      source: 'gl3',
      gpuGeneration: fst.generation,
      gpuFrameSeq,
      gpuMs: null, gpuMsP95: null, gpuMsMax: null,
      gpuInFlight: fst.inFlight,
      gpuQueueMs: +fst.queueMs.toFixed(2),
      gpuQueueMsMax: +fst.queueMsMax.toFixed(2),
      lifetimeGpuQueueMsMax: +fst.lifetimeQueueMsMax.toFixed(2),
      gpuFenceSeq: fst.fenceSeq, gpuFencePollSeq: fst.pollSeq, gpuFenceGen: fst.generation,
      gpuOldestFenceSeq: fst.oldestFenceSeq,
      fboPasses: smeared ? Math.max(1, lastK) : 0,
      drawCalls: draws > 0 ? 1 : 0,
      totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0,
      shutTaps: lastTaps || 0,
      renderW: canvas?.width || 0, renderH: canvas?.height || 0,
      timerSupported: false,
    };
  };
  const triPush = (a, b, c) => { if (faintOn) faint.push(a, b, c); else { pidx[pi++] = a; pidx[pi++] = b; pidx[pi++] = c; } };
  let pvbCap = 0, prevPvbCap = 0, pibCap = 0;
  let prevPn = 0, prevPi = 0, prevTopo = 0, topoMatches = false;
  let prevBalls = [], prevBeads = [];
  const room = (nv, ni) => {
    if ((pn + nv) * 12 > pverts.length) { const a = new Float32Array(Math.max(pverts.length * 2, (pn + nv) * 12)); a.set(pverts); pverts = a; }
    if (pi + ni > pidx.length) { const a = new Uint32Array(Math.max(pidx.length * 2, pi + ni)); a.set(pidx); pidx = a; }
  };
  const putRaw = (px, py, pz, nx, ny, nz, r, g, b, a, t, kind) => {
    const o = pn * 12;
    pverts[o] = px; pverts[o + 1] = py; pverts[o + 2] = pz;
    pverts[o + 3] = nx; pverts[o + 4] = ny; pverts[o + 5] = nz;
    pverts[o + 6] = r; pverts[o + 7] = g; pverts[o + 8] = b; pverts[o + 9] = a;
    pverts[o + 10] = t; pverts[o + 11] = kind;
    return pn++;
  };
  const put = (p, n, col, t, kind) => putRaw(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], col[3], t, kind);
  /** A surface of revolution about the axis `a` through c: rings[k] = { A (along the axis), B (from it), nA, nB (normal), t }. */
  function revolve(c, a, rings, col, kind, sectors, flip = false, offA = 0, scaleR = 1, fixedT = -1) {
    const ax = a[0], ay = a[1], az = a[2];
    let e1x, e1y, e1z;
    if (Math.abs(az) < 0.9) { e1x = ay; e1y = -ax; e1z = 0; }
    else { e1x = 0; e1y = az; e1z = -ay; }
    const e1l = Math.hypot(e1x, e1y, e1z) || 1;
    e1x /= e1l; e1y /= e1l; e1z /= e1l;
    const e2x = ay * e1z - az * e1y, e2y = az * e1x - ax * e1z, e2z = ax * e1y - ay * e1x;
    const nr = rings.length;
    const { cs: csTab, sn: snTab } = sectorTable(sectors);
    room(nr * sectors, (nr - 1) * sectors * 6);
    const base = pn;
    const cx = c[0], cy = c[1], cz = c[2], c0 = col[0], c1 = col[1], c2 = col[2], c3 = col[3];
    for (let ri = 0; ri < nr; ri++) {
      const r = rings[ri];
      const rA = offA + scaleR * r.A, rB = scaleR * r.B, nA = r.nA, nB = r.nB, rt = fixedT >= 0 ? fixedT : r.t, ra = r.a !== undefined ? r.a : c3;
      const px0 = cx + ax * rA, py0 = cy + ay * rA, pz0 = cz + az * rA;
      const nx0 = ax * nA, ny0 = ay * nA, nz0 = az * nA;
      for (let j = 0; j < sectors; j++) {
        const cs = csTab[j], sn = snTab[j];
        const ux = e1x * cs + e2x * sn, uy = e1y * cs + e2y * sn, uz = e1z * cs + e2z * sn;
        putRaw(px0 + ux * rB, py0 + uy * rB, pz0 + uz * rB, nx0 + ux * nB, ny0 + uy * nB, nz0 + uz * nB, c0, c1, c2, ra, rt, kind);
      }
    }
    for (let k = 0; k + 1 < nr; k++) for (let j = 0; j < sectors; j++) {
      const p0 = base + k * sectors + j, p1 = base + k * sectors + ((j + 1) % sectors), q0 = p0 + sectors, q1 = p1 + sectors;
      if (flip) { triPush(p0, p1, q0); triPush(p1, q1, q0); }
      else { triPush(p0, q0, p1); triPush(p1, q0, q1); }
    }
  }
  const OVER = BALL_FOOT_OVER; // the ends' surfaces run this far (radians) behind the ball past the hole's rim, so no crack shows
  const mkRings = (n) => Array.from({ length: n }, () => ({ A: 0, B: 0, nA: 0, nB: 0, t: 0, a: 1 }));
  const _hornSolid = mkRings(15), _hornFaint = mkRings(18);
  const _hornSolidCoarse = mkRings(9), _hornFaintCoarse = mkRings(10);
  const _spikeBuf = mkRings(18), _spikeBufCoarse = mkRings(12);
  const _neckBuf = mkRings(20), _neckBufCoarse = mkRings(12);
  const _glassBuf = [{ A: 0, B: 0, nA: 1, nB: 0, t: 0.5 }, { A: 0, B: 1e-4, nA: 1, nB: 0, t: 0.5 }];
  const _col4 = new Float32Array(4);
  const footOver = (coarseMesh) => (coarseMesh ? OVER * 1.75 : OVER);
  /**
   * A cusp's horn: leaves the ball cleanly along its tangent, narrows asymptotically toward an open mouth
   * (open-end.js, cuspHalf: never pinching to a cap), takes its feature's colour, and fades smoothly beyond CUSP_FADE.
   */
  function hornRings(R, th0, h, coarseMesh = false) {
    const mS = coarseMesh ? 7 : 13, mF = coarseMesh ? 9 : 17;
    const solid = coarseMesh ? _hornSolidCoarse : _hornSolid, faint = coarseMesh ? _hornFaintCoarse : _hornFaint;
    const foot = ballFootScale(coarseMesh), over = footOver(coarseMesh), rFoot = R * Math.sin(th0);
    const atS = (s) => {
      const u = Math.max(0, Math.min(1, (0.5 - s) * 2)), sFoot = u * u * (3 - 2 * u);
      const rad = R * (1 + (foot - 1) * sFoot) + h * Math.pow(Math.max(0, s), 1.5);
      const rPerp = (1 + (foot - 1) * sFoot) * rFoot * cuspHalf(s);
      const th = Math.asin(Math.min(0.99, rPerp / rad));
      return { A: rad * Math.cos(th), B: Math.max(1e-4, rad * Math.sin(th)) };
    };
    const fillRing = (rg, s) => {
      const { A, B } = atS(s);
      rg.A = A; rg.B = B; rg.t = cuspTint(s); rg.a = cuspLeft(s);
      if (s <= 0) { rg.nA = Math.cos(th0); rg.nB = Math.sin(th0); return; }
      const ds = 1e-4, p0 = atS(Math.max(0, s - ds)), p1 = atS(Math.min(1, s + ds));
      const dA = p1.A - p0.A, dB = p1.B - p0.B, l = Math.hypot(dA, dB) || 1;
      rg.nA = -dB / l; rg.nB = dA / l;
    };
    for (let i = 0; i <= mF; i++) fillRing(faint[i], 1 - ((1 - CUSP_FADE) * i) / mF);
    for (let i = 0; i <= mS; i++) fillRing(solid[i], CUSP_FADE * (1 - i / mS));
    const thO = th0 + over, rgO = solid[mS + 1];
    rgO.A = R * foot * Math.cos(thO); rgO.B = R * foot * Math.sin(thO); rgO.nA = Math.cos(thO); rgO.nB = Math.sin(thO); rgO.t = 0; rgO.a = 1;
    return { solid, faint };
  }
  function spikeRings(R, th0, h, coarseMesh = false) {
    const m = coarseMesh ? 10 : 16, buf = coarseMesh ? _spikeBufCoarse : _spikeBuf;
    const foot = ballFootScale(coarseMesh), over = footOver(coarseMesh);
    for (let i = 0; i <= m + 1; i++) {
      const t = i <= m ? i / m : 1 + over / th0, tt = Math.min(1, t), th = th0 * t, z = h * Math.pow(1 - tt, 1.5);
      const u = Math.max(0, Math.min(1, (tt - 0.5) * 2)), sFoot = u * u * (3 - 2 * u);
      const rad = R * (1 + (foot - 1) * sFoot) + z;
      const dz = i <= m ? -1.5 * h * Math.sqrt(Math.max(0, 1 - tt)) : 0;
      const dA = dz * Math.cos(th) - rad * Math.sin(th) * th0, dB = dz * Math.sin(th) + rad * Math.cos(th) * th0, l = Math.hypot(dA, dB) || 1;
      const rg = buf[i];
      rg.A = rad * Math.cos(th); rg.B = Math.max(i === 0 ? 1e-4 : 0, rad * Math.sin(th)); rg.nA = dB / l; rg.nB = -dA / l; rg.t = tt; rg.a = 1;
    }
    return buf;
  }
  function neckRings(R, e, coarseMesh = false) {
    // from the ball (a little past the foot's circle, seated behind the icosphere faces) along a smooth profile to the rim
    const thB = e.thB, m = coarseMesh ? 10 : 18, buf = coarseMesh ? _neckBufCoarse : _neckBuf;
    const r0 = R * ballFootScale(coarseMesh), over = footOver(coarseMesh);
    const p0x = r0 * Math.cos(thB), p0y = r0 * Math.sin(thB), p1x = e.rimH, p1y = e.rimR;
    const t0x = Math.sin(thB), t0y = -Math.cos(thB);
    const chx = p1x - p0x, chy = p1y - p0y, L = Math.hypot(chx, chy);
    let t1x = L > 1e-6 ? chx / L : t0x, t1y = L > 1e-6 ? chy / L : t0y;
    t1x = t1x + (1 - t1x) * e.blend; t1y = t1y * (1 - e.blend);
    const l1 = Math.hypot(t1x, t1y) || 1; t1x /= l1; t1y /= l1;
    const rg0 = buf[0];
    rg0.A = r0 * Math.cos(thB + over); rg0.B = r0 * Math.sin(thB + over); rg0.nA = Math.cos(thB + over); rg0.nB = Math.sin(thB + over); rg0.t = 1;
    for (let i = 0; i <= m; i++) {
      const t = i / m, h00 = 2 * t * t * t - 3 * t * t + 1, h10 = t * t * t - 2 * t * t + t, h01 = -2 * t * t * t + 3 * t * t, h11 = t * t * t - t * t;
      const d00 = 6 * t * t - 6 * t, d10 = 3 * t * t - 4 * t + 1, d01 = -6 * t * t + 6 * t, d11 = 3 * t * t - 2 * t;
      const A = h00 * p0x + h10 * t0x * L + h01 * p1x + h11 * t1x * L, B = h00 * p0y + h10 * t0y * L + h01 * p1y + h11 * t1y * L;
      let dA = d00 * p0x + d10 * t0x * L + d01 * p1x + d11 * t1x * L, dB = d00 * p0y + d10 * t0y * L + d01 * p1y + d11 * t1y * L;
      if (L < 1e-6) { dA = t0x; dB = t0y; }
      const l = Math.hypot(dA, dB) || 1;
      const rg = buf[i + 1];
      rg.A = A; rg.B = Math.max(0, B); rg.nA = -dB / l; rg.nB = dA / l; rg.t = 1 - t;
    }
    return buf;
  }

  /**
   * A handle: the tube along t.path from port to port, cut open at its waist (the middle), where each half ends in an
   * inked rim with a bead. The bead of the o+ half stands off the other's by the twist.
   */
  function tube(t, deco, th, beads, coarseMesh = false, neckSect = 0) {
    const P = t.path, n = P.length, rho = t.rho, GAPH = 0.085 * cuff, SECT = neckSect || (coarseMesh ? 32 : 48), HALF_K = (coarseMesh || (S.pose?.tubes?.length || 0) > 3) ? 24 : 48, TUCK = 0.008;
    // arc length, tangents, and a frame carried along without turning
    const acc = [0];
    for (let i = 1; i < n; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
    const total = acc[n - 1], T = [], N = [];
    for (let i = 0; i < n; i++) {
      if (i === 0 && t.a && t.a.dir) T.push(norm(t.a.dir));
      else if (i === n - 1 && t.b && t.b.dir) T.push(norm([-t.b.dir[0], -t.b.dir[1], -t.b.dir[2]]));
      else { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; T.push(norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]])); }
    }
    let nn = t.a.front;
    for (let i = 0; i < n; i++) { const d = dot(nn, T[i]); nn = norm([nn[0] - T[i][0] * d, nn[1] - T[i][1] * d, nn[2] - T[i][2] * d]); N.push(nn); }
    const t0 = T[0], n0 = N[0], b0 = cross(t0, n0);
    const e1 = Math.abs(t0[2]) < 0.9 ? norm([t0[1], -t0[0], 0]) : norm([0, t0[2], -t0[1]]);
    const phi0 = Math.atan2(dot(e1, b0), dot(e1, n0));
    const at = (sArc) => {
      if (sArc <= 0) {
        const tg = T[0], nv = N[0], bv = cross(tg, nv);
        return { c: [P[0][0] + tg[0] * sArc, P[0][1] + tg[1] * sArc, P[0][2] + tg[2] * sArc], tg, nv, bv };
      }
      if (sArc >= total) {
        const ds = sArc - total, tg = T[n - 1], nv = N[n - 1], bv = cross(tg, nv);
        return { c: [P[n - 1][0] + tg[0] * ds, P[n - 1][1] + tg[1] * ds, P[n - 1][2] + tg[2] * ds], tg, nv, bv };
      }
      // the point, tangent and frame at the arc length sArc
      let i = 1;
      while (i < n - 1 && acc[i] < sArc) i++;
      const u = Math.max(0, Math.min(1, (sArc - acc[i - 1]) / Math.max(1e-9, acc[i] - acc[i - 1]))), mixv = (a, b) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
      const c = mixv(P[i - 1], P[i]), tg = norm(mixv(T[i - 1], T[i]));
      let nv = mixv(N[i - 1], N[i]);
      const d = dot(nv, tg);
      nv = norm([nv[0] - tg[0] * d, nv[1] - tg[1] * d, nv[2] - tg[2] * d]);
      return { c, tg, nv, bv: cross(tg, nv) };
    };
    const half = (from, to, key, piece) => {
      // rings from the port (s = from) to the waist's rim (s = to); t = 0 at the rim, where the ink is
      const K = HALF_K, sel = deco.selected && deco.selected.has(key), col = sel ? th.hi : th.ink, line = [];
      const { cs: csTab, sn: snTab } = sectorTable(SECT);
      const cp = Math.cos(phi0), sp = Math.sin(phi0);
      const c0 = col[0], c1 = col[1], c2 = col[2];
      room((K + 1) * SECT, K * SECT * 6);
      const base = pn;
      for (let k = 0; k <= K; k++) {
        const sArc = from + ((to - from) * k) / K, f = at(sArc), tt = Math.min(1, Math.abs(to - sArc) / 0.5);
        line.push(sArc < 0 ? at(0).c : sArc > total ? at(total).c : f.c);
        const cx = f.c[0], cy = f.c[1], cz = f.c[2];
        const nv0 = f.nv[0], nv1 = f.nv[1], nv2 = f.nv[2];
        const bv0 = f.bv[0], bv1 = f.bv[1], bv2 = f.bv[2];
        for (let j = 0; j < SECT; j++) {
          const csRaw = csTab[j], snRaw = snTab[j];
          const cs = csRaw * cp - snRaw * sp, sn = snRaw * cp + csRaw * sp;
          const ux = nv0 * cs + bv0 * sn, uy = nv1 * cs + bv1 * sn, uz = nv2 * cs + bv2 * sn;
          putRaw(cx + ux * rho, cy + uy * rho, cz + uz * rho, ux, uy, uz, c0, c1, c2, cuff, tt, 1);
        }
      }
      const flip = to > from;
      for (let k = 0; k < K; k++) for (let j = 0; j < SECT; j++) {
        const p0 = base + k * SECT + j, p1 = base + k * SECT + ((j + 1) % SECT), q0 = p0 + SECT, q1 = p1 + SECT;
        if (flip) { pidx[pi++] = p0; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = q1; pidx[pi++] = q0; }
        else { pidx[pi++] = p0; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = q1; }
      }
      S.tubeLines.push({ key, line, rho, piece });
      return sel;
    };
    const mid = total / 2, selA = half(-TUCK, mid - GAPH, t.a.key, t.a.piece), selB = half(total + TUCK, mid + GAPH, t.b.key, t.b.piece);
    const ra = at(mid - GAPH), rb = at(mid + GAPH), ang = -2 * Math.PI * t.tw, ca = Math.cos(ang), sa = Math.sin(ang);
    // The handle's Twist: one thin line along the tube, from end to end, that goes round the tube by the twist on its
    // way, so it lies a little aslant, as the cut does on the torus of The twist of o; straight at Twist 0. It is there
    // only while that Twist is being moved (his note from the page's board, Tue 1 Dec 2026: "the twist on the handle
    // should be a slight diagonal line, similar to how the twist of o is done ..., it should only appear when I'm
    // adjusting the twist"). Before that, since 30 Nov, each half of the tube carried a broad band in its end's
    // colour at all times.
    const pa = deco.port ? deco.port(t.a.key) : null, pb = deco.port ? deco.port(t.b.key) : null, colA = pa ? pa.color : th.ink, colB = pb ? pb.color : th.ink;
    if (deco.twisting !== undefined && deco.twisting !== null && String(deco.twisting) === String(t.c)) {
      const s0 = Math.min(0.06, mid * 0.2), s1 = total - s0, col = th.hi, M = 3, DW = 0.055, r2 = rho * 1.025;
      const run = (from, to) => {
        const K = 20;
        room((K + 1) * M, K * (M - 1) * 6);
        const base = pn;
        for (let k = 0; k <= K; k++) {
          const sAt = from + ((to - from) * k) / K, f = at(sAt), phi0 = (ang * (sAt - s0)) / (s1 - s0);
          for (let j = 0; j < M; j++) { const ph = phi0 + DW * ((2 * j) / (M - 1) - 1), cs = Math.cos(ph), sn = Math.sin(ph), u = [f.nv[0] * cs + f.bv[0] * sn, f.nv[1] * cs + f.bv[1] * sn, f.nv[2] * cs + f.bv[2] * sn]; put([f.c[0] + u[0] * r2, f.c[1] + u[1] * r2, f.c[2] + u[2] * r2], u, [col[0], col[1], col[2], 1], 1, 3); }
        }
        for (let k = 0; k < K; k++) for (let j = 0; j < M - 1; j++) { const a2 = base + k * M + j, b2 = a2 + 1, c = a2 + M, d = c + 1; pidx[pi++] = a2; pidx[pi++] = b2; pidx[pi++] = c; pidx[pi++] = b2; pidx[pi++] = d; pidx[pi++] = c; }
      };
      run(s0, mid - GAPH); run(mid + GAPH, s1);
    }
    if (cuff > 0.02) {
      beads.push({ c: [ra.c[0] + ra.nv[0] * rho, ra.c[1] + ra.nv[1] * rho, ra.c[2] + ra.nv[2] * rho], r: 0.052 * cuff, col: selA ? th.hi : colA });
      beads.push({ c: [rb.c[0] + (rb.nv[0] * ca + rb.bv[0] * sa) * rho, rb.c[1] + (rb.nv[1] * ca + rb.bv[1] * sa) * rho, rb.c[2] + (rb.nv[2] * ca + rb.bv[2] * sa) * rho], r: 0.052 * cuff, col: selB ? th.hi : colB });
    }
    t.mid = at(mid).c;
    t.nearA = at(Math.min(0.45, mid * 0.5)); t.nearB = at(total - Math.min(0.45, mid * 0.5));
  }

  // ---- camera, cached bounds, cached mesh, and 120 Hz wheel smoother
  let target = [0, 0, 0], radius = 2, goal = { c: [0, 0, 0], r: 2 }, dirty = true;
  let rectLeft = 0, rectTop = 0, rectW = 2, rectH = 2, openW = 2, shiftX = 0, sizeDirty = true, rectDirty = true;
  let meshDirty = true, cachedBallDraws = [], cachedBeads = [];
  let tileDirty = false, torusUnfold = null, printPass = null, printMotion = null;
  const foldedPrint = frame => frame?.t === 1 && !frame.tile ? frame.shape : undefined;
  // A fully open printed sheet and all of its tiles use screen coordinates.
  // The eye still turns for the journey back, without moving these pixels.
  const screenFixed = () => !!torusUnfold?.shape && torusUnfold.shape.id === S.pose?.model &&
    (torusUnfold.t === 0 || torusUnfold.tile > 0);
  S.setTorusUnfold = (journey) => {
    if (!journey && !torusUnfold) return;
    if (foldedPrint(journey) !== foldedPrint(torusUnfold)) meshDirty = true;
    torusUnfold = journey;
    tileDirty = true;
    request();
  };
  let tileWidth = 0, tileHeight = 0, fluidInk = false;
  S.setTorusTile = (source, w = source?.width, h = source?.height) => {
    tileWidth = source ? Math.min(source.width, w) : 0;
    tileHeight = source ? Math.min(source.height, h) : 0;
    fluidInk = fluidTile(source);
    if (!uploadTorus) {
      if (source) { if (ensureGl() && uploadTorus) uploadTorus(source); }
      else pendingTorusSource = null;
      return;
    }
    uploadTorus(source);
  };
  const cutBands = [];
  // The figure's sheets that are no balls, coarse (gl3-mesh.js, shadeOf). One hides a point when it is nearer to the eye by
  // more than a corner's bead stands out of its own sheet.
  let grids = [], shade = null;
  // A handle's cuffs (the cut at its waist: the gap, the two inked rims, the two beads) are there only while the
  // scissors are on; without them a handle is a smooth tube. His note, Sat 5 Dec 2026, 00:02: "the handles should
  // only have cuff rotators only when cut mode is activated. When cut mode is not active, they should just be smooth
  // handles. And when I press the cut mode, they should animate ... smoothly go to what they currently are".
  // cuff: 0 the smooth tube, 1 the cuffs as they were; it goes from one to the other in CUFF_MS (S.setCuff).
  let cuff = 1, cuffFrom = 1, cuffTo = 1, cuffAt = -1;
  const FOV = 0.5;
  const mkCamSlot = () => ({
    VP: new Float32Array(16), P: new Float32Array(16),
    eye: new Float32Array(3), r: new Float32Array(3), u: new Float32Array(3), e: new Float32Array(3), f: new Float32Array(3), tg: new Float32Array(3),
    q: null, interpQ: [0, 0, 0, 1], dist: 0,
  });
  const _camCur = mkCamSlot(), _camStart = mkCamSlot(), _camMoment = mkCamSlot(), _camSeg0 = mkCamSlot(), _camSeg1 = mkCamSlot();
  const _scratchV = new Float32Array(16), _scratchLight = new Float32Array(3);
  const _scratchTg = [0, 0, 0];
  const _lastA = { q: null, dist: 0, tg: new Float32Array(3), t: 0, shape: 0, w: 0, h: 0 };
  const _lastB = { q: null, dist: 0, tg: new Float32Array(3), t: 0, shape: 0, w: 0, h: 0 };
  const ballDrawPool = [];
  function axesInto(q, r, u, e) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z;
    const wx = w * x, wy = w * y, wz = w * z;
    r[0] = 1 - 2 * (yy + zz); r[1] = 2 * (xy - wz); r[2] = 2 * (xz + wy);
    u[0] = 2 * (xy + wz); u[1] = 1 - 2 * (xx + zz); u[2] = 2 * (yz - wx);
    e[0] = 2 * (xz - wy); e[1] = 2 * (yz + wx); e[2] = 1 - 2 * (xx + yy);
  }
  function syncRect() {
    const rect = canvas.getBoundingClientRect();
    rectLeft = rect.left; rectTop = rect.top;
    rectDirty = false;
    if (sizeDirty || Math.abs(rect.width - rectW) > 0.25 || Math.abs(rect.height - rectH) > 0.25) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(2, Math.round(rect.width * dpr)), h = Math.max(2, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      rectW = rect.width; rectH = rect.height;
      sizeDirty = false;
    }
    const ob = openCanvasBounds(canvas, rectW, rectH);
    openW = ob.openW || rectW; shiftX = ob.shiftX || 0;
  }
  function ensureSize() {
    if (sizeDirty || rectDirty || rectW <= 2 || rectH <= 2) syncRect();
  }
  function getRect() {
    if (rectDirty || sizeDirty || rectW <= 2 || rectH <= 2) syncRect();
    return { left: rectLeft, top: rectTop, width: rectW, height: rectH };
  }
  S.rect = getRect;
  /** The canvas may have moved on the page (the page says so when what stands above it changed its size): its place is read anew at its next use. */
  S.invalidateRect = () => { rectDirty = true; };
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => { sizeDirty = true; rectDirty = true; request(); }, { passive: true });
    window.addEventListener('scroll', () => { rectDirty = true; }, { passive: true });
  }
  /**
   * The eye's matrices. As the figure stands now: matrices(). Or for another view q from `dist` away that looks at
   * tg, through a projection P already made (the eye as it was when the shutter opened is drawn through the frame's own).
   */
  function matrices(q = turner.q, dist = 0, tg = target, P = null, slot = _camCur) {
    axesInto(q, slot.r, slot.u, slot.e);
    const r = slot.r, u = slot.u, e = slot.e;
    if (!P) {
      const fullAspect = canvas.width / Math.max(1, canvas.height);
      const openAspect = openW > 2 && rectH > 2 ? openW / rectH : fullAspect;
      const fit = Math.max(1, 1 / Math.min(1, openAspect));
      dist = ((radius * fit) / Math.sin(FOV / 2)) * 1.02 / zoom;
      const boundR = Math.max(radius, goal.r);
      const near = Math.max(0.05, dist - boundR * 3.5), farP = dist + boundR * 3.5, ft = 1 / Math.tan(FOV / 2);
      P = slot.P;
      P[0] = ft / fullAspect; P[1] = 0; P[2] = 0; P[3] = 0;
      P[4] = 0; P[5] = ft; P[6] = 0; P[7] = 0;
      P[8] = -shiftX; P[9] = 0; P[10] = (farP + near) / (near - farP); P[11] = -1;
      P[12] = 0; P[13] = 0; P[14] = (2 * farP * near) / (near - farP); P[15] = 0;
    } else if (P !== slot.P) {
      slot.P.set(P);
      P = slot.P;
    }
    slot.tg[0] = tg[0]; slot.tg[1] = tg[1]; slot.tg[2] = tg[2];
    slot.f[0] = -e[0]; slot.f[1] = -e[1]; slot.f[2] = -e[2];
    const ex = tg[0] + e[0] * dist, ey = tg[1] + e[1] * dist, ez = tg[2] + e[2] * dist;
    slot.eye[0] = ex; slot.eye[1] = ey; slot.eye[2] = ez;
    const V = _scratchV;
    V[0] = r[0]; V[1] = u[0]; V[2] = e[0]; V[3] = 0;
    V[4] = r[1]; V[5] = u[1]; V[6] = e[1]; V[7] = 0;
    V[8] = r[2]; V[9] = u[2]; V[10] = e[2]; V[11] = 0;
    V[12] = -(r[0] * ex + r[1] * ey + r[2] * ez);
    V[13] = -(u[0] * ex + u[1] * ey + u[2] * ez);
    V[14] = -(e[0] * ex + e[1] * ey + e[2] * ez);
    V[15] = 1;
    const VP = slot.VP;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      VP[i * 4 + j] = P[j] * V[i * 4] + P[4 + j] * V[i * 4 + 1] + P[8 + j] * V[i * 4 + 2] + P[12 + j] * V[i * 4 + 3];
    }
    slot.dist = dist;
    slot.q = q;
    return slot;
  }
  let cam = null;
  // The pose and backing actually drawn. The flat and partially opened
  // meshes have different derivatives from the closed torus.
  S.torusSampling = () => cam && S.pose?.model === 'torus' && tileWidth && tileHeight &&
    (!torusUnfold || torusUnfold.t === 1) ? { vp: cam.VP, width: tileWidth, height: tileHeight } : null;
  /** css px of a world point, and its depth along the view; null behind the eye */
  function project(p) {
    const m = cam.VP, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 1e-6) return null;
    return { x: (x / w * 0.5 + 0.5) * rectW, y: (1 - (y / w * 0.5 + 0.5)) * rectH, w };
  }
  S.project = project;

  const labels = new Map();
  const wantLabels = new Set();
  const _projScratch = { x: 0, y: 0, w: 0 };
  // The marks' own shutter (his note of Sun 6 Dec 2026, 07:03: "I'm seeing ghosting for the generator symbols ...
  // It's missing motion blur"). A mark is an element of the page, set down once a frame: sharp, while the figure
  // beside it is the picture of a shutter held open, so that on a fast turn the eye saw a row of sharp copies of each
  // mark. Now, in a frame that is smeared, a mark is drawn over the way it went while the shutter was open (from
  // where the eye at the shutter's opening saw it to where the eye sees it now): stretched along that way by its
  // length, about the way's middle, and fainter by as much as it is longer, as a thing of its size smeared over that
  // way is. A way shorter than MARK_SMEAR_MIN px is not smeared. smearVP: the eye at the opening, or null.
  let smearVP = null, smearedMarks = 0, longestMark = 0;
  const _projStart = { x: 0, y: 0 };
  function projMat4(m, px, py, pz, out) {
    const x = m[0] * px + m[4] * py + m[8] * pz + m[12];
    const y = m[1] * px + m[5] * py + m[9] * pz + m[13];
    const w = m[3] * px + m[7] * py + m[11] * pz + m[15];
    if (w <= 1e-6) return null;
    out.x = (x / w * 0.5 + 0.5) * rectW;
    out.y = (1 - (y / w * 0.5 + 0.5)) * rectH;
    out.w = w;
    return out;
  }
  const projectStart = (px, py, pz, out) => projMat4(smearVP, px, py, pz, out);
  const LABEL_BLACK = [0, 0, 0];
  const projectInto = (px, py, pz, out) => projMat4(cam.VP, px, py, pz, out);
  // The corners of the figure's mirrors (rim.js): where each stands, the way out of it, and what the page knows of it;
  // and the open funnels of its tubes and plates
  let spots = [], bells = [], spotsOf = null, spotsBy = null;
  const cornersNow = () => {
    if (spotsOf !== S.pose || spotsBy !== S.deco) {
      spotsOf = S.pose; spotsBy = S.deco;
      bells = S.pose.pieces.map(funnelSpots);
      spots = S.pose.pieces.map((p) => { const list = cornerSpots(p, true), who = cornerFeats(list, S.deco && S.deco.port); return list.map((q, i) => ({ ...q, who: who[i], key: q.e ? q.e.key + ':' + q.idx : who[i] ? who[i].key : 'corner' + p.id + ':' + q.idx })); });
    }
    return spots;
  };
  function placeLabels(keepHidden = false) {
    if (!labelLayer || !S.pose) return;
    smearedMarks = 0; longestMark = 0;
    wantLabels.clear();
    const deco = S.deco || {};
    const ex = cam.eye[0], ey = cam.eye[1], ez = cam.eye[2];
    const pieces = S.pose.pieces;
    // sym: the order of a cone point, whose mark stands at its tip (marks.js: a lens, a triangle, a square ...),
    // before its name when the page names it (his note, Thu 3 Dec 2026: names only while cutting, and "use
    // crystallographic symbols ... to mark the location of those features")
    const show = (key, text, px, py, pz, cls, rgb, away, sym = 0, pickEnd = null) => {
      const n = marked(sym) ? sym : 0;
      const q = projectInto(px, py, pz, _projScratch);
      if (!q) return;
      wantLabels.add(key);
      let el = labels.get(key);
      if (!el) {
        el = document.createElement('span');
        el.className = 'fig-label';
        el._c = { text: undefined, sym: -1, cls: 'fig-label', rgb24: -2, qx: NaN, qy: NaN, rawX: NaN, rawY: NaN, opNum: NaN, vis: true, mode: -1, depth: Infinity, away: false, end: null, estW: 24, estH: 18 };
        labelLayer.appendChild(el);
        labels.set(key, el);
      }
      const c = el._c;
      c.depth = q.w;
      c.away = !!away;
      c.end = pickEnd;
      c.estW = (n ? MARK_SIZE + 3 : 0) + (text ? 8.5 * text.length + 8 : 0);
      c.estH = 18;
      if (c.vis === false) {
        c.vis = true;
        el.style.visibility = '';
      }
      if (c.text !== text || c.sym !== n) {
        c.text = text; c.sym = n;
        el.textContent = text;
        if (n) el.insertAdjacentHTML('afterbegin', `<svg class="fig-mark" viewBox="-9 -9 18 18" width="${MARK_SIZE}" height="${MARK_SIZE}" aria-hidden="true" focusable="false"><path d="${markPath(n, MARK_R)}"/></svg>`);
      }
      const fullCls = cls ? 'fig-label ' + cls : 'fig-label';
      if (c.cls !== fullCls) { c.cls = fullCls; el.className = fullCls; }
      const rgb24 = rgb ? ((Math.round(rgb[0] * 255) << 16) | (Math.round(rgb[1] * 255) << 8) | Math.round(rgb[2] * 255)) : -1;
      if (c.rgb24 !== rgb24) {
        c.rgb24 = rgb24;
        el.style.color = rgb24 < 0 ? '' : `rgb(${(rgb24 >> 16) & 255},${(rgb24 >> 8) & 255},${rgb24 & 255})`;
      }
      const inX = nudgeIn(q.x, c.estW / 2, rectW), inY = nudgeIn(q.y, c.estH / 2, rectH);
      q.x += inX; q.y += inY;
      const qx = Math.round(q.x * 4) * 0.25, qy = Math.round(q.y * 4) * 0.25;
      const q0 = smearVP ? projectStart(px, py, pz, _projStart) : null;
      if (q0) { q0.x += inX; q0.y += inY; }
      const sdx = q0 ? q.x - q0.x : 0, sdy = q0 ? q.y - q0.y : 0, way = q0 ? Math.hypot(sdx, sdy) : 0;
      if (way >= MARK_SMEAR_MIN) {
        // (as wide as the mark, and its name where it has one, is along the way: a mark alone is MARK_SIZE px)
        const size = MARK_SIZE + (text ? 8 * text.length + 3 : 0), k = 1 + way / size;
        const mx = Math.round((q.x - sdx / 2) * 4) * 0.25, my = Math.round((q.y - sdy / 2) * 4) * 0.25, ang = Math.atan2(sdy, sdx);
        if (c.mode !== 2) el.style.transition = 'none';                    // (a smear's faintness is this frame's, not eased into)
        c.mode = 2; c.qx = NaN; c.qy = NaN; c.rawX = qx; c.rawY = qy; c.way = way;
        el.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%) rotate(${ang.toFixed(4)}rad) scaleX(${k.toFixed(3)}) rotate(${(-ang).toFixed(4)}rad)`;
        const op = Math.max(MARK_FAINTEST, 1 / k);
        c.opNum = op; el.style.opacity = op.toFixed(3);
        smearedMarks++; if (way > longestMark) longestMark = way;
        return;
      }
      if (c.mode === 2) { el.style.transition = ''; c.way = 0; c.opNum = NaN; }
      if (c.mode !== 1 || c.qx !== qx || c.qy !== qy) {
        c.qx = qx; c.qy = qy; c.rawX = qx; c.rawY = qy; c.mode = 1;
        el.style.transform = `translate3d(${qx}px, ${qy}px, 0) translate(-50%, -50%)`;
      }
      // (a label whose end points away from the eye was faint, 0.28, and was seen through its own ball. Since his
      //  note of Fri 11 Dec 2026, 22:03, what stands behind the figure is not seen at all, `covered` below, and
      //  what is seen is seen whole. `away` still tells a press which of two labels is the nearer one's.)
      const opNum = 1;
      if (Number.isNaN(c.opNum) || Math.abs(c.opNum - opNum) >= 0.02) { c.opNum = opNum; el.style.opacity = opNum === 1 ? '1' : String(opNum); }
    };
    // What stands behind a part of the figure has no label. Behind another piece's ball: it would sit on that ball.
    // And since his note of Fri 11 Dec 2026, 22:03 ("labels like O1, O2 ... they're rendered even though they're
    // behind the handles. I think they should be more physical looking, so if they're behind, I shouldn't be able
    // to see them"): behind its own piece's ball, when it stands on the far side of it, and behind a handle's tube.
    // (selfTube: the tube a label stands in the middle of, a cut's number, which that tube does not hide.)
    // And behind a sheet of the figure that is no ball (a plate, a tube, a crown's cup, a bell: `shade`). A mark is there
    // when the point it marks is seen; a name with no point of its own, when its own place is.
    const tubesNow = S.pose.tubes || [];
    const covered = (px, py, pz, self, selfTube = -1) => labelCovered(ex, ey, ez, px, py, pz, pieces, tubesNow, self, selfTube);
    const told = [], points = [];
    const tell = (point, ...args) => {
      if (!args[1] && !marked(args[8])) return;                            // (no sign, and the page names nothing just now)
      told.push(args); points.push(point || [args[2], args[3], args[4]]);
    };
    const corners = cornersNow();
    // The sign of every corner of a mirror (his rule for the marks, Thu 3 Dec 2026, "use crystallographic symbols ... to
    // mark the location of those features": the figure had them at its cone points alone, and the three corners of ∗642
    // were three beads alike). It stands clear of the corner's bead, by the same few px at any size of the picture, on
    // the side the corner points to as the eye sees it; and the more the corner points along the line of sight, the more
    // on the side away from the middle of its plate or its rim. A corner at infinity has none: its open end says it, and
    // its name, while the page names things, stands past the end.
    const cornerSigns = (pi0) => {
      for (const q of corners[pi0]) {
        const text = q.e || !q.who ? '' : q.who.name;
        if (q.end && !text) continue;
        const a = projectInto(q.at[0], q.at[1], q.at[2], _projStart);
        if (!a || (q.e && covered(q.at[0], q.at[1], q.at[2], pieces[pi0].id))) continue;
        const key = q.e ? q.e.key : q.key, or = dot(q.out, cam.r), ou = dot(q.out, cam.u), ow = 1 - Math.hypot(or, ou);
        const sr = or + ow * dot(q.from, cam.r), su = ou + ow * dot(q.from, cam.u), sl = Math.hypot(sr, su);
        const d = ((q.end ? 0 : CORNER_BEAD) + ((2 * a.w * Math.tan(FOV / 2)) / Math.max(1, rectH)) * (MARK_SIZE / 2 + 3 + (text && sl > 1e-6 ? (Math.abs(sr) / sl) * (4.5 * text.length + 2) : 0))) / Math.max(0.25, sl);
        tell(q.end ? null : q.at, q.key, text, q.at[0] + d * (sr * cam.r[0] + su * cam.u[0]), q.at[1] + d * (sr * cam.r[1] + su * cam.u[1]), q.at[2] + d * (sr * cam.r[2] + su * cam.u[2]),
          deco.selected && deco.selected.has(key) ? 'is-on' : '', q.who && q.who.color ? q.who.color : null, false, q.order, q.e || (q.who ? { key, k: Number(key.slice(1)), kind: 'corner' } : null));
      }
    };
    // Where the name `text` of an open funnel stands, whose lip is a ring about `at`, `wide` across its middle, opening
    // along `axis`: past the lip, on the side it opens to as the eye sees it, by the same few px however it is turned. A
    // bell that looks straight at the eye has it in the middle of its mouth.
    const pastLip = ({ at, axis, wide }, text) => {
      const or = dot(axis, cam.r), ou = dot(axis, cam.u), ol = Math.hypot(or, ou), on = dot(axis, cam.f), a = ol > 1e-6 ? projectInto(at[0], at[1], at[2], _projStart) : null;
      if (!a) return at;
      // (how far the lip reaches out that way, px: of all its ring the point nearest to the eye reaches furthest, or the
      // one furthest from it. Which of the two, the eye's nearness says as well as the lean)
      const ax = a.x, ay = a.y, aw = a.w, e = norm([cam.f[0] - on * axis[0], cam.f[1] - on * axis[1], cam.f[2] - on * axis[2]]);
      let out = 0;
      for (const t of [-wide, wide]) { const q = projectInto(at[0] + t * e[0], at[1] + t * e[1], at[2] + t * e[2], _projStart); if (q) out = Math.max(out, ((q.x - ax) * or - (q.y - ay) * ou) / ol); }
      const d = (Math.min(1, ol / 0.3) * (out + 4 + (Math.abs(ou) / ol) * 9 + (Math.abs(or) / ol) * (4.5 * text.length + 2)) * ((2 * aw * Math.tan(FOV / 2)) / Math.max(1, rectH))) / ol;
      return [0, 1, 2].map((i) => at[i] + d * (or * cam.r[i] + ou * cam.u[i]));
    };
    // (those of a tube and of a plate: rim.js, funnelSpots)
    const bellNames = (pi0) => {
      for (const f of bells[pi0]) {
        const who = deco.port ? deco.port(f.key) : null;
        if (who && who.name) tell(null, f.key, who.name, ...pastLip(f.name, who.name), deco.selected && deco.selected.has(f.key) ? 'is-on' : '', who.color || LABEL_BLACK, false, 0, f.end);
      }
    };
    for (let pi0 = 0; pi0 < pieces.length; pi0++) {
      const p = pieces[pi0];
      cornerSigns(pi0);
      bellNames(pi0);
      const pieceCones = p.shape === 'plate' && p.plate ? p.plate.interiorCones : p.shape === 'tube' && p.tube ? p.tube.cones : null;
      if (pieceCones) {
        for (let ci = 0; ci < pieceCones.length; ci++) {
          const ic = pieceCones[ci];
          const c = ic.f !== undefined && deco.color ? deco.color(ic.f) : LABEL_BLACK;
          const txt = ic.f !== undefined && deco.name ? deco.name(ic.f) : '';
          tell([p.c[0] + ic.tip[0], p.c[1] + ic.tip[1], p.c[2] + ic.tip[2]], ic.key, txt, p.c[0] + ic.tip[0] + ic.dir[0] * 0.16, p.c[1] + ic.tip[1] + ic.dir[1] * 0.16, p.c[2] + ic.tip[2] + ic.dir[2] * 0.16, deco.selected && deco.selected.has(ic.key) ? 'is-on' : '', c, false, ic.order || (ic.f !== undefined && deco.order ? deco.order(ic.f) : 0), { key: ic.key, f: ic.f, kind: 'spike' });
        }
        continue;
      }
      const pex = ex - p.c[0], pey = ey - p.c[1], pez = ez - p.c[2];
      const pel = Math.hypot(pex, pey, pez) || 1;
      const fnx = pex / pel, fny = pey / pel, fnz = pez / pel;
      const ends = p.ends;
      for (let ei = 0; ei < ends.length; ei++) {
        const e = ends[ei];
        const facing = e.dir[0] * fnx + e.dir[1] * fny + e.dir[2] * fnz;
        if (e.kind === 'spike') {
          if (covered(e.tip[0], e.tip[1], e.tip[2], p.id)) continue;
          const c = deco.color ? deco.color(e.f) : LABEL_BLACK;
          const off = 0.2 * radius * 0.16 + 0.13;
          tell(e.tip, e.key, deco.name ? deco.name(e.f) : '', e.tip[0] + e.dir[0] * off, e.tip[1] + e.dir[1] * off, e.tip[2] + e.dir[2] * off, deco.selected && deco.selected.has(e.key) ? 'is-on' : '', c, facing < -0.25, deco.order ? deco.order(e.f) : 0, e);
        } else if (e.kind === 'cross') {
          const who = deco.port ? deco.port(e.key) : null;
          if (!who) continue;
          const src = e.top || e.rimC;
          const ax = src[0] + e.dir[0] * 0.16, ay = src[1] + e.dir[1] * 0.16, az = src[2] + e.dir[2] * 0.16;
          if (!covered(ax, ay, az, p.id)) tell(null, e.key, who.name, ax, ay, az, deco.selected && deco.selected.has(e.key) ? 'is-on' : '', who.color || LABEL_BLACK, facing < -0.25, 0, e);
        } else if (e.kind === 'mirror' || e.kind === 'crown') {
          const who = deco.port ? deco.port(e.key) : null;
          if (!who) continue;
          let ax, ay, az;
          if (e.kind === 'crown' && e.top) { ax = e.top[0]; ay = e.top[1]; az = e.top[2]; }
          else if (e.flare && e.bell) [ax, ay, az] = pastLip({ at: add(e.rimC, scale(e.dir, e.bell.len * e.rimR)), axis: e.dir, wide: e.bell.wide * e.rimR }, who.name);
          else { ax = e.rimC[0] + e.dir[0] * 0.2; ay = e.rimC[1] + e.dir[1] * 0.2; az = e.rimC[2] + e.dir[2] * 0.2; }
          if (!covered(ax, ay, az, p.id)) tell(null, e.key, who.name, ax, ay, az, deco.selected && deco.selected.has(e.key) ? 'is-on' : '', who.color || LABEL_BLACK, facing < -0.25, 0, e);
        } else if (e.kind !== 'port' && deco.cutNo && e.open > 0.6 && S.pose.byId && p.id === (deco.cutSide ? deco.cutSide(e.c) : p.id)) {
          // on the side of the rim that faces the eye (seen from the side, that is the middle of the gap)
          const rx = ex - e.rimC[0], ry = ey - e.rimC[1], rz = ez - e.rimC[2];
          const rl = Math.hypot(rx, ry, rz) || 1;
          const tx = rx / rl, ty = ry / rl, tz = rz / rl;
          const al = tx * e.dir[0] + ty * e.dir[1] + tz * e.dir[2];
          const ox = tx - e.dir[0] * al, oy = ty - e.dir[1] * al, oz = tz - e.dir[2] * al;
          const ol = Math.hypot(ox, oy, oz);
          const sc = ol > 1e-6 ? (0.85 * e.rimR) / ol : 0;
          const ax = e.rimC[0] + e.dir[0] * 0.085 + ox * sc;
          const ay = e.rimC[1] + e.dir[1] * 0.085 + oy * sc;
          const az = e.rimC[2] + e.dir[2] * 0.085 + oz * sc;
          if (covered(ax, ay, az, p.id)) continue;
          tell(null, e.key, deco.cutNo(e.c), ax, ay, az, 'is-cut' + (deco.selected && deco.selected.has(e.key) ? ' is-on' : ''), null, false, 0, e);
        }
      }
    }
    const tubes = S.pose.tubes || [];
    for (let ti = 0; ti < tubes.length; ti++) {
      const t = tubes[ti];
      if (!t.mid) continue;
      for (let side = 0; side < 2; side++) {
        const e = side === 0 ? t.a : t.b, f = side === 0 ? t.nearA : t.nearB;
        const who = deco.port ? deco.port(e.key) : null;
        if (!who || !f) continue;
        const off = t.rho + 0.17;
        const pieceObj = S.pose.byId && S.pose.byId[e.piece];
        const portEnd = (pieceObj && pieceObj.ends && pieceObj.ends.find((q) => q.key === e.key)) || e;
        const hx = f.c[0] + f.nv[0] * off, hy = f.c[1] + f.nv[1] * off, hz = f.c[2] + f.nv[2] * off;
        if (covered(hx, hy, hz, -1)) continue;
        tell(null, e.key, who.name, hx, hy, hz, deco.selected && deco.selected.has(e.key) ? 'is-on' : '', who.color || LABEL_BLACK, false, 0, portEnd);
      }
      if (deco.cutNo && !covered(t.mid[0], t.mid[1], t.mid[2], -1, ti)) tell(null, 'w' + t.c, deco.cutNo(t.c), t.mid[0], t.mid[1], t.mid[2], 'is-cut', null, false);
    }
    const behind = shade && told.length ? hiddenBehind(shade.pos, shade.n, shade.tri, shade.m, cam.VP, points, CORNER_BEAD, shade.scratch || (shade.scratch = new Float32Array(3 * shade.n)), [(BEAD_SEEN * cam.P[0]) / cam.dist, (BEAD_SEEN * cam.P[5]) / cam.dist]) : null;
    for (let i = 0; i < told.length; i++) if (!behind || !behind[i]) show(...told[i]);
    for (const [k, el] of labels) {
      if (!wantLabels.has(k)) {
        if (keepHidden) {
          if (el._c.vis !== false) { el._c.vis = false; el.style.visibility = 'hidden'; }
        } else {
          el.remove();
          labels.delete(k);
        }
      }
    }
  }

  const WHEEL_TAU = 26, WHEEL_EPS = 1e-4;
  // (what is still to be played out: H, the front of the figure to the right; V, down; Ro, the picture turned
  // counter-clockwise; Zm, nearer. All in radians but Zm, which is a logarithm.)
  let wRemH = 0, wRemV = 0, wRemRo = 0, wRemZm = 0, wLeadH = 0, wLeadV = 0, wLeadRo = 0, wLeadZm = 0;
  const wStop = () => { wRemH = wRemV = wRemRo = wRemZm = wLeadH = wLeadV = wLeadRo = wLeadZm = 0; wheeling = false; wPrev = 0; };
  let wPrev = 0, wFrameMs = 16.6667, wFrameN = 0, wheeling = false;
  function stepWheel(now, dtOverrideMs = NaN) {
    if (!wheeling) return false;
    let dt = wFrameMs;
    if (Number.isFinite(dtOverrideMs) && dtOverrideMs > 0) {
      dt = Math.min(50, Math.max(2, dtOverrideMs));
    } else if (wPrev && Number.isFinite(now)) {
      const raw = now - wPrev;
      if (raw >= 3 && raw <= 35) {
        const k = wFrameN < 6 ? 0.5 : 0.15;
        wFrameMs = wFrameN === 0 ? raw : wFrameMs * (1 - k) + raw * k;
        wFrameN++;
      }
      dt = raw > 0 ? Math.min(40, Math.max(2, raw)) : wFrameMs;
    }
    const at = Number.isFinite(now) ? now : performance.now();
    wPrev = at;
    const a = 1 - Math.exp(-dt / WHEEL_TAU);
    const mH = wRemH * a, mV = wRemV * a, mRo = wRemRo * a, mZm = wRemZm * a;
    wRemH -= mH; wRemV -= mV; wRemRo -= mRo; wRemZm -= mZm;
    wLeadH += mH; wLeadV += mV; wLeadRo += mRo; wLeadZm += mZm;
    let sH = wLeadH * a, sV = wLeadV * a, sRo = wLeadRo * a, sZm = wLeadZm * a;
    wLeadH -= sH; wLeadV -= sV; wLeadRo -= sRo; wLeadZm -= sZm;
    const more = Math.abs(wRemH) + Math.abs(wRemV) + Math.abs(wRemRo) + Math.abs(wRemZm) + Math.abs(wLeadH) + Math.abs(wLeadV) + Math.abs(wLeadRo) + Math.abs(wLeadZm) >= WHEEL_EPS;
    if (!more) {
      sH += wRemH + wLeadH; sV += wRemV + wLeadV; sRo += wRemRo + wLeadRo; sZm += wRemZm + wLeadZm;
      wStop();
    }
    if (sH || sV) turner.turn(sH, sV, at);
    if (sRo) turner.roll(sRo);
    if (sZm) zoom = clampZoom(zoom * Math.exp(sZm));
    return more;
  }

  let meshBuiltCoarse = false, meshSnapTimer = 0, lastPoseChangeAt = 0;
  onKnobsChange((changed) => {
    if ('gl3.meshLod' in changed) { meshDirty = true; request(); }
  });
  onFlagsChange((changed) => {
    if ('gl3.fastSliderMesh' in changed) { meshDirty = true; request(); }
  });

  function snapshotPrevMesh(topoSig) {
    if (prevPverts.length < pn * 3) prevPverts = new Float32Array(Math.max(prevPverts.length * 2, pn * 3));
    for (let i = 0; i < pn; i++) {
      const o12 = i * 12, o3 = i * 3;
      prevPverts[o3] = pverts[o12]; prevPverts[o3 + 1] = pverts[o12 + 1]; prevPverts[o3 + 2] = pverts[o12 + 2];
    }
    prevBalls = cachedBallDraws.map((bd) => ({ c: [bd.c[0], bd.c[1], bd.c[2]], R: bd.R }));
    prevBeads = cachedBeads.map((b) => ({ c: [b.c[0], b.c[1], b.c[2]], r: b.r }));
    prevPn = pn; prevPi = pi;
    prevTopo = topoSig;
  }

  function uploadDynBuf(target, buf, data, count, cap) {
    gl.bindBuffer(target, buf);
    if (count > cap) { gl.bufferData(target, data, gl.DYNAMIC_DRAW); return data.length; }
    if (count > 0) gl.bufferSubData(target, 0, data, 0, count);
    return cap;
  }

  function rebuildMesh(coarseMesh = false) {
    meshDirty = false;
    meshBuiltCoarse = !!coarseMesh;
    if (pn > 0 && cachedBallDraws.length > 0) {
      snapshotPrevMesh(pn * 131071 + pi * 131 + cachedBallDraws.length * 17 + cachedBeads.length);
    } else {
      prevTopo = 0; prevPn = 0; prevPi = 0;
      prevBalls = []; prevBeads = [];
    }
    pn = 0; pi = 0; faint.length = 0; faintEnds.length = 0; faintOn = false; grids.length = 0; shade = null;
    cachedBallDraws.length = 0;
    cachedBeads.length = 0;
    cutBands.length = 0;
    if (S.tubeLines) S.tubeLines.length = 0; else S.tubeLines = [];
    shape = 0;
    topoMatches = false;
    if (!S.pose) return;
    const deco = { ...(S.deco || {}), openCusps: true }, th = S.theme;
    const spikeSect = coarseMesh ? 24 : 40;
    const neckSect = coarseMesh ? 32 : 48;
    const glassSect = coarseMesh ? 20 : 40;
    const G = { room, pn: () => pn, put, tri: triPush, faint(at) { faintOn = !!at; if (at) faintEnds.push({ at, from: faint.length, n: 0 }); else if (faintEnds.length) { const f = faintEnds[faintEnds.length - 1]; f.n = faint.length - f.from; } }, sheet(...grid) { grids.push(grid); } };
    let bdIdx = 0;
    for (const p of S.pose.pieces) {
      if (p.shape === 'plate') { emitPlate(G, p, deco, th, cachedBeads); continue; }
      if (p.shape === 'tube') { emitTube(G, p, deco, th, cachedBeads); continue; }
      if (p.shape === 'model') {
        const printed = foldedPrint(torusUnfold);
        if (printed && printed.id === p.model) emitPrintedHull(G, printed);
        else emitModel(G, p, deco, th, cachedBeads);
        continue;
      }
      let bd = ballDrawPool[bdIdx];
      if (!bd) {
        bd = { c: null, R: 0, n: 0, dirCos: new Float32Array(4 * MAXE), rings: new Float32Array(4 * MAXE), lp: null };
        ballDrawPool[bdIdx] = bd;
      }
      bdIdx++;
      const n = Math.min(MAXE, p.ends.length), dirCos = bd.dirCos, rings = bd.rings;
      for (let i = 0; i < n; i++) {
        const e = p.ends[i];
        dirCos[4 * i] = e.dir[0]; dirCos[4 * i + 1] = e.dir[1]; dirCos[4 * i + 2] = e.dir[2];
        const sel = deco.selected && deco.selected.has(e.key);
        if (e.kind === 'spike') {
          dirCos[4 * i + 3] = Math.cos(e.th0);
          const c = (deco.color && deco.color(e.f)) || th.ink;                  // (a feature with no colour of its own is drawn in ink, not left out with the rest of the figure)
          rings[4 * i] = th.hi[0]; rings[4 * i + 1] = th.hi[1]; rings[4 * i + 2] = th.hi[2]; rings[4 * i + 3] = sel ? 0.1 : 0;
          _col4[0] = c[0]; _col4[1] = c[1]; _col4[2] = c[2]; _col4[3] = 1;
          if (e.cusp) {
            const hRings = hornRings(p.R, e.th0, e.h, coarseMesh);
            revolve(p.c, e.dir, hRings.solid, _col4, 7, spikeSect);
            G.faint([p.c[0] + e.dir[0] * (p.R + 0.7 * e.h), p.c[1] + e.dir[1] * (p.R + 0.7 * e.h), p.c[2] + e.dir[2] * (p.R + 0.7 * e.h)]);
            revolve(p.c, e.dir, hRings.faint, _col4, 7, spikeSect);
            G.faint(null);
          } else {
            revolve(p.c, e.dir, spikeRings(p.R, e.th0, e.h, coarseMesh), _col4, 0, spikeSect);
          }
        } else if (e.kind === 'cross') {
          dirCos[4 * i + 3] = Math.cos(e.thB);
          const c = sel ? th.hi : mirrorCol(th);
          rings[4 * i] = c[0]; rings[4 * i + 1] = c[1]; rings[4 * i + 2] = c[2]; rings[4 * i + 3] = sel ? 0.07 : 0;
          emitCrosscap(G, p, e, deco, th, cachedBeads, sel, coarseMesh);
        } else {
          dirCos[4 * i + 3] = Math.cos(e.thB);
          const c = sel ? th.hi : th.ink;
          rings[4 * i] = c[0]; rings[4 * i + 1] = c[1]; rings[4 * i + 2] = c[2]; rings[4 * i + 3] = sel ? 0.06 : 0;
          const port = e.kind === 'port', mirror = e.kind === 'mirror';
          _col4[0] = c[0]; _col4[1] = c[1]; _col4[2] = c[2]; _col4[3] = port ? 0 : Math.min(1, e.blend * 1.4);
          // Only the first row of the highlighted neck can obscure the
          // inner edge of the yellow ring on the ball. Keep its actual mesh.
          if (sel) cutBands.push({ base: pn, sectors: neckSect, port, c: p.c, R: p.R, dir: e.dir, cos: dirCos[4 * i + 3], piece: p.id });
          revolve(p.c, e.dir, neckRings(p.R, e, coarseMesh), _col4, 1, neckSect, true);
          if (mirror && e.flare && e.bell) {
            // an open funnel: no pane of glass. Beyond the rim the surface flares into a bell (figure.js, BELL), in the
            // funnel's own colour, and is left open
            const who = deco.port ? deco.port(e.key) : null, fc = (who && who.color) || th.ink;
            _col4[0] = fc[0]; _col4[1] = fc[1]; _col4[2] = fc[2]; _col4[3] = BELL_IN;
            G.sheet(pn, e.bell.rings.length, neckSect, false, true);
            revolve(p.c, e.dir, e.bell.rings, _col4, 1, neckSect, true, e.rimH, e.rimR, 0);
          } else if (mirror) {
            const g = th.glass || [0.8, 0.86, 0.92];
            _glassBuf[0].A = e.rimH - 0.012; _glassBuf[0].B = e.rimR;
            _glassBuf[1].A = e.rimH - 0.012;
            _col4[0] = g[0]; _col4[1] = g[1]; _col4[2] = g[2]; _col4[3] = 1;
            revolve(p.c, e.dir, _glassBuf, _col4, 3, glassSect);
          }
          if (!port && !mirror && e.open > 0.05) cachedBeads.push({ c: e.mark, r: 0.036 * e.open, col: sel ? th.hi : th.ink });
          if (e.kind === 'crown') emitCrown(G, p, e, deco, th, cachedBeads, sel);
        }
      }
      emitCornerBeads(p, deco, th.ink, cachedBeads);
      bd.c = p.c; bd.R = p.R; bd.n = n;
      bd.lp = deco.loop && deco.loop.piece === p.id ? deco.loop : null;
      cachedBallDraws.push(bd);
    }
    for (const t of S.pose.tubes || []) tube(t, deco, th, cachedBeads, coarseMesh, neckSect);
    piSolid = pi;
    if (faint.length) { room(0, faint.length); pidx.set(faint, pi); pi += faint.length; }
    shade = shadeOf(grids, pverts);
    // (a number for the figure's own shape, whatever its colours: for as long as it stays, only the eye has moved)
    let sig = pn * 31 + pi + 7 * cachedBeads.length;
    for (const bd of cachedBallDraws) sig = sig * 1.37 + bd.c[0] + 2 * bd.c[1] + 3 * bd.c[2] + 5 * bd.R;
    for (let o = 0, m = pn * 12; o < m; o += 12) sig += pverts[o] * 1.1 + pverts[o + 1] * 1.3 + pverts[o + 2] * 1.7;
    shape = sig;
    const curTopo = pn * 131071 + pi * 131 + cachedBallDraws.length * 17 + cachedBeads.length;
    topoMatches = !!(prevTopo && prevTopo === curTopo && prevPn === pn && prevPi === pi && cachedBallDraws.length === prevBalls.length && cachedBeads.length === prevBeads.length);
    if (!topoMatches && pn > 0) snapshotPrevMesh(curTopo);
    gl.bindVertexArray(pvao);
    pvbCap = uploadDynBuf(gl.ARRAY_BUFFER, pvb, pverts, pn * 12, pvbCap);
    prevPvbCap = uploadDynBuf(gl.ARRAY_BUFFER, prevPvb, prevPverts, pn * 3, prevPvbCap);
    pibCap = uploadDynBuf(gl.ELEMENT_ARRAY_BUFFER, pib, pidx, pi, pibCap);
    gl.bindVertexArray(null);
    const sanity = computeMeshSanity(pverts, pn, pidx, pi, S.pose);
    meshDiag = { ...sanity, glErr: 0 };
  }

  // ---- the shutter (blur3.js)
  // A frame in which only the eye has moved is the picture of a shutter held open for two frames: the figure as it
  // was at several moments of that time, added up, and those copies joined into a smear along the way each point
  // went. His note, Thu 3 Dec 2026: "the blurring lessons from the poincare disk animations should be applied to
  // surface visualizer as well". The frames were on the 60 Hz grid already (the pacer, below); a drag with a mouse
  // is kept on it too now, for as long as the hand is down (it used to draw at whatever refresh a move came on).
  // What is not smeared: a frame in which the figure's own shape changes (a slider, Cut, Join: drawn sharp, as
  // before), a view that is set and not turned (an address, Reset view, a key), and anything that goes less than
  // SMEAR_MIN px. The names are not drawn here and stay sharp, as in the pattern.
  // A slow turn (less than STEP css px in one exposure) is one moment, as fine as the canvas; a faster one is several,
  // drawn small (blur3.js says why), and stays small until it has slowed to 0.6 of that, so that a turn at about
  // that speed does not go from the one to the other and back.
  // Frames first: when the frames that follow smeared ones come late too often (five of sixty), less is drawn from
  // then on, and more is tried again a step at a time after a calm while (the guard, blur3.js). All of it comes back
  // at once when the canvas changes its size or the page sets the shutter anew.
  const guard = createGuard();
  const SMEAR_MIN = 0.35, STEP = 4;   // px: the least way that is smeared; and (css px) the way to each further moment drawn
  let shape = 0;                // a number that changes when the figure's own shape does (rebuildMesh)
  let last = null, ref = null;  // the eye at the latest frame drawn, and at the latest frame drawn before this one's time
  let smeared = false, warm = true, probe = null, draws = 0, smears = 0, lastFar = 0, lastTaps = 0, lastK = 0, lastSmall = false;
  let lastSteps = 0, lastSamples = 0;
  let coarse = false, before = null;   // (coarse: is the turn drawn small now; before: how the frame before this one was smeared, if it was, and came by the clock)
  /** The furthest that anything on the sphere the figure is framed by goes on the screen between two eyes (canvas px). */
  function travel(a, b) {
    const hw = canvas.width / 2, hh = canvas.height / 2;
    const aVP = a.VP, bVP = b.VP, tx = a.tg[0], ty = a.tg[1], tz = a.tg[2];
    let far = 0;
    for (let k = 0; k < 3; k++) {
      const ax = k === 0 ? a.r : k === 1 ? a.u : a.f;
      for (let sg = -1; sg <= 1; sg += 2) {
        const px = tx + ax[0] * sg * radius, py = ty + ax[1] * sg * radius, pz = tz + ax[2] * sg * radius;
        const aw = aVP[3] * px + aVP[7] * py + aVP[11] * pz + aVP[15];
        const bw = bVP[3] * px + bVP[7] * py + bVP[11] * pz + bVP[15];
        const axc = (aVP[0] * px + aVP[4] * py + aVP[8] * pz + aVP[12]) / aw;
        const ayc = (aVP[1] * px + aVP[5] * py + aVP[9] * pz + aVP[13]) / aw;
        const bxc = (bVP[0] * px + bVP[4] * py + bVP[8] * pz + bVP[12]) / bw;
        const byc = (bVP[1] * px + bVP[5] * py + bVP[9] * pz + bVP[13]) / bw;
        const d = Math.hypot((axc - bxc) * hw, (ayc - byc) * hh);
        if (d > far) far = d;
      }
    }
    return far;
  }
  /** Max screen-px motion of vertices/balls/beads from previous topology-matched mesh (Twist / Length). */
  function poseTravel(c) {
    if (!topoMatches) return 0;
    const VP = c.VP, hw = canvas.width * 0.5, hh = canvas.height * 0.5;
    let far = 0;
    const projShift = (ax, ay, az, bx, by, bz) => {
      const aw = VP[3] * ax + VP[7] * ay + VP[11] * az + VP[15];
      const bw = VP[3] * bx + VP[7] * by + VP[11] * bz + VP[15];
      if (Math.abs(aw) < 1e-9 || Math.abs(bw) < 1e-9) return 0;
      const axc = (VP[0] * ax + VP[4] * ay + VP[8] * az + VP[12]) / aw;
      const ayc = (VP[1] * ax + VP[5] * ay + VP[9] * az + VP[13]) / aw;
      const bxc = (VP[0] * bx + VP[4] * by + VP[8] * bz + VP[12]) / bw;
      const byc = (VP[1] * bx + VP[5] * by + VP[9] * bz + VP[13]) / bw;
      return Math.hypot((axc - bxc) * hw, (ayc - byc) * hh);
    };
    const step = Math.max(1, Math.floor(pn / 72));
    for (let i = 0; i < pn; i += step) {
      const o12 = i * 12, o3 = i * 3;
      const d = projShift(pverts[o12], pverts[o12 + 1], pverts[o12 + 2], prevPverts[o3], prevPverts[o3 + 1], prevPverts[o3 + 2]);
      if (d > far) far = d;
    }
    for (let i = 0; i < cachedBallDraws.length; i++) {
      const bd = cachedBallDraws[i], pb = prevBalls[i];
      if (!pb) continue;
      const dc = projShift(bd.c[0], bd.c[1], bd.c[2], pb.c[0], pb.c[1], pb.c[2]);
      const aw = Math.max(1e-6, Math.abs(VP[3] * bd.c[0] + VP[7] * bd.c[1] + VP[11] * bd.c[2] + VP[15]));
      const drPx = Math.abs(bd.R - pb.R) * (VP[0] * c.r[0] + VP[4] * c.r[1] + VP[8] * c.r[2]) * hw / aw;
      if (dc + drPx > far) far = dc + drPx;
    }
    for (let i = 0; i < cachedBeads.length; i++) {
      const b = cachedBeads[i], pb = prevBeads[i];
      if (!pb) continue;
      const d = projShift(b.c[0], b.c[1], b.c[2], pb.c[0], pb.c[1], pb.c[2]);
      if (d > far) far = d;
    }
    return far;
  }
  /** The eye a part t of the way from the eye a to the eye b (t beyond 1: further on, the same way), seen through the projection P. */
  function eyeBetween(a, b, t, P, slot = _camMoment) {
    const near = Math.max(0.5, Math.min(2, Math.pow(b.dist / a.dist, t)));
    const aq = a.q, bq = b.q;
    const dx = -bq[3] * aq[0] + bq[0] * aq[3] - bq[1] * aq[2] + bq[2] * aq[1];
    const dy = -bq[3] * aq[1] + bq[0] * aq[2] + bq[1] * aq[3] - bq[2] * aq[0];
    const dz = -bq[3] * aq[2] - bq[0] * aq[1] + bq[1] * aq[0] + bq[2] * aq[3];
    const dw = bq[3] * aq[3] + bq[0] * aq[0] + bq[1] * aq[1] + bq[2] * aq[2];
    const s = dw < 0 ? -1 : 1, w = Math.min(1, s * dw), l = Math.hypot(dx, dy, dz);
    let px = 0, py = 0, pz = 0, pw = 1;
    if (l >= 1e-12) {
      const ang = Math.atan2(l, w) * t, k = (s * Math.sin(ang)) / l;
      px = dx * k; py = dy * k; pz = dz * k; pw = Math.cos(ang);
    }
    let rx = pw * aq[0] + px * aq[3] + py * aq[2] - pz * aq[1];
    let ry = pw * aq[1] - px * aq[2] + py * aq[3] + pz * aq[0];
    let rz = pw * aq[2] + px * aq[1] - py * aq[0] + pz * aq[3];
    let rw = pw * aq[3] - px * aq[0] - py * aq[1] - pz * aq[2];
    const rl = Math.hypot(rx, ry, rz, rw);
    if (rl > 1e-300) { rx /= rl; ry /= rl; rz /= rl; rw /= rl; } else { rx = 0; ry = 0; rz = 0; rw = 1; }
    // matrices keeps the quaternion by reference. All moments and hull
    // endpoints must interpolate from the same, unmoved shutter opening.
    const q = slot.interpQ;
    q[0] = rx; q[1] = ry; q[2] = rz; q[3] = rw;
    _scratchTg[0] = a.tg[0] + t * (b.tg[0] - a.tg[0]);
    _scratchTg[1] = a.tg[1] + t * (b.tg[1] - a.tg[1]);
    _scratchTg[2] = a.tg[2] + t * (b.tg[2] - a.tg[2]);
    return matrices(q, a.dist * near, _scratchTg, P, slot);
  }
  /** How many steps the shutter covered after limiting a turn to one radian. */
  function cameraSteps(now, was, rho) {
    const aq = now.q, bq = was.q;
    const dx = -aq[3] * bq[0] + aq[0] * bq[3] - aq[1] * bq[2] + aq[2] * bq[1];
    const dy = -aq[3] * bq[1] + aq[0] * bq[2] + aq[1] * bq[3] - aq[2] * bq[0];
    const dz = -aq[3] * bq[2] - aq[0] * bq[1] + aq[1] * bq[0] + aq[2] * bq[3];
    const dw = aq[3] * bq[3] + aq[0] * bq[0] + aq[1] * bq[1] + aq[2] * bq[2];
    const ang = 2 * Math.atan2(Math.hypot(dx, dy, dz), Math.abs(dw)) * rho;
    return ang > 1 ? rho / ang : rho;
  }
  /** The figure as the eye c sees it, sharp: onto the canvas, or (small) into the shutter's small drawing. */
  function paint(c, small = false, first = true) {
    if (small) blur.begin(); else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    if (!S.pose) return;
    const th = S.theme;
    const lx = -c.f[0] + c.u[0] * 0.75 - c.r[0] * 0.5;
    const ly = -c.f[1] + c.u[1] * 0.75 - c.r[1] * 0.5;
    const lz = -c.f[2] + c.u[2] * 0.75 - c.r[2] * 0.5;
    const ll = Math.hypot(lx, ly, lz) || 1;
    _scratchLight[0] = lx / ll; _scratchLight[1] = ly / ll; _scratchLight[2] = lz / ll;
    // All moments of an exposure use the same mesh and inks. Uniforms stay with their
    // programs between moments. A plate has no balls, so it need never bind their shader.
    const common = (pr) => {
      gl.uniformMatrix4fv(pr.u.uVP, false, c.VP); gl.uniform3fv(pr.u.uEye, c.eye); gl.uniform3fv(pr.u.uLight, _scratchLight);
      if (first) { gl.uniform3fv(pr.u.uFront, th.front); gl.uniform3fv(pr.u.uBack, th.back); }
    };
    printMotion = null;
    if (torusUnfold?.shape && torusUnfold.shape.id === S.pose.model) {
      printPass ??= createPrintPass(gl, compile(GLSL_HEAD + PRINTED_VERTEX, patchFragment(true)), TORUS_UNIT);
      printMotion = printPass(torusUnfold, c, rectW, rectH, common, openW);
      return;
    }
    // the balls
    if (cachedBallDraws.length) {
      const bMesh = meshBuiltCoarse ? hullMesh : ballMesh;
      gl.useProgram(ball.p); common(ball);
      if (ball.u.uF) gl.uniformMatrix3fv(ball.u.uF, false, IDENT3);
      gl.uniform3fv(ball.u.uInk, th.ink); gl.uniform3fv(ball.u.uCut, th.cut || th.ink);
      gl.bindVertexArray(bMesh.vao);
      for (const bd of cachedBallDraws) {
        gl.uniform3fv(ball.u.uC, bd.c); gl.uniform1f(ball.u.uR, bd.R);
        gl.uniform1i(ball.u.uN, bd.n); gl.uniform4fv(ball.u.uDirCos, bd.dirCos); gl.uniform4fv(ball.u.uRing, bd.rings);
        const lp = bd.lp;
        gl.uniform2f(ball.u.uLoop, lp ? 1 : 0, lp ? lp.total : 0);
        if (lp) { gl.uniform3fv(ball.u.uLoopA, lp.a); gl.uniform3fv(ball.u.uLoopN, lp.n); gl.uniform4fv(ball.u.uCap, lp.cap || DEFAULT_CAP); }
        gl.drawElements(gl.TRIANGLES, bMesh.n, gl.UNSIGNED_INT, 0);
      }
    }
    // the ends (cached VBO)
    if (pi > 0) {
      gl.useProgram(patch.p); common(patch);
      if (first) {
        gl.uniform1i(patch.u.uTorus, TORUS_UNIT);
        gl.uniform1i(patch.u.uFluidTile, fluidInk);
      }
      const copies = setRollUniforms(gl, patch.u, torusUnfold?.shape ? null : torusUnfold, c, rectW, rectH, openW);
      gl.bindVertexArray(pvao);
      if (copies) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, copies);
      else gl.drawElements(gl.TRIANGLES, piSolid, gl.UNSIGNED_INT, 0);
    }
    // a bead on each rim
    if (cachedBeads.length) {
      gl.useProgram(bead.p); common(bead); gl.bindVertexArray(beadMesh.vao);
      for (const b of cachedBeads) {
        if (first || cachedBeads.length > 1) {
          gl.uniform3fv(bead.u.uC, b.c); gl.uniform1f(bead.u.uR, b.r); gl.uniform3fv(bead.u.uCol, b.col);
        }
        gl.drawElements(gl.TRIANGLES, beadMesh.n, gl.UNSIGNED_INT, 0);
      }
    }
    // What fades where an end runs on for ever, over all that stands behind it: the furthest end first, and of each end
    // only what is nearest the eye (its depth is laid first), so that it is as clear through its mirrors as through its
    // sheet.
    if (pi > piSolid) {
      const off = (f) => (f.at[0] - c.eye[0]) * c.f[0] + (f.at[1] - c.eye[1]) * c.f[1] + (f.at[2] - c.eye[2]) * c.f[2];
      gl.useProgram(patch.p); common(patch); gl.bindVertexArray(pvao);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL);
      for (const f of faintEnds.length > 1 ? faintEnds.slice().sort((a, b) => off(b) - off(a)) : faintEnds) {
        const at = 4 * (piSolid + f.from);
        gl.colorMask(false, false, false, false); gl.drawElements(gl.TRIANGLES, f.n, gl.UNSIGNED_INT, at); gl.colorMask(true, true, true, true);
        gl.enable(gl.BLEND); gl.drawElements(gl.TRIANGLES, f.n, gl.UNSIGNED_INT, at); gl.disable(gl.BLEND);
      }
      gl.depthFunc(gl.LESS);
    }
    gl.bindVertexArray(null);
  }
  /** One exposure, from the eye `start` to the eye `cam`: K moments of it drawn (small, or the one as fine as the canvas) and added up, and joined along each point's way. */
  function drawHullSpheres(mesh, list, prevList, isBall, usePosePrev, u) {
    if (!list.length) return;
    gl.bindVertexArray(mesh.vao);
    for (let i = 0; i < list.length; i++) {
      const cur = list[i], pb = usePosePrev ? prevList[i] : null;
      const r = isBall ? cur.R : cur.r;
      const pr = pb ? (isBall ? pb.R : pb.r) : r;
      gl.uniform4f(u.uBall, cur.c[0], cur.c[1], cur.c[2], r);
      gl.uniform4f(u.uPrevBall, pb ? pb.c[0] : cur.c[0], pb ? pb.c[1] : cur.c[1], pb ? pb.c[2] : cur.c[2], pr);
      gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0);
    }
  }
  // Save the cameras actually painted. Interpolation scratch is reused
  // during the exposure, so replaying it later can give a different path.
  const exposureVP = Array.from({ length: MOST }, () => new Float32Array(16));
  function drawHullScene(end, start, clear, scale, small, usePosePrev = false) {
    const u = blur.prog.u;
    if (printMotion) {
      // The camera-dependent alignment changes within each segment.
      // Keep the mesh at its painted Unfold time for both endpoints.
      end = printedHullCamera(printMotion.frame, end, printMotion.to);
      start = printedHullCamera(printMotion.frame, start, printMotion.from);
    }
    if (small) blur.hullSmall(end, start.VP, clear, scale);
    else blur.hull(end, start.VP, usePosePrev && !printMotion, clear, scale);
    if (printMotion) {
      gl.uniform4f(u.uBall, 0, 0, 0, 0);
      printMotion.draw();
      return;
    }
    drawHullSpheres(hullMesh, cachedBallDraws, prevBalls, true, usePosePrev, u);
    if (pi > 0) { gl.uniform4f(u.uBall, 0, 0, 0, 0); gl.bindVertexArray(pvao); gl.drawElements(gl.TRIANGLES, pi, gl.UNSIGNED_INT, 0); }
    drawHullSpheres(beadMesh, cachedBeads, prevBeads, false, usePosePrev, u);
  }
  function expose(start, K, taps, small, usePosePrev = false) {
    if (small && K >= 2 && !usePosePrev && blur.perMoment) {
      // Per-moment arc-hull gather in linear RGBA16F: each moment k smears ONLY its own picture along its own
      // local 1/K velocity (no cross-time depth overwriting on turning flanks, no chord sagitta gaps at tips).
      const sq = start.q, cq = cam.q;
      const dotQ = sq && cq ? Math.min(1, Math.abs(sq[0] * cq[0] + sq[1] * cq[1] + sq[2] * cq[2] + sq[3] * cq[3])) : 1;
      const parts = momentHullParts(K, 2 * Math.acos(dotQ));
      if (perfHooks) perfHooks.startSpan(spanDraw);
      try {
        let segA = start;
        for (let k = 0; k < K; k++) {
          const moment = eyeBetween(start, cam, (k + 0.5) / K, cam.P, _camMoment);
          const segB = k === K - 1 ? cam : eyeBetween(start, cam, (k + 1) / K, cam.P, (k & 1) ? _camSeg1 : _camSeg0);
          if (K >= 4) exposureVP[k].set(moment.VP);
          paint(moment, true, k === 0);
          blur.resolve();
          if (parts === 2) {
            drawHullScene(moment, segA, true, 2, true);
            drawHullScene(segB, moment, false, 2, true);
          } else {
            drawHullScene(segB, segA, true, 1, true);
          }
          gl.bindVertexArray(null);
          blur.gatherMoment(taps, k);
          segA = segB;
        }
      } finally {
        if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish);
      }
      if (perfHooks) perfHooks.startSpan(spanBlur);
      try {
        blur.present(K);
      } finally {
        if (perfHooks) perfHooks.endSpan(spanBlur, gl3Finish);
      }
      return;
    }
    if (perfHooks) perfHooks.startSpan(spanDraw);
    try {
      for (let k = 0; k < K; k++) {
        const moment = eyeBetween(start, cam, (k + 0.5) / K, cam.P, _camMoment);
        if (K >= 4) exposureVP[k].set(moment.VP);
        paint(moment, small, k === 0);
        if (small) blur.end(k, K); else blur.take();
      }
    } finally {
      if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish);
    }
    if (perfHooks) perfHooks.startSpan(spanBlur);
    try {
      const sq = start.q, cq = cam.q;
      const dotQ = sq && cq ? Math.min(1, Math.abs(sq[0] * cq[0] + sq[1] * cq[1] + sq[2] * cq[2] + sq[3] * cq[3])) : 1;
      const segs = hullSegmentCount(K, 2 * Math.acos(dotQ), usePosePrev);
      if (segs <= 1) {
        drawHullScene(cam, start, true, 1, false, usePosePrev);
        gl.bindVertexArray(null);
        blur.gather(taps, K, small, K);
      } else {
        // Segmented arc hull: cover the curved path of each 1/segs step and encode the exact 1/K local tangent
        // displacement so fast-spinning tips stay inside wayFbo with no chord sagitta gap or detached end slivers.
        const stepScale = segs / K;
        let prev = start;
        for (let m = 0; m < segs; m++) {
          const next = m === segs - 1 ? cam : eyeBetween(start, cam, (m + 1) / segs, cam.P, (m & 1) ? _camSeg1 : _camSeg0);
          drawHullScene(next, prev, m === 0, stepScale, false);
          prev = next;
        }
        gl.bindVertexArray(null);
        blur.gather(taps, K, small, 1);
      }
    } finally {
      if (perfHooks) perfHooks.endSpan(spanBlur, gl3Finish);
    }
  }
  /**
   * What the shutter did at the latest frame: was it smeared (blurActive), how far anything went (travel, canvas px),
   * in how many moments and taps, and were the moments drawn small (small; size: how small). most, fine: what the
   * guard on late frames allows now (the most moments; is a slow turn drawn as fine as the canvas).
   */
  S.blurInfo = () => ({ ok: blur ? blur.ok : S.ok, many: blur ? blur.many : false, blurActive: smeared, screenFixed: screenFixed(), travel: lastFar, moments: lastK, taps: lastTaps,
    steps: lastSteps, samples: lastSamples, small: lastSmall, size: blur ? [blur.mw, blur.mh] : [0, 0], most: guard.most, fine: guard.fine, away: guard.away, shutter: pacer.getConfig().shutter, draws, smears });
  // Call just after drawing. Only a camera turn with four or more
  // moments can leave the repeated outline this probe can identify.
  S.probeAlias = (t, done, dark = false) => {
    if (!aliasProbe || !smeared || lastK < 4 || veiled || viewSet || !pn || !aliasProbe.ready(t)) return false;
    const w = canvas.width, h = canvas.height, pose = S.pose, epoch = aliasEpoch;
    if (lastFar * rectW < 6 * (lastK - 1) * w) return false;
    const track = upperTrack(pverts, pn, exposureVP, lastK, w, h, w / rectW);
    return aliasProbe.sample(t, track, dark, () => !veiled && epoch === aliasEpoch && pose === S.pose
      && !meshDirty && w === canvas.width && h === canvas.height, done);
  };
  /** The pace and the shutter, as the page sets them for the pattern: { rate: '60hz' | 'native', shutter: 0 to 2 (frames) }; and `moments`, the most drawn for one exposure (1 to MOST). Whatever the guard on late frames had taken away is given back. */
  S.setMotion = (cfg) => { pacer.setConfig(cfg); guard.reset(cfg && Number.isFinite(cfg.moments) ? cfg.moments : undefined); request(); return pacer.snapshot(); };
  // For the checks. S.expose(to) draws the view `to` sharp, now; S.expose(to, from) draws it as the shutter shows
  // it when the eye was at `from` as it opened. S.viewBetween(a, b, s): the view a part s of the way from a to b.
  /** The marks at the latest frame (for the checks): how many were drawn as a smear, and the longest way, css px. */
  S.markInfo = () => ({ smeared: smearedMarks, longest: longestMark, min: MARK_SMEAR_MIN, size: MARK_SIZE, faintest: MARK_FAINTEST });
  S.expose = (to, from = null) => { S.view = to; probe = from; S.render(performance.now()); };
  /** The corners of the figure's mirrors (for the checks): the order of each, its colour, where it stands, and how large its bead is. */
  S.cornersAt = () => cornersNow().flat().filter((q) => !q.end).map((q) => ({ order: q.order, rgb: q.who && q.who.color ? q.who.color.map((v) => Math.round(255 * v)) : null, at: q.at, r: CORNER_BEAD }));
  S.viewBetween = (a, b, s) => {
    const qa = viewOf(a.az, a.el, a.roll || 0), qb = viewOf(b.az, b.el, b.roll || 0);
    return { ...azElRollOf(qunit(qmul(qpow(qmul(qb, qconj(qa)), s), qa))), zoom: a.zoom * Math.pow(b.zoom / a.zoom, s) };
  };

  let lastPoseAt = 0, poseIdleTicks = 0;
  let wantTick = false, lastRenderedAt = -1;
  const POSE_GRACE_MS = 45;
  const poseGraceActive = (at) => lastPoseAt > 0 && at >= lastPoseAt && (at - lastPoseAt) < POSE_GRACE_MS && poseIdleTicks < 8;
  const isEasing = () => Math.abs(goal.r - radius) > 1e-4 || Math.abs(goal.c[0] - target[0]) > 1e-4 || Math.abs(goal.c[1] - target[1]) > 1e-4 || Math.abs(goal.c[2] - target[2]) > 1e-4;
  const isHeld = () => pts.size > 0 && moved > 5;
  const isAnim = () => wheeling || !!run || isEasing() || isHeld();

  const idleSurface = () => {
    lastPoseAt = 0; poseIdleTicks = 0;
    if (onIdle) onIdle();
  };

  function draw(now, fromRaf = false, extPace = null) {
    wantTick = false;
    const at = Number.isFinite(now) ? now : performance.now();
    let dtOverrideMs = NaN, pace = extPace;
    if (fromRaf) {
      const easing = isEasing();
      // (a hand that is down and has begun to drag: the frames keep to their grid for as long as it is down)
      const held = isHeld();
      const anim = wheeling || !!run || easing || held;
      const poseGrace = poseGraceActive(at);
      // (every frame waits for its turn on the page's grid, the sharp one that follows a smeared one too: the pace that
      //  the page's loop hands S.tick)
      const p = extPace;
      if (!p.draw) {
        if (anim || dirty || smeared || poseGrace) alive();
        else idleSurface();
        return;
      }
      if (!dirty && !wheeling && !run && !easing && !smeared) {              // (a hand that holds still: its turn passes, and nothing is drawn)
        if (held) {
          if (onIdle) onIdle();
          alive();
        } else if (poseGrace) {
          poseIdleTicks++;
          if (onStill) onStill(at);                                       // (the frame clock came, and nothing was drawn: the frame after it is not late for that)
          alive();
        } else {
          idleSurface();
        }
        return;
      }
      dtOverrideMs = p.stepSec * 1000;
      // (did this frame come on time after a smeared one?)
      // (and how many frames of the grid after it: the guard tells a slow card from frames late whatever is drawn)
      if (before && !p.fresh) guard.heed(before, p.gap > p.div, p.gap / p.div);
    }
    before = null;
    dirty = false;
    lastRenderedAt = at;
    ensureSize();
    const wasMoving = isAnim();
    stepRun(now, dtOverrideMs);
    const stillWheeling = stepWheel(now, dtOverrideMs);
    // ease the frame
    const k = 0.18;
    let moving = stillWheeling || !!run;
    for (let i = 0; i < 3; i++) { const d = goal.c[i] - target[i]; if (Math.abs(d) > 1e-4) { target[i] += d * k; moving = true; } else target[i] = goal.c[i]; }
    { const d = goal.r - radius; if (Math.abs(d) > 1e-4) { radius += d * k; moving = true; } else radius = goal.r; }
    cam = matrices();
    if (veiled) {
      // (the sheet over the figure is seen through this camera: unfoldview.js, syncEye. It is told where the eye
      // stands now (onChange), and the figure is left as it was last drawn: no mesh, no drawing, no marks. A mesh
      // that is stale stays so until the figure is seen again, and that frame is drawn sharp, with no smear from
      // where the eye was.)
      veiledFrames++;
      last = ref = null; smeared = coarse = false; probe = null; viewSet = true;
      S.times.meshMs = 0; S.times.drawMs = 0; S.times.labelMs = 0;
      onChange();
      if ((fromRaf || extPace) && (wasMoving || moving) && onFrame) onFrame(at, pace);
      if (moving) { lastPoseAt = 0; poseIdleTicks = 0; request(); }
      else if (pts.size > 0 && moved > 5) alive();
      else idleSurface();
      return;
    }
    if (!ensureGl()) {
      last = ref = null; smeared = coarse = false; probe = null;
      S.times.meshMs = 0; S.times.drawMs = 0; S.times.labelMs = 0;
      idleSurface();
      return;
    }
    if (!progsReady) {
      idleSurface();
      return;
    }
    if (!S.pose) {
      if (perfHooks) perfHooks.startSpan(spanDraw);
      try { paint(cam); } finally { if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish); }
      last = ref = null; smeared = coarse = false; probe = null;
      S.times.meshMs = 0; S.times.drawMs = 0; S.times.labelMs = 0;
      idleSurface(false);
      return;
    }
    if (cuff !== cuffTo) {
      if (cuffAt < 0) cuffAt = at;
      const u = Math.min(1, Math.max(0, (at - cuffAt) / CUFF_MS));
      cuff = u >= 1 ? cuffTo : cuffFrom + (cuffTo - cuffFrom) * u * u * (3 - 2 * u);
      meshDirty = true;
      if (cuff !== cuffTo) request();
    }
    const knobCoarse = knob('gl3.meshLod') === 'coarse';
    const allowFastSlider = stage3GpuClass !== 'desktop_high';
    const wantCoarse = knobCoarse || (allowFastSlider && !!flag('gl3.fastSliderMesh') && meshDirty && (fromRaf || !!extPace) && lastPoseChangeAt > 0 && at >= lastPoseChangeAt && (at - lastPoseChangeAt) < 120);
    const hadMesh = meshDirty || (meshBuiltCoarse !== wantCoarse && !meshDirty && (knobCoarse || (!fromRaf && !extPace)));
    const tMesh0 = hadMesh ? performance.now() : 0;
    if (hadMesh) {
      if (meshDirty) lastPoseChangeAt = at;
      if (meshSnapTimer) { clearTimeout(meshSnapTimer); meshSnapTimer = 0; }
      if (perfHooks) perfHooks.startSpan(spanMesh);
      try {
        rebuildMesh(wantCoarse);
        S.times.meshMs = performance.now() - tMesh0;
      } finally {
        if (perfHooks) perfHooks.endSpan(spanMesh, gl3Finish);
      }
      if (wantCoarse && !knobCoarse) {
        meshSnapTimer = setTimeout(() => {
          meshSnapTimer = 0;
          lastPoseChangeAt = 0;
          if (meshBuiltCoarse && knob('gl3.meshLod') !== 'coarse') { meshDirty = true; request(); }
        }, 150);
      }
    } else {
      S.times.meshMs = 0;
    }
    const tDraw0 = performance.now();
    // the shutter: from where the eye was at the frame before, if nothing but the eye has moved since
    const w = canvas.width, h = canvas.height, cfg = pacer.getConfig();
    if (blur.w && (blur.w !== w || blur.h !== h)) guard.reset();
    if (last && at - last.t > 2) ref = last;                                // (a frame drawn twice over is measured from the frame before it both times)
    if (viewSet) ref = null;
    const isThumb = Math.min(rectW, rectH) < 350;
    const camMoved = !!(ref && (ref.q !== cam.q || ref.dist !== cam.dist || ref.tg[0] !== cam.tg[0] || ref.tg[1] !== cam.tg[1] || ref.tg[2] !== cam.tg[2]));
    const poseChangedBlur = !!(hadMesh && ref && topoMatches && ref.shape !== shape);
    const canStartBlur = !!(probe || (cfg.shutter > 0 && ref && ref.w === w && ref.h === h && ((ref.shape === shape && camMoved) || poseChangedBlur)));
    if (canStartBlur || (!hadMesh && !isThumb && (warm || (blur.w > 0 && (blur.w !== w || blur.h !== h))))) {
      blur.size(w, h, rectW, rectH);
    }
    let start = null, taps = 12, far = 0, K = 1, small = false, usePosePrev = false, steps = 1;
    const warming = warm && !probe && !hadMesh && !isThumb && blur.ok;
    if (warm && hadMesh && !isThumb && !moving && !isAnim()) {
      setTimeout(() => { if (warm && !dirty && !moving && !isAnim() && S.pose && Math.min(rectW, rectH) >= 350) request(); }, 180);
    }
    if (!blur.ok || warming || screenFixed()) start = null;
    else if (probe) { coarse = false; start = matrices(viewOf(probe.az, probe.el, probe.roll || 0), (cam.dist * zoom) / clampZoom(probe.zoom), cam.tg, cam.P, _camStart); far = travel(cam, start); if (far < SMEAR_MIN) start = null; }
    else if (canStartBlur) {
      const fT = pacer.frameMs() / 1000;
      let stepSec, openSec;
      if (pace) { stepSec = pace.stepSec; openSec = pace.openSec; taps = pace.taps; }
      else { const n = Math.round((at - ref.t) / 1000 / fT); stepSec = (n >= 1 && n <= 6 ? n : 1) * fT; openSec = Math.max(cfg.shutter * fT, stepSec); taps = openSec > 1.5 * fT ? 12 : 8; }
      if (stepSec > 1e-6 && openSec > 0) {
        steps = camMoved ? cameraSteps(cam, ref, openSec / stepSec) : openSec / stepSec;
        const s0 = camMoved ? eyeBetween(cam, ref, steps, cam.P, _camStart) : cam;
        const pFar = poseChangedBlur ? poseTravel(cam) * (openSec / stepSec) : 0;
        far = Math.max(camMoved ? travel(cam, s0) : 0, pFar);
        if (far >= SMEAR_MIN) { start = s0; usePosePrev = poseChangedBlur; }
      }
    }
    if (start) {
      // (one moment for every STEP css px that anything goes, where moments can be added up at all; and small ones)
      const step = STEP * Math.max(1, w / Math.max(1, rectW));
      K = !usePosePrev && blur.many ? Math.max(1, Math.min(guard.most, Math.ceil(far / step))) : 1;
      small = coarse = !usePosePrev && blur.small && (K >= 2 || !guard.fine || (coarse && far >= 0.6 * step));
      taps = gatherTapCount(taps, far, K, small, blur.mw, w);
    } else coarse = false;
    gpuFence.poll();
    if (warming) {
      // (the first frame goes through every pass, with no way to go, and ends as the sharp frame it is: all is made ready before the first swipe)
      if (blur.small) expose(cam, blur.many ? 2 : 1, 12, true);
      expose(cam, 1, 12, false);
      warm = false;
    } else if (start) {
      expose(start, K, taps, small, usePosePrev);
    } else {
      if (perfHooks) perfHooks.startSpan(spanDraw);
      try { paint(cam); } finally { if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish); }
    }
    gpuFence.push();
    gpuFrameSeq += 1;
    smeared = !!start;
    if (smeared && pace) before = { K, small };
    probe = null; viewSet = false;
    const nextLast = ref === _lastA ? _lastB : _lastA;
    nextLast.q = cam.q; nextLast.dist = cam.dist;
    nextLast.tg[0] = cam.tg[0]; nextLast.tg[1] = cam.tg[1]; nextLast.tg[2] = cam.tg[2];
    nextLast.t = at; nextLast.shape = shape; nextLast.w = w; nextLast.h = h;
    last = nextLast;
    draws++; if (smeared) smears++;
    lastFar = far; lastTaps = start ? taps : 0; lastK = start ? K : 0; lastSmall = !!start && small;
    // Each picture is sampled over its own fraction of the exposure. With
    // no geometry in the motion pass the gather can only repeat that picture.
    lastSteps = start ? steps : 0;
    lastSamples = lastK * (printMotion || pi || cachedBallDraws.length || cachedBeads.length ? taps : 1);
    const tLabel0 = performance.now();
    S.times.drawMs = tLabel0 - tDraw0;
    if (perfHooks) perfHooks.startSpan(spanLabels);
    try {
      smearVP = start ? start.VP : null;
      placeLabels(moving || smeared);
      S.times.labelMs = performance.now() - tLabel0;
    } finally {
      if (perfHooks) perfHooks.endSpan(spanLabels, NOOP_GPU);
    }
    const hadTile = tileDirty && (S.pose.model === 'torus' || (torusUnfold?.shape && torusUnfold.shape.id === S.pose.model));
    tileDirty = false;
    onChange();
    const activeMotion = wasMoving || moving || smeared || hadMesh || hadTile;
    if ((fromRaf || extPace) && activeMotion && onFrame) onFrame(at, pace);
    if (hadMesh || hadTile) { lastPoseAt = at; poseIdleTicks = 0; }
    else if (moving || smeared) { lastPoseAt = 0; poseIdleTicks = 0; }
    if (moving || smeared) request();
    else if (pts.size > 0 && moved > 5) alive();
    else if (poseGraceActive(at)) alive();
    else idleSurface();
  }
  /** A frame is asked for: alive() one more turn of the loop (a hand is down, and the grid is kept); request() one in which there is something to draw. */
  function alive() {
    wantTick = true;
    loop.request('surface');
  }
  function request() { dirty = true; alive(); }
  S.loopState = (at) => ({
    wantTick,
    dirty,
    animating: isAnim(),
    autonomous: !!run && pts.size === 0,
    smeared,
    grace: poseGraceActive(at),
  });
  S.tick = (now, pace) => {
    if (!wantTick) return false;
    // (drawn at this time already: the browser gave two turns of the loop one time. What was asked for stays asked for,
    //  and has the next turn. It was dropped here, and a handle's cuffs stopped at their first step)
    if (Number.isFinite(now) && lastRenderedAt === now) return true;
    draw(now, true, pace);
    return wantTick;
  };
  S.render = (now, pace = null) => {
    wantTick = false;
    if (!pace) idleSurface();
    draw(now, false, pace);
  };
  S.request = request;
  /**
   * Unfold's sheet stands over the figure (on), or the figure is seen again. While it is veiled the stage's eye
   * goes on: a hand turns it, a wheel zooms it, a run carries it on, a frame set is held; and the figure is not
   * drawn. S.veiled(): is it, and how many frames went by with nothing drawn.
   */
  S.veil = (on) => {
    on = !!on;
    if (veiled === on) return;
    veiled = on; aliasEpoch++;
    if (!on) { viewSet = true; request(); }
  };
  S.veiled = () => ({ on: veiled, frames: veiledFrames });
  // Sample only on request, from a settled sharp Surface. Never compare
  // the open seam of a cut handle to the silhouette of a closed one.
  S.handleStats = () => {
    if (!cam || !S.pose?.tubes?.length || !S.tubeLines.length || veiled || dirty || meshDirty || sizeDirty
      || smeared || isAnim() || cuff || cuffTo) return null;
    const handleErrorPx = handleSilhouetteError(S.pose.tubes, pverts, pn, cachedBallDraws, cachedBeads, cam.VP, rectW, rectH);
    return handleErrorPx === null ? null : { handleErrorPx, handleSegments: 2 * (S.tubeLines[0].line.length - 1) };
  };
  S.cutBandInfo = () => {
    if (!cam || !S.pose || !cutBands.length || veiled || dirty || meshDirty || sizeDirty
      || viewSet || meshBuiltCoarse || smeared || isAnim()) return null;
    const { eye } = cam;
    return cutBandStats(cutBands, pverts, ico, eye, project, rectW, rectH, canvas.width / rectW,
      (p, b) => labelCovered(eye[0], eye[1], eye[2], p[0], p[1], p[2], S.pose.pieces, S.pose.tubes, b.piece));
  };
  S.wheeling = () => wheeling || !!run || smeared;
  S.setPose = (pose, deco, opts = null) => { S.pose = pose; if (deco) S.deco = deco; meshDirty = true; if (!opts || !opts.defer) request(); };
  S.setTheme = (t) => { Object.assign(S.theme, t); meshDirty = true; request(); };
  /** The handles' cuffs come (on) or go, in CUFF_MS; at once with `now`. S.cuff(): how far they are out, and where they are going. */
  S.setCuff = (on, now = false) => {
    const to = on ? 1 : 0;
    if (to === cuffTo && !(now && cuff !== to)) return;
    cuffFrom = cuff; cuffTo = to; cuffAt = -1;
    if (now) cuff = to;
    meshDirty = true; request();
  };
  S.cuff = () => ({ at: cuff, to: cuffTo, ms: CUFF_MS });
  // (opts.cut: a frame set at a stroke by what is no motion of the eye, as Unfold's scrubber sets it, where it differs
  // from the frame held: the next frame is drawn sharp, with no smear from where the eye was)
  S.frame = (c, r, immediate = false, opts = null) => {
    goal = { c: c.slice(), r };
    if (immediate) {
      if (opts && opts.cut && (radius !== r || target[0] !== c[0] || target[1] !== c[1] || target[2] !== c[2])) viewSet = true;
      target = c.slice();
      radius = r;
    } else if (r > radius * 1.65 && !isAnim()) {
      radius = Math.max(radius, r * 0.85);
    }
    if (!opts || !opts.defer) request();
  };
  /**
   * The eye as it stands now, for a picture laid over this one and seen through the same camera (unfoldview.js):
   * the view (S.q), what it looks at and how wide (the frame as eased so far), the zoom, the angle of view and the
   * room left round the frame. dist = radius * fit * margin / sin(fov / 2) / zoom, fit = max(1, height / width).
   */
  S.camera = () => ({ q: turner.q.slice(), target: target.slice(), radius, zoom, fov: FOV, margin: 1.02, openAspect: (openW > 2 ? openW : rectW) / Math.max(1, rectH), shiftX });
  S.resetView = () => { idleSurface(); run = null; wStop(); S.view = EYE0; request(); };
  S.zoomBy = (factor) => {
    if (!Number.isFinite(factor) || !(factor > 0)) return;
    wRemZm += Math.log(factor);
    run = null;
    if (!wheeling) { wheeling = true; wPrev = 0; }
    request();
  };
  S.stop = () => {
    if (meshSnapTimer) { clearTimeout(meshSnapTimer); meshSnapTimer = 0; }
    if (meshBuiltCoarse) meshDirty = true;
    wantTick = false;
    dirty = false;
    run = null;
    wStop();
    pts.clear();
    trail = [];
    gForget();
    target = goal.c.slice();
    radius = goal.r;
    smeared = false;
    coarse = false;
    before = null;
    last = ref = null;
    probe = null;
    idleSurface();
  };

  // ---- picking: the end or visible feature label under a tap
  S.pick = (x, y, opts = null) => {
    if (!S.pose || !cam) return null;
    ensureSize();
    const labelBoxes = [];
    if (labels.size > 0) {
      const r = getRect();
      for (const [k, el] of labels) {
        const c = el._c;
        if (!wantLabels.has(k) || !c || c.vis === false || !c.end || !Number.isFinite(c.rawX + c.rawY)) continue;
        let left, top, right, bottom;
        const lb = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
        if (lb && lb.width > 0 && lb.height > 0) {
          left = lb.left - r.left; top = lb.top - r.top; right = lb.right - r.left; bottom = lb.bottom - r.top;
        } else {
          const hw = (c.estW || 24) * 0.5, hh = (c.estH || 18) * 0.5;
          left = c.rawX - hw; top = c.rawY - hh; right = c.rawX + hw; bottom = c.rawY + hh;
        }
        labelBoxes.push({ key: k, end: c.end, left, top, right, bottom, depth: Number.isFinite(c.depth) ? c.depth : 1e6, away: !!c.away });
      }
    }
    return pickFeature(x, y, { pose: S.pose, cam, rectW, rectH, fov: FOV, tubeLines: S.tubeLines, project, labelBoxes, touch: !!(opts && opts.touch) });
  };

  // ---- turning: drag, two fingers on a trackpad (sliding, and in Safari turning), pinch, a finger on the glass
  // A finger or pencil on a touch screen turns the figure as two fingers sliding on a trackpad do. What it asks for
  // goes into the same store (wRem...) and is played out by the same filter (stepWheel), and when it lets go while it
  // moves the figure runs on and slows down, as a swipe on a trackpad does with the system's momentum. A mouse drags
  // strictly 1:1 while held down, and when let go while moving continues with the same inertia (RUN_TAU = 500 ms).
  // Two fingers on the glass pinch to zoom and turn to turn, as on Safari's trackpad
  // (the turn after TWIST_SLACK: two fingers that pinch turn a little without meaning to).
  // Every one of them turns the figure through the turner (turn.js): a move of the hand to the right or down takes
  // the front of the figure that way, about the axis of the screen across the move, with no wall anywhere; a twist
  // of two fingers turns the picture as the fingers turn.
  // The run: the pointer's mean speed over its last 90 ms, by the share release.js gives of it: all where the hand
  // let go as it moved at one speed, less where it was slowing down, less the longer it had stood before it let go
  // (his note of Sun 6 Dec 2026, 13:03: "it basically stops and then starts going again"; until then the mean
  // speed, whole, after any rest under 70 ms). None where that is slower than RUN_MIN px a ms; RUN_MAX at most. It
  // falls to 1/e in RUN_TAU ms: 0.998 a millisecond, the rate of a scroll on the iPad. A
  // pointer that comes down stops the figure where it is, and that touch/click chooses nothing, unless the figure was
  // all but at rest (slower than CATCH_SPEED px a ms, with less than CATCH_LEFT px of its way still to be played out):
  // a tap/click on a figure that looks still chooses normally. None where motion is to be reduced.
  const pts = new Map();
  const TURN = SPIN_TURN, RUN_TAU = SPIN_TAU, RUN_MIN = SPIN_MIN, RUN_MAX = SPIN_MAX, RUN_END = SPIN_END, CATCH_SPEED = SPIN_CATCH, CATCH_LEFT = 12, TWIST_SLACK = 0.12, TWIST_APART = 48, PINCH_SLACK = 0.045, PINCH_SLACK_TWIST = 0.08;
  const ZOOM_RUN_TAU = 250, SPIN_MAX_W = (2 * Math.PI) / RUN_TAU, ZOOM_RUN_MAX = Math.LN2 / ZOOM_RUN_TAU;
  const TAIL_V = 3 * RUN_END;
  const sTailInt = (u) => u - u * u + (u * u * u) / 3;
  const sTailVel = (u) => { const w = 1 - u; return w * w; };
  function stepTail(speed, dt, tau, key) {
    const k = Math.exp(-dt / tau);
    if (!run[key] && speed * k > TAIL_V) return { k, far: tau * (1 - k) };
    const first = !run[key] && speed > TAIL_V ? Math.min(dt, tau * Math.log(speed / TAIL_V)) : 0;
    const u0 = run[key] || 0, duration = 2 * tau;
    const u1 = Math.min(1, u0 + (dt - first) / duration);
    const end = Math.exp(-first / tau), gain = end / sTailVel(u0);
    run[key] = u1;
    return {
      far: tau * (1 - end) + gain * duration * (sTailInt(u1) - sTailInt(u0)),
      k: gain * sTailVel(u1),
    };
  }
  const calm = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let moved = 0, crossed = false, lastDeadPt = null, pinch0 = 0, downAt = null, run = null, trail = [], caught = false, pinchD = 0, pinchA = null, twistGone = 0, twistOn = false, pinchGone = 0, pinchOn = false, many = false, twin = null, twinGo = null;
  const kick = () => { if (!wheeling) { wheeling = true; wPrev = 0; } request(); };
  stopMotion = () => { run = null; twinGo = null; wStop(); if (onIdle) onIdle(); };
  canvas.addEventListener('pointerdown', (ev) => {
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the drag works without */ }
    const soft = ev.pointerType === 'touch', busy = !!run || wheeling;
    const runSpeed = run ? (run.turn ? Math.max(Math.abs(run.w) * run.r, Math.abs(run.z) * run.r) : Math.hypot(run.vx, run.vy)) : 0;
    const fast = runSpeed > CATCH_SPEED || (Math.abs(wRemH) + Math.abs(wRemV) + Math.abs(wLeadH) + Math.abs(wLeadV)) / TURN > CATCH_LEFT || Math.abs(wRemRo) + Math.abs(wLeadRo) > 0.05 || Math.abs(wRemZm) + Math.abs(wLeadZm) > 0.05;
    if (busy) { lastPoseAt = 0; poseIdleTicks = 0; run = null; wStop(); if (onIdle) onIdle(); request(); }   // (it stops where it is)
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft, pen: ev.pointerType === 'pen', x0: ev.clientX, y0: ev.clientY });
    // (a hand that comes down begins its stroke anew: turn.js)
    if (pts.size === 1) { moved = 0; crossed = false; caught = busy && fast; many = false; twin = null; twinGo = null; rectDirty = true; turner.rest(); const t = performance.now(), s = stampOf(ev); downAt = { x: ev.clientX, y: ev.clientY, t }; lastDeadPt = { x: ev.clientX, y: ev.clientY, t, s }; trail = [lastDeadPt]; }
    if (pts.size === 2) {
      many = true;
      const ids = [...pts.keys()], a = pts.get(ids[0]), b = pts.get(ids[1]);
      pinchD = Math.hypot(a.x - b.x, a.y - b.y); pinch0 = pinchD / zoom; pinchA = null;
      twistGone = 0; twistOn = false; pinchGone = 0; pinchOn = false; trail = []; twinGo = null;
      if (a.soft && b.soft) {
        twin = { ids, tracker: createTwinTracker() };
        twin.tracker.mark(a.x, a.y, b.x, b.y, performance.now());
      } else {
        twin = null;
      }
    }
  });
  canvas.addEventListener('pointermove', (ev) => {
    const p = pts.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    p.x = ev.clientX; p.y = ev.clientY;
    if (pts.size === 1) {
      // (a pen's way is how far it is from where it came down: its tip trembles, and a tap of it is a tap. pattern-gestures.js)
      if (p.pen) moved = Math.max(moved, Math.abs(p.x - p.x0) + Math.abs(p.y - p.y0)); else moved += Math.abs(dx) + Math.abs(dy);
      if (moved <= 5) {
        lastDeadPt = { x: p.x, y: p.y, t: performance.now(), s: stampOf(ev) };
        return;
      }
      if (!crossed) {
        crossed = true;
        trail = lastDeadPt ? [lastDeadPt] : [];
      }
      const t = performance.now();
      trail.push({ x: p.x, y: p.y, t, s: stampOf(ev) });
      while (trail.length > 2 && t - trail[0].t > 120) trail.shift();
      if (p.soft) {
        wRemH += dx * TURN; wRemV += dy * TURN; kick();
      } else {
        turner.turn(dx * TURN, dy * TURN, t); request();
      }
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      moved = 99;
      if (a.soft && b.soft) {
        // (how the two fingers stand to one another, clockwise on the screen; not read while they are close together)
        const ang = d > TWIST_APART ? Math.atan2(b.y - a.y, b.x - a.x) : null;
        if (ang !== null && pinchA !== null) {
          let da = ang - pinchA;
          da -= 2 * Math.PI * Math.round(da / (2 * Math.PI));
          if (twistOn) wRemRo -= da;                                       // (clockwise on the screen: the picture turns clockwise)
          else { twistGone += da; if (Math.abs(twistGone) > TWIST_SLACK) twistOn = true; }
        }
        pinchA = ang;
        if (d > 1 && pinchD > 1) {
          const dZm = Math.log(d / pinchD);
          if (pinchOn) {
            wRemZm += dZm;
          } else {
            pinchGone += dZm;
            const thr = twistOn ? PINCH_SLACK_TWIST : PINCH_SLACK;
            if (Math.abs(pinchGone) > thr) {
              pinchOn = true;
              wRemZm += pinchGone;
              pinchGone = 0;
            }
          }
        }
        pinchD = d;
        if (twin && twin.ids.includes(ev.pointerId)) {
          const pa = pts.get(twin.ids[0]), pb = pts.get(twin.ids[1]);
          if (pa && pb) twin.tracker.mark(pa.x, pa.y, pb.x, pb.y, performance.now(), ev.pointerId);
        }
        kick();
      } else { zoom = clampZoom(d / pinch0); request(); }
    }
  });
  /**
   * A pointer lets go while it moves: the figure runs on. True if it does. `up`: the letting go's own time.
   * All the times here are the events' own (`s`), not the times the page came to hear of them.
   */
  const fling = (direct = false, up = NaN, isPen = false) => {
    if (calm) return false;
    const fv = flingVelocity(trail, up, { isPen, min: RUN_MIN, max: RUN_MAX });
    if (!fv) return false;
    run = { vx: fv.vx, vy: fv.vy, prev: 0, direct };
    if (direct) request();
    else kick();
    return true;
  };
  /** One frame of a run (now: the frame's time, ms; dtOverrideMs: paced nominal step): direct inertia updates S.view without filter startup lag. */
  function stepRun(now, dtOverrideMs = NaN) {
    if (!run) return;
    const t = Number.isFinite(now) ? now : performance.now();
    const dt = Number.isFinite(dtOverrideMs) && dtOverrideMs > 0
      ? Math.min(50, Math.max(2, dtOverrideMs))
      : (run.prev ? Math.min(50, Math.max(2, t - run.prev)) : wFrameMs);
    run.prev = t;
    if (run.turn) {
      if (run.w) {
        const spin = stepTail(Math.abs(run.w) * run.reach, dt, RUN_TAU, 'spinTail');
        turner.roll(-run.w * spin.far);
        run.w *= spin.k;
      }
      if (run.z) {
        const zm = stepTail(Math.abs(run.z) * run.reach, dt, ZOOM_RUN_TAU, 'zoomTail');
        const nextZ = clampZoom(zoom * Math.exp(run.z * zm.far));
        run.z = nextZ === zoom ? 0 : run.z * zm.k;
        zoom = nextZ;
      }
      if (!run.w && !run.z) run = null;
      return;
    }
    const k = Math.exp(-dt / RUN_TAU), far = RUN_TAU * (1 - k);
    if (run.direct) {
      // (a mouse's or a pencil's run turns the figure at once, as its drag did: there is no smoother to start up.
      // There is no pole to run against any more: it runs on round the figure until it has slowed down.)
      turner.turn(run.vx * far * TURN, run.vy * far * TURN, t);
      run.vx *= k; run.vy *= k;
      if (Math.hypot(run.vx, run.vy) < RUN_END) run = null;
      return;
    }
    wRemH += run.vx * far * TURN; wRemV += run.vy * far * TURN;
    run.vx *= k; run.vy *= k;
    if (Math.hypot(run.vx, run.vy) < RUN_END) run = null;
    if (!wheeling) { wheeling = true; wPrev = 0; }
  }
  const up = (ev) => {
    const p = pts.get(ev.pointerId);
    if (p && twin && twin.ids.includes(ev.pointerId)) {
      const lifts = ev.type === 'pointerup';
      twin.tracker.finish();
      const tv = lifts && !calm
        ? twinReleaseVelocities(twin.tracker.trail, {
            now: performance.now(), allowSpin: twistOn, allowZoom: pinchOn,
            min: RUN_MIN, maxSpin: SPIN_MAX_W, maxZoom: ZOOM_RUN_MAX, mix: TWIN_MIX, slides: TWIN_SLIDES,
          })
        : null;
      twinGo = tv ? { at: performance.now(), w: tv.w, z: tv.z, r: tv.r } : null;
      twin = null;
    }
    pts.delete(ev.pointerId);
    if (!p) return;
    if (pts.size === 1) { trail = []; return; }     // (of two fingers one is left: it turns on from where it is, and its speed is measured from here)
    if (pts.size !== 0) return;
    const pair = twinGo; twinGo = null;
    const pairRun = !!(many && pair && performance.now() - pair.at < TWIN_LIFT);
    if (many) {
      if (ev.type === 'pointerup' && p.soft && pairRun && (pair.w || pair.z)) {
        // Two-finger spin/pinch inertia matching Pattern's ball (n-1214-091547): hand off smoothly from smoother.
        if (pair.w) { wRemRo = 0; wLeadRo = 0; }
        if (pair.z) { wRemZm = 0; wLeadZm = 0; }
        if (!wRemH && !wRemV && !wRemRo && !wRemZm && !wLeadH && !wLeadV && !wLeadRo && !wLeadZm) { wheeling = false; wPrev = 0; }
        const reach = Math.max(GEST_R, 0.5 * Math.hypot(rectW || 400, rectH || 400));
        run = { vx: 0, vy: 0, prev: 0, direct: true, turn: true, w: pair.w, z: pair.z, r: pair.r, reach };
        request();
      } else if (ev.type === 'pointerup' && !pairRun && moved > 5) {
        fling(!p.soft, stampOf(ev), !!p.pen);
      }
      return;
    }
    if (moved <= 5) { if (downAt && ev.type === 'pointerup' && !caught) { const rect = getRect(); onTap(S.pick(ev.clientX - rect.left, ev.clientY - rect.top, { touch: !!(p.soft || p.pen) })); } }
    else if (ev.type === 'pointerup') fling(!p.soft, stampOf(ev), !!p.pen);
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  const wheelOf = createWheelKind(), wheelRoute = createWheelRoute();
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    run = null;
    // (a mouse's wheel zooms with no key held, as on the pattern since his note of Mon 7 Dec 2026, 10:14; two fingers
    //  on a trackpad turn the figure as before)
    const tWheel = Number.isFinite(ev.timeStamp) ? ev.timeStamp : performance.now();
    const pinch = wheelIsPinch(ev);
    const kind = pinch ? 'pad' : wheelOf.kind(ev, tWheel);
    const ctrlZoom = wheelModHeld(ev, 'ctrl'), altZoom = wheelModHeld(ev, 'alt'), metaZoom = wheelModHeld(ev, 'meta'), shiftTurn = wheelModHeld(ev, 'shift');
    const keyed = !!(pinch || ctrlZoom || altZoom || metaZoom || isWheelZoomKey());
    const mouse = kind === 'mouse' && !keyed && !shiftTurn;
    const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1;
    const dx = Math.max(-1600, Math.min(1600, ev.deltaX * unit)), dy = Math.max(-1600, Math.min(1600, ev.deltaY * unit));
    // A slide of two fingers does what it began as, to the end of its coast: a key that comes down once the fingers
    // have left does not make a zoom of what is left of it, and a key let go ends its zoom (wheel-route.js; his note
    // of Wed 9 Dec 2026, 10:31: "when I release ... the trackpad on my laptop and I press down Control, it, uh, zooms
    // in rapidly ... If I'm not touching, the Control should not zoom it in"). A pinch, and a mouse's notch, are no
    // part of a slide: each does what it asks as it comes.
    const want = mouse || keyed ? 'zoom' : 'slide';
    const inSlide = wheelRoute.began(tWheel) === 'slide';
    const does = kind === 'mouse' || (!(inSlide && (ctrlHeld() || isWheelZoomKey())) && pinch) ? want : wheelRoute.of(want, tWheel);
    if (does === 'none') return;
    if (does === 'zoom') {
      const trackpadPinch = pinch && !altZoom && !metaZoom && !isWheelZoomKey() && ev.deltaMode === 0 && Math.abs(dy) < 40;
      const dZm = mouse ? wheelZoom(ev) : trackpadPinch ? -dy * 0.012 : Math.max(-0.28, Math.min(0.28, -dy * 0.0025));
      wRemZm += dZm;
    } else {
      wRemH -= dx * 0.0045;
      wRemV -= dy * 0.0045;
    }
    if (!wheeling) { wheeling = true; wPrev = 0; }
    request();
  }, { passive: false });
  // Safari tells of a trackpad's pinch, and of two fingers turning on it (a twist), in gesture events of its own;
  // Chrome and Firefox send a pinch as a wheel with ctrl (above) and are told nothing of a twist. His note, Wed 2 Dec
  // 2026: "add a two-finger rotation. I should be able to use two fingers on my trackpad to rotate the 3D diagram".
  // Two fingers sliding turned it already (the wheel, above). Here a twist turns it too: the picture turns as the
  // fingers turn, about the line of sight, by the angle they turn. (Until 3 Dec 2026 a twist turned the figure about
  // its upright axis, the only turn of that kind a view with a fixed up could make; a slide cannot make this one, so
  // with it the hand can reach every view.) And a pinch zooms the figure, where in Safari it used to zoom the whole page.
  // ev.scale and ev.rotation (degrees, clockwise positive) are counted from the start of the gesture; what moves the
  // figure is what they changed by since they were last seen. A pinch and a twist made together may come as one run
  // of events or as two that overlap, each with the other's number at rest (1, or 0): so each has its own count, a
  // number at rest is not read, and the counts begin anew only when no run is under way. A number that leaps (a run
  // whose start or end was not seen here) is taken up from where it is, and moves nothing. Both go through the
  // wheel's smoother, a frame at a time. Two fingers on a touch screen are pointers (above); their gesture events
  // are let go.
  const DEG = Math.PI / 180, PINCH_LEAP = 0.35, TWIST_LEAP = 40;
  // A pinch and a twist made together both move the figure, each from its first event on. His note of Tue 8 Dec 2026,
  // 14:28, in Safari on the Mac: "I can rotate with fingers and I can zoom out, but there is no simultaneous zoom and
  // rotation, so it should handle the same way as, uh, is done on the iPad". From Fri 4 Dec to then each of the two
  // was held back while the other was on, until it had gone 7 degrees or 8 % by itself. A trackpad needs no such
  // slack from the page: macOS sends a pinch or a twist only once it has made out that the fingers are making one.
  // Held back twice, the one that came second seldom came at all. (Fingers on the glass are pointers, above, and
  // keep the slack the page gives them: there nobody else tells a pinch from a twist.)
  // gSeamZm, gSeamRo: a second run has begun, or one of two has ended, with the fingers still on the pad. WebKit
  // keeps one count of each number (its public source: EventHandler.h, m_gestureLastDiameter and
  // m_gestureLastRotation), made up from what each trackpad event adds; whether it counts on across such a seam or
  // begins again from rest is in the part of it that is not public. So the next number is read against both, where
  // the count stood and rest, and the nearer is what Safari did: nothing leaps either way.
  let gRuns = 0, gScale = 1, gRot = 0, gRotAcc = 0, gZoomAcc = 0, gSeamZm = false, gSeamRo = false;
  const gRotTrail = [], gZoomTrail = [];
  const gForget = () => { gRuns = 0; gScale = 1; gRot = 0; gRotAcc = 0; gZoomAcc = 0; gRotTrail.length = 0; gZoomTrail.length = 0; gSeamZm = false; gSeamRo = false; };
  canvas.addEventListener('gesturestart', (ev) => {
    ev.preventDefault();
    if (gRuns <= 0) {
      if (run) { run = null; if (onIdle) onIdle(); request(); }
      gForget();
    } else { gSeamZm = true; gSeamRo = true; }
    gRuns++;
  }, { passive: false });
  canvas.addEventListener('gesturechange', (ev) => {
    ev.preventDefault();
    if (pts.size >= 2) return;
    const sc = Number.isFinite(ev.scale) && ev.scale > 0 && ev.scale !== 1 ? ev.scale : null, ro = Number.isFinite(ev.rotation) && ev.rotation !== 0 ? ev.rotation : null;
    if (gRuns <= 0) { gForget(); gRuns = 1; gScale = sc || 1; gRot = ro || 0; return; }
    let dZm = 0, dRo = 0;
    if (sc !== null) {
      if (gSeamZm) { gSeamZm = false; if (Math.abs(Math.log(sc)) < Math.abs(Math.log(sc / gScale))) gScale = 1; }
      const d = Math.log(sc / gScale); gScale = sc; if (Math.abs(d) < PINCH_LEAP) dZm = d;
    }
    if (ro !== null) {
      if (gSeamRo) { gSeamRo = false; if (Math.abs(ro) < Math.abs(ro - gRot)) gRot = 0; }
      const d = ro - gRot; gRot = ro; if (Math.abs(d) < TWIST_LEAP) dRo = d;
    }
    if (!dZm && !dRo) return;
    const t = performance.now(), s = stampOf(ev);
    if (dZm) {
      gZoomAcc += dZm;
      gZoomTrail.push({ x: gZoomAcc * GEST_R, y: 0, t, s });
      while (gZoomTrail.length > 2 && t - gZoomTrail[0].t > 140) gZoomTrail.shift();
      wRemZm += dZm;
    }
    if (dRo) {
      gRotAcc += dRo * DEG;
      gRotTrail.push({ x: gRotAcc * GEST_R, y: 0, t, s });
      while (gRotTrail.length > 2 && t - gRotTrail[0].t > 140) gRotTrail.shift();
      wRemRo -= dRo * DEG;
    }
    run = null;
    if (!wheeling) { wheeling = true; wPrev = 0; }
    request();
  }, { passive: false });
  canvas.addEventListener('gestureend', (ev) => {
    ev.preventDefault();
    gRuns = Math.max(0, gRuns - 1);
    if (gRuns > 0) { gSeamZm = true; gSeamRo = true; return; }
    const gv = !calm && pts.size < 2
      ? gestureReleaseVelocity(gRotTrail, gZoomTrail, stampOf(ev), {
          min: RUN_MIN, far: GEST_R, mix: TWIN_MIX, maxSpin: SPIN_MAX_W, maxZoom: ZOOM_RUN_MAX,
        })
      : null;
    gForget();
    if (gv) {
      if (gv.w) { wRemRo = 0; wLeadRo = 0; }
      if (gv.z) { wRemZm = 0; wLeadZm = 0; }
      if (!wRemH && !wRemV && !wRemRo && !wRemZm && !wLeadH && !wLeadV && !wLeadRo && !wLeadZm) { wheeling = false; wPrev = 0; }
      const reach = Math.max(GEST_R, 0.5 * Math.hypot(rectW || 400, rectH || 400));
      run = { vx: 0, vy: 0, prev: 0, direct: true, turn: true, w: gv.w, z: gv.z, r: gv.r, reach };
      request();
    }
  }, { passive: false });
  // (a run whose end never came here is not waited for: the pointer gone from the figure, or the window from the front, ends it)
  canvas.addEventListener('pointerleave', gForget);
  if (typeof window !== 'undefined') window.addEventListener('blur', gForget);
  canvas.addEventListener('keydown', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    // (as before: Left and Right turn the figure as a hand moving that way does; Up and Down move the eye up and
    // down, so the figure's front goes the other way. A key's step is a jump, and is drawn sharp.
    // Where the page has the plain Left and Right for something of its own, they turn the figure with Shift only.)
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !ev.shiftKey && sideKeysShift()) return;
    const step = 0.09, t = performance.now();
    if (ev.key === 'ArrowLeft') turner.turn(-step, 0, t); else if (ev.key === 'ArrowRight') turner.turn(step, 0, t); else if (ev.key === 'ArrowUp') turner.turn(0, step, t); else if (ev.key === 'ArrowDown') turner.turn(0, -step, t);
    else if (ev.key === '+' || ev.key === '=') zoom = clampZoom(zoom * 1.12); else if (ev.key === '-' || ev.key === '_') zoom = clampZoom(zoom / 1.12); else if (ev.key === '0' || ev.key === 'Home') S.view = EYE0; else return;
    viewSet = true;
    ev.preventDefault(); ev.stopPropagation(); request();
  });
  S.warm = () => {
    if (!ensureGl()) return false;
    ensureSize();
    if (blur && Math.min(rectW, rectH) >= 350) blur.size(canvas.width, canvas.height, rectW, rectH);
    return true;
  };
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { sizeDirty = true; rectDirty = true; request(); }).observe(canvas);
  return S;
}
