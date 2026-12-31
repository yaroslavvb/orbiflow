// How many pixels in the Surface backing store does one texel of its ink
// cover? The short and long circles can have very different magnifications.
// Follow gl3-model's actual UV grid and the view used for this draw.
import { meshOf } from './surface-mesh.js';
import { TORUS } from './torus-shape.js';

function project(vp, pos, i, xy, k) {
  const x = pos[i], y = pos[i + 1], z = pos[i + 2];
  const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  if (!(w > 0) || Math.abs(vp[2] * x + vp[6] * y + vp[10] * z + vp[14]) > w) return false;
  xy[k] = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w;
  xy[k + 1] = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
  return Math.abs(xy[k]) <= 1 && Math.abs(xy[k + 1]) <= 1;
}

/** every: so many rows and columns of the grid from one place that is asked to the next. */
export function createTorusMeter(every = 4) {
  const prev = new Float64Array(16), xy = new Float64Array(6);
  let lastW, lastH, lastWidth, lastHeight, reading;
  return (sample, W, H) => {
    if (!sample) return null;
    const { vp, width, height } = sample;
    if (vp?.length !== 16 || !(W > 0 && H > 0 && width > 0 && height > 0)) return null;
    // gl3 mutates one matrix. A running solver can emit a fresh tile every
    // frame without changing its dimensions or a single projected vertex.
    let hit = lastW === W && lastH === H && lastWidth === width && lastHeight === height;
    for (let i = 0; hit && i < 16; i++) hit = vp[i] === prev[i];
    if (hit) return reading;
    lastW = W; lastH = H; lastWidth = width; lastHeight = height;
    prev.set(vp);

    const { pos, tri, grids } = meshOf(TORUS), [, rows, cols] = grids[0];
    let peak = 0, weight = 0, sum = 0;
    // Sample some of the rows and columns. Take one actual triangle at
    // each site, facing the eye and wholly inside the viewport.
    for (let j = 0; j < rows; j += every) for (let i = 0; i < cols; i += every) {
      const k = 6 * (j * cols + i);
      if (!project(vp, pos, 3 * tri[k], xy, 0)
        || !project(vp, pos, 3 * tri[k + 1], xy, 2)
        || !project(vp, pos, 3 * tri[k + 2], xy, 4)) continue;
      // Columns go along the long circle (texture y), rows the short (x).
      const ux = (xy[2] - xy[0]) * W * cols / (2 * height), uy = (xy[3] - xy[1]) * H * cols / (2 * height);
      const vx = (xy[4] - xy[0]) * W * rows / (2 * width), vy = (xy[5] - xy[1]) * H * rows / (2 * width);
      const area = ux * vy - uy * vx;
      if (!(area > 0)) continue;
      // Largest singular value of the local texture-to-screen derivative.
      // Weight the typical reading by projected area, so nearly edge-on
      // parts have little influence. Keep the peak for the existing grade.
      const u = ux * ux + uy * uy, v = vx * vx + vy * vy, dot = ux * vx + uy * vy;
      const scale = Math.sqrt((u + v + Math.sqrt((u - v) ** 2 + 4 * dot * dot)) / 2);
      sum += scale * area; weight += area;
      peak = Math.max(peak, scale);
    }
    reading = weight > 0 && Number.isFinite(sum) ? { ppt: sum / weight, worstPpt: peak } : null;
    return reading;
  };
}
