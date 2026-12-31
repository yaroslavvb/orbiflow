// render3d-camera.js — the camera of the 3D pane (render3d.js): the view as a quaternion, and the matrices of a frame's
// sphere seen from it. Pure: no DOM, no GL.

export const DEG = Math.PI / 180;
export const FOV_Y = 28 * DEG;            // vertical field of view
export const DEFAULT_AZ = 0, DEFAULT_EL = 55;
export const FIT_MARGIN = 1.1;            // the frame sphere fills 1/1.1 of the smaller canvas dimension at zoom 1
export const ZOOM_MIN = 0.5, ZOOM_MAX = 3.2;
export const ZL_MIN = Math.log(ZOOM_MIN), ZL_MAX = Math.log(ZOOM_MAX);   // (the camera keeps the zoom by its logarithm)
export const SPIN_TAU = 0.13;             // s; rotation momentum is gone (5 %) after 3 tau ~ 0.4 s

export function qMul(a, b, out = [0, 0, 0, 1]) {   // a∘b: apply b first, then a
  const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}
export function qAxisAngle(x, y, z, ang, out = [0, 0, 0, 1]) {
  const l = Math.hypot(x, y, z);
  if (!(l > 0) || !Number.isFinite(ang)) { out[0] = out[1] = out[2] = 0; out[3] = 1; return out; }
  const s = Math.sin(ang / 2) / l;
  out[0] = x * s; out[1] = y * s; out[2] = z * s; out[3] = Math.cos(ang / 2);
  return out;
}
export function qNormalize(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(l > 0) || !Number.isFinite(l)) { q[0] = q[1] = q[2] = 0; q[3] = 1; return q; }
  q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l;
  return q;
}
export function qSlerp(a, b, t, out = [0, 0, 0, 1]) {
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let c = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let ka, kb;
  if (c > 0.9995) { ka = 1 - t; kb = t; } else {
    const th = Math.acos(c), s = Math.sin(th);
    ka = Math.sin((1 - t) * th) / s; kb = Math.sin(t * th) / s;
  }
  out[0] = ka * a[0] + kb * bx; out[1] = ka * a[1] + kb * by; out[2] = ka * a[2] + kb * bz; out[3] = ka * a[3] + kb * bw;
  return qNormalize(out);
}
/** How far it is from the one unit quaternion to the other, radians. */
export const qAngle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
/** Rotation matrix of the unit quaternion q, row-major into out[0..8]. */
function qToMat3(q, out) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  out[0] = 1 - 2 * (y * y + z * z); out[1] = 2 * (x * y - w * z); out[2] = 2 * (x * z + w * y);
  out[3] = 2 * (x * y + w * z); out[4] = 1 - 2 * (x * x + z * z); out[5] = 2 * (y * z - w * x);
  out[6] = 2 * (x * z - w * y); out[7] = 2 * (y * z + w * x); out[8] = 1 - 2 * (x * x + y * y);
  return out;
}

/**
 * The view that looks at the scene from azimuth az and elevation el (degrees): the eye sits in the direction
 * (sin az · cos el, −cos az · cos el, sin el) from the frame centre, with the z axis up-screen.
 * az = 0, el = 55 is the default; el = 90 is the plan view (+x right, +y up).
 */
export function viewFromAzEl(azDeg = DEFAULT_AZ, elDeg = DEFAULT_EL, zoom = 1) {
  const qz = qAxisAngle(0, 0, 1, -azDeg * DEG);
  const qx = qAxisAngle(1, 0, 0, (elDeg - 90) * DEG);
  return { q: qNormalize(qMul(qx, qz)), zoom };
}

/** Half the angle that a frame is fitted into, in a pane of which a part so many times as wide as it is high is open. */
const fitHalfOf = (openAspect) => Math.min(FOV_Y / 2, Math.atan(Math.tan(FOV_Y / 2) * openAspect));

/**
 * The least radius of the frame about the middle of a body at which all of that is in sight at zoom 1: clear of the edges of its pane, and of what lies over the pane's foot.
 *   balls   the body as balls, [x, y, z, r]: right, up and toward the eye from its middle, and their radii
 *   pane    { wide, high, foot, gap }: css px: what of the pane is open, how much of its foot is covered, and how much is left clear on every side
 */
export function leastFrame(balls, { wide, high, foot = 0, gap = 0 }) {
  // The lines from the eye that touch a ball, and how steep they may be on each side. (A pane so low that the strip takes most of it has the body as large as in a fifth of its height)
  const steep = (half) => Math.max(high / 10, half - gap) / (high / 2 / Math.tan(FOV_Y / 2)), side = steep(wide / 2), up = steep(high / 2), down = steep(high / 2 - foot);
  /** How far the eye is at the least from a ball of radius r that stands v beside its line. */
  const farFor = (v, r, s) => (v + r * Math.hypot(1, s)) / s;
  const far = balls.reduce((most, [x, y, z, r]) => Math.max(most, z + Math.max(farFor(Math.abs(x), r, side), farFor(y, r, up), farFor(-y, r, down))), 0);
  return (far * Math.sin(fitHalfOf(wide / high))) / FIT_MARGIN;
}

/**
 * Camera matrices (column-major Float32Array(16), as WebGL wants them) for orientation q, zoom, the frame sphere
 * and the canvas aspect ratio. Fills and returns `out`.
 */
export function cameraMatrices(q, zoom, center, radius, aspect, out, openAspect = aspect, shiftX = 0, shiftY = 0) {
  const rot = qToMat3(q, out.rot);
  const half = FOV_Y / 2, fitHalf = fitHalfOf(openAspect);
  const dist = radius * FIT_MARGIN / Math.sin(fitHalf) / zoom;
  const near = Math.max(dist - 4 * radius, dist * 0.04), far = dist + 4 * radius;
  const cx = center[0], cy = center[1], cz = center[2];
  const v = out.view;
  v[0] = rot[0]; v[1] = rot[3]; v[2] = rot[6]; v[3] = 0;
  v[4] = rot[1]; v[5] = rot[4]; v[6] = rot[7]; v[7] = 0;
  v[8] = rot[2]; v[9] = rot[5]; v[10] = rot[8]; v[11] = 0;
  v[12] = -(rot[0] * cx + rot[1] * cy + rot[2] * cz);
  v[13] = -(rot[3] * cx + rot[4] * cy + rot[5] * cz);
  v[14] = -(rot[6] * cx + rot[7] * cy + rot[8] * cz) - dist;
  v[15] = 1;
  const f = 1 / Math.tan(half), p = out.proj;
  p.fill(0);
  p[0] = f / aspect; p[5] = f; p[8] = -shiftX; p[9] = -shiftY; p[10] = (far + near) / (near - far); p[11] = -1; p[14] = 2 * far * near / (near - far);
  const pv = out.pv;   // proj * view (proj is sparse)
  for (let c = 0; c < 4; c++) {
    const x = v[4 * c], y = v[4 * c + 1], z = v[4 * c + 2], w = v[4 * c + 3];
    pv[4 * c] = p[0] * x - shiftX * z; pv[4 * c + 1] = p[5] * y - shiftY * z; pv[4 * c + 2] = p[10] * z + p[14] * w; pv[4 * c + 3] = -z;
  }
  out.dist = dist; out.near = near; out.far = far;
  return out;
}
export function makeCamera() {
  return { rot: new Float64Array(9), view: new Float32Array(16), proj: new Float32Array(16), pv: new Float32Array(16), dist: 1, near: 0.1, far: 10 };
}

/** x inside [lo, hi] is returned as is; outside, it saturates smoothly at most `over` beyond the limit. */
export function softLimit(x, lo, hi, over) {
  if (x > hi) return hi + over * (1 - Math.exp(-(x - hi) / over));
  if (x < lo) return lo - over * (1 - Math.exp(-(lo - x) / over));
  return x;
}
