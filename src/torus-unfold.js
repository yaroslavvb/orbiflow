// Unfold the actual donut. The two duplicated edges of gl3-model's grid
// are the cuts. Its (short, long) coordinates stay attached to the ink.
// As in The Twist of O, straighten the centreline before opening the tube.
// Keep the mesh resident. Only the bend, frame and number of repeats change.
import { SHAPES, TORUS_R, TORUS_r } from './surface-shapes.js';
import { meshOf } from './surface-mesh.js';
import { axesOf, fromAxes, qconj, qmul, qpow } from './turn.js';
import { REP_TIMING } from './vendor/folding/replicate.js';
import { smoother as slide } from './vendor/zipper/geo/vec.js';
import { flatFit } from './euclid-rosette.js';
import { lerp, smooth } from './gl-math.js';

const TAU = Math.PI * 2;

// The sides of this particular tile are two pairs of translations. Follow
// The Folding's first two side pairings, then its breadth-first waves. Once
// a complete square has landed its ink can all be drawn with one REPEAT
// sampler. The last pullback then has no instance cost at deep zoom-out.
const RADIUS = 3, SIDE = 2*RADIUS + 1;
function translations() {
  const { first, next, decay, min } = REP_TIMING;
  const phases = [];
  let time = 0;
  for (let wave = 1; wave <= 2*RADIUS; wave++) {
    for (const side of wave === 1 ? [0, 1] : [null]) {
      const duration = wave === 1 ? first : Math.max(min, next*decay**(wave-2));
      for (let x = -RADIUS; x <= RADIUS; x++) for (let y = -RADIUS; y <= RADIUS; y++) {
        if (Math.abs(x) + Math.abs(y) !== wave) continue;
        // Bring a copy out from a tile one translation nearer the origin.
        const axis = Math.abs(x) >= Math.abs(y) ? 0 : 1;
        if (side !== null && side !== axis) continue;
        phases.push({ x, y, dx: axis ? 0 : Math.sign(x), dy: axis ? Math.sign(y) : 0, time, duration });
      }
      time += duration;
    }
  }
  return { phases, time };
}
const plan = translations();
const LANDED = 0.8;

// (u, v, depth) in clip order. A sliding copy is behind its parent and
// carries its own local UVs. It is never a crop of stationary ink.
export function tileCopies(tile, poses = new Float32Array(3*SIDE*SIDE)) {
  const time = tile/LANDED * plan.time;
  let n = 1;
  poses[0] = poses[1] = poses[2] = 0;
  for (const c of plan.phases) {
    if (time <= c.time) break;
    const remaining = 1 - slide((time - c.time)/c.duration);
    poses[3*n] = c.x - remaining*c.dx;
    poses[3*n+1] = c.y - remaining*c.dy;
    poses[3*n+2] = remaining > 0 ? 0.5 : 0;
    n++;
  }
  return { poses, n };
}

// Recover the turn and scale from the same Float32 mesh used at rest.
// Compute them lazily, so the other surfaces never build the donut.
let home;
function closedFrame() {
  if (home) return home;
  const mesh = meshOf(SHAPES.torus);
  const axes = [[1,0,0], [0,1,0], [0,0,1]].map(mesh.place);
  const scale = Math.hypot(...axes[0]);
  const start = qconj(fromAxes(...axes.map(a => a.map(v => v/scale))));
  home = { start, scale };
  return home;
}

// In the straight tube +U travels down -Z and +V along -Y. Turn those
// directions onto the two axes of the actual period, including handedness.
// The shear itself is applied in the sheet, before this rigid turn.
export function rollFrame({ t, tile, cell, zoom, cellScale }, cam, width, height, openW = width) {
  const [ax, ay, bx, by] = cell.basis;
  const length = Math.hypot(ax, ay), shear = (ax*bx + ay*by)/length;
  const det = ax*by - ay*bx, rise = Math.abs(det)/length;
  const x = ax/length, y = -ay/length, sign = -Math.sign(det);
  const face = fromAxes([0, sign*y, -x], [0, -sign*x, -y], [-sign, 0, 0]);
  const { start, scale } = closedFrame();
  const end = qmul(qconj(cam.q), face);
  const open = smooth(2*(1-t)), flat = smooth(1-2*t);
  const turn = qmul(qpow(qmul(end, qconj(start)), smooth(1-t)), start);
  const {r, u, e} = axesOf(qconj(turn));

  // Back away to keep the growing tube in frame. Then fit the parallelogram,
  // leaving room for the transport strip. At the end one world unit of ink
  // covers exactly as many CSS pixels as it does in the saved Pattern view.
  const bend = 1-open;
  const reach = bend > 0 ? Math.sin(Math.PI*Math.min(0.5, bend))/bend : Math.PI;
  const fw = openW > 2 ? openW : width;
  const fit = 0.78 * Math.min(fw/(Math.abs(ax)+Math.abs(bx)), height/(Math.abs(ay)+Math.abs(by)));
  const unit = scale*(TORUS_r + TORUS_R)/(TORUS_r + TORUS_R*reach);
  const final = flatFit(width, height, {cellScale}) * zoom;
  // Make room for neighbours even when Pattern opens at a high zoom.
  // Move the eye back to its saved scale after the first waves have landed.
  const px = fit * Math.pow(1/3, smooth(tile/0.6)) * Math.pow(3*final/fit, smooth((tile-0.6)/0.4));
  const world = px * 2*cam.dist/(height*cam.P[5]);
  const [a,b,c,d] = cell.inverse;
  // The flat mesh and each sliding tile are one period. When all copies
  // land, continue the same lattice to cover the inverse-projected corners.
  const copies = span => tile < LANDED ? 1 :
    SIDE + Math.max(0, span/px + 1 - SIDE)*smooth((tile-LANDED)/(1-LANDED));
  const extraX = Math.abs(fw / width - 1) * width * 0.5;
  return {
    axes: [...r, ...u, ...e],
    bend, curl: 1-flat,
    major: lerp(unit*TORUS_R, rise*world/TAU, flat),
    minor: lerp(unit*TORUS_r, length*world/TAU, flat),
    shear: shear*world*flat,
    tileAxes: [2*px*ax/width, -2*px*ay/height, 2*px*bx/width, -2*px*by/height],
    across: copies(Math.abs(a)*(width + extraX) + Math.abs(c)*height),
    along: copies(Math.abs(b)*(width + extraX) + Math.abs(d)*height),
  };
}

// Centre both arcs on their bounding boxes. The difference of cosines is
// written as a product of sines so the last nearly straight frames retain
// precision. The zero-curvature limit is the flat coordinate itself.
export const ROLL_VERTEX = `
uniform mat3 uRollAxes;
uniform vec4 uRoll; // remaining ring and tube turns, their radii
uniform vec3 uLattice; // horizontal shear, extent in each direction
uniform vec3 uRollCenter;
uniform vec4 uTiles; // instancing enabled, repeated width and height
uniform vec4 uTileAxes; // the two period vectors in clip space
uniform vec3 uTilePose[${SIDE*SIDE}];
vec4 unfoldCopy(out vec2 uv) {
  vec3 pose = uTilePose[gl_InstanceID];
  vec2 st = (vec2(gl_VertexID & 1, gl_VertexID >> 1) - 0.5) * uTiles.yz;
  uv = st + 0.5;
  // Shared vertices of landed tiles do exactly the same arithmetic.
  vec2 p = st + pose.xy;
  return vec4(p.x*uTileAxes.xy + p.y*uTileAxes.zw + vec2(uTiles.w, 0.0), pose.z, 1.0);
}
float sinc(float x) { return abs(x) < 0.0001 ? 1.0 : sin(x)/x; }
vec2 arc(float v, float turns, float radius) {
  float d = 6.28318530718 * v, h = d*turns*0.5;
  float edge = 1.57079632679 * sinc(1.57079632679*turns);
  float mid = d*0.5*sinc(h);
  return radius * vec2(turns*(edge*edge - 2.0*mid*mid), d*sinc(2.0*h));
}
void unroll(inout vec2 uv, out vec3 p, out vec3 n) {
  vec2 st = (uv - 0.5)*uLattice.yz;
  uv = st + 0.5;
  vec2 ring = arc(st.y, uRoll.x, uRoll.z), tube = arc(st.x, uRoll.y, uRoll.w);
  vec2 phase = 6.28318530718 * st.yx * uRoll.xy;
  vec2 radial = vec2(cos(phase.x), sin(phase.x));
  p = uRollCenter + uRollAxes * vec3(tube.x*radial - ring, -tube.y - st.y*uLattice.x);
  n = uRollAxes * vec3(cos(phase.y)*radial, -sin(phase.y));
}`;

const poses = new Float32Array(3*SIDE*SIDE);
export function setRollUniforms(gl, uniforms, journey, camera, width, height, openW = width) {
  gl.uniform4f(uniforms.uTiles, 0, 0, 0, 0);
  if (!journey || journey.t === 1 || !(width && height)) {
    gl.uniform4f(uniforms.uRoll, 1, 1, 0, 0);
    return 0;
  }
  const f = rollFrame(journey, camera, width, height, openW);
  gl.uniform4f(uniforms.uRoll, f.bend, f.curl, f.major, f.minor);
  if (journey.t === 0 && journey.tile > 0) {
    const { n } = tileCopies(journey.tile < LANDED ? journey.tile : 0, poses);
    const shiftX = (camera && camera.P ? -camera.P[8] : 0) * (1 - smooth((journey.tile - LANDED) / (1 - LANDED)));
    gl.uniform4f(uniforms.uTiles, 1, f.across, f.along, shiftX);
    gl.uniform4fv(uniforms.uTileAxes, f.tileAxes);
    gl.uniform3fv(uniforms.uTilePose, poses, 0, 3*n);
    return n;
  }
  gl.uniformMatrix3fv(uniforms.uRollAxes, false, f.axes);
  gl.uniform3f(uniforms.uLattice, f.shear, f.across, f.along);
  gl.uniform3fv(uniforms.uRollCenter, camera.tg);
  return 0;
}
